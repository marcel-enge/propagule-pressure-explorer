#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Project analysis of licensed data using the shared preparation functions.
# The data remain under CC BY 4.0. No claim is made to the archive code.
# Project work: selection of observations and treatment of missing outcomes.
# See ATTRIBUTION.md for full credits.
#
# Project check for Armstrong et al. (2027): what the comparisons measure
# once the outcome is defined precisely.
#
# Sections
#   1. Which pool-surveys enter the comparison of the invasion rates on day 84.
#      The archived script tests both rates on the pools whose relative rate
#      is finite. The absolute rate is defined for every pool with two cover
#      values, so the same comparison is repeated for all of them.
#   2. Cover as the product of two parts: the share of pools with any cover
#      and the mean cover of those pools. Differences between groups are split
#      into the two parts, with bootstrap intervals that resample whole pools.
#
# Everything here is our own calculation from the authors' archived data. It
# is shown beside the record it concerns and never counts as a test reported
# by the article.
#
# Usage
#   Rscript analysis/armstrong_outcomes.R path/to/unzipped/archive [--values=FILE] [--resamples=N]
# The text report goes to standard output. --values writes the key numbers as
# a two-column CSV, which the verification script compares with the stored copy.
#
# Requirements: as for armstrong_models_check.R. Runs in about half a minute.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
source(file.path(script_dir(), "armstrong_common.R"))

option <- function(name, default) {
  hit <- grep(paste0("^--", name, "="), commandArgs(TRUE), value = TRUE)
  if (length(hit)) sub(paste0("^--", name, "="), "", hit[1]) else default
}
RESAMPLES <- as.integer(option("resamples", "10000"))
VALUES_FILE <- option("values", NA)
SEED <- 20261224

kept <- list()
keep <- function(key, value) { kept[[key]] <<- value; invisible(value) }
share <- function(yes, n) sprintf("%d of %d", yes, n)

line("Own check: outcome definitions in Armstrong et al. (2027)")
version_line()

archive <- read_surveys(archive_folder())
surveys <- add_rates(archive$surveys, added_archived(archive$surveys))
surveys$status <- rate_status(surveys)
line("Pool-surveys: %d (90 pools, six surveys); with a cover value: %d.", nrow(surveys), sum(!is.na(surveys$Per_Cover)))

# ===========================================================================
rule("1. Day 84: which pools enter the comparison of the two rates")
# ===========================================================================
line("  Both rates describe the interval from day 70 to day 84. The absolute rate is the change in log(cover + 1) per day. It is")
line("  zero for a pool that is empty at both surveys and is defined for every pool with two cover values. The relative rate")
line("  divides that change by the log cover at the start. For a pool that starts empty the divisor is zero: the relative rate")
line("  is then undefined (0/0 if the pool stays empty, x/0 if hydrilla appears), not zero.")
end <- subset(surveys, Day == 84)
end$third <- end$Assigned == 3
end$group <- ifelse(end$third, "with third introduction", "without third introduction")

line("")
line("1a. Status of the 90 pools on day 84, by group")
status_table <- as.data.frame.matrix(table(end$status, end$group))
status_table <- cbind(status = rownames(status_table), status_table)
show(status_table)
for (g in unique(end$group)) {
  x <- subset(end, group == g)
  line("  %-27s assigned %d; cover value missing %d; relative rate finite %d; excluded by the filter %d (%.1f%%)",
       paste0(g, ":"), nrow(x), sum(is.na(x$Per_Cover) | is.na(x$Past_Cover)), sum(is.finite(x$RGR)),
       nrow(x) - sum(is.finite(x$RGR)), 100 * (nrow(x) - sum(is.finite(x$RGR))) / nrow(x))
  keep(paste0("day84.included.", if (g == "with third introduction") "with" else "without"), sum(is.finite(x$RGR)))
  keep(paste0("day84.assigned.", if (g == "with third introduction") "with" else "without"), nrow(x))
}
line("  The filter is the archived script's line 448: the day-84 data are reduced to rows with a finite relative rate before the")
line("  absolute rate is tested (line 450). The script gives no reason. The pooled model of the absolute rate (line 204) uses all rows.")
line("  Whether a pool passes the filter is decided by its cover on day 70, that is, by a state observed after the third")
line("  introduction (day 56). The two groups pass at very different rates.")

line("")
line("1b. The archived comparison, unchanged (pools with a finite relative rate)")
selected <- subset(end, is.finite(RGR))
rank_test <- function(values, third, label) {
  with <- values[third]; without <- values[!third]
  test <- suppressWarnings(wilcox.test(values ~ third))                      # as in the archived script: W for the group 'FALSE'
  shift <- suppressWarnings(wilcox.test(with, without, conf.int = TRUE))     # Hodges-Lehmann shift, with minus without
  superiority <- suppressWarnings(wilcox.test(with, without))$statistic / (length(with) * length(without))
  line("  %s", label)
  line("    with third introduction: n = %d, median %s, mean %s;  without: n = %d, median %s, mean %s",
       length(with), num(median(with)), num(mean(with)), length(without), num(median(without)), num(mean(without)))
  line("    Mann-Whitney W = %s, p = %s; shift (with minus without) %s (95%% interval %s to %s);",
       format(unname(test$statistic)), p_text(test$p.value), num(shift$estimate), num(shift$conf.int[1]), num(shift$conf.int[2]))
  line("    probability that a pool with the third introduction has the higher value: %s (ties count half)", num(superiority))
  invisible(list(W = unname(test$statistic), p = test$p.value, shift = unname(shift$estimate), low = shift$conf.int[1], high = shift$conf.int[2],
                 superiority = unname(superiority), n_with = length(with), n_without = length(without),
                 median_with = median(with), median_without = median(without)))
}
air_selected <- rank_test(selected$Growth_Rate, selected$third, "Absolute rate, filtered as archived (article: W = 249, p = 0.16)")
rir_selected <- rank_test(selected$RGR, selected$third, "Relative rate, filtered as archived (article: W = 219, p = 0.55)")
keep("day84.air.selected.W", air_selected$W); keep("day84.air.selected.p", air_selected$p)
keep("day84.rir.selected.W", rir_selected$W); keep("day84.rir.selected.p", rir_selected$p)

line("")
line("1c. The absolute rate for every pool for which it is defined")
defined <- subset(end, !is.na(Growth_Rate))
air_all <- rank_test(defined$Growth_Rate, defined$third, "Absolute rate, all pools with cover values on days 70 and 84")
keep("day84.air.all.W", air_all$W); keep("day84.air.all.p", air_all$p); keep("day84.air.all.shift", air_all$shift)
keep("day84.air.all.n_with", air_all$n_with); keep("day84.air.all.n_without", air_all$n_without)
excluded <- subset(defined, !is.finite(RGR))
line("  The %d pools that the filter removes: absolute rate exactly zero in %d (empty on both days), above zero in %d, below zero in %d.",
     nrow(excluded), sum(excluded$Growth_Rate == 0), sum(excluded$Growth_Rate > 0), sum(excluded$Growth_Rate < 0))
keep("day84.excluded.zero", sum(excluded$Growth_Rate == 0)); keep("day84.excluded.positive", sum(excluded$Growth_Rate > 0))
signs <- function(x) sprintf("%d falling, %d unchanged, %d rising", sum(x < 0), sum(x == 0), sum(x > 0))
line("  Direction of change from day 70 to day 84. With third introduction: %s. Without: %s.",
     signs(defined$Growth_Rate[defined$third]), signs(defined$Growth_Rate[!defined$third]))
cover <- function(day, third) { x <- subset(surveys, Day == day & (Assigned == 3) == third)$Per_Cover; mean(x, na.rm = TRUE) }
line("  Mean cover. With third introduction: %s%% on day 70, %s%% on day 84. Without: %s%% and %s%%.",
     num(cover(70, TRUE)), num(cover(84, TRUE)), num(cover(70, FALSE)), num(cover(84, FALSE)))

line("")
line("1d. What the two versions answer")
line("  Filtered: among pools that held hydrilla on day 70, did cover change differently in the following two weeks? The pools")
line("  compared are %d of 30 against %d of 60, selected by an outcome of the treatment; the comparison is not one of assigned groups.",
     air_selected$n_with, air_selected$n_without)
line("  Unfiltered: did the assigned groups differ in the change of cover from day 70 to day 84? Here most pools without the third")
line("  introduction are empty at both surveys and contribute a zero, while most pools with it lose part of the cover they were")
line("  given four weeks earlier. A lower rate in that group therefore reflects decline after re-introduction, not a harmful effect.")
line("  Neither version measures spread after the third introduction as such: the interval that contains that introduction is")
line("  day 56 to day 70, and its rate depends on how the added cover is credited (see armstrong_audit.R, section 3).")

line("")
line("1e. The same filter elsewhere in the archived script")
pass <- aggregate(cbind(rows = !is.na(surveys$Per_Cover), finite = is.finite(surveys$RGR)) ~ Day + Assigned, data = surveys, FUN = sum)
wide <- reshape(pass[, c("Day", "Assigned", "finite")], idvar = "Assigned", timevar = "Day", direction = "wide")
names(wide) <- sub("finite.", "day_", names(wide), fixed = TRUE)
line("  Pool-surveys with a finite relative rate, by introductions assigned (30 pools each) and survey day:")
show(wide)
line("  Used with the filter: the model of the relative rate (line 214 onwards), the day-84 tests of both rates (lines 448 to 482)")
line("  and the mean covers quoted for days 42 and 56 (lines 715 to 736). Day 42: %d of %d pools pass; day 56: %d of %d.",
     sum(is.finite(subset(surveys, Day == 42)$RGR)), sum(!is.na(subset(surveys, Day == 42)$Per_Cover)),
     sum(is.finite(subset(surveys, Day == 56)$RGR)), sum(!is.na(subset(surveys, Day == 56)$Per_Cover)))
for (day in c(42, 56)) {
  x <- subset(surveys, Day == day & !is.na(Per_Cover)); x$two <- x$coded >= 2
  line("  day %d, mean cover, two against one introduction as the script codes them: filtered %s%% (n = %d) against %s%% (n = %d); all pools %s%% (n = %d) against %s%% (n = %d)",
       day, num(mean(x$Per_Cover[x$two & is.finite(x$RGR)])), sum(x$two & is.finite(x$RGR)), num(mean(x$Per_Cover[!x$two & is.finite(x$RGR)])), sum(!x$two & is.finite(x$RGR)),
       num(mean(x$Per_Cover[x$two])), sum(x$two), num(mean(x$Per_Cover[!x$two])), sum(!x$two))
}
line("  The cover model itself (line 197) is fitted to pool-surveys with cover above zero by design: it is the second part of a")
line("  two-part model and estimates cover where hydrilla is present. Section 2 shows what that leaves out.")

# ===========================================================================
rule("2. Cover = share of pools with hydrilla x mean cover of those pools")
# ===========================================================================
line("  For a quantity that cannot be negative, mean = P(value > 0) x mean of the values above zero. A difference between two")
line("  groups then splits exactly into a part due to the shares and a part due to the cover where present:")
line("    p1*m1 - p0*m0 = (p1 - p0) * (m1 + m0)/2  +  (m1 - m0) * (p1 + p0)/2")
line("  The split describes the data. It is not a causal attribution: the pools with hydrilla are a different selection in each")
line("  group, so the second part compares unlike sets of pools.")

line("")
line("2a. Does 'cover above zero' agree with the data file's own presence column?")
both <- subset(surveys, !is.na(Per_Cover) & !is.na(Occ))
line("  Pool-surveys with both values: %d. Agree: %d. Cover above zero but recorded absent: %d. Cover zero but recorded present: %d.",
     nrow(both), sum((both$Per_Cover > 0) == (suppressWarnings(as.numeric(both$Occ)) == 1)),
     sum(both$Per_Cover > 0 & suppressWarnings(as.numeric(both$Occ)) == 0), sum(both$Per_Cover == 0 & suppressWarnings(as.numeric(both$Occ)) == 1))
only_one <- subset(surveys, xor(is.na(Per_Cover), is.na(suppressWarnings(as.numeric(Occ)))))
line("  Pool-surveys with only one of the two values: %d%s.", nrow(only_one),
     if (nrow(only_one)) sprintf(" (pool %s, day %s)", paste(only_one$Pool_ID, collapse = ", "), paste(only_one$Day, collapse = ", ")) else "")
keep("presence.disagree", nrow(both) - sum((both$Per_Cover > 0) == (suppressWarnings(as.numeric(both$Occ)) == 1)))

parts <- function(values) {
  values <- values[!is.na(values)]; positive <- values[values > 0]
  c(n = length(values), p = length(positive) / length(values), m = if (length(positive)) mean(positive) else NA_real_, mean = mean(values))
}
split_difference <- function(a, b) {     # a: comparison group, b: reference group
  c(total = a[["mean"]] - b[["mean"]], by_share = (a[["p"]] - b[["p"]]) * (a[["m"]] + b[["m"]]) / 2, by_cover = (a[["m"]] - b[["m"]]) * (a[["p"]] + b[["p"]]) / 2)
}
# Bootstrap that resamples whole pools within each group; 'frame' has one row per pool-survey with columns pool, group (TRUE = comparison), value.
bootstrap_split <- function(frame, resamples = RESAMPLES) {
  frame <- frame[!is.na(frame$value), ]
  by_pool <- split(frame$value, droplevels(frame$pool)); pool_group <- tapply(frame$group, droplevels(frame$pool), function(g) g[1])
  ids_a <- names(pool_group)[pool_group]; ids_b <- names(pool_group)[!pool_group]
  draws <- t(replicate(resamples, {
    a <- parts(unlist(by_pool[sample(ids_a, replace = TRUE)], use.names = FALSE)); b <- parts(unlist(by_pool[sample(ids_b, replace = TRUE)], use.names = FALSE))
    if (is.na(a[["m"]]) || is.na(b[["m"]])) rep(NA_real_, 3) else split_difference(a, b)
  }))
  list(low = apply(draws, 2, quantile, 0.025, na.rm = TRUE), high = apply(draws, 2, quantile, 0.975, na.rm = TRUE), undefined = sum(is.na(draws[, 1])))
}
report_split <- function(key, title, frame, label_a, label_b) {
  a <- parts(frame$value[frame$group]); b <- parts(frame$value[!frame$group]); d <- split_difference(a, b)
  set.seed(SEED); ci <- bootstrap_split(frame)
  line("  %s", title)
  line("    %-34s n = %3d; with hydrilla %s; cover where present %s%%; mean cover %s%%", paste0(label_a, ":"), a[["n"]], num(a[["p"]]), num(a[["m"]]), num(a[["mean"]]))
  line("    %-34s n = %3d; with hydrilla %s; cover where present %s%%; mean cover %s%%", paste0(label_b, ":"), b[["n"]], num(b[["p"]]), num(b[["m"]]), num(b[["mean"]]))
  line("    check: share x cover where present = %s and %s (identical to the means: %s)", num(a[["p"]] * a[["m"]]), num(b[["p"]] * b[["m"]]),
       if (isTRUE(all.equal(a[["p"]] * a[["m"]], a[["mean"]])) && isTRUE(all.equal(b[["p"]] * b[["m"]], b[["mean"]]))) "yes" else "NO")
  line("    difference in mean cover %s points (95%% interval %s to %s)", num(d[["total"]]), num(ci$low[["total"]]), num(ci$high[["total"]]))
  line("      through the share of pools with hydrilla:   %s points (%s to %s)", num(d[["by_share"]]), num(ci$low[["by_share"]]), num(ci$high[["by_share"]]))
  line("      through the cover where hydrilla is present: %s points (%s to %s)", num(d[["by_cover"]]), num(ci$low[["by_cover"]]), num(ci$high[["by_cover"]]))
  line("    the two parts add up to the difference: %s; resamples without hydrilla in one group (left out): %d of %d",
       if (isTRUE(all.equal(d[["by_share"]] + d[["by_cover"]], d[["total"]]))) "yes" else "NO", ci$undefined, RESAMPLES)
  for (name in names(d)) keep(paste0(key, ".", name), d[[name]])
  keep(paste0(key, ".p_a"), a[["p"]]); keep(paste0(key, ".p_b"), b[["p"]]); keep(paste0(key, ".m_a"), a[["m"]]); keep(paste0(key, ".m_b"), b[["m"]])
  invisible(d)
}
frame_for <- function(rows, group) data.frame(pool = rows$Pool_ID, group = group, value = rows$Per_Cover)

line("")
line("2b. Single surveys (one value per pool; %d bootstrap resamples of pools within groups, seed %d)", RESAMPLES, SEED)
d42 <- subset(surveys, Day == 42)
report_split("day42.events", "Day 42, before the flood: two introductions received against one", frame_for(d42, d42$received == 2), "two introductions (60 pools)", "one introduction (30 pools)")
d42f <- subset(d42, Prop_Size %in% c(4, 16))
report_split("day42.fragments", "Day 42, before the flood: 16 fragments per event against 4", frame_for(d42f, d42f$Prop_Size == 16), "16 fragments (30 pools)", "4 fragments (30 pools)")
d84 <- subset(surveys, Day == 84)
report_split("day84.third", "Day 84, end: with the third introduction against without", frame_for(d84, d84$Assigned == 3), "three introductions (30 pools)", "one or two (60 pools)")
d84f <- subset(d84, Prop_Size %in% c(4, 16))
report_split("day84.fragments", "Day 84, end: 16 fragments per event against 4", frame_for(d84f, d84f$Prop_Size == 16), "16 fragments (30 pools)", "4 fragments (30 pools)")

line("")
line("2c. Several surveys together (a pool contributes up to three values; whole pools are resampled)")
before <- subset(surveys, Day <= 42 & Prop_Size %in% c(4, 16))
report_split("before.fragments", "Days 14 to 42, before the flood: 16 fragments per event against 4", frame_for(before, before$Prop_Size == 16), "16 fragments", "4 fragments")
after <- subset(surveys, Day > 42 & Prop_Size %in% c(4, 16))
report_split("after.fragments", "Days 56 to 84, after the flood: 16 fragments per event against 4", frame_for(after, after$Prop_Size == 16), "16 fragments", "4 fragments")

line("")
line("2d. Limits")
line("  The cover model of the article estimates the second part only (cover where hydrilla is present) and the presence model the")
line("  first. Neither is the effect on mean cover of all pools, and the second part is not an effect of the treatment on a fixed")
line("  set of pools: which pools hold hydrilla differs between the groups and is itself a result of the treatment. On day 84 the")
line("  pools with hydrilla in the group with a third introduction were mostly refilled 28 days earlier, those in the other group")
line("  are the few that kept or regained it after the flood.")

if (!is.na(VALUES_FILE)) {
  out <- data.frame(key = names(kept), value = vapply(kept, function(v) formatC(as.numeric(v), digits = 12, format = "g"), ""))
  write.csv(out, VALUES_FILE, row.names = FALSE, quote = FALSE)
}
