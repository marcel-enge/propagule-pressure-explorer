#!/usr/bin/env python3
"""Check the task file of the evaluation set, and the scorer with it.

    python3 evaluation/check_tasks.py            all checks
    python3 evaluation/check_tasks.py --write    also rewrite the example files in evaluation/examples/

What is checked:

  T1  every task is complete and well-formed, and every record and document it names exists
      in data/evidence.json and belongs to the study of the task
  T2  the reference values that were typed in by hand agree with the independent entries in
      data/evidence.json and in the outputs of the analysis scripts (field `agrees` of a task).
      Two entries made separately have to agree; neither is derived from the other. An entry
      with `field` is compared with that part of the task's own answer, an entry with `equals`
      with a supporting value; `how` says whether the value, a sum or a length is compared.
  T3  the reference answers, written back as an answers file, score 100% under every source
      condition; so does every accepted alternative form of a table, which the reference rows
      alone would not accept
  T4  every typical error listed for a task scores below 100% and is recognized as that error
  T5  the arithmetic of the linking cases (27 of 33, 27 of 64, 13 of 31)
  T6  the example files in evaluation/examples/ are what the scorer writes now
  T7  every level has tasks from at least two studies
  T8  revisions.json, the list of changes made to the reference after runs had been scored, is
      current: every `after` is what tasks.json holds now, every entry differs from its `before`,
      gives a reason and names the runs that prompted it; and the reference as first written is
      itself consistent (its own answers score 100%)

The reference answers are AI-assisted and have not been validated by a person (see README.md);
these checks establish that the file is consistent, not that it is right.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import score  # noqa: E402

EXAMPLES = HERE / "examples"
ID = re.compile(r"^(D|K|A|X)-L[1-8]-\d\d$")
STUDIES = {"D": "drake2005", "K": "kizuka2014", "A": "armstrong2027", "X": "all"}


def resolve(data, path: str):
    """Follow a path such as predictions[id=D-E2].findings[id=D-E2.1].estimates[0].p.value."""
    current = data
    for step in re.findall(r"[^.\[\]]+(?:\[[^\]]+\])*", path):
        name, selectors = re.match(r"([^\[]+)((?:\[[^\]]+\])*)", step).groups()
        current = current[name]
        for selector in re.findall(r"\[([^\]]+)\]", selectors):
            if "=" in selector:
                field, value = selector.split("=", 1)
                current = next(entry for entry in current if str(entry.get(field)) == value)
            else:
                current = current[int(selector)]
    return current


def numbers_in(value) -> list:
    """Every number stated in a value: 30 in 30, 2006 and 2007 in '2006 and 2007'."""
    if isinstance(value, dict):
        value = value.get("value")
    if isinstance(value, bool) or value is None:
        return []
    if isinstance(value, (int, float)):
        return [float(value)]
    return [float(found) for found in re.findall(r"(?<![\w.])\d+(?:\.\d+)?(?![\w])", str(value))]


def same_content(reference_rows: list, form_rows: list, rule: dict) -> bool:
    """An alternative form may cut the content into rows differently; it may not change a number.

    `rule` names how the two are compared: {"sum": "<field>"}: the field adds up to the same total in both
    (60 pools, or 30 and 30); {"values": "<field>"}: the same numbers stand in the field, in any arrangement
    (2006 and 2007 in two rows, or in one). Every other numeric field has to hold the same set of numbers."""
    if set(rule) - {"sum", "values"} or not rule:
        return False
    fields = {field for row in [*reference_rows, *form_rows] for field in row}
    for field in fields:
        ours = sorted(number for row in reference_rows for number in numbers_in(row.get(field)))
        theirs = sorted(number for row in form_rows for number in numbers_in(row.get(field)))
        if rule.get("sum") == field:
            if abs(sum(ours) - sum(theirs)) > 1e-9:
                return False
        elif rule.get("values") == field:
            if ours != theirs:
                return False
        elif sorted(set(ours)) != sorted(set(theirs)):
            return False
    return True


def check(write: bool = False) -> list:
    problems = []
    tasks_data = json.loads((HERE / "tasks.json").read_text(encoding="utf-8"))
    evidence = json.loads((ROOT / "data" / "evidence.json").read_text(encoding="utf-8"))
    tasks = tasks_data["tasks"]
    documents = {entry["id"] for entry in evidence["documents"]}
    records = {entry["id"] for entry in evidence["statements"]} | {entry["id"] for entry in evidence["predictions"]}
    records |= {finding["id"] for prediction in evidence["predictions"] for finding in prediction["findings"]}
    levels = {entry["id"] for entry in tasks_data["levels"]}
    kinds = set(tasks_data["sourceKinds"])

    # T1 structure ----------------------------------------------------------------------
    seen = set()
    for task in tasks:
        tid = task.get("id", "?")
        if not ID.match(tid) or tid in seen:
            problems.append(f"T1 {tid}: identifier malformed or used twice")
        seen.add(tid)
        if task["level"] not in levels or task["level"] != tid.split("-")[1]:
            problems.append(f"T1 {tid}: level does not match the identifier")
        if task["study"] != STUDIES.get(tid[0]):
            problems.append(f"T1 {tid}: study does not match the identifier")
        if task["answer"]["type"] not in tasks_data["answerTypes"]:
            problems.append(f"T1 {tid}: unknown answer type {task['answer']['type']}")
        if task["answer"]["type"] == "verdict" and task["answer"]["value"] not in tasks_data["verdicts"]:
            problems.append(f"T1 {tid}: unknown verdict")
        for alternative in task["needs"]:
            if not alternative or not set(alternative) <= kinds:
                problems.append(f"T1 {tid}: `needs` names an unknown kind of source")
        if task["answer"]["type"] != "abstain" and not task["needs"]:
            problems.append(f"T1 {tid}: an answerable task must say which sources it needs")
        if not task["sources"] or any(not source["match"] or source["doc"] not in documents or source["kind"] not in kinds - {"abstract"} for source in task["sources"]):
            problems.append(f"T1 {tid}: a source is missing, names an unknown document or has no locator key")
        if not task["criteria"] or not task["typicalErrors"] or not task["question"].strip():
            problems.append(f"T1 {tid}: question, criteria or typical errors missing")
        for error in task["typicalErrors"]:
            if error["class"] not in tasks_data["errorClasses"] or not error["why"]:
                problems.append(f"T1 {tid}: typical error without a known class or without an explanation")
        for record in task["records"]:
            if record not in records:
                problems.append(f"T1 {tid}: record {record} is not in data/evidence.json")
            elif task["study"] != "all" and record[0] != tid[0]:
                problems.append(f"T1 {tid}: record {record} belongs to another study")        # a link that exists and is wrong
        if not task["records"]:
            problems.append(f"T1 {tid}: no record of data/evidence.json named")

    # T2 agreement of the two independent entries -------------------------------------------
    files, compared, direct = {"data/evidence.json": evidence}, 0, 0
    for task in tasks:
        for entry in task["agrees"]:
            if entry["file"] not in files:
                files[entry["file"]] = json.loads((ROOT / entry["file"]).read_text(encoding="utf-8"))
            paths = entry["path"] if isinstance(entry["path"], list) else [entry["path"]]
            try:
                found = [resolve(files[entry["file"]], path) for path in paths]
                found = found[0] if len(found) == 1 else found
                if entry["how"] == "sum":
                    found = sum(found)
                elif entry["how"] == "length":
                    found = len(found)
                said = resolve(task["answer"], entry["field"]) if "field" in entry else entry["equals"]
            except (KeyError, IndexError, StopIteration, TypeError):
                problems.append(f"T2 {task['id']}: {entry['file']} has no {entry['path']}, or the answer has no {entry.get('field')}")
                continue
            compared += 1
            direct += "field" in entry
            said = [item["value"] if isinstance(item, dict) and "value" in item else item for item in said] if isinstance(said, list) else said
            if not score.same(said, found):
                problems.append(f"T2 {task['id']}: {entry['path']} gives {found!r} in {entry['file']}, the task says {said!r}")

    # T3 the reference answers score 100% under every condition ----------------------------------
    table = score.condition_table(tasks_data)
    for entry in tasks_data["conditions"]:
        report = score.score_file(tasks_data, score.reference_answers(tasks_data, entry["id"]))
        short = [row["id"] for row in report["perTask"] if row["score"] != 1.0 or row["source"] == "wrong"]
        if short or report["overall"] != 1.0:
            problems.append(f"T3 condition {entry['id']}: the reference answers do not score 100% for {', '.join(short)}")
    answerable = [row["answerable"] for row in table]
    if answerable != sorted(answerable):
        problems.append("T3 a wider source condition answers fewer tasks than a narrower one")
    for task in tasks:                                           # an accepted alternative form is a full answer too
        for number, form in enumerate(task["answer"].get("alternativeForms", []), start=1):
            if not form.get("why"):
                problems.append(f"T3 {task['id']}: alternative form {number} gives no reason")
            if not same_content(task["answer"]["rows"], form["rows"], form.get("sameContent", {})):
                problems.append(f"T3 {task['id']}: alternative form {number} does not hold the numbers of the reference rows")
            entry = score.as_answer({**task["answer"], "rows": form["rows"]})
            if score.score_answer(task["answer"], entry["answer"])["score"] != 1.0:
                problems.append(f"T3 {task['id']}: alternative form {number} does not score 100%")
            if score.score_answer({key: value for key, value in task["answer"].items() if key != "alternativeForms"}, entry["answer"])["score"] == 1.0:
                problems.append(f"T3 {task['id']}: alternative form {number} is not an alternative: the reference rows already accept it")

    # T4 typical errors are errors, and are recognized -------------------------------------------
    everything = set(tasks_data["sourceKinds"])
    for task in tasks:
        reference = score.expected(task, everything)
        for error in task["typicalErrors"]:
            entry = {"answer": error["answer"]}
            if not score.matches_error(task, entry, error):
                problems.append(f"T4 {task['id']}: the typical error ‘{error['class']}’ is not recognized as itself")
            if reference["type"] == "abstain":
                continue                                         # any answer is wrong here
            result = score.score_answer(reference, error["answer"])
            if result["score"] >= 1.0:
                problems.append(f"T4 {task['id']}: the typical error ‘{error['class']}’ would be scored as correct")

    # T5 arithmetic of the linking cases -----------------------------------------------------------
    by_id = {task["id"]: task for task in tasks}
    shares = {tid: Fraction(by_id[tid]["answer"]["numerator"], by_id[tid]["answer"]["denominator"]) for tid in ("K-L2-01", "K-L2-02", "K-L2-03")}
    rounded = {tid: round(float(100 * share), 2) for tid, share in shares.items()}
    if rounded != {"K-L2-01": 81.82, "K-L2-02": 42.19, "K-L2-03": 41.94}:
        problems.append(f"T5 the three shares are {rounded}")
    if not (round(100 * shares["K-L2-02"]) == round(100 * shares["K-L2-03"]) == 42 and shares["K-L2-02"] != shares["K-L2-03"]):
        problems.append("T5 the two different shares no longer round to the same whole per cent")

    # T6 example files -----------------------------------------------------------------------------
    examples = {"reference_all_sources.json": score.reference_answers(tasks_data, "data"),
                "reference_abstract_only.json": score.reference_answers(tasks_data, "abstract"),
                "typical_errors.json": score.typical_error_answers(tasks_data)}
    examples["typical_errors_report.json"] = score.score_file(tasks_data, examples["typical_errors.json"])
    examples["answerable_by_condition.json"] = table
    for name, content in examples.items():
        text = json.dumps(content, indent=1, ensure_ascii=False) + "\n"
        path = EXAMPLES / name
        if write:
            EXAMPLES.mkdir(exist_ok=True)
            path.write_text(text, encoding="utf-8")
        elif not path.exists() or path.read_text(encoding="utf-8") != text:
            problems.append(f"T6 evaluation/examples/{name} is missing or not what the scorer writes now (run with --write)")

    # T8 the list of revisions ----------------------------------------------------------------------
    revisions = json.loads((HERE / "revisions.json").read_text(encoding="utf-8"))
    by_id = {task["id"]: task for task in tasks}
    seen = set()
    for number, revision in enumerate(revisions["revisions"], start=1):
        where = f"T8 revision {number} ({revision.get('task')}, {revision.get('path')})"
        if revision.get("task") not in by_id:
            problems.append(f"{where}: unknown task")
            continue
        if (revision["task"], revision["path"]) in seen:
            problems.append(f"{where}: listed twice")
        seen.add((revision["task"], revision["path"]))
        if score.value_at(by_id[revision["task"]], revision["path"]) != revision["after"]:
            problems.append(f"{where}: `after` is not what tasks.json holds now")
        if revision["before"] == revision["after"]:
            problems.append(f"{where}: nothing changed")
        if not revision.get("reason") or not revision.get("promptedBy") or not revision.get("what"):
            problems.append(f"{where}: reason, kind of change or prompting runs missing")
    if not any(problem.startswith("T8") for problem in problems):
        first = score.as_first_written(tasks_data, revisions)
        for entry in first["conditions"]:
            report = score.score_file(first, score.reference_answers(first, entry["id"]))
            if report["overall"] != 1.0:
                problems.append(f"T8 the reference as first written does not score 100% under the condition {entry['id']}")

    # T7 coverage ------------------------------------------------------------------------------------
    for level in sorted(levels):
        studies = {task["study"] for task in tasks if task["level"] == level}
        if len(studies - {"all"}) < 2:
            problems.append(f"T7 level {level} has tasks from fewer than two studies")

    if not problems:
        with_check = sum(1 for task in tasks if any("field" in entry for entry in task["agrees"]))
        per_level = ", ".join(f"{level} {sum(1 for task in tasks if task['level'] == level)}" for level in sorted(levels))
        print(f"OK: {len(tasks)} tasks ({per_level}); {compared} hand-set values agree with the evidence file and the analysis outputs ({direct} of them parts of reference answers, in {with_check} tasks); "
              f"the reference answers score 100% under all {len(tasks_data['conditions'])} source conditions "
              f"(answerable tasks: {', '.join(str(row['answerable']) for row in table)}); "
              f"{sum(len(task['typicalErrors']) for task in tasks)} typical errors are scored as errors and recognized; "
              f"{len(revisions['revisions'])} revisions of the reference are listed and current.")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--write", action="store_true", help="rewrite the example files")
    problems = check(parser.parse_args().write)
    for problem in problems:
        print(problem)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
