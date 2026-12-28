#!/usr/bin/env python3
"""Reproduce the counts of the Hi Knowledge evidence base for the propagule
pressure hypothesis from its workbook, under several ways of counting.

The workbook is not redistributed with this repository (no licence statement
was found for it). Download it first:

    https://v2020.hi-knowledge.org/invasion-biology/excel/Hi-K_Propagule_pressure.xlsx

(the same file that the 'download .xls' button of the PP view delivers), then
run, from the repository root:

    python3 scripts/check_hi_knowledge_workbook.py path/to/Hi-K_Propagule_pressure.xlsx [--json FILE]

Requires the package 'openpyxl' (pip install openpyxl).

Sections of the report
    1. The file: checksum, sheets, header row, number of data rows.
    2. Units of counting: annotated tests (rows) and publications, by the
       workbook's coding Supported / Undecided / Questioned, and by habitat.
    3. Publications per measure of propagule pressure, compared with the
       numbers printed in the Hi Knowledge chart of the hypothesis.
    4. Measures of invasion success: the workbook's entries and OUR grouping
       of them into four categories.
    5. The matrix of five measures of pressure by four groups of success, for
       three definitions of 'freshwater'.
    6. How the tests were made, and when the publications appeared.
    7. The rows of the three studies of this project.

--json writes the counts (no bibliographic content of the workbook) to a file;
data/hi_knowledge_counts.json is the stored copy that the application shows.
"""

from __future__ import annotations

import collections
import hashlib
import json
import sys
from pathlib import Path

try:
    import openpyxl
except ImportError:  # pragma: no cover
    sys.exit("This script needs openpyxl:  pip install openpyxl")

SHEET = "Relevant papers"
HEADER_ROW = 3
FIRST_DATA_ROW = 4
COL = {"authors": 1, "year": 2, "title": 3, "journal": 4, "support": 5, "pressure": 6, "success": 7,
       "habitat": 32, "evidence": 33, "design": 34, "setting": 35}
SEARCHES = ["Drake", "Kizuka", "Armstrong", "Hydrilla"]
CODES = ("Supported", "Undecided", "Questioned")

# The five measures of propagule pressure, in the order of the Hi Knowledge chart, with the numbers printed there:
# publications, of which supporting, undecided, questioning (chart 'PP - Propagule pressure hypothesis', 2020 version of the site).
PRESSURE = [
    ("total number released", "Total number released", (15, 13, 1, 1)),
    ("propagule size", "Propagule size", (44, 34, 1, 9)),
    ("propagule frequency", "Propagule frequency", (15, 10, 2, 3)),
    ("distance from source", "Distance from source", (13, 12, 1, 0)),
    ("other proxies", "Various proxies", (16, 12, 3, 1)),
]
CHART_TOTAL = (92, 74, 7, 11)

# OUR grouping of the workbook's entries for the measure of invasion success into four categories.
# 'unsure' marks entries that could reasonably be placed elsewhere.
SUCCESS_GROUPS = [
    ("abundance", "Abundance, biomass or cover (population)"),
    ("establishment", "Establishment"),
    ("individual", "Survival, growth or reproduction (individuals)"),
    ("other", "Other measures"),
]
SUCCESS_OF = {
    "abundance": ("abundance", False), "biomass": ("abundance", False), "cover": ("abundance", False),
    "establishment": ("establishment", False), "establishment, persistence": ("establishment", True),
    "colonization (probability of at least one larvae settling)": ("other", True),
    "recruitment, reproduction": ("individual", True), "survival": ("individual", True), "genetic fitness": ("other", True),
    "spread": ("other", False), "spread distance": ("other", False), "distribution, range size": ("other", False),
    "genetic diversity": ("other", False), "introgression with native salmonids": ("other", False), "species richness": ("other", False),
}
HABITATS = [
    ("all", "All habitats", lambda habitat: True),
    ("freshwater_only", "Freshwater only", lambda habitat: habitat == "Freshwater"),
    ("freshwater_included", "Freshwater, alone or with other habitats", lambda habitat: "Freshwater" in habitat),
]
PERIODS = [(1989, 1999), (2000, 2004), (2005, 2009), (2010, 2014)]


def publication_key(record):
    return (record["authors"], record["year"], record["title"].lower())


def code_of(records):
    """One coding for a group of rows: the common code if all agree, otherwise 'Undecided'."""
    codes = {r["support"] for r in records}
    return codes.pop() if len(codes) == 1 else "Undecided"


def tally(records):
    """Tests and publications of a set of rows, each split by coding."""
    by_publication = collections.defaultdict(list)
    for record in records:
        by_publication[publication_key(record)].append(record)
    tests = collections.Counter(r["support"] for r in records)
    publications = collections.Counter(code_of(group) for group in by_publication.values())
    return {"tests": len(records), "tests_by_code": [tests.get(c, 0) for c in CODES],
            "publications": len(by_publication), "publications_by_code": [publications.get(c, 0) for c in CODES]}



def compare_chapter(rows, sheet, matrix):
    """Check original published summaries against a fresh grouping of the workbook.

    The workbook has no field giving the four-way grouping. Record every mismatch
    separately. A match to the printed values cannot identify the original procedure.
    """
    import math
    errors = []

    def check(label, actual, expected):
        if actual != expected:
            errors.append(f"{label} gave {actual}, expected {expected}")

    print("\n8. Comparison with Jeschke and Starzer (2018), pp. 148–152")
    print("  Figure 16.1, p. 150. Publication counts by code in the order of the four success groups.")
    # Reference counts read from the figure, in PRESSURE order. Each triple sums to its cell total.
    reference = [
        [(3, 1, 0), (8, 0, 0), (2, 1, 1), (2, 1, 0)],
        [(9, 0, 2), (16, 1, 4), (9, 0, 2), (2, 0, 2)],
        [(1, 0, 1), (6, 1, 2), (2, 0, 2), (1, 1, 0)],
        [(9, 1, 0), (1, 0, 0), (0, 1, 0), (2, 1, 0)],
        [(3, 1, 0), (2, 1, 1), (2, 1, 0), (6, 0, 0)],
    ]
    total = tally(rows)
    check("all publications", [total["publications"], *total["publications_by_code"]], list(CHART_TOTAL))
    check("all rows", [total["tests"], *total["tests_by_code"]], [119, 90, 11, 18])
    check("years", (min(r["year"] for r in rows), max(r["year"] for r in rows)), (1989, 2014))
    for (_, label, keep), pair in zip(HABITATS, [(92, 119), (15, 17), (22, 25)]):
        part = tally([r for r in rows if keep(r["habitat"])])
        check(label, (part["publications"], part["tests"]), pair)

    alternative = {"genetic fitness": "individual",
                   "colonization (probability of at least one larvae settling)": "establishment"}
    changed = []
    for (pressure, label, expected), cells in zip(PRESSURE, reference):
        subset = [r for r in rows if r["pressure"].lower() == pressure]
        exact = tally([r for r in subset if r["pressure"] == pressure.capitalize()])
        check(label, (exact["publications"], *exact["publications_by_code"]), expected)
        for (group, _), target in zip(SUCCESS_GROUPS, cells):
            name = f"{label} / {group}"
            cell = matrix["all"][pressure][group]
            check(name, (cell["publications"], *cell["publications_by_code"]), (sum(target), *target))
            old = tally([r for r in subset if alternative.get(r["success"].lower(),
                         SUCCESS_OF[r["success"].lower()][0]) == group])
            if old["publications_by_code"] != list(target):
                changed.append(name)
                print(f"  {name}: alternative {tuple(old['publications_by_code'])}, current {tuple(cell['publications_by_code'])}")
    check("alternative differences", changed, [f"Propagule size / {g}" for g in ("establishment", "individual", "other")])
    check("establishment across measures", tally([r for r in rows if SUCCESS_OF[r["success"].lower()][0] == "establishment"])["publications"], 36)
    print("  Sensitivity: put settlement with establishment and genetic fitness with individual performance.")
    print("  The main grouping keeps both in other measures. Row 68 is retained in the cells.")
    print("  The size branch matches with case preserved, its cells with case folded. The two rules differ.")

    print("  Figure 16.2, p. 151. Group sizes are printed. The three-way splits below are our recount.")
    strata = {}
    groups = [
        ("Plants", 41, lambda r: sheet.cell(r["row"], 8).value),
        ("Invertebrates", 20, lambda r: sheet.cell(r["row"], 15).value),
        ("Vertebrates", 30, lambda r: sheet.cell(r["row"], 21).value),
        ("Terrestrial", 66, lambda r: r["habitat"] == "Terrestrial"),
        ("Freshwater", 15, lambda r: r["habitat"] == "Freshwater"),
        ("Marine", 4, lambda r: r["habitat"] == "Marine"),
        ("Experimental", 31, lambda r: r["design"] == "Experimental"),
        ("Observational", 61, lambda r: r["design"] == "Observational or correlational"),
        ("Through 2008", 42, lambda r: r["year"] <= 2008),
        ("From 2009", 50, lambda r: r["year"] >= 2009),
    ]
    for name, n, keep in groups:
        part = tally([r for r in rows if keep(r)])
        check(name, part["publications"], n)
        strata[name] = part["publications_by_code"]
        print(f"  {name:<16} {part['publications']:2} publications {tuple(strata[name])}, {part['tests']:3} rows")
    print("  Algae are a separate column. Multi-habitat studies do not enter the habitat comparison.")
    print("  Mann-Whitney comparisons on ordinal publication codes, two-sided normal approximation")
    print("  with pooled tie correction and no continuity correction. No pooled effect size is estimated.")
    for first, second, published in [
        ("Plants", "Invertebrates", "0.12"), ("Plants", "Vertebrates", "0.25"),
        ("Invertebrates", "Vertebrates", "0.63"), ("Terrestrial", "Freshwater", "0.47"),
        ("Experimental", "Observational", None), ("Through 2008", "From 2009", "0.22")
    ]:
        left, right = strata[first], strata[second]
        n, m = sum(left), sum(right)
        size = n + m
        # A lower rank represents stronger support. Equal pairs contribute one half.
        twice_u = sum(x * (2 * sum(right[:i]) + right[i]) for i, x in enumerate(left))
        ties = sum((x + y)**3 - (x + y) for x, y in zip(left, right))
        variance = n * m * ((size + 1) * size * (size - 1) - ties) / (12 * size * (size - 1))
        probability = math.erfc(abs(twice_u - n * m) / math.sqrt(8 * variance))
        print(f"  {first} vs {second}: U = {twice_u / 2:g}, p = {probability:.9f}, reported {published or 'without a numerical p'}")
        if published:
            check(first + " vs " + second, f"{probability:.2f}", published)

    print("  Geography (p. 150). Multiple regions can be marked. Differences are retained.")
    wide = [r for r in rows if all(sheet.cell(r["row"], col).value for col in range(25, 31))]
    check("six-region rows", [r["row"] for r in wide], [10, 20, 21])
    check("six-region papers", tally(wide)["publications"], 2)
    print("  Rows 20 and 21 share a publication across six regions. Counting it twice would bridge the gap.")
    print("  This is a sensitivity check, not an attribution of an error to the authors.")
    for column, published, expected in zip(range(25, 32), [36, 7, 22, 6, 25, 15, 1], [35, 6, 21, 5, 24, 14, 1]):
        name = sheet.cell(HEADER_ROW, column).value
        count = tally([r for r in rows if sheet.cell(r["row"], column).value])["publications"]
        print(f"  {name}: workbook {count}, chapter {published}, difference {count - published:+d}")
        check(name, count, expected)
    if errors:
        raise ValueError("Chapter comparisons failed\n" + "\n".join(errors))
    print("  Matched 20 publication cells and their code splits, 10 stratum sizes and 5 printed p values.")
    print("  Agreement does not establish a unique mapping or the original choice of test options.")



def main() -> int:
    arguments = [a for a in sys.argv[1:] if not a.startswith("--")]
    json_file = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None
    if json_file in arguments:
        arguments.remove(json_file)
    if len(arguments) != 1:
        print(__doc__)
        return 2
    path = Path(arguments[0])
    print("1. The file")
    print("source workbook: Hi-K_Propagule_pressure.xlsx")
    checksum = hashlib.sha256(path.read_bytes()).hexdigest()
    print("sha256:", checksum)

    workbook = openpyxl.load_workbook(path, data_only=True)
    print("sheets:", workbook.sheetnames)
    properties = workbook.properties
    print("last modified:", properties.modified)

    sheet = workbook[SHEET]
    print(f"sheet '{SHEET}': title cell A1 = {sheet.cell(1, 1).value!r}")
    print("header row", HEADER_ROW, ":", {name: sheet.cell(HEADER_ROW, col).value for name, col in COL.items()})

    rows = []
    for number in range(FIRST_DATA_ROW, sheet.max_row + 1):
        record = {name: sheet.cell(number, col).value for name, col in COL.items()}
        if not any(record.values()):
            continue
        record["row"] = number
        record["pressure_as_written"] = str(record["pressure"] or "")
        for key in ("authors", "title", "support", "pressure", "success", "habitat", "evidence", "design", "setting"):
            record[key] = " ".join(str(record[key] or "").split())
        rows.append(record)
    print(f"data rows: {len(rows)} (Excel rows {rows[0]['row']}-{rows[-1]['row']})")
    print("years:", min(r["year"] for r in rows), "to", max(r["year"] for r in rows))

    print("\n2. Units of counting")
    everything = tally(rows)
    print("rows by coding:", dict(zip(CODES, everything["tests_by_code"])))
    print("publications (authors + year + title):", everything["publications"])
    print("publications by coding (a publication whose rows differ counts as Undecided):", dict(zip(CODES, everything["publications_by_code"])))
    agrees = (everything["publications"],) + tuple(everything["publications_by_code"][i] for i in (0, 1, 2)) == CHART_TOTAL
    print(f"chart of the hypothesis: {CHART_TOTAL[0]} publications, {CHART_TOTAL[1]} supporting, {CHART_TOTAL[2]} undecided, {CHART_TOTAL[3]} questioning"
          f" -> reproduced: {'yes' if agrees else 'NO'}")
    by_publication = collections.defaultdict(list)
    for record in rows:
        by_publication[publication_key(record)].append(record)
    mixed = sum(len({r["support"] for r in group}) > 1 for group in by_publication.values())
    several = sum(len(group) > 1 for group in by_publication.values())
    print(f"publications with more than one row: {several}; with rows that are coded differently: {mixed}")
    print("habitat entries as written:", dict(collections.Counter(r["habitat"] for r in rows)))
    for key, label, keep in HABITATS:
        part = tally([r for r in rows if keep(r["habitat"])])
        print(f"  {label:<42} tests {part['tests']:>3} {tuple(part['tests_by_code'])}; publications {part['publications']:>2} {tuple(part['publications_by_code'])}")

    print("\n3. Publications per measure of propagule pressure, against the Hi Knowledge chart")
    print("   (workbook: publications, supporting / undecided / questioning; a publication counts once for each measure it has rows for)")
    pressure_counts, all_reproduced = {}, agrees
    for key, chart_label, chart in PRESSURE:
        part = tally([r for r in rows if r["pressure"].lower() == key])
        pressure_counts[key] = part
        found = (part["publications"],) + tuple(part["publications_by_code"])
        all_reproduced = all_reproduced and found == chart
        print(f"  {chart_label:<24} tests {part['tests']:>2}; publications {found[0]:>2} ({found[1]}/{found[2]}/{found[3]}); chart {chart[0]:>2} ({chart[1]}/{chart[2]}/{chart[3]})"
              f"  {'agrees' if found == chart else 'DIFFERS'}")
    unknown_pressure = sorted({r["pressure"] for r in rows if r["pressure"].lower() not in {key for key, _, _ in PRESSURE}})
    print("  entries outside the five measures:", unknown_pressure or "none")
    total_assignments = sum(part["publications"] for part in pressure_counts.values())
    print(f"  the five numbers add up to {total_assignments}, not {everything['publications']}: a publication can test several measures.")
    print(f"  every chart value reproduced with the rule 'rows that differ count as Undecided': {'yes' if all_reproduced else 'no'}")
    spellings = collections.Counter(r["pressure_as_written"] for r in rows)
    print("  spellings of the measure as written in the cells:", {repr(k): v for k, v in sorted(spellings.items())})
    exact = {}
    for key, chart_label, chart in PRESSURE:
        usual = max((s for s in spellings if s.strip().lower() == key), key=lambda s: spellings[s])
        part = tally([r for r in rows if r["pressure_as_written"].strip() == usual.strip()])   # spaces trimmed, capital letters kept
        exact[key] = (part["publications"],) + tuple(part["publications_by_code"])
        if exact[key] != (pressure_counts[key]["publications"],) + tuple(pressure_counts[key]["publications_by_code"]):
            print(f"  comparing spellings with capital letters kept ({usual.strip()!r}): {chart_label} has {exact[key][0]} publications ({exact[key][1]}/{exact[key][2]}/{exact[key][3]})"
                  f"; chart {chart[0]} ({chart[1]}/{chart[2]}/{chart[3]})  {'agrees' if exact[key] == chart else 'differs'}")
    exact_reproduces = all(exact[key] == chart for key, _, chart in PRESSURE)
    print(f"  every chart value reproduced when spellings are compared with spaces trimmed and capital letters kept: {'yes' if exact_reproduces else 'no'}")
    print("  One row is written 'propagule size' with a small p. Leaving it out of 'Propagule size' gives the chart's numbers. This is an")
    print("  explanation that fits; how the chart was computed is not documented on the site.")

    print("\n4. Measures of invasion success: entries (one label shortened) and our grouping")
    success = collections.Counter(r["success"] for r in rows)
    unsure_rows = 0
    for entry, count in sorted(success.items(), key=lambda item: (-item[1], item[0].lower())):
        group, unsure = SUCCESS_OF[entry.lower()]
        unsure_rows += count if unsure else 0
        label = "Larval settlement" if entry.lower().startswith("colonization (probability") else entry
        print(f"  {count:>3}  {label:<62} -> {group}{'  (could be placed elsewhere)' if unsure else ''}")
    print(f"  entries: {len(success)}; rows whose entry could be placed elsewhere: {unsure_rows} of {len(rows)}")
    print("  The four groups follow p. 149 of Jeschke and Starzer (2018). The mapping of the 15 entries")
    print("  is our reconstruction. See the comparison with Figure 16.1 and the alternative mapping below.")

    print("\n5. Five measures of pressure by four groups of success (tests; publications in brackets)")
    matrix = {}
    for habitat_key, habitat_label, keep in HABITATS:
        print(f"  {habitat_label}")
        print("    " + " " * 26 + "".join(f"{label.split(',')[0].split(' (')[0][:13]:>16}" for _, label in SUCCESS_GROUPS) + f"{'all':>12}")
        matrix[habitat_key] = {}
        for pressure_key, chart_label, _ in PRESSURE:
            line = f"    {chart_label:<26}"
            matrix[habitat_key][pressure_key] = {}
            for group_key, _ in SUCCESS_GROUPS:
                cell = [r for r in rows if keep(r["habitat"]) and r["pressure"].lower() == pressure_key and SUCCESS_OF[r["success"].lower()][0] == group_key]
                part = tally(cell)
                matrix[habitat_key][pressure_key][group_key] = part
                line += f"{part['tests']:>10} ({part['publications']:>2}) "
            whole = tally([r for r in rows if keep(r["habitat"]) and r["pressure"].lower() == pressure_key])
            line += f"{whole['tests']:>6} ({whole['publications']:>2})"
            print(line)
        column_sum = sum(matrix[habitat_key][p][g]["publications"] for p in matrix[habitat_key] for g in matrix[habitat_key][p])
        distinct = tally([r for r in rows if keep(r["habitat"])])["publications"]
        print(f"    publications summed over the 20 cells: {column_sum}; distinct publications: {distinct}")

    print("\n6. How the tests were made, and when the publications appeared")
    in_freshwater = [r for r in rows if "Freshwater" in r["habitat"]]
    print(f"  (all {len(rows)} rows | the {len(in_freshwater)} rows whose habitat includes 'Freshwater')")
    made = {}
    for key, label in (("evidence", "kind of evidence"), ("design", "design"), ("setting", "setting")):
        everywhere = collections.Counter(r[key] for r in rows)
        fresh = collections.Counter(r[key] for r in in_freshwater)
        made[key] = {entry: [count, fresh.get(entry, 0)] for entry, count in everywhere.items()}
        print(f"  {label} (header: {sheet.cell(HEADER_ROW, COL[key]).value!r})")
        for entry, count in sorted(everywhere.items(), key=lambda item: (-item[1], item[0].lower())):
            print(f"    {count:>3} | {fresh.get(entry, 0):>2}  {entry}")
    glossary = workbook["Glossary"]
    for number in range(1, glossary.max_row + 1):
        term = str(glossary.cell(number, 1).value or "")
        if term.lower().startswith("evidence: quantitatives"):
            print(f"  definition of the kinds of evidence: sheet 'Glossary', row {number}, {len(str(glossary.cell(number, 2).value))} characters,")
            print("    Definition available at the source. Its wording is not reproduced.")
    periods = {}
    print("  publications by year of publication and coding (supporting / undecided / questioning):")
    for first, last in PERIODS:
        part = tally([r for r in rows if first <= int(r["year"]) <= last])
        periods[f"{first}-{last}"] = part
        print(f"    {first}-{last}: publications {part['publications']:>2} {tuple(part['publications_by_code'])}; tests {part['tests']:>3} {tuple(part['tests_by_code'])}")
    latest = max(int(r["year"]) for r in rows)
    print(f"  latest year of publication in the workbook: {latest}; rows of that year: {sum(int(r['year']) == latest for r in rows)}")

    print("\n7. The three studies of this project")
    found = {}
    for term in SEARCHES:
        hits = [r for r in rows if term.lower() in (r["authors"] + " " + r["title"]).lower()]
        found[term] = [r["row"] for r in hits]
        print(f"search '{term}' in authors and title: rows {[r['row'] for r in hits] or 'none'}")
        for record in hits if term == "Drake" else []:
            print(f"  row {record['row']}: {record['authors']} ({record['year']}) | {record['support']} | "
                  f"{record['pressure']} -> {record['success']} | {record['habitat']} | {record['evidence']} | "
                  f"{record['design']} | {record['setting']}")

    compare_chapter(rows, sheet, matrix)

    if json_file:
        counts = {
            "source": {"file": "Hi-K_Propagule_pressure.xlsx", "sha256": checksum, "lastModified": str(properties.modified), "sheet": SHEET,
                       "rows": f"{rows[0]['row']}-{rows[-1]['row']}"},
            "codes": list(CODES),
            "note": "Counts only. 'tests' are rows of the workbook; a publication whose rows are coded differently counts as Undecided. "
                    "The four groups of success are our grouping of the workbook's entries.",
            "all": everything,
            "habitats": {key: tally([r for r in rows if keep(r["habitat"])]) for key, _, keep in HABITATS},
            "habitatLabels": {key: label for key, label, _ in HABITATS},
            "pressure": [{"id": key, "label": label, "chart": list(chart), **pressure_counts[key]} for key, label, chart in PRESSURE],
            "chartTotal": list(CHART_TOTAL),
            "chartReproduced": all_reproduced,
            "chartReproducedWithCapitalsKept": exact_reproduces,
            "pressureWithCapitalsKept": {key: list(value) for key, value in exact.items()},
            "successGroups": [{"id": key, "label": label,
                               "entries": [{"entry": e, "tests": c, "unsure": SUCCESS_OF[e.lower()][1]} for e, c in sorted(success.items(), key=lambda i: (-i[1], i[0].lower()))
                                           if SUCCESS_OF[e.lower()][0] == key]} for key, label in SUCCESS_GROUPS],
            "matrix": matrix,
            "made": made,
            "periods": periods,
            "years": [min(int(r["year"]) for r in rows), latest],
            "studies": {"Drake": found["Drake"], "Kizuka": found["Kizuka"], "Armstrong": found["Armstrong"]},
        }
        Path(json_file).write_text(json.dumps(counts, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"\ncounts written to {json_file}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
