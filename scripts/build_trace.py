#!/usr/bin/env python3
"""From an evidence record to the code: where it is stored, judged, shown, recomputed and tested.

For every evidence record this script records
    1. where the information stands in the source          (sources)
    2. where it is stored in the evidence file             (pointer, a JSON pointer)
    3. which functions turn it into values and requirements (processedBy)
    4. which step of which rule decides its outcome        (rule)
    5. which functions and views show it                   (shownBy, shownIn)
    6. which test files mention it                         (tests)
    7. how its numbers can be recomputed                   (checks, reproduce)

Nothing here is typed by hand: pointers come from walking the evidence file, line numbers from
searching the code for the functions, tests from searching the test files for the identifier.
Run after any change; scripts/validate_data.py fails if the stored file is out of date or if a
pointer, a function or a file it names no longer exists.

    python3 scripts/build_trace.py            write data/trace.json
    python3 scripts/build_trace.py --check    compare the stored file with a fresh build; write nothing
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import evidence_rules as rules  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "data" / "trace.json"

# The functions an evidence record passes through: role -> (file, name). Line numbers are looked up.
FUNCTIONS = {
    "values": [("assets/js/rules.js", "valuesOf"), ("scripts/evidence_rules.py", "values_of")],
    "judge": [("assets/js/rules.js", "judge"), ("scripts/evidence_rules.py", "judge")],
    "requirements": [("assets/js/rules.js", "failedRequirements"), ("scripts/evidence_rules.py", "failed_requirements")],
    "evaluate": [("assets/js/rules.js", "evaluate"), ("scripts/evidence_rules.py", "evaluate")],
    "explorer": [("assets/js/views.js", "chip")],
    "details": [("assets/js/views.js", "findingBlock")],
    "design": [("assets/js/figures.js", "designFigure")],
    "trees": [("assets/js/figures.js", "treesFigure")],
    "pools": [("assets/js/figures.js", "poolFigure")],
    "rates": [("assets/js/figures.js", "ratesFigure")],
    "cover": [("assets/js/figures.js", "coverFigure")],
}
TEST_FILES = ["tests/domain/hand_cases.json", "tests/unit", "tests/specs", "evaluation/tasks.json"]


def find_function(path: str, name: str) -> int:
    """Line on which a function is defined (from 1)."""
    pattern = re.compile(rf"^\s*(export\s+)?(async\s+)?(function\s+{re.escape(name)}\s*\(|def\s+{re.escape(name)}\s*\()")
    for number, line in enumerate((ROOT / path).read_text(encoding="utf-8").splitlines(), start=1):
        if pattern.match(line):
            return number
    raise LookupError(f"{path}: no function {name}")


def figures_of(prediction: dict, finding: dict) -> list[str]:
    """The figures of the view 'Numbers' that list an evidence record (the same rule as assets/js/figures.js)."""
    if prediction["study"] == "drake2005":
        return ["design"]
    if prediction["study"] == "kizuka2014":
        return ["trees"]
    shown = ["pools"] if prediction["relation"]["effect"] == "A-O3" else ["cover"]
    if finding.get("robustness"):
        shown.append("rates")
    return shown


def test_files() -> list[Path]:
    files = []
    for entry in TEST_FILES:
        path = ROOT / entry
        if path.is_dir():
            files.extend(sorted(p for p in path.rglob("*") if p.suffix in (".mjs", ".json", ".py") and "node_modules" not in p.parts))
        elif path.exists():
            files.append(path)
    return files


def build() -> dict:
    data = rules.load()
    default = rules.default_choice(data)
    rule_index = next(i for i, rule in enumerate(data["assessment"]["rules"]) if rule["id"] == default["rule"])
    documents = {doc["id"]: doc for doc in data["documents"]}
    functions = {role: [{"file": path, "name": name, "line": find_function(path, name)} for path, name in places] for role, places in FUNCTIONS.items()}
    texts = {path.relative_to(ROOT).as_posix(): path.read_text(encoding="utf-8") for path in test_files()}

    findings = {}
    for p_index, prediction in enumerate(data["predictions"]):
        for f_index, finding in enumerate(prediction["findings"]):
            values = rules.values_of(prediction, finding, default["reporting"])
            outcome, step, _ = rules.judge(data, values, default["rule"])
            mention = re.compile(rf"(?<![\w.-]){re.escape(finding['id'])}(?![\w.])")
            check = finding.get("ownCheck")
            findings[finding["id"]] = {
                "prediction": prediction["id"],
                "pointer": f"/predictions/{p_index}/findings/{f_index}",
                "sources": [{"doc": ref["doc"], "where": ref["where"], "url": documents[ref["doc"]]["url"] + (f"#{ref['anchor']}" if ref.get("anchor") else "")}
                            for ref in finding["refs"]],
                "processedBy": ["values", "judge", "requirements", "evaluate"],
                "rule": {"id": default["rule"], "step": step, "pointer": f"/assessment/rules/{rule_index}/steps/{step - 1}", "outcome": outcome},
                "shownBy": ["explorer", "details", *figures_of(prediction, finding)],
                "shownIn": [f"#view=explore&result={finding['id']}", *[f"#view=numbers&figure={figure}" for figure in figures_of(prediction, finding)]],
                "checks": ([{"script": check["script"], "output": check["output"], "section": check["section"]}] if check else []),
                "tests": [path for path, text in texts.items() if mention.search(text)],
                "reproduce": {"classification": "python3 scripts/verify.py quick",
                              "numbers": "python3 scripts/verify.py science" if check else None},
            }
    return {"schema": "trace/1.0", "generatedBy": "scripts/build_trace.py", "evidence": data["schema"],
            "note": "Generated, never edited by hand. Pointers are JSON pointers into data/evidence.json; line numbers are those of the function definitions.",
            "functions": functions, "findings": findings}


def problems(trace: dict) -> list[str]:
    """Check that everything a stored trace names still exists and still means the same."""
    found = []
    data = rules.load()

    def resolve(pointer: str):
        node = data
        for key in pointer.strip("/").split("/"):
            node = node[int(key)] if isinstance(node, list) else node[key]
        return node

    for role, places in trace["functions"].items():
        for place in places:
            try:
                line = find_function(place["file"], place["name"])
            except (LookupError, FileNotFoundError) as error:
                found.append(f"trace: {role}: {error}")
                continue
            if line != place["line"]:
                found.append(f"trace: {place['file']}: {place['name']} is on line {line}, the trace says {place['line']}")
    ids = {finding["id"] for prediction in data["predictions"] for finding in prediction["findings"]}
    if set(trace["findings"]) != ids:
        found.append("trace: the results in the trace are not the results in the evidence file")
    for finding_id, entry in trace["findings"].items():
        try:
            if resolve(entry["pointer"])["id"] != finding_id:
                found.append(f"trace: {finding_id}: the pointer leads to another result")
            if resolve(entry["rule"]["pointer"])["then"] != entry["rule"]["outcome"]:
                found.append(f"trace: {finding_id}: the rule step does not give the recorded outcome")
        except (KeyError, IndexError, ValueError):
            found.append(f"trace: {finding_id}: a pointer does not resolve")
        for role in entry["processedBy"] + entry["shownBy"]:
            if role not in trace["functions"]:
                found.append(f"trace: {finding_id}: unknown role {role}")
        for check in entry["checks"]:
            for key in ("script", "output"):
                if not (ROOT / check[key]).exists():
                    found.append(f"trace: {finding_id}: {check[key]} does not exist")
        for path in entry["tests"]:
            if not (ROOT / path).exists():
                found.append(f"trace: {finding_id}: {path} does not exist")
        if not entry["tests"]:
            found.append(f"trace: {finding_id}: no test mentions this result")
    return found


def dump(trace: dict) -> str:
    head = {key: value for key, value in trace.items() if key != "findings"}
    text = json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "findings": {\n'
    text += ",\n".join(f"  {json.dumps(key)}: {json.dumps(value, ensure_ascii=False, separators=(',', ':'))}" for key, value in trace["findings"].items())
    return text + "\n }\n}\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="compare the stored file with a fresh build and check every pointer; write nothing")
    arguments = parser.parse_args()
    text = dump(build())
    if arguments.check:
        if not TARGET.exists() or TARGET.read_text(encoding="utf-8") != text:
            print("data/trace.json is out of date; run scripts/build_trace.py")
            return 1
        found = problems(json.loads(text))
        for line in found:
            print(line)
        if not found:
            print("OK: data/trace.json is up to date; every pointer, function and file it names exists")
        return 1 if found else 0
    TARGET.write_text(text, encoding="utf-8")
    trace = json.loads(text)
    print(f"wrote data/trace.json: {len(trace['findings'])} results, {sum(len(v) for v in trace['functions'].values())} functions")
    return 0


if __name__ == "__main__":
    sys.exit(main())
