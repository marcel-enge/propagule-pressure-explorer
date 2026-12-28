#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Project analysis of licensed data using the shared preparation functions.
# The data remain under CC BY 4.0. No claim is made to the archive code.
# Project work: alternative exposure schedules and model diagnostics.
# See ATTRIBUTION.md for full credits.
#
# Project check for Armstrong et al. (2027): how far the statements of the
# statistical audit can be pushed.
#
# Sections
#   1. The relative rate under every combination of formula, pool-surveys and
#      transformation. Like-for-like comparisons, effects in standard-deviation
#      units and on the untransformed scale, and the dependence of a
#      step-by-step decomposition on the order of the steps.
#   2. Three against two introductions on day 84, with the state of both
#      groups just before the third introduction.
#   3. The comparisons that the article gives in words or counts only,
#      recomputed from the archive.
#   4. Presence and cover under the four codings of the number of
#      introductions: direction and size.
#   5. Turions at the end of the experiment: the article's count, its
#      distribution over the treatments, and what the published totals alone
#      would allow one to conclude.
#   6. How the nine treatments are distributed over the pools: the article
#      describes how pools were chosen, not how treatments were allocated.
#   7. The same total number of fragments, given in one event or in two:
#      an exploratory comparison of our own, from the article's Figure 3 and
#      from the archive, with its dependence on weighting, timing and design.
#
# Everything here is our own calculation from the authors' archived data. It
# is shown beside the record it concerns and never counts as a test reported
# by the article.
#
# Usage
#   Rscript analysis/armstrong_sensitivity.R path/to/unzipped/archive \
#       > analysis/armstrong_sensitivity_output.txt
#
# Requirements: as for armstrong_models_check.R. Runs in under a minute.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
source(file.path(script_dir(), "armstrong_common.R"))

line("Own check: sensitivity of the statements about Armstrong et al. (2027)")
version_line()

archive <- read_surveys(archive_folder())
surveys <- archive$surveys
A <- add_rates(surveys, added_archived(surveys))     # added cover as the data file has it
B <- add_rates(surveys, added_designed(surveys))     # added cover only where an introduction took place
SA <- which(is.finite(A$RGR))                        # pool-surveys with a relative rate as archived
SB <- which(is.finite(B$RGR))                        # ... and as designed
stopifnot(all(SB %in% SA))
percent <- function(new, old) sprintf("%+.1f%%", 100 * (new - old) / old)
share <- function(yes, n) sprintf("%d of %d", yes, n)

# ===========================================================================
rule("1. Relative rate: every combination of formula, pool-surveys and transformation")
# ===========================================================================
lambda <- c(L424 = yj_lambda(A$RGR[SA]), L359A = yj_lambda(A$RGR[SB]), L359B = yj_lambda(B$RGR[SB]))
line("Pool-surveys with a relative rate: %d as archived, %d as designed; all %d of the latter are among the former.", length(SA), length(SB), length(SB))
line("The %d that exist only as archived are pool-surveys of empty pools to which cover is credited without an introduction.", length(SA) - length(SB))
line("Values that differ between the two formulas among the common %d: %d.", length(SB), sum(abs(A$RGR[SB] - B$RGR[SB]) > 1e-12))
line("Yeo-Johnson parameter estimated from: the 424 archived values %s; the common 359, archived formula %s; the common 359, designed formula %s.",
     num(lambda[["L424"]], 7), num(lambda[["L359A"]], 7), num(lambda[["L359B"]], 7))

cell <- function(formula, rows, lambda_name) {
  data <- if (formula == "archived") A else B
  model <- fit_rir(data[rows, ], lambda = lambda[[lambda_name]])
  marginal <- ame_number(model)
  data.frame(formula = formula, pool_surveys = length(rows), lambda_from = lambda_name, lambda = lambda[[lambda_name]],
             AME = marginal$estimate, low = marginal$low, high = marginal$high, p = marginal$p,
             response_SD = attr(model, "response_sd"), AME_in_SD = marginal$estimate / attr(model, "response_sd"))
}
grid <- do.call(rbind, c(
  lapply(names(lambda), function(l) cell("archived", SA, l)),
  lapply(names(lambda), function(l) cell("archived", SB, l)),
  lapply(names(lambda), function(l) cell("designed", SB, l))))
rownames(grid) <- NULL
line("")
line("1a. The nine combinations that exist (average marginal effect of the number of introductions; model-based 95%% interval)")
line("    The designed formula on 424 pool-surveys does not exist: it leaves 65 of them without a value.")
show(grid, digits = 5)
pick <- function(formula, n, l) grid$AME[grid$formula == formula & grid$pool_surveys == n & grid$lambda_from == l]
pick_sd <- function(formula, n, l) grid$AME_in_SD[grid$formula == formula & grid$pool_surveys == n & grid$lambda_from == l]

line("")
line("1b. Like for like: the same 359 pool-surveys and the same transformation; only the formula differs")
for (l in names(lambda)) {
  line("  lambda %s (%s):  archived formula %s  ->  designed formula %s   (%s; in SD units %s -> %s)", num(lambda[[l]], 5), l,
       num(pick("archived", 359, l), 5), num(pick("designed", 359, l), 5), percent(pick("designed", 359, l), pick("archived", 359, l)),
       num(pick_sd("archived", 359, l), 4), num(pick_sd("designed", 359, l), 4))
}
raw_cell <- function(formula, rows) {
  data <- if (formula == "archived") A else B
  marginal <- ame_number(fit_rir(data[rows, ], raw = TRUE))
  data.frame(formula = formula, pool_surveys = length(rows), AME = marginal$estimate, low = marginal$low, high = marginal$high, p = marginal$p)
}
raw <- rbind(raw_cell("archived", SA), raw_cell("archived", SB), raw_cell("designed", SB))
line("  untransformed rate (per day), the same three data sets:")
show(raw, digits = 5)
line("  untransformed, like for like on the common 359: %s -> %s (%s).", num(raw$AME[2], 5), num(raw$AME[3], 5), percent(raw$AME[3], raw$AME[2]))
line("  The size of the like-for-like change depends on the scale: about a sixth on the transformed scale, about a half on the untransformed one.")
line("  Estimates obtained under different transformation parameters are on different scales; a percentage change between them has no")
line("  direct meaning. What can be compared across all cells is the sign, whether the interval excludes zero, and the effect in SD units.")

line("")
line("1c. A step-by-step decomposition depends on the order of the steps")
path <- function(label, cells) {
  values <- vapply(cells, function(x) pick(x[1], as.integer(x[2]), x[3]), numeric(1))
  total <- values[length(values)] - values[1]
  steps <- diff(values)
  line("  %s", label)
  for (k in seq_along(steps)) {
    line("      %-58s %s -> %s   %5.1f%% of the total change", names(cells)[k + 1], num(values[k], 5), num(values[k + 1], 5), 100 * steps[k] / total)
  }
  invisible(100 * steps / total)
}
start <- c("archived", "424", "L424")
path("Order 1: pool-surveys, then formula, then transformation (the order used in the third version)",
     list(start = start, "fewer pool-surveys" = c("archived", "359", "L424"), "formula" = c("designed", "359", "L424"), "transformation re-estimated" = c("designed", "359", "L359B")))
path("Order 2: pool-surveys, then transformation, then formula, then transformation again",
     list(start = start, "fewer pool-surveys" = c("archived", "359", "L424"), "transformation re-estimated (archived values)" = c("archived", "359", "L359A"),
          "formula" = c("designed", "359", "L359A"), "transformation re-estimated (designed values)" = c("designed", "359", "L359B")))
path("Order 3: formula and pool-surveys together (the 65 values vanish because of the formula), then transformation",
     list(start = start, "formula, which removes 65 pool-surveys" = c("designed", "359", "L424"), "transformation re-estimated" = c("designed", "359", "L359B")))
line("  A fourth order, formula before pool-surveys, does not exist: the designed formula has no value for the 65 pool-surveys.")
line("  The steps are not separate causes. One decision, how added cover is credited, removes 65 values, changes 23 others and moves")
line("  the estimated transformation; the shares above describe a path of calculations, not how much each of three causes contributes.")
line("  In SD units, each data set with its own transformation: %s (archived, 424) -> %s (archived, common 359) -> %s (designed, 359).",
     num(pick_sd("archived", 424, "L424"), 4), num(pick_sd("archived", 359, "L359A"), 4), num(pick_sd("designed", 359, "L359B"), 4))

# ===========================================================================
rule("2. Three against two introductions on day 84")
# ===========================================================================
wilson <- function(yes, n, z = qnorm(0.975)) {
  p <- yes / n; centre <- (p + z^2 / (2 * n)) / (1 + z^2 / n); half <- z * sqrt(p * (1 - p) / n + z^2 / (4 * n^2)) / (1 + z^2 / n)
  c(p = p, low = centre - half, high = centre + half)
}
# Difference of two proportions with the interval of Newcombe (1998, method 10), built from the two Wilson intervals.
difference <- function(yes1, n1, yes2, n2) {
  a <- wilson(yes1, n1); b <- wilson(yes2, n2); d <- a[["p"]] - b[["p"]]
  c(difference = d, low = d - sqrt((a[["p"]] - a[["low"]])^2 + (b[["high"]] - b[["p"]])^2), high = d + sqrt((a[["high"]] - a[["p"]])^2 + (b[["p"]] - b[["low"]])^2))
}
present <- function(day, assigned) { x <- subset(surveys, Day == day & Assigned %in% assigned & !is.na(presence)); c(yes = sum(x$presence), n = nrow(x)) }

line("2a. Pools with hydrilla, by introductions assigned and survey day (archive; pools without a cover value are left out of that survey)")
counts <- sapply(SURVEY_DAYS, function(day) sapply(3:1, function(g) { x <- present(day, g); share(x[["yes"]], x[["n"]]) }))
dimnames(counts) <- list(assigned = c("three", "two", "one"), day = SURVEY_DAYS)
print(noquote(counts), right = TRUE)
line("  Introductions: day 0 (all pools), day 28 (pools assigned two or three), day 56 (pools assigned three), each after that day's survey. Flood: day 52.")

line("")
line("2b. Pools assigned three against pools assigned two")
for (day in c(14, 28, 42, 56, 70, 84)) {
  three <- present(day, 3); two <- present(day, 2)
  test <- fisher.test(matrix(c(three[["yes"]], three[["n"]] - three[["yes"]], two[["yes"]], two[["n"]] - two[["yes"]]), nrow = 2))
  d <- difference(three[["yes"]], three[["n"]], two[["yes"]], two[["n"]])
  line("  day %2d: %s against %s; difference %+.3f (95%% interval %+.3f to %+.3f); Fisher's exact test p = %s%s",
       day, share(three[["yes"]], three[["n"]]), share(two[["yes"]], two[["n"]]), d[["difference"]], d[["low"]], d[["high"]], p_text(test$p.value),
       if (day <= 56) "   [both groups had received the same]" else sprintf("   [%d days after the third introduction]", day - 56))
}
line("  Until day 28 both groups had received one introduction, and from day 28 to day 56 two. A difference on days 14 to 56 cannot be")
line("  an effect of the third introduction.")

line("")
line("2c. What happened to each pool between day 56 (before the third introduction) and day 84")
wide <- reshape(surveys[, c("Pool_ID", "Assigned", "Prop_Size", "Day", "presence", "Per_Cover")], idvar = c("Pool_ID", "Assigned", "Prop_Size"), timevar = "Day", direction = "wide")
for (g in 3:1) {
  x <- subset(wide, Assigned == g & !is.na(presence.56) & !is.na(presence.84))
  line("  assigned %s (%d pools with both surveys): empty on day 56 and occupied on day 84: %s; occupied on day 56 and still on day 84: %s",
       c("one", "two", "three")[g], nrow(x), share(sum(x$presence.56 == 0 & x$presence.84 == 1), sum(x$presence.56 == 0)),
       share(sum(x$presence.56 == 1 & x$presence.84 == 1), sum(x$presence.56 == 1)))
}
empty56 <- subset(wide, presence.56 == 0 & !is.na(presence.84))
t32 <- with(subset(empty56, Assigned %in% 2:3), table(Assigned, presence.84))
line("  Among pools that were empty on day 56: occupied on day 84 in %s with the third introduction and in %s (assigned two) or %s (assigned one) without it.",
     share(t32["3", "1"], sum(t32["3", ])), share(t32["2", "1"], sum(t32["2", ])),
     with(subset(empty56, Assigned == 1), share(sum(presence.84 == 1), length(presence.84))))
line("  Fisher's exact test, assigned three against assigned two, pools empty on day 56: p = %s.", p_text(fisher.test(t32)$p.value))
line("  Hydrilla reappeared in some pools that received nothing after the flood, so an empty survey does not prove that every plant was gone.")

line("")
line("2d. Cover and rates on day 84, three against two")
end <- subset(A, Day == 84)
mw <- function(label, variable, data) {
  three <- data[[variable]][data$Assigned == 3]; two <- data[[variable]][data$Assigned == 2]
  three <- three[is.finite(three)]; two <- two[is.finite(two)]
  test <- suppressWarnings(wilcox.test(three, two))
  line("  %-34s n = %d and %d; medians %s and %s; means %s and %s; Mann-Whitney W = %.0f, p = %s", label, length(three), length(two),
       num(median(three)), num(median(two)), num(mean(three)), num(mean(two)), test$statistic, p_text(test$p.value))
}
mw("cover (%), all pools", "Per_Cover", end)
mw("cover (%), occupied pools only", "Per_Cover", subset(end, Per_Cover > 0))
endB <- subset(B, Day == 84)
mw("absolute rate, day 70 to 84", "Growth_Rate", endB)
mw("relative rate, day 70 to 84", "RGR", endB)
line("  (rates with added cover as designed; nothing was added between day 70 and day 84, so both formulas agree here for pools with hydrilla on day 70)")

line("")
line("2e. What the comparison can and cannot show")
line("  Pools were assigned their number of introductions, so three against two on day 84 is a comparison of assigned groups.")
line("  It estimates what the third introduction, given 28 days before the last survey and 4 days after the flood, left behind.")
line("  It cannot separate a third event from an event after the flood or from a recent event: no pool received a third introduction")
line("  before the flood, and none received its last introduction equally long before the survey without it.")
line("  It cannot separate regrowth of an earlier population from survival of the new fragments in the pools that were empty on day 56.")
line("  And it says nothing about persistence beyond 28 days.")

# ===========================================================================
rule("3. Comparisons that the article gives in words or counts only")
# ===========================================================================
line("3a. Presence on day 84: pools with against without the introduction after the flood (article: 28 of 30 against 9 + 4 of 60, no test)")
with_third <- present(84, 3); without <- present(84, 1:2)
test <- fisher.test(matrix(c(with_third[["yes"]], with_third[["n"]] - with_third[["yes"]], without[["yes"]], without[["n"]] - without[["yes"]]), nrow = 2))
d <- difference(with_third[["yes"]], with_third[["n"]], without[["yes"]], without[["n"]])
line("  archive: %s against %s; difference %+.3f (95%% interval %+.3f to %+.3f); Fisher's exact test p = %s",
     share(with_third[["yes"]], with_third[["n"]]), share(without[["yes"]], without[["n"]]), d[["difference"]], d[["low"]], d[["high"]], formatC(test$p.value, digits = 4, format = "e"))
two <- present(84, 2); one <- present(84, 1)
test21 <- fisher.test(matrix(c(two[["yes"]], two[["n"]] - two[["yes"]], one[["yes"]], one[["n"]] - one[["yes"]]), nrow = 2))
line("  two against one introduction, neither after the flood: %s against %s; Fisher's exact test p = %s", share(two[["yes"]], two[["n"]]), share(one[["yes"]], one[["n"]]), p_text(test21$p.value))

line("")
line("3b. Cover by number of introductions (article: before the flood two introductions '7%% more coverage' than one; after it '1%% more')")
line("    The archived script takes these means on day 42 and on day 56, by its own code for the number of introductions (pools assigned")
line("    three count as two on both days), from the pool-surveys that have a relative rate.")
as_script <- function(day, by) { x <- A[A$Day == day & is.finite(A$RGR), ]; tapply(x$Per_Cover, x[[by]], mean) }
all_pools <- function(day, by) { x <- subset(surveys, Day == day & !is.na(Per_Cover)); tapply(x$Per_Cover, x[[by]], mean) }
report_number <- function(day, label) {
  script <- as_script(day, "coded"); everyone <- all_pools(day, "coded")
  n <- table(A$coded[A$Day == day & is.finite(A$RGR)])
  line("  day %d (%s), as the archived script: one %s%% (n = %d), two %s%% (n = %d); two minus one: %s percentage points; ratio %s",
       day, label, num(script[["1"]]), n[["1"]], num(script[["2"]]), n[["2"]], num(script[["2"]] - script[["1"]]), num(script[["2"]] / script[["1"]]))
  line("          all pools with a cover value: one %s%%, two %s%%; two minus one: %s percentage points", num(everyone[["1"]]), num(everyone[["2"]]), num(everyone[["2"]] - everyone[["1"]]))
}
report_number(42, "last survey before the flood")
report_number(56, "first survey after the flood, before the third introduction")
d42 <- subset(surveys, Day == 42 & !is.na(Per_Cover))
test <- suppressWarnings(wilcox.test(d42$Per_Cover[d42$received == 2], d42$Per_Cover[d42$received == 1]))
line("  day 42, all pools, two against one received: medians %s%% and %s%%; Mann-Whitney p = %s", num(median(d42$Per_Cover[d42$received == 2])), num(median(d42$Per_Cover[d42$received == 1])), p_text(test$p.value))
d56 <- subset(surveys, Day == 56 & !is.na(Per_Cover))
test <- suppressWarnings(wilcox.test(d56$Per_Cover[d56$received == 2], d56$Per_Cover[d56$received == 1]))
line("  day 56, all pools, two against one received: medians %s%% and %s%%; pools with hydrilla %s and %s; Mann-Whitney p = %s",
     num(median(d56$Per_Cover[d56$received == 2])), num(median(d56$Per_Cover[d56$received == 1])),
     share(sum(d56$Per_Cover[d56$received == 2] > 0), sum(d56$received == 2)), share(sum(d56$Per_Cover[d56$received == 1] > 0), sum(d56$received == 1)), p_text(test$p.value))

line("")
line("3c. Later surveys after the flood, pools without the third introduction (the article gives no numbers for these)")
for (days in list(70, 84)) {
  x <- subset(surveys, Day %in% days & !is.na(Per_Cover))
  by_assigned <- tapply(x$Per_Cover, x$Assigned, mean)
  line("  day %d, mean cover by introductions assigned: one %s%%, two %s%%, three %s%%", days, num(by_assigned[["1"]]), num(by_assigned[["2"]]), num(by_assigned[["3"]]))
}
post <- subset(surveys, Day > 56 & !is.na(Per_Cover) & Assigned %in% 1:2)
pool_means <- aggregate(Per_Cover ~ Pool_ID + Assigned, data = post, FUN = mean)
test <- suppressWarnings(wilcox.test(pool_means$Per_Cover[pool_means$Assigned == 2], pool_means$Per_Cover[pool_means$Assigned == 1]))
line("  days 70 and 84, one mean per pool: assigned two %s%%, assigned one %s%%; Mann-Whitney p = %s",
     num(mean(pool_means$Per_Cover[pool_means$Assigned == 2])), num(mean(pool_means$Per_Cover[pool_means$Assigned == 1])), p_text(test$p.value))
line("  On day 56 pools with two introductions had slightly more cover than pools with one; on days 70 and 84 they had less.")

line("")
line("3d. Cover by fragments per event (article: before the flood 16 fragments '20%% more cover' than 4; after it 'no longer present')")
report_size <- function(day) {
  script <- as_script(day, "Prop_Size"); everyone <- all_pools(day, "Prop_Size")
  line("  day %d, as the archived script: 4 fragments %s%%, 8 fragments %s%%, 16 fragments %s%%; 16 minus 4: %s percentage points", day,
       num(script[["4"]]), num(script[["8"]]), num(script[["16"]]), num(script[["16"]] - script[["4"]]))
  line("          all pools with a cover value: 4 fragments %s%%, 8 fragments %s%%, 16 fragments %s%%; 16 minus 4: %s percentage points",
       num(everyone[["4"]]), num(everyone[["8"]]), num(everyone[["16"]]), num(everyone[["16"]] - everyone[["4"]]))
}
report_size(42); report_size(56)
last <- all_pools(84, "Prop_Size")
line("  day 84, all pools: 4 fragments %s%%, 8 fragments %s%%, 16 fragments %s%%; 16 minus 4: %s percentage points", num(last[["4"]]), num(last[["8"]]), num(last[["16"]]), num(last[["16"]] - last[["4"]]))
for (day in c(42, 56, 84)) {
  x <- subset(surveys, Day == day & !is.na(Per_Cover))
  rho <- suppressWarnings(cor.test(x$Per_Cover, x$Prop_Size, method = "spearman"))
  line("  day %d, cover against fragments per event, all pools: Spearman rho = %s, p = %s", day, num(rho$estimate), p_text(rho$p.value))
}
size84 <- sapply(c(4, 8, 16), function(s) { x <- subset(surveys, Day == 84 & Prop_Size == s & !is.na(presence)); share(sum(x$presence), nrow(x)) })
line("  day 84, pools with hydrilla by fragments per event (4, 8, 16): %s", paste(size84, collapse = ", "))

# ===========================================================================
rule("4. Presence and cover under the four codings: direction and size")
# ===========================================================================
variants <- list(c("archived code, flood phase (the article)", "coded", "flood"), c("number received, flood phase", "received", "flood"),
                 c("archived code, survey-day effects", "coded", "day"), c("number received, survey-day effects", "received", "day"))
summarise <- function(fit, title) {
  rows <- do.call(rbind, lapply(variants, function(v) { m <- ame_number(suppressWarnings(fit(A, number = v[2], time = v[3])), v[2]); data.frame(coding = v[1], AME = m$estimate, low = m$low, high = m$high, p = m$p) }))
  line("%s", title); show(rows, digits = 4)
  line("  all four positive: %s; smallest %s, largest %s; the largest is %.0f%% above the smallest.", if (all(rows$AME > 0)) "yes" else "no",
       num(min(rows$AME)), num(max(rows$AME)), 100 * (max(rows$AME) / min(rows$AME) - 1))
}
summarise(fit_presence, "Presence: average marginal effect of one further introduction, as a change in probability")
summarise(fit_cover, "Cover where present: average marginal effect of one further introduction, in percentage points")
line("The direction is the same under all four codings. The size is not: it depends on the coding.")

# ===========================================================================
rule("5. Turions at the end of the experiment")
# ===========================================================================
# Article, Results 3.1: of the 41 pools with hydrilla on day 84, 25 had hydrilla that produced turions.
# The archive's description defines Tur_prod as the presence of turions on the final sample (0 absent, 1 present).
treated <- subset(archive$pools, Prop_Num != 0)
treated$occupied84 <- treated$Per_Cover_84 > 0
line("5a. What the archive holds")
line("  Treated pools: %d. With a value of Tur_prod: %d (missing: %d). Values: %s.", nrow(treated), sum(!is.na(treated$Tur_prod)), sum(is.na(treated$Tur_prod)),
     paste(sprintf("%s: %d", names(table(treated$Tur_prod, useNA = "ifany")), as.integer(table(treated$Tur_prod, useNA = "ifany"))), collapse = ", "))
line("  Pools with hydrilla on day 84 by cover: %d; by the presence column: %d.", sum(treated$occupied84, na.rm = TRUE), sum(treated$Occ_84 == 1, na.rm = TRUE))
line("  Turions recorded in %d pools, of which %d held hydrilla on day 84. Article: 25 of 41.",
     sum(treated$Tur_prod == 1, na.rm = TRUE), sum(treated$Tur_prod == 1 & treated$occupied84, na.rm = TRUE))
controls <- subset(archive$pools, Prop_Num == 0)
line("  Control pools: %d; with turions recorded: %d.", nrow(controls), sum(controls$Tur_prod == 1, na.rm = TRUE))

line("")
line("5b. Turions by introductions assigned (rows) -- pools, pools with hydrilla on day 84, pools with turions")
turion_table <- do.call(rbind, lapply(3:1, function(g) {
  x <- subset(treated, Prop_Num == g)
  data.frame(assigned = c("one", "two", "three")[g], pools = nrow(x), occupied = sum(x$occupied84, na.rm = TRUE), turions = sum(x$Tur_prod == 1, na.rm = TRUE),
             turions_and_occupied = sum(x$Tur_prod == 1 & x$occupied84, na.rm = TRUE))
}))
show(turion_table)
x3 <- turion_table$turions_and_occupied[1]; occ3 <- turion_table$occupied[1]; n3 <- turion_table$pools[1]
x12 <- sum(turion_table$turions_and_occupied[2:3]); occ12 <- sum(turion_table$occupied[2:3]); n12 <- sum(turion_table$pools[2:3])
line("  With the introduction after the flood: turions in %s pools, that is %s of the occupied pools.", share(x3, n3), share(x3, occ3))
line("  Without it:                            turions in %s pools, that is %s of the occupied pools.", share(x12, n12), share(x12, occ12))

line("")
line("5c. What the published totals alone allow (28 and 13 occupied pools, 25 with turions, 30 and 60 pools assigned)")
total <- 25; occ_with <- 28; occ_without <- 13; n_with <- 30; n_without <- 60
lowest <- max(0, total - occ_without); highest <- min(occ_with, total)
line("  Turion pools among the 28 with the introduction after the flood: at least %d, at most %d.", lowest, highest)
line("  Difference in the share of all assigned pools (with minus without): from %d/60 to %d/60, that is %+.4f to %+.4f.",
     3 * lowest - total, 3 * highest - total, (3 * lowest - total) / 60, (3 * highest - total) / 60)
line("  Difference in the share of occupied pools: from %+.4f (at %d) to %+.4f (at %d); it changes sign between %d and %d.",
     lowest / occ_with - (total - lowest) / occ_without, lowest, highest / occ_with - (total - highest) / occ_without, highest,
     max(which(sapply(lowest:highest, function(x) x / occ_with < (total - x) / occ_without))) + lowest - 1,
     min(which(sapply(lowest:highest, function(x) x / occ_with > (total - x) / occ_without))) + lowest - 1)
line("  The archive's value lies %s these bounds: %d.", if (x3 >= lowest && x3 <= highest) "within" else "OUTSIDE", x3)

line("")
line("5d. Statistical uncertainty, given the archive's distribution")
all_assigned <- matrix(c(x3, n3 - x3, x12, n12 - x12), nrow = 2)
occupied_only <- matrix(c(x3, occ3 - x3, x12, occ12 - x12), nrow = 2)
d_all <- difference(x3, n3, x12, n12); d_occ <- difference(x3, occ3, x12, occ12)
line("  All assigned pools:  %s against %s; difference %+.3f (95%% interval %+.3f to %+.3f); Fisher's exact test p = %s",
     share(x3, n3), share(x12, n12), d_all[["difference"]], d_all[["low"]], d_all[["high"]], p_text(fisher.test(all_assigned)$p.value))
line("  Occupied pools only: %s against %s; difference %+.3f (95%% interval %+.3f to %+.3f); Fisher's exact test p = %s",
     share(x3, occ3), share(x12, occ12), d_occ[["difference"]], d_occ[["low"]], d_occ[["high"]], p_text(fisher.test(occupied_only)$p.value))

line("")
line("5e. Who is in the occupied group (selection)")
state <- treated[, c("Pool_ID", "Prop_Num", "Prop_Size", "Tur_prod", "occupied84", "Per_Cover_56", "Per_Cover_84")]
state$occupied56 <- state$Per_Cover_56 > 0
for (g in 3:1) {
  x <- subset(state, Prop_Num == g & occupied84)
  line("  assigned %s, occupied on day 84 (%d pools): already occupied on day 56: %d, with turions %s; empty on day 56: %d, with turions %s",
       c("one", "two", "three")[g], nrow(x), sum(x$occupied56), share(sum(x$Tur_prod[x$occupied56] == 1), sum(x$occupied56)),
       sum(!x$occupied56), share(sum(x$Tur_prod[!x$occupied56] == 1), sum(!x$occupied56)))
}
occupied <- subset(state, occupied84)
line("  All occupied pools: turions in %s of those already occupied on day 56 and in %s of those empty on day 56.",
     share(sum(occupied$Tur_prod[occupied$occupied56] == 1), sum(occupied$occupied56)), share(sum(occupied$Tur_prod[!occupied$occupied56] == 1), sum(!occupied$occupied56)))
line("  Median cover on day 84: %s%% in occupied pools with turions, %s%% in occupied pools without.",
     num(median(occupied$Per_Cover_84[occupied$Tur_prod == 1])), num(median(occupied$Per_Cover_84[occupied$Tur_prod == 0])))
size_t <- sapply(c(4, 8, 16), function(s) { x <- subset(treated, Prop_Size == s); share(sum(x$Tur_prod == 1, na.rm = TRUE), nrow(x)) })
line("  Turions by fragments per event (4, 8, 16), all assigned pools: %s.", paste(size_t, collapse = ", "))
line("  The occupied pools of the two groups are not comparable sets: with the third introduction most were refilled 28 days before the")
line("  harvest; without it they are the few that kept or regained hydrilla after the flood. Being occupied is itself an outcome of the")
line("  treatment, so a comparison among occupied pools is not a comparison of assigned groups.")

rule("6. How the treatments are distributed over the pools (allocation)")
line("  The article says how the pools were chosen: by stratified random sampling on flood height and volume. It does not say how the")
line("  nine treatments were allocated to the chosen pools. The archive holds six properties of each pool that do not depend on the")
line("  treatment. The table compares them between the levels of each factor (Kruskal-Wallis test; rho = Spearman's rank correlation")
line("  with the level). Twelve tests are shown; about one in twenty would fall below 0.05 by chance alone.")
pool_properties <- c("Flood_Hgt_ft" = "flood height (ft)", "Depth_cm" = "depth (cm)", "SA_cm2" = "surface area (cm2)",
                     "Volume" = "volume (cm3)", "Lip_cm" = "lip height (cm)", "Can_Cov" = "canopy cover")
balance <- do.call(rbind, lapply(names(pool_properties), function(v) {
  x <- suppressWarnings(as.numeric(treated[[v]]))
  by_number <- tapply(x, treated$Prop_Num, median, na.rm = TRUE)
  by_fragments <- tapply(x, treated$Prop_Size, median, na.rm = TRUE)
  data.frame(property = pool_properties[[v]], pools = sum(!is.na(x)),
             one = by_number[["1"]], two = by_number[["2"]], three = by_number[["3"]],
             p_number = kruskal.test(x, factor(treated$Prop_Num))$p.value,
             rho_number = suppressWarnings(cor(x, treated$Prop_Num, method = "spearman", use = "complete.obs")),
             f4 = by_fragments[["4"]], f8 = by_fragments[["8"]], f16 = by_fragments[["16"]],
             p_fragments = kruskal.test(x, factor(treated$Prop_Size))$p.value,
             rho_fragments = suppressWarnings(cor(x, treated$Prop_Size, method = "spearman", use = "complete.obs")))
}))
line("")
line("6a. Medians by number of introductions assigned (one, two, three) and by fragments per event (f4, f8, f16)")
show(balance, p_columns = c("p_number", "p_fragments"))
cells <- table(number = treated$Prop_Num, fragments = treated$Prop_Size)
line("")
line("6b. Pools per combination of the two factors: %s (lowest %d, highest %d).", paste(as.vector(cells), collapse = ", "), min(cells), max(cells))
line("  Smallest p-value among the twelve tests: %s; tests below 0.05: %d of 12.",
     p_text(min(c(balance$p_number, balance$p_fragments))), sum(c(balance$p_number, balance$p_fragments) < 0.05))
line("  Largest absolute rank correlation: %s.", num(max(abs(c(balance$rho_number, balance$rho_fragments)))))
line("")
line("6c. What this does and does not show")
p_all <- c(balance$p_number, balance$p_fragments); below <- sum(p_all < 0.05)
labels_all <- c(paste(balance$property, "by number of introductions"), paste(balance$property, "by fragments per event"))
if (below > 0) line("  Below 0.05: %s.", paste(sprintf("%s (p = %s)", labels_all[p_all < 0.05], p_text(p_all[p_all < 0.05])), collapse = "; "))
line("  If the twelve tests were independent and the allocation random, at least %d of them would fall below 0.05 with probability %s",
     below, num(1 - pbinom(below - 1, 12, 0.05)))
line("  (the six properties are correlated, so this is a rough guide). The differences therefore do not speak against a random")
line("  allocation. They do show that the treated groups are not identical in the recorded properties: pools given 8 fragments are")
line("  shallower and smaller than the others, and pools assigned more introductions tend to have a smaller surface. Properties that")
line("  nobody recorded can differ as well. The statements of this project therefore say 'set by the experimenters', not")
line("  'randomised', and do not claim that the assigned groups are alike in everything else.")

rule("7. The same total, given in one event or in two (exploratory comparison of our own)")
line("  The article does not make this comparison. The design allows it for two totals only: 8 fragments (1 x 8 against 2 x 4) and")
line("  16 fragments (1 x 16 against 2 x 8). Pools with three events received 12, 24 or 48 fragments; no pool with fewer events did.")
line("  'Two events' means two events received before the survey: from day 42 on, the pools assigned two or three introductions;")
line("  from day 70 on, only the pools assigned two (the others had received a third).")

# Exact fraction of two integers, for thresholds that are reported as fractions.
fraction <- function(numerator, denominator) {
  if (denominator < 0) { numerator <- -numerator; denominator <- -denominator }
  g <- function(a, b) if (b == 0) abs(a) else g(b, a %% b)
  d <- g(numerator, denominator); sprintf("%d/%d", numerator %/% d, denominator %/% d)
}
# Interval for a weighted sum of independent proportions (MOVER, Zou and Donner 2008), built from Wilson intervals;
# for two proportions with weights +1 and -1 it is the Newcombe interval used above.
weighted_difference <- function(yes, n, weight) {
  w <- t(mapply(wilson, yes, n)); estimate <- sum(weight * w[, "p"])
  low <- estimate - sqrt(sum(ifelse(weight > 0, (weight * (w[, "p"] - w[, "low"]))^2, (weight * (w[, "high"] - w[, "p"]))^2)))
  high <- estimate + sqrt(sum(ifelse(weight > 0, (weight * (w[, "high"] - w[, "p"]))^2, (weight * (w[, "p"] - w[, "low"]))^2)))
  c(estimate = estimate, low = low, high = high)
}
# One comparison at a fixed total: counts c(yes_one, n_one, yes_two, n_two).
same_total <- function(label, counts8, counts16) {
  rows <- list("8" = counts8, "16" = counts16)
  d <- sapply(rows, function(x) x[3] / x[4] - x[1] / x[2])
  for (total in names(rows)) {
    x <- rows[[total]]; ci <- difference(x[3], x[4], x[1], x[2])
    p <- fisher.test(matrix(c(x[3], x[4] - x[3], x[1], x[2] - x[1]), nrow = 2))$p.value
    line("  %s total %2s: one event %s, two events %s; two minus one %+.3f (95%% interval %+.3f to %+.3f); Fisher's exact test p = %s",
         label, total, share(x[1], x[2]), share(x[3], x[4]), ci[["difference"]], ci[["low"]], ci[["high"]], p_text(p))
  }
  yes <- c(counts8[3], counts8[1], counts16[3], counts16[1]); n <- c(counts8[4], counts8[2], counts16[4], counts16[2])
  equal <- weighted_difference(yes, n, c(0.5, -0.5, 0.5, -0.5))
  line("  %s both totals, equal weights: %+.4f (95%% interval %+.3f to %+.3f)", label, equal[["estimate"]], equal[["low"]], equal[["high"]])
  # Weight on the total of 8 at which the weighted difference is zero: w = d16 / (d16 - d8), from the integer counts.
  n8 <- counts8[3] * counts8[2] - counts8[1] * counts8[4]; den8 <- counts8[2] * counts8[4]
  n16 <- counts16[3] * counts16[2] - counts16[1] * counts16[4]; den16 <- counts16[2] * counts16[4]
  if (n8 * n16 < 0) {
    line("  %s the two differences have opposite signs (%s and %s). The weighted difference is zero when the total of 8 has weight %s",
         label, fraction(n8, den8), fraction(n16, den16), fraction(n16 * den8, n16 * den8 - n8 * den16))
    line("  %s (%.4f); it is positive above that weight and negative below it. Equal weights give %s.", label,
         (n16 * den8) / (n16 * den8 - n8 * den16), fraction(n8 * den16 + n16 * den8, 2 * den8 * den16))
  } else {
    line("  %s the two differences have the same sign or one is zero (%s and %s): no weighting changes the direction.", label, fraction(n8, den8), fraction(n16, den16))
  }
  invisible(d)
}
cell <- function(day, events, fragments, groups = 1:3) {
  x <- subset(surveys, Day == day & received == events & Prop_Size == fragments & Assigned %in% groups & !is.na(presence))
  c(sum(x$presence), nrow(x))
}

line("")
line("7a. Before the flood: Figure 3 of the article ('before disturbance') and day 42 of the archive")
figure3_before <- list(one = c("4" = 4, "8" = 6, "16" = 9), n_one = 10, two = c("4" = 14, "8" = 13, "16" = 16), n_two = 20)
line("  Figure 3, pools with hydrilla. One event: %s of 10 (4, 8, 16 fragments). Two events: %s of 20. Together %d of 90.",
     paste(figure3_before$one, collapse = ", "), paste(figure3_before$two, collapse = ", "), sum(figure3_before$one) + sum(figure3_before$two))
archive42 <- sapply(c(4, 8, 16), function(s) c(one = cell(42, 1, s), two = cell(42, 2, s)))
line("  Archive, day 42.                  One event: %s of %s. Two events: %s of %s. Together %d of %d.",
     paste(archive42[1, ], collapse = ", "), paste(unique(archive42[2, ]), collapse = "/"), paste(archive42[3, ], collapse = ", "),
     paste(unique(archive42[4, ]), collapse = "/"), sum(archive42[c(1, 3), ]), sum(archive42[c(2, 4), ]))
line("  The two sources differ in the cell '1 x 16' (and in the total: 62 against %d occupied pools). The archive is the version", sum(archive42[c(1, 3), ]))
line("  submitted for review; which of the two is correct cannot be decided from the published material.")
line("")
same_total("Figure 3:", c(6, 10, 14, 20), c(9, 10, 13, 20))
line("")
same_total("Archive: ", c(cell(42, 1, 8), cell(42, 2, 4)), c(cell(42, 1, 16), cell(42, 2, 8)))

line("")
line("7b. The comparison that ignores the total: two events against one, all fragment numbers together (day 42)")
for (source in c("Figure 3", "Archive")) {
  one <- if (source == "Figure 3") c(sum(figure3_before$one), 30) else c(sum(archive42[1, ]), sum(archive42[2, ]))
  two <- if (source == "Figure 3") c(sum(figure3_before$two), 60) else c(sum(archive42[3, ]), sum(archive42[4, ]))
  ci <- difference(two[1], two[2], one[1], one[2])
  line("  %-9s one event %s, two events %s; two minus one %+.3f (95%% interval %+.3f to %+.3f). Pools with two events had received twice",
       paste0(source, ":"), share(one[1], one[2]), share(two[1], two[2]), ci[["difference"]], ci[["low"]], ci[["high"]])
}
line("  the fragments, so this difference mixes 'more events' with 'more fragments in total'.")
line("  The same fragments per event (so twice the total), two events minus one:")
for (source in c("Figure 3", "Archive")) {
  d <- sapply(1:3, function(i) if (source == "Figure 3") figure3_before$two[i] / 20 - figure3_before$one[i] / 10 else archive42[3, i] / archive42[4, i] - archive42[1, i] / archive42[2, i])
  line("  %-9s 4 fragments %+.3f, 8 fragments %+.3f, 16 fragments %+.3f; mean of the three %+.4f", paste0(source, ":"), d[1], d[2], d[3], mean(d))
}

line("")
line("7c. Time since the last introduction")
line("  On day 42 the pools with one event had received their fragments 42 days earlier; the pools with two events had received the")
line("  second half 14 days earlier. A comparison at the same 14 days after the last event uses different calendar days instead:")
for (total in c(8, 16)) {
  one14 <- cell(14, 1, total); one14_group1 <- cell(14, 1, total, groups = 1); two42 <- cell(42, 2, total / 2)
  ci <- difference(two42[1], two42[2], one14[1], one14[2])
  line("  total %2d: 1 x %2d on day 14: %s (all pools given %d fragments; pools assigned one event only: %s); 2 x %d on day 42: %s; two minus one %+.3f (%+.3f to %+.3f)",
       total, total, share(one14[1], one14[2]), total, share(one14_group1[1], one14_group1[2]), total / 2, share(two42[1], two42[2]), ci[["difference"]], ci[["low"]], ci[["high"]])
}
line("  Neither version isolates the number of events: at equal calendar time the last event differs in age, at equal age the")
line("  season, the age of the first fragments and the survey differ. The design has no arm that separates the two.")

line("")
line("7d. Assigned against received: the pools counted as 'two events' on day 42")
for (fragments in c(4, 8)) {
  a2 <- cell(42, 2, fragments, groups = 2); a3 <- cell(42, 2, fragments, groups = 3)
  line("  2 x %d: pools assigned two introductions %s, pools assigned three %s (both had received exactly two by day 42; Fisher's exact test p = %s)",
       fragments, share(a2[1], a2[2]), share(a3[1], a3[2]), p_text(fisher.test(matrix(c(a2[1], a2[2] - a2[1], a3[1], a3[2] - a3[1]), nrow = 2))$p.value))
}

line("")
line("7e. Every survey at which the comparison exists (archive)")
for (day in c(42, 56, 70, 84)) {
  line("  day %d (%s):", day, c("42" = "before the flood", "56" = "four days after the flood", "70" = "after the flood", "84" = "end")[[as.character(day)]])
  same_total("   ", c(cell(day, 1, 8), cell(day, 2, 4)), c(cell(day, 1, 16), cell(day, 2, 8)))
}
line("  Days 14 and 28: every pool had received one event, so there is nothing to compare.")
line("")
line("7f. Cover on day 42 at the same total (all pools of the cell, empty pools included)")
for (total in c(8, 16)) {
  one <- subset(surveys, Day == 42 & received == 1 & Prop_Size == total)$Per_Cover; two <- subset(surveys, Day == 42 & received == 2 & Prop_Size == total / 2)$Per_Cover
  line("  total %2d: median cover %s%% (1 x %d, n = %d) against %s%% (2 x %d, n = %d); means %s%% against %s%%; Mann-Whitney p = %s",
       total, num(median(one, na.rm = TRUE)), total, sum(!is.na(one)), num(median(two, na.rm = TRUE)), total / 2, sum(!is.na(two)),
       num(mean(one, na.rm = TRUE)), num(mean(two, na.rm = TRUE)), p_text(suppressWarnings(wilcox.test(two, one)$p.value)))
}
line("")
line("7g. Limits")
line("  Ten or twenty pools per cell: every interval above includes zero and effects of either sign. The article does not say how")
line("  treatments were allocated to pools (section 6). The comparison is ours, chosen after seeing the data, and is exploratory.")
line("  It shows that the published counts do not establish whether splitting a fixed number of fragments over two events helps or")
line("  harms; it does not show that the split makes no difference.")
