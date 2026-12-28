#!/usr/bin/env python3
# Derived data: Joshua9280 (2026), Zenodo, version Publish, https://doi.org/10.5281/zenodo.21266684
# CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . See ATTRIBUTION.md for transformations.
"""Own check for Armstrong et al. (2027): what Figure 3 can and cannot say about single pools.

Figure 3 of the article shows, for every combination of treatments, how many pools had hydrilla
before the flood and how many had it at the end. Its caption says that the arrangement of the
circles does not show which pool is which. The question here: of the pools with hydrilla at the
end (day 84), how many already had hydrilla before the flood (day 42)?

The figure gives two counts per group, and nothing on how they overlap. For two sets of sizes a
and b among N units the overlap lies between max(0, a + b - N) and min(a, b) (the Frechet bounds).
The script adds the information of the figure step by step, proves by complete enumeration that
each pair of bounds is sharp (no admissible table lies outside, and both ends are reached), and
then reads the exact answer from the authors' archived data.

Sections
  1. The counts of Figure 3, and the same counts in the evidence file
  2. Bounds, step by step, each with a table that reaches it
  3. What the split of the 'after' panel adds: nothing (enumerated)
  4. What else the article says about single pools
  5. The archive: the exact overlap, group by group
  6. Article against archive
  7. How much the aggregation leaves open
  8. Four things that 'found before and found at the end' can mean

Sections 1 to 4 use the article alone. Sections 5 to 8 are our own counts from the authors'
archived data (Zenodo, doi:10.5281/zenodo.21266684, CC BY 4.0), read from data/armstrong_pools.csv,
the extract of that archive in this repository (analysis/armstrong_counts_check.py --compare-extract
checks that the extract equals the archive).

Usage
    python3 analysis/armstrong_figure_information.py [--values=FILE.json]

Requirements: Python 3.9 or later, standard library only. Runs in about a second.
"""
import csv
import json
import sys
from fractions import Fraction
from math import comb
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRAGMENTS = (4, 8, 16)
kept = {}


def out(text=""):
    print(text)


def rule(title):
    out()
    out(title)
    out("-" * len(title))


def frechet(a, b, n):
    return max(0, a + b - n), min(a, b)


# ---------------------------------------------------------------------------------------------
# 1. The counts of Figure 3
# ---------------------------------------------------------------------------------------------
# Typed from Figure 3 of the article and its text alternative. 'Before': hydrilla present before the
# flood; pools assigned two or three introductions are shown together, because both had received two.
# 'After': at the end of the experiment. Order within each list: 4, 8, 16 fragments per event.
BEFORE = {"one": (10, (4, 6, 9)), "two or three": (20, (14, 13, 16))}
AFTER = {"one": (10, (3, 2, 4)), "two": (10, (1, 1, 2)), "three": (10, (9, 10, 9))}

out("Own check: what Figure 3 of Armstrong et al. (2027) can say about single pools")
out("Question: of the pools with hydrilla at the end, how many already had hydrilla before the flood?")

rule("1. The counts of Figure 3, and the same counts in the evidence file")
before_total = sum(sum(counts) for _, counts in BEFORE.values())
after_total = sum(sum(counts) for _, counts in AFTER.values())
pools_total = sum(size * len(FRAGMENTS) for size, _ in BEFORE.values())
out(f"  Before the flood: {before_total} of {pools_total} pools with hydrilla. At the end: {after_total} of {pools_total}.")
out("  By group (4, 8, 16 fragments per event):")
for name, (size, counts) in BEFORE.items():
    out(f"    before, {name:<13} {', '.join(str(c) for c in counts)} of {size} each")
for name, (size, counts) in AFTER.items():
    out(f"    after,  {name:<13} {', '.join(str(c) for c in counts)} of {size} each")
evidence = json.loads((ROOT / "data" / "evidence.json").read_text(encoding="utf-8"))
stored = evidence["figures"]["armstrongPools"]["figure3"]
same = (tuple(stored["before"]["one"]["counts"]) == BEFORE["one"][1] and tuple(stored["before"]["two"]["counts"]) == BEFORE["two or three"][1]
        and all(tuple(stored["after"][key]["counts"]) == AFTER[key][1] for key in AFTER))
out(f"  The evidence file stores the same counts: {'yes' if same else 'NO'}.")
out("  The text of the article gives the same totals (62 of 90 before the flood, 41 of 90 at the end).")
kept["figure_before_total"] = before_total
kept["figure_after_total"] = after_total
kept["evidence_file_agrees"] = same

# ---------------------------------------------------------------------------------------------
# 2. Bounds, step by step
# ---------------------------------------------------------------------------------------------
rule("2. Bounds, step by step, each with a table that reaches it")
out("  For a group of N pools with a found before and b found at the end, the number found both times")
out("  lies between max(0, a + b - N) and min(a, b). Groups do not share pools, so bounds add up.")

after_merged = tuple(AFTER["two"][1][i] + AFTER["three"][1][i] for i in range(3))
levels = []

# step 1: the two totals alone
low, high = frechet(before_total, after_total, pools_total)
levels.append(("the two totals alone", [("all pools", pools_total, before_total, after_total)]))

# step 2: one introduction before the flood, or two
groups = [("one introduction", 30, sum(BEFORE["one"][1]), sum(AFTER["one"][1])),
          ("two before the flood", 60, sum(BEFORE["two or three"][1]), sum(after_merged))]
levels.append(("and the introductions received before the flood", groups))

# step 3: fragments per event as well
groups = [(f"one x {FRAGMENTS[i]}", 10, BEFORE["one"][1][i], AFTER["one"][1][i]) for i in range(3)]
groups += [(f"two before the flood x {FRAGMENTS[i]}", 20, BEFORE["two or three"][1][i], after_merged[i]) for i in range(3)]
levels.append(("and the fragments per event", groups))

bounds = []
for label, groups in levels:
    lows = [frechet(a, b, n)[0] for _, n, a, b in groups]
    highs = [frechet(a, b, n)[1] for _, n, a, b in groups]
    bounds.append((sum(lows), sum(highs)))
    out()
    out(f"  Known: {label}")
    for (name, n, a, b), lo, hi in zip(groups, lows, highs):
        out(f"    {name:<28} N = {n:>2}, before {a:>2}, at the end {b:>2}: found both times {lo} to {hi}")
    out(f"    together: {sum(lows)} to {sum(highs)} of the {after_total} pools with hydrilla at the end")
kept["levels"] = [{"known": label, "groups": [{"name": name, "pools": n, "before": a, "end": b, "low": frechet(a, b, n)[0], "high": frechet(a, b, n)[1]} for name, n, a, b in groups]}
                  for label, groups in levels]
kept["bounds_totals"] = list(bounds[0])
kept["bounds_introductions"] = list(bounds[1])
kept["bounds_cells"] = list(bounds[2])


def tables(n, a, b):
    """Every 2 x 2 table of n pools with a found before and b found at the end: the count found both times."""
    return [both for both in range(0, min(a, b) + 1) if a - both <= n - b and b - both <= n - a]


out()
out("  Sharpness, by complete enumeration: for every group, every whole number between the two bounds")
out("  belongs to an admissible table (found both times, before only, at the end only, never), and no")
out("  other number does.")
sharp = True
for label, groups in levels:
    for name, n, a, b in groups:
        admissible = tables(n, a, b)
        lo, hi = frechet(a, b, n)
        if admissible != list(range(lo, hi + 1)):
            sharp = False
out(f"    all groups of all three steps: {'the admissible numbers are exactly the whole numbers between the bounds' if sharp else 'MISMATCH'}")
kept["bounds_are_sharp"] = sharp
out("  Because the groups are separate sets of pools, any combination of admissible tables is admissible:")
out(f"  every whole number from {bounds[2][0]} to {bounds[2][1]} can be the answer. The figure decides no further.")
out("  Tables that reach the two ends of the last step (found both times | before only | at the end only | never):")
for end, pick in (("lowest", 0), ("highest", 1)):
    out(f"    {end}:")
    for name, n, a, b in levels[2][1]:
        both = frechet(a, b, n)[pick]
        out(f"      {name:<28} {both:>2} | {a - both:>2} | {b - both:>2} | {n - a - b + both:>2}")

# ---------------------------------------------------------------------------------------------
# 3. The split of the 'after' panel
# ---------------------------------------------------------------------------------------------
rule("3. What the split of the 'after' panel adds: nothing (enumerated)")
out("  After the flood the figure separates pools with two and with three introductions; before the flood")
out("  it shows them together. The 'before' count of each of the two groups of ten is therefore unknown;")
out("  only their sum is printed. Enumerating every admissible split:")
split_same = True
for i, fragments in enumerate(FRAGMENTS):
    total_before = BEFORE["two or three"][1][i]
    end_two, end_three = AFTER["two"][1][i], AFTER["three"][1][i]
    lows, highs = [], []
    for before_two in range(max(0, total_before - 10), min(10, total_before) + 1):
        before_three = total_before - before_two
        l2, h2 = frechet(before_two, end_two, 10)
        l3, h3 = frechet(before_three, end_three, 10)
        lows.append(l2 + l3)
        highs.append(h2 + h3)
    merged = frechet(total_before, end_two + end_three, 20)
    if (min(lows), max(highs)) != merged:
        split_same = False
    out(f"    {fragments:>2} fragments: {total_before} of 20 before; at the end {end_two} (two) and {end_three} (three): "
        f"{min(lows)} to {max(highs)} over all splits; shown together {merged[0]} to {merged[1]}")
out(f"  The split of the 'after' panel leaves the range as it is: {'yes' if split_same else 'NO'}.")
out("  It would narrow the range only together with the 'before' counts of the same two groups, which the")
out("  figure does not print.")
kept["split_adds_nothing"] = split_same

# ---------------------------------------------------------------------------------------------
# 4. What else the article says about single pools
# ---------------------------------------------------------------------------------------------
rule("4. What else the article says about single pools")
out("  The caption of Figure 3 states that the arrangement of circles before and after does not indicate")
out("  the same pool. Three sentences of the Results follow pools from one survey to the next:")
out("    a) 'flooding extirpated 82% (51/62 pools)': of 62 pools with hydrilla before the flood, 51 had")
out("       none afterwards. Read as the next survey (day 56), 62 - 51 = 11 pools were found both times.")
out("    b) 'After the second introduction, 17 pools had reestablished hydrilla populations.'")
out("    c) Of the 41 pools at the end, 9, 4 and 28 had received one, two and three introductions")
out("       (the row sums of the 'after' panel: 3+2+4, 1+1+2, 9+10+9).")
out("  None of them links the survey before the flood to the END of the experiment: (a) and (b) each join")
out("  two neighbouring surveys, (c) repeats the figure. A pool that was lost in the flood can be among")
out("  the 41 again, and the article does not say how many are.")
out(f"  From the article alone, the answer therefore stays at {bounds[2][0]} to {bounds[2][1]} of {after_total}.")
kept["article_through_flood_next_survey"] = 62 - 51

# ---------------------------------------------------------------------------------------------
# 5. The archive
# ---------------------------------------------------------------------------------------------
rule("5. The archive: the exact overlap, group by group")
rows = list(csv.DictReader((ROOT / "data" / "armstrong_pools.csv").open(encoding="utf-8")))
pools = []
for row in rows:
    marks = [row[f"present_day_{day}"] for day in (14, 28, 42, 56, 70, 84)]
    pools.append({"id": int(row["pool_id"]), "assigned": int(row["introductions_assigned"]), "fragments": int(row["fragments_per_event"]),
                  "flooded": row["reached_by_flood"] == "1", "marks": marks})
assert len(pools) == 90 and all(p["marks"][2] in "01" and p["marks"][5] in "01" for p in pools)
before = [p for p in pools if p["marks"][2] == "1"]
end = [p for p in pools if p["marks"][5] == "1"]
both = [p for p in end if p["marks"][2] == "1"]
out(f"  Pools with hydrilla on day 42 (last survey before the flood): {len(before)}. On day 84: {len(end)}.")
out(f"  Found on both days: {len(both)} of the {len(end)} pools with hydrilla at the end ({100 * len(both) / len(end):.1f}%).")
out(f"  Found at the end, not found on day 42: {len(end) - len(both)}. Found on day 42, not at the end: {len(before) - len(both)}.")
kept["archive_before"] = len(before)
kept["archive_end"] = len(end)
kept["archive_both"] = len(both)
out()
out("  By group (N | found on day 42 | found on day 84 | found on both days | bounds from this group's two counts):")
cells = {}
for assigned in (1, 2, 3):
    for fragments in FRAGMENTS:
        group = [p for p in pools if p["assigned"] == assigned and p["fragments"] == fragments]
        a = sum(p["marks"][2] == "1" for p in group)
        b = sum(p["marks"][5] == "1" for p in group)
        o = sum(p["marks"][2] == "1" and p["marks"][5] == "1" for p in group)
        cells[(assigned, fragments)] = (len(group), a, b, o)
        lo, hi = frechet(a, b, len(group))
        name = {1: "one", 2: "two", 3: "three"}[assigned]
        out(f"    {name:<5} x {fragments:>2}: {len(group):>2} | {a:>2} | {b:>2} | {o:>2} | {lo} to {hi}")
kept["archive_cells"] = {f"{a}x{f}": list(v) for (a, f), v in cells.items()}
archive_cell_bounds = (sum(frechet(a, b, n)[0] for n, a, b, _ in cells.values()), sum(frechet(a, b, n)[1] for n, a, b, _ in cells.values()))
out(f"  If only the nine pairs of counts of the archive were known: {archive_cell_bounds[0]} to {archive_cell_bounds[1]}. The individual records give {len(both)}.")
kept["archive_bounds_nine_cells"] = list(archive_cell_bounds)

# ---------------------------------------------------------------------------------------------
# 6. Article against archive
# ---------------------------------------------------------------------------------------------
rule("6. Article against archive")
out("  Counts as Figure 3 groups them (4, 8, 16 fragments per event); archive in brackets where it differs.")
differences = []
for label, key, selector, source in (
    ("before, one", "one", lambda p: p["assigned"] == 1, BEFORE["one"][1]),
    ("before, two or three", "two or three", lambda p: p["assigned"] >= 2, BEFORE["two or three"][1]),
):
    line = []
    for i, fragments in enumerate(FRAGMENTS):
        archive = sum(p["marks"][2] == "1" for p in pools if selector(p) and p["fragments"] == fragments)
        line.append(f"{source[i]}" + (f" [{archive}]" if archive != source[i] else ""))
        if archive != source[i]:
            differences.append((label, fragments, source[i], archive))
    out(f"    {label:<22} {', '.join(line)}")
for name, assigned in (("one", 1), ("two", 2), ("three", 3)):
    line = []
    for i, fragments in enumerate(FRAGMENTS):
        archive = sum(p["marks"][5] == "1" for p in pools if p["assigned"] == assigned and p["fragments"] == fragments)
        line.append(f"{AFTER[name][1][i]}" + (f" [{archive}]" if archive != AFTER[name][1][i] else ""))
        if archive != AFTER[name][1][i]:
            differences.append((f"after, {name}", fragments, AFTER[name][1][i], archive))
    out(f"    after, {name:<15} {', '.join(line)}")
out(f"  Groups in which the figure and the archive differ: {len(differences)}.")
for label, fragments, article, archive in differences:
    out(f"    {label}, {fragments} fragments: figure {article}, archive {archive}")
kept["figure_archive_differences"] = [[label, fragments, article, archive] for label, fragments, article, archive in differences]
# bounds from the archive's counts in the grouping of the figure
archive_groups = []
for i, fragments in enumerate(FRAGMENTS):
    one = [p for p in pools if p["assigned"] == 1 and p["fragments"] == fragments]
    more = [p for p in pools if p["assigned"] >= 2 and p["fragments"] == fragments]
    for group in (one, more):
        archive_groups.append((len(group), sum(p["marks"][2] == "1" for p in group), sum(p["marks"][5] == "1" for p in group),
                               sum(p["marks"][2] == "1" and p["marks"][5] == "1" for p in group)))
archive_fig_bounds = (sum(frechet(a, b, n)[0] for n, a, b, _ in archive_groups), sum(frechet(a, b, n)[1] for n, a, b, _ in archive_groups))
out(f"  Bounds in the grouping of the figure: from the figure's counts {bounds[2][0]} to {bounds[2][1]}; from the archive's counts "
    f"{archive_fig_bounds[0]} to {archive_fig_bounds[1]}.")
inside = bounds[2][0] <= len(both) <= bounds[2][1]
out(f"  The archive's exact number ({len(both)}) lies {'within' if inside else 'OUTSIDE'} the bounds from the figure.")
kept["archive_bounds_figure_grouping"] = list(archive_fig_bounds)
kept["archive_value_within_figure_bounds"] = inside
# group by group: is the archive's overlap admissible under the figure's counts?
out("  Group by group (figure's counts; archive's number found on both days; admissible under the figure's counts?):")
impossible = []
for i, fragments in enumerate(FRAGMENTS):
    for label, n, a, b, selector in (("one", 10, BEFORE["one"][1][i], AFTER["one"][1][i], lambda p: p["assigned"] == 1),
                                    ("two before the flood", 20, BEFORE["two or three"][1][i], after_merged[i], lambda p: p["assigned"] >= 2)):
        o = sum(p["marks"][2] == "1" and p["marks"][5] == "1" for p in pools if selector(p) and p["fragments"] == fragments)
        lo, hi = frechet(a, b, n)
        ok = lo <= o <= hi
        if not ok:
            impossible.append((label, fragments))
        out(f"    {label:<21} x {fragments:>2}: {lo} to {hi}; archive {o}: {'yes' if ok else 'NO'}")
kept["cells_where_archive_is_inadmissible_under_figure"] = [[label, fragments] for label, fragments in impossible]

# ---------------------------------------------------------------------------------------------
# 7. How much the aggregation leaves open
# ---------------------------------------------------------------------------------------------
rule("7. How much the aggregation leaves open")
out("  Admissible answers at each step (whole numbers of pools found both times):")
steps = [("nothing known but the 41 pools at the end", (0, after_total))] + [(label, b) for (label, _), b in zip(levels, bounds)]
for label, (lo, hi) in steps:
    out(f"    {label:<52} {lo:>2} to {hi:>2}: {hi - lo + 1:>2} possible answers")
out(f"    the individual records                               {len(both):>2}        :  1 answer")
kept["possible_answers"] = [hi - lo + 1 for _, (lo, hi) in steps] + [1]
never_fewer_before = all(a >= b for _, groups in levels for _, _, a, b in groups)
kept["every_group_has_at_least_as_many_before_as_at_the_end"] = never_fewer_before
if never_fewer_before:
    out("  The steps of the figure remove low answers only. The upper end does not move: in every group of every")
    out("  step at least as many pools were found before the flood as at the end, so all pools found at the end")
    out("  may have been found before.")
else:
    out("  The steps of the figure narrow the range from both ends.")
out()
out("  Is the exact number more than chance would give? If, within each of the nine groups, the pools found")
out("  at the end were drawn without regard to what was found before the flood, the number found both")
out("  times would follow a sum of nine hypergeometric distributions (fixed counts per group).")
distribution = {0: Fraction(1)}
for n, a, b, _ in cells.values():
    lo, hi = frechet(a, b, n)
    part = {o: Fraction(comb(a, o) * comb(n - a, b - o), comb(n, b)) for o in range(lo, hi + 1)}
    new = {}
    for total, weight in distribution.items():
        for o, w in part.items():
            new[total + o] = new.get(total + o, 0) + weight * w
    distribution = new
assert sum(distribution.values()) == 1
expected = sum(Fraction(a * b, n) for n, a, b, _ in cells.values())
upper = sum(w for total, w in distribution.items() if total >= len(both))
lower = sum(w for total, w in distribution.items() if total <= len(both))
out(f"    expected under that assumption: {float(expected):.2f}; observed: {len(both)}")
out(f"    probability of {len(both)} or more: {float(upper):.4f}; of {len(both)} or fewer: {float(lower):.4f}")
kept["independence_expected"] = float(expected)
kept["independence_observed"] = len(both)
kept["independence_p_upper"] = float(upper)
kept["independence_p_lower"] = float(lower)
out("  Group by group (found both times: observed, expected under that assumption):")
for (assigned, fragments), (n, a, b, o) in cells.items():
    out(f"    {({1: 'one', 2: 'two', 3: 'three'}[assigned]):<5} x {fragments:>2}: {o:>2}, {a * b / n:.1f}")
without_third = [(n, a, b, o) for (assigned, _), (n, a, b, o) in cells.items() if assigned < 3]
out(f"  The six groups without a third introduction alone: observed {sum(o for *_, o in without_third)}, expected {sum(a * b / n for n, a, b, _ in without_third):.1f}.")
kept["without_third_both_observed"] = sum(o for *_, o in without_third)
kept["without_third_both_expected"] = sum(a * b / n for n, a, b, _ in without_third)
out("  Reading: within groups, the records show no clear tendency for the pools with hydrilla at the end to be")
out("  the pools that had it before the flood. Which pools had hydrilla at the end is settled mostly by the")
out("  group, that is, by the third introduction. Limit: with nearly all pools of the three-introduction")
out("  groups occupied at the end and few of the others, this comparison could detect only a strong tendency.")

# ---------------------------------------------------------------------------------------------
# 8. Four things that 'found before and found at the end' can mean
# ---------------------------------------------------------------------------------------------
rule("8. Four things that 'found before and found at the end' can mean")
gap = [p for p in both if "0" in p["marks"][3:5]]
through = [p for p in both if p["marks"][3] == "1" and p["marks"][4] == "1"]
gap_third = [p for p in gap if p["assigned"] == 3]
gap_no_third = [p for p in gap if p["assigned"] < 3]
out(f"  a) Two positive records (day 42 and day 84): {len(both)} pools.")
out(f"  b) Found at every survey in between (days 56 and 70 as well): {len(through)} pools.")
gap_56 = sum(p["marks"][3] == "0" for p in gap)
out(f"     Not found at one of them: {len(gap)} pools; {'all of them' if gap_56 == len(gap) else str(gap_56) + ' of them'} were missing on day 56, the first survey after the flood.")
kept["gap_on_day_56"] = gap_56
out(f"  c) Of these {len(gap)}, {len(gap_third)} received the third introduction on day 56, after that day's survey: for them a")
out("     new record cannot be told from new plants. They may be survivors, regrowth or a new colonisation.")
out(f"  d) The other {len(gap_no_third)} received nothing after day 28. The article reports that no hydrilla was detected in the")
out("     ten untreated pools, also after the flood, so new arrivals are an unlikely explanation: either")
out("     their plants were there on day 56 and were not found, or they grew back from parts that the survey")
out("     did not record. Either way, 'not found' was not 'gone' in these pools.")
out("  The records therefore separate (a) from (b). They do not separate biological persistence from a new")
out("  colonisation in (c), and (d) shows that a missing record is not proof of local extinction.")
kept["both_found_every_survey"] = len(through)
kept["both_with_gap"] = len(gap)
kept["gap_with_third_introduction"] = len(gap_third)
kept["gap_without_third_introduction"] = len(gap_no_third)

if any(a.startswith("--values=") for a in sys.argv[1:]):
    target = next(a for a in sys.argv[1:] if a.startswith("--values=")).split("=", 1)[1]
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(kept, handle, indent=1)
        handle.write("\n")
