# What the numbers can establish

AI-generated text and analyses · [How the tools were used](../README.md#use-of-ai-tools)

The [independent calculation](../analysis/endpoint_checks.py) uses the [pool extract](../data/armstrong_pools.csv), the source margins below and exact fractions. [Output](../analysis/endpoint_checks_output.txt). Give the script the original archive folder to check every treatment, presence and cover field and to inspect the controls, which are outside the extract.

## No assigned introduction

[Armstrong et al.](https://doi.org/10.1007/s10530-026-04002-2), Methods and Results, describe ten controls with no detected colonization. In the [review-stage data](https://doi.org/10.5281/zenodo.21266684), one control has presence 1 and cover 2.026% on day 56. This discrepancy cannot distinguish background dispersal from misclassification or a change between versions. The positive record alone cannot establish natural colonization. No event means no observed dose per event. Coding both columns as zero does not supply a dose contrast at zero introductions. The 90 treated pools answer a different question.

## What was pooled in the pond tree?

[Kizuka et al.](https://doi.org/10.1371/journal.pone.0099709), Results, Table 1 and Figure 3A. Bluegill were caught in 27 of 33 connected ponds and 13 of 31 others. Let d be the direct catches. Then 0 ≤ d ≤ 19 and 0 ≤ 27 − d ≤ 14. These seven possibilities exhaust the margins.

| Direct of 19 | Indirect of 14 | Direct minus indirect | Pooled root compatible under the extra assumptions |
|---:|---:|---:|:---:|
| 13 | 14 | −6/19 | Yes |
| 14 | 13 | −51/266 | Yes |
| 15 | 12 | −9/133 | Yes |
| 16 | 11 | 15/266 | Yes |
| 17 | 10 | 24/133 | Yes |
| 18 | 9 | 81/266 | No |
| 19 | 8 | 3/7 | No |

For the last column only, suppose the root maximizes Gini reduction over every binary split of an unordered three-level variable, with equal costs, empirical priors, no weighting or missingness and ties allowed. Compare x²/n + (40 − x)²/(64 − n) across the three splits. The parent term and proportionality factor cancel. This is a necessary restriction under those assumptions. It does not certify competition with other variables or reproduce the authors' settings. Both signs remain possible. A catch is an observation of fish, not a direct observation of arrival.

## A contrast before and after the second introduction

Armstrong, Methods and the archived added-cover columns. The reconstruction puts survey 28 before addition two. Pool assignments of two and three therefore share a delivered schedule through day 42. The comparisons below combine them only for this period. Missing presence is allowed to be either value, with the original denominators retained.

| Day | Assigned two or three | Assigned one | Gap in percentage points |
|---|---:|---:|---:|
| 14 | 35/60 | 20/28 observed | −15 to −8⅓ |
| 28 | 33/60 | 18/30 | −5 |
| 42 | 43/60 | 17/30 | +15 |

The two future schedules begin differently. The two-event group has 13/30, 13/30, 20/30, the three-event group 22/30, 20/30, 23/30. Even before schedules diverge the pooled gap changes by +3⅓ to +10 points. The next change is +20 points. With positive recorded cover the single-event group has 17/29 on day 28 and the latter change lies between +16⅔ and +20 points. Neither comparison supplies a parallel-trends assumption or a randomized treatment effect. The bounds concern missing values, not sampling error.

## What does the product measure?

[Drake et al.](https://doi.org/10.1098/rsbl.2005.0375), Table 2. With only size × frequency, the Cox predictor tests a rate (model 5, p = 0.0085). In the presence of both main effects, the product tests additional non-additivity on the log-hazard scale (model 1, p = 0.61). Models 4 and 5 are non-nested. Comparing their p-values is not a likelihood-ratio test. No sign follows from the reported p-values.

In Armstrong's occupancy model, the estimate 0.2452 (SE 0.1348, p = 0.0690) for fragments at zero introductions is close to the term the paper calls an interaction. The fitted interaction is −0.1061 (SE 0.06858, p = 0.1220). See [coefficient rows](../analysis/armstrong_models_check_output.txt). A slope at zero extrapolates beyond the treated groups. Interactions on a link scale need not imply the same pattern on a probability scale.

## Two different elevens

Armstrong, Results and Figure 3, compared with successive presence records. The paper's 62 occupied before the flood minus 51 losses implies 11 retained. In the archive, 60 before minus 51 leaves nine retained. Two newly positive records yield 11 occupied after the flood. Another 28 were negative at both surveys. An observed transition is not evidence that the same organisms survived. The code records the source and type of count and rejects a cross-source substitution even when the totals coincide.

## Whether a test was reported

A-E9.1 is descriptive, as is A-E2.3. The rank statistic W = 156 concerns cover. For day-84 presence alone the project compares 28 of 30 with 13 of 60 by a two-sided Fisher test conditional on the margins, summing tables no more probable than observed (p ≈ 5.94 × 10⁻¹¹). This post hoc comparison assumes exchangeability under the null. The contrast includes recency and cumulative supply and is not an article-reported test. It leaves the reported-test filter unchanged.
