# Scientific invariants and how they are tested

A conventional test compares a result with an expected value. That says little about a programme whose
expected values were written by the same hand as its code. The tests described here work differently:
the input is changed in a way whose consequence is known **for scientific reasons**, independently of
the implementation, and the results before and after are compared with that consequence
(metamorphic testing). If a study had recorded time in weeks instead of days, no conclusion may
change, every rate must be seven times as large, and every text that names a day must name a week.

Twelve transformations are applied. Each is checked on six levels:

| Level | What is compared |
|---|---|
| Data structure | the transformed file passes the conditions of `scripts/validate_data.py` that look at the file alone |
| Calculations | numbers computed from the data: supply, rates, correlations, rank statistics, quantities of the small models |
| Classification | the outcome of every evidence record, under every rule and every reading |
| Filters | which results meet which requirements, for all 54 combinations |
| Interpretations | which texts the explorer shows, what holds under every setting, the smallest changes |
| Page | the application itself, served the transformed files (`tests/specs/12-invariance.spec.mjs`) |

Every transformation also has **incomplete versions**: a conversion that forgets one place. Each of
them must be noticed by a named check. A version that slips through fails the test.

```
node --test tests/unit/metamorphic.test.mjs                                       # five levels, about half a minute
cd tests && npx playwright test specs/12-invariance.spec.mjs --project=chromium   # the page
```

The transformations are in `tests/metamorphic/transforms.mjs`. Exact reference calculations that do
not use the application's code (permutation distribution of the rank statistic, least squares, cost
thresholds of the trees) are in `tests/metamorphic/exact.mjs`.

## The twelve transformations

### 1. Days to weeks

*Changed:* every time in the three studies: survey days, introduction days, the flood, intervals, durations, timelines.

*Must not change:* outcomes, filters, interpretations; which introductions a pool had received before a survey; the kind of course of every pool; which pool of a pair has the higher rate, and the constant at which that order turns; the rank correlation of the laboratory study, its score distribution and its exact p-value; the events and the animals due under every treatment.

*Must change, and how:* every rate per unit of time is seven times as large; labels read weeks.

*Why:* whether supply had ended when an outcome was read depends only on the order of times, and a change of unit preserves order. A rate is a difference divided by a time span, so it scales with the inverse of the unit. A rank statistic uses the order of the rates only.

*Incomplete versions that are noticed:* the surveys of the results or the schedule left in days (condition C7 of the validator); the flood, the pool table, the timeline, the design or the day of the last event left in days (C13); a rate still “per day” in a study whose schedule is in weeks (C21); the interval of the rate left at 14, which makes the rate something other than seven times the daily one.

### 2. Per cent to shares, with the constant under the logarithm

*Changed:* cover from per cent (0 to 100) to shares (0 to 1), and with it the constant that the invasion rates add before taking the logarithm (one per cent becomes 0.01).

*Must not change:* which pools hold hydrilla; every correlation; every rate of every pool between two surveys; which pool of a pair is ahead.

*Must change, and how:* a slope in grams per percentage point becomes a hundred times as large per unit share; the cover at which the order of the hypothetical pair turns is 0.05 instead of 5.

*Why:* ln(100·s + 1) − ln(100·t + 1) = ln(s + 0.01) − ln(t + 0.01). The rate is unchanged exactly when the constant is converted together with the cover. A correlation is invariant under any positive linear change of scale.

### 12. The same conversion with the constant forgotten

*Changed:* cover to shares, the constant left at one.

*Must be noticed:* the file says so itself (the unit of the constant no longer matches the unit of cover), and the numbers show it: rates are neither equal to the former ones nor proportional to them, and the order of pools changes. “Plus one” on shares is “plus one hundred” on per cent. The stored analysis of the archive gives the size of the effect: 1,310 pairs of pools change their order with a constant of one, 57 with a constant of one hundred.

*Why this is a test of its own:* under a logarithm a forgotten constant does not produce an obviously wrong number. It produces a plausible one.

### 3. Square metres to hectares, with densities and thresholds

*Changed:* pond areas in the example on visibility, the density of observation points per unit area, and nothing else.

*Must not change:* the “viewshed points” of a pond, which are area times density; on which side of the published split (42,669) a pond falls; every verdict of the small model.

*Why:* the product of a quantity and a density per unit of that quantity carries no unit of area. By hand: 8,000 m² at 5 points per m² is 0.8 ha at 50,000 per ha, 40,000 points, below the split; 9,000 m² gives 45,000, above it.

*Incomplete version that is noticed:* the area converted, the density not. Every pond then falls below the split.

### 4. The reference group reversed

*Changed:* which group an effect is expressed against (two introductions against one becomes one against two), for the terms where that is possible.

*Must not change:* the outcome of every result, every filter, every interpretation.

*Must change, and how:* every signed estimate changes sign, an interval exchanges its ends, and the predicted and the observed direction change together.

*Why:* agreement between prediction and observation is a property of the pair, not of the sign convention. A prediction of “no effect” has no side to change.

*Incomplete versions that are noticed:* the directions reversed without the estimates, which leaves a direction that contradicts its own estimate (C20); the effects reversed without the predicted directions, after which the texts of the explorer no longer hold (C11). Condition C8 compares the numbers with the wording of the articles, which a reversal does not rewrite; it is left out for this transformation, and the test says so.

### 5. A yes-or-no outcome coded the other way round

*Changed:* “died out” to “persisted”, “absent” to “present”, in the rank correlation, the classification trees and the pool table.

*Must not change:* the size of the rank correlation and its exact p-value; accuracy and balanced accuracy of the trees; the weights at which the cheapest tree changes, expressed for the recoded errors.

*Must change, and how:* the correlation changes sign; sensitivity and specificity change places, as do the two predictive values; counts of “yes” become counts of “no”.

*Why:* the denominator of Kendall's coefficient is symmetric in the two codes and its numerator changes sign. Sensitivity of one coding is specificity of the other. By hand for the trees: the tree with visibility is the cheapest for weights between 8/45 and 16/19; recoded, between 3/19 and 37/45.

*Incomplete versions that are noticed:* the outcome recoded but the recorded directions not; a pool table with the marks exchanged while the evidence file still says what a mark means (condition C13).

### 6. Order

*Changed:* the order of studies, predictions, evidence records, statements and the rows of data sets.

*Must not change:* anything that is counted, classified, filtered or concluded.

*A limit, stated on purpose:* the steps of a rule are an ordered list and the first that applies decides. Their order is part of the rule, and reversing it changes outcomes. The test asserts this too.

*Found by this test:* the validator compared two lists of cells in the order in which they were stored. It now compares them as sets.

### 7. Identifiers renamed one-to-one

*Changed:* the identifiers of statements, variables, predictions, results, analyses.

*Must not change:* every result, under the new names; addresses that use the new names open the same states.

*Incomplete versions that are noticed:* texts of the explorer that still expect the old names (C11); figures that still point to them (C13 or C1).

*Found by this test:* the validator stopped with an error on an unknown name instead of reporting it. It now reports it.

### 8. The same evidence twice

*Changed:* one evidence record is entered a second time under another place in the source.

*Must not change:* the number of predictions, hypotheses and studies with support; the validator reports the duplicate (condition C19) because both entries name the same analysis, term and comparison.

*Must change:* the count of evidence records rises by one. That count is therefore not a measure of independent evidence, and the application says so where it shows it.

*Why:* evidence is not multiplied by being cited twice. Units above the single result (prediction, study hypothesis, study) are the ones that the application counts support by.

### 9. Final stock replaced by change in stock

*Changed:* the outcome “population size at the end” is replaced by “change in population size since the start”.

*Must change, and how:* results are re-classified, not carried over. The test of the starting number is no longer a test of the prediction.

*Why:* change = final − initial. In a regression that contains the initial number, a coefficient b for the final stock becomes b − 1 for the change. A coefficient between 0 and 1 is positive for one outcome and negative for the other, and “no effect on final size” (b = 0) is an effect of −1 on change. The identity is checked on constructed numbers that belong to no study.

*Incomplete version that is noticed:* the outcome variable swapped while every result still claims to concern “the same” quantity (C18).

### 10. A cause that was set, replaced by an indirect indicator

*Changed:* the cause of one experimental prediction is replaced by a stand-in that nobody set.

*Must change, and how:* the properties that rested on the cause having been set are withdrawn; the prediction no longer remains under “controlled only”, where it did.

*Incomplete version that is noticed:* only the variable swapped, pressure still “set by the experimenters” with a cause that nobody set (C2 and C4).

*Why:* what a comparison can show depends on how the exposure came about, not on what it is called.

### 11. The time of observation relative to the last introduction

*Changed:* a count read at the end is moved to a survey before the last introduction, and a count read early is moved to after it.

*Must change, and how:* whether a result was read after introductions had ended follows from the schedule (introductions on days 0, 28 and 56; a survey precedes the introduction of the same day) and is recomputed. Moved to day 42, the count by fragments per event is no longer “still there after introductions ended”, the texts that said so are named as no longer true, and under “assigned and separable” with that meaning of success the one result that remained is gone.

*Incomplete version that is noticed:* the surveys moved while the recorded property stays (C7).

*Why:* presence while supply continues and presence after it has ended are different outcomes. The property has to follow from the schedule; a typed-in value that disagrees with it is rejected.

## What these tests do not show

- They test consistency under change, not truth. A wrong reading of an article that is entered consistently passes all twelve.
- The transformations cover the quantities that occur in these three studies. A fourth study with other units would need its own.
- The numbers behind four optional parts (survival time, independent chances, the article's figure, the rank test) carry their time unit implicitly; they are compared with their analysis outputs by other tests and are not transformed here.
- The page is checked in one browser engine for the transformed files, and in three for the original ones.

## Seeded defects

`tests/mutation/run.py` goes the opposite way: it leaves the input alone and damages the programme or the data, one defect at a time, on a copy of the repository, and records which check notices it. The list of defects is `tests/mutation/mutations.json`. A run writes its result to the file named with `--results`; keep that file outside the repository. See [testing.md](testing.md).
