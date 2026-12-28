#!/usr/bin/env python3
"""The decision rules of the evidence explorer, in Python.

This is the second, independent implementation of what assets/js/rules.js does in the
browser. Both read the same data file (data/evidence.json) and must agree for every
evidence record under every setting; scripts/validate_data.py and the test suite compare them.

Vocabulary
    prediction   one cause, one outcome variable, one expected direction
    finding      one reported comparison or an explicit gap for a prediction ("evidence record")
    choice       the settings of the explorer: one option per requirement, how to read a
                 result that a paper reports in two ways ("reporting"), and the decision rule

Everything is decided per finding. A prediction remains under a choice only if ONE of its
findings meets ALL requirements at once; requirements are never satisfied piecemeal by
different findings.

Used as a module by other scripts. Run directly, it prints the outcome of every finding
under the default settings.
"""

from __future__ import annotations

import itertools
import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data" / "evidence.json"


def load(path: Path = DATA) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def agreement(expected: str, observed: str) -> str:
    """How a reported direction relates to the expected one.

    'mixed' and 'unreported' pass through. A prediction that says there is no effect
    ('zero' expected) is opposed by any reported direction, and a reported 'no
    difference' is what it says ('asnull'). Otherwise 'none' passes through, and a
    prediction without a direction ('none' expected) can be neither agreed with nor
    opposed.
    """
    if observed in ("mixed", "unreported"):
        return observed
    if expected == "zero":
        return "asnull" if observed == "none" else "opposes"
    if observed == "none":
        return observed
    if expected == "none":
        return "undirected"
    return "agrees" if observed == expected else "opposes"


def expected_sign(prediction: dict, finding: dict) -> str:
    """The expected direction of the term that a finding tests."""
    for term in prediction["relation"]["terms"]:
        if term["variable"] == finding["term"]:
            return term["expected"]
    raise KeyError(f"{finding['id']}: term {finding['term']} is not a term of {prediction['id']}")


def values_of(prediction: dict, finding: dict, reporting: str = "open") -> dict:
    """All classified properties of one finding as plain values, under one way of reading
    results that are reported in two ways."""
    values = {name: entry["value"] for name, entry in prediction["classification"].items()}
    values.update({name: entry["value"] for name, entry in finding["classification"].items()})
    values["directionSource"] = prediction["direction"]["source"]
    values["bearing"] = prediction["bearing"]
    values["holds"] = finding["holds"]
    values["successFacet"] = prediction["success"]
    values["observed"] = finding["observed"]["sign"]
    values.update((finding.get("alternatives") or {}).get(reporting, {}))
    values["expected"] = expected_sign(prediction, finding)
    values["agreement"] = agreement(values["expected"], values["observed"])
    return values


def matches(condition: dict, values: dict) -> bool:
    return all(values.get(name) in allowed for name, allowed in condition.items())


def rule_of(data: dict, rule_id: str | None = None) -> dict:
    rules = data["assessment"]["rules"]
    if rule_id is None:
        return next(rule for rule in rules if rule.get("default"))
    return next(rule for rule in rules if rule["id"] == rule_id)


def judge(data: dict, values: dict, rule_id: str | None = None) -> tuple[str, int, str]:
    """Outcome, number of the step that decided it (from 1) and the step's reason."""
    for number, step in enumerate(rule_of(data, rule_id)["steps"], start=1):
        if matches(step["if"], values):
            return step["then"], number, step["because"]
    raise ValueError("a rule must end with a step that always applies")


def failed_requirements(data: dict, values: dict, choice: dict) -> list[str]:
    """The requirements that a finding does not meet under a choice."""
    failed = []
    for requirement in data["requirements"]:
        option = next(o for o in requirement["options"] if o["id"] == choice[requirement["id"]])
        if not matches(option["keep"], values):
            failed.append(requirement["id"])
    return failed


def default_choice(data: dict) -> dict:
    choice = {requirement["id"]: requirement["default"] for requirement in data["requirements"]}
    choice["reporting"] = data["assessment"]["reporting"]["default"]
    choice["rule"] = rule_of(data)["id"]
    return choice


def all_choices(data: dict, rules: bool = False) -> list[dict]:
    """Every combination of requirement options and readings; with rules=True also every rule."""
    names = [requirement["id"] for requirement in data["requirements"]] + ["reporting"]
    options = [[o["id"] for o in requirement["options"]] for requirement in data["requirements"]]
    options.append([o["id"] for o in data["assessment"]["reporting"]["options"]])
    rule_ids = [rule["id"] for rule in data["assessment"]["rules"]] if rules else [rule_of(data)["id"]]
    return [dict(zip(names, combination), rule=rule_id) for rule_id in rule_ids for combination in itertools.product(*options)]


def evaluate(data: dict, choice: dict) -> dict:
    """Everything the explorer shows for one choice."""
    findings, predictions = [], []
    for prediction in data["predictions"]:
        rows = []
        for finding in prediction["findings"]:
            values = values_of(prediction, finding, choice["reporting"])
            outcome, step, because = judge(data, values, choice.get("rule"))
            failed = failed_requirements(data, values, choice)
            rows.append({"id": finding["id"], "prediction": prediction["id"], "study": prediction["study"], "hypothesis": prediction["hypothesis"],
                         "analysis": finding["analysis"], "outcome": outcome, "step": step, "because": because, "failed": failed, "kept": not failed})
        findings.extend(rows)
        kept = [row for row in rows if row["kept"]]
        predictions.append({"id": prediction["id"], "study": prediction["study"], "hypothesis": prediction["hypothesis"], "kept": bool(kept),
                            "by": [row["id"] for row in kept], "outcomes": [row["outcome"] for row in kept],
                            "failed": sorted({name for row in rows for name in row["failed"]}) if not kept else []})
    kept_findings = [row for row in findings if row["kept"]]
    order = [outcome["id"] for outcome in data["outcomes"]]
    tally = {outcome: sum(row["outcome"] == outcome for row in kept_findings) for outcome in order}
    near = [row for row in findings if len(row["failed"]) == 1]
    units = {
        "finding": len(kept_findings),
        "prediction": sum(p["kept"] for p in predictions),
        "hypothesis": len({row["hypothesis"] for row in kept_findings}),
        "study": len({row["study"] for row in kept_findings}),
    }
    with_outcome = lambda outcome: {  # noqa: E731 - a small table is clearer than four functions
        "finding": sum(row["outcome"] == outcome for row in kept_findings),
        "prediction": len({row["prediction"] for row in kept_findings if row["outcome"] == outcome}),
        "hypothesis": len({row["hypothesis"] for row in kept_findings if row["outcome"] == outcome}),
        "study": len({row["study"] for row in kept_findings if row["outcome"] == outcome}),
    }
    return {"choice": dict(choice), "findings": findings, "predictions": predictions, "tally": tally, "units": units,
            "unitsByOutcome": {outcome: with_outcome(outcome) for outcome in order}, "nearMisses": [row["id"] for row in near]}


def compare(data: dict, before: dict, after: dict) -> dict:
    """What changes between two choices: findings and predictions gained, lost and kept, and findings judged differently."""
    a, b = evaluate(data, before), evaluate(data, after)
    kept_a = {row["id"] for row in a["findings"] if row["kept"]}
    kept_b = {row["id"] for row in b["findings"] if row["kept"]}
    outcome_a = {row["id"]: row["outcome"] for row in a["findings"]}
    outcome_b = {row["id"]: row["outcome"] for row in b["findings"]}
    pred_a = {p["id"] for p in a["predictions"] if p["kept"]}
    pred_b = {p["id"] for p in b["predictions"] if p["kept"]}
    order = [row["id"] for row in a["findings"]]
    pred_order = [p["id"] for p in a["predictions"]]
    changed = [name for name in before if before[name] != after.get(name)]
    return {
        "settingsChanged": changed,
        "findings": {"gained": [i for i in order if i in kept_b - kept_a], "lost": [i for i in order if i in kept_a - kept_b],
                     "kept": [i for i in order if i in kept_a & kept_b],
                     "rejudged": [{"id": i, "from": outcome_a[i], "to": outcome_b[i]} for i in order if i in kept_a & kept_b and outcome_a[i] != outcome_b[i]]},
        "predictions": {"gained": [i for i in pred_order if i in pred_b - pred_a], "lost": [i for i in pred_order if i in pred_a - pred_b],
                        "kept": [i for i in pred_order if i in pred_a & pred_b]},
        "tally": {"before": a["tally"], "after": b["tally"]},
        "units": {"before": a["units"], "after": b["units"]},
        "sameCountDifferentContent": len(pred_a) == len(pred_b) and pred_a != pred_b,
    }


# ----------------------------------------------------------------------------------------------------------------------
# The smallest changes of the requirements under which something remains
# ----------------------------------------------------------------------------------------------------------------------

def relax_steps(requirement: dict, start: str, to: str) -> int | None:
    """0 if the two options are the same, the number of steps if 'to' is looser, None if it is stricter or of another kind."""
    if start == to:
        return 0
    looser = next(o for o in requirement["options"] if o["id"] == start).get("relaxesTo", [])
    return looser.index(to) + 1 if to in looser else None


def requirement_choices(data: dict, choice: dict) -> list[dict]:
    """Every combination of requirement options, with the reading and the rule of 'choice'."""
    names = [requirement["id"] for requirement in data["requirements"]]
    options = [[o["id"] for o in requirement["options"]] for requirement in data["requirements"]]
    return [dict(choice, **dict(zip(names, combination))) for combination in itertools.product(*options)]


def _target_rows(result: dict, target: dict) -> list[dict]:
    if target.get("prediction"):
        return [row for row in result["findings"] if row["prediction"] == target["prediction"]]
    if target.get("study"):
        return [row for row in result["findings"] if row["study"] == target["study"]]
    return result["findings"]


def keeps_target(result: dict, target: dict) -> bool:
    """Whether an evaluation keeps the target: one prediction, one study, or (no target) anything at all."""
    return any(row["kept"] for row in _target_rows(result, target))


def smallest_changes(data: dict, choice: dict, target: dict | None = None, cache: dict | None = None) -> dict:
    """The smallest changes of the requirements under which the target remains (see assets/js/rules.js).

    Every combination of requirement options is tried. A change is listed if no other admitted change touches only
    some of the same requirements and relaxes none of them further. 'cache' may hold evaluations of earlier calls.
    """
    target = target or {}
    cache = {} if cache is None else cache

    def evaluated(value: dict) -> dict:
        key = tuple(sorted(value.items()))
        if key not in cache:
            cache[key] = evaluate(data, value)
        return cache[key]

    now = evaluated(choice)
    rows = _target_rows(now, target)
    names = [requirement["id"] for requirement in data["requirements"]]
    blocked = [name for name in names if rows and all(name in row["failed"] for row in rows)]
    if keeps_target(now, target):
        return {"remains": True, "blockedBy": [], "proposals": []}
    admitted = []
    for candidate in requirement_choices(data, choice):
        changes = [{"requirement": r["id"], "from": choice[r["id"]], "to": candidate[r["id"]], "steps": relax_steps(r, choice[r["id"]], candidate[r["id"]])}
                   for r in data["requirements"] if candidate[r["id"]] != choice[r["id"]]]
        if not changes:
            continue
        result = evaluated(candidate)
        if keeps_target(result, target):
            admitted.append({"choice": candidate, "changes": changes, "result": result})

    def within(a: dict, b: dict) -> bool:
        for x in a["changes"]:
            y = next((entry for entry in b["changes"] if entry["requirement"] == x["requirement"]), None)
            if y is None or not (y["to"] == x["to"] or (x["steps"] is not None and y["steps"] is not None and x["steps"] <= y["steps"])):
                return False
        return True

    minimal = [a for a in admitted if not any(b is not a and within(b, a) for b in admitted)]
    size = lambda entry: len(entry["changes"])  # noqa: E731
    weight = lambda entry: sum(1 if c["steps"] is None else c["steps"] for c in entry["changes"])  # noqa: E731
    option_index = {r["id"]: [o["id"] for o in r["options"]] for r in data["requirements"]}
    key = lambda entry: " ".join(f"{names.index(c['requirement'])}{option_index[c['requirement']].index(c['to'])}" for c in entry["changes"])  # noqa: E731
    minimal.sort(key=lambda entry: (size(entry), weight(entry), key(entry)))
    fewest = min(map(size, minimal), default=0)
    mildest = min(map(weight, minimal), default=0)
    return {"remains": False, "blockedBy": blocked, "proposals": [
        {"choice": entry["choice"], "changes": entry["changes"], "relaxesOnly": all(c["steps"] is not None for c in entry["changes"]),
         "fewest": size(entry) == fewest, "mildest": weight(entry) == mildest,
         "by": [row["id"] for row in _target_rows(entry["result"], target) if row["kept"]],
         "units": entry["result"]["units"], "tally": entry["result"]["tally"]} for entry in minimal]}


def idle_requirements(data: dict, choice: dict) -> list[dict]:
    """Requirements that do nothing under the current choice: a looser option leaves exactly the same results."""
    kept = lambda value: [row["id"] for row in evaluate(data, value)["findings"] if row["kept"]]  # noqa: E731
    now = kept(choice)
    idle = []
    for requirement in data["requirements"]:
        looser = next(o for o in requirement["options"] if o["id"] == choice[requirement["id"]]).get("relaxesTo", [])
        same = [option for option in looser if kept(dict(choice, **{requirement["id"]: option})) == now]
        if same:
            idle.append({"requirement": requirement["id"], "from": choice[requirement["id"]], "to": same[-1], "whole": len(same) == len(looser)})
    return idle


def all_targets(data: dict) -> list[dict]:
    return [{}] + [{"study": study["id"]} for study in data["studies"]] + [{"prediction": prediction["id"]} for prediction in data["predictions"]]


def supply_from_schedule(schedule: dict, finding_schedule: dict) -> str:
    """Whether the introductions of all compared units were complete when the outcome was read.

    schedule: {"groups": {"1": [0], ...}} with the days of the introductions of each group; a survey
    precedes an introduction made on the same day. finding_schedule: {"surveys": [...], "groups": [...]}.
    """
    complete = [day > max(schedule["groups"][str(group)]) for group in finding_schedule["groups"] for day in finding_schedule["surveys"]]
    return "ended" if all(complete) else "continuing" if not any(complete) else "partly"


def main() -> int:
    data = load()
    if "--changes-json" in sys.argv:
        # every choice and every target, in a compact form, for the comparison with the browser's implementation
        out = []
        cache: dict = {}
        for choice in all_choices(data, rules=True):
            row = {"choice": choice, "idle": idle_requirements(data, choice), "targets": []}
            for target in all_targets(data):
                found = smallest_changes(data, choice, target, cache)
                row["targets"].append({"target": target, "remains": found["remains"], "blockedBy": found["blockedBy"],
                                       "proposals": [{"changes": p["changes"], "fewest": p["fewest"], "mildest": p["mildest"], "relaxesOnly": p["relaxesOnly"], "by": p["by"],
                                                      "units": p["units"]} for p in found["proposals"]]})
            out.append(row)
        json.dump(out, sys.stdout)
        return 0
    choice = default_choice(data)
    result = evaluate(data, choice)
    labels = {outcome["id"]: outcome["label"] for outcome in data["outcomes"]}
    print("Default settings:", ", ".join(f"{k} = {v}" for k, v in choice.items()))
    for row in result["findings"]:
        print(f"  {row['id']:<9} {labels[row['outcome']]:<22} step {row['step']}  {row['because']}")
    print("Tally:", {labels[k]: v for k, v in result["tally"].items()})
    print("Units that remain:", result["units"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
