#!/usr/bin/env python3
"""Check the evidence file and the rule engine against expectations that were set by hand.

    python3 scripts/check_hand_cases.py

tests/domain/hand_cases.json holds what the three papers report, typed in from the papers
and not generated from data/evidence.json. A wrong entry in the evidence file therefore
cannot pass here by agreeing with itself. Seven groups are checked:

  findings      outcome variable, kind of backing, reported direction and (field experiment)
                state of the introductions of every evidence record
  numbers       figures that must stand in a record exactly as the paper prints them
  combinations  what must and must not remain under a choice of requirements
  agreement     how a reported direction relates to an expected one, including predictions of no effect
  symmetry      synthetic results: mirrored directions give mirrored outcomes
  spread        synthetic predictions whose required properties lie in different results:
                such a prediction must not remain
  conclusions   exact values, ranges and verdicts of the small models in data/conclusions.json

Only the Python standard library is needed. Exit status 1 if a check fails.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import conclusion_rules as conclude  # noqa: E402
import evidence_rules as rules  # noqa: E402

CASES = ROOT / "tests" / "domain" / "hand_cases.json"
MIRROR = {"supports": "contradicts", "contradicts": "supports", "inline": "counter", "counter": "inline", "unclear": "unclear", "none": "none"}


def check(data: dict, cases: dict) -> tuple[list[str], int]:
    problems: list[str] = []
    done = 0
    findings = {f["id"]: (p, f) for p in data["predictions"] for f in p["findings"]}

    # ---- every evidence record, against the hand-set line ------------------------------------------------------------
    listed = {case["id"] for case in cases["findings"]["cases"]}
    for missing in sorted(set(findings) - listed):
        problems.append(f"findings: {missing} is in the evidence file but has no hand-set line")
    for case in cases["findings"]["cases"]:
        done += 1
        if case["id"] not in findings:
            problems.append(f"findings: {case['id']} is not in the evidence file")
            continue
        prediction, finding = findings[case["id"]]
        actual = {"effect": prediction["relation"]["effect"], "test": finding["classification"]["test"]["value"], "observed": finding["observed"]["sign"]}
        if "supply" in case:
            actual["supply"] = finding["classification"]["supply"]["value"]
        for name, value in actual.items():
            if case[name] != value:
                problems.append(f"findings: {case['id']} {name} is '{value}' in the evidence file, '{case[name]}' by hand ({case['where']})")

    for case in cases["numbers"]["cases"]:
        done += 1
        _, finding = findings[case["id"]]
        text = " ".join([finding["result"], finding["stats"]])
        for wanted in case["contains"]:
            if wanted not in text:
                problems.append(f"numbers: {case['id']} does not contain '{wanted}'")

    # ---- combinations of requirements -----------------------------------------------------------------------------------
    for case in cases["combinations"]["cases"]:
        done += 1
        choice = rules.default_choice(data) | case["choice"]
        result = rules.evaluate(data, choice)
        kept = {p["id"]: p["by"] for p in result["predictions"] if p["kept"]}
        outcome = {row["id"]: row["outcome"] for row in result["findings"]}
        label = f"combinations: '{case['name']}'"
        if "keeps" in case and sorted(kept) != sorted(case["keeps"]):
            problems.append(f"{label}: remaining predictions are {sorted(kept)}, expected exactly {sorted(case['keeps'])}")
        for prediction_id in case.get("mustKeep", []):
            if prediction_id not in kept:
                problems.append(f"{label}: {prediction_id} should remain and does not")
        for prediction_id in case.get("mustNotKeep", []):
            if prediction_id in kept:
                problems.append(f"{label}: {prediction_id} should not remain; it remains through {kept[prediction_id]}")
        for prediction_id, by in case.get("by", {}).items():
            if prediction_id in kept and sorted(kept[prediction_id]) != sorted(by):
                problems.append(f"{label}: {prediction_id} remains through {kept[prediction_id]}, expected {by}")
        for finding_id, expected in case.get("outcomes", {}).items():
            if outcome[finding_id] != expected:
                problems.append(f"{label}: {finding_id} is '{outcome[finding_id]}', expected '{expected}'")
        if "nearMisses" in case:                                 # results that miss exactly one requirement, and which one
            near = {row["id"]: row["failed"][0] for row in result["findings"] if len(row["failed"]) == 1}
            if near != case["nearMisses"]:
                problems.append(f"{label}: results that miss by one requirement are {near}, expected {case['nearMisses']}")
        own = case.get("ownCheckOnly")
        if own:
            _, finding = findings[own["finding"]]
            if finding["classification"]["test"]["value"] == "test":
                problems.append(f"{label}: {own['finding']} is recorded as tested by the paper")
            if own["textInRecheck"] not in finding["classification"]["recheck"]["why"]:
                problems.append(f"{label}: the recomputation is not recorded under 'recheck' of {own['finding']}")

    # ---- agreement between expected and reported direction ----------------------------------------------------------------
    for expected, observed, wanted in cases["agreement"]["cases"]:
        done += 1
        got = rules.agreement(expected, observed)
        if got != wanted:
            problems.append(f"agreement: expected '{expected}', reported '{observed}' gives '{got}', by hand '{wanted}'")

    # ---- symmetry of the rules ------------------------------------------------------------------------------------------
    for rule in data["assessment"]["rules"]:
        broken = []
        if rule.get("default"):
            for case in cases["symmetry"]["pairs"]:
                done += 1
                for agreement in ("agrees", "opposes"):
                    got = rules.judge(data, case["values"] | {"agreement": agreement}, rule["id"])[0]
                    if got != case[agreement]:
                        problems.append(f"symmetry: default rule, '{case['name']}', {agreement}: '{got}', expected '{case[agreement]}'")
            for case in cases["symmetry"]["singles"]:
                done += 1
                got = rules.judge(data, case["values"], rule["id"])[0]
                if got != case["outcome"]:
                    problems.append(f"symmetry: default rule, '{case['name']}': '{got}', expected '{case['outcome']}'")
        # every rule: mirror every combination of the properties a rule may look at
        for test in ("test", "model", "descriptive"):
            for uncertainty in ("clear", "unclear", "unquantified"):
                for inquiry in ("planned", "exploratory"):
                    for source in ("explicit", "argued", "reconstructed"):
                        values = {"test": test, "uncertainty": uncertainty, "target": "same", "inquiry": inquiry, "directionSource": source}
                        one = rules.judge(data, values | {"agreement": "agrees"}, rule["id"])[0]
                        other = rules.judge(data, values | {"agreement": "opposes"}, rule["id"])[0]
                        if MIRROR[one] != other:
                            broken.append((test, uncertainty, one, other))
        done += 1
        if rule["symmetric"] and broken:
            problems.append(f"symmetry: rule '{rule['id']}' is marked symmetric but is not, e.g. {broken[0]}")
        if not rule["symmetric"] and not broken:
            problems.append(f"symmetry: rule '{rule['id']}' is marked asymmetric but mirrors every case")

    # ---- required properties spread over different results ------------------------------------------------------------
    for case in cases["spread"]["cases"]:
        done += 1
        choice = rules.default_choice(data) | case["choice"]
        rows = []
        for finding in case["findings"]:
            values = {"successFacet": case["prediction"]["success"], "pressureSource": case["prediction"]["pressureSource"],
                      "assignment": case["prediction"]["assignment"], **finding}
            rows.append(not rules.failed_requirements(data, values, choice))
        if any(rows) != case["kept"]:
            problems.append(f"spread: '{case['name']}': kept is {any(rows)}, expected {case['kept']}")
        # The wrong logic, written out: every single required property is met by some result. It must accept the
        # negative cases; otherwise a case would not test the difference between the two logics.
        if not case["kept"]:
            every_property_somewhere = True
            for requirement in data["requirements"]:
                option = next(o for o in requirement["options"] if o["id"] == choice[requirement["id"]])
                for name, allowed in option["keep"].items():
                    values = [{"successFacet": case["prediction"]["success"], "pressureSource": case["prediction"]["pressureSource"],
                               "assignment": case["prediction"]["assignment"], **finding}.get(name) for finding in case["findings"]]
                    every_property_somewhere = every_property_somewhere and any(value in allowed for value in values)
            if not every_property_somewhere:
                problems.append(f"spread: '{case['name']}' would be rejected by the wrong logic too, so it does not test the difference")
    return problems, done


def check_conclusions(cases: dict) -> tuple[list[str], int]:
    problems: list[str] = []
    data = json.loads(conclude.DATA.read_text(encoding="utf-8"))
    models = {model["id"]: model for model in data["models"]}
    done = 0
    for case in cases["conclusions"]["cases"]:
        done += 1
        model = models[case["model"]]
        active = case.get("assume", [])
        label = f"conclusions: {case['model']}" + (f" assuming {active}" if active else "") + (f" at {case['at']}" if "at" in case else "")
        allowed = conclude.worlds(model, active)
        if "worlds" in case and len(allowed) != case["worlds"]:
            problems.append(f"{label}: {len(allowed)} possibilities, expected {case['worlds']}")
        for name, (low, high) in case.get("range", {}).items():
            got = [str(min(w[name] for w in allowed)), str(max(w[name] for w in allowed))]
            if got != [low, high]:
                problems.append(f"{label}: {name} ranges over {got}, expected {[low, high]}")
        for statement_id, expected in case.get("verdict", {}).items():
            statement = next(s for s in model["statements"] if s["id"] == statement_id)
            got = conclude.verdict(model, statement, active)[0]
            if got != expected:
                problems.append(f"{label}: {statement_id} is '{got}', expected '{expected}'")
        names = None
        if "at" in case:
            names = conclude.names_in(model, {name: conclude.Fraction(str(value)) for name, value in case["at"].items()})
        elif "quantity_at_only_world" in case and len(allowed) == 1:
            names = allowed[0]
        for name, expected in (case.get("quantity", {}) | case.get("quantity_at_only_world", {})).items():
            if names is None or str(names[name]) != expected:
                problems.append(f"{label}: {name} is {None if names is None else names[name]}, expected {expected}")
        for claim in case.get("claimTrue", []):
            if not conclude.evaluate(claim, names):
                problems.append(f"{label}: '{claim}' should be true")
        for claim in case.get("claimFalse", []):
            if conclude.evaluate(claim, names):
                problems.append(f"{label}: '{claim}' should be false")
    return problems, done


def main() -> int:
    data = rules.load()
    cases = json.loads(CASES.read_text(encoding="utf-8"))
    problems, done = check(data, cases)
    more, done_more = check_conclusions(cases)
    problems, done = problems + more, done + done_more
    if problems:
        print(f"{len(problems)} problem(s) in {done} hand-set checks:")
        for problem in problems:
            print("  -", problem)
        return 1
    print(f"OK: {done} hand-set checks hold ({len(cases['findings']['cases'])} evidence records, {len(cases['combinations']['cases'])} combinations, "
          f"{len(data['assessment']['rules'])} rules, {len(cases['spread']['cases'])} spread cases, {len(cases['conclusions']['cases'])} cases of the small models).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
