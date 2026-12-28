#!/usr/bin/env python3
"""Write flat tables from data/evidence.json.

Usage (from the repository root):
    python3 scripts/export_tables.py            write the tables into data/
    python3 scripts/export_tables.py --to DIR   write them into DIR instead (used by the checks, which never
                                                overwrite the stored tables)

data/evidence.json is the single source of truth for the application. The tables are
convenience copies for readers who prefer a spreadsheet or a script:

    data/statements.csv            one row per statement and source location
    data/variables.csv             one row per measured or manipulated variable
    data/predictions.csv           one row per prediction: cause, outcome, expected direction and where it comes from
    data/findings.csv              one row per evidence record: comparison, classification, agreement, outcome
    data/classification.csv        one row per classified property, with the reason and where to check it
    data/relations.csv             the links between records as subject, relation, object
    data/armstrong_pools.csv       the pool table behind the chart (presence, cover, turions, final dry mass)
    data/hi_knowledge_coverage.csv where the three studies stand in the workbook
    data/combinations.json         the outcome of every evidence record under every rule and reading, and which
                                   results meet every combination of requirements (computed by
                                   scripts/evidence_rules.py; a browser test compares the application's own
                                   computation with it)

Only the Python standard library is needed.
"""

from __future__ import annotations

import csv
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "evidence.json"

sys.path.insert(0, str(ROOT / "scripts"))
import evidence_rules as rules  # noqa: E402

BASIS_LABEL = {"authors": "stated by the authors", "reading": "our reading", "workbook": "Hi Knowledge workbook", "check": "our check"}
PART_LABEL = {"H": "Hypothesis", "O": "Operationalization", "C": "Context", "E": "Evidence", "N": "Note on a check"}


def link(ref: dict, documents: dict) -> str:
    """The most precise link available for a source location."""
    if ref.get("url"):
        return ref["url"]
    base = documents[ref["doc"]]["url"]
    if ref["doc"] == "repository":
        return ref["where"].split(",")[0]
    return f"{base}#{ref['anchor']}" if ref.get("anchor") else base


def place(ref: dict, documents: dict) -> str:
    return f"{documents[ref['doc']]['short']}: {ref['where']}" + (f" ({ref['page']})" if ref.get("page") else "")


def plain(value: object) -> object:
    """Drop the asterisks that mark scientific names for italics in the application."""
    return value.replace("*", "") if isinstance(value, str) else value


def to_csv(header: list[str], rows: list[list[object]]) -> str:
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(header)
    for row in rows:
        writer.writerow(["" if value is None else plain(value) for value in row])
    return buffer.getvalue()


def combinations(data: dict) -> dict:
    """Everything the rule engine derives, in a compact form."""
    # Keep exported text independent of Python's docstring indentation and optimisation flags.
    description = (
        "'outcomes' gives, per rule and reading, one outcome per evidence record in the order of 'findings'. "
        "'meets' gives, per combination of requirement options, a string with 1 for every evidence record that meets "
        "all requirements at once and 0 otherwise. Which results meet the requirements does not depend on the rule "
        "or the reading."
    )
    order = [f["id"] for p in data["predictions"] for f in p["findings"]]
    requirement_ids = [r["id"] for r in data["requirements"]]
    outcomes: dict[str, dict[str, list[str]]] = {}
    meets: dict[str, str] = {}
    for choice in rules.all_choices(data, rules=True):
        result = rules.evaluate(data, choice)
        by_id = {row["id"]: row for row in result["findings"]}
        outcomes.setdefault(choice["rule"], {})[choice["reporting"]] = [by_id[i]["outcome"] for i in order]
        key = "|".join(choice[r] for r in requirement_ids)
        marks = "".join("1" if by_id[i]["kept"] else "0" for i in order)
        if meets.setdefault(key, marks) != marks:
            raise ValueError("which results meet the requirements must not depend on rule or reading")
    return {"note": "Computed from evidence.json by scripts/evidence_rules.py. " + description,
            "findings": order, "predictionOf": {f["id"]: p["id"] for p in data["predictions"] for f in p["findings"]},
            "requirements": requirement_ids, "outcomes": outcomes, "meets": meets,
            "count": {"requirementCombinations": len(meets), "rules": len(outcomes), "readings": len(next(iter(outcomes.values()))),
                      "all": len(meets) * len(outcomes) * len(next(iter(outcomes.values())))}}


def build_all(data: dict) -> dict[str, str]:
    documents = {d["id"]: d for d in data["documents"]}
    studies = {s["id"]: s for s in data["studies"]}
    statements = {s["id"]: s for s in data["statements"]}
    variables = {v["id"]: v for v in data["variables"]}
    analyses = {a["id"]: a for a in data["analyses"]}
    hypotheses = {h["id"]: h for h in data["studyHypotheses"]}
    value_label = {(d["id"], v["id"]): v["label"] for d in data["dimensions"] for v in d["values"]}
    reporting = [o["id"] for o in data["assessment"]["reporting"]["options"]]
    default_rule = rules.rule_of(data)["id"]

    statement_rows = []
    for statement in data["statements"]:
        for ref in statement["refs"]:
            statement_rows.append([statement["id"], studies[statement["study"]]["label"], PART_LABEL[statement["part"]], statement["title"], statement["text"],
                                   BASIS_LABEL[statement["basis"]], documents[ref["doc"]]["short"], ref["where"], ref.get("page"), link(ref, documents)])

    variable_rows = [[v["id"], studies[v["study"]]["label"], v["role"], v["construct"], v["name"], v["unit"], v["levels"],
                      "yes" if v["direct"] else "no", v.get("source")] for v in data["variables"]]

    def where_to_check(entry: dict) -> str:
        places = [place(r, documents) for s in entry.get("see", []) for r in statements[s]["refs"]]
        return "; ".join(dict.fromkeys(places))

    prediction_rows, finding_rows, classification_rows, relation_rows = [], [], [], []
    for prediction in data["predictions"]:
        pid, relation = prediction["id"], prediction["relation"]
        terms = relation["terms"]
        prediction_rows.append([
            pid, studies[prediction["study"]]["label"], hypotheses[prediction["hypothesis"]]["label"], prediction["title"], prediction["prediction"],
            "; ".join(variables[t["variable"]]["name"] for t in terms), "; ".join(t["expected"] for t in terms), relation["termsAre"],
            variables[relation["effect"]]["name"], "; ".join(variables[g]["name"] for g in relation["given"]),
            "; ".join(statements[c]["title"] for c in relation["conditions"]),
            prediction["direction"]["source"], prediction["direction"]["why"], "; ".join(place(r, documents) for r in prediction["direction"]["refs"]),
            prediction["bearing"], "; ".join(prediction["pressure"]), prediction["success"],
            *[prediction["classification"][d["id"]]["value"] for d in data["dimensions"] if d["id"] in prediction["classification"]],
            prediction["authors"]["position"], prediction["authors"]["text"],
            prediction.get("expert", {}).get("code"), ", ".join(str(r) for r in prediction.get("expert", {}).get("rows", [])),
            len(prediction["findings"]), prediction["shows"], prediction["doesNotShow"]])
        for name, entry in prediction["classification"].items():
            classification_rows.append([pid, "prediction", name, entry["value"], value_label[(name, entry["value"])], entry["why"], where_to_check(entry)])
        relation_rows += [[pid, "part_of_study_hypothesis", prediction["hypothesis"]], [pid, "has_outcome_variable", relation["effect"]]]
        relation_rows += [[pid, f"has_cause_expected_{t['expected']}", t["variable"]] for t in terms]
        relation_rows += [[pid, "holds_fixed", g] for g in relation["given"]]
        relation_rows += [[pid, "under_condition", c] for c in relation["conditions"]]

        for finding in prediction["findings"]:
            fid, classification = finding["id"], finding["classification"]
            outcome = {option: rules.judge(data, rules.values_of(prediction, finding, option), default_rule)[0] for option in reporting}
            values = rules.values_of(prediction, finding, data["assessment"]["reporting"]["default"])
            finding_rows.append([
                fid, pid, studies[prediction["study"]]["label"], finding["label"], analyses[finding["analysis"]]["label"],
                variables[finding["term"]]["name"], variables[relation["effect"]]["name"], finding["holds"], finding["comparison"], finding["time"],
                finding.get("condition"), rules.expected_sign(prediction, finding), finding["observed"]["sign"], finding["observed"]["basis"], values["agreement"],
                *[classification[d["id"]]["value"] for d in data["dimensions"] if d["id"] in classification],
                finding.get("presenceKind"), *[outcome[option] for option in reporting],
                finding["result"], finding["stats"], (finding.get("ownCheck") or {}).get("text"), (finding.get("ownCheck") or {}).get("output"),
                "; ".join(place(r, documents) for r in finding["refs"]), " | ".join(link(r, documents) for r in finding["refs"])])
            for name, entry in classification.items():
                classification_rows.append([fid, "finding", name, entry["value"], value_label[(name, entry["value"])], entry["why"], where_to_check(entry)])
            relation_rows += [[fid, "result_for_prediction", pid], [fid, "from_analysis", finding["analysis"]], [fid, "tests_term", finding["term"]]]
    for variable in data["variables"]:
        relation_rows.append([variable["id"], "operationalizes", variable["construct"]])
    for analysis in data["analyses"]:
        relation_rows += [[analysis["id"], "analysis_of_study", analysis["study"]], [analysis["id"], "uses_data", analysis["dataBasis"]]]
    for hypothesis in data["studyHypotheses"]:
        relation_rows += [[hypothesis["id"], "stated_in_study", hypothesis["study"]], [hypothesis["id"], "instance_of", data["hypothesis"]["id"]]]

    figure = data["figures"]["armstrongPools"]
    pool_rows = [[str(pool["id"]), str(pool["assigned"]), str(pool["fragments"]), "1" if pool["flooded"] else "0"]
                 + ["" if mark == "-" else mark for mark in pool["present"]]
                 + ["" if value is None else repr(value) for value in pool["cover"]]
                 + ["" if pool["turions"] is None else str(pool["turions"]), "" if pool["dryMass"] is None else repr(pool["dryMass"])] for pool in figure["pools"]]

    workbook = data["hypothesis"]["workbook"]
    coverage_rows = []
    for entry in workbook["coverage"]:
        study = studies[entry["study"]]
        coverage_rows.append([study["label"], documents[entry["study"]]["doi"], workbook["file"], workbook["sheetChecked"], entry["searched"],
                              "yes" if entry["inWorkbook"] else "no", ", ".join(str(r) for r in entry["rows"]), entry["coding"],
                              study["networkMapping"], workbook["retrieved"]])

    prediction_dims = [d["id"] for d in data["dimensions"] if d["level"] == "prediction" and d["id"] not in ("directionSource", "bearing")]
    finding_dims = [d["id"] for d in data["dimensions"] if d["level"] == "finding" and d["id"] not in ("holds", "observed")]
    return {
        "combinations.json": json.dumps(combinations(data), ensure_ascii=False, indent=1) + "\n",
        "statements.csv": to_csv(["statement_id", "study", "framework_part", "title", "statement", "basis", "source", "location", "page", "link"], statement_rows),
        "variables.csv": to_csv(["variable_id", "study", "role", "construct", "name", "unit", "levels", "recorded_directly", "how_pressure_is_known"], variable_rows),
        "predictions.csv": to_csv(
            ["prediction_id", "study", "study_hypothesis", "relationship", "prediction", "cause_variables", "expected_directions", "causes_are", "outcome_variable",
             "held_fixed", "conditions", "direction_from", "direction_reason", "direction_locations", "bears_on_hypothesis", "pressure_facets", "success_facet"]
            + prediction_dims + ["authors_position", "authors_say", "workbook_code", "workbook_rows", "reported_results", "what_it_shows", "what_it_does_not_show"],
            prediction_rows),
        "findings.csv": to_csv(
            ["finding_id", "prediction_id", "study", "reported_result", "analysis", "cause_variable", "outcome_variable", "held_constant", "comparison", "time", "condition",
             "expected_direction", "reported_direction", "direction_read_from", "agreement"]
            + finding_dims + ["presence_kind"] + [f"outcome_if_{option}" for option in reporting]
            + ["result", "statistics_as_reported", "own_check", "own_check_output", "locations", "links"],
            finding_rows),
        "classification.csv": to_csv(["record_id", "level", "dimension", "value", "value_label", "reason", "where_to_check"], classification_rows),
        "relations.csv": to_csv(["subject", "relation", "object"], relation_rows),
        "armstrong_pools.csv": to_csv(
            ["pool_id", "introductions_assigned", "fragments_per_event", "reached_by_flood"]
            + [f"present_day_{day}" for day in figure["surveys"]] + [f"cover_percent_day_{day}" for day in figure["surveys"]] + ["turions_at_the_end", "final_dry_mass_g"],
            pool_rows),
        "hi_knowledge_coverage.csv": to_csv(
            ["study", "doi", "workbook_file", "sheet", "search", "in_workbook", "rows", "coding_in_workbook", "mapping_to_network", "workbook_retrieved"], coverage_rows),
    }


def main() -> None:
    target = ROOT / "data"
    if "--to" in sys.argv:
        target = Path(sys.argv[sys.argv.index("--to") + 1])
        target.mkdir(parents=True, exist_ok=True)
    data = json.loads(DATA.read_text(encoding="utf-8"))
    for name, text in build_all(data).items():
        (target / name).write_text(text, encoding="utf-8")
        size = f"{json.loads(text)['count']['all']} combinations" if name.endswith(".json") else f"{sum(1 for _ in csv.reader(io.StringIO(text))) - 1} rows"
        print(f"wrote {target.name}/{name} ({size})")


if __name__ == "__main__":
    main()
