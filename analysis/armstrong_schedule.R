#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Project analysis of licensed data using the shared preparation functions.
# The data remain under CC BY 4.0. No claim is made to the archive code.
# Project work: event timing and schedule contrasts.
# See ATTRIBUTION.md for full credits.
#
# Project check for Armstrong et al. (2027): what the schedule of
# introductions allows one to learn about the NUMBER of introductions.
#
# Sections
#   1. Number and recency. At any survey, the number of introductions a pool
#      has received fixes the time since its last introduction. The section
#      verifies this for every pool-survey, shows the rank of the model
#      matrices that would try to separate the two, and states what the
#      design identifies.
#   2. Trend, monotone dose-response, threshold. Presence on day 84 by number
#      of introductions: numeric against categorical predictor, pairwise
#      contrasts with multiplicity, a test of the one departure from
#      monotonicity, and the state of the groups before the third introduction.
#
# Everything here is our own calculation from the authors' archived data and
# from the counts in the article's Figure 3. It never counts as a test
# reported by the article.
#
# Usage
#   Rscript analysis/armstrong_schedule.R path/to/unzipped/archive [--values=FILE]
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
share <- function(yes, n) sprintf("%d of %d", yes, n)
wilson <- function(yes, n, z = qnorm(0.975)) {
  p <- yes / n; centre <- (p + z^2 / (2 * n)) / (1 + z^2 / n); half <- z * sqrt(p * (1 - p) / n + z^2 / (4 * n^2)) / (1 + z^2 / n)
  c(p = p, low = centre - half, high = centre + half)
}
# Difference of two proportions with the interval of Newcombe (1998, method 10).
difference <- function(yes1, n1, yes2, n2) {
  a <- wilson(yes1, n1); b <- wilson(yes2, n2); d <- a[["p"]] - b[["p"]]
  c(difference = d, low = d - sqrt((a[["p"]] - a[["low"]])^2 + (b[["high"]] - b[["p"]])^2), high = d + sqrt((a[["high"]] - a[["p"]])^2 + (b[["p"]] - b[["low"]])^2))
}

line("Own check: the schedule of introductions in Armstrong et al. (2027)")
version_line()
archive <- read_surveys(archive_folder())
surveys <- archive$surveys

# ===========================================================================
rule("1. Number of introductions and time since the last one")
# ===========================================================================
line("  Introductions took place on days 0, 28 and 56, each after that day's survey (armstrong_audit.R, section 4). A pool that has")
line("  received N introductions before a survey on day t therefore had its last one on day 28*(N - 1), and the time since then is")
line("    R = t - 28*(N - 1).")
surveys$last_day <- 28 * (surveys$received - 1)
surveys$recency <- surveys$Day - surveys$last_day
identity <- all(surveys$recency == surveys$Day - 28 * (surveys$received - 1)) && all(surveys$recency > 0)
schedule_days <- list("1" = 0, "2" = c(0, 28), "3" = c(0, 28, 56))
from_schedule <- mapply(function(day, assigned) { due <- schedule_days[[as.character(assigned)]]; due <- due[due < day]; c(length(due), day - max(due)) },
                        surveys$Day, surveys$Assigned)
matches <- all(from_schedule[1, ] == surveys$received) && all(from_schedule[2, ] == surveys$recency)
line("  Checked for all %d pool-surveys against the schedule of each pool's assigned group: %s.", nrow(surveys), if (identity && matches) "holds without exception" else "FAILS")
keep("identity.holds", as.integer(identity && matches))

line("")
line("1a. The combinations that exist (pool-surveys per cell; R in days)")
cells <- aggregate(Pool_ID ~ Day + received + recency, data = surveys, FUN = length)
names(cells) <- c("day", "received", "days_since_last", "pool_surveys")
cells <- cells[order(cells$day, cells$received), ]
cells$fragments_so_far <- paste0(cells$received, " x (4, 8 or 16)")
cells$after_flood <- ifelse(cells$day > 52, "yes", "no")
show(cells)
line("  Within one survey day, one more introduction always goes with 28 fewer days since the last one. No two cells share the day")
line("  and differ in only one of the two quantities. %d cells exist; a third introduction is observed only after the flood.", nrow(cells))
keep("cells", nrow(cells))

line("")
line("1b. Rank of the model matrices (columns that can be estimated separately)")
ranks <- function(label, formula) {
  x <- model.matrix(formula, data = surveys); r <- qr(x)$rank
  line("  %-62s columns %2d, rank %2d%s", label, ncol(x), r, if (r < ncol(x)) "  <- not all separable" else "")
  invisible(c(ncol(x), r))
}
surveys$DayF <- factor(surveys$Day); surveys$N_factor <- factor(surveys$received); surveys$recent <- as.integer(surveys$recency <= 28)
r1 <- ranks("survey day (categorical) + number", ~ DayF + received)
r2 <- ranks("survey day (categorical) + number + days since last", ~ DayF + received + recency)
r3 <- ranks("survey day (linear) + number + days since last", ~ Day + received + recency)
r4 <- ranks("flood phase + number + days since last", ~ Flood_ref + received + recency)
r5 <- ranks("survey day (categorical) + number + log(days since last)", ~ DayF + received + log(recency))
r6 <- ranks("survey day (categorical) + number + 'within 28 days'", ~ DayF + received + recent)
r7 <- ranks("survey day x number, both categorical (one mean per cell)", ~ DayF:N_factor - 1)
keep("rank.day_number_recency.columns", r2[1]); keep("rank.day_number_recency.rank", r2[2])
line("  With the survey day in the model, number and days since the last introduction cannot both be estimated when both enter")
line("  linearly: one is an exact linear function of the other. They become separable only by assuming a shape for one of them")
line("  (a logarithm, a step at 28 days) or by dropping the day effects, in which case the separation rests on that assumption and")
line("  on comparing different survey days. A model with one mean per cell has rank %d, the number of cells: nothing beyond the", r7[2])
line("  cell means is identified, and number and recency are two descriptions of the same cells.")

line("")
line("1c. The same fit under two names")
fit_number <- glm(presence ~ DayF + received, family = binomial, data = surveys)
surveys$recency_units <- -surveys$recency / 28
fit_recency <- glm(presence ~ DayF + recency_units, family = binomial, data = surveys)
line("  Logistic regression of presence on survey day and number of introductions:        coefficient %s, deviance %s", num(coef(fit_number)[["received"]], 8), num(deviance(fit_number), 10))
line("  The same with 'days since the last introduction' (in units of -28 days) instead:  coefficient %s, deviance %s", num(coef(fit_recency)[["recency_units"]], 8), num(deviance(fit_recency), 10))
same_fit <- isTRUE(all.equal(coef(fit_number)[["received"]], coef(fit_recency)[["recency_units"]], tolerance = 1e-8)) && isTRUE(all.equal(deviance(fit_number), deviance(fit_recency), tolerance = 1e-10))
line("  Identical: %s. The data cannot say which of the two names is the right one. (Pools are treated as independent here; the", if (same_fit) "yes" else "NO")
line("  point is the equality, not the size of the coefficient.)")
keep("same_fit", as.integer(same_fit))

line("")
line("1d. Three statements and what the design identifies")
line("  (1) 'More introductions increase success.'           Not identified apart from (2): see 1a to 1c.")
line("  (2) 'A more recent introduction increases success.'   Not identified apart from (1).")
line("  (3) 'The assigned schedule changes success.'          Identified by the assignment, to the extent that the pools of the three")
line("      groups are alike in everything else (the article does not describe the allocation; see armstrong_sensitivity.R, section 6).")
line("  Extra assumptions that would separate (1) from (2): no change of success with the calendar day (then one introduction seen")
line("  14 days later can be compared with two introductions seen 14 days after the second; armstrong_sensitivity.R, section 7c);")
line("  or a known shape of the loss of fragments over time. Neither is tested in the article.")
line("  Consequence for our own re-analyses with survey-day effects (armstrong_bootstrap.R): their 'number of introductions'")
line("  coefficient is the effect of the schedule, number and recency together. This applies equally to the authors' models.")

# ===========================================================================
rule("2. Presence on day 84: trend, monotone dose-response, threshold")
# ===========================================================================
end <- subset(surveys, Day == 84 & !is.na(presence))
figure3_after <- matrix(c(3, 2, 4, 1, 1, 2, 9, 10, 9), nrow = 3, dimnames = list(fragments = c(4, 8, 16), introductions = 1:3))
from_archive <- with(end, tapply(presence, list(fragments = Prop_Size, introductions = Assigned), sum))
line("2a. Pools with hydrilla on day 84, of 10 per cell (rows: fragments per event; columns: introductions)")
line("  Figure 3 of the article ('after disturbance'):"); print(figure3_after)
line("  Archive:"); print(from_archive)
line("  The two agree: %s. Totals by number of introductions: %s (of 30 each).", if (all(figure3_after == from_archive)) "yes" else "NO", paste(colSums(from_archive), collapse = ", "))
keep("day84.figure_equals_archive", as.integer(all(figure3_after == from_archive)))
lower_first <- all(from_archive[, "2"] < from_archive[, "1"]) && all(from_archive[, "3"] > from_archive[, "2"])
line("  In every row the count first falls (one to two introductions) and then rises (two to three): %s.", if (lower_first) "yes" else "no")

line("")
line("2b. Number of introductions as a number or as three categories (logistic regression, one value per pool)")
m_numeric <- glm(presence ~ Assigned, family = binomial, data = end)
m_factor <- glm(presence ~ factor(Assigned), family = binomial, data = end)
m_threshold <- glm(presence ~ I(Assigned == 3), family = binomial, data = end)
m_null <- glm(presence ~ 1, family = binomial, data = end)
lack <- anova(m_numeric, m_factor, test = "Chisq")
line("  numeric: slope %s per introduction (standard error %s, p = %s); deviance %s, AIC %s", num(coef(m_numeric)[2]), num(summary(m_numeric)$coefficients[2, 2]),
     p_text(summary(m_numeric)$coefficients[2, 4]), num(deviance(m_numeric)), num(AIC(m_numeric)))
line("  three categories: deviance %s, AIC %s;  third introduction yes/no: deviance %s, AIC %s;  no predictor: deviance %s",
     num(deviance(m_factor)), num(AIC(m_factor)), num(deviance(m_threshold)), num(AIC(m_threshold)), num(deviance(m_null)))
line("  Departure from a straight line on the logit scale (categories against number): chi-square %s on 1 df, p = %s",
     num(lack$Deviance[2]), p_text(lack$`Pr(>Chi)`[2]))
step <- anova(m_threshold, m_factor, test = "Chisq")
line("  Do one and two introductions differ once the third is separated (categories against yes/no)? chi-square %s on 1 df, p = %s",
     num(step$Deviance[2]), p_text(step$`Pr(>Chi)`[2]))
keep("day84.linearity.p", lack$`Pr(>Chi)`[2]); keep("day84.slope", coef(m_numeric)[[2]])
line("  A positive slope is the average over a pattern that is not a straight line: the numeric predictor reports 'more is more'")
line("  although the middle group is the lowest. The article's models use the numeric form.")

line("")
line("2c. Pairwise contrasts (Fisher's exact test; Holm correction over the four comparisons)")
count <- function(groups) c(sum(end$presence[end$Assigned %in% groups]), sum(end$Assigned %in% groups))
contrasts <- list("three against one" = list(3, 1), "three against two" = list(3, 2), "three against one or two" = list(3, c(1, 2)), "two against one" = list(2, 1))
rows <- lapply(names(contrasts), function(name) {
  a <- count(contrasts[[name]][[1]]); b <- count(contrasts[[name]][[2]]); d <- difference(a[1], a[2], b[1], b[2])
  data.frame(contrast = name, first = share(a[1], a[2]), second = share(b[1], b[2]), difference = d[["difference"]], low = d[["low"]], high = d[["high"]],
             p = fisher.test(matrix(c(a[1], a[2] - a[1], b[1], b[2] - b[1]), nrow = 2))$p.value)
})
table_c <- do.call(rbind, rows); table_c$p_holm <- p.adjust(table_c$p, method = "holm")
show(table_c, p_columns = c("p", "p_holm"))
for (i in seq_len(nrow(table_c))) { keep(paste0("contrast.", gsub(" ", "_", table_c$contrast[i]), ".p"), table_c$p[i]); keep(paste0("contrast.", gsub(" ", "_", table_c$contrast[i]), ".difference"), table_c$difference[i]) }
line("  'Three against two' compares two groups with the same schedule up to day 56. 'Three against one or two' is the comparison")
line("  the article makes for cover and the rates.")

line("")
line("2d. Is the dip from one to two introductions more than chance?")
one <- count(1); two <- count(2)
less <- fisher.test(matrix(c(two[1], two[2] - two[1], one[1], one[2] - one[1]), nrow = 2), alternative = "less")$p.value
strata <- array(0, dim = c(2, 2, 3))
for (i in 1:3) { s <- c(4, 8, 16)[i]; x <- subset(end, Prop_Size == s); strata[, , i] <- matrix(c(sum(x$presence[x$Assigned == 2]), sum(!x$presence[x$Assigned == 2]), sum(x$presence[x$Assigned == 1]), sum(!x$presence[x$Assigned == 1])), nrow = 2) }
stratified <- mantelhaen.test(strata, exact = TRUE, alternative = "less")$p.value
line("  Two introductions %s, one introduction %s. One-sided Fisher test of 'two lower than one': p = %s; the same within the three", share(two[1], two[2]), share(one[1], one[2]), p_text(less))
line("  fragment numbers (exact conditional test): p = %s.", p_text(stratified))
pooled <- (one[1] + two[1]) / (one[2] + two[2])
line("  The best non-decreasing fit pools the two groups at %s = %s and leaves three introductions at %s.", share(one[1] + two[1], one[2] + two[2]), num(pooled), num(count(3)[1] / count(3)[2]))
keep("day84.dip.p_one_sided", less); keep("day84.dip.p_stratified", stratified)
line("  The dip is seen in all three rows and is not statistically secured. It does not refute a non-decreasing relation, and it does")
line("  not support one either: with these counts both remain possible.")

line("")
line("2e. Before and after the third introduction: pools assigned three against pools assigned two")
for (day in c(42, 56, 70, 84)) {
  x <- subset(surveys, Day == day & !is.na(presence))
  a <- c(sum(x$presence[x$Assigned == 3]), sum(x$Assigned == 3)); b <- c(sum(x$presence[x$Assigned == 2]), sum(x$Assigned == 2)); d <- difference(a[1], a[2], b[1], b[2])
  line("  day %d: three %s, two %s; difference %+.3f (95%% interval %+.3f to %+.3f)%s", day, share(a[1], a[2]), share(b[1], b[2]), d[["difference"]], d[["low"]], d[["high"]],
       if (day == 56) "   <- last survey before the third introduction" else "")
}
d56 <- subset(surveys, Day == 56); d84 <- subset(surveys, Day == 84)
change <- function(g) mean(d84$presence[d84$Assigned == g], na.rm = TRUE) - mean(d56$presence[d56$Assigned == g], na.rm = TRUE)
line("  Change in the share of occupied pools from day 56 to day 84: three %+.4f, two %+.4f; difference of the two changes %+.4f.", change(3), change(2), change(3) - change(2))
keep("did.three_minus_two", change(3) - change(2))
line("  Both groups stood equally low after the flood. The later difference shows that pools given fresh fragments on day 56 held")
line("  hydrilla 28 days later. Whether the earlier fragments recovered is a different question (armstrong_sensitivity.R, section 2).")

line("")
line("2f. Why a straight line through three equally spaced groups ignores the middle one")
means <- sapply(1:3, function(g) mean(end$presence[end$Assigned == g]))
ols <- coef(lm(presence ~ Assigned, data = end))[[2]]
line("  Shares with one, two, three introductions: %s. Least-squares slope: %s. (Third minus first) / 2: %s.", paste(num(means), collapse = ", "), num(ols, 8), num((means[3] - means[1]) / 2, 8))
slope_with_middle <- function(value) { y <- end$presence; y[end$Assigned == 2] <- value; coef(lm(y ~ end$Assigned))[[2]] }
line("  HYPOTHETICAL: with every pool of the middle group empty the slope is %s; with every one occupied it is %s.", num(slope_with_middle(0), 8), num(slope_with_middle(1), 8))
line("  With equal group sizes and equal spacing the slope is (third mean - first mean) / 2: the middle group moves the line up or")
line("  down, not its slope. A positive slope therefore says nothing about whether two introductions do better than one.")
keep("ols.slope", ols); keep("ols.slope.middle_empty", slope_with_middle(0)); keep("ols.slope.middle_full", slope_with_middle(1))

line("")
line("2g. Limits")
line("  All comparisons on day 84 are comparisons of schedules (section 1): the group with three introductions is also the only one")
line("  whose last introduction came after the flood and 28 days before the survey. Four tests were made on one table; the Holm")
line("  column allows for that. Nothing here was planned before the data were seen.")

if (!is.na(VALUES_FILE)) {
  out <- data.frame(key = names(kept), value = vapply(kept, function(v) formatC(as.numeric(v), digits = 12, format = "g"), ""))
  write.csv(out, VALUES_FILE, row.names = FALSE, quote = FALSE)
}
