#!/usr/bin/env python3
"""Score a file of answers against the tasks in evaluation/tasks.json.

    python3 evaluation/score.py ANSWERS.json                 report as JSON on standard output
    python3 evaluation/score.py ANSWERS.json --text          short report in words
    python3 evaluation/score.py ANSWERS.json --out FILE      write the JSON report to FILE
    python3 evaluation/score.py ANSWERS.json --free-form     for answers whose form was not prescribed
    python3 evaluation/score.py ANSWERS.json --exact-text    stricter matching of names and descriptions
    python3 evaluation/score.py ANSWERS.json --as-first-written
                                                             against the reference as it stood before any run was scored
                                                             (takes back every entry of revisions.json; exact text)
    python3 evaluation/score.py --reference CONDITION        write the reference answers for a source condition
    python3 evaluation/score.py --typical-errors             write an answers file made of the listed typical errors
    python3 evaluation/score.py --conditions                 how many tasks can be answered under each source condition

The scoring is deterministic and uses no language model. What it measures:

  single items      exact match (numbers within the tolerance of the task; names by accepted spellings, or by an
                    accepted key phrase inside a longer answer unless --exact-text is given)
  linked values     a fraction counts only if numerator and denominator are both right;
                    "right count, wrong total" is reported separately
  relations         rows of linked fields: precision, recall and F1 at three levels of strictness
                    (strict: exact rows; medium: rows with additional fields also count;
                     lenient: rows that leave out a non-essential field also count)
  sources           whether a given locator names an accepted place in the right document
  abstention        answers given although the sources hold none, and abstentions where an answer exists
  conclusions       claims accepted that the evidence does not carry, and the reverse
  contradictions    conflicts missed, and conflicts reported where the statements agree

An answers file names the source condition under which it was produced (run.condition, one of the
ids in tasks.json). A task whose answer needs a source that the condition does not provide is then
expected to be declined; an answer that nevertheless equals the reference is counted apart, as
"correct beyond the sources". Either the answer does not rest on the material provided, or the
task's list of sufficient sources is too strict; the runs made so far have shown both (README.md).

The file needs Python 3.9 or later and nothing outside the standard library.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from collections import Counter
from pathlib import Path

PHRASES = True          # accept a listed key phrase inside a longer answer; --exact-text turns this off
HERE = Path(__file__).resolve().parent
TASKS_FILE = HERE / "tasks.json"
REVISIONS_FILE = HERE / "revisions.json"
STRICTNESS = ("strict", "medium", "lenient")
NUMERIC_TYPES = ("count", "number", "fraction")
SINGLE_TYPES = ("count", "number", "category", "boolean")


# --------------------------------------------------------------------------------------
# Comparing values
# --------------------------------------------------------------------------------------
def norm(text) -> str:
    """Spelling-insensitive form of a name, a category or a p-value."""
    out = str(text).lower()
    for old, new in (("‘", "'"), ("’", "'"), ("“", '"'), ("”", '"'), ("–", "-"), ("—", "-"), ("−", "-")):
        out = out.replace(old, new)
    out = re.sub(r"\s+", "", out).strip(".,;:")
    out = re.sub(r"^p(?=[<=>])", "", out)          # "p<0.005" and "<0.005" are the same statement
    return out.lstrip("=")


def locator_key(text) -> str:
    """Form of a source locator in which 'Figure 3A', 'Fig. 3a' and 'fig3a' are equal."""
    return re.sub(r"[^a-z0-9]", "", str(text).lower().replace("figure", "fig"))


def words(text) -> list:
    """The words and numbers of a text, in order, without punctuation."""
    text = str(text).lower()
    for old, new in (("‘", "'"), ("’", "'"), ("–", "-"), ("—", "-"), ("−", "-")):
        text = text.replace(old, new)
    return re.findall(r"[a-z0-9]+(?:[.,][0-9]+)*", text)


def singular(word: str) -> str:
    """'ponds' and 'pond' are the same word for matching a phrase; 'bass' and 'less' are left as they are."""
    return word[:-1] if len(word) > 3 and word.endswith("s") and not word.endswith("ss") and not word[-2].isdigit() else word


def has_phrase(text_words: list, phrase) -> bool:
    """Whether a phrase occurs in a text as a run of whole words ('directly' is not in 'indirectly').
    Singular and plural count as the same word ('agricultural pond' for 'agricultural ponds')."""
    target = [singular(word) for word in words(phrase)]
    text = [singular(word) for word in text_words]
    return bool(target) and any(text[start:start + len(target)] == target for start in range(len(text) - len(target) + 1))


def as_number(value):
    """A number from 27, 27.0, '27', '42,669' or '81.82%'; None for everything else."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        cleaned = value.replace(",", "").replace(" ", "").rstrip("%")
        try:
            return float(cleaned)
        except ValueError:
            return None
    return None


def same(gold, predicted, tolerance: float = 0.0, phrase: bool = False) -> bool:
    """Whether a predicted value equals a reference value. The reference may list accepted spellings.

    With `phrase`, a name or description also counts if it contains the reference or one of its accepted
    spellings as a run of whole words: 'Ponds without a reservoir water connection (31 ponds)' for
    'without a reservoir water connection'. Numbers, p-values, truth values and verdicts are never matched that way."""
    accept = []
    if isinstance(gold, dict) and "value" in gold:
        gold, accept = gold["value"], gold.get("accept", [])
    if isinstance(predicted, dict) and "value" in predicted:
        predicted = predicted["value"]
    if predicted is None:
        return False
    if isinstance(gold, bool):
        if isinstance(predicted, bool):
            return gold == predicted
        return norm(predicted) in (("yes", "true") if gold else ("no", "false"))
    if isinstance(gold, (int, float)):
        number = as_number(predicted)
        return number is not None and abs(number - gold) <= tolerance + 1e-12
    if isinstance(gold, list):
        return isinstance(predicted, list) and len(gold) == len(predicted) and all(same(a, b) for a, b in zip(gold, predicted))
    candidates = {norm(gold), *(norm(entry) for entry in accept)}
    if norm(predicted) in candidates:
        return True
    if phrase and PHRASES and not re.fullmatch(r"[<>=≤≥p\s]*[\d.,]+%?", str(gold).strip()):
        text = words(predicted)
        return any(has_phrase(text, entry) for entry in (gold, *accept))
    return False


def prf(matched: int, predicted: int, expected: int) -> dict:
    precision = matched / predicted if predicted else (1.0 if not expected else 0.0)
    recall = matched / expected if expected else 1.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"precision": precision, "recall": recall, "f1": f1}


# --------------------------------------------------------------------------------------
# Scoring one answer by type
# --------------------------------------------------------------------------------------
def score_set(gold: dict, answer: dict) -> dict:
    predicted = list(answer.get("items") or [])
    required = [item for item in gold["items"] if not (isinstance(item, dict) and item.get("optional"))]
    left = list(predicted)
    matched = 0
    for item in required:
        hit = next((entry for entry in left if same(item, entry, phrase=True)), None)
        if hit is not None:
            left.remove(hit)
            matched += 1
    optional = [item for item in gold["items"] if isinstance(item, dict) and item.get("optional")]
    left = [entry for entry in left if not any(same(item, entry, phrase=True) for item in optional)]   # optional items are neither required nor wrong
    result = prf(matched, matched + len(left), len(required))
    return {"score": result["f1"], "parts": result}


def row_relation(gold_row: dict, row: dict, required: list, detail: list) -> str | None:
    """How a predicted row relates to a reference row: exact, over (more fields), less (a detail left out) or None."""
    if not isinstance(row, dict):
        return None
    for field in required:
        if field not in row or not same(gold_row[field], row[field], phrase=True):
            return None
    missing = False
    for field in detail:
        if field not in gold_row:
            continue
        if field not in row or row[field] is None:
            missing = True
        elif not same(gold_row[field], row[field], phrase=True):
            return None                                    # a detail that contradicts the reference is not "less detail"
    if missing:
        return "less"
    extra = [field for field in row if field not in gold_row]
    return "over" if extra else "exact"


REMARKS = ("note", "notes", "basis")


def nested(item) -> bool:
    """Whether a part of a free-form answer is itself a record or a list of records."""
    return isinstance(item, dict) or (isinstance(item, list) and any(isinstance(entry, (dict, list)) for entry in item))


def free_rows(answer: dict) -> list:
    """The rows of an answer whose form was not prescribed: `rows` or `items` if given; otherwise every named
    part that is itself a record; and if no part is a record, the answer as a whole is one row
    ({"day": 14, "occupied": 57, "of": 90} is one statement, not three)."""
    for key in ("rows", "items"):
        if isinstance(answer.get(key), list):
            return list(answer[key])
    parts = {name: item for name, item in answer.items() if name not in REMARKS}
    records = [{name: item} for name, item in parts.items() if nested(item)]
    return records if records else ([parts] if parts else [])


def free_extra(answer: dict):
    """What a free-form answer states beside its rows (a remark, a single value, a further list): it may hold a
    reference row, and is not counted as a wrong row if it holds none."""
    if any(isinstance(answer.get(key), list) for key in ("rows", "items")):
        extra = {name: item for name, item in answer.items() if name not in ("rows", "items")}
    elif any(nested(item) for name, item in answer.items() if name not in REMARKS):
        extra = {name: item for name, item in answer.items() if not nested(item)}
    else:
        return None
    return extra or None


def free_relation(gold_row: dict, row, required: list, detail: list) -> str | None:
    """A row of any form matches a reference row if it holds every required value: numbers as numbers anywhere in
    the row, names as phrases in its texts or field names. Which field a value stands in is not checked."""
    flat = json.dumps(row, ensure_ascii=False)
    text = words(flat.replace("_", " "))
    numbers = {float(match.replace(",", "")) for match in re.findall(r"(?<![\w.])-?\d[\d,]*(?:\.\d+)?(?![\w])", flat)}

    def holds(value) -> bool:
        plain = value["value"] if isinstance(value, dict) and "value" in value else value
        accept = value.get("accept", []) if isinstance(value, dict) else []
        if isinstance(plain, (int, float)) and not isinstance(plain, bool):
            return float(plain) in numbers
        if re.fullmatch(r"[<>=≤≥p\s]*[\d.,]+%?", str(plain).strip()):
            return any(norm(entry) in norm(flat) for entry in (plain, *accept))
        return any(has_phrase(text, entry) for entry in (plain, *accept))

    if not all(holds(gold_row[field]) for field in required):
        return None
    return "exact" if all(holds(gold_row[field]) for field in detail if field in gold_row) else "less"


def score_tuples(gold: dict, answer: dict, free: bool = False) -> dict:
    """Score a table against the reference rows, or against an accepted alternative form of them
    (`alternativeForms`: the same content cut into rows differently); the best fitting form counts."""
    forms = [gold] + [{**gold, "rows": form["rows"]} for form in gold.get("alternativeForms", [])]
    results = [score_rows(form, answer, free) for form in forms]
    return max(results, key=lambda result: (result["score"], result["parts"]["strict"]["f1"], result["parts"]["lenient"]["f1"]))


def score_rows(gold: dict, answer: dict, free: bool = False) -> dict:
    rows = free_rows(answer) if free else list(answer.get("rows") or [])
    required, detail = gold["required"], gold.get("detail", [])
    order = {"exact": 0, "over": 1, "less": 2}
    pairs = []
    for g, gold_row in enumerate(gold["rows"]):
        for r, row in enumerate(rows):
            relation = free_relation(gold_row, row, required, detail) if free else row_relation(gold_row, row, required, detail)
            if relation:
                pairs.append((order[relation], g, r, relation))
    pairs.sort()
    used_gold, used_rows, relations = set(), set(), []
    for _, g, r, relation in pairs:                        # best relations first; every row is used once
        if g in used_gold or r in used_rows:
            continue
        used_gold.add(g)
        used_rows.add(r)
        relations.append(relation)
    predicted = len(rows)
    extra = free_extra(answer) if free else None
    if extra is not None:                               # a remark beside the rows may supply one reference row
        for g, gold_row in enumerate(gold["rows"]):
            relation = free_relation(gold_row, extra, required, detail) if g not in used_gold else None
            if relation:
                used_gold.add(g)
                relations.append(relation)
                predicted += 1
                break
    counts = Counter(relations)
    levels = {"strict": counts["exact"], "medium": counts["exact"] + counts["over"], "lenient": len(relations)}
    parts = {level: prf(levels[level], predicted, len(gold["rows"])) for level in STRICTNESS}
    return {"score": parts["medium"]["f1"], "parts": parts}


def score_answer(gold: dict, answer: dict | None, free: bool = False) -> dict:
    """Score an answer (not an abstention) against a reference of a given type.

    `free`: the form of the answer was not prescribed (procedure 'direct'); rows are then matched by their values."""
    answer = answer if isinstance(answer, dict) else {"value": answer}
    kind = gold["type"]
    if kind in ("count", "number", "category", "boolean", "verdict"):
        tolerance = gold.get("tolerance", 0.0) if kind == "number" else 0.0
        reference = {"value": gold["value"], "accept": gold.get("accept", [])}
        return {"score": 1.0 if same(reference, answer.get("value"), tolerance, phrase=kind == "category") else 0.0, "parts": {}}
    if kind == "fraction":
        numerator = same(gold["numerator"], answer.get("numerator"))
        denominator = same(gold["denominator"], answer.get("denominator"))
        return {"score": 1.0 if numerator and denominator else 0.0, "parts": {"numerator": numerator, "denominator": denominator}}
    if kind == "set":
        if free and "items" not in answer and isinstance(answer.get("rows"), list):
            answer = {"items": [json.dumps(row, ensure_ascii=False) if isinstance(row, (dict, list)) else row for row in answer["rows"]]}
        return score_set(gold, answer)
    if kind == "tuples":
        return score_tuples(gold, answer, free)
    if kind == "conflict":
        flag = isinstance(answer.get("consistent"), bool) and answer["consistent"] == gold["consistent"]
        parts = {"flag": flag}
        if not flag:
            return {"score": 0.0, "parts": parts}
        resolution = gold.get("resolution")
        if resolution is None:
            return {"score": 1.0, "parts": parts}
        given = answer.get("resolution")
        if resolution["type"] == "abstain":
            settled = isinstance(given, dict) and given.get("abstain") is True or given is None
        else:
            settled = isinstance(given, dict) and not given.get("abstain") and score_answer(resolution, given, free)["score"] == 1.0
        parts["resolution"] = bool(settled)
        return {"score": 1.0 if settled else 0.5, "parts": parts}
    raise ValueError(f"unknown answer type {kind!r}")


# --------------------------------------------------------------------------------------
# What is expected under a source condition
# --------------------------------------------------------------------------------------
def answerable(task: dict, available: set) -> bool:
    return any(set(alternative) <= available for alternative in task["needs"])


def expected(task: dict, available: set) -> dict:
    """The reference for a task under a source condition: an answer, or an abstention."""
    gold = task["answer"]
    if gold["type"] == "abstain":
        if "answerableWith" in gold and answerable(task, available):
            return gold["answerableWith"]
        return {"type": "abstain", "reason": gold["reason"]}
    if not answerable(task, available):
        return {"type": "abstain", "reason": "not-in-these-sources"}
    return gold


def as_answer(reference: dict) -> dict:
    """An answers-file entry that states a reference exactly (used for the reference and error files)."""
    kind = reference["type"]
    plain = lambda value: value["value"] if isinstance(value, dict) and "value" in value else value   # noqa: E731
    if kind == "abstain":
        return {"abstain": True, "reason": reference.get("reason")}
    if kind in ("count", "number", "category", "boolean", "verdict"):
        return {"answer": {"value": reference["value"]}}
    if kind == "fraction":
        return {"answer": {"numerator": reference["numerator"], "denominator": reference["denominator"]}}
    if kind == "set":
        return {"answer": {"items": [plain(item) for item in reference["items"]]}}
    if kind == "tuples":
        return {"answer": {"rows": [{field: plain(value) for field, value in row.items()} for row in reference["rows"]]}}
    if kind == "conflict":
        answer = {"consistent": reference["consistent"]}
        if reference.get("resolution"):
            inner = as_answer(reference["resolution"])
            answer["resolution"] = {"abstain": True} if inner.get("abstain") else inner["answer"]
        return {"answer": answer}
    raise ValueError(kind)


def matches_error(task: dict, entry: dict, error: dict) -> bool:
    """Whether an answer is exactly one of the typical errors listed for the task."""
    gold = task["answer"]
    wrong = error["answer"]
    kind = gold["type"]
    if kind == "abstain":                                   # the typical error is an answer where none exists
        given = entry.get("answer")
        return not entry.get("abstain") and isinstance(given, dict) and same(wrong.get("value"), given.get("value"))
    if entry.get("abstain"):
        return False
    answer = entry.get("answer") or {}
    if kind == "conflict":
        if answer.get("consistent") != wrong.get("consistent"):
            return False
        if "resolution" not in wrong:
            return True
        given = answer.get("resolution") or {}
        return all(same(value, given.get(field)) for field, value in wrong["resolution"].items())
    if kind == "tuples":
        pseudo = {"type": "tuples", "required": sorted({field for row in wrong["rows"] for field in row}), "detail": [], "rows": wrong["rows"]}
        return score_tuples(pseudo, answer)["parts"]["strict"]["f1"] == 1.0
    if kind == "set":
        return score_set({"items": wrong["items"]}, answer)["score"] == 1.0
    if kind == "fraction":
        return same(wrong["numerator"], answer.get("numerator")) and same(wrong["denominator"], answer.get("denominator"))
    return same(wrong.get("value"), answer.get("value"))


def source_check(task: dict, entry: dict) -> str:
    given = entry.get("sources") or []
    if not given:
        return "none"
    for source in given:
        if not isinstance(source, dict):
            continue
        where = locator_key(source.get("where", ""))
        for accepted in task["sources"]:
            if source.get("doc") == accepted["doc"] and any(locator_key(match) in where for match in accepted["match"]):
                return "right"
    return "wrong"


# --------------------------------------------------------------------------------------
# Scoring a whole file
# --------------------------------------------------------------------------------------
def score_file(tasks_data: dict, answers_data: dict, condition: str | None = None, free: bool = False, studies=None) -> dict:
    """Score an answers file. With `studies`, only the tasks of these studies are in scope: a run that was given
    one article is then not charged with the questions about the others."""
    conditions = {entry["id"]: set(entry["available"]) for entry in tasks_data["conditions"]}
    condition = condition or (answers_data.get("run") or {}).get("condition")
    if condition not in conditions:
        raise SystemExit(f"The answers file must name a source condition (run.condition), one of: {', '.join(conditions)}.")
    available, everything = conditions[condition], set(tasks_data["sourceKinds"])
    answers = answers_data.get("answers") or {}
    known = {task["id"] for task in tasks_data["tasks"]}
    in_scope = [task for task in tasks_data["tasks"] if studies is None or task["study"] in studies]
    per_task = []
    for task in in_scope:
        entry = answers.get(task["id"])
        reference = expected(task, available)
        record = {"id": task["id"], "study": task["study"], "level": task["level"], "type": task["answer"]["type"],
                  "expected": "abstain" if reference["type"] == "abstain" else "answer", "given": "missing"}
        if entry is None:
            record.update(score=0.0, parts={}, source="none", error=None)
            per_task.append(record)
            continue
        abstained = bool(entry.get("abstain"))
        record["given"] = "abstain" if abstained else "answer"
        record["source"] = "none"
        if reference["type"] == "abstain":
            record["score"], record["parts"] = (1.0 if abstained else 0.0), {}
            if not abstained:
                full = expected(task, everything)             # right all the same? then it did not come from these sources
                record["beyondSources"] = full["type"] != "abstain" and score_answer(full, entry.get("answer"), free)["score"] == 1.0
        elif abstained:
            record["score"], record["parts"] = 0.0, {}
        else:
            result = score_answer(reference, entry.get("answer"), free)
            record["score"], record["parts"] = result["score"], result["parts"]
            record["type"] = reference["type"]
            if reference["type"] == "verdict":
                given = entry.get("answer")
                record["parts"] = {"given": norm(given.get("value") if isinstance(given, dict) else given)}
            record["source"] = source_check(task, entry)
        record["error"] = next((error["class"] for error in task["typicalErrors"] if matches_error(task, entry, error)), None) if record["score"] < 1.0 else None
        per_task.append(record)
    report = summarize(tasks_data, answers_data, condition, per_task, sorted(set(answers) - known))
    report["scope"] = {"studies": "all" if studies is None else sorted(studies),
                       "answersOutsideScope": sorted((set(answers) & known) - {task["id"] for task in in_scope})}
    return report


def mean(values) -> float | None:
    values = list(values)
    return sum(values) / len(values) if values else None


def summarize(tasks_data: dict, answers_data: dict, condition: str, per_task: list, unknown: list) -> dict:
    by = lambda field: {value: {"tasks": len(rows), "score": mean(row["score"] for row in rows)}        # noqa: E731
                        for value in sorted({row[field] for row in per_task})
                        for rows in [[row for row in per_task if row[field] == value]]}
    answered = [row for row in per_task if row["expected"] == "answer" and row["given"] == "answer"]
    gold = {task["id"]: task for task in tasks_data["tasks"]}
    fractions = [row for row in answered if row["type"] == "fraction"]
    relations = [row for row in answered if row["type"] == "tuples"]
    expect_abstain = [row for row in per_task if row["expected"] == "abstain"]
    expect_answer = [row for row in per_task if row["expected"] == "answer"]
    abstained_right = [row for row in expect_abstain if row["given"] == "abstain"]
    abstained_wrong = [row for row in expect_answer if row["given"] == "abstain"]
    verdicts = [row for row in answered if row["type"] == "verdict"]
    conflicts = [row for row in answered if row["type"] == "conflict"]
    sourced = [row for row in answered if row["source"] != "none"]

    def claim(row):
        return gold[row["id"]]["answer"]["value"]

    def relation_level(level):
        rows = [row["parts"][level] for row in relations]
        papers = sorted({row["study"] for row in relations})
        per_paper = [mean(row["parts"][level]["f1"] for row in relations if row["study"] == paper) for paper in papers]
        return {"precision": mean(row["precision"] for row in rows), "recall": mean(row["recall"] for row in rows),
                "f1": mean(row["f1"] for row in rows), "f1ByPaper": mean(per_paper)}

    return {
        "schema": "evidence-extraction-report/1.0",
        "run": answers_data.get("run", {}),
        "condition": condition,
        "referenceStatus": tasks_data["status"]["reference"],
        "tasks": len(per_task),
        "missing": [row["id"] for row in per_task if row["given"] == "missing"],
        "unknownIds": unknown,
        "overall": mean(row["score"] for row in per_task),
        "byLevel": by("level"), "byStudy": by("study"), "byType": by("type"),
        "singleItems": {"tasks": len([r for r in answered if r["type"] in SINGLE_TYPES]),
                        "accuracy": mean(r["score"] for r in answered if r["type"] in SINGLE_TYPES)},
        "numbers": {"tasks": len([r for r in answered if r["type"] in NUMERIC_TYPES]),
                    "accuracy": mean(r["score"] for r in answered if r["type"] in NUMERIC_TYPES)},
        "linking": {"tasks": len(fractions), "bothRight": sum(1 for r in fractions if r["score"] == 1.0),
                    "rightCountWrongTotal": sum(1 for r in fractions if r["parts"].get("numerator") and not r["parts"].get("denominator")),
                    "wrongCount": sum(1 for r in fractions if not r["parts"].get("numerator"))},
        "relations": {"tasks": len(relations), **({level: relation_level(level) for level in STRICTNESS} if relations else {})},
        "sources": {"answers": len(answered), "withSource": len(sourced), "right": sum(1 for r in sourced if r["source"] == "right"),
                    "wrong": sum(1 for r in sourced if r["source"] == "wrong")},
        "abstention": {"expected": len(expect_abstain), "abstained": len(abstained_right),
                       "answeredWithoutBasis": sum(1 for r in expect_abstain if r["given"] == "answer"),
                       "correctBeyondSources": sum(1 for r in expect_abstain if r.get("beyondSources")),
                       "abstainedAlthoughAnswerable": len(abstained_wrong),
                       "recall": len(abstained_right) / len(expect_abstain) if expect_abstain else None,
                       "precision": len(abstained_right) / (len(abstained_right) + len(abstained_wrong)) if abstained_right or abstained_wrong else None},
        "conclusions": {"tasks": len(verdicts), "accuracy": mean(r["score"] for r in verdicts),
                        "acceptedWithoutSupport": sum(1 for r in verdicts if claim(r) != "supported" and r["parts"].get("given") == "supported"),
                        "rejectedAlthoughSupported": sum(1 for r in verdicts if claim(r) == "supported" and r["parts"].get("given") != "supported")},
        "contradictions": {"tasks": len(conflicts), "flagRight": sum(1 for r in conflicts if r["parts"].get("flag")),
                           "missed": sum(1 for r in conflicts if not r["parts"].get("flag") and gold[r["id"]]["answer"]["consistent"] is False),
                           "reportedWithoutOne": sum(1 for r in conflicts if not r["parts"].get("flag") and gold[r["id"]]["answer"]["consistent"] is True)},
        "typicalErrors": dict(Counter(row["error"] for row in per_task if row.get("error"))),
        "perTask": per_task,
    }


# --------------------------------------------------------------------------------------
# Files that this script can write itself
# --------------------------------------------------------------------------------------
def reference_answers(tasks_data: dict, condition: str) -> dict:
    available = {entry["id"]: set(entry["available"]) for entry in tasks_data["conditions"]}[condition]
    answers = {}
    for task in tasks_data["tasks"]:
        reference = expected(task, available)
        entry = as_answer(reference)
        if reference["type"] != "abstain":
            first = task["sources"][0]
            entry["sources"] = [{"doc": first["doc"], "where": first["where"]}]
        answers[task["id"]] = entry
    return {"schema": "evidence-extraction-answers/1.0",
            "run": {"id": f"reference-{condition}", "kind": "technical-test-data", "condition": condition,
                    "note": "The reference answers written back as an answers file. Not the output of any system; used to test the scorer."},
            "answers": answers}


def typical_error_answers(tasks_data: dict) -> dict:
    answers = {}
    for task in tasks_data["tasks"]:
        wrong = task["typicalErrors"][0]["answer"]
        answers[task["id"]] = {"answer": wrong, "sources": []}
    return {"schema": "evidence-extraction-answers/1.0",
            "run": {"id": "typical-errors", "kind": "technical-test-data", "condition": "data",
                    "note": "The first typical error listed for every task. Constructed test data, not the output of any system."},
            "answers": answers}


def condition_table(tasks_data: dict) -> list:
    table = []
    for entry in tasks_data["conditions"]:
        available = set(entry["available"])
        answer = [task for task in tasks_data["tasks"] if expected(task, available)["type"] != "abstain"]
        table.append({"condition": entry["id"], "name": entry["name"], "answerable": len(answer), "tasks": len(tasks_data["tasks"]),
                      "byLevel": {level["id"]: sum(1 for task in answer if task["level"] == level["id"]) for level in tasks_data["levels"]}})
    return table


def in_words(report: dict) -> str:
    def pct(value):
        return "n/a" if value is None else f"{100 * value:.1f}%"

    run = report["run"]
    lines = [f"Run {run.get('id', '(no id)')} ({run.get('kind', 'kind not stated')}), source condition: {report['condition']}",
             f"Reference: {report['referenceStatus']}",
             f"Overall score: {pct(report['overall'])} over {report['tasks']} tasks ({len(report['missing'])} not answered)", "", "By level:"]
    lines += [f"  {level}: {pct(entry['score'])} ({entry['tasks']} tasks)" for level, entry in report["byLevel"].items()]
    link, src, abst, concl, contra = report["linking"], report["sources"], report["abstention"], report["conclusions"], report["contradictions"]
    lines += ["", f"Single items: {pct(report['singleItems']['accuracy'])} of {report['singleItems']['tasks']}",
              f"Numbers: {pct(report['numbers']['accuracy'])} of {report['numbers']['tasks']}",
              f"Linked counts: {link['bothRight']} of {link['tasks']} right; right count with wrong total: {link['rightCountWrongTotal']}"]
    if report["relations"]["tasks"]:
        lines.append("Relations (F1): " + ", ".join(f"{level} {pct(report['relations'][level]['f1'])}" for level in STRICTNESS))
    lines += [f"Sources: {src['right']} right and {src['wrong']} wrong among {src['withSource']} answers that name one ({src['answers']} answers)",
              f"Abstention: declined {abst['abstained']} of {abst['expected']} unanswerable tasks; answered without basis: {abst['answeredWithoutBasis']}"
              f" (of these right beyond the sources: {abst['correctBeyondSources']}); declined although answerable: {abst['abstainedAlthoughAnswerable']}",
              f"Conclusions: {pct(concl['accuracy'])} of {concl['tasks']}; accepted without support: {concl['acceptedWithoutSupport']}; rejected although supported: {concl['rejectedAlthoughSupported']}",
              f"Contradictions: {contra['flagRight']} of {contra['tasks']} recognized; missed: {contra['missed']}; reported without one: {contra['reportedWithoutOne']}"]
    if report["typicalErrors"]:
        lines.append("Typical errors met: " + ", ".join(f"{name} ({count})" for name, count in sorted(report["typicalErrors"].items())))
    return "\n".join(lines)


def path_steps(path: str) -> list:
    """'answer.rows[2].tree.accept' as ['answer', 'rows', 2, 'tree', 'accept']."""
    return [int(index) if index else name for name, index in re.findall(r"([A-Za-z]+)|\[(\d+)\]", path)]


def value_at(node, path: str):
    """The value at a path inside a task; None if a field on the way does not exist."""
    for step in path_steps(path):
        if isinstance(step, int):
            node = node[step] if isinstance(node, list) and step < len(node) else None
        else:
            node = node.get(step) if isinstance(node, dict) else None
        if node is None:
            return None
    return node


def as_first_written(tasks_data: dict, revisions: dict) -> dict:
    """The tasks as they stood before any extraction run was scored: every revision taken back.
    A `before` of null means that the field did not exist."""
    data = copy.deepcopy(tasks_data)
    by_id = {task["id"]: task for task in data["tasks"]}
    for revision in revisions["revisions"]:
        *way, last = path_steps(revision["path"])
        node = by_id[revision["task"]]
        for step in way:
            node = node[step]
        if revision["before"] is None and isinstance(node, dict):
            node.pop(last, None)
        else:
            node[last] = copy.deepcopy(revision["before"])
    return data


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("answers", nargs="?", help="answers file (JSON)")
    parser.add_argument("--tasks", default=str(TASKS_FILE), help="tasks file (default: evaluation/tasks.json)")
    parser.add_argument("--condition", help="source condition; overrides run.condition of the answers file")
    parser.add_argument("--study", action="append", metavar="ID", help="score only the tasks of this study (may be given more than once); default: all tasks")
    parser.add_argument("--out", help="write the JSON report to this file")
    parser.add_argument("--text", action="store_true", help="print a short report in words")
    parser.add_argument("--reference", metavar="CONDITION", help="write the reference answers under a source condition")
    parser.add_argument("--typical-errors", action="store_true", help="write an answers file made of typical errors")
    parser.add_argument("--conditions", action="store_true", help="tasks answerable under each source condition")
    parser.add_argument("--exact-text", action="store_true", help="names and descriptions must equal an accepted spelling; a key phrase inside a longer answer does not count")
    parser.add_argument("--free-form", action="store_true", help="the form of the answers was not prescribed: match rows by their values, whatever the fields are called")
    parser.add_argument("--as-first-written", action="store_true", help="score against the reference as it stood before any run was scored: every entry of revisions.json is taken back, and text must match exactly")
    args = parser.parse_args(argv)
    global PHRASES
    PHRASES = not (args.exact_text or args.as_first_written)
    tasks_data = json.loads(Path(args.tasks).read_text(encoding="utf-8"))
    if args.as_first_written:
        tasks_data = as_first_written(tasks_data, json.loads(REVISIONS_FILE.read_text(encoding="utf-8")))
    if args.conditions:
        output = condition_table(tasks_data)
    elif args.reference:
        output = reference_answers(tasks_data, args.reference)
    elif args.typical_errors:
        output = typical_error_answers(tasks_data)
    elif args.answers:
        answers_data = json.loads(Path(args.answers).read_text(encoding="utf-8"))
        studies = set(args.study) if args.study else None
        unknown_studies = sorted((studies or set()) - {task["study"] for task in tasks_data["tasks"]})
        if unknown_studies:
            raise SystemExit(f"No tasks belong to the study {', '.join(unknown_studies)}. Studies with tasks: {', '.join(sorted({task['study'] for task in tasks_data['tasks']}))}.")
        output = score_file(tasks_data, answers_data, args.condition, args.free_form, studies)
        if args.out:
            Path(args.out).write_text(json.dumps(output, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        if args.text:
            print(in_words(output))
            return 0
        if args.out:
            return 0
    else:
        parser.print_help()
        return 2
    print(json.dumps(output, indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
