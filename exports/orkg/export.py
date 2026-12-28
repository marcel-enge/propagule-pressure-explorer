#!/usr/bin/env python3
"""Export the evidence file as RDF that follows six templates of the Open Research Knowledge Graph.

    python3 exports/orkg/export.py            write evidence.ttl, evidence.jsonld, vocab.ttl, drake_comparison.md
    python3 exports/orkg/export.py --check    write nothing; fail if the stored files are not what would be written

Everything exported comes from data/evidence.json. Which field goes to which property of which
template, and every ORKG identifier used, is listed in mapping.json; the identifiers there were
read from the ORKG, none is made up here. Terms of our own are in the namespace ppx: and are
defined in vocab.ttl. Nothing is sent to the ORKG: the script writes local files only.

Turtle is written one statement per line, so that the file can be compared line by line and read
back by a few lines of code (check_export.py does that). Python 3.9 or later, standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import evidence_rules  # noqa: E402

MAPPING = json.loads((HERE / "mapping.json").read_text(encoding="utf-8"))
NS = MAPPING["namespaces"]
XSD = NS["xsd"]
RDF_TYPE = NS["rdf"] + "type"


def iri(prefix: str, local: str) -> tuple:
    return ("iri", NS[prefix] + local)


def lit(value, datatype: str = "string") -> tuple:
    if isinstance(value, bool):
        return ("lit", "true" if value else "false", XSD + "boolean")
    if isinstance(value, int) and datatype == "string":
        return ("lit", str(value), XSD + "integer")
    return ("lit", str(value), XSD + datatype)


def resolve(data, path: str, how: str = "equal"):
    """Follow a path such as figures.drakeDesign.populations or documents[id=x].url."""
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
    return len(current) if how == "length" else current


def value_of(data: dict, entry: dict | None):
    """A study value of the mapping: given directly, or read from the evidence file."""
    if entry is None:
        return None
    if entry.get("path"):
        return resolve(data, entry["path"], entry.get("how", "equal"))
    return entry["value"]


def plain(text: str) -> str:
    """Text without the asterisks that mark italics in the evidence file."""
    return text.replace("*", "")


def build(data: dict) -> list:
    """All statements of the export, in a fixed order."""
    triples = []
    add = lambda s, p, o: triples.append((s[1], p[1], o))                       # noqa: E731
    P = lambda name: iri("orkgp", name)                                        # noqa: E731
    R = lambda name: iri("orkgr", name)                                        # noqa: E731
    C = lambda name: iri("orkgc", name)                                        # noqa: E731
    X = lambda name: iri("ppx", name)                                          # noqa: E731
    a = ("iri", RDF_TYPE)
    label, see = iri("rdfs", "label"), iri("rdfs", "seeAlso")
    hypothesis = R(MAPPING["hypothesis"]["resource"])
    field = R("R593766")
    documents = {entry["id"]: entry for entry in data["documents"]}
    verdicts = {row["id"]: row for row in evidence_rules.evaluate(data, evidence_rules.default_choice(data))["findings"]}
    choice = evidence_rules.default_choice(data)
    classified_by = f"rule ‘{choice['rule']}’ of data/evidence.json with every evidence requirement at its default"
    app = NS["ex"].rsplit("id/", 1)[0]

    collection = iri("ex", "project-annotations")
    add(collection, iri("dcterms", "rights"), lit(MAPPING["rights"]))
    add(collection, iri("dcterms", "license"), ("iri", "https://creativecommons.org/licenses/by/4.0/"))
    add(collection, see, ("iri", app + "ATTRIBUTION.md"))
    for study in data["studies"]:
        sid = study["id"]
        spec = MAPPING["studies"][sid]
        document = documents[sid]
        doi = ("iri", "https://doi.org/" + document["doi"])
        paper, contribution = iri("ex", f"paper-{sid}"), iri("ex", f"study-{sid}")
        system, design, question = iri("ex", f"system-{sid}"), iri("ex", f"design-{sid}"), iri("ex", f"question-{sid}")

        add(paper, a, C("Paper"))
        add(paper, label, lit(document["short"]))
        add(paper, iri("dcterms", "bibliographicCitation"), lit(document["citation"]))
        add(paper, P("P26"), lit(document["doi"]))
        add(paper, P("P29"), lit(int(re.search(r"\((\d{4})\)", document["citation"]).group(1))))
        add(paper, P("P30"), field)
        add(paper, see, doi)
        add(paper, P("P31"), contribution)

        # template R593657: study in ecology and evolution
        add(contribution, a, C("Contribution"))
        add(contribution, a, C("C65000"))
        add(contribution, label, lit(f"{document['short']}: {study['designType']}"))
        add(contribution, P("P30"), field)
        add(contribution, P("HAS_APPROACH"), R(spec["approach"]))
        add(contribution, P("P115000"), system)
        for taxon in spec["taxa"]:
            add(contribution, P("P39141"), lit(taxon))
        add(contribution, P("wikidata:P2974"), lit(spec["habitat"]))
        add(contribution, P("wikidata:P30"), R(spec["continent"]))
        days = value_of(data, spec["durationDays"])
        if days is not None:
            add(contribution, P("P15594"), lit("1", "decimal"))                # the property prescribes 1 below one year
            add(contribution, X("durationDays"), lit(int(days)))
        if spec["start"]:
            add(contribution, P("wikidata:P580"), lit(spec["start"], "date"))
            add(contribution, P("wikidata:P582"), lit(spec["end"], "date"))
        add(contribution, P("P37566"), lit(spec["dataAvailability"]))
        dataset = value_of(data, spec["dataset"])
        if dataset:
            archive = iri("ex", f"dataset-{sid}")
            add(contribution, P("P2005"), archive)
            add(archive, a, C("Dataset"))
            add(archive, label, lit(documents[f"{sid}-data"]["short"]))
            add(archive, see, ("iri", dataset))
        add(contribution, P("P116009"), design)
        add(contribution, P("P129006"), question)

        # template R593670: ecological study system
        add(system, a, C("C65002"))
        add(system, P("wikidata:P1448"), lit(study["systemShort"]))
        add(system, P("description"), lit(plain(study["system"])))
        add(system, P("wikidata:P2974"), lit(spec["habitat"]))
        add(system, P("wikidata:P30"), R(spec["continent"]))
        if spec["country"]:
            add(system, P("P37524"), R(spec["country"]))
        if spec["location"]:
            add(system, P("wikidata:P276"), lit(spec["location"]))
        add(system, P("wikidata:P1343"), doi)

        # template R593806: ecological study design
        add(design, a, C("C65005"))
        if spec["intervention"]:
            add(design, P("wikidata:P4844"), lit(spec["intervention"]))
        add(design, P("P115007"), lit(spec["observationUnit"]))
        if spec["experimentalUnit"]:
            add(design, P("P77000"), lit(spec["experimentalUnit"]))
        replicates = value_of(data, spec["replicates"])
        if replicates is not None:
            add(design, P("P68109"), lit(int(replicates)))
        add(design, P("P4055"), lit(int(value_of(data, spec["sampleSize"]))))
        add(design, P("P71177"), lit(spec["temporalResolution"]))
        surveys = value_of(data, spec["temporalReplication"])
        if surveys is not None:
            add(design, P("P119083"), lit(int(surveys)))

        # template R593830: research question in invasion biology
        add(question, a, C("C76000"))
        add(question, P("wikidata:P921"), R("R595463"))
        add(question, P("P59254"), R("R595465"))
        for taxon in spec["taxa"]:
            add(question, P("P116008"), lit(taxon))
        add(question, P("P31024"), lit(len(spec["taxa"])))
        add(question, P("P30001"), hypothesis)

        # template R646660: one hypothesis test per evidence record
        for prediction in data["predictions"]:
            if prediction["study"] != sid:
                continue
            pnode = iri("ex", f"prediction-{prediction['id']}")
            add(pnode, a, X("Prediction"))
            add(pnode, label, lit(f"{prediction['id']}: {prediction['short']}"))
            add(pnode, X("statement"), lit(prediction["prediction"]))
            for measure in prediction["pressure"]:
                add(pnode, X("pressureMeasure"), lit(measure))
            add(pnode, X("successMeasure"), lit(prediction["success"]))
            for term in prediction["relation"]["terms"]:
                add(pnode, X("expectedSign"), lit(f"{term['variable']}: {term['expected']}"))
            add(pnode, X("directionSource"), lit(prediction["direction"]["source"]))
            for finding in prediction["findings"]:
                test = iri("ex", f"test-{finding['id']}")
                outcome = verdicts[finding["id"]]["outcome"]
                booleans = MAPPING["outcomeToTemplate"][outcome]
                add(contribution, P("P126013"), test)
                add(test, a, C("C74000"))
                add(test, label, lit(f"{finding['id']}: {finding['label']}"))
                add(test, P("P30001"), hypothesis)
                if "supports" in booleans:
                    add(test, P("P116006"), lit(booleans["supports"]))
                if "conclusive" in booleans:
                    add(test, P("P126014"), lit(booleans["conclusive"]))
                add(test, P("description"), lit(plain(finding.get("result") or finding["label"])))
                add(test, X("prediction"), pnode)
                add(test, X("outcome"), X(f"outcome-{outcome}"))
                add(test, X("classifiedBy"), lit(classified_by))
                classification = finding["classification"]
                for name in ("test", "uncertainty", "separability", "supply"):
                    add(test, X(name), lit(classification[name]["value"]))
                add(test, X("observedSign"), lit(finding["observed"]["sign"]))
                add(test, iri("dcterms", "source"), doi)
                for ref in finding["refs"]:
                    if ref["doc"] == sid:
                        add(test, X("locator"), lit(ref["where"]))
                add(test, see, ("iri", f"{app}#view=explore&result={finding['id']}"))
    return triples


def vocabulary(data: dict) -> list:
    """The terms of our own namespace, with labels and definitions."""
    triples = []
    ontology = ("iri", NS["ppx"].rstrip("#"))
    a = RDF_TYPE
    triples.append((ontology[1], a, ("iri", NS["owl"] + "Ontology")))
    triples.append((ontology[1], NS["rdfs"] + "label", lit("Extension terms of the propagule pressure explorer")))
    triples.append((ontology[1], NS["rdfs"] + "comment", lit("Terms of our own that the six ORKG templates have no place for. They are proposals, not part of the ORKG.")))
    triples.append((ontology[1], NS["dcterms"] + "rights", lit(MAPPING["rights"])))
    triples.append((ontology[1], NS["dcterms"] + "license", ("iri", "https://creativecommons.org/licenses/by/4.0/")))
    for entry in MAPPING["extensions"]:
        name = entry["term"].split(":", 1)[1]
        node = NS["ppx"] + name
        kind = NS["rdfs"] + "Class" if entry["kind"] == "class" else NS["rdf"] + "Property"
        triples.append((node, a, ("iri", kind)))
        triples.append((node, NS["rdfs"] + "label", lit(name)))
        triples.append((node, NS["rdfs"] + "comment", lit(entry["definition"])))
        triples.append((node, NS["skos"] + "scopeNote", lit(entry["why"])))
        triples.append((node, NS["rdfs"] + "isDefinedBy", ontology))
    scheme = NS["ppx"] + "outcomes"
    triples.append((scheme, a, ("iri", NS["skos"] + "ConceptScheme")))
    triples.append((scheme, NS["rdfs"] + "label", lit("Outcomes of an evidence record")))
    for outcome in data["outcomes"]:
        node = NS["ppx"] + f"outcome-{outcome['id']}"
        triples.append((node, a, ("iri", NS["skos"] + "Concept")))
        triples.append((node, NS["skos"] + "inScheme", ("iri", scheme)))
        triples.append((node, NS["skos"] + "prefLabel", lit(outcome["label"])))
        triples.append((node, NS["skos"] + "definition", lit(outcome["plain"])))
    return triples


# --------------------------------------------------------------------------------------
# Serializations
# --------------------------------------------------------------------------------------
LOCAL = re.compile(r"^[A-Za-z_][A-Za-z0-9_.-]*[A-Za-z0-9_-]$|^[A-Za-z_]$")


def short(address: str) -> str:
    """Prefixed name where the local part is simple, otherwise the address in angle brackets."""
    for prefix, namespace in NS.items():
        if address.startswith(namespace) and LOCAL.match(address[len(namespace):]):
            return f"{prefix}:{address[len(namespace):]}"
    return f"<{address}>"


def escaped(text: str) -> str:
    return text.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t")


def turtle(triples: list, comment: str) -> str:
    lines = [f"# {line}" for line in comment.splitlines()] + [""]
    lines += [f"@prefix {prefix}: <{namespace}> ." for prefix, namespace in NS.items()] + [""]
    previous = None
    for subject, predicate, obj in triples:
        if previous is not None and subject != previous:
            lines.append("")
        previous = subject
        target = short(obj[1]) if obj[0] == "iri" else f'"{escaped(obj[1])}"^^{short(obj[2])}'
        lines.append(f"{short(subject)} {'a' if predicate == RDF_TYPE else short(predicate)} {target} .")
    return "\n".join(lines) + "\n"


def jsonld(triples: list) -> str:
    """JSON-LD in expanded form: a list of nodes with full addresses as keys."""
    nodes = {}
    for subject, predicate, obj in triples:
        node = nodes.setdefault(subject, {"@id": subject})
        if predicate == RDF_TYPE:
            node.setdefault("@type", []).append(obj[1])
        else:
            node.setdefault(predicate, []).append({"@id": obj[1]} if obj[0] == "iri" else {"@value": obj[1], "@type": obj[2]})
    return json.dumps(list(nodes.values()), indent=1, ensure_ascii=False) + "\n"


def drake_comparison(data: dict) -> str:
    """The existing expert annotation of Drake et al. next to our predictions, as a Markdown table."""
    existing = MAPPING["existingAnnotation"]
    verdicts = {row["id"]: row["outcome"] for row in evidence_rules.evaluate(data, evidence_rules.default_choice(data))["findings"]}
    names = {outcome["id"]: outcome["label"] for outcome in data["outcomes"]}
    lines = ["# Drake et al. (2005): the existing annotation and this project's predictions", "",
             "Data from ORKG R55006, R55007 and R55008. Project annotations only under CC BY 4.0. [Credits](../../ATTRIBUTION.md).", "",
             "Generated by `exports/orkg/export.py` from `data/evidence.json` and `mapping.json`; do not edit.", "",
             f"The ORKG holds this article as paper {existing['paper']} with two contributions, created in November 2020. Their values "
             "correspond to rows 32 and 33 of the Hi Knowledge workbook. They use an earlier set of properties with text values, not the six current templates. "
             f"The paper record has no DOI and gives the year as {existing['yearRecorded']}; the article appeared in 2005.", "",
             "| | " + " | ".join(entry["id"] for entry in existing["contributions"]) + " |", "|---|---|---|"]
    for key in ("hypothesis", "Measure of propagule pressure", "Measure of invasion success", "stand of hypothesis", "Research Method", "type of experiment", "Habitat", "Continent"):
        lines.append(f"| {key} | " + " | ".join(entry["values"].get(key, "") for entry in existing["contributions"]) + " |")
    lines += ["", "Both contributions name one measure of pressure, the total number released, and one verdict, ‘Supported’. "
              "Our file records the following predictions for the same article, each with the results reported for it:", "",
              "| Prediction | Pressure | Workbook row it falls under (our reading) | Evidence records and their outcome under the default rule |", "|---|---|---|---|"]
    for prediction in data["predictions"]:
        if prediction["study"] != "drake2005":
            continue
        expert = prediction.get("expert")
        rows = ", ".join(str(row) for row in expert["rows"]) if expert else "none"
        results = "; ".join(f"{finding['id']}: {names[verdicts[finding['id']]]}" for finding in prediction["findings"])
        lines.append(f"| {prediction['id']} {prediction['short']} | {', '.join(prediction['pressure'])} | {rows} | {results} |")
    drake = [finding for prediction in data["predictions"] if prediction["study"] == "drake2005" for finding in prediction["findings"]]
    tally = {}
    for finding in drake:
        tally[verdicts[finding["id"]]] = tally.get(verdicts[finding["id"]], 0) + 1
    summary = ", ".join(f"{count} as ‘{names[outcome]}’" for outcome, count in tally.items())
    lines += ["", f"Of the {len(drake)} evidence records, the default rule classifies {summary}. The single value ‘Supported’ is right for the immigration rate and cannot show "
              "that the terms for the number of animals per event and for the frequency of events, which the workbook would file under "
              "‘Propagule size’ and ‘Propagule frequency’, settle little. Which analyses a workbook row refers to is our reading; the workbook does not say.", ""]
    return "\n".join(lines)


def outputs(data: dict) -> dict:
    header = ("Evidence on the propagule pressure hypothesis from three freshwater studies, following six ORKG templates.\n"
              "Generated by exports/orkg/export.py from data/evidence.json; do not edit. Mapping and sources of identifiers: mapping.json.\n"
              "Terms in the namespace ppx: are this project's own proposals (vocab.ttl), not part of the ORKG.\n"
              "Nothing in this file has been submitted to the ORKG.")
    graph = build(data)
    return {"evidence.ttl": turtle(graph, header), "evidence.jsonld": jsonld(graph),
            "vocab.ttl": turtle(vocabulary(data), "Extension terms of this project. Generated by exports/orkg/export.py; do not edit."),
            "drake_comparison.md": drake_comparison(data)}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--check", action="store_true", help="write nothing; fail if the stored files differ")
    args = parser.parse_args()
    data = evidence_rules.load()
    stale = []
    for name, text in outputs(data).items():
        path = HERE / name
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != text:
                stale.append(name)
        else:
            path.write_text(text, encoding="utf-8")
    if args.check and stale:
        print("Not current (run exports/orkg/export.py): " + ", ".join(stale))
        return 1
    print(("Current: " if args.check else "Written: ") + ", ".join(outputs(data)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
