# Statistical audit

AI-generated text and analyses · [How the tools were used](../README.md#use-of-ai-tools)

The [endpoint checks](endpoint-checks.md) compare published and archived denominators and separate the control observations from the treated series.

## Part A. Models of the field experiment (Armstrong et al. 2027)

This is a technical appendix. It records what a re-run of the authors' archived data and code shows about the one study of the comparison with an accessible analysis archive. Everything here is **our own check**, not a statement by the authors.

- Data and code: the authors' archive on Zenodo, [doi:10.5281/zenodo.21266684](https://doi.org/10.5281/zenodo.21266684) (CC BY 4.0), the version submitted for review.
- Scripts: [`analysis/armstrong_common.R`](../analysis/armstrong_common.R), [`armstrong_models_check.R`](../analysis/armstrong_models_check.R), [`armstrong_audit.R`](../analysis/armstrong_audit.R), [`armstrong_bootstrap.R`](../analysis/armstrong_bootstrap.R), [`armstrong_counts_check.py`](../analysis/armstrong_counts_check.py).
- Stored outputs, to which every number below can be traced: [`armstrong_models_check_output.txt`](../analysis/armstrong_models_check_output.txt), [`armstrong_audit_output.txt`](../analysis/armstrong_audit_output.txt), [`armstrong_bootstrap_output.txt`](../analysis/armstrong_bootstrap_output.txt), [`armstrong_counts_check_output.txt`](../analysis/armstrong_counts_check_output.txt).
- How to run them: [reproduce.md](reproduce.md).

## What this audit does and does not claim

The archived models reproduce the main estimates in Table 1 at the precision reported there. The text, figures and archive differ in several places, detailed below and in the endpoint checks. It then asks what the two results on the invasion rates depend on. Two features of the archived analysis matter, and both can be checked against the experimental design described in the article:

1. the data file credits added plant cover in 90 pool-intervals in which, by the design, no introduction took place;
2. for pools assigned two or three introductions, the archive codes two at the first two surveys, when all treated pools had received only one.

These are differences between files and the schedule inferred from them. The analyses do not establish which version the authors used in the final submission. The estimated direction for presence and positive cover persists across the four time codings in section 4d. The sizes of those estimates and the conclusions about the two rates depend on modelling choices.

**In the application** the rate chart displays eight specifications for each rate. The extra calculations and their assumptions are identified separately from the tests that the article reports. See the [sensitivity script](../analysis/armstrong_sensitivity.R) and its [step-by-step output](../analysis/armstrong_sensitivity_output.txt).

## 1. Equation 2 as printed and as computed

| | Formula for the relative invasion rate |
|---|---|
| Printed (PDF p. 6 and the article's web page) | change / (start / t) |
| Archived script | change / start / t |

with change = ln(cover now + 1) − ln(cover before + added cover + 1), start = ln(cover before + added cover + 1) and t = 14 days.

- The two forms differ by the constant factor t² = 196 in all 424 pool-surveys with a defined rate.
- The article gives the unit of the rate as per day. Only the computed form has that unit.
- Table 1 is reproduced by the computed form: average marginal effect 0.035424, SE 0.0054426, 95% CI 0.024757 to 0.046091 (article: 0.035, 0.005, 0.025 to 0.046).
- Under the printed form the estimated Yeo-Johnson parameter is 0.78191 instead of −7.9943, and the estimate is 7.2544 on its own scale. In units of the standard deviation of the transformed response the effect is 0.536 instead of 0.559, with z = 6.25 instead of 6.51.

**Reading.** The formula used for Table 1 is consistent with the code. A typesetting error is one possible explanation. The two fits give the same direction and similar standardized slopes. Table 1 cannot be read in the units of the printed equation.

A related property of the response: 173 of the 424 values (40.8%) are exactly −1/14, the value of every pool-survey that ends with no hydrilla, whatever was there before.

## 2. Two quantities from one model

For the absolute invasion rate, the Results text reports p = 0.057 and Table 1 reports p < 0.005. Both come from the same fitted model, which contains the number of introductions, the fragments per event and their interaction.

| Quantity | What it is | Estimate | SE | p | Null hypothesis |
|---|---|---|---|---|---|
| Model coefficient (Results text) | slope per introduction at zero fragments per event | 0.021942 | 0.011514 | 0.0572 | that slope is zero |
| Average marginal effect (Table 1) | slope averaged over the pool-surveys in the data | 0.021192 | 0.0055264 | 1.26 × 10⁻⁴ | that average slope is zero |

- The average marginal effect equals the coefficient plus the mean number of fragments (9.3159) times the interaction; the two computations agree to 8 × 10⁻¹⁵.
- Zero fragments per event lies outside the design (4, 8 or 16), which is why the coefficient is imprecise. Inside the design the slope is 0.021620 at 4, 0.021298 at 8 and 0.020655 at 16 fragments.
- A joint Wald test that the number of introductions has no effect at any number of fragments gives χ² = 14.71 with 2 df, p = 6.4 × 10⁻⁴.
- Table 1 is captioned as model parameter estimates; its entries are average marginal effects.

**Reading.** These are two estimands with two null hypotheses, not one effect summarized twice. The paper's text and table are therefore not contradictory as statistics; what is inconsistent is the wording across Abstract, Results and Discussion. For the relative rate the two quantities are 0.046444 (coefficient) and 0.035424 (average marginal effect).

## 3. Added cover: what the data file credits

The rates subtract the cover that an introduction adds. In the data file the same amount of added cover (the area of one event's fragments as a share of the pool surface) is entered for **every** treated pool at the surveys of days 14, 42 and 70.

- Pool-surveys with added cover above zero: 270. With an introduction in the interval before them, by the design: 180. Credited without one: **90** (30 pools assigned one introduction at day 42; 30 assigned one and 30 assigned two at day 70).
- The archive's README describes the column as the cover added on the previous sampling day.

Crediting cover to a pool that received nothing lowers its rate, and it makes a rate defined for an empty pool. So the alternative analysis ('as designed': added cover only where an introduction took place) changes two things at once: values and the set of observations. They are separated below.

### 3a. Which observations have a relative rate

| | Defined | of these, also defined as designed |
|---|---|---|
| As archived | 424 | 359 |
| As designed | 359 | 359 |

The 65 pool-surveys defined only as archived lie at day 42 (12, assigned one introduction) and day 70 (24 assigned one, 29 assigned two). 58 of them end without hydrilla and carry the lowest possible value: they are empty pools to which cover was credited. Among the 359 common pool-surveys the value differs in 23. The absolute rate is defined in the same 535 pool-surveys either way; its value differs in 89. The reasons for every undefined value, per survey day, are in section 3a of the stored output.

### 3b. Transformation parameter

| Values | Yeo-Johnson λ |
|---|---|
| As archived, 424 pool-surveys | −7.994298 |
| As archived, the common 359 | −6.073995 |
| As designed, the common 359 | −6.120212 |

### 3c. One change at a time (relative rate, average marginal effect of the number of introductions)

| Step | n | λ | Estimate | Change |
|---|---|---|---|---|
| 1 As archived (the article) | 424 | −7.9943 | 0.035424 | |
| 2 Same formula, common 359, same λ | 359 | −7.9943 | 0.020485 | −42.2% (fewer pool-surveys) |
| 4 As designed, common 359, same λ | 359 | −7.9943 | 0.016947 | −17.3% (formula) |
| 6 As designed, common 359, λ re-estimated | 359 | −6.1202 | 0.015780 | different scale, no comparable percentage |

**Reading.** The raw ratio between steps 1 and 6 gives −55.5%. Those steps use different response transformations and different observations. That ratio has no direct interpretation as the percentage change in an effect. Expressed in standard deviations of the response used for each fit, the slopes are 0.5595 as archived, 0.3188 on the common set with the archived formula and a re-estimated transformation, and 0.2538 as designed. Their standard deviations also depend on the data and transformation.

**Comparable changes.** On the same 359 observations, fixing λ in both models gives a reduction of 17.3% at −7.9943, 19.4% at −6.0740 and 19.3% at −6.1202. On the untransformed scale the corresponding reduction is 47.9%. Each percentage uses the archived formula as its denominator and was calculated before rounding.

**Order matters.** Section 1c of the [sensitivity results](../analysis/armstrong_sensitivity_output.txt) gives three paths between the numerical endpoints. Changing the sample, then formula, then λ assigns 76.0%, 18.0% and 5.9% of the numerical gap to those steps. Refitting λ at each stage gives 76.0%, 4.8%, 19.3% and −0.2%. Changing the formula together with the observations it excludes gives 94.1% and then 5.9% for refitting λ. The new formula is undefined on the other 65 observations, so applying it while retaining all 424 is impossible. These partitions describe a calculation path. There is no identified causal contribution for any step.

### 3d. On the original scale

Without the transformation the average marginal effect is 0.023085 per day as archived, 0.015147 with the same formula on the common 359, and 0.0078935 as designed (model-based 95% CI −0.0062 to 0.0219). Back-transformed predictions of the archived model (8 fragments, median pool volume): before the flood −0.0375 per day with one introduction and −0.0072 with two; after it −0.0690, −0.0466 and −0.0189 with one, two and three. For orientation, −0.0714 per day is the loss of everything and 0 is no change.

### 3e. Absolute rate

Average marginal effect 0.021192 as archived and 0.010236 as designed (−51.7%). In plain terms: per further introduction, (cover + 1) changes over a 14-day interval by a factor of 1.345 as archived and 1.154 as designed. The model-based interval of the second includes zero (−0.00067 to 0.02114, p = 0.066); intervals that allow for the repeated surveys of a pool exclude it (section 6). At this step the effect is halved, not gone.

## 4. Exposure over time

### 4a. How the number of introductions is coded

The archived script recodes pools assigned three introductions as 'two' up to day 56 and leaves pools assigned two as 'two' throughout. Introductions were made on days 0, 28 and 56.

| Assigned | Coded at days 14, 28, 42, 56, 70, 84 | Received before the survey of days 14, 28, 42, 56, 70, 84 |
|---|---|---|
| 1 | 1, 1, 1, 1, 1, 1 | 1, 1, 1, 1, 1, 1 |
| 2 | 2, 2, 2, 2, 2, 2 | 1, 1, 2, 2, 2, 2 |
| 3 | 2, 2, 2, 2, 3, 3 | 1, 1, 2, 2, 3, 3 |

In 120 of 540 pool-surveys (pools assigned two or three, days 14 and 28) the code is higher than what the pool had received.

### 4b. Did a survey come before that day's introduction?

The article does not say. The archived data indicate that it did: cover is zero in all 90 pools on day 0; the cover added on days 0, 28 and 56 is credited to the intervals that end on days 14, 42 and 70; the archive's README defines added cover as the cover added on the previous sampling day; and pools assigned three introductions were occupied in 4 of 30 cases on day 56 and in 28 of 30 on day 70. This is an inference from the data, and the application marks it as our reading.

### 4c. What the design can identify

| Received | Day 14 | 28 | 42 | 56 | 70 | 84 |
|---|---|---|---|---|---|---|
| 1 | 90 | 90 | 30 | 30 | 30 | 30 |
| 2 | 0 | 0 | 60 | 60 | 30 | 30 |
| 3 | 0 | 0 | 0 | 0 | 30 | 30 |

- One against two introductions can be compared before the flood at a single survey (day 42).
- Three introductions exist only after the flood, so 'a third event' and 'an event after the flood' are the same pools.
- Every pool went through the same calendar. Only four treated pools were not reached by the flood; none of the three that held hydrilla on day 42 still held it on day 56 (flooded pools: 9 of 57). The flood cannot be separated from other changes over those two weeks.

This is the basis of the property 'Identification: only in part' that the application records for the predictions about the number of events.

### 4d. The four models under a time-correct coding

Average marginal effect of the number of introductions, under four codings: the archived code or the number actually received, each with the flood phase (as in the article) or with an effect for every survey day.

| Model | Archived, flood phase | Received, flood phase | Archived, day effects | Received, day effects |
|---|---|---|---|---|
| Presence (probability) | 0.3873 | 0.3461 | 0.3132 | 0.3430 |
| Cover where present (points) | 4.893 | 6.910 | 4.492 | 4.697 |
| Absolute rate, cover as archived | 0.02119 | 0.02236 | 0.01270 | 0.01609 |
| Relative rate, cover as archived | 0.03542 | 0.03231 | 0.02576 | 0.03184 |
| Absolute rate, cover as designed | 0.01024 | 0.01355 | −0.0008280 | −0.0002086 |
| Relative rate, cover as designed | 0.01578 | 0.02100 | −0.006795 | −0.005670 |

**Reading.** All four presence slopes are positive (0.3132–0.3873), as are the conditional cover slopes (4.492–6.910 points). The coding affects their size. With cover credited on the inferred schedule and survey-day effects, intervals for both rates include zero. That leaves the direction uncertain. A change from the second to the third column changes both the count and the adjustment for time. Within a row, compare columns 1 and 2 or 3 and 4 for the count, and columns 1 and 3 or 2 and 4 for time. For relative rates compare formulae at a common transformation as in section 3c.

### 4e. Second and third introduction as separate steps

With survey-day effects: for presence, the second introduction before the flood 1.299 on the logit scale (p = 0.058), after the flood −0.734 (p = 0.21), the third 5.673 (p = 8 × 10⁻¹²). For the absolute rate as designed, only the interval that follows the third introduction stands out (0.0427, p = 0.008). The support for 'more events' in the field experiment therefore rests on the introduction that followed the flood. The cover model has few occupied pools behind several of these steps (table in the stored output), so its step estimates are not interpreted.

### 4f. Did the groups differ before their treatments differed?

Until day 28 every pool had received one introduction. On day 14 hydrilla was present in 20 of 28, 13 of 30 and 22 of 30 pools assigned one, two and three introductions (exact test p = 0.036); on day 28 in 17 of 29, 13 of 30 and 20 of 30 (p = 0.19). Presence is taken from cover here, as in the models; by the file's presence column the first group has 18 of 30 on day 28 (section 5). A difference at these surveys cannot be an effect of the number of introductions. With three groups and two surveys it is weak evidence of an imbalance, and it is reported as such.

## 5. Observation counts

| | Pool-surveys |
|---|---|
| 90 treated pools × 6 surveys | 540 |
| With the file's presence column | 538, of which occupied 260 |
| With a cover value | 537, of which above zero 259 |
| With an absolute rate | 535 |
| With a relative rate | 424 |

The models take presence from cover, so they use 537 and 259. The difference of one is pool 69 on day 28, recorded as occupied without a cover value; pools 25 and 69 have no record on day 14. The article names two excluded data points, on day 28 and on day 84; the archive has no gap on day 84. The article's 57 of 90 occupied pools on day 14 would follow from the archive's 55 of 88 if the two pools without a record were occupied on that day, as both were on day 28.

## 6. Model assumptions and implementation

- **Singular fit.** In the model of the absolute rate the variance between pools is estimated as zero; the fit is identical to ordinary least squares. The residuals of one pool are *negatively* correlated between surveys (lag-one −0.32), which a random intercept cannot describe.
- **Repeated surveys.** Standard errors that treat pools as clusters are smaller than the model's (0.003603 against 0.005525 for the archived analysis): the cluster estimate is smaller in this comparison. The ordering need not hold for another specification.
- **Distribution.** 105 of the 535 absolute rates are exactly zero and 173 are complete losses; the Shapiro-Wilk test rejects normal residuals for both rates (p = 3 × 10⁻¹⁰ and 8 × 10⁻⁴). The article states that both followed a normal distribution.
- **Resampling over pools.** 1000 resamples of whole pools (seed 20261224), 95% percentile intervals:

| Analysis | Absolute rate | Relative rate, in SD of the transformed rate |
|---|---|---|
| As archived | 0.02119 (0.01506 to 0.02900) | 0.5595 (0.3607 to 0.7336) |
| Added cover as designed | 0.01024 (0.004879 to 0.01740) | 0.2538 (0.09857 to 0.5086) |
| Also: number received, survey-day effects | −0.0002086 (−0.006535 to 0.005951) | −0.09118 (−0.2449 to 0.06746) |

The three rows are landmarks among the eight combinations in the [bootstrap results](../analysis/armstrong_bootstrap_output.txt). Each resample draws 90 whole treated pools with replacement, keeping their repeated surveys together. The estimand changes if exposure, the eligible set or the adjustment for time changes. Resampling captures variation across pools under exchangeability. It cannot resolve the shared flood, a systematic coding discrepancy or an unknown allocation procedure.

**Diagnostics.** The output lists 24,000 fits across eight combinations, three responses and 1,000 resamples. No fit failed and no estimate was excluded from the main percentile intervals. Two transformed fits with scheduled cover, archive counts and survey-day effects reported convergence problems. The variance component was singular in all 8,000 absolute-rate fits. For transformed relative rates there were 6 to 796 singular fits per 1,000 and for untransformed rates 312 to 981. The last two columns of the diagnostic table show a separate comparison restricted to non-singular fits where at least 50 are available. This selection can itself change the estimate. A boundary variance makes the random-effects specification questionable. Retaining fixed-effect estimates in that case is an explicit analysis choice.

**Software.** The recorded environment warns that glmmTMB was built with TMB 1.9.19 and loaded with 1.9.27. The [environment check](../analysis/check_r_environment.R) lists differences from the recorded package versions. The reproduction checks compare numerical output at the tolerances in the [manifest](../analysis/manifest.json). Agreement at these tolerances does not establish that other software combinations are interchangeable.

## What follows for the comparison

- The outcomes 'supports' for presence and for cover do not depend on any of the points above.
- The two rate predictions are recorded as 'reported in two ways' because the paper's Abstract, Results and Discussion word the result differently. That, not our re-analysis, decides their outcome. The re-analysis is attached to them as 'reproduced, but it changes under other defensible choices'.
- The predictions about the number of events are recorded as identified 'only in part' (section 4c).

## Limits of this audit

- It uses the archive version submitted for review. The article reports counts on two days that differ slightly from the archive (section 5).
- The alternative analyses keep the authors' model family. They are sensitivity analyses, not a proposal for a better model of these data; a model for a response with many exact zeros and complete losses would be a different piece of work.
- The step models (4e) and the comparison before treatment (4f) were not planned by anyone in advance and are exploratory.
- Pond-level records and the laboratory time series were unavailable for these checks. Those studies could be checked against published summaries, designs and graphics.

---

## Part B. Further checks, study by study

Part A re-ran the models of the field experiment. Part B collects additional calculations of this
repository. Each entry names the question, the script with its stored output, the result, how we
read it, and what it cannot show. The numbers are summaries of the stored outputs; a new run is
compared with them by `python3 scripts/verify.py` (see [reproduce.md](reproduce.md)).

Three kinds of statement are kept apart throughout:

- **reported**: what an article prints;
- **recomputed**: what follows from an article's printed numbers or from the authors' archived data by a calculation that anyone can repeat;
- **constructed**: numbers that we invented to show that a conclusion does not follow. They are labelled as hypothetical in the outputs and in the application, and they are never counted as evidence.

No check in this part changes an outcome in the application by itself. Where a check led to a change
of a recorded property, the entry says so.

## B1. The field experiment (Armstrong et al. 2027)

All entries use the authors' archive (the version submitted for review) unless they say “Figure 3”.

### B1.1 Number of introductions and time since the last one

*Question.* Can the design separate “more introductions” from “a more recent introduction”?
*Script and output.* [`armstrong_schedule.R`](../analysis/armstrong_schedule.R), [output](../analysis/armstrong_schedule_output.txt), section 1.
*Result.* With introductions on days 0, 28 and 56, the time since the last introduction is R = t − 28 (N − 1) in all 540 pool-surveys: at a given survey day, N and R are exactly linearly dependent. Only 12 combinations of survey day and N exist. A model with survey day as a factor, N and R has rank 7 of 8; a logistic fit with N and one with −R/28 are the same fit (coefficient 1.1316320, deviance 627.5727908). The two can be told apart only by comparing different days, or by assuming a functional form.
*Reading.* What is identified is the effect of the assigned schedule. Every result on the number of introductions is therefore recorded with “cause separable: only in part”.
*Limit.* This is a property of the design, not a criticism of the analysis: no analysis of these data can separate the two.

### B1.2 Trend, monotone dose-response or threshold?

*Question.* Does presence at the end rise with each further introduction?
*Script and output.* `armstrong_schedule.R`, [output](../analysis/armstrong_schedule_output.txt), section 2.
*Result.* Day 84: 9, 4 and 28 of 30 pools with one, two and three introductions (Figure 3 and archive agree). A linear trend on the logit scale is positive (slope 1.513, SE 0.3373), but the data depart from a straight line (χ² = 22.88, p = 1.7 × 10⁻⁶), and three categories fit no better than “third introduction: yes or no” (χ² = 2.506, p = 0.113). Three against one: +0.633 (95% interval 0.402 to 0.775); three against two: +0.800 (0.580 to 0.894); two against one: −0.167 (−0.363 to +0.044; Fisher p = 0.2092).
*Reading.* The data show a step at the third introduction, which came after the flood, not a dose-response over one, two and three. A positive trend test does not show that every step is positive. A least-squares slope through three equally spaced groups ignores the middle group altogether (it is 19/60 whatever the middle value is).
*Limit.* The dip from one to two introductions is not distinguishable from chance (one-sided p = 0.1046).

### B1.3 The same total in one event or in two

*Question.* At a fixed total number of fragments, do two events do better than one?
*Script and output.* [`armstrong_sensitivity.R`](../analysis/armstrong_sensitivity.R), [output](../analysis/armstrong_sensitivity_output.txt), section 7. The article does not make this comparison; it is ours and exploratory.
*Result.* The design allows it for two totals. Figure 3, before the flood: total 8: 6 of 10 (1 × 8) against 14 of 20 (2 × 4), difference +0.100 (−0.219 to +0.426); total 16: 9 of 10 against 13 of 20, −0.250 (−0.482 to +0.098); equal weights −0.075 (−0.272 to +0.163). Archive, day 42: +0.100 and −0.050, together +0.025 (−0.191 to +0.263). The two sources differ in one cell (1 × 16: 9 against 7 of 10). The sign of the pooled difference depends on the weights: it is zero when the total of 8 has weight 5/7 (figure) or 1/3 (archive). After the flood both strata are negative at every survey, with intervals that reach or nearly reach zero.
*Reading.* The comparison that ignores the total (43 of 60 against 19 of 30 in the figure, +0.083) mixes “more events” with “twice the fragments”. At the same total the published counts show no advantage of two events.
*Limit.* Ten or twenty pools per cell: every interval includes zero and effects of either sign. The check shows that the counts do not establish a benefit of splitting; it does not show that splitting makes no difference.

### B1.4 How the treatments are distributed over the pools

*Question.* Were the treated groups alike before treatment?
*Script and output.* `armstrong_sensitivity.R`, [output](../analysis/armstrong_sensitivity_output.txt), section 6.
*Result.* The article describes how pools were chosen (stratified random sampling) and not how treatments were allocated to them. Of twelve comparisons of six pool properties across the two factors, two fall below 0.05 (depth and volume by fragments per event, p = 0.0123 and 0.0145); with twelve independent tests this happens with probability 0.1184. Surface area tends to be smaller with more introductions (ρ = −0.255, p = 0.0526). Before treatments differed, on day 14, hydrilla was present in 22 of 30 pools later given three introductions and in 13 of 30 later given two (Fisher p = 0.0352; [`armstrong_trajectories_output.txt`](../analysis/armstrong_trajectories_output.txt)).
*Reading.* Nothing here speaks against a random allocation, and nothing shows one. The application therefore says “set by the experimenters”, never “randomized”.
*Limit.* Only six recorded properties can be compared.

### B1.5 Which pools enter the comparison of rates at the end

*Question.* The article compares rates on day 84 between pools with and without the third introduction. Which pools are in that comparison?
*Script and output.* [`armstrong_outcomes.R`](../analysis/armstrong_outcomes.R), [output](../analysis/armstrong_outcomes_output.txt), section 1.
*Result.* The archived script keeps only pools with a finite relative rate: 28 of 30 pools with the third introduction and 14 of 60 without. All 48 excluded pools have an absolute rate of exactly zero. With the filter: W = 249, p = 0.1632 (as printed). With all 90 pools: W = 1275, p = 5.0 × 10⁻⁴, shift −0.0136 (−0.0262 to −0.0054): cover fell more in pools that had just received fragments (21 falling, 2 unchanged, 7 rising, against 7, 46 and 7).
*Reading.* The printed test compares pools selected by their outcome; an undefined relative rate is not a rate of zero, and we do not set it to zero. The absolute rate is defined for all pools and gives a different answer. These two results are recorded with “compared units chosen by their outcome”, and fail the requirement “assigned and separable”.
*Limit.* A falling rate after an introduction reflects the loss of freshly added fragments as much as growth.

### B1.6 More cover: more occupied pools, or more cover where hydrilla is present?

*Question.* How much of a difference in mean cover comes from the share of occupied pools?
*Script and output.* `armstrong_outcomes.R`, [output](../analysis/armstrong_outcomes_output.txt), section 2; for ranks [`armstrong_rank_decomposition.R`](../analysis/armstrong_rank_decomposition.R), [output](../analysis/armstrong_rank_decomposition_output.txt).
*Result.* Mean cover over all pools is the share of occupied pools times the mean cover of those pools. Day 84, third introduction against none: 6.11 points = 4.15 through occupancy (2.16 to 7.13) + 1.96 through cover where present (−2.13 to 5.15). Day 42, 16 against 4 fragments: 20.11 = 3.78 + 16.33 (5.47 to 27.75). The printed rank test (W = 156, p = 3.68 × 10⁻¹²) is reproduced; W counts for the group without the third introduction. Of the 1,800 pairs of pools, 1,597 favour the third introduction, 94 are ties and 109 go the other way: θ = 0.913333. Among pairs of two occupied pools θ₊₊ = 281/364 = 0.771978. The departure of θ from ½ splits into 35.83 points from occupancy and 5.50 from cover among occupied pools: 86.69% from occupancy (bootstrap 75.9% to 96.7%).
*Reading.* “More cover with a third introduction” is mostly “more pools with hydrilla”. The share attributed to occupancy depends on the scale: 86.7% for ranks, 70.7% for the log ratio of means, 67.9% for the difference of means. The ratio of means is 7.899; the article says “about 7.5”.
*Limit.* The split is arithmetic, not causal: occupied pools with and without a third introduction are different pools with different histories (B1.9). The largest final cover (38.77%) lies in the group without the third introduction.

### B1.7 Persistence or reappearance?

*Question.* Is hydrilla at the end hydrilla that survived the flood?
*Script and output.* [`armstrong_trajectories.R`](../analysis/armstrong_trajectories.R), [output](../analysis/armstrong_trajectories_output.txt); for the figure [`armstrong_figure_information.py`](../analysis/armstrong_figure_information.py), [output](../analysis/armstrong_figure_information_output.txt).
*Result.* 260 pool-surveys with hydrilla, 278 without, 2 without a record; 20 different courses. Through the flood (day 42 to 56) 51 of 60 occupied pools lost it (article: 51 of 62). Of the 41 pools occupied at the end, 31 (75.6%) were not found on day 56 and found again later: 24 with a third introduction, 3 with two, 4 with one. Eight pools held hydrilla at every survey from day 42 on, four of them without new fragments after day 28. Among pools that lost hydrilla in the flood, it was found again in 17 of 19 pools that then received fragments and in 5 of 32 that did not. Figure 3 alone fixes the number of pools occupied both before the flood and at the end only within 13 to 41 (by fragments: at least 13, 15 and 18 with further splits; all bounds are sharp, shown by complete enumeration); the archive gives 30.
*Reading.* Presence at the end is three different things: an end state (41 pools), presence at every survey after the flood (10 pools), and presence again after a survey without it (31). The published figure shows the first and cannot show the others. The application offers the three as separate patterns in the pool chart.
*Limit.* “Not found” is not “absent”: fragments or turions can be overlooked, and a single survey is one look. One cell of the archive (one event, 16 fragments) is inconsistent with the figure's counts under any linkage; which of the two is right cannot be decided from the published material.

### B1.8 Do the two components add up?

*Question.* The first hypothesis expects the effects of number and size to add. What do the data say about their interaction?
*Script and output.* [`armstrong_additivity.R`](../analysis/armstrong_additivity.R), [output](../analysis/armstrong_additivity_output.txt).
*Result.* Presence on day 42, two events minus one: +30, +5 and −10 points at 4, 8 and 16 fragments in the figure, +30, +5 and +10 in the archive; all six intervals include zero. The interaction contrast (difference at 16 minus difference at 4) is −40.0 points in the figure (95% −76.2 to +8.7) and −20.0 in the archive (−60.2 to +28.7). In the article's models the interaction terms are −0.1061 (SE 0.0686, p = 0.122) for presence and −0.0413 (SE 0.0260, p = 0.112) for cover. The number the article gives as “interaction 0.25 ± 0.14, p = 0.07” for presence is the coefficient of fragments per event. Cover on day 42, all pools: the contrast is −0.19 points (−23.9 to +22.9) on the additive scale, while on the ratio scale the effect of a second event falls from 8.60-fold at 4 fragments to 1.37-fold at 16 (ratio of ratios 0.159, 0.029 to 0.778).
*Reading.* “No significant interaction” is not “no interaction”. The estimates point to a weaker effect of a second event at high fragment numbers; the intervals admit additivity and strong departures from it. Whether effects “add” depends on the scale: a model without an interaction term on the log scale implies growing differences in points (+2.72, +3.70, +6.85). The four additivity predictions are recorded as “not clear”.
*Limit.* Ten or twenty pools per cell, one survey; no equivalence margin is stated in the article, so absence of an interaction could not be shown even in principle.

### B1.9 Survival through the flood: selection after treatment

*Question.* Can survival be compared among the pools that were occupied before the flood?
*Script and output.* [`armstrong_selection_bounds.py`](../analysis/armstrong_selection_bounds.py), [output](../analysis/armstrong_selection_bounds_output.txt).
*Result.* Occupied on day 42: 17 of 30 pools with one introduction and 43 of 60 with two; of these still occupied on day 56: 4 of 17 and 5 of 43 (−11.9 points, 95% −36.5 to +7.1, p = 0.256). The treatments shaped who is in the two occupied groups, so this is not a comparison of like with like. Without further assumptions the effect among pools that would be occupied under either treatment lies between −47.1 and +29.4 points; assuming that a second introduction never empties a pool, between −23.5 and −8.8. The sign is determined only as long as fewer than 5% of pools would be occupied with one introduction and not with two. A constructed example with 60 pools reproduces all observed shares with a true effect of −12.5 or of +12.5 points.
*Reading.* The data do not show that more input protected populations, and they do not show the opposite. The second hypothesis stays “nothing reported”; our count is attached as a note.
*Limit.* Nine surviving populations. Four pools were not reached by the flood; of the three that held hydrilla, none kept it (flooded pools: 9 of 57), so the flood cannot be separated from whatever else changed in those two weeks.

### B1.10 The constant inside the rate

*Question.* The rates take the logarithm of cover plus one. Does the constant matter?
*Script and output.* [`armstrong_rate_ranking.R`](../analysis/armstrong_rate_ranking.R), [output](../analysis/armstrong_rate_ranking_output.txt).
*Result.* With g(x, y) = (ln(y + c) − ln(x + c))/14, a pool going from 1 to 3% has a higher rate than one going from 10 to 15% for c = 1 (0.049511 against 0.026764); at c = 5 the two are equal, above it the order turns. The sign of a rate never depends on c. In the archive, 1,310 of 23,587 pairs of pools within the same interval (5.55%) are ordered by the rate against their change in points; the count falls from 2,143 at c = 0.01 to 57 at c = 100. In the article's model the p-value of the coefficient for the number of introductions moves from 0.025 (c = 0.01) through 0.057 (c = 1, as printed) to 0.294 (c = 100); the average marginal effect stays positive throughout.
*Reading.* The “absolute” rate is a rate on a scale chosen by the constant. Cover as a share with “plus one” is the same as per cent with “plus one hundred”. A conversion of units that forgets the constant changes results; one of the invariance tests guards exactly this ([invariants.md](invariants.md), transformation 12).
*Limit.* The example pair is constructed. The direction of the article's result does not depend on the constant; its strength does.

### B1.11 Cover as an indicator of biomass

*Question.* What does the reported correlation of 0.73 between final cover and dry mass support?
*Script and output.* [`armstrong_cover_biomass.R`](../analysis/armstrong_cover_biomass.R), [output](../analysis/armstrong_cover_biomass_output.txt).
*Result.* r = 0.7268 (0.611 to 0.812) is reproduced with 89 pools; the archived script removes pool 331 as an outlier, which neither article nor supplement mentions. With all 90 pools r = 0.6237. Forty-nine of the 89 pools are empty in both measures; among the 40 occupied pools r = 0.655 (Spearman 0.811), and biomass predicted from cover is uncertain by a factor of about 6.8. Grams per percentage point range 48-fold.
*Reading.* The correlation supports comparing pools at the end. It cannot support reading a change of cover within a pool as a change of biomass: biomass was measured once, destructively. Twenty-three of 165 positive cover values before the flood lie above the calibrated range.
*Limit.* Whether pool 331 is an error is not ours to decide; both values are shown.

### B1.12 Could more chances alone explain the counts?

*Question.* If every fragment had the same independent chance p of founding a population, a pool with N fragments would be occupied with probability 1 − (1 − p)^N. Do the counts fit?
*Script and output.* [`reference_model_independent_chances.py`](../analysis/reference_model_independent_chances.py), [output](../analysis/reference_model_independent_chances_output.txt).
*Result.* Calibrated at four fragments (40%), the model predicts 64% and 87.04% for 8 and 16; the figure shows 40, 60 and 90%, the archive 40, 60 and 70%. One common p fits both (figure p = 0.1203, 0.073 to 0.185; archive 0.0929, 0.055 to 0.144), but ten pools per group can detect a departure with a power of only 17 to 46%. With all 90 pools on days 14 and 28, when every pool had received exactly one introduction, the model is rejected (deviance 13.4 and 17.4 on 2 df): 62, 60 and 66%, then 57, 60 and 53% for 4, 8 and 16 fragments, with no trend (p = 0.79 and 0.80). A second event did act as a new chance: of 22 pools empty on days 14 and 28 that received one, 13 were occupied on day 42; of 7 that did not, none.
*Reading.* In these data “more chances” worked through more events, not through more fragments per event. Agreement with the reference model would not have shown its mechanism; three different mechanisms bend the curve in the same way.
*Limit.* The model is a reference point from the literature (see References in the README), not the authors' model. Detection and establishment cannot be separated.

### B1.13 Turions

*Question.* The article reports turions in 25 of 41 occupied pools as a sign of establishment. What do the totals allow one to say about the third introduction?
*Script and output.* `armstrong_sensitivity.R`, [output](../analysis/armstrong_sensitivity_output.txt), section 5.
*Result.* From the published totals alone, between 12 and 25 of the 28 occupied pools with a third introduction had turions; the difference in the share of occupied pools with turions can lie anywhere from −0.5714 to +0.8929. The archive gives 22 of 28 against 3 of 13 (difference +0.555, 0.228 to 0.741).
*Reading.* The published numbers identify the comparison only partially; the archive settles it. Among occupied pools the two groups are again not comparable (B1.9).
*Limit.* Turions were recorded as present or absent at the harvest only.

## B2. The laboratory experiment (Drake et al. 2005)

No data are available: the files that the laboratory's page lists returned “not found” on 24 December 2026. Everything below follows from the design and the printed numbers.

### B2.1 Design, equal-rate contrasts, and what the printed tests test

*Script and output.* [`drake_design_check.py`](../analysis/drake_design_check.py), [output](../analysis/drake_design_check_output.txt).
*Result.* Sixteen combinations give eleven different rates; eight combinations share a rate with another (rates ½, 1 and 2). Equal rate is not equal total: with the first event on day 0, the four combinations at rate 1 were due 42, 44, 42 and 48 animals. The first hypothesis is about realized growth (final minus initial size) and the Results report final size; with the initial size in the model, the coefficient for final size is the coefficient for growth plus one, shown exactly on constructed numbers. The printed p = 0.928 for animals per event tests “no effect on final size”, which is not the hypothesis “less growth with larger inocula”. The third hypothesis is a contrast at a given rate; a single term of survival models 2 and 3 is that contrast (p = 0.51 and 0.28), a single term of model 1 is not. Likelihood-ratio tests rebuilt from the negative log-likelihoods of Table 2: adding size and frequency to rate, χ² = 2.86 on 2 df, p = 0.239.
*Reading.* The properties “analysed outcome differs from the predicted one” and the separate results for models 1 to 3 in the evidence file rest on this.
*Limit.* Twelve extinctions; the rebuilt tests are approximate, and Table 2 prints no coefficients, so directions come from the text only.

### B2.2 Is the printed rank correlation plausible?

*Script and output.* [`drake_kendall_check.py`](../analysis/drake_kendall_check.py), [output](../analysis/drake_kendall_check_output.txt).
*Result.* The article reports Kendall's τ = 0.28 with p < 0.0001 for persistence and rate. Of 638,638 ways to spread twelve extinctions over the eleven rates, 2,239 give a τ-b that rounds to 0.28; their exact two-sided permutation p-values lie between 0.000308 and 0.000493. An exact p below 0.0001 would need τ-b of at least 0.3055. The printed pair is reached if 0.28 is Stuart's τ-c (exact p between 4.4 × 10⁻⁶ and 8.6 × 10⁻⁶), if a standard error without tie correction was used, or if the test permuted within blocks and extinctions fell in few blocks.
*Reading.* The direction and the conclusion do not depend on this. The printed coefficient and p-value fit together only under readings that the article does not state; no calculation error of the authors is shown.
*Limit.* The software and the variant of the test are not reported.

### B2.3 How long did the populations persist?

*Script and output.* [`drake_survival_time.py`](../analysis/drake_survival_time.py), [output](../analysis/drake_survival_time_output.txt).
*Result.* Twelve of 112 populations died out, with a mean time of 13.2 days. Figure 2 is compatible with the printed mean and standard deviation for 55 sets of times; in all of them two extinctions fall on day 41, the last day. The mean time alive up to day 41 is fixed within 38.0179 to 38.0268 days whichever set holds; the mean time to extinction without a horizon is not identified, because 100 populations were still alive. Had the experiment ended a day earlier, 102 of 112 would have persisted.
*Reading.* “Persisted” means “alive on day 41 while animals kept arriving”. Persistence and time to extinction are two readings of the same twelve events (the two scores correlate at 0.9995), so counting these as independent replications would overstate support.
*Limit.* Individual times cannot be reconstructed and none are invented; all admissible sets are carried along.

## B3. The pond survey (Kizuka et al. 2014)

No pond-level data are published. Everything below follows from the printed trees and tables.

### B3.1 Trees, baselines and the cost of errors

*Script and output.* [`kizuka_tree_check.py`](../analysis/kizuka_tree_check.py), [output](../analysis/kizuka_tree_check_output.txt).
*Result.* The end-node counts of the three Bluegill trees reproduce Table 3 (true positives, false positives, false negatives, true negatives: 37/8/3/16 with visibility, 38/14/2/10 with road density, 27/6/13/18 with the reservoir connection only). The bass tree is right for 39 of 64 ponds (60.94%); calling every pond “absent” is right for 52 (81.25%). Which rule is best depends on how a missed pond is weighed against a false alarm: the visibility tree is the cheapest of five strategies only for weights between 8/45 and 16/19. Labelling each end node by majority does not reproduce the bass tree; labelling “present where the share exceeds the overall prevalence” reproduces all nine nodes.
*Reading.* The accuracies describe how well the trees sort the 64 ponds they were fitted to. They are not tests of an effect, which is why all pond results are “in line, not tested” or “not clear”.
*Limit.* Priors, losses and the labelling threshold are not reported; the article gives no cross-validated error.

### B3.2 How many ponds does a different indicator re-classify?

*Script and output.* [`kizuka_tree_switches.py`](../analysis/kizuka_tree_switches.py), [output](../analysis/kizuka_tree_switches_output.txt).
*Result.* Visibility tree against reservoir tree: exactly 12 of 64 ponds are classified differently (10 corrected, 2 newly wrong; exact McNemar p = 0.0386, without allowance for the search over cut points). Visibility against road density: between 7 and 27 ponds, depending on what cannot be read from the article; a reading of Figure 2A narrows this to 7 to 23. In no admissible table is the difference in errors distinguishable from chance (p from 0.125 to 0.442).
*Reading.* “Visibility predicts better than road density” rests on a difference of five ponds that the published material cannot assign to individual ponds.
*Limit.* Errors are in-sample. No individual assignments are invented; all tables that fit the counts are enumerated.

### B3.3 Caught, present, abundant

*Script and output.* [`kizuka_catch_scenarios.py`](../analysis/kizuka_catch_scenarios.py), [output](../analysis/kizuka_catch_scenarios_output.txt).
*Result.* Two constructed assignments of catch counts to ponds satisfy every published total (Table 1: 40 ponds with Bluegill, 2,149 fish, maximum 246) and give opposite signs for the difference in mean catch between ponds of high and low visibility (+21.09 and −12.22). The range allowed by the published sums is −38.01 to +176.43.
*Reading.* The article supports statements about whether Bluegill was caught, not about how many. A single night of trapping also leaves open how many ponds with fish were missed; the application lets the reader set a detection probability and see what follows.
*Limit.* Both assignments are hypothetical.

### B3.4 Seeing and making

*Script and output.* [`kizuka_causal_models.py`](../analysis/kizuka_causal_models.py), [output](../analysis/kizuka_causal_models_output.txt).
*Result.* 27 of 33 connected ponds against 13 of 31 unconnected ones held Bluegill: a difference of 136/341 = 0.3988. Two constructed models reproduce this table exactly: in one the connection causes the whole difference, in the other a hidden common cause does and the connection has no effect. Without assumptions the effect of connecting a pond lies between −19/64 and 45/64.
*Reading.* The survey fixes what was seen and leaves open what an intervention would do.
*Limit.* The models are counterexamples, not proposals for what happened.

### B3.5 What the visibility measure measures

*Script and output.* [`kizuka_viewshed_check.py`](../analysis/kizuka_viewshed_check.py), [output](../analysis/kizuka_viewshed_check_output.txt).
*Result.* The measure sums, over every square metre of pond surface, the number of observation points that can see it: it is pond area times mean visibility. Two hypothetical ponds with the same five points per square metre fall on different sides of the published split (42,669) at 8,000 and 9,000 m². For the smallest pond size in Table 2 the split would require 62 points per square metre, for the largest 0.38.
*Reading.* The measure mixes “how exposed” with “how large”. The article concludes that occurrence was not limited by any site characteristic; the measure contains one.
*Limit.* Not testable from the published material: no table of ponds, only quantiles. Nothing is claimed to be an error.

## B4. The evidence base of the hypothesis

*Script and output.* [`check_hi_knowledge_workbook.py`](../scripts/check_hi_knowledge_workbook.py), [output](../analysis/hi_knowledge_workbook_check_output.txt), counts in [`data/hi_knowledge_counts.json`](../data/hi_knowledge_counts.json). The workbook itself is not redistributed.
*Result.* The workbook holds 119 tests from 92 publications: 74 supporting, 7 undecided, 11 questioning, when a publication whose rows are coded differently counts as undecided. Freshwater only: 17 tests from 15 publications (13, 1, 1). Four of the five counts per measure of pressure in the network's chart are reproduced directly; for “propagule size” the workbook gives 45 publications against 44 in the chart, and the chart's value results if one row written in lower case is treated as a separate category (an explanation that fits, not one we could confirm). Counted per measure the publications sum to 104, more than 92, because a publication can test several measures. Drake et al. (2005) is in the workbook with two rows; the other two studies are not (the workbook ends in 2014).
*Reading.* “About 80% supporting” is a count of publications by their authors' conclusions, across measures and outcomes that differ as much as those of the three studies compared here. The application shows where the three studies would fall in a table of measure by outcome, and does not add them to the counts.
**Checking the original hierarchy.** [Jeschke and Starzer (2018)](https://doi.org/10.1079/9781780647647.0147), pp. 147–153, compare species. The three focal studies vary exposure within species. Those comparisons answer different questions. Page 148 gives 1,437 search hits on 27 April 2014, 81 eligible papers and 11 more from backward and forward searches. The latter have no reported closing date. Publication on 12 June 2014 places Kizuka after the main search, without explaining its exclusion. The workbook was saved on 31 October 2017. Armstrong appeared online on 14 December 2026.

**From 15 entries to four outcomes.** Page 149 gives the categories. We group abundance, biomass and cover together. Establishment includes persistence when the workbook combines them. Recruitment and reproduction share a group with survival. Spread and its distance, range, genetic diversity, introgression, richness, settlement and genetic fitness form the remaining group. Settlement need not imply establishment. Genetic fitness need not measure individual reproduction directly. The workbook labels also conflate establishment with persistence and recruitment with reproduction. A population increase can reflect new arrivals, survival or reproduction. A row cannot separate them.

With this mapping all 20 publication totals and their three-way splits match Fig. 16.1 (p. 150). Establishment contributes 36 distinct publications. Moving settlement into establishment and fitness into individual performance changes the size row from 11, 21, 11, 4 to 11, 22, 12, 2. At branch level, omitting lower-case row 68 gives 44, but retaining that entry is needed for our cell counts. These matches identify a possible reconstruction. They do not prove which rules the authors used.

**How judgements differ.** Chapter 2 (pp. 15–17) illustrates how study questions map to successively narrower hypotheses. Its weighting example concerns enemy release. Chapter 6 (pp. 42–43) explains ordinal assessment informed by effect sizes. Chapter 16 (p. 149) treats predicted effects as supportive, contrary or absent effects as questioning, and conflicting evidence as potentially undecided. It specifies no numerical equivalence margin or universal significance threshold. The explorer distinguishes direction from tests. It retains heterogeneous results separately and does not infer a negligible effect from imprecision. The two Drake judgements are documented. No expert verdict is imputed to either missing paper.

**Recount of Fig. 16.2 (pp. 151–152).** The ten printed group sizes match. Taxon counts exclude one algae paper. Restricting habitats to single-habitat papers excludes seven publications. Our ordinal Mann–Whitney checks use one judgement per paper and pooled tie correction without continuity correction. All five numerical two-sided probabilities agree to the published precision. The design comparison gives p = 1 under this procedure. The chapter supplies no numerical p for that comparison. Agreement with the printed results cannot establish the exact software settings, statistical equivalence or an absence of differences.

**Remaining discrepancy.** In six regions, counting distinct publications gives one fewer than the text on p. 150. Antarctica agrees. Rows 20 and 21 belong to one paper marked for all six regions. Counting it twice would reproduce the discrepancy, but the original procedure is unknown. We retain distinct-publication counts. Section 8 of the [workbook output](../analysis/hi_knowledge_workbook_check_output.txt) lists the comparisons and sensitivity check.

## Small models with exact arithmetic

Seventeen small models in [`data/conclusions.json`](../data/conclusions.json) state, for a question such as “does caught mean present?”, the published numbers, the unknown quantities with their admissible ranges, and candidate conclusions. [`scripts/conclusion_rules.py`](../scripts/conclusion_rules.py) enumerates every admissible combination with exact fractions and marks each conclusion as following from the published numbers, contradicted by them, or open; the stored verdicts are in [`data/conclusions_derived.json`](../data/conclusions_derived.json), and the browser computes them again with independent code. Several of the checks above (B1.3, B1.9, B1.13, B2.1, B3.3, B3.4, B3.5) are available in the application in this form, with the assumptions as controls.

## Limits of Part B

- Sample sizes are small throughout: ten pools per cell, twelve extinctions, 64 ponds. Most intervals are wide, and a result that is “not distinguishable from chance” is never read as “no effect”.
- Comparisons that no article planned (B1.3, B1.5 with all pools, B1.7, B1.9, B1.12) are exploratory and are labelled as our own.
- For two of the three studies no data exist to check; there the calculations bound what the printed numbers allow and cannot go further.
- Constructed examples prove that a conclusion does not follow. They say nothing about what is true.
