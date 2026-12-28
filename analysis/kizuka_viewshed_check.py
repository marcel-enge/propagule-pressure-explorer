#!/usr/bin/env python3
"""Own check for Kizuka et al. (2014): what the visibility value of a pond is made of.

The study measures how exposed a pond is to roads by a count called viewshed points and uses it
as a stand-in for introductions by people. This script works out what that count consists of,
what the published split of the classification tree (42,669 viewshed points) means for ponds of
different size, and what the published material allows one to check. It uses only numbers printed
in the article (Methods, Results, Table 2, Figure 3A). Nothing here is a result of the article.

Sections
  1. The definition, as the Methods give it
  2. The value as a product: area times mean visibility
  3. A constructed example (hypothetical ponds): the same view, different sides of the split
  4. What the split means for ponds of the sizes in Table 2
  5. Four things one could mean by 'visible', and what each measures
  6. Pond area in the published analysis
  7. What the published material allows one to check, and what it does not

All arithmetic is exact (fractions); numbers are rounded only for printing.

Usage:  python3 analysis/kizuka_viewshed_check.py
"""
import math
from fractions import Fraction as F

THRESHOLD = 42669                      # Figure 3A and Results: split among ponds without reservoir water
PONDS = 64
UNCONNECTED = 31                       # ponds without reservoir water
ABOVE = (12, 10)                       # ponds at or above the split, of which with Bluegill
BELOW = (19, 3)                        # ponds below the split, of which with Bluegill
# Table 2: minimum, first quartile, median, third quartile, maximum
VISIBILITY = (0, 8996, 26239, 89053, 472752)
AREA = (685, 4321, 6897, 13220, 111626)          # square metres
AREA_MEAN, AREA_SD = 11052, 14563                # Study sites: mean and SD of the surface
SPACING = 100                                    # metres between observation points along roads
SIGHT = 500                                      # longest sight line, metres
ROAD_DENSITY = (F(14, 100), F(766, 100), F(1221, 100), F(1648, 100), F(2518, 100))   # 10^-3 m of road per m2 of the 500 m buffer
QUANTILE = ("smallest", "first quartile", "median", "third quartile", "largest")


def rule(title):
    print(f"\n{title}\n{'-' * len(title)}")


def number(value, digits=1):
    return f"{float(value):,.{digits}f}"


print("Own check: the visibility value in Kizuka et al. (2014)")

rule("1. The definition, as the Methods give it")
print("  Observation points stand every 100 m along the roads, 1.5 m above the ground; sight lines reach 500 m. For every square metre")
print("  of a pond the study counts the observation points from which that square metre can be seen. The visibility value of the pond")
print("  ('viewshed points') is the sum of these counts over all square metres of its surface, the vegetated shore zone included.")

rule("2. The value as a product")
print("  Let A be the surface of the pond in square metres and v(s) the number of observation points that see square metre s. Then")
print("      V = sum of v(s) over the A square metres = A * (mean of v) = A * v_mean.")
print("  Equivalently, with N observation points in range and f(p) the share of the pond surface that point p sees:")
print("      V = A * (f(1) + ... + f(N)),   so   v_mean = f(1) + ... + f(N).")
print("  V therefore grows in proportion to the surface when the view stays the same, and it cannot tell 'a large pond that few points see'")
print("  from 'a small pond that many points see'. v_mean is at most N, the number of observation points within 500 m.")
checks = []
for area, counts in ((6, [2, 2, 2, 2, 2, 2]), (6, [0, 0, 0, 4, 4, 4]), (3, [4, 4, 4])):
    value = sum(counts)
    checks.append(value == area * F(sum(counts), len(counts)))
    print(f"    toy pond of {area} square metres with counts {counts}: V = {value}, area * mean = {area} * {F(sum(counts), len(counts))} = {area * F(sum(counts), len(counts))}")
assert all(checks)
print("  The three toy ponds have the same value 12 with mean visibilities of 2, 2 and 4.")

rule("3. A constructed example (hypothetical ponds, not data)")
points = 5
pond_a, pond_b = 8000, 9000
value_a, value_b = pond_a * points, pond_b * points
print(f"  Two ponds without reservoir water. Each is seen completely from the same {points} observation points, so v_mean = {points} for both.")
print(f"  Pond A, {pond_a:,} square metres: V = {value_a:,}.   Pond B, {pond_b:,} square metres: V = {value_b:,}.")
print(f"  Published split: {THRESHOLD:,}. A is below it ({value_a:,} < {THRESHOLD:,}), B is at or above it ({value_b:,} >= {THRESHOLD:,}).")
assert value_a < THRESHOLD <= value_b
print(f"  In the published tree A falls in the group in which Bluegill were caught in {BELOW[1]} of {BELOW[0]} ponds, B in the group with {ABOVE[1]} of {ABOVE[0]}.")
print(f"  The two ponds differ in nothing but their surface. With {points} such points the split lies at a surface of {THRESHOLD}/{points} = {number(F(THRESHOLD, points))} square metres.")
print("  Surface at which a pond that is seen completely from n points reaches the split:")
for n in (1, 2, 5, 10, 20, 50):
    print(f"    n = {n:2d}: {number(F(THRESHOLD, n))} square metres")

rule("4. What the split means for ponds of the sizes in Table 2")
print("  Mean visibility (observation points per square metre) that a pond of a given surface needs to reach the split of 42,669:")
for name, area in zip(QUANTILE, AREA):
    need = F(THRESHOLD, area)
    print(f"    {name:14s} pond, {area:7,} square metres: v_mean >= {number(need, 3)}")
print(f"  The smallest pond would need every square metre to be seen from {number(F(THRESHOLD, AREA[0]), 1)} points on average, the largest from {number(F(THRESHOLD, AREA[4]), 2)}.")
print("  How many observation points can lie within reach of a pond? A rough count from Table 2: roads within 500 m of a round pond,")
print("  at the median road density, one observation point per 100 m of road.")


def points_in_reach(area, density):
    radius = math.sqrt(area / math.pi)
    ring = math.pi * ((radius + SIGHT) ** 2 - radius ** 2)
    return float(density) / 1000 * ring / SPACING


for name, area in zip(QUANTILE, AREA):
    reach = points_in_reach(area, ROAD_DENSITY[2])
    need = float(F(THRESHOLD, area))
    print(f"    {name:14s} pond: about {reach:5.0f} points in reach; the split needs v_mean of {need:6.2f}, that is {100 * need / reach:5.1f}% of them seeing the whole pond")
print(f"  Range of the count for a pond of median surface: {points_in_reach(AREA[2], ROAD_DENSITY[0]):.0f} points at the lowest road density of Table 2, {points_in_reach(AREA[2], ROAD_DENSITY[4]):.0f} at the highest.")
print("  This count is an order of magnitude, not a result: the article does not give the number of observation points per pond.")
print("  It shows the direction: the smaller the pond, the more of the points in reach must see all of it before it counts as 'more visible'.")
print("  For the largest pond a small fraction of a point per square metre is enough.")

rule("5. Four things one could mean by 'visible'")
print("  For the ponds A and B of section 3 (same five points, each seeing the whole pond):")
rows = (
    ("V, the published value", "sum over square metres of the points that see them", f"{value_a:,}", f"{value_b:,}", "how much pond surface is in view, summed over viewpoints: grows with the pond"),
    ("v_mean = V / A", "points per square metre", str(points), str(points), "how exposed a typical spot of the pond is: free of pond size"),
    ("number of points with a view", "points that see any part", str(points), str(points), "from how many places along the road the pond can be noticed"),
    ("share of the surface in view", "seen from at least one point", "100%", "100%", "whether the pond can be overlooked from the road at all"),
)
for name, what, a, b, measures in rows:
    print(f"    {name:30s} A: {a:>7s}   B: {b:>7s}   {measures}")
print("  The four agree on which of two equally large ponds is more exposed only under further conditions; for ponds of different size")
print("  they can disagree, as here. None of them is the wrong one. They answer different questions. The article describes visibility as a")
print("  measure of how much of a pond can be seen from the roads, which fits the first and the last better than the second.")
print("  For introductions by people, pond size can belong to the mechanism (a larger pond is easier to notice and may attract more anglers).")
print("  It is also a property of the site that the study itself lists among the conditions for establishment (larger ponds, more kinds of")
print("  habitat), and it can change the chance of catching fish that are there. A split on V cannot tell these routes apart.")

rule("6. Pond area in the published analysis")
print("  Pond surface was offered to every classification tree as a separate variable, as one of the site characteristics. No published tree")
print("  splits on it. At the node of the 31 ponds without reservoir water the procedure chose the visibility value; the article does not")
print("  report how a split on surface alone, or on v_mean, would have done there (competing or surrogate splits are not printed).")
print("  What follows: surface alone was not the better splitter at that node. What does not follow: that the split owes nothing to surface.")
print("  The article concludes that Bluegill were not constrained by any site characteristic. That conclusion treats V as free of site")
print("  characteristics, which by its definition it is not.")

rule("7. What the published material allows one to check")
print("  Published: five quantiles each of V and of pond surface (Table 2), mean and SD of the surface, the split and the counts on both sides.")
print("  Not published: the 64 pairs of V and surface, the number of observation points per pond, v_mean, any correlation between V and surface.")
ratio_low = F(VISIBILITY[4], AREA[4])
print(f"  What the quantiles fix: the pond with the largest value ({VISIBILITY[4]:,}) has v_mean of at least {VISIBILITY[4]:,}/{AREA[4]:,} = {number(ratio_low, 3)},")
print(f"  because no pond is larger than {AREA[4]:,} square metres. At least one pond has V = 0 and therefore v_mean = 0. The split lies between the")
print(f"  median ({VISIBILITY[2]:,}) and the third quartile ({VISIBILITY[3]:,}) of all 64 ponds; how the 31 ponds without reservoir water are spread is not given.")
print(f"  Ratio of the medians, {VISIBILITY[2]:,}/{AREA[2]:,} = {number(F(VISIBILITY[2], AREA[2]), 3)}, is not the median of v_mean: quantiles of a product do not factor.")
print("  How strongly V follows surface in these ponds, and whether the split would survive with v_mean in place of V, cannot be examined")
print("  with the published material. It would need the pond-level table. We invent no values for it.")

print("\nValues")
for key, value in (("threshold", THRESHOLD), ("example_points", points), ("example_area_A", pond_a), ("example_area_B", pond_b), ("example_value_A", value_a), ("example_value_B", value_b),
                   ("area_at_split_5_points", F(THRESHOLD, points)), ("need_smallest", F(THRESHOLD, AREA[0])), ("need_first_quartile", F(THRESHOLD, AREA[1])), ("need_median", F(THRESHOLD, AREA[2])),
                   ("need_third_quartile", F(THRESHOLD, AREA[3])), ("need_largest", F(THRESHOLD, AREA[4])), ("least_mean_of_largest_value", ratio_low)):
    print(f"  {key} = {value}" + (f" = {float(value):.10g}" if isinstance(value, F) and value.denominator != 1 else ""))
