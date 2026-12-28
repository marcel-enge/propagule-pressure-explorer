#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Project analysis of licensed data using the shared preparation functions.
# The data remain under CC BY 4.0. No claim is made to the archive code.
# Project work: comparisons of ranks under alternative definitions of change.
# See ATTRIBUTION.md for full credits.
#
# Own check for Armstrong et al. (2027): what the 'absolute invasion rate' ranks.
#
# The article computes, for every pool and 14-day interval,
#     rate = ( ln(cover at the end + 1) - ln(cover at the start + cover added + 1) ) / 14
# with cover in per cent, and describes it as a rate that does not depend on how much hydrilla a
# pool held at the start. This script looks at the formula as a function,
#     g_c(x, y) = ( ln(y + c) - ln(x + c) ) / t,        x: start, y: end, c: the added constant,
# and asks which of two pools it ranks higher, how that depends on c and on the unit of cover,
# and how often it ranks two real pools the other way round than their change in cover does.
#
# Sections
#   1. The formula as a function: three properties
#   2. A constructed example (hypothetical numbers)
#   3. The unit of cover: per cent or share
#   4. The archived data: pairs of pools that the rate ranks against their change in cover
#   5. What the rate follows: the change in points or the change in proportion
#   6. Group means: does the rate order the groups as the change in cover does?
#   7. The article's model of the rate under other constants
#   8. Reading and limits
#
# Sections 1 to 3 are mathematics and a constructed example. Sections 4 to 7 are our own
# calculations from the authors' archived data; none of them is a result of the article.
#
# Usage
#   Rscript analysis/armstrong_rate_ranking.R path/to/unzipped/archive [--values=FILE]
#
# Requirements: as for armstrong_models_check.R. Runs in a few seconds.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
source(file.path(script_dir(), "armstrong_common.R"))
values_arg <- grep("^--values=", commandArgs(TRUE), value = TRUE)
VALUES_FILE <- if (length(values_arg)) sub("^--values=", "", values_arg[1]) else NA
kept <- list()
keep <- function(key, value) { kept[[key]] <<- value; invisible(value) }
g <- function(start, end, c = 1, t = INTERVAL) (log(end + c) - log(start + c)) / t
CONSTANTS <- c(0.01, 0.1, 0.5, 1, 2, 5, 10, 100)

line("Own check: what the absolute invasion rate of Armstrong et al. (2027) ranks")
version_line()

# ===========================================================================
rule("1. The formula as a function")
# ===========================================================================
line("  g_c(x, y) = (ln(y + c) - ln(x + c)) / t, with x the cover at the start (including cover credited as added), y the cover at the end.")
line("  Property 1. The sign never depends on c: g_c is positive exactly when y > x. Whether a pool gains or loses cover is safe.")
line("  Property 2. The size does. For c much larger than the covers, c * t * g_c approaches y - x: the rate follows the change in points.")
line("              For c much smaller than the covers, t * g_c approaches ln(y / x): the rate follows the change in proportion.")
line("  Property 3. For two pools with changes d1 < d2 (both positive) and starts x1, x2, the pool with the smaller change has the higher rate")
line("              exactly when c < c* = (d1 * x2 - d2 * x1) / (d2 - d1). Above c* the order is that of the changes in points.")
line("              c* is positive only if d1 / x1 > d2 / x2: the pool with the smaller change must have the larger change in proportion.")
line("  Proof of 3: g_c(1) > g_c(2)  <=>  (y1 + c) / (x1 + c) > (y2 + c) / (x2 + c)  <=>  d1 * (x2 + c) > d2 * (x1 + c)  <=>  c * (d2 - d1) < d1 * x2 - d2 * x1.")

# ===========================================================================
rule("2. A constructed example (hypothetical numbers, not data)")
# ===========================================================================
example <- data.frame(pool = c("A", "B"), start = c(1, 10), end = c(3, 15))
example$change <- example$end - example$start
line("  Pool A: cover 1%% -> 3%% (change +%d points). Pool B: cover 10%% -> 15%% (change +%d points). B gains more cover.", example$change[1], example$change[2])
critical <- (example$change[1] * example$start[2] - example$change[2] * example$start[1]) / (example$change[2] - example$change[1])
line("  Turning point c* = (2 * 10 - 5 * 1) / (5 - 2) = %s. Exact check at c = 5: (3 + 5) * (10 + 5) = %d and (15 + 5) * (1 + 5) = %d.", format(critical), (3 + 5) * (10 + 5), (15 + 5) * (1 + 5))
keep("example_critical", critical); stopifnot((3 + 5) * (10 + 5) == (15 + 5) * (1 + 5))
cat("       c    rate of A    rate of B   higher\n")
for (k in c(CONSTANTS[CONSTANTS < 5], 4.999, 5, 5.001, 10, 100)) {
  a <- g(1, 3, k); b <- g(10, 15, k)
  line("  %6s   %.7f   %.7f   %s", format(k), a, b, if (isTRUE(all.equal(a, b, tolerance = 1e-13))) "equal" else if (a > b) "A" else "B")
  keep(sprintf("example_rate_A_c%s", format(k)), a); keep(sprintf("example_rate_B_c%s", format(k)), b)
}
line("  With the article's constant (c = 1) pool A has the higher rate (%.6f against %.6f per day) although pool B gained more cover.", g(1, 3), g(10, 15))
line("  The same change from different starts, c = 1: +5 points from 0%%: %.5f; from 1%%: %.5f; from 10%%: %.5f; from 50%%: %.5f per day.", g(0, 5), g(1, 6), g(10, 15), g(50, 55))
for (s in c(0, 1, 10, 50)) keep(sprintf("same_change_from_%d", s), g(s, s + 5))

# ===========================================================================
rule("3. The unit of cover")
# ===========================================================================
line("  If cover is written as a share (0 to 1) instead of per cent, the same pools give ln((y/100 + c) / (x/100 + c)) = ln((y + 100c) / (x + 100c)).")
line("  'Plus one' on shares is therefore 'plus one hundred' on per cent. The rate is unchanged under a change of unit only if c is changed with it.")
line("  Example of section 2 with cover as a share and 'plus one': A %.7f, B %.7f per day; now B is higher.", g(0.01, 0.03), g(0.10, 0.15))
line("  Identical to c = 100 with cover in per cent: A %.7f, B %.7f (largest absolute difference %.1e).", g(1, 3, 100), g(10, 15, 100), max(abs(c(g(0.01, 0.03) - g(1, 3, 100), g(0.10, 0.15) - g(10, 15, 100)))))
keep("share_unit_A", g(0.01, 0.03)); keep("share_unit_B", g(0.10, 0.15))
line("  The constant is thus part of the definition of the measure, with the unit of one percentage point of cover. It is not a harmless guard")
line("  against the logarithm of zero.")

# ===========================================================================
rule("4. The archived data: pairs of pools ranked against their change in cover")
# ===========================================================================
archive <- read_surveys(archive_folder())
surveys <- archive$surveys
surveys$start <- surveys$Past_Cover + surveys$Add_Cover
surveys$change <- surveys$Per_Cover - surveys$start
surveys$rate <- g(surveys$start, surveys$Per_Cover)
defined <- surveys[!is.na(surveys$rate), ]
stopifnot(isTRUE(all.equal(defined$rate, add_rates(defined, added_archived(defined))$Growth_Rate)))
stopifnot(all(sign(defined$rate) == sign(round(defined$change, 10))))
line("  Pool-intervals with a rate: %d of %d. Start = cover at the previous survey + cover credited as added (as archived).", nrow(defined), nrow(surveys))
line("  Sign: rising %d, unchanged %d, falling %d. The sign of the rate equals the sign of the change in every one of them.", sum(defined$change > 0), sum(defined$change == 0), sum(defined$change < 0))
keep("intervals_defined", nrow(defined)); keep("intervals_rising", sum(defined$change > 0)); keep("intervals_unchanged", sum(defined$change == 0)); keep("intervals_falling", sum(defined$change < 0))
# Pairs of pools within the same interval. A pair is 'reversed' if the pool with the larger change in points has the smaller rate.
pairs_of <- function(data, constant = 1) {
  rate <- g(data$start, data$Per_Cover, constant)
  d_change <- outer(data$change, data$change, "-"); d_rate <- outer(rate, rate, "-")
  upper <- upper.tri(d_change)
  both_up <- outer(data$change > 0, data$change > 0, "&")[upper]; both_down <- outer(data$change < 0, data$change < 0, "&")[upper]
  product <- sign(round(d_change[upper], 10)) * sign(round(d_rate[upper], 12))
  c(pairs = sum(upper), same_order = sum(product > 0), reversed = sum(product < 0), tied = sum(product == 0),
    both_rising = sum(both_up), reversed_rising = sum(product < 0 & both_up), both_falling = sum(both_down), reversed_falling = sum(product < 0 & both_down))
}
by_day <- t(sapply(SURVEY_DAYS, function(day) pairs_of(defined[defined$Day == day, ])))
rownames(by_day) <- paste("day", SURVEY_DAYS)
all_days <- colSums(by_day)
print(rbind(by_day, all = all_days))
for (name in names(all_days)) keep(sprintf("pairs_%s", name), all_days[[name]])
line("  Of %d pairs of pools within the same interval, the rate ranks %d (%.2f%%) against their change in cover. A reversal needs two pools",
     all_days[["pairs"]], all_days[["reversed"]], 100 * all_days[["reversed"]] / all_days[["pairs"]])
line("  that both rise or both fall; among those pairs the share is %d of %d (%.2f%%): rising %d of %d (%.2f%%), falling %d of %d (%.2f%%).",
     all_days[["reversed"]], all_days[["both_rising"]] + all_days[["both_falling"]], 100 * all_days[["reversed"]] / (all_days[["both_rising"]] + all_days[["both_falling"]]),
     all_days[["reversed_rising"]], all_days[["both_rising"]], 100 * all_days[["reversed_rising"]] / all_days[["both_rising"]],
     all_days[["reversed_falling"]], all_days[["both_falling"]], 100 * all_days[["reversed_falling"]] / all_days[["both_falling"]])
keep("share_reversed_all", all_days[["reversed"]] / all_days[["pairs"]])
keep("share_reversed_same_direction", all_days[["reversed"]] / (all_days[["both_rising"]] + all_days[["both_falling"]]))
cat("\n4a. The same count under other constants (pairs within the same interval; cover in per cent)\n")
by_constant <- t(sapply(CONSTANTS, function(k) colSums(t(sapply(SURVEY_DAYS, function(day) pairs_of(defined[defined$Day == day, ], k))))[c("reversed", "reversed_rising", "reversed_falling")]))
rownames(by_constant) <- paste("c =", format(CONSTANTS))
print(by_constant)
for (i in seq_along(CONSTANTS)) keep(sprintf("reversed_c%s", format(CONSTANTS[i])), by_constant[i, "reversed"])
cat("\n4b. Intervals in which no cover is credited as added (surveys of days 28, 56 and 84)\n")
plain <- colSums(t(sapply(c(28, 56, 84), function(day) pairs_of(defined[defined$Day == day, ]))))
line("  pairs %d; reversed %d (%.2f%%); among pairs that both rise or both fall: %d of %d (%.2f%%)", plain[["pairs"]], plain[["reversed"]], 100 * plain[["reversed"]] / plain[["pairs"]],
     plain[["reversed"]], plain[["both_rising"]] + plain[["both_falling"]], 100 * plain[["reversed"]] / (plain[["both_rising"]] + plain[["both_falling"]]))
keep("plain_pairs", plain[["pairs"]]); keep("plain_reversed", plain[["reversed"]])
cat("\n4c. The clearest reversal in the data (largest product of the two differences, pools that both rise)\n")
best <- NULL
for (day in SURVEY_DAYS) {
  d <- defined[defined$Day == day & defined$change > 0, ]
  if (nrow(d) < 2) next
  d_change <- outer(d$change, d$change, "-"); d_rate <- outer(d$rate, d$rate, "-")
  score <- ifelse(d_change > 0 & d_rate < 0, d_change * -d_rate, 0)
  at <- which(score == max(score), arr.ind = TRUE)[1, ]
  if (max(score) > 0 && (is.null(best) || max(score) > best$score)) best <- list(score = max(score), more = d[at[1], ], less = d[at[2], ])
}
line("  Interval ending day %d. Pool %s: %.3f%% -> %.3f%% (change %+.3f points, rate %.5f). Pool %s: %.3f%% -> %.3f%% (change %+.3f points, rate %.5f).",
     best$more$Day, as.character(best$more$Pool_ID), best$more$start, best$more$Per_Cover, best$more$change, best$more$rate, as.character(best$less$Pool_ID), best$less$start, best$less$Per_Cover, best$less$change, best$less$rate)
line("  The first pool gained %.1f times the cover of the second and has %.2f of its rate.", best$more$change / best$less$change, best$more$rate / best$less$rate)

# ===========================================================================
rule("5. What the rate follows")
# ===========================================================================
defined$phase <- ifelse(defined$Day > 42, "after the flood", "before the flood")
defined$class <- cut(defined$start, c(-Inf, 0, 1, 10, Inf), labels = c("0", "above 0 to 1", "above 1 to 10", "above 10"))
cat("  Pool-intervals by cover at the start (per cent) and phase\n")
print(table(defined$phase, defined$class))
for (ph in unique(defined$phase)) for (cl in levels(defined$class)) keep(sprintf("start_%s_%s", gsub(" ", "_", ph), gsub(" ", "_", cl)), sum(defined$phase == ph & defined$class == cl))
relative <- function(d) ifelse(d$start > 0 & d$Per_Cover > 0, log(d$Per_Cover / d$start), NA)
cat("\n  Rank correlation (Spearman) of the rate with the change in points and with the change in proportion, ln(end / start)\n")
for (set in list(list("all pool-intervals", rep(TRUE, nrow(defined))), list("before the flood", defined$phase == "before the flood"), list("after the flood", defined$phase == "after the flood"),
                 list("start above 10%", defined$start > 10), list("start above 0 up to 1%", defined$start > 0 & defined$start <= 1))) {
  d <- defined[set[[2]], ]; rel <- relative(d)
  with_points <- suppressWarnings(cor(d$rate, d$change, method = "spearman")); with_proportion <- suppressWarnings(cor(d$rate[!is.na(rel)], rel[!is.na(rel)], method = "spearman"))
  line("  %-24s n = %3d: with the change in points %.4f; with the change in proportion %.4f (n = %d with cover above zero at both ends)", set[[1]], nrow(d), with_points, with_proportion, sum(!is.na(rel)))
  keep(sprintf("spearman_points_%s", gsub("[ %]", "_", set[[1]])), with_points); keep(sprintf("spearman_proportion_%s", gsub("[ %]", "_", set[[1]])), with_proportion)
}
high <- defined$start > 10 & defined$Per_Cover > 10
line("  Where cover is high at both ends, the rate is the change in proportion: for the %d pool-intervals that start and end above 10%%, 14 * rate and",
     sum(high))
line("  ln(end / start) differ by at most %.4f. A pool that falls from much cover to almost none is different: there the constant caps the loss.",
     max(abs(14 * defined$rate - relative(defined))[high]))
keep("high_intervals", sum(high)); keep("high_max_difference", max(abs(14 * defined$rate - relative(defined))[high]))
small <- defined$start <= 1 & defined$Per_Cover <= 1
line("  Where cover stays small, the rate is close to the change in points: for the %d pool-intervals that start and end at or below 1%% the two",
     sum(small))
line("  (14 * rate, and the change in points) differ by at most %.4f; %d of these intervals have no change at all.", max(abs(14 * defined$rate - defined$change)[small]), sum(small & defined$change == 0))
keep("small_intervals", sum(small)); keep("small_max_difference", max(abs(14 * defined$rate - defined$change)[small]))
low_start <- tapply(defined$start <= 1, defined$phase, sum); per_phase <- table(defined$phase)
line("  Both kinds occur in both phases: the start is at or below 1%% in %d of %d pool-intervals before the flood and in %d of %d after it.",
     low_start[["before the flood"]], per_phase[["before the flood"]], low_start[["after the flood"]], per_phase[["after the flood"]])

# ===========================================================================
rule("6. Group means")
# ===========================================================================
line("  Mean change in points per day and mean rate, by survey and by the number of introductions a pool had received before it.")
groups <- aggregate(cbind(change_per_day = change / INTERVAL, rate) ~ Day + received, defined, mean)
groups$n <- aggregate(rate ~ Day + received, defined, length)$rate
groups <- groups[order(groups$Day, groups$received), ]
show(groups, digits = 4)
disagree <- 0
for (day in SURVEY_DAYS) {
  d <- groups[groups$Day == day, ]
  if (nrow(d) < 2) next
  same <- all(order(d$change_per_day) == order(d$rate))
  if (!same) { disagree <- disagree + 1; line("  day %d: the groups are ordered differently by the two measures (by change: %s; by rate: %s)", day, paste(d$received[order(d$change_per_day)], collapse = " < "), paste(d$received[order(d$rate)], collapse = " < ")) }
}
line("  Surveys at which groups can be compared: %d; with a different order of the group means under the two measures: %d.", sum(table(groups$Day) > 1), disagree)
keep("group_order_disagreements", disagree)
final <- defined[defined$Day == 84, ]
third <- final$Assigned == 3
line("  Day 84, with the third introduction against without: mean change %+.5f against %+.5f points per day; mean rate %+.5f against %+.5f.",
     mean(final$change[third]) / INTERVAL, mean(final$change[!third]) / INTERVAL, mean(final$rate[third]), mean(final$rate[!third]))
for (k in CONSTANTS) {
  rate <- g(final$start, final$Per_Cover, k); test <- suppressWarnings(wilcox.test(rate[third], rate[!third]))
  line("    c = %-5s Mann-Whitney W = %.1f, p = %s (all %d pools)", format(k), test$statistic, p_text(test$p.value), nrow(final))
  keep(sprintf("day84_W_c%s", format(k)), unname(test$statistic)); keep(sprintf("day84_p_c%s", format(k)), test$p.value)
}
raw_test <- suppressWarnings(wilcox.test(final$change[third], final$change[!third]))
line("    change in points: W = %.1f, p = %s", raw_test$statistic, p_text(raw_test$p.value))
keep("day84_W_change", unname(raw_test$statistic)); keep("day84_p_change", raw_test$p.value)

# ===========================================================================
rule("7. The article's model of the rate under other constants")
# ===========================================================================
line("  Model as archived: rate ~ number of introductions (archived coding) x fragments + log(volume) + flood phase + pool. Only c is changed.")
line("  The response changes its scale with c, so effects are also given in standard deviations of the response.")
rows <- list()
for (k in c(CONSTANTS, Inf)) {
  d <- defined
  d$Growth_Rate <- if (is.finite(k)) g(d$start, d$Per_Cover, k) else d$change / INTERVAL
  model <- fit_air(d); table <- fixed_table(model); effect <- ame_number(model)
  name <- if (is.finite(k)) format(k) else "points"
  rows[[length(rows) + 1]] <- data.frame(constant = if (is.finite(k)) format(k) else "change in points", coefficient = table["coded", "Estimate"], coef_p = table["coded", ncol(table)],
                                         AME = effect$estimate, low = effect$low, high = effect$high, p = effect$p, AME_in_SD = effect$estimate / sd(d$Growth_Rate),
                                         interaction_p = table["coded:Prop_Size", ncol(table)], singular = isSingular(model))
  keep(sprintf("model_ame_sd_c%s", name), effect$estimate / sd(d$Growth_Rate)); keep(sprintf("model_ame_p_c%s", name), effect$p); keep(sprintf("model_coef_p_c%s", name), table["coded", ncol(table)])
}
models <- do.call(rbind, rows)
show(models, digits = 4, p_columns = c("p", "coef_p", "interaction_p"))
line("  coefficient: slope per introduction at zero fragments (the article: 0.02 +/- 0.01, p = 0.057). AME: average marginal effect (the article's Table 1: 0.021).")

# ===========================================================================
rule("8. Reading and limits")
# ===========================================================================
line("  - Which pools gain and which lose cover does not depend on the constant. What the article says about the share of positive rates is safe")
line("    in this respect.")
line("  - How much a pool counts does. With c = 1 and cover in per cent the rate is close to a change in proportion where cover is well above 1%%")
line("    and close to a change in points where cover is below 1%%; both occur in both phases (section 5). The article describes the measure as")
line("    the rate 'regardless of how much hydrilla was there to begin with'; as a function it depends on exactly that.")
line("  - The article's borderline result for the number of introductions (coefficient p = 0.057) belongs to c = 1: with the same model the p-value")
line("    is %.3f at c = 0.5 and %.3f at c = 2, and it rises to %.2f as the rate approaches the plain change in points. The direction of the effect",
     kept[["model_coef_p_c0.5"]], kept[["model_coef_p_c2"]], kept[["model_coef_p_cpoints"]])
line("    and the average marginal effect keep their sign throughout; the size in standard deviations falls from %.2f to %.2f (section 7).",
     kept[["model_ame_sd_c0.01"]], kept[["model_ame_sd_cpoints"]])
line("  - The comparison of day 84 (with against without the third introduction) hardly moves with c (section 6).")
line("  - In the archived data the rate ranks %.1f%% of all pairs of pools in the same interval, and %.1f%% of the pairs that move in the same direction,",
     100 * kept[["share_reversed_all"]], 100 * kept[["share_reversed_same_direction"]])
line("    against their change in cover. That is a property of the data, not an error of calculation.")
line("  - Limits. 'Change in points' is not the true measure either; it favours pools that already have much cover. The comparison shows that")
line("    the two questions (how many points, what proportion) have different answers here, and that the constant decides which one is asked.")
line("    Rates share their start with the cover credited as added, which the audit examines separately (armstrong_audit.R, section 3).")

if (!is.na(VALUES_FILE)) {
  out <- data.frame(key = names(kept), value = sapply(kept, function(v) format(v, digits = 17)), row.names = NULL)
  write.csv(out, VALUES_FILE, row.names = FALSE)
  line("\nValues written: %d (%s)", nrow(out), basename(VALUES_FILE))
}
