#!/usr/bin/env python3
"""Which single annotations matter most? A sensitivity analysis for planning human review.

Every evidence record is classified property by property. This script changes ONE property
of ONE result (or of one prediction) to each of its other values and records what that would do
to the conclusions the explorer draws:

    outcomeChanges     the outcome of an evidence record under the default rule changes
    combinations       in how many of the requirement combinations the picture changes
                       (which results remain, or how they are judged)
    supportLost        in how many combinations supported results exist now and none would remain
    supportGained      in how many combinations no supported result exists now and one would appear

These are SIMULATED changes: each alternative value is tried mechanically, whether or not a
careful reader would find it plausible for that result. They say where a wrong annotation
would cost most, not where the annotation is wrong. Nothing here is a human judgement.

Writes data/review_priorities.json. With --check, compares the stored file with a fresh
calculation and writes nothing.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import evidence_rules as rules  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "data" / "review_priorities.json"

# The properties a reviewer rates, and where they are stored. All of them feed the default rule or a requirement.
FINDING_PROPERTIES = ["target", "test", "observed", "uncertainty", "separability", "conditioning", "supply"]
PREDICTION_PROPERTIES = ["pressureSource", "assignment"]
# One change of two properties at once, because the default rule needs both: a reader who takes a result
# as tested will also rate its uncertainty.
JOINT = {"id": "clear-test", "label": "taken as a clear, tested result", "set": {"test": "test", "uncertainty": "clear"}}


def get_value(prediction: dict, finding: dict | None, name: str) -> str:
    if name == "observed":                                  # the reported direction is stored outside the classification
        return finding["observed"]["sign"]
    return (finding if finding is not None and name in finding["classification"] else prediction)["classification"][name]["value"]


class Trial:
    """Change properties of one result or prediction in place, and put everything back afterwards."""

    def __init__(self, prediction: dict, finding: dict | None, changes: dict):
        self.prediction, self.finding, self.changes, self.undo = prediction, finding, changes, []

    def __enter__(self):
        for name, value in self.changes.items():
            if name == "observed":
                self.undo.append((self.finding["observed"], "sign", self.finding["observed"]["sign"]))
                self.finding["observed"]["sign"] = value
                if "alternatives" in self.finding:           # a reviewer who settles the direction settles the two readings as well
                    self.undo.append((self.finding, "alternatives", self.finding.pop("alternatives")))
            else:
                entry = (self.finding if self.finding is not None and name in self.finding["classification"] else self.prediction)["classification"][name]
                self.undo.append((entry, "value", entry["value"]))
                entry["value"] = value
        return self

    def __exit__(self, *_):
        for holder, key, old in reversed(self.undo):
            holder[key] = old


def picture(data: dict, combinations: list[dict], readings: list[str]) -> list[tuple]:
    """For every combination of requirements and every reading: which results remain, and how each is judged.

    Each result is classified and judged with the public functions of evidence_rules (values_of, judge, matches),
    exactly as the explorer does it. Whether a result meets an option of a requirement is looked up once per result;
    the loop over the combinations then only combines these answers, which keeps the script fast.
    """
    options = [(requirement["id"], option["id"], option["keep"]) for requirement in data["requirements"] for option in requirement["options"]]
    rows = []
    for reading in readings:
        judged = []
        for prediction in data["predictions"]:
            for finding in prediction["findings"]:
                values = rules.values_of(prediction, finding, reading)
                meets = {(requirement, option) for requirement, option, keep in options if rules.matches(keep, values)}
                judged.append((finding["id"], rules.judge(data, values)[0], meets))
        for combination in combinations:
            wanted = [(requirement["id"], combination[requirement["id"]]) for requirement in data["requirements"]]
            rows.append(tuple((finding_id, outcome) for finding_id, outcome, meets in judged if all(pair in meets for pair in wanted)))
    return rows


def effect(base: list[tuple], changed: list[tuple]) -> dict:
    supports = lambda kept: sum(outcome == "supports" for _, outcome in kept)  # noqa: E731
    return {
        "combinations": sum(a != b for a, b in zip(base, changed)),
        "supportLost": sum(supports(a) > 0 and supports(b) == 0 for a, b in zip(base, changed)),
        "supportGained": sum(supports(a) == 0 and supports(b) > 0 for a, b in zip(base, changed)),
    }


def build() -> dict:
    data = rules.load()
    default = rules.default_choice(data)
    readings = [option["id"] for option in data["assessment"]["reporting"]["options"]]
    combinations = [choice for choice in rules.all_choices(data) if choice["reporting"] == default["reporting"]]   # 54 sets of requirements
    base = picture(data, combinations, readings)
    outcomes_now = lambda: {row["id"]: row["outcome"] for row in rules.evaluate(data, default)["findings"]}  # noqa: E731
    base_outcomes = outcomes_now()
    values_of = {dimension["id"]: [value["id"] for value in dimension["values"]] for dimension in data["dimensions"]}

    def tried(prediction: dict, finding: dict | None, changes: dict) -> dict:
        with Trial(prediction, finding, changes):
            outcomes = outcomes_now()
            result = effect(base, picture(data, combinations, readings))
        result["outcomeChanges"] = [{"finding": key, "from": base_outcomes[key], "to": outcomes[key]} for key in outcomes if outcomes[key] != base_outcomes[key]]
        return result

    units = [("finding", prediction, finding, name) for prediction in data["predictions"] for finding in prediction["findings"] for name in FINDING_PROPERTIES]
    units += [("prediction", prediction, None, name) for prediction in data["predictions"] for name in PREDICTION_PROPERTIES]

    items = []
    for level, prediction, finding, name in units:
        current = get_value(prediction, finding, name)
        alternatives = [{"value": value, **tried(prediction, finding, {name: value})} for value in values_of[name] if value != current]
        worst = {key: max(alternative[key] for alternative in alternatives) for key in ("combinations", "supportLost", "supportGained")}
        worst["outcomeChanges"] = max(len(alternative["outcomeChanges"]) for alternative in alternatives)
        own = (finding or prediction)["id"]
        compact = []
        for alternative in alternatives:
            if not (alternative["combinations"] or alternative["outcomeChanges"]):
                continue                                         # an alternative without any effect is left out of the file
            changes = alternative.pop("outcomeChanges")
            to = next((change["to"] for change in changes if change["finding"] == own), None)
            compact.append({"value": alternative["value"], **({"to": to} if to else {}), "changed": len(changes),
                            **{key: alternative[key] for key in ("combinations", "supportLost", "supportGained")}})
        items.append({"level": level, "id": own, "study": prediction["study"], "property": name, "current": current, "worst": worst, "alternatives": compact})

    def weight(item: dict) -> tuple:
        w = item["worst"]
        return (-(w["supportLost"] + w["supportGained"]), -w["outcomeChanges"], -w["combinations"], item["id"], item["property"])

    items.sort(key=weight)
    for rank, item in enumerate(items, start=1):
        item["rank"] = rank

    # the one joint change: a result that is not a clear, tested result is taken as one
    joint = []
    for prediction in data["predictions"]:
        for finding in prediction["findings"]:
            if all(get_value(prediction, finding, name) == value for name, value in JOINT["set"].items()):
                continue
            result = tried(prediction, finding, JOINT["set"])
            if result["supportGained"] or result["outcomeChanges"]:
                joint.append({"id": finding["id"], "study": prediction["study"], "to": (result["outcomeChanges"] or [{"to": base_outcomes[finding["id"]]}])[0]["to"],
                              "combinations": result["combinations"], "supportGained": result["supportGained"]})
    joint.sort(key=lambda row: (-row["supportGained"], -row["combinations"], row["id"]))

    # order in which a reviewer sees the evidence records: by the most consequential of their properties
    order, seen = [], set()
    by_prediction = {prediction["id"]: [finding["id"] for finding in prediction["findings"]] for prediction in data["predictions"]}
    for item in items:
        for finding_id in ([item["id"]] if item["level"] == "finding" else by_prediction[item["id"]]):
            if finding_id not in seen:
                seen.add(finding_id)
                order.append(finding_id)

    return {
        "schema": "review-priorities/1.0",
        "kind": "simulated",
        "note": "Simulated changes of single annotations, not judgements: every other value of a property is tried mechanically. "
                "The numbers say where a wrong annotation would cost most, not where an annotation is wrong.",
        "rule": default["rule"],
        "combinationsTried": len(base),
        "combinationsNote": f"{len(combinations)} combinations of requirements, each under {len(readings)} ways of reading results that a paper reports in two ways",
        "properties": {"finding": FINDING_PROPERTIES, "prediction": PREDICTION_PROPERTIES},
        "summary": {"annotations": len(items), "withoutAnyEffect": sum(1 for item in items if not any(item["worst"].values())),
                    "canRemoveAllSupport": sum(1 for item in items if item["worst"]["supportLost"]),
                    "canCreateSupport": sum(1 for item in items if item["worst"]["supportGained"]),
                    "canChangeAnOutcome": sum(1 for item in items if item["worst"]["outcomeChanges"])},
        "order": order,
        "joint": {**JOINT, "results": joint},
        "items": items,
    }


def dump(result: dict) -> str:
    """One annotation per line: small enough for the page, and readable in a diff."""
    head = {key: value for key, value in result.items() if key != "items"}
    lines = json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "items": [\n'
    lines += ",\n".join("  " + json.dumps(item, ensure_ascii=False, separators=(",", ":")) for item in result["items"])
    return lines + "\n ]\n}\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--check", action="store_true", help="compare the stored file with a fresh calculation; write nothing")
    parser.add_argument("--to", type=Path, default=TARGET, help="where to write the file (default: data/review_priorities.json)")
    arguments = parser.parse_args()
    result = build()
    text = dump(result)
    if arguments.check:
        stored = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if stored != text:
            print("data/review_priorities.json differs from a fresh calculation; run scripts/review_priorities.py")
            return 1
        print(f"OK: data/review_priorities.json matches a fresh calculation ({result['summary']['annotations']} annotations)")
        return 0
    arguments.to.write_text(text, encoding="utf-8")
    s = result["summary"]
    print(f"wrote {arguments.to.relative_to(ROOT) if arguments.to.is_relative_to(ROOT) else arguments.to}: {s['annotations']} annotations; "
          f"{s['canChangeAnOutcome']} can change an outcome, {s['canRemoveAllSupport']} can remove all support in some combination, "
          f"{s['canCreateSupport']} can create support where there is none, {s['withoutAnyEffect']} have no effect")
    return 0


if __name__ == "__main__":
    sys.exit(main())
