#!/usr/bin/env python3
# Derived data: Joshua9280 (2026), Zenodo, version Publish, https://doi.org/10.5281/zenodo.21266684
# CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . See ATTRIBUTION.md for transformations.
"""
Own check for Armstrong et al. (2027): what can be learned about persistence
through the flood when only pools that already held hydrilla are compared?

Why this check exists
    The article's second hypothesis is that high propagule pressure buffers
    populations against extinction during a flood. The natural comparison is
    'of the pools that held hydrilla before the flood, how many still held it
    afterwards', by number of introductions. But whether a pool held hydrilla
    before the flood was itself influenced by the number of introductions.
    The pools compared are then no longer alike: a second introduction may
    have added pools that would otherwise have been empty, and those may be
    the ones that lose hydrilla most easily. This is selection on a variable
    measured after the treatment. Frangakis and Rubin (2002) call the groups
    of units defined by what would have happened under each treatment
    'principal strata'; a causal comparison is well defined only within such
    a stratum, here the pools that would have held hydrilla before the flood
    with one introduction AND with two.

What it does
    1. Counts, from the authors' archived data, hydrilla before the flood
       (day 42) and after it (day 56) by introductions received until then.
    2. Reports five different quantities that 'persistence' can mean, with
       their uncertainty.
    3. Verifies the worked counterexample: two sets of unobservable outcomes
       that give exactly the same observable counts and opposite effects.
    4. Derives what the counts do determine (bounds), without and with further
       assumptions, and how the result changes when an assumption is relaxed.
    5. Adds sampling uncertainty to the bounds.
    6. Repeats the counts for pools the flood actually reached and examines
       the pools it did not reach.
    7. Lists what stands in the way of a causal reading.

What it does not do
    It does not identify the effect. The scenarios of section 3 are
    HYPOTHETICAL; no pool is assigned to a stratum. Assumptions are named
    where they are used.

Data
    data/armstrong_pools.csv in this repository: an extract of
    Rockpool_Prop_Press.csv from https://doi.org/10.5281/zenodo.21266684
    (Creative Commons Attribution 4.0); analysis/armstrong_counts_check.py
    --compare-extract verifies that the extract equals the archive.

Sources
    Armstrong et al. (2027), Methods, 'Experimental design': introductions on
    days 0, 28 and 56, flood on day 52, which inundated 86 of the 90
    experimental pools; pools were selected by stratified random sampling; how
    treatments were allotted to the selected pools is not described.
    Frangakis CE, Rubin DB (2002) Principal stratification in causal
    inference. Biometrics 58:21-29. https://doi.org/10.1111/j.0006-341X.2002.00021.x
    Zhang JL, Rubin DB (2003) Estimation of causal effects via principal
    stratification when some outcomes are truncated by 'death'. Journal of
    Educational and Behavioral Statistics 28:353-368.
    https://doi.org/10.3102/10769986028004353
    Section 3 (pp. 359-360) gives assumptions 1 and 2. Table 6 (p. 363)
    combines them. Here treatment means two introductions before the flood.
    The selection event is detection on day 42. The binary outcome for
    those pools is detection on day 56. This is a project application.
    The bounds of section 4 are derived and verified here by complete
    enumeration; they are not copied from these papers.

Usage
    python3 analysis/armstrong_selection_bounds.py [--values=FILE.json]

Requirements: Python 3.9 or later, standard library only. About ten seconds.
"""

import csv
import json
import random
import sys
from fractions import Fraction as F
from math import comb, sqrt
from pathlib import Path

EXTRACT = Path(__file__).resolve().parent.parent / "data" / "armstrong_pools.csv"
BEFORE, AFTER = 42, 56          # last survey before the flood of day 52, first survey after it
SEED, RESAMPLES = 20261224, 100000


def out(text="", *args):
    print(text % args if args else text)


def rule(title):
    out()
    out(title)
    out("-" * len(title))


def pct(value):
    return "%.1f%%" % (100 * float(value))


def points(value):
    return "%+.1f points" % (100 * float(value))


def wilson(k, n, z=1.959963984540054):
    if n == 0:
        return (0.0, 1.0)
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return (max(0.0, centre - half), min(1.0, centre + half))


def newcombe(k1, n1, k2, n2):
    """Interval for p2 - p1 (Newcombe's hybrid score method, no continuity correction)."""
    l1, u1 = wilson(k1, n1)
    l2, u2 = wilson(k2, n2)
    p1, p2 = k1 / n1, k2 / n2
    d = p2 - p1
    return (d - sqrt((p2 - l2) ** 2 + (u1 - p1) ** 2), d + sqrt((u2 - p2) ** 2 + (p1 - l1) ** 2))


def fisher(k1, n1, k2, n2):
    total, kept = n1 + n2, k1 + k2

    def prob(k):
        return F(comb(n1, k) * comb(n2, kept - k), comb(total, kept))

    observed = prob(k1)
    return float(sum(prob(k) for k in range(max(0, kept - n2), min(n1, kept) + 1) if prob(k) <= observed))


def clopper_upper(n, level=0.975):
    """Upper limit of the exact interval when 0 of n were observed."""
    return 1 - (1 - level) ** (1.0 / n)


# ----------------------------------------------------------------------------------------------------------------------
with EXTRACT.open(newline="", encoding="utf-8") as handle:
    pools = list(csv.DictReader(handle))
assert len(pools) == 90, "the extract holds the 90 treated pools"
for pool in pools:
    pool["assigned"] = int(pool["introductions_assigned"])
    pool["before_flood"] = 1 if pool["assigned"] == 1 else 2      # the third introduction followed the survey of day 56
    pool["s"] = int(pool["present_day_%d" % BEFORE])
    pool["y"] = int(pool["present_day_%d" % AFTER])
    pool["reached"] = pool["reached_by_flood"] == "1"


def cells(rows):
    """(found before and after, found before only, found after only, found at neither survey)"""
    return (sum(1 for r in rows if r["s"] and r["y"]), sum(1 for r in rows if r["s"] and not r["y"]),
            sum(1 for r in rows if not r["s"] and r["y"]), sum(1 for r in rows if not r["s"] and not r["y"]))


ARM = {z: [r for r in pools if r["before_flood"] == z] for z in (1, 2)}
CELLS = {z: cells(ARM[z]) for z in (1, 2)}
N = {z: len(ARM[z]) for z in (1, 2)}
S = {z: CELLS[z][0] + CELLS[z][1] for z in (1, 2)}
Y = {z: CELLS[z][0] + CELLS[z][2] for z in (1, 2)}
BOTH = {z: CELLS[z][0] for z in (1, 2)}

rule("1. Counts around the flood, by introductions received before it")
out("  Day %d is the last survey before the flood (day 52), day %d the first after it. Pools assigned two or three introductions had both", BEFORE, AFTER)
out("  received two by then: the third followed the survey of day 56 (shown by the data, see armstrong_audit_output.txt, section 4b).")
out()
out("  received before the flood   pools   found day %d   found day %d   found on both   of those found before: still found   of those not found before: found after", BEFORE, AFTER)
for z, name in ((1, "one introduction"), (2, "two introductions")):
    out("  %-26s  %5d   %2d (%s)     %2d (%s)      %2d (%s)        %d of %d (%s)                       %d of %d",
        name, N[z], S[z], pct(F(S[z], N[z])), Y[z], pct(F(Y[z], N[z])), BOTH[z], pct(F(BOTH[z], N[z])), BOTH[z], S[z], pct(F(BOTH[z], S[z])), CELLS[z][2], N[z] - S[z])
for assigned in (2, 3):
    rows = [r for r in pools if r["assigned"] == assigned]
    c = cells(rows)
    out("    of which assigned %d:       %5d   %2d              %2d              %2d               %d of %d", assigned, len(rows), c[0] + c[1], c[0] + c[2], c[0], c[0], c[0] + c[1])
out("  Comparison values supplied with the task: one 17/30 and 4/17, two 43/60 and 5/43. Ours: one %d/%d and %d/%d, two %d/%d and %d/%d.",
    S[1], N[1], BOTH[1], S[1], S[2], N[2], BOTH[2], S[2])
assert (S[1], N[1], BOTH[1], S[2], N[2], BOTH[2]) == (17, 30, 4, 43, 60, 5)
early = {}
for day in (14, 28):
    found = {z: sum(1 for r in ARM[z] if r["present_day_%d" % day] == "1") for z in (1, 2)}
    known = {z: sum(1 for r in ARM[z] if r["present_day_%d" % day] in ("0", "1")) for z in (1, 2)}
    early[day] = (found, known)
out("  Before the treatments differed (both groups had received one introduction): day 14 %d of %d against %d of %d (Fisher p = %.3f),",
    early[14][0][1], early[14][1][1], early[14][0][2], early[14][1][2], fisher(early[14][0][1], early[14][1][1], early[14][0][2], early[14][1][2]))
out("  day 28 %d of %d against %d of %d (Fisher p = %.3f). The second introduction followed the survey of day 28.",
    early[28][0][1], early[28][1][1], early[28][0][2], early[28][1][2], fisher(early[28][0][1], early[28][1][1], early[28][0][2], early[28][1][2]))

# ----------------------------------------------------------------------------------------------------------------------
rule("2. Five quantities that 'persistence through the flood' can mean")
targets = [
    ("1  found before the flood", S, N, "what the second introduction did before the flood"),
    ("2  found after the flood", Y, N, "all pools; no selection"),
    ("3  found before AND after", BOTH, N, "all pools; no selection"),
    ("4  still found, among pools found before", BOTH, S, "selected on a result of the treatment"),
]
estimates = {}
out("  quantity                                     one introduction    two introductions   two minus one (95% interval)        Fisher p   remark")
for label, top, bottom, remark in targets:
    lo, hi = newcombe(top[1], bottom[1], top[2], bottom[2])
    diff = F(top[2], bottom[2]) - F(top[1], bottom[1])
    p = fisher(top[1], bottom[1], top[2], bottom[2])
    estimates[label[0]] = {"one": [top[1], bottom[1]], "two": [top[2], bottom[2]], "difference": float(diff), "low": lo, "high": hi, "fisherP": p}
    out("  %-43s  %2d of %2d (%5s)    %2d of %2d (%5s)    %s (%+.1f to %+.1f)   %.3f      %s",
        label, top[1], bottom[1], pct(F(top[1], bottom[1])), top[2], bottom[2], pct(F(top[2], bottom[2])), points(diff), 100 * lo, 100 * hi, p, remark)
out("  5  effect of the second introduction on persistence in pools that would have held hydrilla before the flood either way:")
out("     not determined by the data (sections 3 and 4).")
out("  Quantities 2 and 3 compare all pools of each group and need only that the groups were alike at the start. Quantity 4 is the")
out("  comparison the hypothesis suggests, and the one that is not a like-for-like comparison. All four differences from 2 to 4 point")
out("  the same way (fewer pools with hydrilla after the flood with two introductions); every interval includes zero.")

# ----------------------------------------------------------------------------------------------------------------------
rule("3. The counterexample (HYPOTHETICAL numbers that reproduce the observed shares)")
POP = 60
obs = {"s1": F(S[1], N[1]) * POP, "s2": F(S[2], N[2]) * POP, "b1": F(BOTH[1], N[1]) * POP, "b2": F(BOTH[2], N[2]) * POP}
assert all(v.denominator == 1 for v in obs.values())
S1, S2, B1, B2 = (int(obs[k]) for k in ("s1", "s2", "b1", "b2"))
out("  Imagine %d pools and both treatments for each of them. The observed shares correspond to %d (one introduction) and %d (two) pools", POP, S1, S2)
out("  with hydrilla before the flood, and %d and %d with hydrilla before and after.", B1, B2)
strata = {"either way": 24, "only with one introduction": 10, "only with two introductions": 19, "with neither": 7}
assert sum(strata.values()) == POP and strata["either way"] + strata["only with one introduction"] == S1 and strata["either way"] + strata["only with two introductions"] == S2
out("  Strata of the example (pools that would hold hydrilla before the flood ...): %s.", "; ".join("%s %d" % kv for kv in strata.items()))
scenarios = {"A": {"either1": 5, "either2": 2, "only1": 3, "only2": 3}, "B": {"either1": 2, "either2": 5, "only1": 6, "only2": 0}}
for name, sc in scenarios.items():
    ok = (sc["either1"] + sc["only1"] == B1 and sc["either2"] + sc["only2"] == B2 and sc["either1"] <= strata["either way"] and sc["either2"] <= strata["either way"]
          and sc["only1"] <= strata["only with one introduction"] and sc["only2"] <= strata["only with two introductions"])
    effect = F(sc["either2"] - sc["either1"], strata["either way"])
    sc["effect"] = effect
    out("  Scenario %s: of the 24 'either way' pools %d persist with one introduction and %d with two; of the 10 'only with one' pools %d persist;",
        name, sc["either1"], sc["either2"], sc["only1"])
    out("    of the 19 'only with two' pools %d persist. Observable: %d of %d and %d of %d. Same as observed: %s. Effect in the 'either way' pools: %s.",
        sc["only2"], sc["either1"] + sc["only1"], S1, sc["either2"] + sc["only2"], S2, "yes" if ok else "NO", points(effect))
    assert ok
assert scenarios["A"]["effect"] == F(-1, 8) and scenarios["B"]["effect"] == F(1, 8)
out("  Both scenarios produce exactly the observed counts; in one the second introduction lowers persistence by 12.5 points, in the other")
out("  it raises it by 12.5 points. The comparison values supplied with the task are confirmed.")

# ----------------------------------------------------------------------------------------------------------------------
rule("4. What the counts do determine")
out("  Assumptions used throughout this section (named, not tested here):")
out("    C  Comparable groups: pools given one and pools given two introductions were alike at the start, as after a random allotment.")
out("    N  No interference: what happens in a pool does not depend on what other pools received.")
out("  Under C and N the shares of section 1 estimate, for one and the same population of pools, what one or two introductions lead to.")
p1, p2, j1, j2 = F(S[1], N[1]), F(S[2], N[2]), F(BOTH[1], N[1]), F(BOTH[2], N[2])


def effect_bounds(p1, p2, j1, j2, share):
    """Bounds for the effect in the 'either way' stratum when that stratum has the given share of all pools."""
    lower = max(F(0), 1 - (p2 - j2) / share) - min(F(1), j1 / share)
    upper = min(F(1), j2 / share) - max(F(0), 1 - (p1 - j1) / share)
    return lower, upper


share_min, share_max = max(F(0), p1 + p2 - 1), min(p1, p2)
out()
out("  4a. No further assumption")
out("    The share of 'either way' pools lies between %s and %s (%.4f to %.4f). The bounds are widest at the smallest share:", share_min, share_max, float(share_min), float(share_max))
low0, high0 = effect_bounds(p1, p2, j1, j2, share_min)
out("    effect of the second introduction in the 'either way' pools: between %s and %s (%s to %s).", low0, high0, points(low0), points(high0))

# complete enumeration in the imagined population of 60 pools
count = 0
extremes = []
by_only_one = {}
for either in range(max(0, S1 + S2 - POP), min(S1, S2) + 1):
    only1, only2 = S1 - either, S2 - either
    for k1 in range(max(0, B1 - only1), min(B1, either) + 1):
        for k2 in range(max(0, B2 - only2), min(B2, either) + 1):
            count += 1
            effect = F(k2 - k1, either)
            extremes.append(effect)
            lo, hi = by_only_one.get(only1, (effect, effect))
            by_only_one[only1] = (min(lo, effect), max(hi, effect))
out("    Check by complete enumeration in the imagined population of %d pools: %d combinations of stratum sizes and outcomes fit the", POP, count)
out("    observed counts; their effects range from %s to %s. Equal to the formula: %s.", min(extremes), max(extremes), "yes" if (min(extremes), max(extremes)) == (low0, high0) else "NO")
assert (min(extremes), max(extremes)) == (low0, high0)

out()
out("  4b. Monotonicity: a second introduction never removes hydrilla that one introduction would have established before the flood")
low1, high1 = effect_bounds(p1, p2, j1, j2, p1)
out("    Then no pool is 'only with one', the 'either way' pools are all pools found with one introduction (share %s), their persistence", p1)
out("    with one introduction is the observed %d of %d (%s), and only their persistence with two is unknown: between %s and %s.",
    BOTH[1], S[1], pct(F(BOTH[1], S[1])), pct(max(F(0), 1 - (p2 - j2) / p1)), pct(min(F(1), j2 / p1)))
out("    Effect: between %s and %s (%s to %s). Under monotonicity the shares alone say the second introduction LOWERED persistence.", low1, high1, points(low1), points(high1))
assert by_only_one[0] == (low1, high1)
ranked_low = j2 / p2 - j1 / p1
out("    If, in addition, the 'either way' pools persist at least as well with two introductions as the pools that hold hydrilla only")
out("    because of the second one, the effect lies between %s and %s (%s to %s).", ranked_low, high1, points(ranked_low), points(high1))
out("    This applies Zhang and Rubin (2003), p. 360, assumptions 1 and 2 together (Table 6, p. 363). Monotonicity removes the")
out("    group present only with one introduction, so only the ranking under two introductions remains. Both assumptions are untested.")
out("    Its lower end is the naive comparison of quantity 4 (%s). The naive comparison is therefore the most negative value that this", points(ranked_low))
out("    pair of assumptions allows, not a middle estimate.")

out()
out("  4c. If monotonicity fails for some pools")
out("    pools (of %d) that only one introduction would colonise   effect in the 'either way' pools" % POP)
threshold = None
for only1 in sorted(by_only_one):
    lo, hi = by_only_one[only1]
    if threshold is None and hi >= 0:
        threshold = only1
    if only1 <= 6 or only1 in (10, max(by_only_one)):
        out("    %2d (%4.1f%%)                                               %s to %s%s", only1, 100 * only1 / POP, points(lo), points(hi), "   <- zero no longer excluded" if only1 == threshold else "")
out("    In shares: the sign is determined only while fewer than %s = %s of all pools are of that kind (the difference between the two", j1 - j2, pct(j1 - j2))
out("    shares of pools found before and after, quantity 3). With %d such pools in %d the bounds reach zero.", threshold, POP)
assert F(threshold, POP) == j1 - j2

# ----------------------------------------------------------------------------------------------------------------------
rule("5. Sampling uncertainty")
out("  The bounds of section 4 treat the observed shares as exact. With 30 and 60 pools they are not. Bootstrap: pools resampled within")
out("  each group, %d times (seed %d); the bounds are recomputed each time.", RESAMPLES, SEED)
rng = random.Random(SEED)
draws = {"low0": [], "high0": [], "low1": [], "high1": [], "naive": [], "q3": []}
violations = empty = 0


def float_bounds(q1, q2, k1, k2, share):
    lower = max(0.0, 1 - (q2 - k2) / share) - min(1.0, k1 / share)
    upper = min(1.0, k2 / share) - max(0.0, 1 - (q1 - k1) / share)
    return lower, upper


for _ in range(RESAMPLES):
    sample = {}
    for z in (1, 2):
        picks = rng.choices(range(4), weights=CELLS[z], k=N[z])
        sample[z] = [picks.count(i) for i in range(4)]
    found1, found2 = sample[1][0] + sample[1][1], sample[2][0] + sample[2][1]         # counts, so that comparisons are exact
    q1, q2, k1, k2 = found1 / N[1], found2 / N[2], sample[1][0] / N[1], sample[2][0] / N[2]
    draws["q3"].append(k2 - k1)
    if found1 == 0 or found2 == 0:
        empty += 1
        continue
    draws["naive"].append(k2 / q2 - k1 / q1)
    overlap = found1 * N[2] + found2 * N[1] - N[1] * N[2]                             # > 0 exactly when q1 + q2 > 1
    lo, hi = (-1.0, 1.0) if overlap <= 0 else float_bounds(q1, q2, k1, k2, overlap / (N[1] * N[2]))
    draws["low0"].append(lo)
    draws["high0"].append(hi)
    if found2 * N[1] < found1 * N[2]:
        violations += 1
        continue
    lo, hi = float_bounds(q1, q2, k1, k2, q1)
    draws["low1"].append(lo)
    draws["high1"].append(hi)


def quantile(values, q):
    ordered = sorted(values)
    position = q * (len(ordered) - 1)
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


boot = {
    "naive": (quantile(draws["naive"], 0.025), quantile(draws["naive"], 0.975)),
    "q3": (quantile(draws["q3"], 0.025), quantile(draws["q3"], 0.975)),
    "none": (quantile(draws["low0"], 0.025), quantile(draws["high0"], 0.975)),
    "monotone": (quantile(draws["low1"], 0.025), quantile(draws["high1"], 0.975)),
    "upperBelowZero": sum(1 for v in draws["high1"] if v < 0) / len(draws["high1"]),
    "violations": violations / RESAMPLES,
}
out("    quantity 4, the naive comparison:              %s, 95%% of resamples between %+.1f and %+.1f points", points(ranked_low), 100 * boot["naive"][0], 100 * boot["naive"][1])
out("    quantity 3, found before and after, all pools: %s, 95%% of resamples between %+.1f and %+.1f points", points(j2 - j1), 100 * boot["q3"][0], 100 * boot["q3"][1])
out("    bounds without further assumption:             %s to %s; with sampling uncertainty %+.1f to %+.1f points", points(low0), points(high0), 100 * boot["none"][0], 100 * boot["none"][1])
out("    bounds under monotonicity:                     %s to %s; with sampling uncertainty %+.1f to %+.1f points", points(low1), points(high1), 100 * boot["monotone"][0], 100 * boot["monotone"][1])
out("    (lower end: 2.5 per cent point of the lower bound; upper end: 97.5 per cent point of the upper bound; this covers the whole range, so it")
out("    is cautious. Without further assumption many resamples leave the 'either way' stratum possibly empty, and nothing is bounded.)")
out("    Share of resamples in which the upper bound under monotonicity stays below zero: %.1f%%. In %.1f%% of resamples fewer pools were found",
    100 * boot["upperBelowZero"], 100 * boot["violations"])
out("    with two introductions than with one, which monotonicity excludes; those resamples are left out of the monotone bounds.")
out("  Reading: even under monotonicity the data do not establish the sign. What they exclude, with this caution, is a large positive effect:")
out("  a rise of persistence by more than about %.0f points among the 'either way' pools.", 100 * boot["monotone"][1])

# ----------------------------------------------------------------------------------------------------------------------
rule("6. Pools the flood actually reached")
reached = [r for r in pools if r["reached"]]
missed = [r for r in pools if not r["reached"]]
out("  The article states that the flood inundated 86 of the 90 experimental pools. In the data %d pools have a flood height at or below", len(reached))
out("  the peak of 3.05 m; %d do not: %s.", len(missed), "; ".join("pool %s (assigned %d x %s fragments, day 42 %s, day 56 %s)" % (
    r["pool_id"], r["assigned"], r["fragments_per_event"], "found" if r["s"] else "not found", "found" if r["y"] else "not found") for r in missed))
flooded = {z: cells([r for r in reached if r["before_flood"] == z]) for z in (1, 2)}
for z, name in ((1, "one introduction"), (2, "two introductions")):
    c = flooded[z]
    out("    reached by the flood, %-17s  %2d pools, found before %2d, of those still found %d (%s)", name + ":", sum(c), c[0] + c[1], c[0], pct(F(c[0], c[0] + c[1])))
fl_lo, fl_hi = newcombe(flooded[1][0], flooded[1][0] + flooded[1][1], flooded[2][0], flooded[2][0] + flooded[2][1])
out("    difference %s (95%% interval %+.1f to %+.1f; Fisher p = %.3f): the naive comparison hardly changes.",
    points(F(flooded[2][0], flooded[2][0] + flooded[2][1]) - F(flooded[1][0], flooded[1][0] + flooded[1][1])), 100 * fl_lo, 100 * fl_hi,
    fisher(flooded[1][0], flooded[1][0] + flooded[1][1], flooded[2][0], flooded[2][0] + flooded[2][1]))
kept_reached = sum(1 for r in reached if r["s"] and r["y"])
occ_reached = sum(1 for r in reached if r["s"])
kept_missed = sum(1 for r in missed if r["s"] and r["y"])
occ_missed = sum(1 for r in missed if r["s"])
lost_all = sum(1 for r in pools if r["s"] and not r["y"])
out("  Pools found on day 42 and still found on day 56: reached by the flood %d of %d (%s); not reached %d of %d.",
    kept_reached, occ_reached, pct(F(kept_reached, occ_reached)), kept_missed, occ_missed)
assert (kept_reached, occ_reached, kept_missed, occ_missed) == (9, 57, 0, 3)
out("    The comparison value supplied with the task (0 of 3 against 9 of 57) is confirmed. Fisher p = %.3f; with 0 of %d the exact 95%% interval",
    fisher(kept_missed, occ_missed, kept_reached, occ_reached), occ_missed)
out("    for the share kept runs from 0 to %s.", pct(clopper_upper(occ_missed)))
out("  Consequences for attributing the losses to the flood:")
out("    - %d of the %d pools that lost their record between day 42 and day 56 were not reached by the flood (%s).", occ_missed - kept_missed, lost_all, pct(F(occ_missed - kept_missed, lost_all)))
out("      At least these losses have another cause, or 'not found' is not 'gone' (%d of them were found again later).",
    sum(1 for r in missed if r["s"] and not r["y"] and (r["present_day_70"] == "1" or r["present_day_84"] == "1")))
out("    - The only comparison within the experiment, reached against not reached, does not show more losses in flooded pools; with three")
out("      pools it cannot show much in either direction.")
out("    - The before/after contrast measures everything that happened between day 42 and day 56: the flood, two more weeks, and any")
out("      difference in how well plants could be seen. Calling all %d losses 'caused by the flood' assumes that without the flood every", lost_all)
out("      one of these pools would have kept its record. The three unflooded pools did not.")

# ----------------------------------------------------------------------------------------------------------------------
rule("7. What stands in the way of a causal reading")
out("  - Allotment. The article describes how pools were SELECTED (stratified random sampling by flood height and volume). It does not say")
out("    how the nine treatments were allotted to the selected pools. Assumption C is therefore not documented. Section 1 shows no clear")
out("    difference between the two groups before their treatments diverged; armstrong_trajectories_output.txt shows one between the")
out("    pools assigned two and three introductions on day 14, when both had received the same.")
out("  - Interference. A flood moves plant fragments. If fragments washed from one pool into another, assumption N fails. Two pools were")
out("    found on day 56 after not being found on day 42, with no introduction in between; pool positions are not in the archive.")
out("  - Detection. 'Found' is a record at a survey, not presence. A plant missed on day 42 or day 56 moves a pool between the rows of")
out("    section 1; monotonicity in particular is a statement about plants, and is tested here on records.")
out("  - Timing. That the survey of day 56 preceded the third introduction is inferred from the data, not stated in the article.")
out("  - Two introductions also mean younger plants: fragments of day 28 had 24 days before the flood, those of day 0 had 52.")
out("    'Number of introductions' and 'age of the youngest plants' cannot be separated in this design.")

out()
out("Summary")
out("  - Among pools found before the flood, %d of %d (one introduction) and %d of %d (two) were still found after it. This comparison", BOTH[1], S[1], BOTH[2], S[2])
out("    selects pools by a result of the treatment and has no causal reading by itself.")
out("  - The effect among pools that would have been colonised either way is not determined: %s to %s without further assumptions,", points(low0), points(high0))
out("    %s to %s if a second introduction never prevents colonisation; with sampling uncertainty the second range also includes zero.", points(low1), points(high1))
out("  - Comparisons of all pools need no such assumption: after the flood hydrilla was found in %d of %d and %d of %d pools (%s, interval", Y[1], N[1], Y[2], N[2], points(F(Y[2], N[2]) - F(Y[1], N[1])))
out("    %+.1f to %+.1f). None of these numbers supports the prediction that more introductions protect against loss in a flood, and none", 100 * estimates["2"]["low"], 100 * estimates["2"]["high"])
out("    refutes it.")

if any(a.startswith("--values=") for a in sys.argv[1:]):
    payload = {
        "arms": {str(z): {"pools": N[z], "foundBefore": S[z], "foundAfter": Y[z], "foundBoth": BOTH[z], "cells": list(CELLS[z])} for z in (1, 2)},
        "estimates": estimates,
        "population": POP, "observed": {"before1": S1, "before2": S2, "both1": B1, "both2": B2},
        "counterexample": {"strata": strata, "scenarios": {k: {"either1": v["either1"], "either2": v["either2"], "only1": v["only1"], "only2": v["only2"], "effect": float(v["effect"])} for k, v in scenarios.items()}},
        "bounds": {"none": [str(low0), str(high0), float(low0), float(high0)], "monotone": [str(low1), str(high1), float(low1), float(high1)],
                   "monotoneRanked": [str(ranked_low), str(high1), float(ranked_low), float(high1)], "combinations": count,
                   "byOnlyOne": [{"onlyOne": k, "low": float(v[0]), "high": float(v[1])} for k, v in sorted(by_only_one.items())],
                   "signThresholdPools": threshold, "signThresholdShare": float(j1 - j2)},
        "bootstrap": {"seed": SEED, "resamples": RESAMPLES, "naive": list(boot["naive"]), "foundBoth": list(boot["q3"]), "none": list(boot["none"]), "monotone": list(boot["monotone"]),
                      "upperBelowZero": boot["upperBelowZero"], "monotonicityContradicted": boot["violations"]},
        "flood": {"reached": len(reached), "notReached": [r["pool_id"] for r in missed], "keptReached": [kept_reached, occ_reached], "keptNotReached": [kept_missed, occ_missed],
                  "lost": lost_all, "lostNotReached": occ_missed - kept_missed,
                  "reachedOnly": {str(z): {"foundBefore": flooded[z][0] + flooded[z][1], "foundBoth": flooded[z][0]} for z in (1, 2)}},
    }
    target = next(a for a in sys.argv[1:] if a.startswith("--values=")).split("=", 1)[1]
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=1)
        handle.write("\n")
    out()
    out("Values written to %s", target)
