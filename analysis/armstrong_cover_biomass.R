#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Archive methods reimplemented here. Any reproduced or adapted
# protected portions of the archived analysis retain CC BY 4.0.
# Project work: comparisons within and between pools.
# See ATTRIBUTION.md for full credits.
#
# Own check for Armstrong et al. (2027): cover from photographs as a stand-in for biomass.
#
# The article validates per cent cover as a proxy for biomass with one correlation: between final
# cover and final dry biomass (R = 0.73, p < 0.005; supplementary Figure S2). This
# script reproduces that number from the archive and asks what it can and cannot vouch for:
#   1. agreement between pools at one survey,
#   2. agreement between changes within a pool,
#   3. stability over the stages of growth,
#   4. stability before and after the flood,
#   5. the part played by pools that are empty in both measures.
#
# Sections
#   1. What is reported, and what the archived script computes
#   2. The reported correlation, reproduced
#   3. Empty pools
#   4. Pools with hydrilla: form of the relation, and how well cover predicts biomass
#   5. Per cent of the pool, or area of plants?
#   6. Which of the five questions the data can answer
#   7. A constructed example (hypothetical numbers): agreement between pools without agreement within pools
#
# Sections 2 to 6 are our own calculations from the authors' archived data.
#
# Usage
#   Rscript analysis/armstrong_cover_biomass.R path/to/unzipped/archive [--values=FILE] [--resamples=N]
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

line("Own check: cover as a stand-in for biomass in Armstrong et al. (2027)")
version_line()
folder <- archive_folder()
all_pools <- read.csv(file.path(folder, "Rockpool_Prop_Press.csv"), check.names = FALSE)
pools <- all_pools[all_pools$Prop_Num != 0, ]
pools$cover <- pools$Per_Cover_84; pools$biomass <- pools$Final_drybio_g
REMOVED <- 331                                      # the pool that the archived script removes before the correlation (its line 235)
kept_pools <- pools[pools$Pool_ID != REMOVED, ]
pearson <- function(x, y) { test <- cor.test(x, y); c(r = unname(test$estimate), low = test$conf.int[1], high = test$conf.int[2], p = test$p.value, n = length(x)) }
report <- function(label, x, y, key) {
  out <- pearson(x, y)
  line("  %-58s n = %2d  r = %.4f (95%% interval %.4f to %.4f), p = %s; Spearman %.4f", label, out[["n"]], out[["r"]], out[["low"]], out[["high"]], p_text(out[["p"]]), cor(x, y, method = "spearman"))
  keep(sprintf("r_%s", key), out[["r"]]); keep(sprintf("r_%s_low", key), out[["low"]]); keep(sprintf("r_%s_high", key), out[["high"]]); keep(sprintf("n_%s", key), out[["n"]])
  keep(sprintf("spearman_%s", key), cor(x, y, method = "spearman"))
  invisible(out)
}

# ===========================================================================
rule("1. What is reported, and what the archived script computes")
# ===========================================================================
line("  Article, Methods: per cent cover is validated as a proxy for biomass by one correlation, between final cover and final dry biomass:")
line("  R = 0.73, p < 0.005, shown in supplementary Figure S2. The figure itself prints p < 0.001.")
line("  Archived script: the correlation uses the day-84 rows of the 90 treated pools after removing pool %d ('the outlier data point'). Neither the", REMOVED)
line("  article nor the supplement mentions that a pool was removed. The function used (sm_statCorr) reports Pearson's correlation by default.")
line("  Biomass was measured once: all hydrilla was harvested at the end (day 84), dried and weighed. The columns named 'initial biomass' hold the")
line("  mass of the fragments put in, one value per fragment number (%s g dry for 4, 8 and 16 fragments), not a measurement in the pool.",
     paste(format(sort(unique(pools$Initial_drybio_g)), digits = 4), collapse = ", "))
stopifnot(length(unique(pools$Initial_drybio_g)) == 3, !anyNA(pools$cover), !anyNA(pools$biomass))

# ===========================================================================
rule("2. The reported correlation, reproduced")
# ===========================================================================
r_archived <- report("as archived: 89 pools, pool 331 removed", kept_pools$cover, kept_pools$biomass, "archived")
r_all <- report("all 90 treated pools", pools$cover, pools$biomass, "all")
removed <- pools[pools$Pool_ID == REMOVED, ]
second <- sort(pools$biomass, decreasing = TRUE)[2]
line("  R = 0.73 is reproduced with the pool removed. With it the correlation is %.4f.", r_all[["r"]])
line("  Pool %d: cover %.2f%%, dry biomass %.2f g. The next largest biomass is %.2f g (%.1f times less); the next largest cover is %.2f%%.", REMOVED, removed$cover, removed$biomass, second, removed$biomass / second, max(kept_pools$cover))
line("  It is the pool with the highest cover on day 84 (the article's Results give 39%% as the maximum after the flood), one of the four pools")
line("  that the flood did not reach, and it received one introduction of 16 fragments.")
keep("removed_cover", removed$cover); keep("removed_biomass", removed$biomass); keep("second_biomass", second); keep("max_cover_kept", max(kept_pools$cover))
loo <- sapply(seq_len(nrow(kept_pools)), function(i) cor(kept_pools$cover[-i], kept_pools$biomass[-i]))
line("  Leaving out one further pool at a time, r ranges from %.4f to %.4f.", min(loo), max(loo))
keep("loo_low", min(loo)); keep("loo_high", max(loo))
set.seed(SEED)
boot_r <- function(data) quantile(replicate(B, { rows <- sample.int(nrow(data), replace = TRUE); suppressWarnings(cor(data$cover[rows], data$biomass[rows])) }), c(0.025, 0.975), na.rm = TRUE)
ci_archived <- boot_r(kept_pools); ci_all <- boot_r(pools)
line("  Resampling pools (%d resamples, seed %d): as archived %.4f to %.4f; all 90 pools %.4f to %.4f.", B, SEED, ci_archived[[1]], ci_archived[[2]], ci_all[[1]], ci_all[[2]])
keep("r_archived_boot_low", ci_archived[[1]]); keep("r_archived_boot_high", ci_archived[[2]]); keep("r_all_boot_low", ci_all[[1]]); keep("r_all_boot_high", ci_all[[2]])

# ===========================================================================
rule("3. Empty pools")
# ===========================================================================
empty <- kept_pools$cover == 0 & kept_pools$biomass == 0
stopifnot(all((pools$cover == 0) == (pools$biomass == 0)))
line("  Of the %d pools, %d are empty in both measures (cover 0, biomass 0) and %d hold hydrilla. Cover is zero exactly where biomass is zero.", nrow(kept_pools), sum(empty), sum(!empty))
keep("empty_pools", sum(empty)); keep("occupied_pools", sum(!empty))
occupied <- kept_pools[!empty, ]
r_occupied <- report("pools with hydrilla only (pool 331 removed)", occupied$cover, occupied$biomass, "occupied")
occupied_all <- pools[pools$cover > 0, ]
report("pools with hydrilla only (all, with pool 331)", occupied_all$cover, occupied_all$biomass, "occupied_all")
# How the correlation of the 89 pools splits: covariance = part between 'empty' and 'occupied' + part among the occupied pools.
n <- nrow(kept_pools); n_o <- nrow(occupied); n_e <- n - n_o
between <- (n_e * n_o / n^2) * mean(occupied$cover) * mean(occupied$biomass)
within <- (n_o / n) * mean((occupied$cover - mean(occupied$cover)) * (occupied$biomass - mean(occupied$biomass)))
total <- mean((kept_pools$cover - mean(kept_pools$cover)) * (kept_pools$biomass - mean(kept_pools$biomass)))
stopifnot(isTRUE(all.equal(between + within, total)))
line("  The covariance of the 89 pools is the sum of two parts: %.2f%% comes from the contrast between empty and occupied pools, %.2f%% from", 100 * between / total, 100 * within / total)
line("  differences among the occupied pools.")
keep("covariance_share_between", between / total); keep("covariance_share_within", within / total)
cat("  Correlation when k empty pools are put with the occupied ones:\n")
for (k in c(0, 10, 25, sum(empty), sum(empty) + 10)) {
  r <- cor(c(occupied$cover, rep(0, k)), c(occupied$biomass, rep(0, k)))
  line("    k = %2d (%3d pools): r = %.4f%s", k, n_o + k, r, if (k == sum(empty)) "   <- the reported value" else if (k == sum(empty) + 10) "   <- with the ten control pools, which are also empty" else "")
  keep(sprintf("r_with_%d_empty", k), r)
}
line("  Empty pools agree by definition: where nothing grows, both measures are zero. They raise the correlation without telling us whether cover")
line("  tracks biomass where there is something to track.")

# ===========================================================================
rule("4. Pools with hydrilla: form of the relation, and how well cover predicts biomass")
# ===========================================================================
straight <- lm(biomass ~ cover, occupied); through_origin <- lm(biomass ~ 0 + cover, occupied); loglog <- lm(log(biomass) ~ log(cover), occupied)
line("  %d pools (pool 331 removed). Cover from %.3f%% to %.2f%%, dry biomass from %.4f g to %.3f g.", nrow(occupied), min(occupied$cover), max(occupied$cover), min(occupied$biomass), max(occupied$biomass))
line("  Straight line: biomass = %.4f + %.5f * cover; intercept p = %s; R-squared %.4f.", coef(straight)[[1]], coef(straight)[[2]], p_text(coef(summary(straight))[1, 4]), summary(straight)$r.squared)
slope_ci <- confint(loglog)[2, ]
line("  On logarithms: log(biomass) = %.4f + %.4f * log(cover); slope 95%% interval %.4f to %.4f; R-squared %.4f; residual SD %.4f.",
     coef(loglog)[[1]], coef(loglog)[[2]], slope_ci[[1]], slope_ci[[2]], summary(loglog)$r.squared, summary(loglog)$sigma)
spread <- exp(qt(0.975, loglog$df.residual) * summary(loglog)$sigma)
line("  A slope of one would mean that biomass is proportional to cover. For a pool of given cover, biomass is predicted within a factor of about")
line("  %.1f either way (95%% prediction interval on the log scale, at the centre of the data).", spread)
keep("loglog_slope", coef(loglog)[[2]]); keep("loglog_slope_low", slope_ci[[1]]); keep("loglog_slope_high", slope_ci[[2]]); keep("loglog_r2", summary(loglog)$r.squared)
keep("loglog_sigma", summary(loglog)$sigma); keep("prediction_factor", spread); keep("straight_r2", summary(straight)$r.squared)
ratio <- occupied$biomass / occupied$cover
line("  Grams of dry biomass per percentage point of cover: median %.4f, quartiles %.4f and %.4f, range %.4f to %.4f (a %.0f-fold range).",
     median(ratio), quantile(ratio, 0.25), quantile(ratio, 0.75), min(ratio), max(ratio), max(ratio) / min(ratio))
keep("ratio_median", median(ratio)); keep("ratio_min", min(ratio)); keep("ratio_max", max(ratio))
with_removed <- lm(log(biomass) ~ log(cover), occupied_all)
line("  With pool 331 the slope on logarithms is %.4f (R-squared %.4f).", coef(with_removed)[[2]], summary(with_removed)$r.squared)

# ===========================================================================
rule("5. Per cent of the pool, or area of plants?")
# ===========================================================================
line("  Cover is a share of the pool surface; biomass is an amount. Pools differ in surface (from %.0f to %.0f cm2 among these %d pools), so the",
     min(kept_pools$SA_cm2), max(kept_pools$SA_cm2), nrow(kept_pools))
line("  same per cent of cover stands for different areas of plants. The data file also holds the area covered by hydrilla (cm2).")
area_all <- pearson(kept_pools$Hyd_area_84, kept_pools$biomass); area_occ <- pearson(occupied$Hyd_area_84, occupied$biomass)
line("  Correlation of dry biomass with the covered area: %.4f (89 pools), %.4f (pools with hydrilla); with per cent cover: %.4f and %.4f.", area_all[["r"]], area_occ[["r"]], r_archived[["r"]], r_occupied[["r"]])
keep("r_area_archived", area_all[["r"]]); keep("r_area_occupied", area_occ[["r"]])
implied <- occupied$Hyd_area_84 / occupied$SA_cm2 * 100 / occupied$cover
line("  The file's per cent cover is not simply the covered area divided by the pool's mean surface: that quotient is %.2f to %.2f times the per cent",
     min(implied), max(implied))
line("  cover of the file (median %.2f; within 10%% of it in %d of %d pools). The file does not say which surface each percentage refers to.",
     median(implied), sum(abs(implied - 1) <= 0.10), length(implied))
keep("implied_cover_ratio_min", min(implied)); keep("implied_cover_ratio_max", max(implied)); keep("implied_cover_ratio_median", median(implied))
line("  The article's models and rates use per cent cover. As a stand-in for the amount of hydrilla it mixes plant area with pool size.")

# ===========================================================================
rule("6. Which of the five questions the data can answer")
# ===========================================================================
pre <- unlist(pools[, c("Per_Cover_14", "Per_Cover_28", "Per_Cover_42")]); pre <- pre[!is.na(pre) & pre > 0]
beyond <- sum(pre > max(kept_pools$cover)); beyond_all <- sum(pre > max(pools$cover))
line("  1. Between pools at one survey: yes, for day 84 (sections 2 to 5). A fair summary is 'moderate to strong among pools with hydrilla")
line("     (r = %.2f, rank correlation %.2f), with biomass predicted within a factor of about %.0f'.", r_occupied[["r"]], kept[["spearman_occupied"]], spread)
line("  2. Changes within a pool: no. Biomass was measured once per pool, by harvesting it. No pool has two biomass values.")
line("  3. Stages of growth: no. The only calibration is the end of the experiment.")
line("  4. Before and after the flood: no. The calibration is from 32 days after the flood. Before the flood, %d of the %d cover values above zero", beyond, length(pre))
line("     (%.1f%%) were higher than the highest cover in the calibration (%.2f%%; %d higher than pool 331's %.2f%%): the proxy is used outside the range",
     100 * beyond / length(pre), max(kept_pools$cover), beyond_all, max(pools$cover))
line("     in which it was checked, on plants at another stage (growing mats before the flood, remains and regrowth after it).")
line("  5. Empty pools: yes (section 3). They carry %.0f%% of the covariance behind the reported R.", 100 * between / total)
keep("pre_flood_positive_values", length(pre)); keep("pre_flood_beyond_calibration", beyond); keep("pre_flood_beyond_all", beyond_all)
line("  Consequence. The rates of the article are changes of cover within a pool over 14 days. Their reading as growth or loss of biomass rests on")
line("  question 2, which the data cannot answer, and for the time before the flood on question 4 as well.")

# ===========================================================================
rule("7. A constructed example (hypothetical numbers, not data)")
# ===========================================================================
line("  Five pools at two surveys. Between the surveys every pool spreads over more of the surface while losing mass (thinner mats).")
toy <- data.frame(pool = 1:5, cover_1 = c(10, 20, 30, 40, 50), biomass_1 = c(1, 2, 3, 4, 5))
toy$cover_2 <- toy$cover_1 + 5; toy$biomass_2 <- toy$biomass_1 - 0.5
print(toy, row.names = FALSE)
line("  Correlation between pools: survey 1 %.4f, survey 2 %.4f. Both are perfect.", cor(toy$cover_1, toy$biomass_1), cor(toy$cover_2, toy$biomass_2))
line("  Within every pool cover rises by %+d points and biomass changes by %+.1f g: in each pool the two measures move in opposite directions.", 5L, -0.5)
line("  A correlation between pools at one time says how well cover orders pools by biomass at that time. It says nothing about whether a change")
line("  of cover in a pool is a change of biomass in that pool; that needs repeated measurements of both in the same pools.")
stopifnot(isTRUE(all.equal(cor(toy$cover_1, toy$biomass_1), 1)), isTRUE(all.equal(cor(toy$cover_2, toy$biomass_2), 1)))

if (!is.na(VALUES_FILE)) {
  out <- data.frame(key = names(kept), value = sapply(kept, function(v) format(v, digits = 17)), row.names = NULL)
  write.csv(out, VALUES_FILE, row.names = FALSE)
  line("\nValues written: %d (%s)", nrow(out), basename(VALUES_FILE))
}
