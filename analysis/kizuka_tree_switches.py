#!/usr/bin/env python3
"""
Own check for Kizuka et al. (2014): for how many ponds do the published
classification trees give a different answer, and what can be said about the
difference in their performance?

Why this check exists
    The article compares three trees for Bluegill by their share of
    misclassified ponds (17%, 25%, 30%) and concludes that visibility predicts
    better than road density or urban land use. Shares of errors do not show
    whether two trees err on the same ponds. Two trees can differ by five
    errors and still disagree on twenty-seven ponds. Whether the difference
    between two trees is more than chance depends on exactly those ponds.

What it does
    1. Takes the pond counts of the end nodes from Figures 3A, 3B, 3C and 4.
    2. Compares the visibility tree with the reservoir tree. The first is the
       second with one more split, so the comparison is exact.
    3. For the other pairs the article does not say which ponds fall where.
       The script lists EVERY table of ponds that agrees with the published
       counts and reports the smallest and largest possible numbers.
    4. Uses one more published source, the scatter plot of Figure 2A, to rule
       out some of these tables, and says what remains unknown.
    5. For every remaining table: the paired comparison of the two trees
       (exact McNemar test), and why even that is too favourable.
    6. Writes the ranges for the application (with --values=FILE).

What it does not do
    It assigns no individual pond to a cell. The article publishes no pond
    table; every joint table here is a HYPOTHETICAL reconstruction that is
    compatible with the published counts, and is used only to find the range.

Sources (Kizuka et al. 2014, PLoS ONE 9(6): e99709, open access,
https://doi.org/10.1371/journal.pone.0099709)
    Figure 3A, 3B, 3C: end nodes of the three Bluegill trees.
    Figure 4: the one tree for Largemouth bass, the same for all three
    indicators.
    Table 3: misclassification, sensitivity and specificity.
    Figure 2A: road density against viewshed points for the 64 ponds.
    Methods, 'Statistical analysis': trees grown with rpart, size chosen by
    ten-fold cross-validation and the 1-SE rule; performance 'for all
    datasets', that is, on the ponds the trees were built from.

Usage
    python3 analysis/kizuka_tree_switches.py [--values=FILE.json] [--figure=g002.png]

    --figure repeats the reading of Figure 2A on the large PNG of that figure
    (2068 x 644 pixels, https://doi.org/10.1371/journal.pone.0099709.g002);
    it needs the Pillow package. Without it the script uses the documented
    reading.

Requirements: Python 3.9 or later, standard library only (Pillow only for
--figure).
"""

import json
import sys
from fractions import Fraction as F
from math import comb

PONDS, ABSENT, PRESENT = 64, 24, 40

# End nodes as printed in the figures: (label, ponds without Bluegill, ponds with Bluegill, what the tree says)
TREE_A = [("no reservoir water, fewer than 42,669 viewshed points", 16, 3, "absent"),
          ("no reservoir water, 42,669 viewshed points or more", 2, 10, "present"),
          ("reservoir water, directly or indirectly", 6, 27, "present")]
TREE_B = [("road density below 0.00603 m per m2", 10, 2, "absent"),
          ("road density 0.00603 m per m2 or more", 14, 38, "present")]
TREE_C = [("no reservoir water", 18, 13, "absent"),
          ("reservoir water, directly or indirectly", 6, 27, "present")]
TREE_L = [("chlorophyll a 38.25 micrograms per litre or more", 28, 1, "absent"),
          ("chlorophyll a below 38.25 micrograms per litre", 24, 11, "present")]
NAMES = {"A": "visibility tree (Figure 3A)", "B": "road-density tree (Figure 3B)", "C": "reservoir tree (Figure 3C, urban ratio offered and not used)"}
PUBLISHED = {"A": (17, "0.93", "0.67"), "B": (25, "0.95", "0.42"), "C": (30, "0.68", "0.75")}

# The reading of Figure 2A (see section 4). Positions in the large PNG of the figure, 2068 x 644 pixels.
FIGURE = {"size": (2068, 644), "frame": (149.5, 646.5, 21.5, 517.5), "x_max": 0.03, "y_max": 50.0,
          "road_split": 0.00603, "visibility_split": 4.2669, "marker_radius_px": 8, "letter_bottom_px": 90}


def out(text="", *args):
    print(text % args if args else text)


def rule(title):
    out()
    out(title)
    out("-" * len(title))


def mcnemar(b, c):
    """Exact two-sided McNemar test: b ponds only the first tree gets right, c ponds only the second."""
    k, total = min(b, c), b + c
    if total == 0:
        return F(1)
    tail = F(sum(comb(total, i) for i in range(0, k + 1)), 2 ** total)
    return min(F(1), 2 * tail)


def performance(tree):
    wrong = sum(present if says == "absent" else absent for _, absent, present, says in tree)
    hit_present = sum(present for _, _, present, says in tree if says == "present")
    hit_absent = sum(absent for _, absent, _, says in tree if says == "absent")
    return wrong, hit_present, hit_absent


# ----------------------------------------------------------------------------------------------------------------------
rule("1. The published counts")
for key, tree in (("A", TREE_A), ("B", TREE_B), ("C", TREE_C)):
    assert sum(a for _, a, _, _ in tree) == ABSENT and sum(p for _, _, p, _ in tree) == PRESENT
    wrong, hit_present, hit_absent = performance(tree)
    share, sens, spec = PUBLISHED[key]
    ok = round(100 * wrong / PONDS) == share and "%.2f" % (hit_present / PRESENT) == sens and "%.2f" % (hit_absent / ABSENT) == spec
    out("  %s: %s", key, NAMES[key])
    for label, absent, present, says in tree:
        out("       %-56s %2d without, %2d with Bluegill -> tree says '%s'", label, absent, present, says)
    out("       wrong for %d of 64 ponds (%.2f%%); finds %d of 40 ponds with Bluegill, %d of 24 without; agrees with Table 3: %s",
        wrong, 100 * wrong / PONDS, hit_present, hit_absent, "yes" if ok else "NO")
    assert ok
out("  The article names these trees by the indicator that was offered to them. Tree C was offered the urban ratio and did not use it.")

# ----------------------------------------------------------------------------------------------------------------------
rule("2. Visibility tree against reservoir tree: exact")
out("  Tree A is tree C with one more split. Both say 'present' for the 33 ponds with reservoir water and 'absent' for the 19 ponds")
out("  without reservoir water and with low visibility. They differ for the 12 ponds without reservoir water and with high visibility:")
both_right_ac = TREE_A[0][1] + TREE_A[2][2]
both_wrong_ac = TREE_A[0][2] + TREE_A[2][1]
only_a, only_c = TREE_A[1][2], TREE_A[1][1]
assert both_right_ac + both_wrong_ac + only_a + only_c == PONDS
out("    both right %d, both wrong %d, right only with visibility %d (errors of tree C that tree A corrects), right only without it %d (new errors).",
    both_right_ac, both_wrong_ac, only_a, only_c)
out("    Different answer for %d of 64 ponds. Net gain %d ponds = %d - %d errors.", only_a + only_c, only_a - only_c, performance(TREE_C)[0], performance(TREE_A)[0])
p_ac = mcnemar(only_a, only_c)
out("    Paired comparison (exact McNemar test on the %d ponds): p = %.6f.", only_a + only_c, float(p_ac))
table = ((TREE_A[0][1], TREE_A[0][2]), (TREE_A[1][1], TREE_A[1][2]))
n_low, n_high = sum(table[0]), sum(table[1])
absent_31, present_31 = table[0][0] + table[1][0], table[0][1] + table[1][1]


def hyper(k):          # probability that k of the n_high ponds have Bluegill, margins fixed
    return F(comb(present_31, k) * comb(absent_31, n_high - k), comb(absent_31 + present_31, n_high))


observed = hyper(table[1][1])
fisher = sum(hyper(k) for k in range(max(0, n_high - absent_31), min(n_high, present_31) + 1) if hyper(k) <= observed)
out("    The split itself, among the 31 ponds without reservoir water: %d of %d with Bluegill above the cut, %d of %d below; Fisher's exact p = %.3e.",
    table[1][1], n_high, table[0][1], n_low, float(fisher))
CANDIDATE_CUTS = 4 * 30 + 1
out("    Both p-values ignore that the cut was searched for. In this node the tree could choose among at most %d cuts (30 cut points for", CANDIDATE_CUTS)
out("    each of visibility, river density, pond area and chlorophyll a, one for drainage). Multiplying Fisher's p by that number gives an upper")
out("    bound of %.4f for the chance that the best of so many cuts looks this good when no variable matters.", min(1.0, float(fisher) * CANDIDATE_CUTS))
out("    Reading: allowing for the search in this crudest way leaves the split at the edge of what chance produces about one time in")
out("    twenty. The bound is conservative (the cuts overlap heavily, and rpart's minimum node size excludes some), so it neither shows")
out("    that the split is a product of the search nor that it survives a formal correction. It concerns these 31 ponds, not new ponds.")

# ----------------------------------------------------------------------------------------------------------------------
rule("3. Pairs with the road-density tree: every table that fits the published counts")
out("  Unknown: how the 12 ponds with low road density (10 without, 2 with Bluegill) are spread over the three end nodes of tree A.")
out("  x1, x2, x3 = ponds WITHOUT Bluegill and low road density in the three end nodes of tree A; y1, y2, y3 = the same WITH Bluegill.")


def tables(use_figure):
    for x2 in range(0, TREE_A[1][1] + 1):
        for x3 in range(0, TREE_A[2][1] + 1):
            x1 = TREE_B[0][1] - x2 - x3
            if not 0 <= x1 <= TREE_A[0][1]:
                continue
            # the ponds with high road density must fit into what is left of each end node
            if TREE_A[0][1] - x1 < 0 or TREE_A[1][1] - x2 < 0 or TREE_A[2][1] - x3 < 0:
                continue
            for y2 in range(0, TREE_A[1][2] + 1):
                for y3 in range(0, TREE_A[2][2] + 1):
                    y1 = TREE_B[0][2] - y2 - y3
                    if not 0 <= y1 <= TREE_A[0][2]:
                        continue
                    if use_figure and (x2 or y2):
                        continue
                    yield (x1, x2, x3, y1, y2, y3)


def compare(t):
    """All three pairs for one table. Returns {pair: (both right, both wrong, only first right, only second right)}."""
    x1, x2, x3, y1, y2, y3 = t
    a_abs = [TREE_A[i][1] for i in range(3)]
    a_pre = [TREE_A[i][2] for i in range(3)]
    low_abs, low_pre = [x1, x2, x3], [y1, y2, y3]                    # low road density: tree B says 'absent'
    high_abs = [a - x for a, x in zip(a_abs, low_abs)]               # high road density: tree B says 'present'
    high_pre = [a - y for a, y in zip(a_pre, low_pre)]
    says_a = ["absent", "present", "present"]
    says_c = ["absent", "absent", "present"]
    cells = []                                                       # (has Bluegill, tree A, tree B, tree C, ponds)
    for i in range(3):
        cells += [(False, says_a[i], "absent", says_c[i], low_abs[i]), (False, says_a[i], "present", says_c[i], high_abs[i]),
                  (True, says_a[i], "absent", says_c[i], low_pre[i]), (True, says_a[i], "present", says_c[i], high_pre[i])]
    assert sum(c[4] for c in cells) == PONDS and all(c[4] >= 0 for c in cells)
    result = {}
    for pair, (i, j) in {"A-B": (1, 2), "B-C": (2, 3), "A-C": (1, 3)}.items():
        both_right = both_wrong = first = second = 0
        for cell in cells:
            truth = "present" if cell[0] else "absent"
            r1, r2 = cell[i] == truth, cell[j] == truth
            if r1 and r2:
                both_right += cell[4]
            elif r1:
                first += cell[4]
            elif r2:
                second += cell[4]
            else:
                both_wrong += cell[4]
        result[pair] = (both_right, both_wrong, first, second)
    return result


def summary(use_figure):
    rows = [(t, compare(t)) for t in tables(use_figure)]
    info = {"tables": len(rows)}
    for pair in ("A-B", "B-C", "A-C"):
        cells = [r[1][pair] for r in rows]
        differ = sorted({c[2] + c[3] for c in cells})
        p_values = sorted({mcnemar(c[2], c[3]) for c in cells})
        info[pair] = {
            "differ": differ, "bothRight": (min(c[0] for c in cells), max(c[0] for c in cells)), "bothWrong": (min(c[1] for c in cells), max(c[1] for c in cells)),
            "onlyFirst": (min(c[2] for c in cells), max(c[2] for c in cells)), "onlySecond": (min(c[3] for c in cells), max(c[3] for c in cells)),
            "net": sorted({c[2] - c[3] for c in cells}), "p": (p_values[0], p_values[-1]),
            "byDiffer": {d: next((c, mcnemar(c[2], c[3])) for c in cells if c[2] + c[3] == d) for d in differ},
        }
    return info


def show(info, label):
    out("  %s: %d tables fit.", label, info["tables"])

    def span(bounds):
        first_value, last_value = bounds
        return str(first_value) if first_value == last_value else f"{first_value}-{last_value}"

    for pair, first, second in (("A-B", "visibility", "road density"), ("B-C", "road density", "reservoir"), ("A-C", "visibility", "reservoir")):
        d = info[pair]
        out("    %s  different answer for %s ponds%s; both right %s, both wrong %s, right only with %s %s, right only with %s %s; net %s; exact McNemar p %s",
            pair, "%d" % d["differ"][0] if len(d["differ"]) == 1 else "%d to %d" % (d["differ"][0], d["differ"][-1]),
            "" if len(d["differ"]) == 1 else " (every odd number in between occurs: %s)" % ("yes" if d["differ"] == list(range(d["differ"][0], d["differ"][-1] + 1, 2)) else "no"),
            span(d["bothRight"]), span(d["bothWrong"]), first, span(d["onlyFirst"]), second, span(d["onlySecond"]),
            ", ".join("%+d" % v for v in d["net"]), "%.4f" % float(d["p"][0]) if d["p"][0] == d["p"][1] else "%.4f to %.4f" % (float(d["p"][0]), float(d["p"][1])))


without = summary(False)
show(without, "From the node counts alone")
assert without["A-C"]["differ"] == [only_a + only_c]
out("  The bounds are sharp: each of them is reached by at least one table in the list, and no table outside the list fits the counts.")
out("  Why the numbers move in steps of two: a pond that both trees call 'absent' removes one disagreement on each side.")
out("  A-B: different answers = 19 + 12 - 2 x (ponds both call 'absent'); B-C: 12 + 31 - 2 x (ponds both call 'absent').")

# ----------------------------------------------------------------------------------------------------------------------
rule("4. One more published source: Figure 2A")
x_left, x_right, y_top, y_bottom = FIGURE["frame"]
x_split = x_left + FIGURE["road_split"] / FIGURE["x_max"] * (x_right - x_left)
y_split = y_bottom - FIGURE["visibility_split"] / FIGURE["y_max"] * (y_bottom - y_top)
out("  Figure 2A plots the number of viewshed points against road density for all 64 ponds. In the large PNG of the figure the frame of")
out("  panel A runs from x = %.1f to %.1f px (0 to %.2f m per m2) and from y = %.1f down to %.1f px (0 to %d x 10^4 points), so the two splits",
    x_left, x_right, FIGURE["x_max"], y_bottom, y_top, FIGURE["y_max"])
out("  lie at x = %.1f px and y = %.1f px. One pixel is %.6f m per m2 and %.0f viewshed points.", x_split, y_split, FIGURE["x_max"] / (x_right - x_left), 1e4 * FIGURE["y_max"] / (y_bottom - y_top))
out("  Reading (24 December 2026): left of the road-density split, and up to 8 px (one marker radius) right of it, there is no dark pixel")
out("  above the visibility split apart from the panel letter. A marker is 16 px wide, so a pond in that corner could not be hidden.")
out("  The markers nearest to the road-density split have their centres at 0.00583 and 0.00622 m per m2; their midpoint, 0.006025, is the")
out("  published split of 0.00603, which is how rpart places a cut. The highest marker left of the split has its centre at about")
out("  3.0 x 10^4 points, the one just right of it at 3.4 x 10^4; the split is at 4.27 x 10^4, nine pixels higher.")
out("  Consequence: none of the 12 ponds with low road density is in the high-visibility node of tree A (x2 = y2 = 0). For these ponds")
out("  tree A decides by the reservoir connection alone.")
if any(a.startswith("--figure=") for a in sys.argv[1:]):
    from PIL import Image          # only needed for this optional check
    image = Image.open(next(a for a in sys.argv[1:] if a.startswith("--figure=")).split("=", 1)[1]).convert("L")
    if image.size != FIGURE["size"]:
        out("  --figure: the file is %d x %d px, not %d x %d; the reading was not repeated.", image.size[0], image.size[1], *FIGURE["size"])
    else:
        count = sum(1 for x in range(152, int(x_split) + FIGURE["marker_radius_px"] + 1) for y in range(FIGURE["letter_bottom_px"], int(y_split) + 1) if image.getpixel((x, y)) < 128)
        out("  --figure: dark pixels with x from 152 to %d and y from %d to %d: %d (the reading holds if this is 0).", int(x_split) + FIGURE["marker_radius_px"], FIGURE["letter_bottom_px"], int(y_split), count)
out()
with_figure = summary(True)
show(with_figure, "With the reading of Figure 2A")
out("  What remains unknown is how many of the 12 ponds with low road density receive reservoir water (r = x3 + y3, between 0 and %d).",
    max(t[2] + t[5] for t in tables(True)))
out("  Then A-B differ for 7 + 2r ponds. Neither Figure 2A nor Table 2 shows the reservoir connection of single ponds, and the map of")
out("  Figure 1 is too coarse to assign it. The pair B-C is not narrowed: visibility plays no part in it.")
out("  Table 2 is consistent with the counts: the lower quartile of road density (0.00766) lies above the split (12 of 64 ponds below it).")

# ----------------------------------------------------------------------------------------------------------------------
rule("5. What a paired comparison of the trees can show")
ab, bc = with_figure["A-B"], with_figure["B-C"]
out("  A-B (visibility against road density): tree A is right for 5 more ponds, in every table. The exact McNemar p lies between %.4f and %.4f",
    float(without["A-B"]["p"][0]), float(without["A-B"]["p"][1]))
out("  from the counts alone and between %.4f and %.4f with Figure 2A. No table that fits the published counts gives p below 0.05.", float(ab["p"][0]), float(ab["p"][1]))
out("  B-C (road density against reservoir): 3 more ponds right with road density; p between %.4f and %.4f.", float(bc["p"][0]), float(bc["p"][1]))
out("  A-C: p = %.4f (section 2), for a split chosen on these same ponds.", float(p_ac))
out()
out("  Three reasons why even these p-values are too favourable to the larger tree:")
out("    1. Selection. Each tree is the best of many candidate trees on these 64 ponds. Tree A has three end nodes, trees B and C two.")
out("       A tree with one more split can never be worse than the same tree without it on the ponds it was grown from.")
out("    2. Same sample. Table 3 gives the errors on the ponds used to build the trees. Ten-fold cross-validation was used to choose the")
out("       tree size, but the cross-validated errors are not reported, so the article contains no estimate of the error on new ponds.")
out("    3. Stability. The reported tree is the most frequent one over 50 cross-validation runs; how often the other trees were chosen")
out("       is not reported.")
out("  Reading: the published counts support 'on these ponds the visibility tree made fewer errors'. They do not show that visibility")
out("  predicts better than road density: with the pond-by-pond comparison unknown, the difference of five ponds cannot be told from")
out("  chance under any table that fits, and the comparison is in-sample.")

# ----------------------------------------------------------------------------------------------------------------------
rule("6. Largemouth bass")
wrong_l, hit_present_l, hit_absent_l = performance(TREE_L)
out("  Figure 4 shows one tree, which the article reports for all three indicators (Table 3: the same %d%%, %.2f and %.2f three times).",
    round(100 * wrong_l / PONDS), hit_present_l / 12, hit_absent_l / 52)
out("  If the three trees are the same tree, no pond changes sides: 0 of 64 for every pair. None of the three indicators was used.")

out()
out("Summary")
out("  - Visibility tree against reservoir tree: different answer for exactly %d of 64 ponds; %d errors corrected, %d new errors.", only_a + only_c, only_a, only_c)
out("  - Visibility tree against road-density tree: %d to %d ponds from the node counts alone, %d to %d with Figure 2A; five more right in every case.",
    without["A-B"]["differ"][0], without["A-B"]["differ"][-1], ab["differ"][0], ab["differ"][-1])
out("  - Road-density tree against reservoir tree: %d to %d ponds; three more right with road density.", bc["differ"][0], bc["differ"][-1])
out("  - Which ponds these are is not published. The joint tables used here are hypothetical reconstructions that fit the published counts.")

if any(a.startswith("--values=") for a in sys.argv[1:]):
    def pack(info, pair):
        d = info[pair]
        return {"differ": d["differ"], "bothRight": list(d["bothRight"]), "bothWrong": list(d["bothWrong"]), "onlyFirst": list(d["onlyFirst"]), "onlySecond": list(d["onlySecond"]),
                "net": d["net"], "pMin": float(d["p"][0]), "pMax": float(d["p"][1]),
                "byDiffer": [{"differ": k, "bothRight": c[0], "bothWrong": c[1], "onlyFirst": c[2], "onlySecond": c[3], "p": float(p)} for k, (c, p) in sorted(d["byDiffer"].items())]}

    payload = {
        "ponds": PONDS,
        "trees": {key: {"name": NAMES[key], "saysAbsent": sum(a + p for _, a, p, says in tree if says == "absent"), "wrong": performance(tree)[0]} for key, tree in (("A", TREE_A), ("B", TREE_B), ("C", TREE_C))},
        "pairs": {pair: {"first": pair[0], "second": pair[2], "countsOnly": pack(without, pair), "withFigure2A": pack(with_figure, pair)} for pair in ("A-C", "A-B", "B-C")},
        "tables": {"countsOnly": without["tables"], "withFigure2A": with_figure["tables"]},
        "split": {"fisherP": float(fisher), "candidateCuts": CANDIDATE_CUTS, "boundAfterSearch": min(1.0, float(fisher) * CANDIDATE_CUTS)},
        "figure2A": {"roadSplitPx": x_split, "visibilitySplitPx": y_split, "nearestCentres": [0.00583, 0.00622], "midpoint": 0.006025, "publishedSplit": 0.00603,
                     "highestLeftOfSplit": 30400, "nearestRightOfSplit": 33800, "visibilitySplit": 42669},
        "bass": {"differ": 0},
    }
    target = next(a for a in sys.argv[1:] if a.startswith("--values=")).split("=", 1)[1]
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=1)
        handle.write("\n")
    out()
    out("Values written to %s", target)
