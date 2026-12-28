#!/usr/bin/env python3
"""
Own check for Kizuka et al. (2014): do the published numbers say anything about
how MANY fish were caught where?

The article analyses whether a species was caught in a pond (yes or no). Table 1
also gives four summaries of the number of individuals caught per pond. This
script shows by construction that those summaries, together with the node
counts of the published tree, are compatible with opposite relations between a
pond's visibility and the number of fish caught there.

Everything below the published summaries is HYPOTHETICAL. The two scenarios are
invented counter-examples; they are not data and not estimates.

Three things that must be kept apart
    catch                  individuals caught in one night with one fixed net,
                           five traps and a hand net (the only thing counted)
    population size        how many fish live in the pond (not measured)
    detection probability  the chance that the survey catches at least one
                           fish where the species lives (not measured)

Sources (open access, https://doi.org/10.1371/journal.pone.0099709)
    Table 1: Bluegill caught in 40 of 64 ponds; individuals per pond:
    minimum 0, maximum 246, mean 33.6, total 2149.
    Figure 3A: node counts of the Bluegill tree.
    The article has no supplement with catches per pond.

Usage:  python3 analysis/kizuka_catch_scenarios.py
Requirements: Python 3.9 or later, standard library only. All arithmetic is exact (fractions).
"""
from collections import Counter
from fractions import Fraction as F

PUBLISHED = {"ponds": 64, "ponds with fish": 40, "minimum": 0, "maximum": 246, "mean, one decimal": "33.6", "total": 2149}
# Figure 3A: node -> (ponds, ponds in which Bluegill were caught)
NODES = {
    "reservoir water": (33, 27),
    "no reservoir water, high visibility": (12, 10),
    "no reservoir water, low visibility": (19, 3),
}
HIGH, LOW = "no reservoir water, high visibility", "no reservoir water, low visibility"


def scenario(big_catch_in):
    """One hypothetical assignment of catches to ponds: a list of catches per node, zeros included."""
    catches = {"reservoir water": [70] * 26 + [71] + [0] * 6}
    small = {HIGH: 10, LOW: 3}                                  # ponds with fish in each node
    for node in (HIGH, LOW):
        with_fish = [246] + [1] * (small[node] - 1) if node == big_catch_in else [1] * small[node]
        catches[node] = with_fish + [0] * (NODES[node][0] - small[node])
    return catches


def half_up_one_decimal(value):
    tenths = (value.numerator * 20 + value.denominator) // (2 * value.denominator)
    return f"{tenths // 10}.{tenths % 10}"


def check_against_published(catches):
    """Every published constraint, as a list of (description, holds)."""
    everything = [c for node in catches.values() for c in node]
    checks = [
        ("64 ponds", len(everything) == PUBLISHED["ponds"]),
        ("fish caught in 40 ponds", sum(c > 0 for c in everything) == PUBLISHED["ponds with fish"]),
        ("minimum 0", min(everything) == PUBLISHED["minimum"]),
        ("maximum 246", max(everything) == PUBLISHED["maximum"]),
        ("total 2149", sum(everything) == PUBLISHED["total"]),
        ("mean 33.6", half_up_one_decimal(F(sum(everything), len(everything))) == PUBLISHED["mean, one decimal"]),
    ]
    for node, (ponds, with_fish) in NODES.items():
        checks.append((f"{node}: {with_fish} of {ponds} ponds with fish",
                       len(catches[node]) == ponds and sum(c > 0 for c in catches[node]) == with_fish))
    return checks


def range_of_difference():
    """Largest and smallest possible value of (mean catch per pond, high visibility) - (same, low visibility)
    that the published summaries allow. Returns ((H, L, R) at the maximum, the same at the minimum):
    totals caught in the high-visibility, low-visibility and reservoir nodes."""
    total, cap = PUBLISHED["total"], PUBLISHED["maximum"]
    fish = {node: with_fish for node, (_, with_fish) in NODES.items()}
    reservoir = "reservoir water"

    def feasible(h, low, r):
        # every pond with fish holds between 1 and 246; the three node totals add up; some pond reaches 246
        inside = all(fish[n] <= s <= fish[n] * cap for n, s in ((HIGH, h), (LOW, low), (reservoir, r)))
        return inside and h + low + r == total and any(s >= cap for s in (h, low, r))

    h_max = min(fish[HIGH] * cap, total - fish[LOW] - fish[reservoir])
    at_max = (h_max, fish[LOW], total - h_max - fish[LOW])
    l_max = min(fish[LOW] * cap, total - fish[HIGH] - fish[reservoir])
    at_min = (fish[HIGH], l_max, total - fish[HIGH] - l_max)
    assert feasible(*at_max) and feasible(*at_min)
    return at_max, at_min


def main():
    print("Own check: catches per pond in Kizuka et al. (2014) -- two HYPOTHETICAL scenarios")
    print("\nPublished (Table 1 and Figure 3A): Bluegill caught in 40 of 64 ponds; individuals per pond: minimum 0, maximum 246,")
    print("mean 33.6, total 2149. Ponds with fish: 27 of 33 with reservoir water; without it 10 of 12 highly visible ponds and")
    print("3 of 19 less visible ones. No catch per pond is published.")

    a, b = scenario(HIGH), scenario(LOW)
    ok = True
    for name, catches in (("A", a), ("B", b)):
        print(f"\nScenario {name} (hypothetical)")
        for description, holds in check_against_published(catches):
            ok = ok and holds
            print(f"    {'agrees' if holds else 'VIOLATES'}: {description}")
        for node in NODES:
            total, ponds = sum(catches[node]), len(catches[node])
            with_fish = sum(c > 0 for c in catches[node])
            print(f"    {node:<38} total {total:>4} in {ponds} ponds; mean per pond {float(F(total, ponds)):8.4f}; "
                  f"mean per pond with fish {float(F(total, with_fish)):8.4f}")
        difference = F(sum(catches[HIGH]), len(catches[HIGH])) - F(sum(catches[LOW]), len(catches[LOW]))
        print(f"    mean catch, high minus low visibility: {difference.numerator}/{difference.denominator} = {float(difference):+.4f}")

    print("\nWhat is the same in both scenarios")
    all_a = sorted(c for node in a.values() for c in node)
    all_b = sorted(c for node in b.values() for c in node)
    same_distribution = Counter(all_a) == Counter(all_b)
    same_detection = all(sum(c > 0 for c in a[n]) == sum(c > 0 for c in b[n]) for n in NODES)
    changed = sum(x != y for n in NODES for x, y in zip(a[n], b[n]))
    ok = ok and same_distribution and same_detection and changed == 2
    print(f"    ponds with fish in every node (all detection shares): {'identical' if same_detection else 'DIFFERENT'}")
    print(f"    the complete distribution of catches over the 64 ponds: {'identical' if same_distribution else 'DIFFERENT'}"
          f" ({', '.join(f'{count} x {value}' for value, count in sorted(Counter(all_a).items()))})")
    print(f"    ponds whose catch differs between the scenarios: {changed} (the catches 246 and 1 change places)")
    sign_a = F(sum(a[HIGH]), 12) - F(sum(a[LOW]), 19)
    sign_b = F(sum(b[HIGH]), 12) - F(sum(b[LOW]), 19)
    ok = ok and sign_a > 0 > sign_b
    print("What differs")
    print(f"    the relation between visibility and mean catch: positive in A ({float(sign_a):+.2f}), negative in B ({float(sign_b):+.2f})")

    at_max, at_min = range_of_difference()
    most = F(at_max[0], 12) - F(at_max[1], 19)
    least = F(at_min[0], 12) - F(at_min[1], 19)
    print("\nHow far the published summaries leave the difference open (exact bounds over all assignments they allow)")
    print(f"    mean catch per pond, high minus low visibility: from {float(least):+.2f} to {float(most):+.2f}")
    print(f"    (lowest: totals {at_min[0]}, {at_min[1]} and {at_min[2]} in the high-visibility, low-visibility and reservoir ponds;")
    print(f"     highest: {at_max[0]}, {at_max[1]} and {at_max[2]})")

    print("\nReading")
    print("    Whether the fish was caught is identified by the published counts; how many were caught where is not. A statement")
    print("    such as 'more visible ponds hold more Bluegill' can be neither derived from the article nor refuted by it. Even")
    print("    with catches per pond it would concern catch, not population size: the two differ by an unknown catch rate, which")
    print("    may itself depend on the pond. The article claims neither; it analyses presence.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
