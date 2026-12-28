#!/usr/bin/env python3
"""
Own check for Drake et al. (2005): what the reported tests can and cannot say,
worked out from the design and the published numbers alone.

No data of the experiment are used: none could be obtained (the three files that
the authors' laboratory page lists for this article returned 'not found' on
24 December 2026). Where numbers are invented to verify a piece of algebra,
they are labelled SYNTHETIC; where a value is assumed because the article does
not give it, it is labelled HYPOTHETICAL.

Sections
    1. The design: 16 combinations, their immigration rates, the combinations
       that share a rate, and how many animals each was due to receive.
    2. Final population size against change from the initial size: an exact
       identity for linear regression, verified on synthetic numbers.
    3. What the reported p = 0.928 for inoculum size does and does not test.
    4. Comparing two ways of reaching the same rate: the contrast that the
       hypothesis is about, and which published tests correspond to it.
    5. Tests that can be rebuilt from the log-likelihoods of Table 2.
    6. Scale: final sizes against the number of animals introduced.

Sources (Drake, Baggenstos & Lodge 2005, Biology Letters 1:480-483)
    2(a) Experiment and Table 1: factors, levels, rate = size x frequency;
    animals added to persisting populations after counting, none to extinct ones.
    2(b)(i): the realized population growth rate is defined there as final minus
    initial population size; expected signs; multiple linear regression.
    3(a): results are reported for 'final population size'.
    Table 2: p-values and negative log-likelihoods of five Cox models.
    Figure 1: average population size after 41 days, axis from 0 to 16.

Usage:  python3 analysis/drake_design_check.py
Requirements: Python 3.9 or later, standard library only.
"""
import math
from fractions import Fraction as F
from itertools import combinations

SIZES = (2, 4, 6, 8)            # animals per introduction event
INTERVALS = (2, 4, 6, 8)        # days between two events; frequency = 1 / interval per day (the scale of Figure 1)
LAST_DAY = 41                   # final count; animals are added after counting, so additions up to day 40 can be counted
REPLICATES = 7
TABLE_2 = {                     # Cox models: p-values as printed (None = term not in the model) and negative log-likelihood
    1: {"size": "0.23", "frequency": "0.17", "rate": "0.61", "nll": "42.97"},
    2: {"size": "0.51", "frequency": None, "rate": "0.045", "nll": "44.18"},
    3: {"size": None, "frequency": "0.28", "rate": "0.055", "nll": "43.57"},
    4: {"size": "0.032", "frequency": "0.035", "rate": None, "nll": "43.09"},
    5: {"size": None, "frequency": None, "rate": "0.0085", "nll": "44.40"},
}


def events_before_final_count(interval, first_day):
    """Events on first_day, first_day + interval, ... up to day 40."""
    return (LAST_DAY - 1 - first_day) // interval + 1


def solve(matrix, rhs):
    """Exact solution of a square linear system (fractions, Gauss-Jordan)."""
    n = len(matrix)
    a = [list(map(F, row)) + [F(b)] for row, b in zip(matrix, rhs)]
    for col in range(n):
        pivot = next(r for r in range(col, n) if a[r][col] != 0)
        a[col], a[pivot] = a[pivot], a[col]
        a[col] = [v / a[col][col] for v in a[col]]
        for r in range(n):
            if r != col and a[r][col] != 0:
                a[r] = [v - a[r][col] * w for v, w in zip(a[r], a[col])]
    return [row[-1] for row in a]


def least_squares(columns, y):
    """Exact ordinary least squares: coefficients and residual sum of squares."""
    k = len(columns)
    xtx = [[sum(a * b for a, b in zip(columns[i], columns[j])) for j in range(k)] for i in range(k)]
    xty = [sum(a * b for a, b in zip(columns[i], y)) for i in range(k)]
    beta = solve(xtx, xty)
    fitted = [sum(beta[j] * columns[j][i] for j in range(k)) for i in range(len(y))]
    return beta, sum((v - f) ** 2 for v, f in zip(y, fitted))


def incomplete_beta(a, b, x):
    """Regularised incomplete beta function by a continued fraction (Lentz's method)."""
    if x <= 0:
        return 0.0
    if x >= 1:
        return 1.0
    front = math.exp(math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1 - x))
    if x > (a + 1) / (a + b + 2):
        return 1 - incomplete_beta(b, a, 1 - x)
    tiny, c, d = 1e-300, 1.0, 1 - (a + b) * x / (a + 1)
    d = 1 / (d if abs(d) > tiny else tiny)
    result = d
    for m in range(1, 400):
        for numerator in (m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))):
            d = 1 + numerator * d
            d = 1 / (d if abs(d) > tiny else tiny)
            c = 1 + numerator / c
            c = c if abs(c) > tiny else tiny
            result *= d * c
        if abs(d * c - 1) < 1e-15:
            break
    return front * result / a


def two_sided_p(t, df):
    """Two-sided p-value of a t statistic."""
    return incomplete_beta(df / 2, 0.5, df / (df + t * t))


def t_for_p(p, df):
    """Absolute t statistic that has the given two-sided p-value (bisection)."""
    low, high = 0.0, 50.0
    for _ in range(200):
        middle = (low + high) / 2
        low, high = (middle, high) if two_sided_p(middle, df) > p else (low, middle)
    return (low + high) / 2


def chi_square_p(x, df):
    """Upper tail of the chi-square distribution for 1 or 2 degrees of freedom."""
    return math.erfc(math.sqrt(x / 2)) if df == 1 else math.exp(-x / 2)


def main():
    ok = True
    print("Own check: design and reported tests of Drake et al. (2005)")

    print("\n1. The design")
    cells = [(s, k) for k in INTERVALS for s in SIZES]
    rates = {cell: F(cell[0], cell[1]) for cell in cells}
    distinct = sorted(set(rates.values()))
    print(f"  {len(cells)} combinations of {len(SIZES)} sizes and {len(INTERVALS)} intervals, {REPLICATES} populations each = {len(cells) * REPLICATES} populations.")
    print(f"  Immigration rate = animals per event x events per day: {len(distinct)} distinct rates ({', '.join(str(r) for r in distinct)} per day).")
    shared = {r: [c for c in cells if rates[c] == r] for r in distinct if sum(rates[c] == r for c in cells) > 1}
    ok = ok and len(distinct) == 11 and sum(len(v) for v in shared.values()) == 8
    for r, members in shared.items():
        print(f"    rate {r}: " + "; ".join(f"{s} every {k} days" for s, k in members))
    print(f"  A rate reached by more than one combination: {len(shared)} rates, {sum(len(v) for v in shared.values())} of the 16 combinations.")
    print("  The initial population is the first event, so the initial size equals the animals per event (2, 4, 6 or 8).")
    print("  Animals due before the final count (planned, not realised). The article does not give the days of the events;")
    print("  both columns are ASSUMPTIONS about the calendar: first event on day 0, or on day 1; last possible addition on day 40.")
    print(f"    {'combination':<22} {'rate':>5} {'events (day 0)':>15} {'animals':>8} {'events (day 1)':>15} {'animals':>8}")
    for s, k in sorted(cells, key=lambda c: (rates[c], c[0])):
        e0, e1 = events_before_final_count(k, 0), events_before_final_count(k, 1)
        print(f"    {f'{s} every {k} days':<22} {str(rates[(s, k)]):>5} {e0:>15} {s * e0:>8} {e1:>15} {s * e1:>8}")
    for r, members in shared.items():
        totals = sorted({s * events_before_final_count(k, 0) for s, k in members})
        print(f"  Same rate {r}, planned animals (first event on day 0): {', '.join(map(str, totals))}. Equal rates are not exactly equal totals.")
    print("  Realised totals are lower wherever a population died out: no animals were added to extinct populations (12 of 112).")
    print("  The article does not report which combinations these were, so realised totals cannot be reconstructed.")

    print("\n2. Final size against change from the initial size (SYNTHETIC numbers, used only to verify the algebra)")
    print("  If the initial size is itself a predictor of a linear regression, subtracting it from the outcome changes nothing")
    print("  except its own coefficient, which falls by exactly one: regressing (y - s) on X gives the coefficients of y minus those of s on X,")
    print("  and s on X is 1 for itself and 0 for all other columns.")
    seed = 20261224
    y = []
    for _ in cells:                                   # one made-up final size per combination, from a fixed linear congruential generator
        seed = (1103515245 * seed + 12345) % 2 ** 31
        y.append(F(seed % 17))
    s_col = [F(s) for s, _ in cells]
    f_col = [F(1, k) for _, k in cells]
    r_col = [a * b for a, b in zip(s_col, f_col)]
    columns = [[F(1)] * len(cells), s_col, f_col, r_col]
    beta_final, rss_final = least_squares(columns, y)
    beta_change, rss_change = least_squares(columns, [v - s for v, s in zip(y, s_col)])
    differences = [b - a for a, b in zip(beta_final, beta_change)]
    identity = differences == [0, -1, 0, 0] and rss_final == rss_change
    ok = ok and identity
    print(f"    coefficient differences (change minus final) for intercept, size, frequency, rate: {', '.join(str(d) for d in differences)}")
    print(f"    residual sums of squares identical: {'yes' if rss_final == rss_change else 'NO'}  ->  identity holds exactly: {'yes' if identity else 'NO'}")
    log_columns = [columns[0], [F(round(math.log(s) * 10 ** 6), 10 ** 6) for s, _ in cells], f_col, r_col]
    beta_log_final, _ = least_squares(log_columns, y)
    beta_log_change, _ = least_squares(log_columns, [v - s for v, s in zip(y, s_col)])
    log_differences = [float(b - a) for a, b in zip(beta_log_final, beta_log_change)]
    print("    with log(size) as the predictor instead, the same subtraction shifts every coefficient: "
          + ", ".join(f"{d:+.4f}" for d in log_differences))
    print("  Conditions for the identity: an ordinary linear model; the initial size (animals per event) entered untransformed, or as")
    print("  a factor; the same populations in both analyses. The article says 'multiple linear regression' and names no transformation.")
    print("  Consequence: for the rate and the frequency it does not matter whether final size or the change was analysed (same")
    print("  coefficient, same standard error, same p-value). For the animals per event it matters completely.")

    print("\n3. What the reported p = 0.928 for the animals per event tests")
    df = len(cells) * REPLICATES - 4
    t = t_for_p(0.928, df)
    print("  2(b)(i) states the hypothesis for the realised growth (final minus initial size): a negative coefficient.")
    print("  Section 3(a) gives p = 0.928 for group size in the final-count model.")
    print(f"  If final size was the outcome, the test is of 'coefficient = 0', and p = 0.928 means the estimate lies {t:.4f} standard")
    print(f"  errors from zero (HYPOTHETICAL degrees of freedom {df}: 112 populations, four coefficients; the article gives none).")
    print("  The hypothesis about growth corresponds to 'coefficient on final size = 1' against 'below 1', which was not tested.")
    print("  The estimate for growth is then the reported one minus 1, about -1 animal per additional animal introduced at the start;")
    print("  whether that differs from zero depends on the standard error, which is not published (HYPOTHETICAL values):")
    print(f"    {'standard error':>15} {'t for growth, from':>20} {'to':>8} {'two-sided p from':>18} {'to':>10}")
    for se in (0.1, 0.25, 0.5, 1.0, 2.0):
        t_low, t_high = -t - 1 / se, t - 1 / se
        p_values = sorted((two_sided_p(t_low, df), two_sided_p(t_high, df)))
        print(f"    {se:>15} {t_low:>20.3f} {t_high:>8.3f} {p_values[0]:>18.2e} {p_values[1]:>10.2e}")
    print("  If instead the change was the outcome and 3(a) names it loosely, p = 0.928 does test the hypothesis and finds nothing;")
    print("  final size would then rise by about one animal per animal introduced at the start, which is arithmetic, not growth.")
    print("  The article does not allow one to decide between the two readings.")

    print("\n4. Two ways of reaching the same rate: the contrast behind the hypothesis")
    print("  With a linear predictor b0 + bs*s + bf*f + br*s*f (s animals per event, f events per day), two combinations with the")
    print("  same rate differ by  (s1 - s2)*bs + (f1 - f2)*bf ; the rate term cancels.")
    pairs = 0
    for r, members in shared.items():
        for (s1, k1), (s2, k2) in combinations(sorted(members, key=lambda c: -c[0]), 2):
            pairs += 1
            ds, dfreq = s1 - s2, F(1, k1) - F(1, k2)
            print(f"    rate {str(r):>3}: {s1} every {k1} days minus {s2} every {k2} days = {ds:+d}*bs {'+' if dfreq > 0 else '-'} {abs(dfreq)}*bf")
    example = (8 - 2, F(1, 8) - F(1, 2))
    ok = ok and example == (6, F(-3, 8)) and pairs == 8
    print(f"  Eight animals every eight days against two every two days: {example[0]}*bs - {abs(example[1])}*bf, as stated in the task.")
    print("  What the published tests correspond to:")
    print("    model with rate and size only (Cox model 2): the contrast is (s1 - s2)*bs, so the test of bs IS the test of the contrast.")
    print("    model with rate and frequency only (Cox model 3): the contrast is (f1 - f2)*bf, so the test of bf is the test of the contrast.")
    print("    model with rate, size and frequency (Cox model 1; the linear regression of 3(a), as far as it is described): the contrast")
    print("    mixes bs and bf. Neither single p-value tests it; the estimates and their covariance would be needed, and are not published.")
    print("  Scales: animals (linear regression), log-odds of being alive on day 41 (logistic regression), log hazard of extinction")
    print("  (Cox regression, where a positive coefficient means EARLIER extinction). Table 2 prints p-values without coefficients,")
    print("  so the direction of no term in it can be read from the table.")
    print("  Model 1 as a linear model in s, f and s*f can separate the three terms only through their functional form: on a log scale")
    print("  log(rate) = log(s) + log(f) exactly, and the three would be collinear.")

    print("\n5. Tests rebuilt from the negative log-likelihoods of Table 2 (our calculation; 12 extinctions, so approximate)")
    print("  Twice the difference between two nested models is compared with a chi-square distribution. The printed values have")
    print("  two decimals, so each statistic is known to within 0.02; the p-value is given for the printed values and that range.")
    nested = [(5, 1, 2, "size and frequency, jointly, beyond the rate", None), (5, 2, 1, "size beyond the rate", TABLE_2[2]["size"]),
              (5, 3, 1, "frequency beyond the rate", TABLE_2[3]["frequency"]), (4, 1, 1, "rate beyond size and frequency", TABLE_2[1]["rate"]),
              (2, 1, 1, "frequency beyond rate and size", TABLE_2[1]["frequency"]), (3, 1, 1, "size beyond rate and frequency", TABLE_2[1]["size"])]
    for small, large, dof, label, wald in nested:
        statistic = 2 * (F(TABLE_2[small]["nll"]) - F(TABLE_2[large]["nll"]))
        low, high = max(F(0), statistic - F(2, 100)), statistic + F(2, 100)
        p, p_high, p_low = chi_square_p(float(statistic), dof), chi_square_p(float(low), dof), chi_square_p(float(high), dof)
        print(f"    model {small} against model {large} ({label}): {float(statistic):.2f} on {dof} df, p = {p:.3f} ({p_low:.3f} to {p_high:.3f})"
              + (f"; printed p of that term: {wald}" if wald else ""))
    joint = chi_square_p(float(2 * (F(TABLE_2[5]["nll"]) - F(TABLE_2[1]["nll"]))), 2)
    ok = ok and abs(joint - 0.2393) < 0.0005
    print("  The joint test asks the question of the hypothesis most directly: does the way a rate is split add anything? It does not")
    print("  reach the usual threshold. With 12 extinctions that says little about how large such an effect could be.")
    print("  The largest model has the highest likelihood by construction; the caption's 'marginally support model 1' is not a test.")
    print("  The rate alone (model 5) cannot be tested this way: the log-likelihood of the model without any term is not published.")

    print("\n6. Scale of the outcome")
    planned = [s * events_before_final_count(k, 0) for s, k in cells]
    print("  Figure 1 plots the average population size after 41 days on an axis from 0 to 16; no average exceeds it.")
    print(f"  Animals due before the final count: {min(planned)} to {max(planned)} per population (first event on day 0).")
    print("  Final populations were thus far smaller than the number of animals put in. A final size that rises with the rate is what")
    print("  a steady inflow produces even without any reproduction, so 'final size' measures a stock that is being topped up.")
    print("  The change from the initial size is the article's own definition of growth; the change net of all animals added would")
    print("  measure growth in the usual sense and cannot be computed without the data.")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
