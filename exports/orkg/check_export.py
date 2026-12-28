#!/usr/bin/env python3
"""Check the RDF export: is it current, well-formed, true to the templates, and can it be read back?

    python3 exports/orkg/check_export.py

  X1  the stored files are what export.py writes now
  X2  Turtle and JSON-LD hold the same statements (both are read back here; if the package
      rdflib is installed, it reads both as well and has to arrive at the same statements)
  X3  every ORKG identifier used is in the list of identifiers read from the ORKG (mapping.json);
      every term of our own is defined in vocab.ttl; no statement redefines an ORKG resource
  X4  every node of a template class keeps to the template: only its properties, values of the
      prescribed kind, no more values than allowed; required properties are present, except the
      ones listed as unmet in mapping.json, with the reason
  X5  back-translation: the outcome of all evidence records, read back from the two truth values
      of the template alone, equals the outcome computed from data/evidence.json; study sizes and
      replicates read back equal the evidence file
  X6  what the templates alone can tell apart: how many different descriptions the reported
      results of a study collapse to once our own terms are left out
  X7  every field named as lost in mapping.json exists in the evidence file

Python 3.9 or later, standard library only.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(HERE))
import evidence_rules  # noqa: E402
import export  # noqa: E402

MAPPING = export.MAPPING
NS = MAPPING["namespaces"]
RDF_TYPE = NS["rdf"] + "type"
XSD = NS["xsd"]
DATATYPES = {"Integer": "integer", "Decimal": "decimal", "Boolean": "boolean", "Date": "date", "String": "string"}   # template datatype -> XSD
TOKEN = re.compile(r'<([^>]*)>|"((?:[^"\\]|\\.)*)"\^\^(\S+)|(\S+)')


def read_turtle(text: str) -> set:
    """Read the one-statement-per-line Turtle that export.py writes. Not a general Turtle parser."""
    prefixes, triples = {}, set()

    def address(token: str) -> str:
        if token == "a":
            return RDF_TYPE
        prefix, local = token.split(":", 1)
        return prefixes[prefix] + local

    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("@prefix"):
            _, prefix, namespace, _ = line.split()
            prefixes[prefix.rstrip(":")] = namespace.strip("<>")
            continue
        if not line.endswith(" ."):
            raise ValueError(f"not one statement per line: {line[:60]}")
        terms = []
        for match in TOKEN.finditer(line[:-2]):
            full, literal, datatype, name = match.groups()
            if full is not None:
                terms.append(("iri", full))
            elif literal is not None:
                value = literal.replace('\\"', '"').replace("\\n", "\n").replace("\\r", "\r").replace("\\t", "\t").replace("\\\\", "\\")
                terms.append(("lit", value, datatype.strip("<>") if datatype.startswith("<") else address(datatype)))
            else:
                terms.append(("iri", address(name)))
        if len(terms) != 3:
            raise ValueError(f"expected three terms: {line[:60]}")
        triples.add((terms[0][1], terms[1][1], terms[2]))
    return triples


def read_jsonld(text: str) -> set:
    triples = set()
    for node in json.loads(text):
        for kind in node.get("@type", []):
            triples.add((node["@id"], RDF_TYPE, ("iri", kind)))
        for predicate, values in node.items():
            if predicate.startswith("@"):
                continue
            for value in values:
                triples.add((node["@id"], predicate, ("iri", value["@id"]) if "@id" in value else ("lit", value["@value"], value["@type"])))
    return triples


def with_rdflib(turtle_text: str, jsonld_text: str, own: set) -> str:
    """An independent reading of both files, if rdflib is there."""
    try:
        import rdflib
    except ImportError:
        return "rdflib is not installed: the independent reading was skipped"

    def plain(graph):
        out = set()
        for s, p, o in graph:
            out.add((str(s), str(p), ("iri", str(o)) if isinstance(o, rdflib.URIRef) else ("lit", str(o), str(o.datatype))))
        return out

    first = rdflib.Graph().parse(data=turtle_text, format="turtle")
    second = rdflib.Graph().parse(data=jsonld_text, format="json-ld")
    if plain(first) != own or plain(second) != own:
        raise AssertionError("rdflib reads other statements than this script")
    return f"rdflib {rdflib.__version__} reads the same {len(own)} statements from both files"


def main() -> int:
    problems, notes = [], []
    data = evidence_rules.load()

    # X1 ---------------------------------------------------------------------------------
    current = subprocess.run([sys.executable, str(HERE / "export.py"), "--check"], capture_output=True, text=True)
    if current.returncode:
        problems.append("X1 " + current.stdout.strip())
    turtle_text = (HERE / "evidence.ttl").read_text(encoding="utf-8")
    jsonld_text = (HERE / "evidence.jsonld").read_text(encoding="utf-8")

    # X2 ---------------------------------------------------------------------------------
    triples = read_turtle(turtle_text)
    if triples != read_jsonld(jsonld_text):
        problems.append("X2 Turtle and JSON-LD do not hold the same statements")
    if len(triples) != len(export.build(data)):
        problems.append("X2 statements were lost or doubled on the way to the files")
    try:
        notes.append(with_rdflib(turtle_text, jsonld_text, triples))
    except AssertionError as error:
        problems.append(f"X2 {error}")
    vocab = read_turtle((HERE / "vocab.ttl").read_text(encoding="utf-8"))

    # X3 ---------------------------------------------------------------------------------
    verified = MAPPING["verified"]
    defined = {subject for subject, _, _ in vocab}
    used = Counter()
    for subject, predicate, obj in triples:
        for address in (subject, predicate, obj[1] if obj[0] == "iri" else obj[2]):
            for prefix, known in (("orkgp", verified["predicates"]), ("orkgc", verified["classes"]), ("orkgr", verified["resources"])):
                if address.startswith(NS[prefix]):
                    used[prefix] += 1
                    if address[len(NS[prefix]):] not in known:
                        problems.append(f"X3 {address} is not among the identifiers read from the ORKG")
            if address.startswith(NS["ppx"]) and address not in defined:
                problems.append(f"X3 {address} is not defined in vocab.ttl")
        if subject.startswith((NS["orkgr"], NS["orkgp"], NS["orkgc"])):
            problems.append(f"X3 a statement is made about the ORKG's own {subject}")

    # X4 ---------------------------------------------------------------------------------
    by_subject = defaultdict(lambda: defaultdict(list))
    for subject, predicate, obj in triples:
        by_subject[subject][predicate].append(obj)
    templates = {template["targetClass"]: template for template in MAPPING["templates"]}
    links = {NS["orkgp"] + name for name in MAPPING["links"]}
    unmet_found, unmet_declared = set(), {(entry["node"], entry["property"]) for entry in MAPPING["unmet"]}
    nodes_by_class = Counter()
    for subject, properties in list(by_subject.items()):
        for kind in properties.get(RDF_TYPE, []):
            template = templates.get(kind[1][len(NS["orkgc"]):]) if kind[1].startswith(NS["orkgc"]) else None
            if not template:
                continue
            nodes_by_class[template["id"]] += 1
            allowed = {NS["orkgp"] + prop["id"]: prop for prop in template["properties"]}
            for predicate, values in properties.items():
                if predicate.startswith(NS["orkgp"]) and predicate not in allowed and predicate not in links:
                    problems.append(f"X4 {subject}: {predicate} is not a property of template {template['id']}")
            for address, prop in allowed.items():
                values = properties.get(address, [])
                if prop["max"] is not None and len(values) > prop["max"]:
                    problems.append(f"X4 {subject}: {len(values)} values for {prop['label']}, at most {prop['max']} allowed")
                if (prop["min"] or 0) > len(values):
                    unmet_found.add((subject[len(NS["ex"]):], prop["id"]))
                for value in values:
                    if prop["rangeKind"] == "datatype":
                        expected = DATATYPES[prop["range"]]
                        if value[0] != "lit" or value[2] != XSD + expected:
                            problems.append(f"X4 {subject}: {prop['label']} must be of type {expected}")
                    elif prop["rangeKind"] == "class":           # a resource of the ORKG, or a node of ours of that class
                        ours = value[0] == "iri" and value[1] in by_subject and ("iri", NS["orkgc"] + prop["range"]) in by_subject[value[1]].get(RDF_TYPE, [])
                        theirs = value[0] == "iri" and value[1].startswith(NS["orkgr"])
                        if not (ours or theirs):
                            problems.append(f"X4 {subject}: {prop['label']} must be a resource of class {prop['rangeLabel']}")
    for missing in sorted(unmet_found - unmet_declared):
        problems.append(f"X4 {missing[0]}: required property {missing[1]} is missing and not declared as unmet")
    for stale in sorted(unmet_declared - unmet_found):
        problems.append(f"X4 {stale[0]}: {stale[1]} is declared as unmet but is present")

    # X5 ---------------------------------------------------------------------------------
    inverse = {}
    for outcome, booleans in MAPPING["outcomeToTemplate"].items():
        key = (booleans.get("supports"), booleans.get("conclusive"))
        if key in inverse:
            problems.append(f"X5 the outcomes {inverse[key]} and {outcome} get the same truth values")
        inverse[key] = outcome
    computed = {row["id"]: row["outcome"] for row in evidence_rules.evaluate(data, evidence_rules.default_choice(data))["findings"]}
    truth = {"true": True, "false": False}
    read_back = {}
    for subject, properties in by_subject.items():
        if ("iri", NS["orkgc"] + "C74000") not in properties.get(RDF_TYPE, []):
            continue
        supports = properties.get(NS["orkgp"] + "P116006")
        conclusive = properties.get(NS["orkgp"] + "P126014")
        key = (truth[supports[0][1]] if supports else None, truth[conclusive[0][1]] if conclusive else None)
        finding = subject[len(NS["ex"] + "test-"):]
        read_back[finding] = inverse.get(key)
        own = properties[NS["ppx"] + "outcome"][0][1][len(NS["ppx"] + "outcome-"):]
        if read_back[finding] != own:
            problems.append(f"X5 {finding}: truth values say {read_back[finding]}, our own term says {own}")
    if read_back != computed:
        differing = sorted(set(read_back) ^ set(computed)) or sorted(key for key in computed if read_back.get(key) != computed[key])
        problems.append(f"X5 outcomes read back differ from the evidence file for {', '.join(differing[:6])}")
    for sid, spec in MAPPING["studies"].items():
        design = by_subject[NS["ex"] + f"design-{sid}"]
        size = int(design[NS["orkgp"] + "P4055"][0][1])
        if size != export.value_of(data, spec["sampleSize"]):
            problems.append(f"X5 {sid}: sample size read back is {size}")
        replicates = export.value_of(data, spec["replicates"])
        back = design.get(NS["orkgp"] + "P68109")
        if (int(back[0][1]) if back else None) != replicates:
            problems.append(f"X5 {sid}: replicates read back differ")
        species = int(by_subject[NS["ex"] + f"question-{sid}"][NS["orkgp"] + "P31024"][0][1])
        if species != len(spec["taxa"]):
            problems.append(f"X5 {sid}: number of species read back differs")
        for field in ("interventionRecords", "unitRecords", "locationRecords", "dateRecords"):
            known = {entry["id"] for entry in data["statements"]}
            for record in spec.get(field, []):
                if record not in known:
                    problems.append(f"X5 {sid}: the mapping names statement {record}, which is not in the evidence file")

    # X6 ---------------------------------------------------------------------------------
    collapse = []
    native = lambda predicate: predicate.startswith(NS["orkgp"]) and not predicate.endswith("/description")   # noqa: E731
    for study in data["studies"]:
        ids = [finding["id"] for prediction in data["predictions"] if prediction["study"] == study["id"] for finding in prediction["findings"]]
        signatures = set()
        for finding in ids:
            properties = by_subject[NS["ex"] + f"test-{finding}"]
            signatures.add(tuple(sorted((predicate, value) for predicate, values in properties.items() if native(predicate) for value in values)))
        predictions = sum(1 for prediction in data["predictions"] if prediction["study"] == study["id"])
        collapse.append((study["label"], predictions, len(ids), len(signatures)))

    # X7 ---------------------------------------------------------------------------------
    for entry in MAPPING["lost"]:
        current = data
        try:
            for step in entry["field"].split("."):
                name = step.replace("[]", "")
                current = current[name]
                if step.endswith("[]"):
                    current = current[0]
        except (KeyError, IndexError, TypeError):
            problems.append(f"X7 the evidence file has no {entry['field']}")

    for problem in problems:
        print(problem)
    if problems:
        return 1
    print(f"OK: {len(triples)} statements in Turtle and JSON-LD, identical; {used['orkgp']} uses of ORKG properties, {used['orkgc']} of classes and "
          f"{used['orkgr']} of resources, all among the identifiers read from the ORKG; "
          f"nodes by template: {', '.join(f'{tid} {count}' for tid, count in sorted(nodes_by_class.items()))}; "
          f"{len(unmet_declared)} required property declared as unmet; the outcome of all {len(read_back)} evidence records is recovered from the two truth values.")
    for note in notes:
        print(note)
    print("What the templates alone tell apart (study: predictions, evidence records, different descriptions without our own terms):")
    for label, predictions, results, signatures in collapse:
        print(f"  {label}: {predictions}, {results}, {signatures}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
