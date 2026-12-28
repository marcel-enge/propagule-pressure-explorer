#!/usr/bin/env python3
"""
Own check for Drake et al. (2005): does the published rank correlation between
immigration rate and persistence (Kendall's tau = 0.28) fit the significance
level printed beside it (p < 0.0001)?

Why this check exists
    The correlation is the article's first test of its second hypothesis. The
    article gives the coefficient to two decimals and the p-value as a bound,
    and it does not say which variant of the coefficient or of the test was
    used. The design fixes almost everything else: how many populations had
    which immigration rate, and that 12 of 112 died out. So the question can
    be answered exactly, without the data, for every way in which the twelve
    extinctions can have been spread over the rates.

What it does
    1. Rebuilds the eleven immigration rates and their frequencies from the
       design, as exact quotients of animals per event and days between events.
    2. Lists every spread of the 12 extinctions over the 11 rates whose
       tau-b, corrected for ties, rounds to 0.28.
    3. Gives the exact permutation probability of each possible value, when
       the 112 outcomes are shuffled freely.
    4. Gives the usual large-sample tests, with and without corrections.
    5. Does the same for other coefficients that a program may print as
       'Kendall's tau' and for other readings of the test.
    6. Examines the blocked arrangement the article mentions: shuffling within
       blocks, for every way the 12 extinctions can fall into seven blocks.
    7. Uses a second published number, p = 0.009 for immigration rate in the
       logistic regression, to see which spreads fit both.
    8. Writes example spreads and the exact tail probabilities for the
       application (with --values=FILE).

What it does not do
    It does not use data of the experiment: none could be obtained. It cannot
    tell which program or option produced the published numbers. Nothing here
    shows an error in the article; the result is a list of readings under
    which the two published numbers fit each other, and of readings under
    which they do not.

Sources (Drake, Baggenstos & Lodge 2005, Biology Letters 1:480-483,
https://doi.org/10.1098/rsbl.2005.0375)
    2(a): seven replicate populations for each of 4 x 4 combinations of
    inoculum size (2, 4, 6, 8 animals) and introduction frequency (every 2, 4,
    6, 8 days), 'in a blocked arrangement', 112 populations.
    2(b)(ii): persistence = extant at the end; immigration rate tested first
    with Kendall's tau, then logistic regression.
    3(b): 12 of 112 populations went extinct; tau = 0.28, p < 0.0001;
    logistic regression p = 0.009 for immigration rate.

Usage
    python3 analysis/drake_kendall_check.py [--values=FILE.json]

Requirements: Python 3.9 or later, standard library only. Runs in about
ten seconds.
"""

import json
import math
import sys
from fractions import Fraction as F
from math import comb, erfc, sqrt

# ----------------------------------------------------------------------------------------------------------------------
# The design, as the article gives it
# ----------------------------------------------------------------------------------------------------------------------
SIZES = (2, 4, 6, 8)        # animals per introduction event
INTERVALS = (2, 4, 6, 8)    # days between two events
REPLICATES = 7              # populations per combination
POPULATIONS = 112
EXTINCT = 12
PUBLISHED_TAU = F(28, 100)                       # printed to two decimals
TAU_LOW, TAU_HIGH = F(275, 1000), F(285, 1000)   # every value in [0.275, 0.285) is printed as 0.28
PUBLISHED_P_BOUND = F(1, 10000)                  # 'p < 0.0001'
LOGISTIC_P_LOW, LOGISTIC_P_HIGH = 0.0085, 0.0095  # 'p = 0.009' to three decimals


def out(text="", *args):
    print(text % args if args else text)


def rule(title):
    out()
    out(title)
    out("-" * len(title))


def p_text(p):
    p = float(p)
    return "%.6f" % p if p >= 1e-4 else "%.3e" % p


def normal_two_sided(z):
    return erfc(abs(z) / sqrt(2.0))


def chi2_1_upper(x):
    return erfc(sqrt(max(x, 0.0) / 2.0))


# ----------------------------------------------------------------------------------------------------------------------
# 1. Rates and their frequencies
# ----------------------------------------------------------------------------------------------------------------------
rule("1. The eleven immigration rates (animals per day = animals per event / days between events)")
combos = [(size, interval, F(size, interval)) for size in SIZES for interval in INTERVALS]
rates = sorted({rate for _, _, rate in combos})
combos_at = {rate: [(s, d) for s, d, r in combos if r == rate] for rate in rates}
m = [REPLICATES * len(combos_at[rate]) for rate in rates]          # populations at each rate
assert len(rates) == 11 and sum(m) == POPULATIONS
out("  rate (per day)   combinations (animals / days)            populations")
for rate, count in zip(rates, m):
    out("  %-15s  %-38s %3d", "%s = %.4f" % (rate, float(rate)), ", ".join("%d/%d" % c for c in combos_at[rate]), count)
out("  Distinct rates: %d. Populations: %d. The rate 1 per day is reached by four combinations, 1/2 and 2 by two each.", len(rates), sum(m))

# Kendall's S for a binary outcome: every pair of one extinct and one surviving population counts +1 if the
# extinct one had the lower rate, -1 if it had the higher rate, 0 if the rates are equal. Summed over the pairs this is
#   S = sum_i e_i * (populations at higher rates - populations at lower rates),
# because the products e_i * e_j cancel. The weights are multiples of seven.
below = [sum(m[:i]) for i in range(11)]
above = [sum(m[i + 1:]) for i in range(11)]
weight = [above[i] - below[i] for i in range(11)]
score = [w // REPLICATES for w in weight]            # S = 7 * sum(e_i * score_i)
assert all(w % REPLICATES == 0 for w in weight)
out("  Weight of one extinction at each rate, in units of 7 (S = 7 x the sum of these over the 12 extinctions):")
out("    %s", "  ".join("%s:%+d" % (r, c) for r, c in zip(rates, score)))

n = POPULATIONS
pairs_all = comb(n, 2)
ties_rate = sum(comb(t, 2) for t in m)
ties_outcome = comb(EXTINCT, 2) + comb(n - EXTINCT, 2)
denominator_squared = (pairs_all - ties_rate) * (pairs_all - ties_outcome)
denominator = sqrt(denominator_squared)
out("  Pairs: %d. Tied on rate: %d. Tied on outcome: %d. tau-b = S / sqrt(%d x %d) = S / %.6f.",
    pairs_all, ties_rate, ties_outcome, pairs_all - ties_rate, pairs_all - ties_outcome, denominator)
S_MAX_UNITS = sum(sorted(sum(([c] * k for c, k in zip(score, m)), []), reverse=True)[:EXTINCT])
out("  Largest possible S: 7 x %d = %d (all twelve extinctions at the lowest rates), tau-b = %.6f.", S_MAX_UNITS, 7 * S_MAX_UNITS, 7 * S_MAX_UNITS / denominator)


def tau_b(units):
    return 7 * units / denominator


def in_rounding_interval(units, scale):
    """True if 7 * units / scale lies in [0.275, 0.285); exact for rational scales, squared comparison otherwise."""
    return TAU_LOW <= F(7 * units) / scale < TAU_HIGH


def rounds_to_published_tau_b(units):
    # 0.275 <= 7u / sqrt(D) < 0.285, compared after squaring so that no rounding of the root can matter
    if units <= 0:
        return False
    square = F((7 * units) ** 2, denominator_squared)
    return TAU_LOW ** 2 <= square < TAU_HIGH ** 2


# ----------------------------------------------------------------------------------------------------------------------
# 2. Every spread of the extinctions whose tau-b is printed as 0.28
# ----------------------------------------------------------------------------------------------------------------------
rule("2. Spreads of the 12 extinctions over the 11 rates whose tau-b rounds to 0.28")


def spreads(total, caps):
    """All tuples e with 0 <= e_i <= caps_i and sum(e) = total."""
    if len(caps) == 1:
        if total <= caps[0]:
            yield (total,)
        return
    rest = sum(caps[1:])
    for first in range(max(0, total - rest), min(caps[0], total) + 1):
        for tail in spreads(total - first, caps[1:]):
            yield (first,) + tail


all_spreads = list(spreads(EXTINCT, m))
units_of = [sum(e * c for e, c in zip(spread, score)) for spread in all_spreads]
out("  All possible spreads: %d. Their S ranges from %d to %d (in units of 7: %d to %d).",
    len(all_spreads), 7 * min(units_of), 7 * max(units_of), min(units_of), max(units_of))
compatible_units = sorted({u for u in units_of if rounds_to_published_tau_b(u)})
compatible = [(spread, u) for spread, u in zip(all_spreads, units_of) if u in compatible_units]
out("  Values of S whose tau-b lies in [0.275, 0.285): %s", ", ".join("%d (= 7 x %d)" % (7 * u, u) for u in compatible_units))
out("  Spreads with one of these values: %d", len(compatible))
for u in compatible_units:
    out("    S = %4d  tau-b = %.6f  spreads: %d", 7 * u, tau_b(u), sum(1 for _, v in compatible if v == u))
neighbours = [compatible_units[0] - 1, compatible_units[-1] + 1]
out("  Just outside: S = %d gives tau-b = %.6f, S = %d gives %.6f.", 7 * neighbours[0], tau_b(neighbours[0]), 7 * neighbours[1], tau_b(neighbours[1]))
lowest_rate_counts = sorted({spread[0] for spread, _ in compatible})
highest_with_extinction = sorted({max(i for i, e in enumerate(spread) if e) for spread, _ in compatible})
out("  Among these spreads the number of extinctions at the lowest rate (1/4 per day) ranges from %d to %d of 7,", lowest_rate_counts[0], lowest_rate_counts[-1])
out("  and the highest rate at which a population died out ranges from %s to %s per day.", rates[highest_with_extinction[0]], rates[highest_with_extinction[-1]])
at_or_below_half = sorted({sum(spread[:3]) for spread, _ in compatible})
out("  Extinctions at rates of at most 1/2 per day (28 populations): between %d and %d of the 12.", at_or_below_half[0], at_or_below_half[-1])

# ----------------------------------------------------------------------------------------------------------------------
# 3. Exact permutation distribution when the 112 outcomes are shuffled freely
# ----------------------------------------------------------------------------------------------------------------------
rule("3. Exact permutation probabilities, outcomes shuffled freely over the 112 populations")


def free_distribution():
    """Number of ways to choose which 12 populations die out, by the value of S in units of 7."""
    table = {(0, 0): 1}
    for count, c in zip(m, score):
        new = {}
        for (k, total), ways in table.items():
            for e in range(0, min(count, EXTINCT - k) + 1):
                key = (k + e, total + e * c)
                new[key] = new.get(key, 0) + ways * comb(count, e)
        table = new
    return {total: ways for (k, total), ways in table.items() if k == EXTINCT}


free = free_distribution()
TOTAL_WAYS = comb(POPULATIONS, EXTINCT)
assert sum(free.values()) == TOTAL_WAYS
assert all(free.get(u, 0) == free.get(-u, 0) for u in free), "the distribution must be symmetric about zero"


def free_tail(units):
    """Exact P(S >= 7 * units) as a fraction."""
    return F(sum(w for u, w in free.items() if u >= units), TOTAL_WAYS)


def free_two_sided(units):
    return F(sum(w for u, w in free.items() if abs(u) >= abs(units)), TOTAL_WAYS)


exact_variance_units = F(sum(w * u * u for u, w in free.items()), TOTAL_WAYS)       # the mean is zero by symmetry
out("  Ways to choose 12 of 112: %d. The distribution of S is symmetric about zero, so two-sided = 2 x one-sided.", TOTAL_WAYS)
out("  Exact variance of S: %.4f (standard deviation %.4f).", float(49 * exact_variance_units), sqrt(float(49 * exact_variance_units)))
out()
out("      S   tau-b      one-sided p   two-sided p   printed bound p < 0.0001")
for u in compatible_units:
    one, two = free_tail(u), free_two_sided(u)
    out("  %5d   %.6f   %s      %s      %s", 7 * u, tau_b(u), p_text(one), p_text(two), "met" if two < PUBLISHED_P_BOUND else "not met (two-sided)" + ("" if one < PUBLISHED_P_BOUND else ", not met (one-sided)"))
needed_two = min(u for u in range(0, S_MAX_UNITS + 1) if free_two_sided(u) < PUBLISHED_P_BOUND)
needed_one = min(u for u in range(0, S_MAX_UNITS + 1) if free_tail(u) < PUBLISHED_P_BOUND)
out("  Smallest S with an exact two-sided p below 0.0001: %d (tau-b = %.6f, printed as %.2f); one-sided: %d (tau-b = %.6f, printed as %.2f).",
    7 * needed_two, tau_b(needed_two), tau_b(needed_two), 7 * needed_one, tau_b(needed_one), tau_b(needed_one))
ratio_low = float(free_two_sided(compatible_units[-1]) / PUBLISHED_P_BOUND)
ratio_high = float(free_two_sided(compatible_units[0]) / PUBLISHED_P_BOUND)
out("  The exact two-sided p of the compatible values is %.1f to %.1f times the printed bound.", ratio_low, ratio_high)

# ----------------------------------------------------------------------------------------------------------------------
# 4. The usual large-sample tests
# ----------------------------------------------------------------------------------------------------------------------
rule("4. Large-sample tests of the same coefficient")
t_groups, u_groups = m, [EXTINCT, n - EXTINCT]
v0 = n * (n - 1) * (2 * n + 5)
vt = sum(t * (t - 1) * (2 * t + 5) for t in t_groups)
vu = sum(u * (u - 1) * (2 * u + 5) for u in u_groups)
v1 = F(sum(t * (t - 1) for t in t_groups) * sum(u * (u - 1) for u in u_groups), 2 * n * (n - 1))
v2 = F(sum(t * (t - 1) * (t - 2) for t in t_groups) * sum(u * (u - 1) * (u - 2) for u in u_groups), 9 * n * (n - 1) * (n - 2))
variance_ties = F(v0 - vt - vu, 18) + v1 + v2
variance_no_ties = F(v0, 18)
out("  Variance of S corrected for ties (Kendall's formula): %.4f. It equals the exact permutation variance of section 3: %s.",
    float(variance_ties), "yes" if variance_ties == 49 * exact_variance_units else "NO")
out("  Variance of S if ties are ignored: %.4f (standard deviation %.4f against %.4f).", float(variance_no_ties), sqrt(float(variance_no_ties)), sqrt(float(variance_ties)))
sd_ties = sqrt(float(variance_ties))
sd_tau_no_ties = sqrt(2.0 * (2 * n + 5) / (9.0 * n * (n - 1)))
out()
out("      S   tau-b      (a) ties corrected   (b) as (a), minus 1   (c) as (a), minus 3.5   (d) tau-b / s.e. without ties")
for u in compatible_units:
    s = 7 * u
    za, zb, zc, zd = s / sd_ties, (s - 1) / sd_ties, (s - 3.5) / sd_ties, tau_b(u) / sd_tau_no_ties
    out("  %5d   %.6f   z=%.3f p=%s    z=%.3f p=%s    z=%.3f p=%s     z=%.3f p=%s", s, tau_b(u),
        za, p_text(normal_two_sided(za)), zb, p_text(normal_two_sided(zb)), zc, p_text(normal_two_sided(zc)), zd, p_text(normal_two_sided(zd)))
out("  (a) is what R's cor.test and most programs do when there are ties. (b) subtracts 1 from |S|, the usual continuity correction.")
out("  (c) subtracts half the step of S, which is 7 in this design. (d) divides tau-b by the standard error that holds without ties,")
out("  sqrt(2(2n+5) / (9n(n-1))) = %.6f. With a yes/no outcome almost all pairs are tied (%d of %d), so (d) is not a valid test here;", sd_tau_no_ties, ties_outcome, pairs_all)
out("  it is listed because it is the only large-sample variant under which tau-b = 0.28 falls below 0.0001.")

# ----------------------------------------------------------------------------------------------------------------------
# 5. Other coefficients and readings
# ----------------------------------------------------------------------------------------------------------------------
rule("5. If the printed 0.28 is another coefficient than tau-b")
out("  Programs print several rank coefficients for the same table; which one the article reports is not stated.")
out()
out("  coefficient                         formula            S that prints as 0.28        exact two-sided p (free shuffling)")
n_squared = n * n
candidates = [
    ("tau-b (ties in both variables)", None),
    ("tau-a (no correction)", F(pairs_all)),
    ("Stuart's tau-c (2 x 11 table)", F(n_squared, 4)),
    ("Somers' d, outcome given rate", F(pairs_all - ties_rate)),
    ("Somers' d, rate given outcome", F(pairs_all - ties_outcome)),
]
variant_rows = []
for name, scale in candidates:
    if scale is None:
        units = compatible_units
        formula = "S / %.2f" % denominator
    else:
        units = [u for u in range(1, S_MAX_UNITS + 1) if in_rounding_interval(u, scale)]
        formula = "S / %s" % (scale if scale.denominator == 1 else float(scale))
    if units:
        ps = [free_two_sided(u) for u in units]
        text = "%s to %s" % (p_text(min(ps)), p_text(max(ps))) if len(units) > 1 else p_text(ps[0])
        verdict = "below 0.0001" if max(ps) < PUBLISHED_P_BOUND else ("partly below 0.0001" if min(ps) < PUBLISHED_P_BOUND else "above 0.0001")
        out("  %-34s  %-17s  %-27s  %s  (%s)", name, formula, ", ".join(str(7 * u) for u in units), text, verdict)
        variant_rows.append({"coefficient": name, "S": [7 * u for u in units], "pTwoSidedMin": float(min(ps)), "pTwoSidedMax": float(max(ps)), "verdict": verdict})
    else:
        largest = float(F(7 * S_MAX_UNITS) / scale)
        out("  %-34s  %-17s  none: the largest possible value is %.4f", name, formula, largest)
        variant_rows.append({"coefficient": name, "S": [], "largestPossible": largest, "verdict": "cannot reach 0.28"})

# Goodman and Kruskal's gamma depends on the spread, not only on S
gamma_spreads = []
for spread, u in zip(all_spreads, units_of):
    untied = EXTINCT * (n - EXTINCT) - sum(e * (count - e) for e, count in zip(spread, m))
    if untied > 0 and u > 0 and TAU_LOW <= F(7 * u, untied) < TAU_HIGH:
        gamma_spreads.append(u)
if gamma_spreads:
    ps = [free_two_sided(u) for u in sorted(set(gamma_spreads))]
    out("  %-34s  %-17s  %-27s  %s to %s  (above 0.0001)", "Goodman and Kruskal's gamma", "S / untied pairs",
        "%d to %d (%d spreads)" % (7 * min(gamma_spreads), 7 * max(gamma_spreads), len(gamma_spreads)), p_text(min(ps)), p_text(max(ps)))
    variant_rows.append({"coefficient": "Goodman and Kruskal's gamma", "S": [7 * min(gamma_spreads), 7 * max(gamma_spreads)], "pTwoSidedMin": float(min(ps)), "pTwoSidedMax": float(max(ps)), "verdict": "above 0.0001"})
tau_c_units = [u for u in range(1, S_MAX_UNITS + 1) if in_rounding_interval(u, F(n_squared, 4))]
tau_c_spreads = [(spread, u) for spread, u in zip(all_spreads, units_of) if u in tau_c_units]
out()
out("  Reading: if 0.28 is Stuart's tau-c, S lies between %d and %d (tau-b would be %.3f to %.3f), %d spreads fit, and every",
    7 * tau_c_units[0], 7 * tau_c_units[-1], tau_b(tau_c_units[0]), tau_b(tau_c_units[-1]), len(tau_c_spreads))
out("  exact two-sided p is below 0.0001. tau-a cannot reach 0.28 in this design at all, so the printed value is not tau-a.")
out("  Further readings that cannot be checked without the data: a correlation with the day of extinction instead of the yes/no")
out("  outcome, or one computed over the 16 treatment means (with 16 points, tau = 0.28 has p of about %.2f and cannot be below 0.0001).",
    normal_two_sided(0.28 / sqrt(2.0 * (2 * 16 + 5) / (9.0 * 16 * 15))))

# ----------------------------------------------------------------------------------------------------------------------
# 6. The blocked arrangement
# ----------------------------------------------------------------------------------------------------------------------
rule("6. Shuffling within blocks")
out("  The article says the populations were kept 'in a blocked arrangement' and nothing more. ASSUMPTION for this section: seven")
out("  blocks, each holding one population of each of the 16 combinations. A test that respects such blocks shuffles the outcomes")
out("  within each block only. Its result depends on how the 12 extinctions fall into the blocks, which the article does not report.")
block_scores = [score[rates.index(rate)] for _, _, rate in combos]       # one population per combination in a block


def block_table():
    """ways[k][total]: number of ways to pick k of the 16 populations of a block with the given sum of scores."""
    table = [dict() for _ in range(17)]
    table[0][0] = 1
    for c in block_scores:
        for k in range(15, -1, -1):
            for total, ways in list(table[k].items()):
                table[k + 1][total + c] = table[k + 1].get(total + c, 0) + ways
    return table


BLOCK = block_table()
assert all(sum(BLOCK[k].values()) == comb(16, k) for k in range(17))


def partitions(total, parts, largest):
    if parts == 0:
        if total == 0:
            yield ()
        return
    for first in range(min(total, largest), -1, -1):
        if first * parts < total:
            break
        for tail in partitions(total - first, parts - 1, first):
            yield (first,) + tail


def blocked_distribution(counts):
    dist = {0: 1}
    for k in counts:
        if k == 0:
            continue
        new = {}
        for total, ways in dist.items():
            for add, more in BLOCK[k].items():
                new[total + add] = new.get(total + add, 0) + ways * more
        dist = new
    return dist


def blocked_p(dist, units):
    whole = sum(dist.values())
    if dist.get(units, 0) == 0:
        return None, None            # this value of S cannot occur with this split over the blocks
    return F(sum(w for u, w in dist.items() if u >= units), whole), F(sum(w for u, w in dist.items() if abs(u) >= units), whole)


def split_probability(counts):
    """Probability of this split (as an unordered pattern) if the 12 extinctions fall on the 112 populations at random."""
    arrangements = math.factorial(7)
    for value in set(counts):
        arrangements //= math.factorial(counts.count(value))
    ways = arrangements
    for k in counts:
        ways *= comb(16, k)
    return F(ways, TOTAL_WAYS)


block_splits = list(partitions(EXTINCT, 7, 16))
assert sum(split_probability(c) for c in block_splits) == 1
out("  Ways to split 12 extinctions over seven blocks (order of blocks ignored): %d.", len(block_splits))
block_rows = []
for counts in block_splits:
    dist = blocked_distribution(counts)
    variance = F(sum(w * u * u for u, w in dist.items()), sum(dist.values()))
    row = {"split": counts, "sd": sqrt(float(49 * variance)), "chance": split_probability(counts), "p": {}}
    for u in compatible_units:
        row["p"][u] = blocked_p(dist, u)
    block_rows.append(row)

reference = next(r for r in block_rows if r["split"] == (4, 4, 4, 0, 0, 0, 0))
out()
out("  Comparison value supplied with the task: split 4, 4, 4, 0, 0, 0, 0 and the largest compatible S (%d) should give about 0.00009667.", 7 * compatible_units[-1])
out("    our exact two-sided p: %.10f  (one-sided %.10f)", float(reference["p"][compatible_units[-1]][1]), float(reference["p"][compatible_units[-1]][0]))
out()
out("  Exact two-sided p by split (sorted by the standard deviation of S under within-block shuffling; '-' = this S cannot occur):")
out("  split of the 12 extinctions   s.d. of S   chance of this split   " + "   ".join("S=%d" % (7 * u) for u in compatible_units))
for row in sorted(block_rows, key=lambda r: r["sd"]):
    cells = []
    for u in compatible_units:
        one, two = row["p"][u]
        cells.append("    -    " if two is None else ("%s%s" % (p_text(two), "*" if two < PUBLISHED_P_BOUND else " ")))
    out("  %-27s   %8.2f   %-20s   %s", ", ".join(str(k) for k in row["split"]), row["sd"], "%.6f" % float(row["chance"]) if row["chance"] >= F(1, 10 ** 6) else "%.2e" % float(row["chance"]), "  ".join(cells))
out("  * below the printed bound of 0.0001. 'Chance of this split' is the probability of the pattern if extinction had nothing to do with")
out("  the blocks; it is a yardstick, not a claim about the experiment.")
out()
for u in compatible_units:
    feasible = [r for r in block_rows if r["p"][u][1] is not None]
    below = [r for r in feasible if r["p"][u][1] < PUBLISHED_P_BOUND]
    ps = [r["p"][u][1] for r in feasible]
    out("  S = %d: possible with %d of %d splits; two-sided p from %s to %s; below 0.0001 with %d splits (combined chance of those splits %.4f%%).",
        7 * u, len(feasible), len(block_rows), p_text(min(ps)), p_text(max(ps)), len(below), 100 * float(sum(r["chance"] for r in below)))
most_even = next(r for r in block_rows if r["split"] == (2, 2, 2, 2, 2, 1, 1))
out("  The most even split (2, 2, 2, 2, 2, 1, 1; chance %.4f) gives two-sided p from %s to %s, close to free shuffling.",
    float(most_even["chance"]), p_text(min(v[1] for v in most_even["p"].values())), p_text(max(v[1] for v in most_even["p"].values())))
likely = sorted(block_rows, key=lambda r: -r["chance"])[:5]
out("  The five most likely splits under that yardstick: %s.", "; ".join("%s (%.3f)" % (", ".join(map(str, r["split"])), float(r["chance"])) for r in likely))
bulk, covered = [], F(0)
for r in sorted(block_rows, key=lambda r: -r["chance"]):
    if covered >= F(99, 100):
        break
    bulk.append(r)
    covered += r["chance"]
bulk_p = [v[1] for r in bulk for v in r["p"].values() if v[1] is not None]
out("  Reading: a test within blocks can fall below 0.0001 only if the extinctions were concentrated in few blocks. The %d most likely", len(bulk))
out("  splits, which together have a chance of %.1f%% when blocks play no part, give two-sided p from %s to %s: %s.",
    100 * float(covered), p_text(min(bulk_p)), p_text(max(bulk_p)), "none of them reaches the bound" if min(bulk_p) >= PUBLISHED_P_BOUND else "some of them reach the bound")
BULK = {"splits": len(bulk), "chance": float(covered), "pMin": float(min(bulk_p)), "pMax": float(max(bulk_p))}

# ----------------------------------------------------------------------------------------------------------------------
# 7. A second published number: logistic regression, p = 0.009
# ----------------------------------------------------------------------------------------------------------------------
rule("7. Which spreads also fit the logistic regression (p = 0.009 for immigration rate)?")
x_values = [float(rate) for rate in rates]


def logistic(spread):
    """Persistence (yes/no) on immigration rate: Wald and likelihood-ratio p for the slope. None if no finite estimate."""
    alive = [count - e for count, e in zip(m, spread)]
    b0, b1 = math.log((n - EXTINCT) / EXTINCT), 0.0
    for _ in range(200):
        g0 = g1 = h00 = h01 = h11 = 0.0
        for x, count, y in zip(x_values, m, alive):
            eta = b0 + b1 * x
            p = 1.0 / (1.0 + math.exp(-eta)) if eta > -700 else 0.0
            g0 += y - count * p
            g1 += (y - count * p) * x
            w = count * p * (1.0 - p)
            h00 += w
            h01 += w * x
            h11 += w * x * x
        det = h00 * h11 - h01 * h01
        if det <= 1e-12 or abs(b1) > 60:
            return None
        d0, d1 = (h11 * g0 - h01 * g1) / det, (h00 * g1 - h01 * g0) / det
        b0, b1 = b0 + d0, b1 + d1
        if abs(d0) + abs(d1) < 1e-10:
            break
    else:
        return None
    se = sqrt(h00 / det)

    def loglik(c0, c1):
        total = 0.0
        for x, count, y in zip(x_values, m, alive):
            eta = c0 + c1 * x
            total += y * eta - count * (math.log1p(math.exp(eta)) if eta < 30 else eta)
        return total

    null = loglik(math.log((n - EXTINCT) / EXTINCT), 0.0)
    return {"slope": b1, "wald": normal_two_sided(b1 / se), "lr": chi2_1_upper(2.0 * (loglik(b0, b1) - null))}


def score_test(spread):
    """Score test for the slope (the Cochran-Armitage trend test with the rates as scores)."""
    p = (n - EXTINCT) / n
    mean_x = sum(x * count for x, count in zip(x_values, m)) / n
    u = sum((count - e - count * p) * (x - mean_x) for x, count, e in zip(x_values, m, spread))
    var = p * (1 - p) * sum(count * (x - mean_x) ** 2 for x, count in zip(x_values, m))
    return chi2_1_upper(u * u / var)


def fits_logistic(p):
    return LOGISTIC_P_LOW <= p < LOGISTIC_P_HIGH


def logistic_summary(label, pool):
    fitted, unfitted = [], 0
    for spread, u in pool:
        result = logistic(spread)
        if result is None:
            unfitted += 1
        else:
            result["score"] = score_test(spread)
            fitted.append((spread, u, result))
    out("  %s: %d spreads; a finite estimate exists for %d.", label, len(pool), len(fitted))
    for key, name in (("wald", "Wald test"), ("lr", "likelihood-ratio test"), ("score", "score (trend) test")):
        values = sorted(r[key] for _, _, r in fitted)
        hits = [(spread, u, r) for spread, u, r in fitted if fits_logistic(r[key])]
        out("    %-22s p from %s to %s (median %s); printed as 0.009 for %d spreads", name + ":", p_text(values[0]), p_text(values[-1]), p_text(values[len(values) // 2]), len(hits))
        if hits:
            by_s = {}
            for _, u, _ in hits:
                by_s[u] = by_s.get(u, 0) + 1
            out("      of these by S: %s", ", ".join("S=%d: %d" % (7 * u, k) for u, k in sorted(by_s.items())))
    return fitted


out("  For every compatible spread the logistic regression of persistence on immigration rate (one slope, rate in animals per day)")
out("  is fitted here. The article does not say which test gave p = 0.009, so three are shown. 'Printed as 0.009' means 0.0085 <= p < 0.0095.")
fitted_b = logistic_summary("If 0.28 is tau-b", compatible)
fitted_c = logistic_summary("If 0.28 is Stuart's tau-c", tau_c_spreads)
both_b = [(spread, u, r) for spread, u, r in fitted_b if fits_logistic(r["wald"]) or fits_logistic(r["lr"])]
both_c = [(spread, u, r) for spread, u, r in fitted_c if fits_logistic(r["wald"]) or fits_logistic(r["lr"])]
out("  Spreads that fit the printed tau AND p = 0.009 by the Wald or the likelihood-ratio test: %d under the tau-b reading, %d under the tau-c reading.", len(both_b), len(both_c))
if both_b:
    lowest = sorted({spread[0] for spread, _, _ in both_b})
    low3 = sorted({sum(spread[:3]) for spread, _, _ in both_b})
    top = sorted({max(i for i, e in enumerate(spread) if e) for spread, _, _ in both_b})
    out("  Under the tau-b reading these have %d to %d extinctions at the lowest rate, %d to %d at rates up to 1/2 per day, and their highest", lowest[0], lowest[-1], low3[0], low3[-1])
    out("  rate with an extinction lies between %s and %s per day.", rates[top[0]], rates[top[-1]])
out("  Reading: the logistic p-value does not single out one reading of the coefficient. It narrows the spreads that fit both numbers.")

# ----------------------------------------------------------------------------------------------------------------------
# 8. Examples and summary
# ----------------------------------------------------------------------------------------------------------------------
rule("8. Different spreads, same printed coefficient")


def describe(spread):
    return "  ".join("%s:%d" % (rate, e) for rate, e in zip(rates, spread) if e)


middle = compatible_units[len(compatible_units) // 2]
same_s = [spread for spread, u in compatible if u == middle]
examples = [
    ("as many as possible at the lowest rate", max(same_s, key=lambda s: (s[0], s[1], s[2], -sum(i * e for i, e in enumerate(s))))),
    ("none at the lowest rate", min(same_s, key=lambda s: (s[0], -s[1], -s[2]))),
    ("one extinction at the highest rate", max((s for s in same_s if s[10] >= 1), key=lambda s: (s[0], s[1], s[2]), default=None)),
    ("spread over the most rates", max(same_s, key=lambda s: (sum(1 for e in s if e), s[0]))),
]
examples = [(label, spread) for label, spread in examples if spread is not None]
out("  All of the following give S = %d, tau-b = %.6f (printed 0.28), exact two-sided p = %s under free shuffling:", 7 * middle, tau_b(middle), p_text(free_two_sided(middle)))
for label, spread in examples:
    result = logistic(spread)
    out("    %-40s %s", label + ":", describe(spread))
    out("    %-40s logistic regression: %s", "", "no finite estimate" if result is None else "Wald p = %s, likelihood-ratio p = %s" % (p_text(result["wald"]), p_text(result["lr"])))
out()
out("Summary")
out("  - tau-b = 0.28 corresponds to S = %s; %d spreads of the 12 extinctions give one of these values.", ", ".join(str(7 * u) for u in compatible_units), len(compatible))
out("  - With outcomes shuffled freely, the exact two-sided p of these values is %s to %s: below 0.001, not below 0.0001.",
    p_text(free_two_sided(compatible_units[-1])), p_text(free_two_sided(compatible_units[0])))
out("  - The tie-corrected large-sample test leads to the same reading (p between 0.0005 and 0.0009). The printed bound is reached only")
out("    if ties are ignored in the standard error, if the printed coefficient is Stuart's tau-c, or if the test shuffled within blocks")
out("    AND the extinctions sat in few blocks.")
out("  - Which of these applies cannot be decided from the article. No error of the authors is shown. In every reading the association")
out("    is positive and clearly distinguishable from zero; what differs is only whether the printed bound p < 0.0001 is reached.")

if any(a.startswith("--values=") for a in sys.argv[1:]):
    target = next(a for a in sys.argv[1:] if a.startswith("--values=")).split("=", 1)[1]
    tails = [float(free_two_sided(u)) for u in range(0, S_MAX_UNITS + 1)]
    payload = {
        "rates": [{"rate": str(rate), "perDay": float(rate), "populations": count, "combinations": ["%d/%d" % c for c in combos_at[rate]], "score": c7}
                  for rate, count, c7 in zip(rates, m, score)],
        "populations": POPULATIONS, "extinct": EXTINCT, "step": 7,
        "denominatorSquared": denominator_squared,
        "published": {"tau": "0.28", "pBound": "0.0001", "logisticP": "0.009"},
        "compatible": [{"S": 7 * u, "tauB": tau_b(u), "spreads": sum(1 for _, v in compatible if v == u),
                        "pOneSided": float(free_tail(u)), "pTwoSided": float(free_two_sided(u)),
                        "pTwoSidedExact": "%d/%d" % (free_two_sided(u).numerator, free_two_sided(u).denominator)} for u in compatible_units],
        "compatibleSpreads": len(compatible), "allSpreads": len(all_spreads),
        "twoSidedTailByUnits": tails,
        "neededForBound": {"twoSided": {"S": 7 * needed_two, "tauB": tau_b(needed_two)}, "oneSided": {"S": 7 * needed_one, "tauB": tau_b(needed_one)}},
        "largeSample": [{"S": 7 * u, "tiesCorrected": normal_two_sided(7 * u / sd_ties), "minusOne": normal_two_sided((7 * u - 1) / sd_ties),
                         "minusHalfStep": normal_two_sided((7 * u - 3.5) / sd_ties), "ignoringTies": normal_two_sided(tau_b(u) / sd_tau_no_ties)} for u in compatible_units],
        "variants": variant_rows,
        "blocks": {"assumption": "seven blocks, one population of each of the 16 combinations per block", "splits": len(block_splits),
                   "reference": {"split": [4, 4, 4, 0, 0, 0, 0], "S": 7 * compatible_units[-1], "pTwoSided": float(reference["p"][compatible_units[-1]][1])},
                   "likelySplits": BULK,
                   "belowBound": {str(7 * u): {"splits": sum(1 for r in block_rows if r["p"][u][1] is not None and r["p"][u][1] < PUBLISHED_P_BOUND),
                                               "possible": sum(1 for r in block_rows if r["p"][u][1] is not None),
                                               "chance": float(sum(r["chance"] for r in block_rows if r["p"][u][1] is not None and r["p"][u][1] < PUBLISHED_P_BOUND))} for u in compatible_units},
                   "bySplit": [{"split": list(r["split"]), "chance": float(r["chance"]),
                                "pTwoSided": {str(7 * u): (None if r["p"][u][1] is None else float(r["p"][u][1])) for u in compatible_units}} for r in block_rows]},
        "logistic": {"tauB": {"spreads": len(compatible), "fitted": len(fitted_b),
                              "wald009": sum(1 for _, _, r in fitted_b if fits_logistic(r["wald"])), "lr009": sum(1 for _, _, r in fitted_b if fits_logistic(r["lr"])),
                              "score009": sum(1 for _, _, r in fitted_b if fits_logistic(r["score"])), "waldOrLr009": len(both_b)},
                     "tauC": {"spreads": len(tau_c_spreads), "fitted": len(fitted_c),
                              "wald009": sum(1 for _, _, r in fitted_c if fits_logistic(r["wald"])), "lr009": sum(1 for _, _, r in fitted_c if fits_logistic(r["lr"])),
                              "score009": sum(1 for _, _, r in fitted_c if fits_logistic(r["score"])), "waldOrLr009": len(both_c)}},
        "examples": [{"label": label, "extinct": list(spread), "S": 7 * middle} for label, spread in examples],
    }
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=1)
        handle.write("\n")
    out()
    out("Values written to %s", target)
