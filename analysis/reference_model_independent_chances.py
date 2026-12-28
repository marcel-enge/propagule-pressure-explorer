#!/usr/bin/env python3
"""Own check: could more chances alone explain more success? A reference model for Armstrong et al. (2027).

The simplest account of why more propagules mean more success needs no biology beyond chance. If every
propagule has the same probability p of founding a population, and propagules do not affect one another,
then at least one of N succeeds with probability

    P(N) = 1 - (1 - p)^N                       (the 'independence model' of Leung, Drake & Lodge 2004)

and, for several introduction events j with N_j propagules each and probabilities p_j,

    P = 1 - prod_j (1 - p_j)^(N_j)             (Blackburn, Cassey & Duncan 2020, Eq. 3).

This is the case c_j = 1 for every event in Wonham et al. (2013), Eq. 2 (p. 1698).

None of the three studies of this repository fits this model. This script fits it to the one data set that
allows it, the pools of Armstrong et al. before the flood, and asks how far agreement or disagreement
with the curve can be taken.

Sections
  1. The model and where it comes from
  2. The counts (article and archive)
  3. The illustration with one introduction: calibrated at four fragments
  4. One probability for all three group sizes: estimate, interval, fit
  5. What ten pools per group can and cannot tell apart
  6. The same model at every survey before the flood, with 30 pools per group size
  7. Two introductions: equal totals, and the second event on its own
  8. Three ways of bending the curve, and why the curve alone cannot choose between them
  9. Fragment or event: what the second introduction decides
 10. What agreement with the reference model would and would not show
 11. The other two studies

Sections 3 to 9 are our own calculations. Counts labelled 'article' are those of Figure 3 of the article;
counts labelled 'archive' are ours from the authors' archived data (doi:10.5281/zenodo.21266684, CC BY 4.0),
read from data/armstrong_pools.csv, the extract of that archive in this repository.

Usage
    python3 analysis/reference_model_independent_chances.py [--values=FILE.json]

Requirements: Python 3.9 or later, standard library only. About twenty seconds.
"""
import csv
import json
import sys
from itertools import product
from math import comb, exp, lgamma, log
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SIZES = (4, 8, 16)
CHI2_1 = 3.841458820694124          # 95% point of chi-squared with one degree of freedom
kept = {}


def out(text=""):
    print(text)


def rule(title):
    out()
    out(title)
    out("-" * len(title))


def loglik_binomial(k, n, prob):
    """Log-likelihood of k successes in n trials, without the constant term."""
    prob = min(max(prob, 1e-12), 1 - 1e-12)
    return k * log(prob) + (n - k) * log(1 - prob)


def golden(function, low, high, tolerance=1e-12):
    """Maximum of a function with one peak on [low, high]."""
    ratio = (5 ** 0.5 - 1) / 2
    a, b = low, high
    c, d = b - ratio * (b - a), a + ratio * (b - a)
    fc, fd = function(c), function(d)
    while b - a > tolerance:
        if fc < fd:
            a, c, fc = c, d, fd
            d = a + ratio * (b - a)
            fd = function(d)
        else:
            b, d, fd = d, c, fc
            c = b - ratio * (b - a)
            fc = function(c)
    x = (a + b) / 2
    return x, function(x)


def grid2(function, bounds, steps=41, rounds=7):
    """Maximum of a function of two parameters by repeated refinement of a grid."""
    (a0, a1), (b0, b1) = bounds
    best = None
    for _ in range(rounds):
        for i in range(steps):
            for j in range(steps):
                x = a0 + (a1 - a0) * i / (steps - 1)
                y = b0 + (b1 - b0) * j / (steps - 1)
                value = function(x, y)
                if best is None or value > best[0]:
                    best = (value, x, y)
        wa, wb = (a1 - a0) / (steps - 1) * 2, (b1 - b0) / (steps - 1) * 2
        a0, a1 = max(bounds[0][0], best[1] - wa), min(bounds[0][1], best[1] + wa)
        b0, b1 = max(bounds[1][0], best[2] - wb), min(bounds[1][1], best[2] + wb)
    return best


def root(function, low, high):
    """Zero of a monotone function on [low, high] by bisection."""
    flow = function(low)
    for _ in range(200):
        mid = (low + high) / 2
        if (function(mid) > 0) == (flow > 0):
            low = mid
        else:
            high = mid
    return (low + high) / 2


def independence(p, n):
    return 1 - (1 - p) ** n


def fit_independence(groups):
    """groups: list of (N, k, n). Returns estimate, log-likelihood and the 95% profile-likelihood interval of p."""
    def ll(p):
        return sum(loglik_binomial(k, n, independence(p, size)) for size, k, n in groups)
    p_hat, top = golden(ll, 1e-9, 1 - 1e-9)
    low = root(lambda p: ll(p) - (top - CHI2_1 / 2), 1e-9, p_hat) if ll(1e-9) < top - CHI2_1 / 2 else 0.0
    high = root(lambda p: ll(p) - (top - CHI2_1 / 2), p_hat, 1 - 1e-9) if ll(1 - 1e-9) < top - CHI2_1 / 2 else 1.0
    return p_hat, top, low, high


def saturated(groups):
    return sum(loglik_binomial(k, n, k / n) for _, k, n in groups)


def exact_fit_test(groups, p_hat):
    """Probability, under the fitted model, of a table that fits no better than the observed one.

    Every possible table of counts is enumerated; for each the model is fitted again and its
    deviance compared with the observed deviance (an exact parametric test of fit)."""
    observed = 2 * (saturated(groups) - sum(loglik_binomial(k, n, independence(p_hat, size)) for size, k, n in groups))
    probs = [independence(p_hat, size) for size, _, _ in groups]
    total = 0.0
    for counts in product(*[range(n + 1) for _, _, n in groups]):
        weight = 1.0
        for count, prob, (_, _, n) in zip(counts, probs, groups):
            weight *= comb(n, count) * prob ** count * (1 - prob) ** (n - count)
        if weight < 1e-14:
            continue
        table = [(size, count, n) for count, (size, _, n) in zip(counts, groups)]
        refit, top, _, _ = fit_independence_fast(table)
        deviance = 2 * (saturated(table) - top)
        if deviance >= observed - 1e-9:
            total += weight
    return observed, total


def fit_independence_fast(groups):
    def ll(p):
        return sum(loglik_binomial(k, n, independence(p, size)) for size, k, n in groups)
    if all(k == 0 for _, k, _ in groups):
        return 0.0, 0.0, 0.0, 0.0
    if all(k == n for _, k, n in groups):
        return 1.0, 0.0, 1.0, 1.0
    p_hat, top = golden(ll, 1e-9, 1 - 1e-9, tolerance=1e-7)
    return p_hat, top, None, None


# ---------------------------------------------------------------------------------------------
# data
# ---------------------------------------------------------------------------------------------
rows = list(csv.DictReader((ROOT / "data" / "armstrong_pools.csv").open(encoding="utf-8")))
pools = [{"assigned": int(r["introductions_assigned"]), "fragments": int(r["fragments_per_event"]),
          "marks": [r[f"present_day_{day}"] for day in (14, 28, 42, 56, 70, 84)]} for r in rows]
assert len(pools) == 90


def count(selector, survey):
    group = [p for p in pools if selector(p) and p["marks"][survey] in "01" and p["marks"][survey] != ""]
    return sum(p["marks"][survey] == "1" for p in group), len(group)


ARTICLE_ONE = {4: (4, 10), 8: (6, 10), 16: (9, 10)}            # Figure 3, before the flood, one introduction
ARTICLE_TWO = {4: (14, 20), 8: (13, 20), 16: (16, 20)}         # Figure 3, before the flood, two introductions
ARCHIVE_ONE = {size: count(lambda p, size=size: p["assigned"] == 1 and p["fragments"] == size, 2) for size in SIZES}
ARCHIVE_TWO = {size: count(lambda p, size=size: p["assigned"] >= 2 and p["fragments"] == size, 2) for size in SIZES}

out("Own check: could more chances alone explain more success? A reference model for the pools of Armstrong et al. (2027)")

rule("1. The model and where it comes from")
out("  Independence model: each propagule founds a population with the same probability p, whatever the others do.")
out("  One event of N propagules: P(N) = 1 - (1 - p)^N = 1 - exp(-a N) with a = -ln(1 - p).")
out("    Leung, Drake & Lodge (2004), Ecology 85: 1651-1660, Methods; they add a shape parameter c,")
out("    P(N) = 1 - exp(-(a N)^c), to describe an Allee effect (c > 1).")
out("  Several events: P = 1 - prod_j (1 - p_j)^(N_j), events treated as independent.")
out("    Wonham, Byers, Grosholz & Leung (2013), Ecological Applications 23: 1691-1706, Eq. 2 (p. 1698) with c_j = 1 for every event.")
out("    Blackburn, Cassey & Duncan (2020), Biological Invasions 22: 1221-1233, Equation 3, who call the number of")
out("    species introduced ('colonization pressure') a second null model beside propagule pressure.")
out("  Unequal sites: p drawn from a beta distribution, P(N) = 1 - E[(1 - p)^N] (Duncan et al. 2014, Methods in")
out("    Ecology and Evolution 5: 1255-1263, Eqs. 9-10). The chance of no success is B(a, b + N) / B(a, b). See also Blackburn, Lockwood & Cassey (2015).")
out("  The model predicts a curve that rises steeply and flattens towards 1. It contains no time, no disturbance and no")
out("  statement about what counts as success.")

rule("2. The counts (article and archive)")
out("  Pools with hydrilla at the last survey before the flood (day 42), by fragments per event (4, 8, 16):")
out(f"    one introduction (day 0):          article {', '.join(f'{k} of {n}' for k, n in ARTICLE_ONE.values())};  archive {', '.join(f'{k} of {n}' for k, n in ARCHIVE_ONE.values())}")
out(f"    two introductions (days 0 and 28): article {', '.join(f'{k} of {n}' for k, n in ARTICLE_TWO.values())};  archive {', '.join(f'{k} of {n}' for k, n in ARCHIVE_TWO.values())}")
kept["article_one"] = {str(size): list(ARTICLE_ONE[size]) for size in SIZES}
kept["article_two"] = {str(size): list(ARTICLE_TWO[size]) for size in SIZES}
kept["archive_one"] = {str(size): list(ARCHIVE_ONE[size]) for size in SIZES}
kept["archive_two"] = {str(size): list(ARCHIVE_TWO[size]) for size in SIZES}

rule("3. The illustration with one introduction: calibrated at four fragments")
p4 = 1 - (1 - 0.4) ** (1 / 4)
out(f"  Calibrated so that 4 fragments give 4 of 10: (1 - p)^4 = 0.6, p = {p4:.6f} per fragment.")
out("  Predicted from P(N) = 1 - (1 - P(4))^(N/4), against the counts:")
for size in SIZES:
    predicted = 1 - 0.6 ** (size / 4)
    out(f"    {size:>2} fragments: predicted {100 * predicted:.2f}%; article {100 * ARTICLE_ONE[size][0] / ARTICLE_ONE[size][1]:.0f}%; archive {100 * ARCHIVE_ONE[size][0] / ARCHIVE_ONE[size][1]:.0f}%")
kept["calibrated_p"] = p4
kept["calibrated_prediction"] = {str(size): 1 - 0.6 ** (size / 4) for size in SIZES}
out("  A calibration on one group uses that group's count as if it were known exactly. Section 4 uses all three.")

rule("4. One probability for all three group sizes: estimate, interval, fit")
fit_ps = {}
for source, table in (("article", ARTICLE_ONE), ("archive", ARCHIVE_ONE)):
    groups = [(size, *table[size]) for size in SIZES]
    p_hat, top, low, high = fit_independence(groups)
    deviance, p_fit = exact_fit_test(groups, p_hat)
    out(f"  {source}: p = {p_hat:.5f} per fragment (95% profile-likelihood interval {low:.5f} to {high:.5f})")
    out("    group size | observed | fitted probability | fitted with p at the two ends of its interval")
    for size, k, n in groups:
        out(f"      {size:>2} | {k} of {n} | {100 * independence(p_hat, size):5.1f}% | {100 * independence(low, size):5.1f}% to {100 * independence(high, size):5.1f}%")
    out(f"    deviance against the three observed shares: {deviance:.4f} (2 degrees of freedom)")
    out(f"    exact test of fit (all 1,331 possible tables, model refitted to each): p = {p_fit:.4f}")
    kept[f"{source}_p"] = p_hat
    kept[f"{source}_p_low"] = low
    kept[f"{source}_p_high"] = high
    kept[f"{source}_deviance"] = deviance
    kept[f"{source}_fit_p"] = p_fit
    fit_ps[source] = p_fit
    kept[f"{source}_fitted"] = {str(size): independence(p_hat, size) for size in SIZES}
    # prediction interval for a new group of ten pools at each size, at the estimate
    out("    a new group of ten pools at the estimate would show (central 95% range of the count):")
    for size in SIZES:
        prob = independence(p_hat, size)
        cumulative, lo_count, hi_count = 0.0, None, None
        for c in range(11):
            cumulative += comb(10, c) * prob ** c * (1 - prob) ** (10 - c)
            if lo_count is None and cumulative >= 0.025:
                lo_count = c
            if hi_count is None and cumulative >= 0.975:
                hi_count = c
        out(f"      {size:>2} fragments: {lo_count} to {hi_count} of 10")
if all(value > 0.05 for value in fit_ps.values()):
    out(f"  Neither set of counts speaks against one probability per fragment (exact p = {fit_ps['article']:.2f} and {fit_ps['archive']:.2f}).")
else:
    out(f"  Exact tests of fit: article p = {fit_ps['article']:.4f}, archive p = {fit_ps['archive']:.4f}.")
out("  The two sources differ in one count (sixteen fragments: 9 of 10 in the article, 7 of 10 in the archive); that one")
out(f"  count moves the estimate of p from {kept['article_p']:.3f} to {kept['archive_p']:.3f}.")

rule("5. What ten pools per group can and cannot tell apart")
out("  The same exact test, applied to three other descriptions of the archive's counts:")
groups = [(size, *ARCHIVE_ONE[size]) for size in SIZES]
total_k, total_n = sum(k for _, k, _ in groups), sum(n for _, _, n in groups)
flat = total_k / total_n
flat_ll = sum(loglik_binomial(k, n, flat) for _, k, n in groups)
flat_deviance = 2 * (saturated(groups) - flat_ll)
# exact test for the flat model: enumerate tables under the common share, refit the common share
flat_p = 0.0
for counts in product(range(11), repeat=3):
    weight = 1.0
    for c in counts:
        weight *= comb(10, c) * flat ** c * (1 - flat) ** (10 - c)
    share = sum(counts) / 30
    table = [(size, c, 10) for size, c in zip(SIZES, counts)]
    deviance = 2 * (saturated(table) - sum(loglik_binomial(c, 10, share) for c in counts))
    if deviance >= flat_deviance - 1e-9:
        flat_p += weight
out(f"    no effect of group size (every pool {100 * flat:.1f}%): deviance {flat_deviance:.4f}, exact p = {flat_p:.4f}")
kept["archive_flat_deviance"] = flat_deviance
kept["archive_flat_fit_p"] = flat_p
article_groups = [(size, *ARTICLE_ONE[size]) for size in SIZES]
a_flat = sum(k for _, k, _ in article_groups) / 30
a_flat_deviance = 2 * (saturated(article_groups) - sum(loglik_binomial(k, n, a_flat) for _, k, n in article_groups))
a_flat_p = 0.0
for counts in product(range(11), repeat=3):
    weight = 1.0
    for c in counts:
        weight *= comb(10, c) * a_flat ** c * (1 - a_flat) ** (10 - c)
    share = sum(counts) / 30
    table = [(size, c, 10) for size, c in zip(SIZES, counts)]
    deviance = 2 * (saturated(table) - sum(loglik_binomial(c, 10, share) for c in counts))
    if deviance >= a_flat_deviance - 1e-9:
        a_flat_p += weight
out(f"    the same for the article's counts (every pool {100 * a_flat:.1f}%): deviance {a_flat_deviance:.4f}, exact p = {a_flat_p:.4f}")
kept["article_flat_deviance"] = a_flat_deviance
kept["article_flat_fit_p"] = a_flat_p
out("  Power of the exact test of fit of the independence model with ten pools per group size (nominal level 5%):")


def rejection_region(level=0.05):
    """Tables for which the exact test of fit of the independence model gives p below the level.

    The p-value of a table is computed at its own estimate, as in section 4."""
    region = set()
    cache = {}
    for counts in product(range(11), repeat=3):
        table = [(size, c, 10) for size, c in zip(SIZES, counts)]
        p_hat, top, _, _ = fit_independence_fast(table)
        deviance = 2 * (saturated(table) - top)
        cache[counts] = (p_hat, deviance)
    # p-value of each table under its own fitted model, using the cached deviances
    ordered = sorted(cache.items(), key=lambda item: -item[1][1])
    for counts, (p_hat, deviance) in cache.items():
        pmf = [[comb(10, c) * prob ** c * (1 - prob) ** (10 - c) for c in range(11)] for prob in (independence(p_hat, size) for size in SIZES)]
        tail = 0.0
        for other, (_, other_deviance) in ordered:
            if other_deviance < deviance - 1e-9:
                break
            tail += pmf[0][other[0]] * pmf[1][other[1]] * pmf[2][other[2]]
        if tail < level:
            region.add(counts)
    return region


region = rejection_region()


def power(probs):
    total = 0.0
    for counts in region:
        weight = 1.0
        for c, prob in zip(counts, probs):
            weight *= comb(10, c) * prob ** c * (1 - prob) ** (10 - c)
        total += weight
    return total


truths = [
    ("the independence model itself, p = 0.12", [independence(0.12, s) for s in SIZES]),
    ("no effect of group size, 60% everywhere", [0.6, 0.6, 0.6]),
    ("a third of the pools unsuitable, p = 0.25 in the others", [(2 / 3) * independence(0.25, s) for s in SIZES]),
    ("Allee effect, shape c = 2, same 40% at four fragments", [1 - exp(-((-log(0.6)) ** (1 / 2) * s / 4) ** 2) for s in SIZES]),
    ("Allee effect, shape c = 3, same 40% at four fragments", [1 - exp(-((-log(0.6)) ** (1 / 3) * s / 4) ** 3) for s in SIZES]),
]
for label, probs in truths:
    out(f"    truth: {label:<56} ({', '.join(f'{100 * q:.0f}%' for q in probs)}): rejected in {100 * power(probs):.1f}% of experiments")
kept["power"] = {label: power(probs) for label, probs in truths}
kept["rejection_region_size"] = len(region)
alternatives = [value for label, value in kept["power"].items() if not label.startswith("the independence model")]
out(f"  Among these alternatives the model is rejected in {100 * min(alternatives):.0f}% to {100 * max(alternatives):.0f}% of experiments of this size.")
if max(alternatives) < 0.5:
    out("  With ten pools per group the test would more often than not miss every one of them. Not rejecting the reference")
    out("  model here is weak support for it.")
else:
    out("  Some of them would usually be noticed with ten pools per group, others not.")

def trend_test(groups):
    """Exact test of a trend in the shares with group size (scores 4, 8, 16), given the total number found.

    Every table with the same margins is enumerated; its weight is the multivariate hypergeometric
    probability; the statistic is the sum of score times count (Cochran-Armitage)."""
    (s1, k1, n1), (s2, k2, n2), (s3, k3, n3) = groups
    total = k1 + k2 + k3
    observed = s1 * k1 + s2 * k2 + s3 * k3
    denominator = comb(n1 + n2 + n3, total)
    tables = []
    for a in range(min(n1, total) + 1):
        for b in range(min(n2, total - a) + 1):
            c = total - a - b
            if 0 <= c <= n3:
                tables.append((s1 * a + s2 * b + s3 * c, comb(n1, a) * comb(n2, b) * comb(n3, c) / denominator))
    mean = sum(t * w for t, w in tables)
    two_sided = sum(w for t, w in tables if abs(t - mean) >= abs(observed - mean) - 1e-9)
    return two_sided


rule("6. The same model at every survey before the flood, with 30 pools per group size")
out("  Up to the survey of day 28 every treated pool had received one introduction, so all 90 pools test the one-event model.")
out("  survey | found by group size (4, 8, 16) | p per fragment (95% interval) | deviance | fitted shares")
for label, survey, selector in (("day 14, all pools", 0, lambda p: True), ("day 28, all pools", 1, lambda p: True), ("day 42, one introduction only", 2, lambda p: p["assigned"] == 1)):
    groups = []
    for size in SIZES:
        k, n = count(lambda p, size=size: selector(p) and p["fragments"] == size, survey)
        groups.append((size, k, n))
    p_hat, top, low, high = fit_independence(groups)
    deviance = 2 * (saturated(groups) - top)
    out(f"    {label:<30} {', '.join(f'{k} of {n}' for _, k, n in groups)} | {p_hat:.4f} ({low:.4f} to {high:.4f}) | {deviance:.3f} | "
        f"{', '.join(f'{100 * independence(p_hat, size):.0f}%' for size in SIZES)}")
    key = label.split(",")[0].replace(" ", "_")
    kept[f"{key}_counts"] = [[k, n] for _, k, n in groups]
    kept[f"{key}_p"] = p_hat
    kept[f"{key}_p_interval"] = [low, high]
    kept[f"{key}_deviance"] = deviance
    share = sum(k for _, k, _ in groups) / sum(n for _, _, n in groups)
    flat_dev = 2 * (saturated(groups) - sum(loglik_binomial(k, n, share) for _, k, n in groups))
    trend = trend_test(groups)
    out(f"        one share for every group size ({100 * share:.1f}%): deviance {flat_dev:.3f}; exact test of a trend with group size: p = {trend:.4f}")
    kept[f"{key}_flat_share"] = share
    kept[f"{key}_flat_deviance"] = flat_dev
    kept[f"{key}_trend_p"] = trend
    if "all pools" in label:
        # the Weibull form of Leung et al.: shape c
        def ll2(alpha, c):
            return sum(loglik_binomial(k, n, 1 - exp(-((alpha * size) ** c))) for size, k, n in groups)
        # profile interval of c
        def profile(c):
            _, value = golden(lambda alpha: ll2(alpha, c), 1e-5, 3.0, tolerance=1e-9)
            return value
        c_hat, top2 = golden(profile, 0.02, 6.0, tolerance=1e-7)
        c_low = root(lambda c: profile(c) - (top2 - CHI2_1 / 2), 0.02, c_hat) if profile(0.02) < top2 - CHI2_1 / 2 else 0.02
        c_high = root(lambda c: profile(c) - (top2 - CHI2_1 / 2), c_hat, 6.0) if profile(6.0) < top2 - CHI2_1 / 2 else 6.0
        at_limit = c_hat < 0.021
        out(f"        shape parameter c of Leung et al. (1 = independent chances): {'at the lower limit of the search, 0.02' if at_limit else f'{c_hat:.3f}'} "
            f"(95% interval {'up' if at_limit else f'{c_low:.3f}'} to {c_high:.3f}); likelihood-ratio statistic against c = 1: {2 * (top2 - top):.3f}")
        kept[f"{key}_shape_c"] = c_hat
        kept[f"{key}_shape_c_interval"] = [c_low, c_high]
        kept[f"{key}_shape_lr"] = 2 * (top2 - top)
CHI2_2 = 5.991464547107979          # 95% point of chi-squared with two degrees of freedom
rejected = [day for day in ("day_14", "day_28") if kept[f"{day}_deviance"] > CHI2_2]
kept["independence_rejected_with_all_pools"] = rejected
out(f"  Deviance of the reference model with all 90 pools: {kept['day_14_deviance']:.1f} on day 14 and {kept['day_28_deviance']:.1f} on day 28, against a 95% point of {CHI2_2:.2f} (2 df).")
if len(rejected) == 2:
    out("  With ten pools per group size the reference model could not be rejected (section 4). With all 90 pools it is.")
flat_ok = all(kept[f"{day}_flat_deviance"] < CHI2_2 for day in ("day_14", "day_28"))
no_trend = all(kept[f"{day}_trend_p"] > 0.05 for day in ("day_14", "day_28"))
kept["one_share_describes_days_14_and_28"] = flat_ok
if flat_ok and no_trend:
    out("  The shares of pools with hydrilla do not rise with the number of fragments; one share for all three group sizes")
    out("  describes them, and the exact tests show no trend.")
below_one = all(kept[f"{day}_shape_c_interval"][1] < 1 for day in ("day_14", "day_28"))
kept["shape_c_below_one_on_days_14_and_28"] = below_one
if below_one:
    out("  The shape parameter c lies below 1 with its whole interval: the curve is flatter than independent chances allow,")
    out("  the opposite of an Allee effect.")

rule("7. Two introductions: equal totals, and the second event on its own")
out("  If only the total number of fragments mattered (one p for every fragment, whenever it was introduced), two events")
out("  of N would equal one event of 2N. Before the flood (day 42):")
for source, one, two in (("article", ARTICLE_ONE, ARTICLE_TWO), ("archive", ARCHIVE_ONE, ARCHIVE_TWO)):
    out(f"    {source}: 8 fragments in total: one x 8 {one[8][0]} of {one[8][1]}, two x 4 {two[4][0]} of {two[4][1]};  "
        f"16 in total: one x 16 {one[16][0]} of {one[16][1]}, two x 8 {two[8][0]} of {two[8][1]}")
out("  One p for all fragments, fitted to all six groups, and the same model with a separate p for the second event:")
for source, one, two in (("article", ARTICLE_ONE, ARTICLE_TWO), ("archive", ARCHIVE_ONE, ARCHIVE_TWO)):
    def ll_common(p):
        return (sum(loglik_binomial(*one[s], independence(p, s)) for s in SIZES) + sum(loglik_binomial(*two[s], independence(p, 2 * s)) for s in SIZES))
    def ll_two(p1, p2):
        return (sum(loglik_binomial(*one[s], independence(p1, s)) for s in SIZES)
                + sum(loglik_binomial(*two[s], 1 - (1 - p1) ** s * (1 - p2) ** s) for s in SIZES))
    p_common, top_common = golden(ll_common, 1e-9, 1 - 1e-9)
    top_two, p1, p2 = grid2(ll_two, ((1e-6, 0.6), (0.0, 0.6)))
    sat = sum(loglik_binomial(k, n, k / n) for k, n in list(one.values()) + list(two.values()))
    out(f"    {source}: one p = {p_common:.4f}, deviance {2 * (sat - top_common):.3f} (5 df); "
        f"first event {p1:.4f}, second event {p2:.4f}, deviance {2 * (sat - top_two):.3f} (4 df); difference {2 * (top_two - top_common):.3f} (1 df)")
    out(f"       predicted by the one-p model for two events: {', '.join(f'{100 * independence(p_common, 2 * s):.0f}%' for s in SIZES)}; "
        f"observed {', '.join(f'{100 * two[s][0] / two[s][1]:.0f}%' for s in SIZES)}")
    kept[f"{source}_common_p"] = p_common
    kept[f"{source}_common_deviance"] = 2 * (sat - top_common)
    kept[f"{source}_first_event_p"] = p1
    kept[f"{source}_second_event_p"] = p2
    kept[f"{source}_two_event_lr"] = 2 * (top_two - top_common)
out("  The second event can be looked at on its own in the archive: pools not found on day 28, and what was found on day 42.")
transition = {}
for label, selector in (("with a second introduction on day 28", lambda p: p["assigned"] >= 2), ("without (one introduction only)", lambda p: p["assigned"] == 1)):
    line = []
    for size in SIZES:
        group = [p for p in pools if selector(p) and p["fragments"] == size and p["marks"][1] == "0"]
        found = sum(p["marks"][2] == "1" for p in group)
        line.append((found, len(group)))
    transition[label] = line
    out(f"    {label:<38} {', '.join(f'{k} of {n}' for k, n in line)}   (4, 8, 16 fragments); together {sum(k for k, _ in line)} of {sum(n for _, n in line)}")
kept["empty_on_day_28_then_found_on_day_42"] = {label: [[k, n] for k, n in line] for label, line in transition.items()}
first = [count(lambda p, size=size: p["fragments"] == size, 0) for size in SIZES]
out(f"    for comparison, found 14 days after the FIRST introduction (day 14, all pools): {', '.join(f'{k} of {n}' for k, n in first)}")
second = transition["with a second introduction on day 28"]
k1, n1 = sum(k for k, _ in first), sum(n for _, n in first)
k2, n2 = sum(k for k, _ in second), sum(n for _, n in second)
# Fisher's exact test, two-sided, of the two shares
def hypergeometric(k, row, column, total):
    return comb(column, k) * comb(total - column, row - k) / comb(total, row)
observed_probability = hypergeometric(k2, n2, k1 + k2, n1 + n2)
fisher = sum(hypergeometric(k, n2, k1 + k2, n1 + n2) for k in range(max(0, n2 - (n1 + n2 - k1 - k2)), min(n2, k1 + k2) + 1)
             if hypergeometric(k, n2, k1 + k2, n1 + n2) <= observed_probability * (1 + 1e-9))
out(f"    14 days after an introduction: first event {k1} of {n1} ({100 * k1 / n1:.1f}%); second event, pools that were empty, {k2} of {n2} ({100 * k2 / n2:.1f}%); Fisher's exact p = {fisher:.4f}")
kept["first_event_after_14_days"] = [k1, n1]
kept["second_event_in_empty_pools_after_14_days"] = [k2, n2]
kept["first_against_second_fisher_p"] = fisher
out("  Reading: pools in which the first fragments left nothing to find are not a random sample of pools. If some pools are")
out("  poor places for hydrilla, they gather among the empty ones, and a second event does less there than the first did")
out("  on average.")
if fisher > 0.05:
    out("  The two shares above do not differ clearly; they are compatible with that and with equal chances. The comparison")
    out("  also differs in season and in what a survey could find, so it cannot decide.")
else:
    out("  The second event succeeded less often in the empty pools than the first event did in all pools. That fits unequal")
    out("  pools; the comparison also differs in season, so it is an indication and not a proof.")

rule("8. Three ways of bending the curve, and why the curve alone cannot choose between them")
groups = []
for size in SIZES:
    k, n = count(lambda p, size=size: p["fragments"] == size, 0)
    groups.append((size, k, n))
out(f"  Data: day 14, all pools ({', '.join(f'{k} of {n}' for _, k, n in groups)}). Each of the following adds one parameter to the reference model:")
base_p, base_top, _, _ = fit_independence(groups)
sat = saturated(groups)


def ll_weibull(alpha, c):
    return sum(loglik_binomial(k, n, 1 - exp(-((alpha * size) ** c))) for size, k, n in groups)


def ll_ceiling(p, share):
    return sum(loglik_binomial(k, n, share * independence(p, size)) for size, k, n in groups)


def beta_ratio(a, b, size):
    # E[(1 - p)^N] for p ~ Beta(a, b)
    return exp(lgamma(b + size) - lgamma(b) + lgamma(a + b) - lgamma(a + b + size))


def ll_beta(mean, concentration):
    a, b = mean * concentration, (1 - mean) * concentration
    return sum(loglik_binomial(k, n, 1 - beta_ratio(a, b, size)) for size, k, n in groups)


fits = {"independent chances per fragment (reference model)": (base_top, f"p = {base_p:.4f}", [independence(base_p, s) for s in SIZES])}
top, alpha, c = grid2(ll_weibull, ((1e-4, 1.5), (0.05, 4.0)))
fits["fragments share their fate (shape c below 1)"] = (top, f"c = {c:.3f}", [1 - exp(-((alpha * s) ** c)) for s in SIZES])
top, ceiling_p, ceiling_share = grid2(ll_ceiling, ((1e-4, 0.999), (0.05, 1.0)))
fits["a share of pools in which nothing establishes"] = (top, f"suitable share = {ceiling_share:.3f}, p = {ceiling_p:.3f}", [ceiling_share * independence(ceiling_p, s) for s in SIZES])
top, beta_mean, beta_conc = grid2(ll_beta, ((1e-3, 0.95), (0.01, 200.0)))
beta_a, beta_b = beta_mean * beta_conc, (1 - beta_mean) * beta_conc
fits["pools differ in p (beta distribution)"] = (top, f"mean p = {beta_mean:.3f}, a + b = {beta_conc:.3f}", [1 - beta_ratio(beta_a, beta_b, s) for s in SIZES])
flat_share = sum(k for _, k, _ in groups) / sum(n for _, _, n in groups)
fits["one chance per event, whatever its size"] = (sum(loglik_binomial(k, n, flat_share) for _, k, n in groups), f"q = {flat_share:.4f}", [flat_share] * 3)
for label, (top, text, shares) in fits.items():
    out(f"    {label:<52} deviance {2 * (sat - top):7.4f}; {text}; fitted {', '.join(f'{100 * v:.1f}%' for v in shares)}")
kept["section8_deviances"] = {label: 2 * (sat - top) for label, (top, _, _) in fits.items()}
kept["section8_fitted"] = {label: shares for label, (_, _, shares) in fits.items()}
kept["event_chance_q"] = flat_share
out("  The four bent curves fit equally and all come out flat. Their meanings differ: fragments of one event live or")
out("  die together; some pools admit nothing; pools differ gradually; or the event, not the fragment, is what")
out("  succeeds or fails. The fitted beta distribution puts nearly all pools at p near 0 or near 1, which is the")
out("  'unsuitable pools' account again. Shares of occupied pools by group size cannot separate these accounts.")

rule("9. Fragment or event: what the second introduction decides")
out("  The accounts differ in what they expect of a SECOND introduction into a pool where the first left nothing.")
never = {size: [p for p in pools if p["assigned"] >= 2 and p["fragments"] == size and p["marks"][0] == "0" and p["marks"][1] == "0"] for size in SIZES}
never_found = {size: sum(p["marks"][2] == "1" for p in group) for size, group in never.items()}
k_obs, n_obs = sum(never_found.values()), sum(len(group) for group in never.values())
out(f"  Pools with a second introduction on day 28 in which no hydrilla had been found on day 14 or day 28: {n_obs}.")
out(f"  Found on day 42: {', '.join(f'{never_found[size]} of {len(never[size])}' for size in SIZES)} (4, 8, 16 fragments); together {k_obs} of {n_obs} ({100 * k_obs / n_obs:.1f}%).")
control = [p for p in pools if p["assigned"] == 1 and p["marks"][0] == "0" and p["marks"][1] == "0"]
out(f"  The same history without a second introduction: {sum(p['marks'][2] == '1' for p in control)} of {len(control)} found on day 42.")
kept["never_found_then_second_event"] = [k_obs, n_obs]
kept["never_found_then_second_event_by_size"] = {str(size): [never_found[size], len(never[size])] for size in SIZES}
kept["never_found_no_second_event"] = [sum(p["marks"][2] == "1" for p in control), len(control)]


def binomial_tail(k, n, prob, upper=True):
    values = range(k, n + 1) if upper else range(0, k + 1)
    return sum(comb(n, i) * prob ** i * (1 - prob) ** (n - i) for i in values)


out("  What each account, fitted to day 14, expects for these pools (share found 14 days after the second event):")
predictions = {}
# equal pools, independent fragments: history does not matter
expected = sum(len(never[size]) * independence(base_p, size) for size in SIZES) / n_obs
predictions["independent chances per fragment, equal pools"] = expected
# ceiling: probability that a pool is suitable given nothing was found after the first event
weights = []
for size in SIZES:
    miss = (1 - ceiling_p) ** size
    suitable = ceiling_share * miss / (ceiling_share * miss + (1 - ceiling_share))
    weights.append(len(never[size]) * suitable * independence(ceiling_p, size))
predictions["a share of pools in which nothing establishes"] = sum(weights) / n_obs
# beta: posterior of p given a miss with N fragments is Beta(a, b + N); success of a second event of N
weights = [len(never[size]) * (1 - beta_ratio(beta_a, beta_b + size, size)) for size in SIZES]
predictions["pools differ in p (beta distribution)"] = sum(weights) / n_obs
predictions["one chance per event, whatever its size"] = flat_share
for label, value in predictions.items():
    tail_up, tail_down = binomial_tail(k_obs, n_obs, value), binomial_tail(k_obs, n_obs, value, upper=False)
    out(f"    {label:<48} expects {100 * value:5.1f}%; probability of {k_obs} or more of {n_obs}: {tail_up:.2e}; of {k_obs} or fewer: {tail_down:.3f}")
kept["second_event_predictions"] = predictions
kept["second_event_tail_up"] = {label: binomial_tail(k_obs, n_obs, value) for label, value in predictions.items()}
out("  A fifth account needs no failed events at all: the plants were there, and a survey finds them with probability")
out(f"  {100 * flat_share:.1f}% whatever their number. It expects the same {100 * flat_share:.1f}% in these {n_obs} pools, and it expects the same in the")
control_k, control_n = kept["never_found_no_second_event"]
later = [p for p in pools if p["assigned"] == 1 and p["marks"][1] == "0"]
later_k = sum(p["marks"][2] == "1" for p in later)
out(f"  {control_n} pools with that history and no second introduction. There, {control_k} of {control_n} were found (probability under this account: {binomial_tail(control_k, control_n, flat_share, upper=False):.1e});")
out(f"  of all {len(later)} one-introduction pools not found on day 28, {later_k} were found on day 42 ({binomial_tail(later_k, len(later), flat_share, upper=False):.1e}). Missed plants alone do not explain the pattern.")
kept["detection_only_probability_of_control"] = binomial_tail(control_k, control_n, flat_share, upper=False)
kept["detection_only_probability_of_all_one_introduction_pools"] = binomial_tail(later_k, len(later), flat_share, upper=False)
out("  (For the first account the day-14 fit is used although day 14 rejects it; its expectation depends on group size:")
out(f"   {', '.join(f'{100 * independence(base_p, size):.0f}%' for size in SIZES)} for 4, 8, 16 fragments, against {', '.join(f'{100 * never_found[size] / len(never[size]):.0f}%' for size in SIZES)} observed.)")
tails = kept["second_event_tail_up"]
event_fits = 0.025 < binomial_tail(k_obs, n_obs, flat_share) and 0.025 < binomial_tail(k_obs, n_obs, flat_share, upper=False)
pools_fail = tails["a share of pools in which nothing establishes"] < 0.001 and tails["pools differ in p (beta distribution)"] < 0.001
kept["second_event_fits_one_chance_per_event"] = event_fits
kept["second_event_rejects_fixed_unsuitable_pools"] = pools_fail
if event_fits and pools_fail:
    out("  Pools that had shown nothing twice took the second introduction about as often as pools took the first. That is")
    out("  what 'one chance per event' expects, and it is far from what fixed unsuitable pools expect. In this experiment the")
    out("  failure of an introduction was not a lasting property of the pool, and its success did not depend on the number")
    out("  of fragments. More chances helped here as more events, not as more fragments per event.")
else:
    out("  The second introduction does not separate the accounts clearly in these data.")
out("  Limits. (1) 'Found' includes being seen: fragments that were alive and not recorded count as failures, on both")
out("  occasions. (2) The second event came four weeks later in the season. (3) With 4 to 16 fragments the experiment")
out("  cannot say what one fragment, or a hundred, would do. (4) Why the fragments of one event share their fate is not")
out("  observed: weather after the event, the batch of plants, or how they were put in are all possible.")
# cover among occupied pools on day 14: do more fragments leave more plants?
out("  A second look at the same question: if the fragments of a successful event mostly survive together, occupied pools")
out("  should hold more hydrilla where more fragments were put in. Cover on day 14 among pools with hydrilla:")
cover_rows = {r["pool_id"]: r for r in rows}
medians = {}
for size in SIZES:
    values = sorted(float(r["cover_percent_day_14"]) for r in rows if int(r["fragments_per_event"]) == size and r["present_day_14"] == "1" and r["cover_percent_day_14"] != "")
    middle = len(values) // 2
    median = values[middle] if len(values) % 2 else (values[middle - 1] + values[middle]) / 2
    medians[size] = median
    out(f"    {size:>2} fragments: {len(values)} pools, median {median:.3f}%, mean {sum(values) / len(values):.3f}%, mean per fragment put in {sum(values) / len(values) / size:.4f}%")
kept["day_14_cover_median_among_occupied"] = {str(size): medians[size] for size in SIZES}
rising = medians[4] < medians[8] < medians[16]
kept["day_14_cover_rises_with_fragments"] = rising
if rising:
    out("  Cover among occupied pools rises with the number of fragments: where an event succeeded, more fragments left more")
    out("  plants. More fragments changed how much hydrilla a successful pool held, not how many pools succeeded.")
else:
    out("  Cover among occupied pools does not rise steadily with the number of fragments.")

rule("10. What agreement with the reference model would and would not show")
out("  a) Agreement shows that the counts do not require anything beyond equal and independent chances. It does not show")
out("     that fragments ARE independent: ten pools per group reject little (section 5), and here the same pools that")
out("     seemed to agree on day 42 reject the model once all 90 are used (section 6).")
out("  b) The parameter p is not a property of a fragment. It is the chance that a fragment leaves something that is")
out("     found at a given survey in a given pool, and it depends on the day the pools are read.")
out("  c) The model's 'success' is reached once and kept. In the data a pool can be found, not found and found again.")
out("  d) Detection is part of p: a fragment that is alive and not recorded counts as a failure.")
out("  e) Disagreement is informative in its direction: a curve that stays well below 1 at large N points to pools,")
out("     periods or events in which numbers do not help; a curve that starts flat points to help between individuals.")
out("  f) A curve cannot say which mechanism bends it (section 8). A second introduction into the same units can (section 9).")

rule("11. The other two studies")
out("  Drake et al. (2005) report 12 extinctions among 112 populations and tests of trend; the extinctions per treatment")
out("  are not reported, so no curve can be fitted. Their outcome is also a different one: no extinction during 41 days")
out("  of continued introductions, where a population that dies out receives nothing more. One of the authors of the")
out("  independence model (Leung, Drake & Lodge 2004) is the first author of that study; the study tests the direction")
out("  of the relation, not its form.")
out("  Kizuka et al. (2014) relate presence in ponds to measures of access by people. The number of release events and")
out("  of fish released is not observed, so N is unknown and the model cannot be written down for their data.")
out("  All three studies examine the same empirical regularity, more introduced, more success. None of them tests this")
out("  explanation of it.")

if any(a.startswith("--values=") for a in sys.argv[1:]):
    target = next(a for a in sys.argv[1:] if a.startswith("--values=")).split("=", 1)[1]
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(kept, handle, indent=1)
        handle.write("\n")
