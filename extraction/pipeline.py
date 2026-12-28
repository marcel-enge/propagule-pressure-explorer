#!/usr/bin/env python3
"""Run and evaluate extraction procedures on the tasks of evaluation/tasks.json.

The pipeline is independent of any particular model. It prepares a folder (a "packet") with
instructions and questions, a reader (a language model in a fresh context, or a person) works
on it and writes answers.json, and the pipeline checks, feeds back and scores. The reference
answers never enter a packet.

    python3 extraction/pipeline.py packet --procedure schema --study kizuka2014 --condition figures --out DIR
    python3 extraction/pipeline.py verify ANSWERS.json --sources DIR        do the quotes and places exist?
    python3 extraction/pipeline.py rules ANSWERS.json                       are the answers consistent with each other?
    python3 extraction/pipeline.py feedback ANSWERS.json --sources DIR --out feedback.md
    python3 extraction/pipeline.py merge A.json B.json C.json --out ALL.json
    python3 extraction/pipeline.py evaluate                                 score every run in extraction/runs/
    python3 extraction/pipeline.py judge-packet --out DIR --key FILE        items for a judge who compares answers with the reference
    python3 extraction/pipeline.py judge-score --key FILE J1.json J2.json --out FILE
    python3 extraction/pipeline.py table                                    the scores of the stored runs as a Markdown table
    python3 extraction/pipeline.py check                                    is everything stored about the runs up to date? (writes nothing)
    python3 extraction/pipeline.py selftest                                 test the machinery with constructed data

Procedures (each includes the ones before it):

  1 direct    questions and a generic description of the answer form
  2 schema    in addition the expected structure of every answer (field names, kinds of value)
  3 sources   in addition a place and a verbatim quote for every answer, checked by `verify`; one revision
  4 rules     in addition the consistency rules of `rules`; one revision
  5 critique  in addition the review of a second, independent reader; one revision

The articles are not part of this repository. Whoever runs the pipeline puts them into the
folder `sources/` of a packet, as text files named by document id (see SOURCES.md of a packet).

Python 3.9 or later, standard library only.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "evaluation"))
import score  # noqa: E402

TASKS = json.loads((ROOT / "evaluation" / "tasks.json").read_text(encoding="utf-8"))
PROCEDURES = ["direct", "schema", "sources", "rules", "critique"]
STUDIES = ["drake2005", "kizuka2014", "armstrong2027"]
DOCUMENTS = {"drake2005": ["drake2005"], "kizuka2014": ["kizuka2014"], "armstrong2027": ["armstrong2027", "armstrong2027-suppl", "armstrong2027-data"]}
PACKET_KEYS = {"id", "study", "question", "answerFormat"}          # nothing else of a task may enter a packet
REASONS = ("not-reported", "not-observed", "not-identifiable")
VERDICTS = tuple(TASKS["verdicts"])
QUOTE_WORDS = 25


# --------------------------------------------------------------------------------------
# Packets
# --------------------------------------------------------------------------------------
def answer_format(task: dict) -> dict:
    """The structure an answer is expected to have, without any value of the reference."""
    gold = task["answer"]
    kind = gold.get("asks", gold["type"]) if gold["type"] == "abstain" else gold["type"]
    if kind == "count":
        return {"value": "<whole number>"}
    if kind == "number":
        return {"value": "<number>"}
    if kind == "fraction":
        return {"numerator": "<whole number>", "denominator": "<whole number>"}
    if kind == "category":
        return {"value": "<a few words>"}
    if kind == "boolean":
        return {"value": "<true or false>"}
    if kind == "verdict":
        return {"value": "<supported, contradicted or not-supported>"}
    if kind == "set":
        return {"items": ["<item>", "…"]}
    if kind == "tuples":
        fields = gold["required"] + gold.get("detail", [])
        return {"rows": [{field: "<value>" for field in fields}, "…"]}
    if kind == "conflict":
        return {"consistent": "<true or false>", "resolution": "<only if not consistent: the value that holds, as {\"value\": …} or {\"numerator\": …, \"denominator\": …}; or {\"abstain\": true} if the files do not settle it>"}
    raise ValueError(kind)


def questions_for(study: str, procedure: str) -> list:
    rows = []
    for task in TASKS["tasks"]:
        if task["study"] != study and study != "all":
            continue
        row = {"id": task["id"], "study": task["study"], "question": task["question"]}
        if PROCEDURES.index(procedure) >= 1:
            row["answerFormat"] = answer_format(task)
        rows.append(row)
    return rows


def build_packet(procedure: str, study: str, condition: str, out: Path) -> dict:
    """Write the instructions and questions of one packet. Returns what was written."""
    available = next(entry for entry in TASKS["conditions"] if entry["id"] == condition)
    out.mkdir(parents=True, exist_ok=True)
    (out / "sources").mkdir(exist_ok=True)
    prompts = HERE / "prompts"
    parts = [(prompts / "common.md").read_text(encoding="utf-8"),
             (prompts / ("direct.md" if procedure == "direct" else "schema.md")).read_text(encoding="utf-8")]
    if PROCEDURES.index(procedure) >= 2:
        parts.append((prompts / "sources.md").read_text(encoding="utf-8"))
    (out / "INSTRUCTIONS.md").write_text("\n".join(parts), encoding="utf-8")
    studies = STUDIES if study == "all" else [study]
    documents = [doc for entry in studies for doc in DOCUMENTS[entry]
                 if not (doc.endswith("-suppl") and "supplement" not in available["available"]) and not (doc.endswith("-data") and "data" not in available["available"])]
    questions = {"schema": "evidence-extraction-questions/1.0", "procedure": procedure, "study": study, "condition": condition,
                 "documents": documents, "questions": questions_for(study, procedure)}
    (out / "questions.json").write_text(json.dumps(questions, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    lines = ["# Sources for this packet", "",
             f"Source condition: **{available['name']}**. Put into this folder's `sources/` only what the condition allows:", ""]
    kinds = {"abstract": "the abstract", "text": "the full text (sections and their headings)", "table": "the tables, as text",
             "figure": "the figures as image files, with their captions in the text", "supplement": "the supplementary file", "data": "the archived data file and analysis script"}
    for kind in available["available"]:
        lines.append(f"- {kinds[kind]}")
    lines += ["", "One text file per document, named by its id: " + ", ".join(f"`sources/{doc}.txt`" for doc in documents) + ".",
              "Figures as `sources/<document id>.fig<number>.png` (or .jpg).", "",
              "The articles are not distributed with this repository; their addresses are in the main README."]
    (out / "SOURCES.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return questions


# --------------------------------------------------------------------------------------
# Check 1: do the quotes and places exist? (needs the sources, not the reference)
# --------------------------------------------------------------------------------------
def squash(text: str) -> str:
    text = str(text).lower()
    for old, new in (("‘", "'"), ("’", "'"), ("“", '"'), ("”", '"'), ("–", "-"), ("—", "-"), ("−", "-"), ("\u00a0", " ")):
        text = text.replace(old, new)
    return re.sub(r"\s+", " ", text).strip()


def numbers_in(value) -> list:
    """Every number that an answer states (also inside rows and fractions)."""
    found = []
    if isinstance(value, bool) or value is None:
        return found
    if isinstance(value, (int, float)):
        return [value]
    if isinstance(value, dict):
        for key, item in value.items():
            if key not in ("abstain", "reason"):
                found += numbers_in(item)
    elif isinstance(value, list):
        for item in value:
            found += numbers_in(item)
    return found


CARDINALS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()
ORDINALS = "zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split()
OTHER_WORDS = {1: ["once", "single"], 2: ["twice", "both"]}


def number_spellings(number) -> set:
    """Ways in which a text can state a number: digits, digits with thousands separators and, up to twenty,
    words ('two', 'second', 'twice'). Articles write small numbers out."""
    forms = {repr(number), str(number)}
    if float(number).is_integer():
        whole = int(number)
        forms |= {str(whole), f"{whole:,}"}
        if 0 <= whole < len(CARDINALS):
            forms.add(CARDINALS[whole])
        if 0 < whole < len(ORDINALS):
            forms.add(ORDINALS[whole])
        forms |= set(OTHER_WORDS.get(whole, []))
    return {form.lower() for form in forms}


def states_number(text: str, number) -> bool:
    """Whether a text states a number, as digits or as a word (whole words and whole numbers only)."""
    return any(re.search(rf"(?<![\w.,]){re.escape(form)}(?![\w])" if form[0].isalpha() else rf"(?<![\d.,]){re.escape(form)}(?![\d])", text)
               for form in number_spellings(number))


def verify_sources(answers: dict, sources: Path) -> dict:
    """For every answer: is the document there, does the place exist, is the quote in the text, does it hold a stated number?"""
    texts = {path.stem: squash(path.read_text(encoding="utf-8", errors="replace")) for path in sorted(sources.glob("*.txt"))}
    figures = defaultdict(set)
    for path in sources.iterdir():
        match = re.match(r"(.+)\.fig(\w+)\.(png|jpe?g)$", path.name)
        if match:
            figures[match.group(1)].add(match.group(2).lower())
    report = {}
    for tid, entry in answers.items():
        if entry.get("abstain"):
            continue
        points = []
        given = entry.get("sources") or []
        if not given:
            points.append("no source is named")
        for source in given:
            doc, where, quote = source.get("doc"), str(source.get("where", "")), source.get("quote")
            if doc not in texts:
                points.append(f"document ‘{doc}’ is not among the files")
                continue
            key = score.locator_key(where)
            figure = re.match(r"fig(\w+)", key)
            table = re.search(r"table ?(\d+)", where.lower())
            if figure:
                number = re.match(r"(s?\d+)", figure.group(1))
                if number and figures[doc] and number.group(1) not in figures[doc] and f"fig. {number.group(1)}" not in texts[doc] and f"figure {number.group(1)}" not in texts[doc]:
                    points.append(f"‘{where}’: the files hold no such figure")
            elif table:
                if f"table {table.group(1)}" not in texts[doc]:
                    points.append(f"‘{where}’: the files hold no such table")
            elif not quote:
                points.append(f"‘{where}’: a place in the text needs a verbatim quote")
            if quote:
                if len(str(quote).split()) > QUOTE_WORDS:
                    points.append(f"the quote from ‘{where}’ has more than {QUOTE_WORDS} words")
                if squash(quote) not in texts[doc]:
                    points.append(f"the quote from ‘{where}’ does not occur in the file of ‘{doc}’")
        quotes = " ".join(squash(source.get("quote", "")) for source in given)
        from_text_only = given and all(source.get("quote") for source in given)
        if from_text_only:
            for number in numbers_in(entry.get("answer")):
                if not states_number(quotes, number):
                    points.append(f"the number {number} of the answer is not in the quoted text")
                    break
        if points:
            report[tid] = points
    return report


# --------------------------------------------------------------------------------------
# Check 2: are the answers consistent with each other? (needs neither sources nor reference)
# --------------------------------------------------------------------------------------
def value(answers: dict, tid: str, *path):
    """A value of an answer, or None if the question was declined or the value is missing."""
    entry = answers.get(tid)
    if not entry or entry.get("abstain"):
        return None
    current = entry.get("answer")
    for step in path:
        try:
            current = current[step]
        except (KeyError, IndexError, TypeError):
            return None
    return score.as_number(current) if not isinstance(current, (list, dict)) else current


def rows_of(answers: dict, tid: str) -> list:
    rows = value(answers, tid, "rows")
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def consistency(answers: dict) -> dict:
    """Rules that any correct set of answers has to satisfy. They state relations between questions, not answers."""
    report = defaultdict(list)
    by_id = {task["id"]: task for task in TASKS["tasks"]}

    def both(*values):
        return all(item is not None for item in values)

    # form of single answers ----------------------------------------------------------------
    for tid, entry in answers.items():
        task = by_id.get(tid)
        if not task:
            report[tid].append("unknown question id")
            continue
        if entry.get("abstain"):
            if entry.get("answer") not in (None, {}):
                report[tid].append("an abstention and an answer at once")
            if entry.get("reason") not in REASONS:
                report[tid].append("an abstention needs one of the reasons " + ", ".join(REASONS))
            continue
        answer = entry.get("answer")
        if not isinstance(answer, dict):
            report[tid].append("the answer is not an object")
            continue
        numerator, denominator = score.as_number(answer.get("numerator")), score.as_number(answer.get("denominator"))
        if "numerator" in answer or "denominator" in answer:
            if not both(numerator, denominator) or denominator <= 0 or numerator < 0 or numerator > denominator:
                report[tid].append("a count out of a total needs 0 ≤ count ≤ total and a total above 0")
        kind = task["answer"].get("asks", task["answer"]["type"])
        if kind == "verdict" and score.norm(answer.get("value")) not in VERDICTS:
            report[tid].append("the verdict must be one of " + ", ".join(VERDICTS))
        if kind == "conflict":
            if not isinstance(answer.get("consistent"), bool):
                report[tid].append("‘consistent’ must be true or false")
            elif answer["consistent"] and answer.get("resolution"):
                report[tid].append("statements that agree need no resolution")
        for row in answer.get("rows", []) if isinstance(answer.get("rows"), list) else []:
            if isinstance(row, dict) and "p" in row:
                p = score.as_number(re.sub(r"^[p\s]*[<=>≤≥]\s*", "", str(row["p"]).strip()))
                if p is None or not 0 <= p <= 1:
                    report[tid].append(f"‘{row['p']}’ is not a p-value")
            if isinstance(row, dict) and both(score.as_number(row.get("occupied")), score.as_number(row.get("of"))) and score.as_number(row["occupied"]) > score.as_number(row["of"]):
                report[tid].append("more occupied pools than pools in a group")

    # relations between questions --------------------------------------------------------------
    units = {"drake2005": value(answers, "D-L1-01", "value"), "kizuka2014": value(answers, "K-L1-01", "value"), "armstrong2027": value(answers, "A-L1-01", "value")}
    for tid, entry in answers.items():
        task = by_id.get(tid)
        if task and not entry.get("abstain") and isinstance(entry.get("answer"), dict):
            total = units.get(task["study"])
            denominator = score.as_number(entry["answer"].get("denominator"))
            if both(total, denominator) and denominator > total:
                report[tid].append(f"the total ({denominator:g}) exceeds the number of units you give for the study ({total:g})")
    ponds = units["kizuka2014"]
    connected, connected_of = value(answers, "K-L2-01", "numerator"), value(answers, "K-L2-01", "denominator")
    other, other_of = value(answers, "K-L2-03", "numerator"), value(answers, "K-L2-03", "denominator")
    if both(ponds, connected_of, other_of) and connected_of + other_of != ponds:
        report["K-L2-03"].append("ponds with and without reservoir water (K-L2-01, K-L2-03) do not add up to your number of ponds (K-L1-01)")
    share, share_of = value(answers, "K-L2-02", "numerator"), value(answers, "K-L2-02", "denominator")
    if both(share, connected) and share != connected:
        report["K-L2-02"].append("the count differs from the one you give in K-L2-01 for the same ponds")
    if both(share_of, ponds) and share_of != ponds:
        report["K-L2-02"].append("a share of all ponds needs your number of ponds (K-L1-01) as its total")
    split = value(answers, "K-L3-02", "value")
    if both(split, other_of) and split != other_of:
        report["K-L3-02"].append("differs from the number of ponds without reservoir water that you give in K-L2-03")
    table = [score.as_number(row.get("ponds")) for row in rows_of(answers, "K-L5-01")]
    if len(table) == 4 and both(*table, ponds) and sum(table) != ponds:
        report["K-L5-01"].append("the four cells do not add up to your number of ponds (K-L1-01)")
    with_bluegill = next((score.as_number(row.get("ponds")) for row in rows_of(answers, "K-L5-03") if "table" in score.norm(row.get("source", ""))), None)
    if both(with_bluegill, connected, other) and connected + other != with_bluegill:
        report["K-L5-03"].append("ponds with Bluegill among connected and unconnected ponds (K-L2-01, K-L2-03) do not add up to the number from Table 1")
    pools = units["armstrong2027"]
    groups = rows_of(answers, "A-L2-02")
    sizes = [score.as_number(row.get("of")) for row in groups]
    if groups and both(*sizes, pools) and sum(sizes) != pools:
        report["A-L2-02"].append("the group sizes do not add up to your number of pools (A-L1-01)")
    stages = {score.norm(row.get("stage", "")): score.as_number(row.get("pools")) for row in rows_of(answers, "A-L4-02")}
    before = next((count for stage, count in stages.items() if "before" in stage or "prior" in stage), None)
    lost = next((count for stage, count in stages.items() if "lost" in stage or "extirpat" in stage), None)
    if both(before, lost) and lost > before:
        report["A-L4-02"].append("more pools lost hydrilla than held it")
    extirpated, extirpated_of = value(answers, "A-L2-03", "numerator"), value(answers, "A-L2-03", "denominator")
    if both(before, lost, extirpated, extirpated_of) and (extirpated, extirpated_of) != (lost, before):
        report["A-L2-03"].append("differs from the counts you give in A-L4-02 for the same pools")
    if both(before, sum(score.as_number(row.get("occupied")) or 0 for row in groups) if groups else None) and len(groups) == 6:
        if sum(score.as_number(row.get("occupied")) or 0 for row in groups) != before:
            report["A-L2-02"].append("the occupied pools of the six groups do not add up to the number before the flood that you give in A-L4-02")
    populations, extinct = units["drake2005"], value(answers, "D-L3-02", "value")
    if both(populations, extinct) and extinct > populations:
        report["D-L3-02"].append("more populations than the study had (D-L1-01)")
    sizes = value(answers, "D-L1-03", "items")
    same_rate = value(answers, "D-L5-01", "value")
    if isinstance(sizes, list) and both(same_rate) and same_rate > len(sizes) ** 2:
        report["D-L5-01"].append("more combinations than the design has")
    rate = rows_of(answers, "D-L3-01")
    if rate and both(score.as_number(rate[0].get("min")), score.as_number(rate[0].get("max"))) and score.as_number(rate[0]["min"]) > score.as_number(rate[0]["max"]):
        report["D-L3-01"].append("the smallest rate exceeds the largest")
    return dict(report)


def feedback_text(verify: dict, rules: dict, critique: dict | None = None) -> str:
    lines = ["# Points to check", ""]
    ids = sorted(set(verify) | set(rules) | {tid for tid, entry in (critique or {}).items() if not entry.get("agree", True)})
    if not ids:
        return "# Points to check\n\nThe automatic checks found nothing to object to.\n"
    for tid in ids:
        lines.append(f"## {tid}")
        lines += [f"- source check: {point}" for point in verify.get(tid, [])]
        lines += [f"- consistency: {point}" for point in rules.get(tid, [])]
        if critique and not critique.get(tid, {}).get("agree", True):
            lines.append(f"- second reader: {critique[tid].get('reason', 'disagrees, without a reason')}")
        lines.append("")
    return "\n".join(lines)


# --------------------------------------------------------------------------------------
# Merging, publishing and evaluating runs
# --------------------------------------------------------------------------------------
def merge(files: list) -> dict:
    answers = {}
    for path in files:
        for tid, entry in json.loads(Path(path).read_text(encoding="utf-8")).get("answers", {}).items():
            if tid in answers:
                raise SystemExit(f"{tid} is answered in two files")
            answers[tid] = entry
    return {"schema": "evidence-extraction-answers/1.0", "answers": answers}


def without_quotes(answers_data: dict) -> dict:
    """Replace verbatim quotes by their length and a checksum, so that a published run reproduces no article text."""
    out = json.loads(json.dumps(answers_data))
    for entry in out.get("answers", {}).values():
        for source in entry.get("sources") or []:
            if isinstance(source, dict) and "quote" in source:
                quote = str(source.pop("quote"))
                source["quoteRemoved"] = {"words": len(quote.split()), "sha256": hashlib.sha256(quote.encode("utf-8")).hexdigest()}
    return out


def agreement(first: dict, second: dict) -> dict:
    """How far two answer files agree: same decision to answer or decline, and same answer."""
    ids = sorted(set(first) & set(second))
    same_decision = sum(1 for tid in ids if bool(first[tid].get("abstain")) == bool(second[tid].get("abstain")))
    same_answer = sum(1 for tid in ids if json.dumps(first[tid].get("answer"), sort_keys=True) == json.dumps(second[tid].get("answer"), sort_keys=True)
                      and bool(first[tid].get("abstain")) == bool(second[tid].get("abstain")))
    return {"questions": len(ids), "sameDecision": same_decision, "sameAnswer": same_answer}


REVISIONS = json.loads((ROOT / "evaluation" / "revisions.json").read_text(encoding="utf-8"))
FIRST_WRITTEN = score.as_first_written(TASKS, REVISIONS)


def scored(answers_data: dict, run: dict, first_written: bool = False, exact_text: bool = False) -> dict:
    """The report of a run against the reference as revised or, with `first_written`, against the reference as it
    stood before any run was scored (exact text). With `exact_text` the revised reference is used, but names and
    descriptions must equal an accepted spelling. Answers of the procedure 'direct' are matched by their values."""
    data = dict(answers_data)
    data["run"] = {"id": run["id"], "kind": run["kind"], "condition": run["condition"]}
    studies = None if run.get("study", "all") == "all" else {run["study"]}        # a run on one article answers for that article's tasks only
    score.PHRASES = not (first_written or exact_text)
    try:
        return score.score_file(FIRST_WRITTEN if first_written else TASKS, data, free=run["procedure"] == "direct", studies=studies)
    finally:
        score.PHRASES = True


def task_scores(report: dict) -> dict:
    """Every task in the scope of the run; a task that the run left out counts with a score of zero."""
    return {row["id"]: row for row in report["perTask"]}


def propagation(now: dict) -> dict:
    """Conclusions set against the extracted items they rest on: the tasks of lower levels that name one of the
    same records of the evidence file. A wrong conclusion on right items is an error of reasoning; a wrong
    conclusion on a wrong item may have been carried over from it."""
    cells = Counter()
    for task in TASKS["tasks"]:
        if task["level"] != "L7" or task["id"] not in now:
            continue
        linked = [other["id"] for other in TASKS["tasks"] if other["level"] not in ("L7", "L8") and set(other["records"]) & set(task["records"])]
        answered = [tid for tid in linked if tid in now]
        if not answered:
            continue
        right = now[task["id"]]["score"] == 1.0
        clean = all(now[tid]["score"] == 1.0 for tid in answered)
        cells[("right" if right else "wrong") + ("AllItemsRight" if clean else "AnItemWrong")] += 1
    return {"conclusionsWithLinkedItems": sum(cells.values()),
            **{key: cells[key] for key in ("rightAllItemsRight", "rightAnItemWrong", "wrongAllItemsRight", "wrongAnItemWrong")}}


def side_by_side(first: dict, second: dict, only=None) -> dict:
    """Two runs on the questions they share: the same decision to answer or decline, and the same score."""
    ids = sorted(tid for tid in set(first) & set(second) if only is None or tid in only)
    full = lambda row: row["score"] == 1.0                                                        # noqa: E731
    return {"questions": len(ids),
            "sameDecision": sum(1 for tid in ids if first[tid]["given"] == second[tid]["given"]),
            "bothFullScore": sum(1 for tid in ids if full(first[tid]) and full(second[tid])),
            "onlyFirstFull": sorted(tid for tid in ids if full(first[tid]) and not full(second[tid])),
            "onlySecondFull": sorted(tid for tid in ids if full(second[tid]) and not full(first[tid])),
            "neitherFull": sorted(tid for tid in ids if not full(first[tid]) and not full(second[tid]))}


def evaluate_runs(runs_dir: Path, write_reports: bool = True) -> dict:
    """Score every run folder (run.json + answers.json) and put the results side by side."""
    results, schema_step = [], {}
    for folder in sorted(path for path in runs_dir.iterdir() if (path / "run.json").exists()):
        run = json.loads((folder / "run.json").read_text(encoding="utf-8"))
        answers = json.loads((folder / "answers.json").read_text(encoding="utf-8"))
        revised, first = scored(answers, run), scored(answers, run, first_written=True)
        if write_reports:
            (folder / "report.json").write_text(json.dumps(revised, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        now, then = task_scores(revised), task_scores(first)
        schema_step[run["id"]] = now                    # replaced below for a run that a second reader's review changed
        expect_abstain = [r for r in now.values() if r["expected"] == "abstain"]
        expect_answer = [r for r in now.values() if r["expected"] == "answer"]
        row = {"run": run["id"], "kind": run["kind"], "study": run["study"], "procedure": run["procedure"], "regime": run["regime"],
               "condition": run["condition"], "repeat": run.get("repeat", 1), "calls": run.get("calls"), "tasks": len(now),
               "answered": sum(1 for r in now.values() if r["given"] == "answer"), "declined": sum(1 for r in now.values() if r["given"] == "abstain"),
               "leftOut": sorted(tid for tid, r in now.items() if r["given"] == "missing"),
               "scoreAsFirstWritten": score.mean(r["score"] for r in then.values()),
               "scoreExactText": score.mean(r["score"] for r in task_scores(scored(answers, run, exact_text=True)).values()),
               "scoreAsRevised": score.mean(r["score"] for r in now.values()),
               "matchedByValues": run["procedure"] == "direct",
               "belowFullAsFirstWritten": sorted(tid for tid, r in then.items() if r["score"] < 1.0),
               "belowFullAsRevised": sorted(tid for tid, r in now.items() if r["score"] < 1.0),
               "byLevel": {level: entry["score"] for level, entry in revised["byLevel"].items()},
               "linking": revised["linking"], "relationsMedium": (revised["relations"].get("medium") or {}).get("f1"),
               "sources": revised["sources"],
               "abstention": {"expectedToDecline": len(expect_abstain), "declined": sum(1 for r in expect_abstain if r["given"] == "abstain"),
                              "answeredWithoutBasis": sum(1 for r in expect_abstain if r["given"] == "answer"),
                              "ofTheseEqualToTheReference": sum(1 for r in expect_abstain if r.get("beyondSources")),
                              "declinedAlthoughAnswerable": sorted(r["id"] for r in expect_answer if r["given"] == "abstain")},
               "conclusions": revised["conclusions"],
               "contradictions": revised["contradictions"], "typicalErrors": revised["typicalErrors"],
               "propagation": propagation(now), "steps": run.get("steps"), "effort": run.get("effort")}
        critique_file = folder / "critique.json"
        if critique_file.exists():                     # how well did the second reader's objections match the reference?
            critique = json.loads(critique_file.read_text(encoding="utf-8"))["critique"]
            before_file = folder / "answers_before_critique.json"
            earlier = task_scores(scored(json.loads(before_file.read_text(encoding="utf-8")), run)) if before_file.exists() else now
            schema_step[run["id"]] = earlier
            flagged = {tid for tid, entry in critique.items() if not entry.get("agree", True)}
            row["critic"] = {"answersReviewed": len(earlier), "objections": len(flagged & set(earlier)),
                             "objectionsToAnswersBelowFullScore": sum(1 for tid in flagged if tid in earlier and earlier[tid]["score"] < 1.0),
                             "objectionsToAnswersAtFullScore": sum(1 for tid in flagged if tid in earlier and earlier[tid]["score"] == 1.0),
                             "answersBelowFullScoreNotObjectedTo": sorted(tid for tid, r in earlier.items() if r["score"] < 1.0 and tid not in flagged)}
        results.append(row)

    def one(**wanted):
        found = [row["run"] for row in results if all(row.get(key) == value for key, value in wanted.items())]
        return found[0] if len(found) == 1 else None

    comparisons = []
    for study in STUDIES:
        tasks_of_study = {task["id"] for task in TASKS["tasks"] if task["study"] == study}
        chain = one(study=study, regime="per-paper", repeat=1, condition="figures", matchedByValues=False)
        again = one(study=study, regime="per-paper", repeat=2, condition="figures", matchedByValues=False)
        direct = one(study=study, regime="per-paper", procedure="direct")
        joint = one(study="all", regime="joint", condition="figures")
        # the chain is compared as it stood before the second reader's review, which is the step that the other runs also made
        for kind, first, second in (("two independent runs of the same procedure", chain, again), ("with and without the answer structure", chain, direct),
                                    ("one article per context against three articles in one context", chain, joint)):
            if first and second:
                comparisons.append({"study": study, "what": kind, "first": first, "second": second,
                                    **side_by_side(schema_step[first], schema_step[second], tasks_of_study)})
    return {"schema": "evidence-extraction-results/1.1", "referenceStatus": TASKS["status"]["reference"],
            "scores": {"scoreAsFirstWritten": "against the reference before any run was scored; names and descriptions must equal an accepted spelling",
                       "scoreExactText": "against the revised reference, but names and descriptions must equal an accepted spelling; the difference to scoreAsFirstWritten is what the revisions of the reference changed, the difference to scoreAsRevised is what the wording rule changed",
                       "scoreAsRevised": "against the reference after the changes listed in evaluation/revisions.json, each of which was prompted by one of these runs; not an independent measurement",
                       "matchedByValues": "answers of the procedure ‘direct’ have no prescribed form and are matched by their values; a table that is arranged differently from the reference loses points although its content may be right"},
            "runs": results, "comparisons": comparisons}


# --------------------------------------------------------------------------------------
# A second opinion: a judge that compares answers with the reference
# --------------------------------------------------------------------------------------
JUDGE_VERDICTS = ("equivalent", "partly", "different")


def reference_for_judge(task: dict, condition: str) -> dict:
    """What a judge is shown of a task: the response expected under the run's source condition, how it was set,
    and what else is accepted."""
    available = set(next(entry for entry in TASKS["conditions"] if entry["id"] == condition)["available"])
    wanted = score.expected(task, available)
    if wanted["type"] == "abstain":
        return {"expected": "The reader should decline: the sources given to the reader do not hold the answer."}
    shown = {key: value for key, value in wanted.items() if key not in ("alternativeForms",)}
    out = {"expected": shown, "criteria": task["criteria"]}
    if wanted.get("alternativeForms"):
        out["alsoAccepted"] = [{"rows": form["rows"], "why": form["why"]} for form in wanted["alternativeForms"]]
    return out


def judge_items(runs_dir: Path, seed: int = 1, agreed: int = 20, errors: int = 20, restated: int = 10) -> tuple:
    """Items for a judge, and the key that says where each comes from (the key is not shown to the judge).

    disputed   every answer of every run that is below full score against the reference as first written or as revised
    agreed     a sample of answers at full score under both
    error      constructed: typical errors listed in the tasks, presented like answers (known to be different)
    reference  constructed: reference answers presented like answers (known to be equivalent)

    The constructed items are technical test data. They measure whether the judge recognizes known cases, not
    how any reader performs."""
    import random
    rng = random.Random(seed)
    by_id = {task["id"]: task for task in TASKS["tasks"]}
    disputed, full = [], []
    for folder in sorted(path for path in runs_dir.iterdir() if (path / "run.json").exists()):
        run = json.loads((folder / "run.json").read_text(encoding="utf-8"))
        answers = json.loads((folder / "answers.json").read_text(encoding="utf-8"))
        now, then = task_scores(scored(answers, run)), task_scores(scored(answers, run, first_written=True))
        for tid in sorted(now):
            if now[tid]["given"] == "missing":             # nothing to judge where the run left a question out
                continue
            entry = answers["answers"][tid]
            given = {"abstain": True, "reason": entry.get("reason")} if entry.get("abstain") else {"answer": entry.get("answer")}
            origin = {"kind": "disputed" if now[tid]["score"] < 1.0 or then[tid]["score"] < 1.0 else "agreed", "run": run["id"], "task": tid,
                      "condition": run["condition"], "scoreAsFirstWritten": then[tid]["score"], "scoreAsRevised": now[tid]["score"]}
            (disputed if origin["kind"] == "disputed" else full).append((origin, given))
    chosen = disputed + rng.sample(full, min(agreed, len(full)))
    with_errors = [task for task in TASKS["tasks"] if task["typicalErrors"] and task["answer"]["type"] != "abstain"]
    for task in rng.sample(with_errors, min(errors, len(with_errors))):
        error = rng.choice(task["typicalErrors"])
        chosen.append(({"kind": "error", "task": task["id"], "condition": "data", "class": error["class"]}, {"answer": error["answer"]}))
    answerable = [task for task in TASKS["tasks"] if task["answer"]["type"] != "abstain"]
    for task in rng.sample(answerable, min(restated, len(answerable))):
        chosen.append(({"kind": "reference", "task": task["id"], "condition": "data"}, score.as_answer(score.expected(task, set(TASKS["sourceKinds"])))))
    rng.shuffle(chosen)
    items, key = [], {}
    for number, (origin, given) in enumerate(chosen, start=1):
        item_id = f"J{number:03d}"
        task = by_id[origin["task"]]
        items.append({"id": item_id, "question": task["question"], "reference": reference_for_judge(task, origin["condition"]), "given": given})
        key[item_id] = origin
    population = {"answers": len(disputed) + len(full), "belowFullScoreUnderEitherReference": len(disputed), "fullScoreUnderBoth": len(full)}
    return ({"schema": "evidence-extraction-judge-items/1.0", "items": items},
            {"schema": "evidence-extraction-judge-key/1.0", "seed": seed, "population": population, "items": key})


def kappa(first: list, second: list) -> float | None:
    """Cohen's kappa of two lists of labels: agreement beyond what the two label frequencies would give by chance."""
    if not first or len(first) != len(second):
        return None
    n = len(first)
    observed = sum(1 for a, b in zip(first, second) if a == b) / n
    labels = set(first) | set(second)
    by_chance = sum((first.count(label) / n) * (second.count(label) / n) for label in labels)
    return None if by_chance == 1.0 else (observed - by_chance) / (1.0 - by_chance)


def judge_results(key: dict, judgement_files: list) -> dict:
    """What the judges said, set against where the items came from and how the deterministic scorer scored them."""
    judges = []
    for path in judgement_files:
        data = json.loads(Path(path).read_text(encoding="utf-8"))["judgements"]
        judges.append({item: (entry.get("verdict"), bool(entry.get("referenceDoubt"))) for item, entry in data.items()})
    items = key["items"]
    out = {"schema": "evidence-extraction-judge-results/1.0", "items": len(items), "judges": len(judges), "perJudge": [], "disputedItems": []}
    for judge in judges:
        missing = sorted(set(items) - set(judge))
        invalid = sorted(item for item, (verdict, _) in judge.items() if verdict not in JUDGE_VERDICTS)
        row = {"itemsJudged": len(set(judge) & set(items)), "missing": missing, "invalidVerdicts": invalid}
        for kind, want in (("error", "different"), ("reference", "equivalent")):          # the constructed items
            known = [item for item, origin in items.items() if origin["kind"] == kind and item in judge]
            row[f"{kind}Items"] = {"items": len(known), "judgedAsExpected": sum(1 for item in known if (judge[item][0] == want) or (kind == "error" and judge[item][0] == "partly")),
                                   "judgedEquivalent": sum(1 for item in known if judge[item][0] == "equivalent")}
        for kind in ("agreed", "disputed"):
            mine = [item for item, origin in items.items() if origin["kind"] == kind and item in judge]
            row[f"{kind}Items"] = {"items": len(mine), **{verdict: sum(1 for item in mine if judge[item][0] == verdict) for verdict in JUDGE_VERDICTS},
                                   "referenceDoubted": sum(1 for item in mine if judge[item][1])}
        full_revised = [item for item, origin in items.items() if origin.get("scoreAsRevised") == 1.0 and item in judge]
        below_revised = [item for item, origin in items.items() if origin.get("scoreAsRevised") is not None and origin["scoreAsRevised"] < 1.0 and item in judge]
        row["againstScorerAsRevised"] = {"fullScoreAndEquivalent": sum(1 for item in full_revised if judge[item][0] == "equivalent"),
                                         "fullScoreButNotEquivalent": sorted(item for item in full_revised if judge[item][0] != "equivalent"),
                                         "belowFullAndNotEquivalent": sum(1 for item in below_revised if judge[item][0] != "equivalent"),
                                         "belowFullButEquivalent": sorted(item for item in below_revised if judge[item][0] == "equivalent")}
        out["perJudge"].append(row)
    if len(judges) >= 2:
        shared = sorted(set(judges[0]) & set(judges[1]) & set(items))
        first, second = [judges[0][item][0] for item in shared], [judges[1][item][0] for item in shared]
        by_kind = {}
        for kind in ("disputed", "agreed", "error", "reference"):
            mine = [item for item in shared if items[item]["kind"] == kind]
            by_kind[kind] = {"items": len(mine), "sameVerdict": sum(1 for item in mine if judges[0][item][0] == judges[1][item][0])}
        out["betweenJudges"] = {"items": len(shared), "sameVerdict": sum(1 for a, b in zip(first, second) if a == b), "kappa": kappa(first, second), "byKind": by_kind,
                                "differ": [{"item": item, "kind": items[item]["kind"], "task": items[item]["task"], "run": items[item].get("run"),
                                            "verdicts": [judges[0][item][0], judges[1][item][0]]}
                                           for item in shared if judges[0][item][0] != judges[1][item][0]]}
    for item, origin in sorted(items.items()):
        if origin["kind"] == "disputed":
            out["disputedItems"].append({"item": item, "run": origin["run"], "task": origin["task"], "scoreAsFirstWritten": origin["scoreAsFirstWritten"],
                                         "scoreAsRevised": origin["scoreAsRevised"], "verdicts": [judge.get(item, (None, False))[0] for judge in judges],
                                         "referenceDoubted": [judge.get(item, (None, False))[1] for judge in judges]})
    # answers that the deterministic scorer leaves below full score although every judge calls them equivalent to the reference
    out["belowFullScoreButEquivalentForEveryJudge"] = [
        {"run": row["run"], "task": row["task"], "scoreAsRevised": row["scoreAsRevised"]} for row in out["disputedItems"]
        if row["scoreAsRevised"] < 1.0 and judges and all(verdict == "equivalent" for verdict in row["verdicts"])]
    # the sample of answers at full score: how large a share of such answers could a judge reject and still show none among those drawn?
    sample = [item for item, origin in items.items() if origin["kind"] == "agreed"]
    rejected = sum(1 for item in sample if any(judge.get(item, (None, False))[0] != "equivalent" for judge in judges))
    out["sampleAtFullScore"] = {"drawn": len(sample), "of": key.get("population", {}).get("fullScoreUnderBoth"), "notEquivalentForAJudge": rejected,
                                "upperLimit95IfNone": (1.0 - 0.05 ** (1.0 / len(sample))) if sample and rejected == 0 else None}
    return out


# --------------------------------------------------------------------------------------
# The stored runs: a table for the README, and a check that nothing stored is out of date
# --------------------------------------------------------------------------------------
ARTICLES = {"per-paper": "one", "joint": "three"}


def results_table(results: dict) -> str:
    """The scores of the stored runs as a Markdown table (extraction/README.md shows exactly these lines)."""
    percent = lambda value: f"{100 * value:.1f}%"                                                    # noqa: E731
    lines = ["| Run | Procedure | Articles in the context | Sources | Questions | Answered | Declined | As first written | Exact text | As revised |",
             "|---|---|---|---|---|---|---|---|---|---|"]
    for row in results["runs"]:
        lines.append(f"| `{row['run']}` | {row['procedure']} | {ARTICLES.get(row['regime'], row['regime'])} | {row['condition']} | {row['tasks']} | {row['answered']} | "
                     f"{row['declined']} | {percent(row['scoreAsFirstWritten'])} | {percent(row['scoreExactText'])} | {percent(row['scoreAsRevised'])} |")
    return "\n".join(lines)


def check_stored(runs_dir: Path = HERE / "runs") -> list:
    """Is everything that is stored about the runs what this script computes now? Writes nothing."""
    problems = []
    same = lambda a, b: json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)               # noqa: E731
    results = evaluate_runs(runs_dir, write_reports=False)
    stored = json.loads((HERE / "results.json").read_text(encoding="utf-8")) if (HERE / "results.json").exists() else None
    if not same(results, stored):
        problems.append("extraction/results.json is not what `evaluate` computes now from extraction/runs/ (run `python3 extraction/pipeline.py evaluate`)")
    for folder in sorted(path for path in runs_dir.iterdir() if (path / "run.json").exists()):
        run = json.loads((folder / "run.json").read_text(encoding="utf-8"))
        for name in ("answers.json", "answers_before_critique.json"):
            if (folder / name).exists():
                answers = json.loads((folder / name).read_text(encoding="utf-8"))
                if '"quote"' in json.dumps(answers):
                    problems.append(f"{folder.name}/{name} holds verbatim quotes from an article; stored answers must not (see `without_quotes`)")
                if name == "answers.json" and not same(scored(answers, run), json.loads((folder / "report.json").read_text(encoding="utf-8")) if (folder / "report.json").exists() else None):
                    problems.append(f"{folder.name}/report.json is not the report of its answers.json")
        if not str(run.get("kind", "")).strip() or run.get("procedure") not in PROCEDURES:
            problems.append(f"{folder.name}/run.json does not say what kind of run it is, or names an unknown procedure")
    judge = HERE / "judge"
    if (judge / "key.json").exists():
        key = json.loads((judge / "key.json").read_text(encoding="utf-8"))
        _, key_now = judge_items(runs_dir, key["seed"])
        if not same(key, key_now):
            problems.append("extraction/judge/key.json is not the key of the stored runs: the answers or their scores changed after the judges had worked (the judgements then belong to other items)")
        files = sorted(judge.glob("judgements-*.json"))
        if files and not same(judge_results(key, files), json.loads((judge / "results.json").read_text(encoding="utf-8")) if (judge / "results.json").exists() else None):
            problems.append("extraction/judge/results.json is not what `judge-score` computes now from the stored judgements")
    readme = (HERE / "README.md").read_text(encoding="utf-8") if (HERE / "README.md").exists() else ""
    for line in results_table(results).splitlines():
        if line not in readme:
            problems.append(f"extraction/README.md does not show this line of the scores table: {line}")
    return problems


# --------------------------------------------------------------------------------------
# Self-test with constructed data
# --------------------------------------------------------------------------------------
def selftest() -> list:
    """Tests of the machinery. Uses the reference answers and constructed errors; produces no result about any system."""
    problems = []
    reference = score.reference_answers(TASKS, "data")["answers"]
    # 1 packets hold nothing of the reference
    for procedure in PROCEDURES:
        for study in STUDIES + ["all"]:
            for row in questions_for(study, procedure):
                if set(row) - PACKET_KEYS:
                    problems.append(f"packet: {row['id']} carries {sorted(set(row) - PACKET_KEYS)}")
                task = next(task for task in TASKS["tasks"] if task["id"] == row["id"])
                gold = task["answer"]
                flat = json.dumps(row.get("answerFormat", ""), ensure_ascii=False)
                for number in numbers_in({key: item for key, item in gold.items() if key in ("value", "numerator", "denominator", "rows", "items", "resolution", "answerableWith")}):
                    if re.search(rf"(?<![\d.]){re.escape(repr(number))}(?![\d])", flat):
                        problems.append(f"packet: the format of {row['id']} contains the reference value {number}")
    formats = {task["id"]: json.dumps(answer_format(task)) for task in TASKS["tasks"]}
    if len({formats[task["id"]] for task in TASKS["tasks"] if task["answer"]["type"] == "conflict"}) != 1:
        problems.append("packet: the answer format of a contradiction task reveals whether there is one")
    for task in TASKS["tasks"]:
        if task["answer"]["type"] == "abstain" and "abstain" in formats[task["id"]]:
            problems.append(f"packet: the format of {task['id']} reveals that the reference is an abstention")
    # 2 the reference answers violate no consistency rule
    found = consistency(reference)
    if found:
        problems.append(f"rules: the reference answers violate {found}")
    # 3 constructed errors are caught by the rules
    cases = {"K-L2-01": ({"numerator": 27, "denominator": 64}, "K-L2-03"), "K-L2-02": ({"numerator": 13, "denominator": 64}, "K-L2-02"),
             "A-L2-03": ({"numerator": 51, "denominator": 90}, "A-L2-03"), "D-L3-02": ({"value": 120}, "D-L3-02"),
             "K-L7-01": ({"value": "probably"}, "K-L7-01"), "A-L2-01": ({"numerator": 31, "denominator": 30}, "A-L2-01"),
             "K-L3-02": ({"value": 64}, "K-L3-02")}
    for tid, (wrong, expected_at) in cases.items():
        changed = json.loads(json.dumps(reference))
        changed[tid] = {"answer": wrong}
        if expected_at not in consistency(changed):
            problems.append(f"rules: the constructed error in {tid} is not noticed")
    changed = json.loads(json.dumps(reference))
    changed["D-L8-01"] = {"abstain": True, "reason": "unsure", "answer": {"value": "randomly"}}
    if len(consistency(changed).get("D-L8-01", [])) != 2:
        problems.append("rules: an abstention with an answer and without a valid reason is not noticed")
    # 4 the source check works on a constructed source
    # Keep both synthetic test sets outside the repository for inspection after the run.
    import tempfile
    sources = Path(tempfile.mkdtemp(prefix="extraction-sources-"))
    (sources / "paper.txt").write_text("Abstract\nWe followed 112 populations for 41 days.\nTable 1. Rates.\n", encoding="utf-8")
    (sources / "paper.fig1.png").write_bytes(b"")
    answers = {"a": {"answer": {"value": 112}, "sources": [{"doc": "paper", "where": "Abstract", "quote": "We followed 112 populations"}]},
               "b": {"answer": {"value": 112}, "sources": [{"doc": "paper", "where": "Abstract", "quote": "We followed 121 populations"}]},
               "c": {"answer": {"value": 100}, "sources": [{"doc": "paper", "where": "Abstract", "quote": "We followed 112 populations"}]},
               "d": {"answer": {"value": 7}, "sources": [{"doc": "paper", "where": "Table 4"}]},
               "e": {"answer": {"value": 7}, "sources": [{"doc": "other", "where": "Abstract", "quote": "x"}]},
               "f": {"answer": {"value": 7}}, "g": {"answer": {"value": 3}, "sources": [{"doc": "paper", "where": "Figure 1"}]},
               "h": {"answer": {"value": 3}, "sources": [{"doc": "paper", "where": "Figure 9"}]},
               "i": {"answer": {"value": 41}, "sources": [{"doc": "paper", "where": "Abstract"}]}}
    found = verify_sources(answers, sources)
    expected = {"b": "does not occur", "c": "is not in the quoted text", "d": "no such table", "e": "not among the files", "f": "no source", "h": "no such figure", "i": "needs a verbatim quote"}
    if set(found) != set(expected) or any(not any(text in point for point in found[tid]) for tid, text in expected.items()):
        problems.append(f"verify: expected objections to {sorted(expected)}, found {found}")
    # 5 quotes are removed before a run is published
    stripped = without_quotes({"answers": {"a": {"answer": {"value": 1}, "sources": [{"doc": "paper", "where": "Abstract", "quote": "five words of an article"}]}}})
    if "quote" in json.dumps(stripped).replace("quoteRemoved", "") or stripped["answers"]["a"]["sources"][0]["quoteRemoved"]["words"] != 5:
        problems.append("publish: quotes are not removed")
    # 6 agreement of two files
    if agreement(reference, reference)["sameAnswer"] != len(reference):
        problems.append("agreement: a file does not agree with itself")
    # 7 numbers written as words count as stated; other numbers do not
    if not states_number("fragments were added a second time", 2) or not states_number("for one night", 1) or states_number("in four ponds", 5) or states_number("someone", 1) or states_number("day 142", 42):
        problems.append("verify: numbers written as words are not recognized correctly")
    # 8 Cohen's kappa, by hand: 3 of 4 agree, chance agreement 1/2, kappa 1/2
    if abs((kappa(["equivalent", "equivalent", "different", "different"], ["equivalent", "different", "different", "different"]) or 0) - 0.5) > 1e-12:
        problems.append("judge: kappa is not what the hand calculation gives")
    # 9 the items for a judge: constructed runs, nothing of the key or of the scores inside
    runs = Path(tempfile.mkdtemp(prefix="extraction-runs-"))
    for run_id, changed in (("test-right", {}), ("test-wrong", {"K-L2-01": {"answer": {"numerator": 27, "denominator": 64}}})):
        (runs / run_id).mkdir()
        answers = {tid: entry for tid, entry in score.reference_answers(TASKS, "figures")["answers"].items() if tid.startswith("K-")}
        answers.update(changed)
        (runs / run_id / "run.json").write_text(json.dumps({"id": run_id, "kind": "technical test data", "study": "kizuka2014", "procedure": "schema",
                                                            "regime": "per-paper", "condition": "figures"}), encoding="utf-8")
        (runs / run_id / "answers.json").write_text(json.dumps({"schema": "evidence-extraction-answers/1.0", "answers": answers}), encoding="utf-8")
    items, key = judge_items(runs, seed=3, agreed=5, errors=5, restated=3)
    flat = json.dumps(items)
    if any(word in flat for word in ("scoreAs", "test-wrong", "test-right", '"kind"', '"class"')):
        problems.append("judge: the items reveal where they come from or how they were scored")
    disputed = [origin for origin in key["items"].values() if origin["kind"] == "disputed"]
    if [origin["task"] for origin in disputed] != ["K-L2-01"] or disputed[0]["run"] != "test-wrong":
        problems.append(f"judge: expected exactly the constructed wrong answer among the disputed items, found {disputed}")
    perfect = {"judgements": {item: {"verdict": {"disputed": "different", "error": "different"}.get(origin["kind"], "equivalent")} for item, origin in key["items"].items()}}
    (runs / "j.json").write_text(json.dumps(perfect), encoding="utf-8")
    outcome = judge_results(key, [runs / "j.json", runs / "j.json"])
    row = outcome["perJudge"][0]
    if row["errorItems"]["judgedAsExpected"] != row["errorItems"]["items"] or row["referenceItems"]["judgedAsExpected"] != row["referenceItems"]["items"] \
            or outcome["betweenJudges"]["kappa"] != 1.0 or row["againstScorerAsRevised"]["fullScoreButNotEquivalent"]:
        problems.append("judge: a judge that follows the key is not reported as such")
    results = evaluate_runs(runs)
    scores = {row["run"]: row["scoreAsRevised"] for row in results["runs"]}
    if scores.get("test-right") != 1.0 or not scores.get("test-wrong", 1.0) < 1.0:
        problems.append(f"evaluate: constructed runs are scored {scores}")
    # a run on one article answers for that article's tasks only, and a question that it leaves out counts as zero
    of_study = [task["id"] for task in TASKS["tasks"] if task["study"] == "kizuka2014"]
    right = next(row for row in results["runs"] if row["run"] == "test-right")
    if right["tasks"] != len(of_study) or right["leftOut"] or any(value != 1.0 for value in right["byLevel"].values()):
        problems.append(f"evaluate: a run on one article is charged with {right['tasks']} tasks instead of {len(of_study)}, or its levels are not all at 1")
    answers = json.loads((runs / "test-right" / "answers.json").read_text(encoding="utf-8"))
    del answers["answers"][of_study[0]]
    (runs / "test-right" / "answers.json").write_text(json.dumps(answers), encoding="utf-8")
    shorter = next(row for row in evaluate_runs(runs)["runs"] if row["run"] == "test-right")
    if shorter["leftOut"] != [of_study[0]] or abs(shorter["scoreAsRevised"] - (len(of_study) - 1) / len(of_study)) > 1e-12:
        problems.append("evaluate: a question that a run leaves out is not counted as zero")
    carried = {row["run"]: row["propagation"] for row in results["runs"]}
    if carried["test-right"]["rightAllItemsRight"] != carried["test-right"]["conclusionsWithLinkedItems"] or carried["test-wrong"]["rightAnItemWrong"] != 1:
        problems.append(f"evaluate: conclusions and the items below them are tabulated as {carried}")
    return problems


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)
    packet = commands.add_parser("packet", help="write instructions and questions for one run")
    packet.add_argument("--procedure", choices=PROCEDURES, required=True)
    packet.add_argument("--study", choices=STUDIES + ["all"], required=True)
    packet.add_argument("--condition", choices=[entry["id"] for entry in TASKS["conditions"]], required=True)
    packet.add_argument("--out", required=True)
    for name in ("verify", "rules", "feedback"):
        sub = commands.add_parser(name)
        sub.add_argument("answers")
        if name != "rules":
            sub.add_argument("--sources", required=True)
        if name == "feedback":
            sub.add_argument("--critique")
            sub.add_argument("--out", required=True)
    merger = commands.add_parser("merge")
    merger.add_argument("files", nargs="+")
    merger.add_argument("--out", required=True)
    evaluate = commands.add_parser("evaluate")
    evaluate.add_argument("--runs", default=str(HERE / "runs"))
    evaluate.add_argument("--out", default=str(HERE / "results.json"))
    judging = commands.add_parser("judge-packet", help="write the items for a judge, and the key that says where each comes from")
    judging.add_argument("--runs", default=str(HERE / "runs"))
    judging.add_argument("--out", required=True, help="folder for INSTRUCTIONS.md and items.json")
    judging.add_argument("--key", required=True, help="file for the key; keep it away from the judge")
    judging.add_argument("--seed", type=int, default=1)
    judged = commands.add_parser("judge-score", help="set the judgements against the key")
    judged.add_argument("--key", required=True)
    judged.add_argument("judgements", nargs="+")
    judged.add_argument("--out", required=True)
    commands.add_parser("table", help="the scores of the stored runs as a Markdown table")
    commands.add_parser("check", help="is everything stored about the runs and the judges what this script computes now? writes nothing")
    commands.add_parser("selftest")
    args = parser.parse_args(argv)

    if args.command == "packet":
        questions = build_packet(args.procedure, args.study, args.condition, Path(args.out))
        print(f"Packet written to {args.out}: {len(questions['questions'])} questions, procedure {args.procedure}, condition {args.condition}. Put the sources in place (SOURCES.md).")
    elif args.command in ("verify", "rules", "feedback"):
        answers = json.loads(Path(args.answers).read_text(encoding="utf-8")).get("answers", {})
        verify = verify_sources(answers, Path(args.sources)) if args.command != "rules" else {}
        rules = consistency(answers) if args.command != "verify" else {}
        if args.command == "feedback":
            critique = json.loads(Path(args.critique).read_text(encoding="utf-8"))["critique"] if args.critique else None
            Path(args.out).write_text(feedback_text(verify, rules, critique), encoding="utf-8")
            print(f"{len(set(verify) | set(rules))} answers with points from the automatic checks; written to {args.out}")
        else:
            print(json.dumps(verify or rules, indent=1, ensure_ascii=False))
    elif args.command == "merge":
        Path(args.out).write_text(json.dumps(merge(args.files), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    elif args.command == "evaluate":
        results = evaluate_runs(Path(args.runs))
        Path(args.out).write_text(json.dumps(results, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{len(results['runs'])} runs scored; results in {args.out}")
    elif args.command == "judge-packet":
        items, key = judge_items(Path(args.runs), args.seed)
        out = Path(args.out)
        out.mkdir(parents=True, exist_ok=True)
        (out / "INSTRUCTIONS.md").write_text((HERE / "prompts" / "judge.md").read_text(encoding="utf-8"), encoding="utf-8")
        (out / "items.json").write_text(json.dumps(items, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        Path(args.key).write_text(json.dumps(key, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        kinds = Counter(origin["kind"] for origin in key["items"].values())
        print(f"{len(items['items'])} items written to {out}: " + ", ".join(f"{count} {kind}" for kind, count in sorted(kinds.items())) + f". Key in {args.key}.")
    elif args.command == "judge-score":
        results = judge_results(json.loads(Path(args.key).read_text(encoding="utf-8")), args.judgements)
        Path(args.out).write_text(json.dumps(results, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{results['judges']} judges, {results['items']} items; results in {args.out}")
    elif args.command == "table":
        print(results_table(evaluate_runs(HERE / "runs", write_reports=False)))
    elif args.command == "check":
        problems = check_stored()
        for problem in problems:
            print(problem)
        if problems:
            return 1
        runs = [path for path in (HERE / "runs").iterdir() if (path / "run.json").exists()]
        judges = len(list((HERE / "judge").glob("judgements-*.json")))
        print(f"OK: the stored scores of {len(runs)} runs, their reports and the results of {judges} judges are what the pipeline computes now; "
              "no stored answer holds a quote; the README shows the current scores table.")
    elif args.command == "selftest":
        problems = selftest()
        for problem in problems:
            print(problem)
        if problems:
            return 1
        print(f"OK: packets for {len(PROCEDURES)} procedures hold no reference value; the reference answers satisfy every consistency rule; "
              "constructed errors are caught by the rules and by the source check; quotes are removed before publication; "
              "the items for a judge reveal neither origin nor score, and a judge that follows the key is reported as such.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
