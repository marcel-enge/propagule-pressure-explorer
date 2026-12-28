#!/usr/bin/env python3
# Derived data: Joshua9280 (2026), Zenodo, version Publish, https://doi.org/10.5281/zenodo.21266684
# CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . See ATTRIBUTION.md for transformations.
"""
Own check for Armstrong et al. (2027): counts from the authors' archived data.

Why this check exists
    The application shows, pool by pool, where hydrilla was found at each of
    the six surveys. This script produces those counts from the authors'
    archived data, compares them with the numbers printed in the article, and
    answers two questions the article leaves open:

      1. What had each group of pools actually received at each survey? The
         introductions came on days 0, 28 and 56 and the flood on day 52, so
         pools assigned two or three introductions had received the same as
         the others until day 28, and the third introduction came after the
         flood. (That each introduction followed the survey of the same day is
         not stated in the article; the data show it, see section 4b of
         armstrong_audit_output.txt.)
      2. The article's second hypothesis is that high propagule pressure
         buffers populations against extinction during a flood. The article
         reports no test of that prediction. Was hydrilla kept through the
         flood more often in pools that had received more of it?

      3. Why do these counts give 538 records and 260 occupied pool-surveys
         where the authors' models use 537 and 259?

What it does not do
    It does not replace the article. The archive is the version submitted for
    review and differs slightly from the accepted article (see the printed
    comparisons). Everything printed here is our own count or calculation.

Data
    Rockpool_Prop_Press.csv from https://doi.org/10.5281/zenodo.21266684
    (Creative Commons Attribution 4.0). Download the archive, unzip it, and pass
    the unzipped folder:

        python3 analysis/armstrong_counts_check.py path/to/unzipped/folder

    With --compare-extract the script also checks that data/armstrong_pools.csv
    in this repository holds exactly the values of the archive; with
    --write-extract FILE it writes that table.

Requirements: Python 3.9 or later, standard library only.
"""

import csv
import hashlib
import sys
from math import comb
from pathlib import Path

FLOOD_M = 3.05                      # flood height given in the article (Methods, 'Experimental design')
FLOOD_FT = FLOOD_M / 0.3048         # the data table gives each pool's flood height in feet
SURVEYS = (14, 28, 42, 56, 70, 84)  # survey days; the introductions on days 0, 28 and 56 followed the survey of that day (inferred from the data)
LAST_BEFORE, FIRST_AFTER, END = 42, 56, 84   # the flood came on day 52
EXTRACT = Path(__file__).resolve().parent.parent / "data" / "armstrong_pools.csv"


def received(assigned, day):
    """Introductions a pool had received before the survey of this day."""
    return 1 + (assigned >= 2 and day > 28) + (assigned >= 3 and day > 56)


def exact_test(groups):
    """
    Exact test of independence for a table with one row per group and the
    columns (kept, lost): Fisher's exact test, extended to more than two groups
    (Freeman-Halton). All tables with the same margins are enumerated; the
    p-value is the total probability of the tables that are at most as probable
    as the observed one.

    groups: list of (kept, total) per group. Returns the two-sided p-value.
    """
    totals = [total for _, total in groups]
    kept = sum(k for k, _ in groups)
    everything = comb(sum(totals), kept)

    def probability(counts):
        product = 1
        for count, total in zip(counts, totals):
            product *= comb(total, count)
        return product / everything

    def tables(index, remaining):
        if index == len(totals) - 1:
            if remaining <= totals[index]:
                yield (remaining,)
            return
        for count in range(min(totals[index], remaining) + 1):
            for rest in tables(index + 1, remaining - count):
                yield (count,) + rest

    observed = probability([k for k, _ in groups])
    return sum(p for p in (probability(t) for t in tables(0, kept)) if p <= observed * (1 + 1e-9))


def exact_trend_test(groups, scores):
    """
    Exact test for a trend across ordered groups (the exact version of the
    Cochran-Armitage test). The statistic is the sum of score x kept; the
    p-value is the probability, under the same margins, of a statistic at least
    as far from its expectation as the observed one.
    """
    totals = [total for _, total in groups]
    kept = sum(k for k, _ in groups)
    everything = comb(sum(totals), kept)
    expected = kept * sum(s * n for s, n in zip(scores, totals)) / sum(totals)
    observed = abs(sum(s * k for s, (k, _) in zip(scores, groups)) - expected)

    def tables(index, remaining):
        if index == len(totals) - 1:
            if remaining <= totals[index]:
                yield (remaining,)
            return
        for count in range(min(totals[index], remaining) + 1):
            for rest in tables(index + 1, remaining - count):
                yield (count,) + rest

    p_value = 0.0
    for table in tables(0, kept):
        if abs(sum(s * c for s, c in zip(scores, table)) - expected) >= observed - 1e-9:
            product = 1
            for count, total in zip(table, totals):
                product *= comb(total, count)
            p_value += product / everything
    return p_value


def share(kept, total):
    return f"{kept} of {total} ({100 * kept / total:.1f}%)" if total else "0 of 0"


def main(folder):
    path = Path(folder) / "Rockpool_Prop_Press.csv"
    if not path.is_file():
        sys.exit(f"No Rockpool_Prop_Press.csv in '{folder}'. Pass the unzipped archive folder (see the top of this file).")
    with path.open(newline="", encoding="utf-8-sig") as handle:
        rows = list(csv.DictReader(handle))

    def number(row, column):
        value = (row.get(column) or "").strip()
        return None if value in ("", "NA", "NaN") else float(value)

    pools = [row for row in rows if number(row, "Prop_Num") and number(row, "Prop_Num") > 0]
    controls = [row for row in rows if number(row, "Prop_Num") == 0]
    for row in pools:
        row["events"] = int(number(row, "Prop_Num"))                 # introduction events in total (1, 2 or 3)
        row["before"] = 1 if row["events"] == 1 else 2               # events before the flood: the third came after it
        row["fragments"] = int(number(row, "Prop_Size"))             # fragments per event (4, 8 or 16)
        row["flooded"] = number(row, "Flood_Hgt_ft") <= FLOOD_FT
        row["occupied"] = {day: number(row, f"Occ_{day}") for day in (14, 28, 42, 56, 70, 84)}

    print("Own check: counts from the archived data of Armstrong et al. (2027)")
    print("Data: Rockpool_Prop_Press.csv, archive of the version submitted for review (doi:10.5281/zenodo.21266684)")
    print()
    print(f"pools: {len(pools)} experimental, {len(controls)} control")
    print(f"flood: {FLOOD_M} m = {FLOOD_FT:.3f} ft; experimental pools with a flood height above it (not reached): "
          f"{sum(not row['flooded'] for row in pools)}; reached: {sum(row['flooded'] for row in pools)}"
          f"        article: 86 of 90 reached")
    print(f"       control pools reached: {sum(number(row, 'Flood_Hgt_ft') <= FLOOD_FT for row in controls)} of {len(controls)}"
          f"; control pools with hydrilla at any survey: {sum(any(number(row, f'Occ_{day}') == 1 for day in SURVEYS) for row in controls)}"
          f" (on day 56 only)        article: none detected")

    print()
    print("1. Pools with hydrilla at each survey, by the number of introductions a pool was assigned")
    print("   (in brackets: introductions received before that survey; '-' marks pools without a record)")
    print()
    print("   assigned    " + "".join(f"day {day:<10}" for day in SURVEYS))
    for level in (1, 2, 3):
        group = [row for row in pools if row["events"] == level]
        cells = []
        for day in SURVEYS:
            recorded = [row for row in group if row["occupied"][day] is not None]
            occupied = sum(row["occupied"][day] == 1 for row in recorded)
            missing = f" -{len(group) - len(recorded)}" if len(recorded) < len(group) else ""
            cells.append(f"{occupied:>2}/{len(recorded)} [{received(level, day)}]{missing}".ljust(14))
        print(f"   {level}           " + "".join(cells))
    print("   all         " + "".join(
        f"{sum(row['occupied'][day] == 1 for row in pools):>2}/{sum(row['occupied'][day] is not None for row in pools)}".ljust(14) for day in SURVEYS))
    print("   article     57/90         (not given)   62/90         51 of 62 lost (not given)   41/90")
    print()
    print("   Until day 28 every pool had received exactly one introduction, yet the three groups differ as much")
    print("   as they do later. Day 42 is the only survey before the flood at which input differed.")

    # Two ways to count: the file's presence column, and cover above zero (which the authors' models use).
    records = [(row, day) for row in pools for day in SURVEYS]
    with_presence = [(row, day) for row, day in records if row["occupied"][day] is not None]
    with_cover = [(row, day) for row, day in records if number(row, f"Per_Cover_{day}") is not None]
    print()
    print(f"   Counting note. The table above uses the file's presence column: {len(with_presence)} records, "
          f"{sum(row['occupied'][day] == 1 for row, day in with_presence)} of them occupied.")
    print(f"   The authors' models take presence from cover above zero: {len(with_cover)} cover values, "
          f"{sum(number(row, f'Per_Cover_{day}') > 0 for row, day in with_cover)} above zero.")
    for row, day in records:
        presence, cover = row["occupied"][day], number(row, f"Per_Cover_{day}")
        if presence is None and cover is None:
            print(f"     pool {int(number(row, 'Pool_ID'))}, day {day}: no presence record and no cover value")
        elif cover is None:
            print(f"     pool {int(number(row, 'Pool_ID'))}, day {day}: recorded as {'occupied' if presence == 1 else 'not occupied'}, no cover value")
        elif presence is None or (presence == 1) != (cover > 0):
            print(f"     pool {int(number(row, 'Pool_ID'))}, day {day}: presence record {presence}, cover {cover}")
    print("   The article names two excluded data points, one on day 28 and one on day 84; the archive has no gap on day 84.")

    print()
    print("2. Comparison with the article's Figure 3 (pools with hydrilla, by fragments per event: 4, 8, 16)")
    def by_fragments(day, subset):
        return [sum(row["occupied"][day] == 1 for row in subset if row["fragments"] == level) for level in (4, 8, 16)]
    one = [row for row in pools if row["events"] == 1]
    more = [row for row in pools if row["events"] >= 2]
    print(f"   day 42, one introduction received (10 pools each):   archive {by_fragments(42, one)}     figure [4, 6, 9]")
    print(f"   day 42, two introductions received (20 pools each):  archive {by_fragments(42, more)}  figure [14, 13, 16]")
    for level, figure in ((1, [3, 2, 4]), (2, [1, 1, 2]), (3, [9, 10, 9])):
        subset = [row for row in pools if row["events"] == level]
        print(f"   day 84, {level} introduction(s) in total (10 pools each):    archive {by_fragments(84, subset)}     figure {figure}")
    print("   The archive has 60 occupied pools on day 42 where the article gives 62; day 84 agrees.")

    print()
    print("3. What the surveys can compare")
    def contrast(label, a, b):
        print(f"   {label}")
        print(f"       {share(*a)} against {share(*b)}; Fisher's exact test, two-sided: p = {exact_test([a, b]):.4g}")

    def count(subset, day):
        return sum(row["occupied"][day] == 1 for row in subset), len(subset)

    contrast("day 42, before the flood: two against one introduction received", count(more, 42), count(one, 42))
    three = [row for row in pools if row["events"] == 3]
    fewer = [row for row in pools if row["events"] < 3]
    two = [row for row in pools if row["events"] == 2]
    contrast("day 56, after the flood, before the third introduction: assigned three against assigned two (same input so far)", count(three, 56), count(two, 56))
    contrast("day 84: third introduction after the flood against none", count(three, 84), count(fewer, 84))
    contrast("day 84: two against one introduction, both before the flood", count(two, 84), count(one, 84))
    print(f"   Of the 30 pools that received the third introduction, {count(three, 56)[0]} held hydrilla at the survey just before it (day 56)")
    print(f"   and {count(three, 70)[0]} two weeks after it (day 70).")

    occupied_before = [row for row in pools if row["occupied"][LAST_BEFORE] == 1]
    for row in occupied_before:
        row["kept"] = row["occupied"][FIRST_AFTER] == 1
    lost = sum(not row["kept"] for row in occupied_before)
    print()
    print("4. Was hydrilla kept through the flood more often in pools that had received more of it?")
    print(f"   occupied at the last survey before the flood (day {LAST_BEFORE}): {len(occupied_before)}        article: 62")
    print(f"   still occupied at the first survey after it (day {FIRST_AFTER}): {len(occupied_before) - lost}; lost: {lost}        article: 51 lost")
    after = sum(row["occupied"][FIRST_AFTER] == 1 for row in pools)
    print(f"   (occupied on day {FIRST_AFTER} in total: {after}; {after - (len(occupied_before) - lost)} of these were not occupied on day {LAST_BEFORE})")

    def report(key, label, subset):
        print()
        print(f"   ({key}) {label}")
        by_events = [(sum(r["kept"] for r in subset if r["before"] == level), sum(r["before"] == level for r in subset)) for level in (1, 2)]
        print(f"       one introduction before the flood:   kept in {share(*by_events[0])}")
        print(f"       two introductions before the flood:  kept in {share(*by_events[1])}")
        print(f"       Fisher's exact test, two-sided: p = {exact_test(by_events):.4f}")
        levels = (4, 8, 16)
        counts = [(sum(r["kept"] for r in subset if r["fragments"] == level), sum(r["fragments"] == level for r in subset)) for level in levels]
        for level, pair in zip(levels, counts):
            print(f"       {level:>2} fragments per event:              kept in {share(*pair)}")
        print(f"       exact test of independence (Freeman-Halton): p = {exact_test(counts):.4f}")
        print(f"       exact test for trend over 4, 8, 16:          p = {exact_trend_test(counts, levels):.4f}")

    report("a", "all pools occupied on day 42", occupied_before)
    report("b", "only pools the flood reached", [row for row in occupied_before if row["flooded"]])

    print()
    print("Reading")
    print("    Before the flood, more pools held hydrilla after two introductions than after one, but the")
    print("    difference cannot be told from chance. The large difference at the end belongs to the pools that")
    print("    received new fragments after the flood, most of which were empty just before. No sign that more")
    print("    input before the flood helped populations through it: the shares point the other way, and with")
    print("    nine surviving populations a real effect in either direction could go unnoticed.")
    print("    The article reports none of these comparisons; they are our own counts.")

    # ---- the table behind the pool chart of the application -----------------------------------
    header = (["pool_id", "introductions_assigned", "fragments_per_event", "reached_by_flood"]
              + [f"present_day_{day}" for day in SURVEYS] + [f"cover_percent_day_{day}" for day in SURVEYS] + ["turions_at_the_end", "final_dry_mass_g"])

    def whole(value):
        return "" if value is None else str(int(value))

    def decimal(value):
        return "" if value is None else repr(value)          # the shortest text that gives the same number back

    table = [header]
    for row in sorted(pools, key=lambda r: (r["events"], r["fragments"], int(number(r, "Pool_ID")))):
        table.append([whole(number(row, "Pool_ID")), str(row["events"]), str(row["fragments"]), "1" if row["flooded"] else "0"]
                     + [whole(row["occupied"][day]) for day in SURVEYS]
                     + [decimal(number(row, f"Per_Cover_{day}")) for day in SURVEYS]
                     + [whole(number(row, "Tur_prod")), decimal(number(row, "Final_drybio_g"))])
    text = "".join(",".join(line) + "\n" for line in table)
    print()
    print(f"Pool table: {len(table) - 1} rows; SHA-256 {hashlib.sha256(text.encode('utf-8')).hexdigest()}")
    return text


if __name__ == "__main__":
    arguments = sys.argv[1:]
    write_to = None
    compare = "--compare-extract" in arguments
    if compare:
        arguments.remove("--compare-extract")
    if "--write-extract" in arguments:
        position = arguments.index("--write-extract")
        write_to = Path(arguments[position + 1])
        del arguments[position:position + 2]
    if len(arguments) != 1:
        sys.exit(__doc__)
    extract = main(arguments[0])
    if write_to:
        write_to.write_text(extract, encoding="utf-8", newline="")
        print(f"Written to {write_to.name}.")
    if compare:
        same = EXTRACT.exists() and EXTRACT.read_text(encoding="utf-8") == extract
        print(f"data/{EXTRACT.name} in this repository is {'identical to' if same else 'DIFFERENT from'} this table.")
        if not same:
            sys.exit(1)
