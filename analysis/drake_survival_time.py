#!/usr/bin/env python3
"""Own check for Drake et al. (2005): how long did the populations persist?

The article reports that 12 of 112 populations went extinct during the 41 days, with a mean time to
extinction of 13.2 days (s.d. 13.3), a minimum of 5 and a maximum of 41 days, and shows the twelve times
as a histogram (Figure 2). The other 100 populations were alive when the experiment ended.

'13.2 days' is the mean over the twelve populations that died. It is not how long populations persisted.
This script reconstructs what the published numbers fix about the twelve times, without assigning a time
to any single population, and computes the quantities that describe all 112: the share alive at each day,
and the mean time alive up to a chosen day (the restricted mean survival time),

    RMST(t) = integral of S(u) du from 0 to t = E[min(T, t)],

where S is the share still alive. Beyond day 41 nothing is observed, so the mean time alive without a
limit cannot be computed from these data.

Sections
  1. What is published
  2. The histogram, and which reading of its classes is possible
  3. Every set of twelve times that the published numbers allow
  4. The share alive, day by day, with what is certain and what is only bounded
  5. Mean time alive up to day t
  6. The persistence share depends on the day the experiment ends
  7. Persistence and time to extinction are two readings of the same twelve events
  8. What cannot be reconstructed
  9. Continued introductions

Everything is our own calculation from numbers printed in the article. No time is assigned to an individual
population: where the article leaves a value open, all admissible values are carried along.

Usage
    python3 analysis/drake_survival_time.py [--values=FILE.json]

Requirements: Python 3.9 or later, standard library only. A few seconds.
"""
import json
import random
import sys
from fractions import Fraction
from itertools import combinations_with_replacement
from math import sqrt

kept = {}


def out(text=""):
    print(text)


def rule(title):
    out()
    out(title)
    out("-" * len(title))


N_ALL = 112
N_EXTINCT = 12
LAST_DAY = 41
MEAN, SD, MINIMUM, MAXIMUM = 13.2, 13.3, 5, 41
# Figure 2: bars at the axis positions 5, 10, 15 and 45, of heights 2, 6, 2 and 2 (read from the figure; the
# heights are whole numbers on a labelled axis and add up to the twelve populations)
BARS = {5: 2, 10: 6, 15: 2, 45: 2}

out("Own check: how long did the populations of Drake et al. (2005) persist?")

rule("1. What is published")
out(f"  {N_EXTINCT} of {N_ALL} populations went extinct during the {LAST_DAY} days ({100 * N_EXTINCT / N_ALL:.1f}%); {N_ALL - N_EXTINCT} were extant at the end.")
out(f"  Times to extinction of the twelve: mean {MEAN} days, s.d. {SD}, minimum {MINIMUM}, maximum {MAXIMUM} (text); a histogram (Figure 2).")
out("  Populations were counted every day. A population found extinct received no further individuals.")
out("  The times of the twelve populations are not listed, and neither are their treatments.")

rule("2. The histogram, and which reading of its classes is possible")
out(f"  Figure 2 has bars at 5, 10, 15 and 45 days, of heights {', '.join(str(v) for v in BARS.values())} (sum {sum(BARS.values())}).")
readings = {
    "each bar is one exact day (5, 10, 15, 45)": lambda label: (label, label),
    "classes labelled by their upper limit, (label - 5, label]": lambda label: (label - 4, label),
    "classes labelled by their lower limit, [label, label + 5)": lambda label: (label, label + 4),
    "classes centred on the label, label - 2 to label + 2": lambda label: (label - 2, label + 2),
}
possible_readings = []
for name, interval in readings.items():
    lows = {label: interval(label)[0] for label in BARS}
    highs = {label: min(interval(label)[1], LAST_DAY) for label in BARS}
    reasons = []
    if any(lows[label] > LAST_DAY for label in BARS):
        reasons.append("a class lies wholly after day 41")
    elif not (min(lows.values()) <= MINIMUM <= highs[min(BARS)]):
        reasons.append("the smallest time, 5, is not in the first class")
    if not reasons and not (lows[max(BARS)] <= MAXIMUM <= highs[max(BARS)]):
        reasons.append("the largest time, 41, is not in the last class")
    out(f"    {name:<58} {'possible' if not reasons else 'not possible: ' + '; '.join(reasons)}")
    if not reasons:
        possible_readings.append(name)
kept["possible_readings_of_the_histogram"] = possible_readings
out("  With whole days, a minimum of 5 and a maximum of 41, only the classes (0, 5], (5, 10], (10, 15] and (40, 45] fit.")
out("  The first class then holds two populations that went extinct on day 5 or earlier, and the minimum is 5: both on day 5.")
out("  The last class holds two populations between day 41 and day 45, and nothing was observed after day 41: both on day 41.")
out("  Four of the twelve times are therefore fixed by the published numbers: 5, 5, 41, 41.")
out("  The other eight are known by class only: six between day 6 and day 10, two between day 11 and day 15.")

rule("3. Every set of twelve times that the published numbers allow")
fixed = [5, 5, 41, 41]
admissible = []
count_all = 0
for six in combinations_with_replacement(range(6, 11), 6):
    for two in combinations_with_replacement(range(11, 16), 2):
        count_all += 1
        times = fixed + list(six) + list(two)
        total = sum(times)
        mean = Fraction(total, N_EXTINCT)
        variance = sum((Fraction(t) - mean) ** 2 for t in times) / (N_EXTINCT - 1)
        admissible.append((total, float(mean), sqrt(variance), sqrt(variance * (N_EXTINCT - 1) / N_EXTINCT), times))
out(f"  Sets of twelve whole-day times that fit the histogram, the minimum and the maximum: {count_all}.")
sums = sorted({a[0] for a in admissible})
out(f"  Their sums run from {sums[0]} to {sums[-1]} days; their means from {sums[0] / 12:.3f} to {sums[-1] / 12:.3f}.")
sd_all = [a[2] for a in admissible]
sdp_all = [a[3] for a in admissible]
out(f"  Their standard deviations (divisor 11) run from {min(sd_all):.3f} to {max(sd_all):.3f}; with divisor 12, from {min(sdp_all):.3f} to {max(sdp_all):.3f}.")
out("  The published s.d. of 13.3 is reachable only with the divisor 11 (the sample standard deviation).")
kept["sets_fitting_histogram"] = count_all
kept["sd_range_divisor_11"] = [min(sd_all), max(sd_all)]
kept["sd_range_divisor_12"] = [min(sdp_all), max(sdp_all)]


def rounds_to(value, target, digits=1):
    # a published value with one decimal stands for the interval target +- 0.05; both ends are kept,
    # because the rounding rule for a value exactly on an end is not known
    half = 0.5 * 10 ** (-digits)
    return target - half - 1e-12 <= value <= target + half + 1e-12


with_mean = [a for a in admissible if rounds_to(a[1], MEAN)]
with_both = [a for a in with_mean if rounds_to(a[2], SD)]
out(f"  With a mean that rounds to {MEAN}: {len(with_mean)} sets; sums {sorted({a[0] for a in with_mean})} (a mean of exactly 13.25 = 159/12 is kept,")
out("  because programs round such a value up or down).")
out(f"  With, in addition, an s.d. that rounds to {SD}: {len(with_both)} sets; sums {sorted({a[0] for a in with_both})}.")
kept["sets_fitting_mean"] = len(with_mean)
kept["sets_fitting_mean_and_sd"] = len(with_both)
kept["sums_fitting_mean_and_sd"] = sorted({a[0] for a in with_both})
if not with_both:
    out("  NO set fits all published numbers.")
else:
    out("  The published mean, s.d., minimum, maximum and histogram are consistent with one another.")
    by_class = {"six times in days 6 to 10": lambda times: sorted(times[4:10]), "two times in days 11 to 15": lambda times: sorted(times[10:12])}
    for name, pick in by_class.items():
        patterns = sorted({tuple(pick(a[4])) for a in with_both})
        out(f"    {name}: {len(patterns)} different patterns remain, for example {list(patterns[0])} and {list(patterns[-1])}")
    low_six = min(sum(a[4][4:10]) for a in with_both)
    high_six = max(sum(a[4][4:10]) for a in with_both)
    out(f"    the six times in days 6 to 10 sum to between {low_six} and {high_six}; no single one of them is fixed.")
kept["consistent"] = bool(with_both)

rule("4. The share alive, day by day, with what is certain and what is only bounded")
out("  S(t): share of the 112 populations not yet found extinct after the count of day t. For each day, the lowest and")
out("  highest value over all admissible sets of times (section 3).")


def alive_after(times, day):
    return N_ALL - sum(1 for t in times if t <= day)


out("    day | alive (of 112) | share")
table = []
for day in (0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20, 30, 40, 41):
    values = [alive_after(a[4], day) for a in with_both]
    lo, hi = min(values), max(values)
    table.append((day, lo, hi))
    text = f"{lo}" if lo == hi else f"{lo} to {hi}"
    share = f"{100 * lo / N_ALL:.2f}%" if lo == hi else f"{100 * lo / N_ALL:.2f}% to {100 * hi / N_ALL:.2f}%"
    out(f"    {day:>3} | {text:>10} | {share}")
kept["alive_by_day"] = [[day, lo, hi] for day, lo, hi in table]
every_day = {day: (min(alive_after(a[4], day) for a in with_both), max(alive_after(a[4], day) for a in with_both)) for day in range(0, LAST_DAY + 1)}
open_days = [day for day, (lo, hi) in every_day.items() if lo != hi]
kept["days_with_bounds_only"] = open_days
out(f"  The number alive is fixed by the published numbers on every day except days {', '.join(str(day) for day in open_days)}.")
quiet = [day for day in range(1, LAST_DAY + 1) if every_day[day] == every_day[day - 1] and every_day[day][0] == every_day[day][1]]
stretch = [day for day in quiet if day > 15]
out(f"  No population was found extinct on any of the {len(stretch)} days from day {stretch[0]} to day {stretch[-1]}; the curve is flat there and then drops on the last day.")
kept["days_without_extinction_before_the_last"] = len(stretch)

rule("5. Mean time alive up to day t")
out("  RMST(t) = (sum over the twelve of min(time, t) + 100 x t) / 112 for t up to 41: a population alive at the end has")
out("  lived at least t days. Lowest and highest value over all admissible sets:")
rmst = {}
for t in (7, 14, 21, 28, 35, 40, 41):
    values = [Fraction(sum(min(x, t) for x in a[4]) + (N_ALL - N_EXTINCT) * t, N_ALL) for a in with_both]
    rmst[t] = (min(values), max(values))
    out(f"    up to day {t:>2}: {float(min(values)):.4f} to {float(max(values)):.4f} days  ({100 * float(min(values)) / t:.2f}% to {100 * float(max(values)) / t:.2f}% of the {t} days)")
kept["rmst"] = {str(t): [float(lo), float(hi)] for t, (lo, hi) in rmst.items()}
lo41, hi41 = rmst[41]
out(f"  Up to day 41: between {lo41} = {float(lo41):.4f} and {hi41} = {float(hi41):.4f} days. The two ends belong to the sums {min(a[0] for a in with_both)} and {max(a[0] for a in with_both)}")
out("  of the twelve times; nothing else about the twelve matters for this number.")
out(f"  Mean time to extinction among the twelve that died: {MEAN} days (published). Mean time alive of all 112 up to day 41: about {float(lo41):.1f} days.")
out("  Days are counted as in the article. A population found extinct at the count of day t died between the counts of")
out("  day t - 1 and day t; taking the earlier count instead lowers RMST(41) by at most 12/112 = 0.107 days.")
out("  Beyond day 41: the 100 survivors may have died the next day or lived on. For a later day t the mean time alive lies")
out(f"  between RMST(41) and RMST(41) + (100/112)(t - 41); for t = 60, between {float(lo41):.2f} and {float(hi41) + 100 / 112 * 19:.2f} days. The mean time alive")
out("  without a limit, and the median, are not determined: more than half of the populations never died while observed.")
kept["rmst_41"] = [float(lo41), float(hi41)]
# for every day t: the lowest and highest sum of min(time, t) over the twelve (whole numbers), from which RMST(t) follows exactly
kept["sum_of_times_up_to_day"] = [[min(sum(min(x, t) for x in a[4]) for a in with_both), max(sum(min(x, t) for x in a[4]) for a in with_both)] for t in range(0, LAST_DAY + 1)]
kept["alive_every_day"] = [[min(alive_after(a[4], day) for a in with_both), max(alive_after(a[4], day) for a in with_both)] for day in range(0, LAST_DAY + 1)]
kept["published"] = {"populations": N_ALL, "extinct": N_EXTINCT, "lastDay": LAST_DAY, "mean": MEAN, "sd": SD, "minimum": MINIMUM, "maximum": MAXIMUM, "bars": {str(k): v for k, v in BARS.items()}}
kept["fixed_times"] = fixed
kept["class_counts"] = {"6-10": 6, "11-15": 2}
kept["rmst_41_exact"] = [str(lo41), str(hi41)]

rule("6. The persistence share depends on the day the experiment ends")
out("  'Persistence' is scored at the end. Had the same experiment ended earlier, the share would have been:")
for day in (14, 21, 28, 35, 40, 41):
    values = [alive_after(a[4], day) for a in with_both]
    lo, hi = min(values), max(values)
    text = f"{lo} of 112 ({100 * lo / N_ALL:.2f}%)" if lo == hi else f"{lo} to {hi} of 112"
    out(f"    end on day {day}: {text}")
kept["persistence_if_ended_on_day_40"] = [alive_after(with_both[0][4], 40), N_ALL]
out("  Two of the twelve extinctions fall on the last day. Ending one day earlier would have given 102 of 112 (91.07%), ten")
out("  extinctions instead of twelve. Nothing shows that extinctions had stopped by day 41: the last day contributes as")
out("  many as the first five days. Persistence 'to the end' is persistence to day 41, not establishment.")
late_days = len(stretch) + 1
out(f"  From day {stretch[0]} to day {stretch[-1]} no population was found extinct ({len(stretch)} days, 102 populations each day), then two on day 41.")
out(f"  If two extinctions could fall on any of these {late_days} days with equal chance, both would fall on the last one with")
out(f"  probability 1/{late_days ** 2} = {1 / late_days ** 2:.4f}, and on one and the same day, whichever, with probability 1/{late_days} = {1 / late_days:.3f}.")
kept["probability_both_late_extinctions_on_last_day"] = 1 / late_days ** 2
out("  The last day therefore looks unlike the days before it. The article does not say whether the final count differed")
out("  from the daily counts (for example a more thorough search when the experiment was taken down); with the published")
out("  information this cannot be decided. What depends on it:")
without = sorted({a[0] - 82 for a in with_both})
out(f"    the mean time to extinction of the other ten populations: {without[0] / 10:.1f} to {without[-1] / 10:.1f} days (with the two: {MEAN});")
ten_sd = sorted(sqrt(sum((t - (a[0] - 82) / 10) ** 2 for t in a[4] if t != 41) / 9) for a in with_both)
out(f"    their standard deviation: {ten_sd[0]:.2f} to {ten_sd[-1]:.2f} days (with the two: {SD}); the two late times carry most of the spread;")
out("    the persistence share: 102 or 100 of 112.")
kept["mean_of_the_other_ten"] = [without[0] / 10, without[-1] / 10]
kept["sd_of_the_other_ten"] = [ten_sd[0], ten_sd[-1]]
out("  In a Cox regression two events on the day on which all others are censored count as events (events before")
out("  censoring at the same time); they enter the test of time to extinction with the smallest possible weight on")
out("  'earlier or later' and full weight on 'extinct or not'.")

rule("7. Persistence and time to extinction are two readings of the same twelve events")
out("  The article tests persistence (extant at the end or not) and time to extinction (Cox regression) as two")
out("  hypotheses. Both use the same twelve extinctions. With 100 of 112 times censored on the same day, the Cox score")
out("  for a covariate x is nearly the sum of x over the extinct populations minus its expectation, which is what a test")
out("  of persistence against x uses. How near can be computed without knowing which populations died:")
# the design: immigration rate = inoculum size / interval, 7 replicates per cell
rates = [Fraction(size, interval) for interval in (8, 6, 4, 2) for size in (2, 4, 6, 8) for _ in range(7)]
assert len(rates) == N_ALL
x = [float(r) for r in rates]
mean_x = sum(x) / N_ALL
rng = random.Random(20261224)
REPEATS = 20000
by_sd = sorted(with_both, key=lambda a: a[2])
correlations = []
for example in (by_sd[0][4], by_sd[-1][4]):
    pairs = []
    for _ in range(REPEATS):
        dead = rng.sample(range(N_ALL), N_EXTINCT)
        times = example[:]
        rng.shuffle(times)
        # score of the test of persistence: sum of (x - mean) over the extinct
        persistence_score = sum(x[i] - mean_x for i in dead)
        # Cox score at beta = 0 (log-rank trend): for each event, x of the event minus the mean of x among those at risk
        order = sorted(zip(times, dead))
        at_risk_sum, at_risk_n = sum(x), N_ALL
        cox_score = 0.0
        index = 0
        while index < len(order):
            t = order[index][0]
            tied = [i for (tt, i) in order if tt == t]
            cox_score += sum(x[i] for i in tied) - len(tied) * at_risk_sum / at_risk_n
            at_risk_sum -= sum(x[i] for i in tied)
            at_risk_n -= len(tied)
            index += len(tied)
        pairs.append((persistence_score, cox_score))
    mp = sum(a for a, _ in pairs) / REPEATS
    mc = sum(b for _, b in pairs) / REPEATS
    cov = sum((a - mp) * (b - mc) for a, b in pairs) / REPEATS
    correlations.append(cov / sqrt(sum((a - mp) ** 2 for a, _ in pairs) / REPEATS * sum((b - mc) ** 2 for _, b in pairs) / REPEATS))
out(f"  {REPEATS} random assignments of twelve extinctions to the 112 populations of the design (covariate: immigration rate;")
out("  times in random order; seed 20261224), once for the admissible set of times with the smallest spread and once for")
out("  the one with the largest. Correlation between the two scores:")
out(f"    {correlations[0]:.4f} and {correlations[1]:.4f}")
kept["score_correlation"] = correlations
out("  The two tests are close to one test carried out twice. They are not two independent pieces of evidence, and a")
out("  count of 'supported hypotheses' that lists both counts the twelve extinctions twice.")
out("  Limit: this is the correlation when extinction is unrelated to the treatments. It shows how the two statistics")
out("  are built, not what they were in the experiment.")

rule("8. What cannot be reconstructed")
out("  a) The time of any single population among the eight that are known by class only.")
out("  b) Which treatments the twelve populations belonged to. Survival curves per inoculum size, per interval or per")
out("     immigration rate cannot be drawn; the article reports regression coefficients, not counts per treatment.")
out("     (The reported Kendall correlation restricts how the twelve can be spread over the eleven immigration rates;")
out("     see analysis/drake_kendall_check.py.)")
out("  c) Whether a population found extinct on one day would have been found again later: counting stopped being")
out("     relevant for it, because it received nothing more.")
out("  d) Anything after day 41.")

rule("9. Continued introductions")
out("  Every living population kept receiving individuals at its interval (2, 4, 6 or 8 days) to the end of the experiment.")
out("  The article does not give the days of the events. Two calendars are possible (an ASSUMPTION either way): the first")
out("  event on day 0 or on day 1, further events at the interval, none on the day of the final count.")
gaps = []
for first in (0, 1):
    last_events = {interval: max(day for day in range(first, LAST_DAY, interval)) for interval in (2, 4, 6, 8)}
    gaps += [LAST_DAY - day for day in last_events.values()]
    out(f"    first event on day {first}: last event {', '.join(f'day {v} (every {k} days)' for k, v in last_events.items())}")
out(f"  A population counted as extant on day 41 had therefore received new individuals {min(gaps)} to {max(gaps)} days before. 'Extant'")
out("  does not mean that it would have lasted without them. Extinction, in turn, required that a population died out")
out("  between two introductions.")
kept["days_between_last_event_and_final_count"] = [min(gaps), max(gaps)]
out("  The survival curve above is therefore the curve of populations under continuing supply, with the supply cut off")
out("  at the first zero count. It measures uninterrupted presence, not the ability to establish.")

if any(a.startswith("--values=") for a in sys.argv[1:]):
    target = next(a for a in sys.argv[1:] if a.startswith("--values=")).split("=", 1)[1]
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(kept, handle, indent=1)
        handle.write("\n")
