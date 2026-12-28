#!/usr/bin/env python3
"""
Own check for Kizuka et al. (2014): the pond counts of the published
classification trees, what they imply, and what they do not.

Sections
    1. The counts read from the node labels of Figures 3A, 3B, 3C and 4
       reproduce the performance values of the article's Table 3.
    2. For the three Bluegill trees: the four cells of each confusion table
       and the measures that follow from them.
    3. What visibility adds to the reservoir connection (Figure 3A against 3C).
    4. Which tree is best depends on how the two kinds of error are weighted;
       exact weights at which the preferred strategy changes, including two
       trivial strategies as a reference.
    5. The Largemouth bass tree against the rule that always says 'absent',
       under four measures of performance.
    6. How the end nodes were labelled 'present' or 'absent': which simple
       rules reproduce the published labels.
    7. What these numbers are evidence of.

Why this check exists
    The application shows how many ponds fall on each side of every split and
    in how many of them the fish was caught. If the counts are read correctly
    they must reproduce Table 3. Sections 2 to 4 are arithmetic on those
    counts; nothing in them is reported by the article.

Sources (all open access, https://doi.org/10.1371/journal.pone.0099709)
    Results, 'Invasive fish species' and Table 1: Bluegill caught in 40 of 64
    ponds, Largemouth bass in 12 of 64.
    Figure 3A, 3B, 3C and Figure 4: node counts of the trees.
    Table 3: misclassification, sensitivity, specificity.
    Materials and Methods, 'Statistical analysis': rpart 3.1-53 in R 2.15.0;
    tree size chosen by ten-fold cross-validation with the 1-SE rule, repeated
    50 times; performance computed for all 64 ponds. Class priors, a loss
    matrix or a probability threshold are not mentioned.

Usage:  python3 analysis/kizuka_tree_check.py
Requirements: Python 3.9 or later, standard library only. All arithmetic is exact (fractions).
"""
from fractions import Fraction as F

# Each tree is written as its end nodes:
# (description, ponds in the node, ponds in which the fish was caught, what the tree predicts for the node).
TREES = {
    "A": {
        "name": "Bluegill, tree offered visibility (Figure 3A)",
        "species": "Bluegill",
        "printed": {"misclassification": 17, "sensitivity": "0.93", "specificity": "0.67"},
        "nodes": [
            ("receives reservoir water, directly or indirectly", 33, 27, True),
            ("no reservoir water; visibility at or above 42,669 viewshed points", 12, 10, True),
            ("no reservoir water; visibility below 42,669 viewshed points", 19, 3, False),
        ],
    },
    "B": {
        "name": "Bluegill, tree offered road density (Figure 3B)",
        "species": "Bluegill",
        "printed": {"misclassification": 25, "sensitivity": "0.95", "specificity": "0.42"},
        "nodes": [
            ("road density at or above 0.00603", 52, 38, True),
            ("road density below 0.00603", 12, 2, False),
        ],
    },
    "C": {
        "name": "Bluegill, tree offered urban land (Figure 3C: reservoir connection only)",
        "species": "Bluegill",
        "printed": {"misclassification": 30, "sensitivity": "0.68", "specificity": "0.75"},
        "nodes": [
            ("receives reservoir water, directly or indirectly", 33, 27, True),
            ("no reservoir water", 31, 13, False),
        ],
    },
    "L": {
        "name": "Largemouth bass, all three trees (Figure 4)",
        "species": "Largemouth bass",
        "printed": {"misclassification": 39, "sensitivity": "0.92", "specificity": "0.54"},
        "nodes": [
            ("chlorophyll a below 38.25 micrograms per litre", 35, 11, True),
            ("chlorophyll a at or above 38.25 micrograms per litre", 29, 1, False),
        ],
    },
}
PONDS = 64
CAUGHT = {"Bluegill": 40, "Largemouth bass": 12}


def half_up(value, digits):
    """Round an exact fraction to a fixed number of decimals, halves away from zero, and return it as text."""
    scaled = value * 10 ** digits
    whole = (scaled.numerator * 2 + scaled.denominator) // (2 * scaled.denominator)
    text = f"{whole:0{digits + 1}d}"
    return text if digits == 0 else f"{text[:-digits]}.{text[-digits:]}"


def confusion(nodes):
    """True positives, false positives, false negatives and true negatives of a tree given by its end nodes."""
    return {
        "TP": sum(k for _, _, k, predicted in nodes if predicted),
        "FP": sum(n - k for _, n, k, predicted in nodes if predicted),
        "FN": sum(k for _, _, k, predicted in nodes if not predicted),
        "TN": sum(n - k for _, n, k, predicted in nodes if not predicted),
    }


def measures(c):
    """Measures that follow from the four cells, as exact fractions (None where a denominator is zero)."""
    def ratio(a, b):
        return F(a, b) if b else None
    total = c["TP"] + c["FP"] + c["FN"] + c["TN"]
    sensitivity = ratio(c["TP"], c["TP"] + c["FN"])
    specificity = ratio(c["TN"], c["TN"] + c["FP"])
    return {
        "misclassification": F(c["FP"] + c["FN"], total),
        "sensitivity": sensitivity,
        "specificity": specificity,
        "balanced accuracy": None if sensitivity is None or specificity is None else (sensitivity + specificity) / 2,
        "positive predictive value": ratio(c["TP"], c["TP"] + c["FP"]),
        "negative predictive value": ratio(c["TN"], c["TN"] + c["FN"]),
        "Youden's J": None if sensitivity is None or specificity is None else sensitivity + specificity - 1,
    }


def show(value):
    return "undefined" if value is None else f"{value.numerator}/{value.denominator} = {float(value):.4f}"


def weighted_cost(c, w):
    """Cost of a strategy when a missed pond with fish weighs w and a false alarm weighs 1 - w."""
    return w * c["FN"] + (1 - w) * c["FP"]


def crossing(c1, c2):
    """Weight on false negatives at which two strategies cost the same, or None if they never or always do."""
    slope = (c1["FN"] - c1["FP"]) - (c2["FN"] - c2["FP"])
    return None if slope == 0 else F(c2["FP"] - c1["FP"], slope)


def best_by_weight(strategies):
    """Intervals of the weight on false negatives (0 to 1) and the strategy that is cheapest on each."""
    points = {F(0), F(1)}
    names = list(strategies)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            w = crossing(strategies[a], strategies[b])
            if w is not None and 0 < w < 1:
                points.add(w)
    cuts = sorted(points)
    intervals = []
    for low, high in zip(cuts, cuts[1:]):
        middle = (low + high) / 2
        best = min(names, key=lambda name: weighted_cost(strategies[name], middle))
        if intervals and intervals[-1][2] == best:
            intervals[-1] = (intervals[-1][0], high, best)
        else:
            intervals.append((low, high, best))
    return intervals


def main():
    print("Own check: the classification trees in Kizuka et al. (2014)")
    all_agree = True

    print("\n1. Node counts against Table 3")
    cells = {}
    for key, tree in TREES.items():
        nodes = tree["nodes"]
        ponds = sum(n for _, n, _, _ in nodes)
        caught = sum(k for _, _, k, _ in nodes)
        c = cells[key] = confusion(nodes)
        m = measures(c)
        printed = tree["printed"]
        agree = (ponds == PONDS and caught == CAUGHT[tree["species"]]
                 and half_up(m["misclassification"] * 100, 0) == str(printed["misclassification"])
                 and half_up(m["sensitivity"], 2) == printed["sensitivity"]
                 and half_up(m["specificity"], 2) == printed["specificity"])
        all_agree = all_agree and agree
        print(f"\n  {tree['name']}")
        for label, n, k, predicted in nodes:
            print(f"    {k:>2} of {n:>2} ponds with the fish ({100 * k / n:3.0f}%), predicted {'present' if predicted else 'absent '}: {label}")
        print(f"    ponds {ponds} (article: {PONDS}); ponds with the fish {caught} (article: {CAUGHT[tree['species']]})")
        print(f"    misclassified: {c['FP'] + c['FN']} of {ponds} = {float(m['misclassification']) * 100:.1f}%   (Table 3: {printed['misclassification']}%)")
        print(f"    sensitivity:   {c['TP']} of {caught} = {float(m['sensitivity']):.3f}   (Table 3: {printed['sensitivity']})")
        print(f"    specificity:   {c['TN']} of {ponds - caught} = {float(m['specificity']):.3f}   (Table 3: {printed['specificity']})")
        print(f"    agrees with Table 3: {'yes' if agree else 'NO'}")

    print("\n2. The three Bluegill trees: confusion tables and what follows from them")
    print("   (TP: fish caught and predicted present; FP: not caught, predicted present; FN: caught, predicted absent; TN: neither)")
    for key in "ABC":
        c = cells[key]
        print(f"\n  Tree {key}: TP {c['TP']}, FP {c['FP']}, FN {c['FN']}, TN {c['TN']}")
        for name, value in measures(c).items():
            print(f"    {name:<26} {show(value)}")
    print("\n  Two reference strategies that use no pond property at all:")
    reference = {
        "always 'present'": {"TP": 40, "FP": 24, "FN": 0, "TN": 0},
        "always 'absent'": {"TP": 0, "FP": 0, "FN": 40, "TN": 24},
    }
    for name, c in reference.items():
        m = measures(c)
        print(f"    {name}: misclassified {show(m['misclassification'])}, balanced accuracy {show(m['balanced accuracy'])}")
    print("  Tree C misclassifies 19 ponds, the strategy always 'present' 24: the reservoir connection alone gains five ponds.")

    print("\n3. What visibility adds to the reservoir connection (Figure 3A against 3C)")
    a, c = cells["A"], cells["C"]
    print("  Both trees start with the same split, and tree C stops there. Tree A divides the 31 ponds without reservoir water")
    print("  once more. Every pond therefore has a known class in both trees, and the changes can be counted exactly:")
    high_visibility = TREES["A"]["nodes"][1]
    moved_to_true_positive = high_visibility[2]
    moved_to_false_positive = high_visibility[1] - high_visibility[2]
    print(f"    ponds whose predicted class changes: {high_visibility[1]} (the node 'no reservoir water, visibility at or above the threshold')")
    print(f"    of these, fish caught: {moved_to_true_positive}  (false negative in C, true positive in A)")
    print(f"    of these, no fish caught: {moved_to_false_positive}  (true negative in C, false positive in A)")
    net = moved_to_true_positive - moved_to_false_positive
    print(f"    net gain in correctly classified ponds: {net} of {PONDS} = {float(F(net, PONDS)) * 100:.1f} percentage points")
    consistent = (a["TP"] - c["TP"] == moved_to_true_positive and a["FP"] - c["FP"] == moved_to_false_positive
                  and (c["FP"] + c["FN"]) - (a["FP"] + a["FN"]) == net)
    all_agree = all_agree and consistent
    print(f"    consistent with the two confusion tables: {'yes' if consistent else 'NO'}")
    print("  Which ponds these are is not published: the article gives counts per node, not a list of ponds.")
    print("  Tree B is different. Its split (road density) is not nested in the other trees, and the article does not show how")
    print("  the ponds of one tree fall into the nodes of another. Only the totals of B can be compared with A and C.")
    b = cells["B"]
    low = max(0, a["TP"] + b["TP"] - CAUGHT["Bluegill"])
    print(f"    ponds with fish classed 'present' by both A and B: at least {low}, at most {min(a['TP'], b['TP'])} (bounds from the totals alone)")

    print("\n4. Which strategy is best depends on how the two errors are weighted")
    print("  Cost = w x (ponds with fish that are missed) + (1 - w) x (ponds without fish that are flagged), 0 <= w <= 1.")
    strategies = {"tree A": cells["A"], "tree B": cells["B"], "tree C": cells["C"], **reference}
    for name, c in strategies.items():
        print(f"    {name:<17} missed {c['FN']:>2}, flagged {c['FP']:>2}; cost at w = 1/2: {show(weighted_cost(c, F(1, 2)))}")
    print("  Weights at which two strategies cost the same:")
    names = list(strategies)
    for i, first in enumerate(names):
        for second in names[i + 1:]:
            w = crossing(strategies[first], strategies[second])
            if w is not None and 0 < w < 1:
                print(f"    {first} = {second} at w = {show(w)}")
    print("  Cheapest strategy by weight on missed ponds:")
    intervals = best_by_weight(strategies)
    for low, high, best in intervals:
        print(f"    from {show(low)} to {show(high)}: {best}")
    never = [name for name in names if name not in {best for _, _, best in intervals}]
    print(f"  Never the cheapest for any weight: {', '.join(never) if never else 'none'}.")
    print("  Among the three trees alone:")
    for low, high, best in best_by_weight({name: strategies[name] for name in ("tree A", "tree B", "tree C")}):
        print(f"    from {show(low)} to {show(high)}: {best}")

    print("\n5. Largemouth bass: the published tree against the rule that always says 'absent'")
    bass = cells["L"]
    always_absent = {"TP": 0, "FP": 0, "FN": CAUGHT["Largemouth bass"], "TN": PONDS - CAUGHT["Largemouth bass"]}
    always_present = {"TP": CAUGHT["Largemouth bass"], "FP": PONDS - CAUGHT["Largemouth bass"], "FN": 0, "TN": 0}
    print(f"  Published tree: TP {bass['TP']}, FP {bass['FP']}, FN {bass['FN']}, TN {bass['TN']}")
    print(f"    {'measure':<20} {'published tree':>22} {'always absent':>22} {'always present':>22}")
    rows = [("accuracy", lambda c: 1 - measures(c)["misclassification"]), ("sensitivity", lambda c: measures(c)["sensitivity"]),
            ("specificity", lambda c: measures(c)["specificity"]), ("balanced accuracy", lambda c: measures(c)["balanced accuracy"])]
    for label, pick in rows:
        values = [pick(c) for c in (bass, always_absent, always_present)]
        print(f"    {label:<20} " + " ".join(f"{show(v):>22}" for v in values))
    print("  Bass were caught in 12 of 64 ponds, so the rule 'always absent' is right in 52 ponds and the published tree in 39.")
    print("  By accuracy the tree is worse than using no information; by balanced accuracy it is better. Which is the right")
    print("  yardstick depends on what an error costs, and the article does not say.")
    w = crossing(bass, always_absent)
    print(f"  With the weighted cost of section 4, the tree beats 'always absent' when missed ponds weigh more than w = {show(w)}.")
    print("  The same comparison for Bluegill (40 of 64 ponds): 'always present' is right in 40 ponds, tree C in 45, tree B in 48, tree A in 53.")

    print("\n6. How the end nodes were labelled")
    print("  Two simple rules: 'majority' labels a node 'present' if the fish was caught in more than half of its ponds;")
    print("  'above prevalence' labels it 'present' if the share in the node exceeds the share among all 64 ponds.")
    majority_ok = prevalence_ok = True
    for key, tree in TREES.items():
        prevalence = F(CAUGHT[tree["species"]], PONDS)
        for label, n, k, predicted in tree["nodes"]:
            share = F(k, n)
            by_majority, by_prevalence = share > F(1, 2), share > prevalence
            majority_ok = majority_ok and by_majority == predicted
            prevalence_ok = prevalence_ok and by_prevalence == predicted
            print(f"    tree {key}: {k:>2} of {n:>2} ({float(share) * 100:4.1f}%; prevalence {float(prevalence) * 100:4.1f}%)  published: {'present' if predicted else 'absent ':<7}"
                  f"  majority: {'present' if by_majority else 'absent ':<7}{'' if by_majority == predicted else ' <- differs'}"
                  f"  above prevalence: {'present' if by_prevalence else 'absent '}{'' if by_prevalence == predicted else ' <- differs'}")
    print(f"  'Majority' reproduces every published label: {'yes' if majority_ok else 'no'}. 'Above prevalence' does: {'yes' if prevalence_ok else 'no'}.")
    print("  No single cut-off on the share can do it either: 13 of 31 (41.9%) is labelled 'absent' and 11 of 35 (31.4%) 'present'.")
    print("  'Above prevalence' is what a classification tree does when the two classes are given equal prior weight, and it then")
    print("  minimises the balanced error instead of the number of misclassified ponds. That setting is compatible with every label")
    print("  and with the choice of the bass tree (with the default weights its only split would not reduce the error at all).")
    print("  The article does not state which priors or losses were used, so this is an explanation that fits, not a documented fact.")

    print("\n7. What these numbers are evidence of")
    print("  Fit to the sample: all values above are computed on the 64 ponds from which the trees were built.")
    print("  Cross-validation: used to choose the size of each tree, not to estimate how well it predicts.")
    print("  Prediction of new ponds: not tested; no pond outside the sample was classified.")
    print("  Use of an indicator for predicting where the fish is found: supported within the sample for visibility and road density.")
    print("  Validity of the indicator as a measure of propagule pressure: not tested by any of this. No release was observed,")
    print("  so how well visibility tracks the number of fish that people brought to a pond is unknown. A tree can predict")
    print("  presence well for reasons other than arrivals, and badly although arrivals matter.")
    return 0 if all_agree else 1


if __name__ == "__main__":
    raise SystemExit(main())
