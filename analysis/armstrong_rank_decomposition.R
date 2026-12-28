#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Archive methods reimplemented here. Any reproduced or adapted
# protected portions of the archived analysis retain CC BY 4.0.
# Project work: decomposition of the rank statistic.
# See ATTRIBUTION.md for full credits.
#
# Own check for Armstrong et al. (2027): what the Mann-Whitney test of final cover compares.
#
# The article reports that pools with another introduction after the flood had more cover at the end
# than pools without (W = 156, p < 0.005; mean cover about 7.5 times higher). Most pools without a
# third introduction had no hydrilla at all at the end. This script asks how much of the reported
# rank difference is 'more pools with hydrilla' and how much is 'more cover where there is hydrilla'.
#
# With theta = P(Y1 > Y0) + P(Y1 = Y0) / 2 for a pool with (1) and a pool without (0) the third
# introduction, p1 and p0 the shares of pools with cover above zero, and theta_pos the same
# probability among pairs of two occupied pools:
#
#     theta - 1/2 = (p1 - p0) / 2  +  p1 * p0 * (theta_pos - 1/2)
#
# The identity is arithmetic (section 3 derives it and checks it on every pair). It is not a
# statement about causes: section 8 says why.
#
# Sections
#   1. The data of the test, and the test as archived
#   2. Every pair of pools
#   3. The decomposition: derived, and checked against the pairs
#   4. Uncertainty of the components
#   5. Zeros and ties
#   6. Ranks, means, medians and distributions
#   7. The same question for the mean (compare analysis/armstrong_outcomes.R)
#   8. Why the split is arithmetic and not causal
#
# Everything is our own calculation from the authors' archived data.
#
# Usage
#   Rscript analysis/armstrong_rank_decomposition.R path/to/unzipped/archive [--values=FILE] [--resamples=N]
#
# Requirements: as for armstrong_models_check.R. Runs in a few seconds.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
source(file.path(script_dir(), "armstrong_common.R"))
values_arg <- grep("^--values=", commandArgs(TRUE), value = TRUE)
VALUES_FILE <- if (length(values_arg)) sub("^--values=", "", values_arg[1]) else NA
resamples_arg <- grep("^--resamples=", commandArgs(TRUE), value = TRUE)
B <- if (length(resamples_arg)) as.integer(sub("^--resamples=", "", resamples_arg[1])) else 100000L
SEED <- 20261224
kept <- list()
keep <- function(key, value) { kept[[key]] <<- value; invisible(value) }

line("Own check: the Mann-Whitney test of final cover in Armstrong et al. (2027), taken apart")
version_line()
folder <- archive_folder()
all_pools <- read.csv(file.path(folder, "Rockpool_Prop_Press.csv"), check.names = FALSE)
pools <- all_pools[all_pools$Prop_Num != 0, ]
pools$third <- pools$Prop_Num == 3
y1 <- pools$Per_Cover_84[pools$third]      # with the third introduction
y0 <- pools$Per_Cover_84[!pools$third]     # without

# ===========================================================================
rule("1. The data of the test, and the test as archived")
line("  Outcome: cover on day 84 (%% of the pool surface), one value per pool. Units: the 90 treated pools.")
line("  With a third introduction (assigned three): %d pools, %d with cover above zero, %d at zero, %d without a value.",
     length(y1), sum(y1 > 0, na.rm = TRUE), sum(y1 == 0, na.rm = TRUE), sum(is.na(y1)))
line("  Without (assigned one or two):              %d pools, %d with cover above zero, %d at zero, %d without a value.",
     length(y0), sum(y0 > 0, na.rm = TRUE), sum(y0 == 0, na.rm = TRUE), sum(is.na(y0)))
occ <- pools$Occ_84
line("  Presence taken from cover and the data file's own presence column agree on day 84: %s.",
     if (all((pools$Per_Cover_84 > 0) == (occ == 1))) "yes, for all 90 pools" else "NO")
keep("n_with", length(y1)); keep("n_without", length(y0))
keep("positive_with", sum(y1 > 0)); keep("positive_without", sum(y0 > 0))
# the archived call: wilcox.test(Per_Cover ~ Post_flood_intro) with the levels 'No', 'Yes'
group <- factor(ifelse(pools$third, "Yes", "No"))
archived <- suppressWarnings(wilcox.test(pools$Per_Cover_84 ~ group))
other <- suppressWarnings(wilcox.test(y1, y0))
line("  As archived (groups in the order 'No', 'Yes'): W = %s, p = %s   [article: W = 156, p < 0.005]", format(unname(archived$statistic)), p_text(archived$p.value))
line("  The other order ('Yes' first):                 W = %s, p = %s", format(unname(other$statistic)), p_text(other$p.value))
line("  The two add up to the number of pairs: %s + %s = %d = %d x %d.", format(unname(archived$statistic)), format(unname(other$statistic)),
     length(y1) * length(y0), length(y1), length(y0))
line("  R's W counts the pairs in which the first group has the larger value, and half of the tied pairs.")
line("  The reported 156 is therefore the count for the pools WITHOUT a third introduction.")
line("  With ties, R gives no exact p-value; it uses the normal approximation with a correction for ties and for continuity.")
exact_note <- tryCatch({ wilcox.test(y1, y0, exact = TRUE); "an exact p-value was computed" }, warning = function(w) conditionMessage(w))
line("  Asking R for the exact p-value: %s.", exact_note)
keep("W_archived_order", unname(archived$statistic)); keep("W_other_order", unname(other$statistic)); keep("p_archived", archived$p.value)

# ===========================================================================
rule("2. Every pair of pools")
pairs <- expand.grid(i = seq_along(y1), j = seq_along(y0))
a <- y1[pairs$i]; b <- y0[pairs$j]
n_pairs <- nrow(pairs)
wins <- sum(a > b); ties <- sum(a == b); losses <- sum(a < b)
theta <- (wins + ties / 2) / n_pairs
line("  Pairs of one pool with and one pool without the third introduction: %d.", n_pairs)
line("    the pool with the third introduction has more cover: %d", wins)
line("    equal cover:                                         %d", ties)
line("    the pool without has more cover:                     %d", losses)
line("  theta = (%d + %d / 2) / %d = %.6f. From the test: %s / %d = %.6f.", wins, ties, n_pairs, theta, format(unname(other$statistic)), n_pairs, unname(other$statistic) / n_pairs)
keep("pairs", n_pairs); keep("pairs_with_more", wins); keep("pairs_tied", ties); keep("pairs_without_more", losses); keep("theta", theta)
kind <- ifelse(a > 0 & b > 0, "both occupied", ifelse(a > 0 & b == 0, "only the pool with", ifelse(a == 0 & b > 0, "only the pool without", "both empty")))
table_kind <- table(factor(kind, levels = c("both occupied", "only the pool with", "only the pool without", "both empty")))
line("  The same pairs by what the two pools hold:")
for (name in names(table_kind)) {
  sel <- kind == name
  line("    %-24s %4d pairs: with more %4d, equal %4d, without more %4d", name, sum(sel), sum(a[sel] > b[sel]), sum(a[sel] == b[sel]), sum(a[sel] < b[sel]))
}
keep("pairs_both_occupied_with_more", sum(a[kind == "both occupied"] > b[kind == "both occupied"])); keep("pairs_both_occupied_tied", sum(a[kind == "both occupied"] == b[kind == "both occupied"]))
keep("zero_with", sum(y1 == 0)); keep("zero_without", sum(y0 == 0))
keep("pairs_both_occupied", unname(table_kind[["both occupied"]])); keep("pairs_only_with", unname(table_kind[["only the pool with"]]))
keep("pairs_only_without", unname(table_kind[["only the pool without"]])); keep("pairs_both_empty", unname(table_kind[["both empty"]]))

# ===========================================================================
rule("3. The decomposition: derived, and checked against the pairs")
p1 <- mean(y1 > 0); p0 <- mean(y0 > 0)
pos <- kind == "both occupied"
theta_pos <- (sum(a[pos] > b[pos]) + sum(a[pos] == b[pos]) / 2) / sum(pos)
line("  A pair falls into one of four kinds. Its contribution to theta:")
line("    both empty               share (1 - p1)(1 - p0)   always a tie: 1/2")
line("    only the pool with       share p1 (1 - p0)        always a win: 1")
line("    only the pool without    share (1 - p1) p0        always a loss: 0")
line("    both occupied            share p1 p0              theta_pos")
line("  Sum: theta = (1 - p1)(1 - p0)/2 + p1(1 - p0) + p1 p0 theta_pos = 1/2 + (p1 - p0)/2 + p1 p0 (theta_pos - 1/2).")
presence_part <- (p1 - p0) / 2
cover_part <- p1 * p0 * (theta_pos - 1 / 2)
line("  p1 = %d/%d = %.6f; p0 = %d/%d = %.6f; theta_pos = %.6f (from %d pairs of two occupied pools)", sum(y1 > 0), length(y1), p1, sum(y0 > 0), length(y0), p0, theta_pos, sum(pos))
line("  (p1 - p0)/2                = %.6f   'more occupied pools': %.2f points", presence_part, 100 * presence_part)
line("  p1 p0 (theta_pos - 1/2)    = %.6f   'more cover among occupied pools': %.2f points", cover_part, 100 * cover_part)
line("  sum                        = %.6f;  theta - 1/2 from the pairs = %.6f;  difference = %.1e", presence_part + cover_part, theta - 1 / 2, presence_part + cover_part - (theta - 1 / 2))
line("  Share of the distance from 1/2 that the first term carries: %.2f%%.", 100 * presence_part / (theta - 1 / 2))
keep("p1", p1); keep("p0", p0); keep("theta_pos", theta_pos); keep("presence_part", presence_part); keep("cover_part", cover_part)
keep("presence_share", presence_part / (theta - 1 / 2)); keep("identity_error", presence_part + cover_part - (theta - 1 / 2))
line("  If occupied pools of the two groups had the same distribution of cover (theta_pos = 1/2), theta would be %.4f", 1 / 2 + presence_part)
line("  and W in the archived order %.1f instead of %s.", n_pairs * (1 / 2 - presence_part), format(unname(archived$statistic)))
keep("theta_if_no_cover_difference", 1 / 2 + presence_part)

# ===========================================================================
rule("4. Uncertainty of the components")
line("  The experimental unit is the pool. Pools are resampled with replacement within each group (%d times, seed %d);", B, SEED)
line("  intervals are the 2.5th and 97.5th percentiles. A resample without an occupied pool in one group has no theta_pos.")
set.seed(SEED)
boot <- matrix(NA_real_, nrow = B, ncol = 6, dimnames = list(NULL, c("theta", "p1", "p0", "theta_pos", "presence_part", "cover_part")))
theta_of <- function(u, v) { ru <- rank(c(u, v))[seq_along(u)]; (sum(ru) - length(u) * (length(u) + 1) / 2) / (length(u) * length(v)) }
for (r in seq_len(B)) {
  u <- sample(y1, replace = TRUE); v <- sample(y0, replace = TRUE)
  q1 <- mean(u > 0); q0 <- mean(v > 0)
  tp <- if (q1 > 0 && q0 > 0) theta_of(u[u > 0], v[v > 0]) else NA_real_
  boot[r, ] <- c(theta_of(u, v), q1, q0, tp, (q1 - q0) / 2, if (is.na(tp)) NA_real_ else q1 * q0 * (tp - 1 / 2))
}
interval <- function(x) quantile(x, c(0.025, 0.975), na.rm = TRUE, names = FALSE)
estimates <- c(theta = theta, p1 = p1, p0 = p0, theta_pos = theta_pos, presence_part = presence_part, cover_part = cover_part)
labels <- c(theta = "theta", p1 = "p1 (with)", p0 = "p0 (without)", theta_pos = "theta_pos", presence_part = "(p1 - p0)/2", cover_part = "p1 p0 (theta_pos - 1/2)")
for (name in names(estimates)) {
  ci <- interval(boot[, name])
  line("    %-26s %.4f   (95%% interval %.4f to %.4f)", labels[[name]], estimates[[name]], ci[1], ci[2])
  keep(sprintf("%s_low", name), ci[1]); keep(sprintf("%s_high", name), ci[2])
}
share <- boot[, "presence_part"] / (boot[, "theta"] - 1 / 2)
ci <- interval(share)
line("    share of the first term      %.4f   (95%% interval %.4f to %.4f)", presence_part / (theta - 1 / 2), ci[1], ci[2])
keep("presence_share_low", ci[1]); keep("presence_share_high", ci[2])
line("  Resamples without theta_pos: %d of %d.", sum(is.na(boot[, "theta_pos"])), B)
line("  Share of resamples in which theta_pos is above 1/2: %.4f.", mean(boot[, "theta_pos"] > 1 / 2, na.rm = TRUE))
keep("share_theta_pos_above_half", mean(boot[, "theta_pos"] > 1 / 2, na.rm = TRUE))
wp1 <- binom.test(sum(y1 > 0), length(y1))$conf.int; wp0 <- binom.test(sum(y0 > 0), length(y0))$conf.int
line("  Exact (Clopper-Pearson) 95%% intervals of the two shares: p1 %.4f to %.4f; p0 %.4f to %.4f.", wp1[1], wp1[2], wp0[1], wp0[2])
occupied_test <- suppressWarnings(wilcox.test(y1[y1 > 0], y0[y0 > 0]))
line("  Mann-Whitney test among occupied pools only (%d against %d): W = %s, p = %s.", sum(y1 > 0), sum(y0 > 0), format(unname(occupied_test$statistic)), p_text(occupied_test$p.value))
fisher <- fisher.test(matrix(c(sum(y1 > 0), sum(y1 == 0), sum(y0 > 0), sum(y0 == 0)), nrow = 2))
line("  Fisher's exact test of occupied against empty by group: p = %s.", p_text(fisher$p.value))
keep("p_occupied_only", occupied_test$p.value); keep("W_occupied_only", unname(occupied_test$statistic)); keep("p_fisher_presence", fisher$p.value)

# ===========================================================================
rule("5. Zeros and ties")
both_empty <- sum(kind == "both empty")
line("  Pairs of two empty pools: %d of %d (%.2f%%). Each counts as half a win: %.2f points of theta.", both_empty, n_pairs, 100 * both_empty / n_pairs, 100 * both_empty / 2 / n_pairs)
line("  Ties between two occupied pools: %d. All other ties are zero against zero.", sum(a[pos] == b[pos]))
line("  Counted as losses instead of halves, the empty pairs would give theta = %.4f; counted as wins, %.4f.", (wins) / n_pairs, (wins + ties) / n_pairs)
line("  theta is the usual convention for tied values (the 'probabilistic index'). It can be large although")
line("  no single pool with the third introduction has much cover: a win over an empty pool needs any cover at all.")
smallest <- min(y1[y1 > 0])
line("  Smallest cover above zero among pools with the third introduction: %.3f%%. It beats %d of the %d pools without.", smallest, sum(y0 < smallest), length(y0))
keep("pairs_both_empty_share", both_empty / n_pairs); keep("smallest_positive_with", smallest)

# ===========================================================================
rule("6. Ranks, means, medians and distributions")
line("                               with third     without")
line("    mean cover (%%)              %9.4f   %9.4f   ratio %.3f   [article: about 7.5 times]", mean(y1), mean(y0), mean(y1) / mean(y0))
line("    median cover (%%)            %9.4f   %9.4f", median(y1), median(y0))
line("    mean among occupied (%%)     %9.4f   %9.4f   ratio %.3f", mean(y1[y1 > 0]), mean(y0[y0 > 0]), mean(y1[y1 > 0]) / mean(y0[y0 > 0]))
line("    median among occupied (%%)   %9.4f   %9.4f", median(y1[y1 > 0]), median(y0[y0 > 0]))
line("    largest value (%%)           %9.4f   %9.4f", max(y1), max(y0))
keep("mean_with", mean(y1)); keep("mean_without", mean(y0)); keep("mean_ratio", mean(y1) / mean(y0))
keep("mean_pos_with", mean(y1[y1 > 0])); keep("mean_pos_without", mean(y0[y0 > 0])); keep("median_with", median(y1)); keep("median_without", median(y0))
keep("median_pos_with", median(y1[y1 > 0])); keep("median_pos_without", median(y0[y0 > 0]))
line("  The test is about theta: how often a pool of one group exceeds a pool of the other. It is a test of")
line("  equal means or equal medians only if the two distributions differ by a shift alone. Here they differ in")
line("  shape: %d of %d pools without the third introduction are at zero, %d of %d with it.", sum(y0 == 0), length(y0), sum(y1 == 0), length(y1))
line("  The median of the pools without is zero, so a ratio of medians does not exist; the reported ratio is one of means.")

# ===========================================================================
rule("7. The same question for the mean")
line("  Mean cover = share occupied x mean cover among occupied pools. For the ratio of the two groups:")
ratio_presence <- p1 / p0; ratio_cover <- mean(y1[y1 > 0]) / mean(y0[y0 > 0])
line("    %.4f = %.4f (occupied shares) x %.4f (mean among occupied)", mean(y1) / mean(y0), ratio_presence, ratio_cover)
line("  On the log scale the two factors add up: %.4f = %.4f + %.4f; the first is %.2f%% of the sum.", log(mean(y1) / mean(y0)), log(ratio_presence), log(ratio_cover),
     100 * log(ratio_presence) / log(mean(y1) / mean(y0)))
difference <- mean(y1) - mean(y0)
part_a <- (p1 - p0) * (mean(y1[y1 > 0]) + mean(y0[y0 > 0])) / 2
part_b <- (mean(y1[y1 > 0]) - mean(y0[y0 > 0])) * (p1 + p0) / 2
line("  For the difference of means (%.4f points), split symmetrically: %.4f from the occupied shares, %.4f from the", difference, part_a, part_b)
line("  mean among occupied pools; the first is %.2f%% of the sum.", 100 * part_a / difference)
keep("ratio_presence", ratio_presence); keep("ratio_cover_among_occupied", ratio_cover)
keep("log_share_presence", log(ratio_presence) / log(mean(y1) / mean(y0))); keep("difference_share_presence", part_a / difference)
line("  Three ways of asking 'how much is presence?' give %.1f%% (ranks), %.1f%% (ratio of means, log scale) and %.1f%%", 100 * presence_part / (theta - 1 / 2),
     100 * log(ratio_presence) / log(mean(y1) / mean(y0)), 100 * part_a / difference)
line("  (difference of means). The share belongs to the scale on which it is computed, not to the pools.")

# ===========================================================================
rule("8. Why the split is arithmetic and not causal")
line("  a) The occupied pools of the two groups are not comparable sets. Without a third introduction, the %d occupied", sum(y0 > 0))
line("     pools are those in which hydrilla was found after the flood without help; with it, the %d occupied pools", sum(y1 > 0))
line("     include pools that would have been empty otherwise. theta_pos compares the two selections.")
through <- function(sel) sum(pools$Occ_56[sel] == 1 & pools$Occ_84[sel] == 1, na.rm = TRUE)
line("     Occupied at the end and already found on day 56, before the third introduction: %d of %d with it, %d of %d without.",
     through(pools$third & pools$Per_Cover_84 > 0), sum(y1 > 0), through(!pools$third & pools$Per_Cover_84 > 0), sum(y0 > 0))
keep("occupied_end_found_day56_with", through(pools$third & pools$Per_Cover_84 > 0)); keep("occupied_end_found_day56_without", through(!pools$third & pools$Per_Cover_84 > 0))
line("  b) Cover on day 84 in pools with the third introduction includes the fragments put in on day 56 and what grew")
line("     from them. 'More cover among occupied pools' is therefore not growth of the plants that were there.")
line("  c) The two terms are not separate effects of one cause: the third introduction changes which pools are")
line("     occupied and, through that, which pools enter theta_pos. Changing one term while holding the other is")
line("     not an experiment that was done, and not one that could be done.")
line("  What the numbers support: the reported rank difference is mostly a difference in how many pools hold")
line("  hydrilla at all. Occupied pools with the third introduction also tend to have more cover than occupied pools")
line("  without it (theta_pos %.2f, 95%% interval %.2f to %.2f), but the two sets are selected differently (a) and one", theta_pos, kept$theta_pos_low, kept$theta_pos_high)
line("  of them holds added material (b): this part of the difference is not evidence of more growth.")

if (!is.na(VALUES_FILE)) {
  out <- data.frame(key = names(kept), value = vapply(kept, function(v) format(v, digits = 17), character(1)))
  write.csv(out, VALUES_FILE, row.names = FALSE)
}
