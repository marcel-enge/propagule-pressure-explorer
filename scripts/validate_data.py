#!/usr/bin/env python3
"""Validate data/evidence.json: structure, vocabularies, links between records, and consistency conditions.

Usage (from the repository root):
    python3 scripts/validate_data.py                     checks, prints OK or every problem
    python3 scripts/validate_data.py --table             also prints the outcome of every evidence record under every rule
    python3 scripts/validate_data.py --data FILE         checks another evidence file (for example a transformed copy; see tests/metamorphic)
                                                         by the conditions that look at the file alone (also: --internal)
    python3 scripts/validate_data.py --only C7,C18       reports only the named conditions

The script reads; it never writes a file.

Only the Python standard library is needed. Exit status 1 if a check fails.

What is checked (the numbered conditions are explained in docs/data-model.md)
----------------------------------------------------------------------------
 S   The file obeys data/evidence.schema.json (a JSON Schema; a small checker for the keywords it uses is built in).
 C1  Identifiers are unique and every reference resolves: studies, documents, statements, variables, analyses,
     study hypotheses, source locations, pointers from a classification to its evidence. Every record names a
     study of this file, and its identifier starts with that study's letter (the schema names no study).
 C2  The levels fit together: a prediction belongs to a hypothesis of its own study, has one outcome variable and
     cause variables of that study, and is filed under exactly the constructs of those variables; a reported
     result tests one of the prediction's cause variables and comes from an analysis of the same study.
 C3  Every prediction and every evidence record is classified in every dimension of its level, with a reason.
 C4  Classifications that depend on each other agree (for example: an observational design has nothing assigned
     and separates nothing; a result without a test has no quantified uncertainty; a result reported in two ways
     is inconsistent and has one alternative for every other way of reading it; a kind of presence is one that the
     file defines; a self-sustaining population is read after the introductions have ended).
 C5  Expected directions are never taken from results: every reference for a direction stands in an abstract,
     introduction or methods section or in the definition of the hypothesis, and the stated origin fits the references.
 C6  The reported uncertainty matches the reported numbers.
 C7  'supply' of every evidence record equals what the study's schedule of introductions gives for the surveys
     and groups that the result compares.
 C8  Every number in the structured estimates also stands in the result's statistics as reported.
 C9  Every rule is well formed and gives every evidence record an outcome under every reading.
 C10 Which predictions remain under the requirements: an independent implementation, written out here without
     the rule module, agrees with scripts/evidence_rules.py for every combination, and a prediction remains only
     through a single result that meets all requirements.
 C11 Every text the explorer shows for a combination holds for every choice under which it is shown ('expect').
 C12 The numbers of our own recomputations equal those printed in the stored output files, and counts quoted in
     the records equal the pool table and the tree counts.
 C13 Figures are internally consistent (design cells, tree end nodes, the 3 x 3 x 10 pool design, schedules).
 C14 The differences between the studies cover the three studies, are profiled on all four layers and cite
     existing records; the Hi Knowledge counts add up.
 C15 Wording: retired labels do not appear, and no text calls one analysis 'the corrected' one.
 C16 The tables in data/ equal what scripts/export_tables.py would write.
 C17 The page shell names the right numbers of predictions and evidence records.
 C18 A result is about 'the same' quantity as its prediction only if the prediction's outcome variable is one that
     its analysis is about; otherwise it is recorded as 'equivalent' or 'differs', with the reason.
 C19 No result is recorded twice: two results of one prediction with the same analysis, cause, comparison, time
     and statistics are one result with two source locations, not two pieces of evidence.
 C20 Where the direction of a result is read from an estimate, it is the sign of that estimate.
 C21 A variable that is computed with an added constant (the logarithm of cover plus one) names the constant with its
     unit, and that unit is the unit of the quantity it is added to; its time unit is the one of the study's schedule.

C22 Every study has one record of scale. An effect of scale counts as 'shown', and an assumption as 'measured', only
     with a table, figure, data set or stored recalculation among its references: a passage of text can claim an effect
     of scale, not show one. Effects that nobody varied are recorded as 'hypothetical'.

C23 Every example of the 'Compare' view and every optional part of a figure has one short question and one short answer,
     under the question it belongs to; the question ends with a question mark.

C1 to C11, C13 to C15 and C18 to C22 look only at the evidence file itself (C23 in part). C12, C16, C17 and the rest of C23 compare it with other files
of the repository (stored outputs of the analyses, the exported tables, the page shell) and are left out for a copy
given with --data.
"""

from __future__ import annotations

import itertools
import json
import re
import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "evidence.json"
SCHEMA = ROOT / "data" / "evidence.schema.json"

sys.path.insert(0, str(ROOT / "scripts"))
import evidence_rules as rules  # noqa: E402
import export_tables  # noqa: E402

EARLY_PARTS = {"abstract", "introduction", "methods"}
RETIRED = ("fully corrected", "the corrected analysis", "no decision", "verdict")


# ----------------------------------------------------------------------------------------------
# A small JSON Schema checker (only the keywords that data/evidence.schema.json uses)
# ----------------------------------------------------------------------------------------------

TYPES = {"object": dict, "array": list, "string": str, "boolean": bool, "null": type(None)}


def is_type(value, name: str) -> bool:
    if name == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if name == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    return isinstance(value, TYPES[name])


def schema_errors(value, schema: dict, path: str = "$") -> list[str]:
    errors: list[str] = []
    if "const" in schema and value != schema["const"]:
        errors.append(f"{path}: must be {schema['const']!r}")
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: {value!r} is not one of {schema['enum']}")
    if "type" in schema:
        allowed = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(is_type(value, name) for name in allowed):
            errors.append(f"{path}: must be of type {' or '.join(allowed)}")
            return errors
    if isinstance(value, str):
        if len(value) < schema.get("minLength", 0):
            errors.append(f"{path}: empty text")
        if "pattern" in schema and not re.search(schema["pattern"], value):
            errors.append(f"{path}: {value!r} does not have the form {schema['pattern']}")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            errors.append(f"{path}: below {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            errors.append(f"{path}: above {schema['maximum']}")
        if "exclusiveMinimum" in schema and value <= schema["exclusiveMinimum"]:
            errors.append(f"{path}: must be above {schema['exclusiveMinimum']}")
    if isinstance(value, list):
        if len(value) < schema.get("minItems", 0):
            errors.append(f"{path}: fewer than {schema['minItems']} entries")
        if "items" in schema:
            for index, item in enumerate(value):
                errors += schema_errors(item, schema["items"], f"{path}[{index}]")
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"{path}: '{key}' is missing")
        properties = schema.get("properties", {})
        additional = schema.get("additionalProperties", True)
        names = schema.get("propertyNames")
        for key, item in value.items():
            where = f"{path}.{key}"
            if names and "enum" in names and key not in names["enum"]:
                errors.append(f"{path}: '{key}' is not a known name")
            if key in properties:
                errors += schema_errors(item, properties[key], where)
            elif additional is False:
                errors.append(f"{path}: unknown key '{key}'")
            elif isinstance(additional, dict):
                errors += schema_errors(item, additional, where)
    return errors


# ----------------------------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------------------------

SUPERSCRIPT = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789-")


def numbers_in(text: str) -> set[float]:
    """Every number written in a text, including forms such as '2.40 × 10⁻⁴' and a Unicode minus."""
    text = text.replace("−", "-").replace(",", "")
    found: set[float] = set()
    for mantissa, exponent in re.findall(r"(-?\d+(?:\.\d+)?) × 10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)", text):
        found.add(float(mantissa) * 10 ** int(exponent.translate(SUPERSCRIPT)))
    for token in re.findall(r"-?\d+(?:\.\d+)?", text):
        found.add(float(token))
    return found


def close_to_any(value: float, candidates: set[float]) -> bool:
    return any(abs(value - c) <= 1e-9 * max(1.0, abs(c)) or abs(abs(value) - abs(c)) <= 1e-12 for c in candidates)


def bootstrap_rows(path: Path) -> dict[tuple[str, str], tuple[float, float, float]]:
    """(analysis, quantity) -> (observed, low, high) as printed by analysis/armstrong_bootstrap.R."""
    table: dict[tuple[str, str], tuple[float, float, float]] = {}
    block = None
    number = r"(-?\d[\d.]*(?:e[+-]?\d+)?)"
    row = re.compile(rf"^\s*(.+?)\s+{number}\s+{number}\s+{number}\s+{number}\s+{number}\s+{number}\s*$")
    for line in path.read_text(encoding="utf-8").splitlines():
        head = re.match(r"^((?:archived|designed)/(?:coded|received)/(?:flood|day)) \(", line)
        if head:
            block = head.group(1)
        elif line.startswith("low, high:"):
            block = None
        match = row.match(line)
        if block and match:
            table[(block, match.group(1))] = (float(match.group(2)), float(match.group(5)), float(match.group(6)))
    return table


def reference_meets(data: dict, choice: dict) -> dict[str, list[str]]:
    """Which predictions remain, and through which results: written out directly from the data file.

    This deliberately shares no code with scripts/evidence_rules.py. A prediction remains if ONE of its reported
    results has, for every requirement, every required property.
    """
    remaining: dict[str, list[str]] = {}
    for prediction in data["predictions"]:
        for finding in prediction["findings"]:
            meets_all = True
            for requirement in data["requirements"]:
                option = [o for o in requirement["options"] if o["id"] == choice[requirement["id"]]][0]
                for name, allowed in option["keep"].items():
                    if name == "successFacet":
                        value = prediction["success"]
                    elif name in prediction["classification"]:
                        value = prediction["classification"][name]["value"]
                    else:
                        value = finding["classification"][name]["value"]
                    if value not in allowed:
                        meets_all = False
            if meets_all:
                remaining.setdefault(prediction["id"], []).append(finding["id"])
    return remaining


# ----------------------------------------------------------------------------------------------
# The checks
# ----------------------------------------------------------------------------------------------

def validate(data: dict, external: bool = True) -> list[str]:
    """All problems of an evidence file. With external=False the conditions that compare it with other files of the repository (C12, C16, C17) are left out."""
    problems: list[str] = []
    bad = problems.append

    # --- S: schema ---------------------------------------------------------------------------------------------
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    problems += [f"S {message}" for message in schema_errors(data, schema)]
    if problems:
        return problems      # the conditions below assume the structure

    studies = {s["id"]: s for s in data["studies"]}
    documents = {d["id"]: d for d in data["documents"]}
    statements = {s["id"]: s for s in data["statements"]}
    variables = {v["id"]: v for v in data["variables"]}
    analyses = {a["id"]: a for a in data["analyses"]}
    hypotheses = {h["id"]: h for h in data["studyHypotheses"]}
    predictions = {p["id"]: p for p in data["predictions"]}
    findings = {f["id"]: (p, f) for p in data["predictions"] for f in p["findings"]}
    values_of = {d["id"]: {v["id"] for v in d["values"]} for d in data["dimensions"]}
    outcome_ids = [o["id"] for o in data["outcomes"]]
    reporting_ids = [o["id"] for o in data["assessment"]["reporting"]["options"]]

    # --- C1: identifiers and references --------------------------------------------------------------------------
    for name, records in (("study", data["studies"]), ("document", data["documents"]), ("statement", data["statements"]), ("variable", data["variables"]),
                          ("analysis", data["analyses"]), ("study hypothesis", data["studyHypotheses"]), ("prediction", data["predictions"]),
                          ("contrast", data["contrasts"]), ("reading", data["readings"])):
        ids = [r["id"] for r in records]
        for duplicate in sorted({i for i in ids if ids.count(i) > 1}):
            bad(f"C1 duplicate {name} id {duplicate}")
    if len(findings) != sum(len(p["findings"]) for p in data["predictions"]):
        bad("C1 duplicate id among the evidence records")

    def check_refs(owner: str, refs: list[dict]) -> None:
        for ref in refs:
            if ref["doc"] not in documents:
                bad(f"C1 {owner}: unknown document '{ref['doc']}'")
            if ref["doc"] == "repository":
                path = (ref.get("url") or ref["where"]).split(",")[0].split(" and ")[0].strip()
                if not (ROOT / path).exists():
                    bad(f"C1 {owner}: '{path}' is not a file of this repository")

    letters = [study["letter"] for study in data["studies"]]
    for duplicate in sorted({letter for letter in letters if letters.count(letter) > 1}):
        bad(f"C1 the letter {duplicate} stands for more than one study")
    for statement in data["statements"]:
        check_refs(statement["id"], statement["refs"])
    for hypothesis in data["studyHypotheses"]:
        check_refs(hypothesis["id"], hypothesis["refs"])
    # Which studies exist is said by the file itself, not by the schema: every record names one of them, and its
    # identifier starts with that study's letter. (A fourth study then needs no change of the schema.)
    for record in data["statements"] + data["studyHypotheses"] + list(variables.values()) + list(analyses.values()) + data["predictions"]:
        if record["study"] not in studies:
            bad(f"C1 {record['id']}: unknown study '{record['study']}'")
        elif not record["id"].startswith(studies[record["study"]]["letter"] + "-"):
            bad(f"C1 {record['id']}: the identifier does not start with the letter of its study")
    known_presence = {kind["id"] for kind in data["presenceKinds"]}
    for study in data["studies"]:
        for pointer in study["questionRefs"] + study["cardRefs"] + study["networkRefs"] + [study["conclusion"]] + study["timeline"]["refs"]:
            if pointer not in statements:
                bad(f"C1 study {study['id']}: unknown statement '{pointer}'")

    # --- C2 to C8: predictions and their evidence records -----------------------------------------------------------
    prediction_dims = [d["id"] for d in data["dimensions"] if d["level"] == "prediction" and d["id"] not in ("directionSource", "bearing")]
    finding_dims = [d["id"] for d in data["dimensions"] if d["level"] == "finding" and d["id"] not in ("holds", "observed")]
    used_analyses: set[str] = set()
    used_hypotheses: set[str] = set()
    for prediction in data["predictions"]:
        pid, relation, study = prediction["id"], prediction["relation"], prediction["study"]
        used_hypotheses.add(prediction["hypothesis"])
        if prediction["hypothesis"] not in hypotheses or hypotheses.get(prediction["hypothesis"], {}).get("study") != study:
            bad(f"C2 {pid}: its study hypothesis is unknown or belongs to another study")
        if study not in studies:
            continue                                   # reported under C1
        if not pid.startswith(studies[study]["letter"] + "-E"):
            bad(f"C2 {pid}: the identifier does not start with the letter of its study")
        effect = variables.get(relation["effect"])
        if effect is None or effect["study"] != study or effect["role"] != "effect":
            bad(f"C2 {pid}: the outcome must be an effect variable of the same study")
        elif effect["construct"] != f"success/{prediction['success']}":
            bad(f"C2 {pid}: filed under success '{prediction['success']}', but its outcome variable is '{effect['construct']}'")
        causes = []
        for term in relation["terms"]:
            cause = variables.get(term["variable"])
            if cause is None or cause["study"] != study or cause["role"] != "cause":
                bad(f"C2 {pid}: '{term['variable']}' must be a cause variable of the same study")
            else:
                causes.append(cause)
        if len({t["variable"] for t in relation["terms"]}) != len(relation["terms"]):
            bad(f"C2 {pid}: a cause variable is named twice")
        if (len(relation["terms"]) == 1) != (relation["termsAre"] == "single"):
            bad(f"C2 {pid}: 'termsAre' must be 'single' exactly when there is one cause variable")
        if causes and sorted({c["construct"].split("/")[1] for c in causes}) != sorted(prediction["pressure"]):
            bad(f"C2 {pid}: filed under pressure {sorted(prediction['pressure'])}, but its cause variables are {sorted({c['construct'] for c in causes})}")
        for pointer in relation["given"]:
            if pointer not in variables or variables[pointer]["study"] != study:
                bad(f"C2 {pid}: 'given' names '{pointer}', which is not a variable of the same study")
        for pointer in relation["conditions"]:
            if pointer not in statements:
                bad(f"C1 {pid}: unknown condition '{pointer}'")
        check_refs(pid, prediction["direction"]["refs"] + prediction["authors"]["refs"])

        # C3, C4 at the level of the prediction
        classification = prediction["classification"]
        if sorted(classification) != sorted(prediction_dims):
            bad(f"C3 {pid}: classified in {sorted(classification)}, expected {sorted(prediction_dims)}")
        for name, entry in classification.items():
            for pointer in entry.get("see", []):
                if pointer not in statements:
                    bad(f"C1 {pid}, {name}: unknown statement '{pointer}'")
        value = {name: entry["value"] for name, entry in classification.items()}
        sources = {c.get("source") for c in causes}
        if causes and sources != {value["pressureSource"]}:
            bad(f"C4 {pid}: pressure is '{value['pressureSource']}', but its cause variables are recorded as {sorted(map(str, sources))}")
        if (value["design"] == "observation") != (value["assignment"] == "observed"):
            bad(f"C4 {pid}: an observational design has nothing assigned, and an experiment assigns")
        if (value["assignment"] == "observed") != (value["allocation"] == "none"):
            bad(f"C4 {pid}: 'allocation' is 'none' exactly when nothing was assigned")
        if value["pressureSource"] == "proxy" and value["assignment"] == "assigned":
            bad(f"C4 {pid}: a stand-in cannot be assigned")
        if (prediction["bearing"] == "allocation") != bool(relation["given"]):
            bad(f"C4 {pid}: a prediction bears on the split of a given amount exactly when it holds a variable fixed")

        # C5: the origin of the expected direction
        direction = prediction["direction"]
        expected = {t["expected"] for t in relation["terms"]}
        parts = [(ref["doc"], ref.get("part")) for ref in direction["refs"]]
        if any(part in ("results", "discussion") or part is None for _, part in parts):
            bad(f"C5 {pid}: a reference for the expected direction stands in the results or the discussion, or names no part of the paper")
        own_early = any(doc == study and part in EARLY_PARTS for doc, part in parts)
        from_hypothesis = any(part == "hypothesis" for _, part in parts)
        if direction["source"] in ("explicit", "argued") and (not own_early or from_hypothesis):
            bad(f"C5 {pid}: a direction that the paper states or argues needs a reference in its abstract, introduction or methods, and none to the general hypothesis")
        if direction["source"] == "reconstructed" and not from_hypothesis:
            bad(f"C5 {pid}: a reconstructed direction must cite the definition of the hypothesis")
        if (direction["source"] == "none") != (expected == {"none"}):
            bad(f"C5 {pid}: the terms have no expected direction exactly when the origin of the direction is 'none'")
        if "none" in expected and expected != {"none"}:
            bad(f"C5 {pid}: either every term has an expected direction or none has")
        if value["formulation"] == "hypothesis" and direction["source"] not in ("explicit", "argued"):
            bad(f"C5 {pid}: a prediction stated as a hypothesis has its direction from the paper")

        for finding in prediction["findings"]:
            fid, fc = finding["id"], finding["classification"]
            if not fid.startswith(pid + "."):
                bad(f"C2 {fid}: the identifier does not start with that of its prediction")
            analysis = analyses.get(finding["analysis"])
            used_analyses.add(finding["analysis"])
            if analysis is None or analysis["study"] != study:
                bad(f"C2 {fid}: its analysis is unknown or belongs to another study")
            if finding["term"] not in {t["variable"] for t in relation["terms"]}:
                bad(f"C2 {fid}: tests '{finding['term']}', which is not a cause variable of {pid}")
            check_refs(fid, finding["refs"])
            if sorted(fc) != sorted(finding_dims):
                bad(f"C3 {fid}: classified in {sorted(fc)}, expected {sorted(finding_dims)}")
                continue
            for name, entry in fc.items():
                for pointer in entry.get("see", []):
                    if pointer not in statements:
                        bad(f"C1 {fid}, {name}: unknown statement '{pointer}'")
            fv = {name: entry["value"] for name, entry in fc.items()}
            sign = finding["observed"]["sign"]

            # C4 at the level of the result
            if value["assignment"] == "observed" and fv["separability"] != "no":
                bad(f"C4 {fid}: what is not assigned is not separable")
            if (value["pressureSource"] == "proxy") != (finding["holds"] == "proxy"):
                bad(f"C4 {fid}: 'holds' is 'proxy' exactly for a stand-in")
            if (fv["test"] == "none") != (sign == "unreported" and finding["observed"]["basis"] == "none" and not finding["estimates"] and fv["test"] == "none"):
                if fv["test"] == "none":
                    bad(f"C4 {fid}: a result without any reported comparison has no direction and no estimates")
            if fv["test"] in ("model", "descriptive", "none") and fv["uncertainty"] != "unquantified":
                bad(f"C4 {fid}: without a test the uncertainty is not quantified")
            if fv["test"] == "test" and fv["uncertainty"] == "unquantified":
                bad(f"C4 {fid}: a reported test quantifies the uncertainty")
            mixed = [fv["uncertainty"] == "mixed", sign == "mixed", "alternatives" in finding]
            if any(mixed) and not all(mixed):
                bad(f"C4 {fid}: 'reported in two ways' must show in the direction, in the uncertainty and in the alternatives together")
            if all(mixed):
                if fv["consistency"] != "inconsistent":
                    bad(f"C4 {fid}: a result reported in two ways is inconsistent")
                wanted = sorted(set(reporting_ids) - {data["assessment"]["reporting"]["default"]})
                if sorted(finding["alternatives"]) != wanted:
                    bad(f"C4 {fid}: needs one alternative for each of {wanted}")
            if fv["supply"] == "unknown" and value["pressureSource"] != "proxy":
                bad(f"C4 {fid}: the supply is unknown only where arrivals were not observed")
            if (prediction["success"] == "persist" or prediction["success"] == "detected") != ("presenceKind" in finding):
                bad(f"C4 {fid}: a result about presence, and only such a result, says what kind of presence it is")
            if "presenceKind" in finding and finding["presenceKind"] not in known_presence:
                bad(f"C4 {fid}: '{finding['presenceKind']}' is not one of the kinds of presence that the file defines")
            if prediction["success"] == "established" and fv["supply"] != "ended":
                bad(f"C4 {fid}: a population can be shown to sustain itself only after the introductions have ended")
            if "robustness" in finding and fv["recheck"] != "fragile":
                bad(f"C4 {fid}: a result with a recorded robustness table is 'fragile'")
            own = finding.get("ownCheck")
            if own and not ((ROOT / own["script"]).exists() and (ROOT / own["output"]).exists()):
                bad(f"C1 {fid}: the script or the output of its own check is missing")

            # C6: uncertainty and numbers
            primary = [e for e in finding["estimates"] if e.get("primary") and "p" in e]
            if fv["uncertainty"] == "clear" and not any(e["p"]["value"] < 0.05 or (e["p"]["op"] == "<" and e["p"]["value"] <= 0.05) for e in primary):
                bad(f"C6 {fid}: 'clear' needs a primary estimate with p below 0.05")
            if fv["uncertainty"] == "unclear" and any(e["p"]["op"] == "<" and e["p"]["value"] <= 0.05 for e in primary):
                bad(f"C6 {fid}: a primary estimate with p below 0.05 is not 'unclear'")
            if fv["uncertainty"] == "unclear" and primary and not any(e["p"]["op"] == "=" and e["p"]["value"] >= 0.05 for e in primary):
                bad(f"C6 {fid}: 'unclear' needs a primary estimate with p of 0.05 or more, or no p-value at all")
            if len([e for e in finding["estimates"] if e.get("primary")]) > 1:
                bad(f"C6 {fid}: more than one primary estimate")

            # C7: supply from the schedule
            schedule = studies[study]["schedule"]
            if schedule["kind"] == "events":
                if "schedule" not in finding:
                    bad(f"C7 {fid}: names no surveys and groups")
                else:
                    if not set(finding["schedule"]["surveys"]) <= set(schedule["surveys"]):
                        bad(f"C7 {fid}: names a survey day that the study does not have")
                    computed = rules.supply_from_schedule(schedule, finding["schedule"])
                    if computed != fv["supply"]:
                        bad(f"C7 {fid}: supply is recorded as '{fv['supply']}', the schedule gives '{computed}'")
            elif fv["supply"] != schedule["kind"]:
                bad(f"C7 {fid}: supply is '{fv['supply']}', the study record says '{schedule['kind']}'")

            # C8: structured estimates stand in the statistics as reported
            stated = numbers_in(finding["stats"])
            for estimate in finding["estimates"]:
                if estimate["ref"] >= len(finding["refs"]):
                    bad(f"C1 {fid}: an estimate points to a source location that is not listed")
                given = [estimate.get(k) for k in ("estimate", "se", "low", "high")] + [estimate.get("p", {}).get("value"), estimate.get("statistic", {}).get("value")]
                for number in (n for n in given if n is not None):
                    if not close_to_any(number, stated):
                        bad(f"C8 {fid}: the estimate {number} ('{estimate['what']}') does not stand in the statistics as reported")

            # C18: the quantity that the result is about
            if analysis is not None:
                about_outcome = relation["effect"] in analysis["outcomes"]
                if fv["target"] == "same" and not about_outcome:
                    bad(f"C18 {fid}: recorded as the same quantity as the prediction, but its analysis is about {analysis['outcomes']}, the prediction about {relation['effect']}")

            # C20: a direction read from an estimate is the sign of that estimate
            if finding["observed"]["basis"] == "estimate" and sign in ("positive", "negative"):
                numbers = [e["estimate"] for e in finding["estimates"] if e.get("primary") and e.get("estimate") is not None]
                if not numbers:
                    bad(f"C20 {fid}: the direction is said to be read from an estimate, but no primary estimate is recorded")
                elif (numbers[0] > 0) != (sign == "positive") or numbers[0] == 0:
                    bad(f"C20 {fid}: recorded as '{sign}', the primary estimate is {numbers[0]}")

        # C19: no result twice
        seen: dict[tuple, str] = {}
        for finding in prediction["findings"]:
            key = (finding["analysis"], finding["term"], finding["comparison"], finding["time"], json.dumps(finding.get("schedule"), sort_keys=True), finding["stats"])
            if key in seen:
                bad(f"C19 {finding['id']}: the same result as {seen[key]} (same analysis, cause, comparison, time and statistics); one result with two source locations is one piece of evidence")
            seen.setdefault(key, finding["id"])

    for unused in sorted(set(analyses) - used_analyses):
        bad(f"C2 analysis {unused} has no evidence record")
    for unused in sorted(set(hypotheses) - used_hypotheses):
        bad(f"C2 study hypothesis {unused} has no prediction")

    # --- C18 (references) and C21: outcome variables of the analyses; constants of transformations --------------------------
    for analysis in data["analyses"]:
        for pointer in analysis["outcomes"]:
            if pointer not in variables or variables[pointer]["study"] != analysis["study"] or variables[pointer]["role"] != "effect":
                bad(f"C18 analysis {analysis['id']}: '{pointer}' is not an outcome variable of its study")
    for variable in data["variables"]:
        transform = variable.get("transform")
        if not transform:
            continue
        base = variables.get(transform["of"])
        if base is None or base["study"] != variable["study"]:
            bad(f"C21 {variable['id']}: computed from '{transform['of']}', which is not a variable of the same study")
            continue
        if transform["constantUnit"] != base["unit"]:
            bad(f"C21 {variable['id']}: the constant {transform['constant']} is given in '{transform['constantUnit']}', the quantity it is added to in '{base['unit']}'; "
                "a constant under a logarithm must be converted with the quantity, or the rate changes")
        if not transform["constant"] > 0:
            bad(f"C21 {variable['id']}: the added constant must be positive")
        unit = studies[variable["study"]]["schedule"].get("unit", studies[variable["study"]]["timeline"]["unit"])
        if transform["per"] != unit:
            bad(f"C21 {variable['id']}: a rate per '{transform['per']}' in a study whose schedule is in '{unit}'")

    # --- C9: rules -------------------------------------------------------------------------------------------------------
    known = dict(values_of) | {"agreement": {v["id"] for v in data["agreement"]["values"]}, "successFacet": {f["id"] for f in data["facets"]["success"]},
                               "expected": {"positive", "negative", "none", "zero"}}
    if sum(bool(rule.get("default")) for rule in data["assessment"]["rules"]) != 1:
        bad("C9 exactly one rule must be the default")
    for rule in data["assessment"]["rules"]:
        if rule["steps"][-1]["if"]:
            bad(f"C9 rule '{rule['id']}' must end with a step that always applies")
        for number, step in enumerate(rule["steps"], start=1):
            for name, allowed in step["if"].items():
                if name not in known or not set(allowed) <= known[name]:
                    bad(f"C9 rule '{rule['id']}', step {number}: unknown property or value in {name} = {allowed}")
        for option in reporting_ids:
            for prediction, finding in findings.values():
                outcome = rules.judge(data, rules.values_of(prediction, finding, option), rule["id"])[0]
                if outcome not in outcome_ids:
                    bad(f"C9 rule '{rule['id']}': {finding['id']} has no valid outcome")
    changed_by_reading = {name for _, f in findings.values() for alt in f.get("alternatives", {}).values() for name in alt}
    for requirement in data["requirements"]:
        if requirement["default"] not in [o["id"] for o in requirement["options"]] or requirement["options"][0]["keep"]:
            bad(f"C9 requirement '{requirement['id']}': the default must be its first option, which keeps everything")
        for option in requirement["options"]:
            for name, allowed in option["keep"].items():
                if name not in known or not set(allowed) <= known[name]:
                    bad(f"C9 requirement '{requirement['id']}', option '{option['id']}': unknown property or value in {name} = {allowed}")
            # a looser option must keep everything that the stricter one keeps, for every result and every reading
            looser = option.get("relaxesTo", [])
            option_ids = [o["id"] for o in requirement["options"]]
            if option["keep"] and (requirement["default"] not in looser or not set(looser) <= set(option_ids) or option["id"] in looser or not option.get("givesUp")):
                bad(f"C9 requirement '{requirement['id']}', option '{option['id']}': 'relaxesTo' must name looser options of the same requirement, the loosest among them, and 'givesUp' must say what is given up")
            if not option["keep"] and (looser or option.get("givesUp")):
                bad(f"C9 requirement '{requirement['id']}', option '{option['id']}': the loosest option cannot be relaxed")
            for other_id in looser:
                other = next((o for o in requirement["options"] if o["id"] == other_id), None)
                if other is None:
                    continue
                for prediction, finding in findings.values():
                    for reading in reporting_ids:
                        values = rules.values_of(prediction, finding, reading)
                        if rules.matches(option["keep"], values) and not rules.matches(other["keep"], values):
                            bad(f"C9 requirement '{requirement['id']}': {finding['id']} meets '{option['id']}' but not the looser '{other_id}'")
                if name in changed_by_reading | {"agreement"}:
                    bad(f"C9 requirement '{requirement['id']}': '{name}' depends on how a result is read and cannot be required")

    # --- C10: the independent implementation -----------------------------------------------------------------------------
    combinations = 0
    for choice in rules.all_choices(data, rules=True):
        combinations += 1
        result = rules.evaluate(data, choice)
        reference = reference_meets(data, choice)
        engine = {p["id"]: p["by"] for p in result["predictions"] if p["kept"]}
        if engine != reference:
            bad(f"C10 {choice}: the rule module keeps {engine}, the independent implementation {reference}")
        for prediction in result["predictions"]:
            for fid in prediction["by"]:
                row = next(r for r in result["findings"] if r["id"] == fid)
                if row["failed"]:
                    bad(f"C10 {choice}: {prediction['id']} remains through {fid}, which fails {row['failed']}")
    expected_combinations = len(data["assessment"]["rules"]) * len(reporting_ids)
    for requirement in data["requirements"]:
        expected_combinations *= len(requirement["options"])
    if combinations != expected_combinations:
        bad(f"C10 {combinations} combinations were evaluated, expected {expected_combinations}")

    # The two plain-language explanations describe the final survey, not a model over all surveys.
    # Recount the plotted pools independently of the display code. A swapped axis can leave totals unchanged.
    final_text = next((r for r in data["readings"] if r["id"] == "unsupplied"), {})
    figure = data["figures"]["armstrongPools"]
    # Match the experimental contrasts, even if the record identifiers are renamed.
    axes = {"morePerEvent": "fragments", "moreEvents": "assigned"}
    by_id = {f["id"]: (p, f) for p in data["predictions"] for f in p["findings"]}
    entries = final_text.get("overviewItems", [])
    if (len(entries) != 2 or {item["record"] for item in entries} != set(final_text.get("expect", {}).get("by", []))
            or {item["guide"]["grouping"] for item in entries} != set(axes.values())):
        bad("C11: the two final counts need matching guides")
    # Keep the 12-week endpoint invariant under a consistent change of time units.
    scale = {"day": 1, "week": 7}.get(figure["timeUnit"], 0)
    if (not scale or (external and scale != 1) or figure["surveys"] != [d / scale for d in (14, 28, 42, 56, 70, 84)]
            or figure["introductions"] != [d / scale for d in (0, 28, 56)]
            or figure["flood"] != 52 / scale or len(figure["pools"]) != 90):
        bad("C11: review the guide after a change in the survey or flood schedule")
    for item in entries:
        key, guide = item["record"], item["guide"]
        prediction, rec = by_id.get(key, ({}, {}))
        # Reversing the coding reverses both signs. The prediction still agrees with the counts.
        signs = [t["expected"] for t in prediction.get("relation", {}).get("terms", []) if t["variable"] == guide["term"]]
        observed = rec.get("observed", {})
        if (guide["grouping"] != axes.get(rec.get("holds")) or rec.get("term") != guide["term"]
                or prediction.get("study") != figure["study"] or rec.get("schedule", {}).get("surveys") != figure["surveys"][-1:]
                or sorted(rec.get("schedule", {}).get("groups", [])) != [1, 2, 3]
                or rec.get("classification", {}).get("test", {}).get("value") != "descriptive"
                or observed.get("basis") != "counts" or signs not in (["positive"], ["negative"])
                or signs != [observed.get("sign")] or (external and signs != ["positive"])):
            bad(f"C11 {key}: wrong comparison, survey or test for this explanation")
        axis = guide["grouping"]
        totals = []
        for level in sorted({p[axis] for p in figure["pools"]}):
            marks = [p["present"][-1:] for p in figure["pools"] if p[axis] == level]
            if not set(marks) <= {"1", "0"}:
                bad(f"C11 {key}: incomplete final survey")
            totals.append({"level": level, "present": marks.count("1"), "total": len(marks)})
        if guide["counts"] != totals:
            bad(f"C11 {key}: check the plain-language table against the final survey")

    # --- C11: the texts of the explorer -----------------------------------------------------------------------------------
    setting_options = {r["id"]: [o["id"] for o in r["options"]] for r in data["requirements"]}
    setting_options["reporting"] = reporting_ids
    setting_options["rule"] = [r["id"] for r in data["assessment"]["rules"]]
    default = rules.default_choice(data)
    for reading in data["readings"]:
        rid, expect = reading["id"], reading["expect"]
        for name, allowed in reading["when"].items():
            if name not in setting_options or not set(allowed) <= set(setting_options[name]):
                bad(f"C11 reading '{rid}': unknown setting or option in {name} = {allowed}")
        for pointer in reading.get("needs", []):
            if pointer not in findings:
                bad(f"C11 reading '{rid}': needs unknown result '{pointer}'")
        # every record that an expectation names must exist; an unknown name is reported, and the reading is not evaluated
        named_predictions = set(expect.get("kept", [])) | set(expect.get("gone", []))
        named_results = set(expect.get("by", [])) | set(expect.get("near", [])) | set(expect.get("outcome", {}))
        unknown = sorted((named_predictions - set(predictions)) | (named_results - set(findings)))
        if unknown:
            bad(f"C11 reading '{rid}': expects something of {unknown}, which the file does not have")
            continue
        # the reading is checked for every choice that it names; settings it does not name stay at their default
        named = {name: allowed for name, allowed in reading["when"].items()}
        for combination in itertools.product(*named.values()):
            choice = default | dict(zip(named, combination))
            result = rules.evaluate(data, choice)
            kept = [p["id"] for p in result["predictions"] if p["kept"]]
            by = [fid for p in result["predictions"] for fid in p["by"]]
            outcome = {row["id"]: row["outcome"] for row in result["findings"]}
            label = f"C11 reading '{rid}' under {dict(zip(named, combination))}"
            if rid == "unsupplied" and not ("overviewContext" in reading and "overviewItems" in reading):
                bad(f"{label}: the two comparisons need their study context and summaries")
            if "overviewContext" in reading:
                selected_studies = {predictions[p]["study"] for p in kept}
                if "overviewItems" not in reading or selected_studies != {reading["overviewContext"]["study"]}:
                    bad(f"{label}: the overview context must describe the single study behind the selected comparisons")
            if "overviewItems" in reading:
                pointers = [item["record"] for item in reading["overviewItems"]]
                if sorted(pointers) != sorted(by):
                    bad(f"{label}: overview summaries {pointers} must identify each qualifying result exactly once")
            if "kept" in expect and sorted(kept) != sorted(expect["kept"]):
                bad(f"{label}: remaining predictions are {kept}, the reading expects {expect['kept']}")
            if "by" in expect and sorted(by) != sorted(expect["by"]):
                bad(f"{label}: qualifying results are {by}, the reading expects {expect['by']}")
            for pointer in expect.get("gone", []):
                if pointer in kept:
                    bad(f"{label}: {pointer} should be gone")
            if "gone" in expect and sorted(set(predictions) - set(kept)) != sorted(expect["gone"]):
                bad(f"{label}: gone are {sorted(set(predictions) - set(kept))}, the reading names {sorted(expect['gone'])}")
            if "studies_within" in expect and not {predictions[p]["study"] for p in kept} <= set(expect["studies_within"]):
                bad(f"{label}: results of other studies remain")
            for name in expect.get("absent_outcomes", []):
                if result["tally"][name]:
                    bad(f"{label}: {result['tally'][name]} result(s) with the outcome '{name}'")
            if "only_outcomes" in expect and {o for o, n in result["tally"].items() if n} - set(expect["only_outcomes"]):
                bad(f"{label}: outcomes other than {expect['only_outcomes']} occur")
            for name, number in expect.get("tally", {}).items():
                if result["tally"][name] != number:
                    bad(f"{label}: {result['tally'][name]} result(s) with the outcome '{name}', the reading says {number}")
            for name, number in expect.get("units", {}).items():
                if result["units"][name] != number:
                    bad(f"{label}: {result['units'][name]} at the level '{name}', the reading says {number}")
            for pointer, wanted in expect.get("outcome", {}).items():
                if outcome[pointer] != wanted:
                    bad(f"{label}: {pointer} is '{outcome[pointer]}', the reading says '{wanted}'")
            if "near" in expect and sorted(result["nearMisses"]) != sorted(expect["near"]):
                bad(f"{label}: results that miss by one requirement are {result['nearMisses']}, the reading names {expect['near']}")
            for name, other in expect.get("same_as", {}).items():
                twin = rules.evaluate(data, choice | {name: other})
                if [p["id"] for p in twin["predictions"] if p["kept"]] != kept:
                    bad(f"{label}: '{name} = {other}' should keep the same predictions")

    figures = data["figures"]
    pools = figures["armstrongPools"]
    surveys = pools["surveys"]
    trees = {tree["id"]: tree for tree in figures["kizukaTrees"]["confusion"]["trees"]}

    # --- C12: our own recomputations and quoted counts (compares the file with other files of the repository) -------------------
    if external:
        printed = bootstrap_rows(ROOT / "analysis" / "armstrong_bootstrap_output.txt")
        for prediction, finding in findings.values():
            table = finding.get("robustness")
            if not table:
                continue
            for row in table["rows"]:
                wanted = printed.get((row["id"], table["quantity"]))
                if wanted is None or any(abs(a - b) > 1e-12 for a, b in zip((row["estimate"], row["low"], row["high"]), wanted)):
                    bad(f"C12 {finding['id']}: '{row['id']}' is {row['estimate']} ({row['low']} to {row['high']}), the stored output prints {wanted}")
            if len(table["rows"]) != 8 or table["rows"][0]["id"] != table["asPublished"]:
                bad(f"C12 {finding['id']}: the robustness table needs the eight versions, the published one first")

        def occupied(day: int, keep) -> str:
            chosen = [pool for pool in pools["pools"] if keep(pool)]
            return f"{sum(pool['present'][surveys.index(day)] == '1' for pool in chosen)} of {len(chosen)}"

        quoted = {
            "A-E9.1": [(occupied(84, lambda p: p["assigned"] == 3), "result"), (occupied(84, lambda p: p["assigned"] < 3), "result")],
            "A-E2.3": [(occupied(84, lambda p: p["fragments"] == 4).split(" of")[0] + ", " + occupied(84, lambda p: p["fragments"] == 8).split(" of")[0]
                        + " and " + occupied(84, lambda p: p["fragments"] == 16), "result")],
            "A-E1.2": [(occupied(42, lambda p: p["assigned"] >= 2), "recheck"), (occupied(42, lambda p: p["assigned"] == 1), "recheck")],
            "A-E2.2": [(occupied(42, lambda p: p["fragments"] == 4).split(" of")[0] + ", " + occupied(42, lambda p: p["fragments"] == 8).split(" of")[0]
                        + " and " + occupied(42, lambda p: p["fragments"] == 16), "recheck")],
        }
        for fid, wanted in quoted.items():
            _, finding = findings[fid]
            for text, where in wanted:
                source = finding["result"] + " " + finding["stats"] if where == "result" else finding["classification"]["recheck"]["why"]
                if text not in source:
                    bad(f"C12 {fid}: the pool table gives '{text}', which does not stand in its {where}")
        with_turions = [pool for pool in pools["pools"] if pool["turions"] == 1]
        at_end = [pool for pool in pools["pools"] if pool["present"][-1] == "1"]
        turion_text = statements["A-N16"]["text"]
        for text in (f"{len(with_turions)} of the {len(at_end)} pools", f"{sum(p['assigned'] == 3 for p in with_turions)} of the {sum(p['assigned'] == 3 for p in at_end)} occupied pools",
                     f"{sum(p['assigned'] < 3 for p in with_turions)} of the {sum(p['assigned'] < 3 for p in at_end)} others"):
            if text not in turion_text:
                bad(f"C12 A-N16: the pool table gives '{text}', which does not stand in the note")

        tree_output = (ROOT / "analysis" / "kizuka_tree_check_output.txt").read_text(encoding="utf-8")
        for tree in trees.values():
            cells = tree["cells"]
            if sum(cells.values()) != figures["kizukaTrees"]["ponds"]:
                bad(f"C12 tree {tree['id']}: the four cells do not add up to the ponds")
            caught = next(s["caught"] for s in figures["kizukaTrees"]["species"] if s["id"] == tree["species"])
            if cells["found"] + cells["missed"] != caught:
                bad(f"C12 tree {tree['id']}: found and missed ponds do not add up to the ponds with the fish")
            line = f"{cells['found']}/{cells['falseAlarm']}/{cells['missed']}/{cells['correctAbsent']}"
            if not re.search(rf"\b{cells['found']}\b\D+\b{cells['falseAlarm']}\b\D+\b{cells['missed']}\b\D+\b{cells['correctAbsent']}\b", tree_output):
                bad(f"C12 tree {tree['id']}: the cells {line} do not stand in analysis/kizuka_tree_check_output.txt")

    # --- C13 (first part): the weights at which the cheapest rule changes follow from the four counts of the trees ---------------
    def cost(cells: dict, w: Fraction) -> Fraction:
        return w * cells["missed"] + (1 - w) * cells["falseAlarm"]

    def thresholds(strategies: dict[str, dict]) -> list[tuple[str, str]]:
        points = sorted({Fraction(0), Fraction(1)} | {
            Fraction(b["falseAlarm"] - a["falseAlarm"], (a["missed"] - a["falseAlarm"]) - (b["missed"] - b["falseAlarm"]))
            for a, b in itertools.combinations(strategies.values(), 2) if (a["missed"] - a["falseAlarm"]) != (b["missed"] - b["falseAlarm"])})
        points = [p for p in points if 0 <= p <= 1]
        best = []
        for low, high in zip(points, points[1:]):
            middle = (low + high) / 2
            winner = min(strategies, key=lambda name: cost(strategies[name], middle))
            if best and best[-1][1] == winner:
                best[-1] = (str(high), winner)
            else:
                best.append((str(high), winner))
        return best

    def trivial(caught: int, total: int) -> dict[str, dict]:
        return {"always absent": {"missed": caught, "falseAlarm": 0}, "always present": {"missed": 0, "falseAlarm": total - caught}}

    stored = figures["kizukaTrees"]["confusion"]["thresholds"]
    ponds = figures["kizukaTrees"]["ponds"]
    caught = {species["id"]: species["caught"] for species in figures["kizukaTrees"]["species"]}
    bluegill = {name: tree["cells"] for name, tree in trees.items() if tree["species"] == "bluegill"}
    bass = {name: tree["cells"] for name, tree in trees.items() if tree["species"] == "bass"}
    computed = {"bluegillFive": thresholds(bluegill | trivial(caught["bluegill"], ponds)), "bluegillTrees": thresholds(bluegill), "bass": thresholds(bass | trivial(caught["bass"], ponds))}
    for name, steps in computed.items():
        if [(s["upTo"], s["best"]) for s in stored[name]] != steps:
            bad(f"C13 cost thresholds '{name}': stored {[(s['upTo'], s['best']) for s in stored[name]]}, recomputed {steps}")

    # --- C13: figures ---------------------------------------------------------------------------------------------------------
    drake = figures["drakeDesign"]
    exact = lambda number: Fraction(number).limit_denominator(10 ** 6)  # noqa: E731 - times may be stored in another unit, as fractions written as decimals
    for cell in drake["cells"]:
        events = int(exact(drake["lastEventDay"]) // exact(cell["every"])) + 1
        if cell["events"] != events or cell["animalsDue"] != events * cell["size"]:
            bad(f"C13 figure drakeDesign: {cell['size']} every {cell['every']} {drake['timeUnit']}s should give {events} events and {events * cell['size']} animals")
    if not drake["finalCountDay"] > drake["lastEventDay"] or drake["finalCountDay"] != studies["drake2005"]["timeline"]["readouts"]["final"]:
        bad("C13 figure drakeDesign: the final count must follow the last event and be the one of the timeline")
    if drake["timeUnit"] != studies["drake2005"]["timeline"]["unit"] or pools["timeUnit"] != studies["armstrong2027"]["schedule"]["unit"]:
        bad("C13 the time unit of a figure differs from the one of its study")
    if len(drake["cells"]) != len(drake["sizes"]) * len(drake["everyDays"]) or drake["populations"] != len(drake["cells"]) * drake["replicates"]:
        bad("C13 figure drakeDesign: the cells do not form the design")
    rates = {}
    for cell in drake["cells"]:
        rates.setdefault(cell["size"] / exact(cell["every"]), []).append([cell["size"], cell["every"]])
    shared = {str(rate): sorted(cells) for rate, cells in rates.items() if len(cells) > 1}       # as sets: the order of the cells carries no meaning
    if {str(exact(Fraction(g["rate"]))): sorted(g["cells"]) for g in drake["sameRate"]} != shared or len(rates) != 11:
        bad("C13 figure drakeDesign: the combinations that share a rate are not the ones stored, or there are not 11 rates")

    for species in figures["kizukaTrees"]["species"]:
        if sum(leaf["n"] for leaf in species["leaves"]) != figures["kizukaTrees"]["ponds"] or sum(leaf["yes"] for leaf in species["leaves"]) != species["caught"]:
            bad(f"C13 figure kizukaTrees, {species['name']}: the end nodes do not add up")
        for leaf in species["leaves"]:
            if leaf["prediction"] not in predictions:
                bad(f"C13 figure kizukaTrees: '{leaf['label']}' names an unknown prediction")
        for tree in figures["kizukaTrees"]["confusion"]["trees"]:
            cells = tree["cells"]
            if tree["species"] == species["id"] and (cells["found"] + cells["missed"] != species["caught"] or sum(cells.values()) != figures["kizukaTrees"]["ponds"]):
                bad(f"C13 figure kizukaTrees, tree {tree['id']}: the four counts do not add up to the ponds with and without {species['name']}")

    if len(pools["pools"]) != 90 or len({pool["id"] for pool in pools["pools"]}) != 90:
        bad("C13 figure armstrongPools: expected 90 different pools")
    # cover is stored in the unit of the cover variable: at most 100 as per cent, at most 1 as a share
    cover_unit = next((variables[v["transform"]["of"]]["unit"] for v in data["variables"] if v.get("transform") and v["transform"]["of"] in variables), "% of pool surface")
    cover_limit = 1 if cover_unit.startswith("share") else 100
    cells: dict[tuple, int] = {}
    for pool in pools["pools"]:
        cells[(pool["assigned"], pool["fragments"])] = cells.get((pool["assigned"], pool["fragments"]), 0) + 1
        if len(pool["present"]) != len(surveys) or set(pool["present"]) - set("10-"):
            bad(f"C13 figure armstrongPools: pool {pool['id']} needs one of 1, 0 or - per survey")
        if len(pool["cover"]) != len(surveys) or any(c is not None and not 0 <= c <= cover_limit for c in pool["cover"]):
            bad(f"C13 figure armstrongPools: pool {pool['id']} needs one cover value between 0 and {cover_limit} ({cover_unit}), or null, per survey")
        if pool["turions"] not in (0, 1, None) or (pool["turions"] == 1 and pool["present"][-1] != "1"):
            bad(f"C13 figure armstrongPools: pool {pool['id']} has turions without hydrilla at the end, or an unknown value")
    if cells != {(number, fragments): 10 for number in (1, 2, 3) for fragments in (4, 8, 16)}:
        bad("C13 figure armstrongPools: the pools do not form the 3 x 3 design with ten pools per combination")
    schedule = studies["armstrong2027"]["schedule"]
    timeline = studies["armstrong2027"]["timeline"]
    if surveys != schedule["surveys"] or surveys != timeline["readouts"]["at"] or pools["introductions"] != schedule["groups"]["3"] or pools["flood"] != schedule["disturbance"]:
        bad("C13 the survey and introduction days of the pool figure, the schedule and the timeline differ")
    if not any(a < schedule["disturbance"] < b for a, b in zip(surveys, surveys[1:])):
        bad("C13 the disturbance of the field experiment must lie between two of its surveys")
    if [lane["at"] for lane in timeline["arrivals"]["lanes"]] != [schedule["groups"][g] for g in ("1", "2", "3")] or timeline["disturbances"][0]["at"] != schedule["disturbance"]:
        bad("C13 the schedule of the field experiment differs from its timeline")
    figure3 = pools["figure3"]
    before = sum(sum(group["counts"]) for group in figure3["before"].values())
    after = sum(sum(group["counts"]) for group in figure3["after"].values())
    if f"{before} of 90" not in " ".join(p["text"] for p in pools["printed"]) or f"{after} of 90" not in " ".join(p["text"] for p in pools["printed"]):
        bad(f"C13 figure armstrongPools: the printed counts of Figure 3 add up to {before} and {after}, which the figure's totals do not name")
    for fid in figures["armstrongRates"]["findings"]:
        if fid not in findings or "robustness" not in findings[fid][1]:
            bad(f"C13 figure armstrongRates: '{fid}' has no recorded recomputation")

    # --- C14: differences between the studies; Hi Knowledge counts ---------------------------------------------------------------
    layer_ids = [layer["id"] for layer in data["contrastLayers"]["layers"]]
    layer_values = {v["id"] for v in data["contrastLayers"]["values"]}
    aspect_ids = {a["id"] for a in data["contrastLayers"]["aspects"]}
    for contrast in data["contrasts"]:
        xid = contrast["id"]
        if set(contrast["perStudy"]) != set(studies):
            bad(f"C14 {xid}: 'perStudy' must cover exactly the three studies")
        for pointer in contrast["basis"]:
            if pointer not in statements and pointer not in predictions:
                bad(f"C14 {xid}: basis names unknown record '{pointer}'")
        layers = contrast["layers"]
        if [name for name in layer_ids if name not in layers] or any(layers[name]["value"] not in layer_values or not layers[name]["why"] for name in layer_ids):
            bad(f"C14 {xid}: must be profiled on every layer with a known value and a reason")
        if not layers.get("equivalentIf") or not set(layers.get("aspects", [])) <= aspect_ids or not layers.get("aspects"):
            bad(f"C14 {xid}: needs the condition for equivalence and known aspects")
        if "type" in contrast:
            bad(f"C14 {xid}: the two-way 'type' of earlier versions must not be stored")

    network = data["hypothesis"]["network"]
    if network["supporting"] + network["undecided"] + network["questioning"] != network["publications"]:
        bad("C14 the Hi Knowledge counts for the hypothesis do not add up")
    for sub in network["subhypotheses"]:
        if sub["supporting"] + sub["undecided"] + sub["questioning"] != sub["publications"]:
            bad(f"C14 the Hi Knowledge counts for '{sub['label']}' do not add up")
    counts_file = ROOT / "data" / "hi_knowledge_counts.json"
    counts = json.loads(counts_file.read_text(encoding="utf-8"))
    if counts["chartTotal"] != [network["publications"], network["supporting"], network["undecided"], network["questioning"]]:
        bad("C14 data/hi_knowledge_counts.json and the hypothesis record give different totals for the network")
    workbook = data["hypothesis"]["workbook"]
    if {entry["study"] for entry in workbook["coverage"]} != set(studies):
        bad("C14 the record of what the workbook covers must list exactly the studies of this file")
    for prediction in data["predictions"]:
        expert = prediction.get("expert")
        coverage = next((entry for entry in workbook["coverage"] if entry["study"] == prediction["study"]), None)
        if coverage is None:
            continue                                   # reported above: the coverage record does not list this study
        if expert and not set(expert["rows"]) <= set(coverage["rows"]):
            bad(f"C14 {prediction['id']}: cites workbook rows that the coverage record does not list")

    # --- C15: wording ---------------------------------------------------------------------------------------------------------------
    labels = {o["label"] for o in data["outcomes"]}

    def texts(node, path=""):
        if isinstance(node, str):
            yield path, node
        elif isinstance(node, list):
            for index, item in enumerate(node):
                yield from texts(item, f"{path}[{index}]")
        elif isinstance(node, dict):
            for key, item in node.items():
                yield from texts(item, f"{path}.{key}")

    for path, text in texts(data):
        lowered = text.lower()
        for word in RETIRED:
            if word in lowered and ".rules" not in path:
                bad(f"C15 {path}: contains the retired wording '{word}'")
        if re.search(r"\$[^$]+\$", text):
            bad(f"C15 {path}: contains mathematical markup")
    if len(labels) != len(data["outcomes"]):
        bad("C15 two outcomes share a label")

    # --- C22: scale records -----------------------------------------------------------------------------------------------------
    HARD = {"table", "figure", "dataset", "supplement", "repository"}
    scale_studies = [record["study"] for record in data.get("scales", [])]
    if sorted(scale_studies) != sorted(study["id"] for study in data["studies"]):
        bad(f"C22 scales: one record per study is needed; found {scale_studies}")
    scale_ids: set[str] = set()
    for record in data.get("scales", []):
        letter = next((study["letter"] for study in data["studies"] if study["id"] == record["study"]), "?")
        for group in ("space", "time", "assumptions", "effects"):
            for item in record[group]:
                where = f"C22 scales, {record['study']}, {item.get('id', item.get('label'))}"
                for reference in item["refs"]:
                    if reference["doc"] not in documents:
                        bad(f"{where}: unknown document '{reference['doc']}'")
                if "id" in item:
                    if item["id"] in scale_ids or not item["id"].startswith(f"{letter}-"):
                        bad(f"{where}: the id is used twice or does not start with the study's letter")
                    scale_ids.add(item["id"])
        for item in record["assumptions"]:
            if item["basis"] == "measured" and not HARD & {reference["kind"] for reference in item["refs"]}:
                bad(f"C22 scales, {item['id']}: recorded as 'measured' with references to text only")
        for item in record["effects"]:
            kinds = {reference["kind"] for reference in item["refs"]}
            if item["status"] == "shown" and not HARD & kinds:
                bad(f"C22 scales, {item['id']}: recorded as 'shown' with references to text only; a passage of text can claim an effect of scale, not show one")
            if item["status"] == "claimed" and "text" not in kinds:
                bad(f"C22 scales, {item['id']}: recorded as 'claimed' without the passage in which it is claimed")
        if not any(item["status"] == "hypothetical" for item in record["effects"]):
            bad(f"C22 scales, {record['study']}: no entry for what was not varied (status 'hypothetical')")

    # --- C23: the index of questions --------------------------------------------------------------------------------------------
    question_ids = [question["id"] for question in data.get("questions", [])]
    if len(set(question_ids)) != len(question_ids):
        bad("C23 questions: an id is used twice")
    for question in data.get("questions", []):
        if not question["ask"].endswith("?"):
            bad(f"C23 question '{question['id']}': the short question does not end with a question mark")
        if question["view"] == "compare" and not ({"part", "lens", "model"} <= set(question) or question.get("part") == "C"):
            bad(f"C23 question '{question['id']}': its place in the 'Compare' view is incomplete")
        if question["view"] == "numbers" and not {"figure", "more"} <= set(question):
            bad(f"C23 question '{question['id']}': its place in the 'Numbers' view is incomplete")

    if not external:
        return problems

    conclusions = json.loads((ROOT / "data" / "conclusions.json").read_text(encoding="utf-8"))
    deeper = json.loads((ROOT / "data" / "deeper.json").read_text(encoding="utf-8"))
    first_lens = {}
    for lens in conclusions["lenses"]:
        for model_id in lens["models"]:
            first_lens.setdefault(model_id, lens["id"])
    by_id = {question["id"]: question for question in data.get("questions", [])}
    for model in conclusions["models"]:
        question = by_id.get(model["id"])
        if not question or question.get("model") != model["id"]:
            bad(f"C23 the example '{model['id']}' of data/conclusions.json has no short question")
        elif question.get("lens") != first_lens.get(model["id"]) or question.get("study") != model.get("study"):
            bad(f"C23 question '{model['id']}': the question or the study it is filed under differs from data/conclusions.json")
    for question in data.get("questions", []):
        if question["view"] == "compare" and question.get("part") == "Q":
            if question["model"] not in first_lens:
                bad(f"C23 question '{question['id']}': data/conclusions.json has no such example")
            comparisons = {entry["id"] for lens in conclusions["lenses"] if lens["id"] == question["lens"] for entry in lens.get("questions", [])}
            if question.get("state", question["model"]) not in (comparisons or {question["model"]}):
                bad(f"C23 question '{question['id']}': the address '{question.get('state')}' opens nothing under '{question['lens']}'")
        if question["view"] == "numbers":
            if question["more"] not in deeper:
                bad(f"C23 question '{question['id']}': data/deeper.json has no part '{question['more']}'")
            if question["figure"] not in {"design", "trees", "pools", "rates", "cover"}:
                bad(f"C23 question '{question['id']}': unknown figure '{question['figure']}'")
    for part in deeper:
        if isinstance(deeper[part], dict) and "script" in deeper[part] and part != "additivity" and part not in by_id:
            bad(f"C23 the part '{part}' of data/deeper.json has no short question")

    # --- C16: the tables ----------------------------------------------------------------------------------------------------------
    for name, text in export_tables.build_all(data).items():
        path = ROOT / "data" / name
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            bad(f"C16 data/{name} is missing or differs from what scripts/export_tables.py writes; run that script")

    # --- C17: the page shell ------------------------------------------------------------------------------------------------------
    shell = (ROOT / "index.html").read_text(encoding="utf-8")
    for wanted in (f"{len(predictions)} predictions", f"{len(findings)} evidence records"):
        if wanted not in shell:
            bad(f"C17 index.html does not name '{wanted}'")
    return problems


def table(data: dict) -> None:
    labels = {o["id"]: o["label"] for o in data["outcomes"]}
    rule_ids = [r["id"] for r in data["assessment"]["rules"]]
    print("\nOutcome of every evidence record (reading: left open), by rule\n")
    print("result    " + "".join(f"{rule:<24}" for rule in rule_ids))
    for prediction in data["predictions"]:
        for finding in prediction["findings"]:
            values = rules.values_of(prediction, finding, data["assessment"]["reporting"]["default"])
            print(f"{finding['id']:<10}" + "".join(f"{labels[rules.judge(data, values, rule)[0]]:<24}" for rule in rule_ids))


def option(name: str) -> str | None:
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv and sys.argv.index(name) + 1 < len(sys.argv) else None


def main() -> int:
    source = Path(option("--data")) if option("--data") else DATA
    data = json.loads(source.read_text(encoding="utf-8"))
    problems = validate(data, external=source == DATA and "--internal" not in sys.argv)
    only = option("--only")
    if only:
        wanted = tuple(code.strip() + " " for code in only.split(","))
        problems = [problem for problem in problems if problem.startswith(wanted)]
        if not problems:
            print(f"OK: no problem under {only} in {source.name}.")
            return 0
    if problems:
        print(f"{len(problems)} problem(s):")
        for problem in problems:
            print("  -", problem)
        return 1
    findings = sum(len(p["findings"]) for p in data["predictions"])
    scope = "recomputations and tables agree" if source == DATA and "--internal" not in sys.argv else "checked by the conditions that look at the file alone (not C12, C16, C17)"
    print(f"OK: {len(data['statements'])} statements, {len(data['variables'])} variables, {len(data['studyHypotheses'])} study hypotheses, "
          f"{len(data['predictions'])} predictions, {findings} evidence records, {len(data['contrasts'])} differences; "
          f"schema, references, classifications, schedules, rules, {len(data['readings'])} readings, {scope}.")
    if "--table" in sys.argv:
        table(data)
    return 0


if __name__ == "__main__":
    sys.exit(main())
