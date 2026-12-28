#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Project analysis of licensed data using the shared preparation functions.
# The data remain under CC BY 4.0. No claim is made to the archive code.
# Project work: checks of additivity on different scales.
# See ATTRIBUTION.md for full credits.
#
# Own check for Armstrong et al. (2027): do the two parts of propagule pressure add up?
#
# The article's first hypothesis is its scenario three (Figure 1C): more introduction events and
# more fragments per event both raise invasion success, and their effects add. The Discussion says
# that both 'acted additively' before the flood. This script separates four statements that this
# sentence can stand for and checks each against the data:
#   (a) both parts have positive effects;
#   (b) the effects add on the scale of the model (log-odds for presence, log for cover);
#   (c) the effects add on the scale of the outcome (share of pools, per cent of cover);
#   (d) the data are precise enough to judge an interaction at all.
#
# Sections
#   1. What the article reports about the interaction
#   2. Presence on day 42: the six cells, in the article's Figure 3 and in the archive
#   3. Presence: interaction contrasts on the scale of shares and on the scale of log-odds
#   4. Cover on day 42: all pools, and pools with hydrilla only
#   5. Cover: interaction contrasts on the scale of cover and on the log scale
#   6. The article's models: what their interaction terms allow one to say
#   7. The same model, two scales: additive on the log scale is not additive in cover
#   8. The four statements
#
# Before the flood, pools differed in the number of introductions received at one survey only:
# day 42 (the second introduction followed the survey of day 28). All day-42 comparisons below are
# our own calculations. They never count as tests reported by the article.
#
# Usage
#   Rscript analysis/armstrong_additivity.R path/to/unzipped/archive [--values=FILE] [--resamples=N]
#
# Requirements: as for armstrong_models_check.R. Runs in about half a minute.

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
share <- function(yes, n) sprintf("%d of %d", yes, n)
points <- function(x) sprintf("%+.1f", 100 * x)

wilson <- function(yes, n, level = 0.95) {
  z <- qnorm(1 - (1 - level) / 2)
  p <- yes / n; centre <- (p + z^2 / (2 * n)) / (1 + z^2 / n); half <- z * sqrt(p * (1 - p) / n + z^2 / (4 * n^2)) / (1 + z^2 / n)
  c(p = p, low = centre - half, high = centre + half)
}
# Interval for a weighted sum of independent proportions, built from the Wilson interval of each
# proportion (method of variance estimates recovery: Newcombe 1998 for a difference, Zou and Donner
# 2008 in general). For two proportions with weights +1 and -1 it is Newcombe's method 10.
mover <- function(yes, n, weights, level = 0.95) {
  w <- t(mapply(function(y, m) wilson(y, m, level), yes, n))
  estimate <- sum(weights * w[, "p"])
  down <- ifelse(weights > 0, weights * (w[, "p"] - w[, "low"]), weights * (w[, "p"] - w[, "high"]))
  up <- ifelse(weights > 0, weights * (w[, "high"] - w[, "p"]), weights * (w[, "low"] - w[, "p"]))
  c(estimate = estimate, low = estimate - sqrt(sum(down^2)), high = estimate + sqrt(sum(up^2)))
}

line("Own check: do the effects of events and of fragments add? Armstrong et al. (2027)")
version_line()
archive <- read_surveys(archive_folder())
surveys <- archive$surveys
day42 <- subset(surveys, Day == 42)
stopifnot(nrow(day42) == 90, !anyNA(day42$Per_Cover), all(day42$presence == day42$Occ))
day42$events <- day42$received                     # 1 or 2: what a pool had received before the survey of day 42
FRAGMENTS <- c(4, 8, 16)
cells <- expand.grid(fragments = FRAGMENTS, events = 1:2)
cells$n <- mapply(function(e, f) sum(day42$events == e & day42$Prop_Size == f), cells$events, cells$fragments)
cells$archive <- mapply(function(e, f) sum(day42$presence[day42$events == e & day42$Prop_Size == f]), cells$events, cells$fragments)
cells$figure <- c(4, 6, 9, 14, 13, 16)             # the article's Figure 3, 'before disturbance', as its description gives the counts
stopifnot(all(cells$n == c(10, 10, 10, 20, 20, 20)))
SOURCES <- c(figure = "Figure 3 of the article", archive = "the authors' archive, day 42")

# ===========================================================================
rule("1. What the article reports about the interaction")
# ===========================================================================
line("  Hypothesis 1: under undisturbed conditions both the number of introduction events and the number of fragments per event enhance")
line("  invasion, as in scenario three of its Figure 1 (both add). Scenarios four and five of that figure are interactions: the lines for")
line("  one, two and three events converge (four) or fan out (five) as the number of individuals rises.")
line("  Results. Presence: no interaction, with estimate 0.25 +/- 0.14, p = 0.07. Cover: no significant interaction, -0.04 +/- 0.03, p = 0.11.")
line("  Discussion: in line with hypothesis 1 and scenario three, both components 'acted additively' on cover before the flood.")
line("  Our re-run of the archived models (armstrong_models_check.R, section 1): the presence model's interaction term is -0.1061 (SE 0.0686,")
line("  p = 0.122); 0.25 +/- 0.14 with p = 0.07 is its coefficient of fragments per event. The cover model's interaction term is -0.0413 (SE 0.0260, p = 0.112).")
line("  Both models pool all six surveys, code pools assigned two or three introductions as 'two' from day 14 on, and have one interaction")
line("  term for the time before and after the flood. Neither is a test of the hypothesis under undisturbed conditions alone.")

# ===========================================================================
rule("2. Presence on day 42: the six cells")
# ===========================================================================
for (source in names(SOURCES)) {
  line("  %s", SOURCES[[source]])
  for (e in 1:2) line("    %s: %s", c("one event ", "two events")[e], paste(sprintf("%2d fragments %s", FRAGMENTS, share(cells[[source]][cells$events == e], cells$n[cells$events == e])), collapse = "; "))
  for (i in seq_len(nrow(cells))) keep(sprintf("present_%s_%d_%d", source, cells$events[i], cells$fragments[i]), cells[[source]][i])
}
line("  The two sources differ in one cell: one event of 16 fragments (9 of 10 in the figure, 7 of 10 in the archive). The archive is the version")
line("  submitted for review; which of the two is correct cannot be decided from the published material.")
cat("\n2a. Two events minus one, at the same number of fragments per event (95% interval: Newcombe)\n")
for (source in names(SOURCES)) {
  for (f in FRAGMENTS) {
    one <- cells[cells$events == 1 & cells$fragments == f, ]; two <- cells[cells$events == 2 & cells$fragments == f, ]
    d <- mover(c(two[[source]], one[[source]]), c(two$n, one$n), c(1, -1))
    odds <- fisher.test(matrix(c(two[[source]], two$n - two[[source]], one[[source]], one$n - one[[source]]), 2))
    sample_or <- (two[[source]] / (two$n - two[[source]])) / (one[[source]] / (one$n - one[[source]]))
    line("  %-8s %2d fragments: %s against %s; difference %s points (%s to %s); odds ratio %.4f (exact 95%% interval %.3f to %.2f); Fisher p = %s",
         source, f, share(two[[source]], two$n), share(one[[source]], one$n), points(d[["estimate"]]), points(d[["low"]]), points(d[["high"]]), sample_or, odds$conf.int[1], odds$conf.int[2], p_text(odds$p.value))
    keep(sprintf("rd_%s_%d", source, f), d[["estimate"]]); keep(sprintf("rd_%s_%d_low", source, f), d[["low"]]); keep(sprintf("rd_%s_%d_high", source, f), d[["high"]])
    keep(sprintf("or_%s_%d", source, f), sample_or)
  }
}
line("  At 16 fragments the sign of the difference depends on the source: -10 points with the figure's counts, +10 points with the archive's.")
line("  Every one of the six intervals includes zero. Pools with two events had also received twice the fragments in total.")
cat("\n2b. 16 fragments minus 4, at the same number of events\n")
for (source in names(SOURCES)) for (e in 1:2) {
  lo <- cells[cells$events == e & cells$fragments == 4, ]; hi <- cells[cells$events == e & cells$fragments == 16, ]
  d <- mover(c(hi[[source]], lo[[source]]), c(hi$n, lo$n), c(1, -1))
  line("  %-8s %s: %s against %s; difference %s points (%s to %s)", source, c("one event ", "two events")[e], share(hi[[source]], hi$n), share(lo[[source]], lo$n), points(d[["estimate"]]), points(d[["low"]]), points(d[["high"]]))
  keep(sprintf("fragments_effect_%s_%d", source, e), d[["estimate"]]); keep(sprintf("fragments_effect_%s_%d_low", source, e), d[["low"]]); keep(sprintf("fragments_effect_%s_%d_high", source, e), d[["high"]])
}

# ===========================================================================
rule("3. Presence: interaction contrasts")
# ===========================================================================
line("  If the two effects added on the scale of shares, 'two events minus one' would be the same at 4, 8 and 16 fragments.")
line("  Contrast A: that difference at 16 fragments minus the same difference at 4 fragments (zero under additivity).")
line("  Contrast B: its slope per fragment over 4, 8 and 16 (least squares through the three differences; zero under additivity).")
order_cells <- function(source) c(cells[[source]][cells$events == 1], cells[[source]][cells$events == 2])     # one event: 4, 8, 16; two events: 4, 8, 16
n_cells <- c(cells$n[cells$events == 1], cells$n[cells$events == 2])
weights_a <- c(1, 0, -1, -1, 0, 1)
centred <- FRAGMENTS - mean(FRAGMENTS)
weights_b <- c(-centred, centred) / sum(centred^2)
set.seed(SEED)
for (source in names(SOURCES)) {
  yes <- order_cells(source); p <- yes / n_cells
  a <- mover(yes, n_cells, weights_a); b <- mover(yes, n_cells, weights_b); a90 <- mover(yes, n_cells, weights_a, level = 0.90)
  # resampling pools within cells is drawing each cell's count from a binomial distribution with the observed share
  draws <- sapply(seq_along(yes), function(i) rbinom(B, n_cells[i], p[i]) / n_cells[i])
  boot_a <- quantile(draws %*% weights_a, c(0.025, 0.975)); boot_b <- quantile(draws %*% weights_b, c(0.025, 0.975))
  # Wald test of 'the three differences are equal' (two contrasts, two degrees of freedom)
  C <- rbind(c(1, -1, 0, -1, 1, 0), c(1, 0, -1, -1, 0, 1)); V <- diag(p * (1 - p) / n_cells)
  wald <- as.numeric(t(C %*% p) %*% solve(C %*% V %*% t(C)) %*% (C %*% p))
  line("  %s", SOURCES[[source]])
  line("    contrast A: %s points; 95%% interval %s to %s (from Wilson intervals); %s to %s (%d resamples); 90%% interval %s to %s",
       points(a[["estimate"]]), points(a[["low"]]), points(a[["high"]]), points(boot_a[[1]]), points(boot_a[[2]]), B, points(a90[["low"]]), points(a90[["high"]]))
  line("    contrast B: %s points per fragment; 95%% interval %s to %s (Wilson); %s to %s (resamples)", sprintf("%+.3f", 100 * b[["estimate"]]), sprintf("%+.3f", 100 * b[["low"]]), sprintf("%+.3f", 100 * b[["high"]]),
       sprintf("%+.3f", 100 * boot_b[[1]]), sprintf("%+.3f", 100 * boot_b[[2]]))
  line("    test that the three differences are equal (Wald, 2 df): chi-squared %.4f, p = %s", wald, p_text(pchisq(wald, 2, lower.tail = FALSE)))
  keep(sprintf("ic_share_%s", source), a[["estimate"]]); keep(sprintf("ic_share_%s_low", source), a[["low"]]); keep(sprintf("ic_share_%s_high", source), a[["high"]])
  keep(sprintf("ic_share_%s_low90", source), a90[["low"]]); keep(sprintf("ic_share_%s_high90", source), a90[["high"]])
  keep(sprintf("ic_share_%s_boot_low", source), boot_a[[1]]); keep(sprintf("ic_share_%s_boot_high", source), boot_a[[2]])
  keep(sprintf("ic_slope_%s", source), b[["estimate"]]); keep(sprintf("ic_slope_%s_low", source), b[["low"]]); keep(sprintf("ic_slope_%s_high", source), b[["high"]])
  keep(sprintf("ic_share_%s_wald_p", source), pchisq(wald, 2, lower.tail = FALSE))
  # the scale of log-odds: one record per pool, as a table of counts
  table_data <- data.frame(events = rep(1:2, each = 3), fragments = rep(FRAGMENTS, 2), yes = yes, no = n_cells - yes)
  table_data$two <- as.integer(table_data$events == 2); table_data$fragF <- factor(table_data$fragments)
  saturated <- glm(cbind(yes, no) ~ two * fragF, binomial, table_data); additive <- glm(cbind(yes, no) ~ two + fragF, binomial, table_data)
  linear <- glm(cbind(yes, no) ~ two * fragments, binomial, table_data)
  lr <- anova(additive, saturated, test = "Chisq")
  ci <- suppressMessages(confint(linear, "two:fragments")); est <- coef(summary(linear))["two:fragments", ]
  ratio_of_odds <- (yes[6] / (n_cells[6] - yes[6])) / (yes[3] / (n_cells[3] - yes[3])) / ((yes[4] / (n_cells[4] - yes[4])) / (yes[1] / (n_cells[1] - yes[1])))
  line("    log-odds: odds ratio (two events against one) %.4f at 4 fragments, %.4f at 8, %.4f at 16; odds ratio at 16 divided by odds ratio at 4: %.4f",
       exp(coef(saturated)[["two"]]), exp(coef(saturated)[["two"]] + coef(saturated)[["two:fragF8"]]), exp(coef(saturated)[["two"]] + coef(saturated)[["two:fragF16"]]), ratio_of_odds)
  line("    test that the three odds ratios are equal (likelihood ratio, 2 df): chi-squared %.4f, p = %s", lr$Deviance[2], p_text(lr$`Pr(>Chi)`[2]))
  line("    interaction per fragment, fragments as a number (as in the article's model): %.4f (SE %.4f), p = %s; profile-likelihood 95%% interval %.4f to %.4f",
       est[["Estimate"]], est[["Std. Error"]], p_text(est[["Pr(>|z|)"]]), ci[[1]], ci[[2]])
  line("    over the 12 fragments from 4 to 16 that is an odds ratio changed by the factor %.4f (interval %.4f to %.3f)", exp(12 * est[["Estimate"]]), exp(12 * ci[[1]]), exp(12 * ci[[2]]))
  keep(sprintf("ic_logit_%s", source), est[["Estimate"]]); keep(sprintf("ic_logit_%s_low", source), ci[[1]]); keep(sprintf("ic_logit_%s_high", source), ci[[2]]); keep(sprintf("ic_logit_%s_p", source), est[["Pr(>|z|)"]])
  keep(sprintf("ic_logit_%s_lr_p", source), lr$`Pr(>Chi)`[2]); keep(sprintf("ratio_of_odds_%s", source), ratio_of_odds)
}
line("  Reading. On both scales and with both sources the estimate points to a smaller gain from the second event where more fragments were given,")
line("  and every interval includes zero. The intervals are wide: contrast A lies between %s and %s points with the figure's counts and between",
     points(kept[["ic_share_figure_low"]]), points(kept[["ic_share_figure_high"]]))
line("  %s and %s points with the archive's, while the gain itself is at most 30 points. The data neither show an interaction nor show that there is none.",
     points(kept[["ic_share_archive_low"]]), points(kept[["ic_share_archive_high"]]))

# ===========================================================================
rule("4. Cover on day 42")
# ===========================================================================
line("  Cover in per cent of the pool surface. 'All pools' counts empty pools as zero; 'where present' leaves them out, as the article's cover model does.")
cover_cells <- do.call(rbind, lapply(seq_len(nrow(cells)), function(i) {
  x <- day42$Per_Cover[day42$events == cells$events[i] & day42$Prop_Size == cells$fragments[i]]
  data.frame(events = cells$events[i], fragments = cells$fragments[i], pools = length(x), with_hydrilla = sum(x > 0), mean_all = mean(x), mean_where_present = mean(x[x > 0]),
             median_where_present = median(x[x > 0]), max = max(x))
}))
show(cover_cells, digits = 5)
for (i in seq_len(nrow(cover_cells))) {
  keep(sprintf("cover_all_%d_%d", cover_cells$events[i], cover_cells$fragments[i]), cover_cells$mean_all[i])
  keep(sprintf("cover_present_%d_%d", cover_cells$events[i], cover_cells$fragments[i]), cover_cells$mean_where_present[i])
}
overall <- tapply(day42$Per_Cover, day42$events, mean)
line("  Mean cover of all pools: one event %.4f, two events %.4f (difference %.4f points). The article: before the flood, two introductions gave 7%% more cover on average.",
     overall[["1"]], overall[["2"]], overall[["2"]] - overall[["1"]])
keep("cover_all_one", overall[["1"]]); keep("cover_all_two", overall[["2"]])

# ===========================================================================
rule("5. Cover: interaction contrasts")
# ===========================================================================
cell_index <- function(e, f) which(day42$events == e & day42$Prop_Size == f)
index <- lapply(seq_len(nrow(cells)), function(i) cell_index(cells$events[i], cells$fragments[i]))
names(index) <- sprintf("%d_%d", cells$events, cells$fragments)
statistics <- function(cover_list) {
  mean_all <- sapply(cover_list, mean); mean_pos <- sapply(cover_list, function(x) if (any(x > 0)) mean(x[x > 0]) else NA_real_)
  c(diff4 = mean_all[["2_4"]] - mean_all[["1_4"]], diff8 = mean_all[["2_8"]] - mean_all[["1_8"]], diff16 = mean_all[["2_16"]] - mean_all[["1_16"]],
    ic_all = (mean_all[["2_16"]] - mean_all[["1_16"]]) - (mean_all[["2_4"]] - mean_all[["1_4"]]),
    ratio4 = mean_pos[["2_4"]] / mean_pos[["1_4"]], ratio8 = mean_pos[["2_8"]] / mean_pos[["1_8"]], ratio16 = mean_pos[["2_16"]] / mean_pos[["1_16"]],
    log_rr_present = log(mean_pos[["2_16"]] / mean_pos[["1_16"]]) - log(mean_pos[["2_4"]] / mean_pos[["1_4"]]),
    ic_present = (mean_pos[["2_16"]] - mean_pos[["1_16"]]) - (mean_pos[["2_4"]] - mean_pos[["1_4"]]),
    log_rr_all = log(mean_all[["2_16"]] / mean_all[["1_16"]]) - log(mean_all[["2_4"]] / mean_all[["1_4"]]))
}
observed <- statistics(lapply(index, function(rows) day42$Per_Cover[rows]))
set.seed(SEED)
boot <- t(replicate(B, statistics(lapply(index, function(rows) day42$Per_Cover[sample(rows, length(rows), replace = TRUE)]))))
interval <- function(name, level = 0.95) quantile(boot[, name], c((1 - level) / 2, 1 - (1 - level) / 2), na.rm = TRUE)
undefined <- colSums(!is.finite(boot))
line("  %d resamples of pools within the six cells (seed %d); percentile intervals. Resamples in which a statistic is not defined", B, SEED)
line("  (a cell without a pool with hydrilla, or a mean of zero): ratios %d, log ratio of ratios where present %d, all pools %d.", max(undefined[c("ratio4", "ratio8", "ratio16")]), undefined[["log_rr_present"]], undefined[["log_rr_all"]])
cat("\n5a. All pools (empty pools count as zero): two events minus one, in points of cover\n")
for (name in c("diff4", "diff8", "diff16")) { ci <- interval(name); line("  %2s fragments: %+.4f (%+.3f to %+.3f)", sub("diff", "", name), observed[[name]], ci[[1]], ci[[2]]); keep(sprintf("cover_%s", name), observed[[name]]); keep(sprintf("cover_%s_low", name), ci[[1]]); keep(sprintf("cover_%s_high", name), ci[[2]]) }
ci <- interval("ic_all"); ci90 <- interval("ic_all", 0.90)
line("  contrast A (difference at 16 fragments minus difference at 4): %+.4f points (95%% %+.3f to %+.3f; 90%% %+.3f to %+.3f)", observed[["ic_all"]], ci[[1]], ci[[2]], ci90[[1]], ci90[[2]])
keep("cover_ic_all", observed[["ic_all"]]); keep("cover_ic_all_low", ci[[1]]); keep("cover_ic_all_high", ci[[2]]); keep("cover_ic_all_low90", ci90[[1]]); keep("cover_ic_all_high90", ci90[[2]])
ci <- interval("log_rr_all")
line("  the same on the scale of ratios: (two/one at 16) divided by (two/one at 4) = %.4f (95%% %.4f to %.3f)", exp(observed[["log_rr_all"]]), exp(ci[[1]]), exp(ci[[2]]))
keep("cover_rr_all", exp(observed[["log_rr_all"]])); keep("cover_rr_all_low", exp(ci[[1]])); keep("cover_rr_all_high", exp(ci[[2]]))
cat("\n5b. Pools with hydrilla only: mean cover with two events divided by mean cover with one\n")
for (name in c("ratio4", "ratio8", "ratio16")) { ci <- interval(name); line("  %2s fragments: %.4f (%.4f to %.3f)", sub("ratio", "", name), observed[[name]], ci[[1]], ci[[2]]); keep(sprintf("cover_%s", name), observed[[name]]); keep(sprintf("cover_%s_low", name), ci[[1]]); keep(sprintf("cover_%s_high", name), ci[[2]]) }
ci <- interval("log_rr_present"); ci90 <- interval("log_rr_present", 0.90)
line("  ratio at 16 fragments divided by ratio at 4 (one under additivity on the log scale): %.4f (95%% %.4f to %.3f; 90%% %.4f to %.3f)", exp(observed[["log_rr_present"]]), exp(ci[[1]]), exp(ci[[2]]), exp(ci90[[1]]), exp(ci90[[2]]))
keep("cover_rr_present", exp(observed[["log_rr_present"]])); keep("cover_rr_present_low", exp(ci[[1]])); keep("cover_rr_present_high", exp(ci[[2]]))
keep("cover_rr_present_low90", exp(ci90[[1]])); keep("cover_rr_present_high90", exp(ci90[[2]]))
ci <- interval("ic_present")
line("  the same pools on the scale of cover: contrast A = %+.4f points (95%% %+.3f to %+.3f)", observed[["ic_present"]], ci[[1]], ci[[2]])
keep("cover_ic_present", observed[["ic_present"]]); keep("cover_ic_present_low", ci[[1]]); keep("cover_ic_present_high", ci[[2]])
cat("\n5c. Gamma model with log link for the pools with hydrilla on day 42 (one value per pool; our own model, the article's family and link)\n")
positive <- subset(day42, Per_Cover > 0); positive$two <- as.integer(positive$events == 2); positive$fragF <- factor(positive$Prop_Size)
gamma_linear <- glm(Per_Cover ~ two * Prop_Size, Gamma(link = "log"), positive)
gamma_additive <- glm(Per_Cover ~ two + fragF, Gamma(link = "log"), positive); gamma_saturated <- glm(Per_Cover ~ two * fragF, Gamma(link = "log"), positive)
est <- coef(summary(gamma_linear))["two:Prop_Size", ]; ci <- suppressMessages(confint(gamma_linear, "two:Prop_Size")); ftest <- anova(gamma_additive, gamma_saturated, test = "F")
line("  pools: %d. Interaction per fragment %.5f (SE %.5f), p = %s; profile-likelihood 95%% interval %.5f to %.5f", nrow(positive), est[["Estimate"]], est[["Std. Error"]], p_text(est[[4]]), ci[[1]], ci[[2]])
line("  over the 12 fragments from 4 to 16: the ratio 'two events to one' changes by the factor %.4f (interval %.4f to %.3f)", exp(12 * est[["Estimate"]]), exp(12 * ci[[1]]), exp(12 * ci[[2]]))
line("  fragments as three categories: test that the ratio is the same at 4, 8 and 16 (F, 2 df): p = %s", p_text(ftest$`Pr(>F)`[2]))
keep("gamma42_interaction", est[["Estimate"]]); keep("gamma42_interaction_low", ci[[1]]); keep("gamma42_interaction_high", ci[[2]]); keep("gamma42_interaction_p", est[[4]]); keep("gamma42_pools", nrow(positive))
keep("gamma42_categories_p", ftest$`Pr(>F)`[2])
sat <- coef(summary(gamma_saturated))["two:fragF16", ]; sat_ci <- suppressMessages(confint(gamma_saturated, "two:fragF16"))
line("  the quotient of section 5b from this model (same estimate, interval from the model instead of resampling): %.4f (profile-likelihood 95%% interval %.4f to %.3f), p = %s",
     exp(sat[["Estimate"]]), exp(sat_ci[[1]]), exp(sat_ci[[2]]), p_text(sat[[4]]))
keep("gamma42_quotient", exp(sat[["Estimate"]])); keep("gamma42_quotient_low", exp(sat_ci[[1]])); keep("gamma42_quotient_high", exp(sat_ci[[2]])); keep("gamma42_quotient_p", sat[[4]])
present_per_cell <- sapply(index, function(rows) sum(day42$Per_Cover[rows] > 0))
line("  Pools with hydrilla per cell: %s. The quotient rests on the cell with one event and 4 fragments: %d pools with hydrilla, none above %.2f per cent.",
     paste(sprintf("%s x %s: %d", sub("_.*", "", names(present_per_cell)), sub(".*_", "", names(present_per_cell)), present_per_cell), collapse = "; "),
     present_per_cell[["1_4"]], max(day42$Per_Cover[index[["1_4"]]]))
cat("\n5d. Reading\n")
line("  The same six cell means look additive on one scale and not on the other. In points of cover (all pools) the gain from a second event is")
line("  %+.2f at 4 fragments and %+.2f at 16: contrast A is %+.2f. As a ratio the gain is %.2f-fold at 4 fragments and %.2f-fold at 16.",
     observed[["diff4"]], observed[["diff16"]], observed[["ic_all"]], mean(day42$Per_Cover[index[["2_4"]]]) / mean(day42$Per_Cover[index[["1_4"]]]),
     mean(day42$Per_Cover[index[["2_16"]]]) / mean(day42$Per_Cover[index[["1_16"]]]))
line("  Neither scale gives a precise answer. The interval of contrast A (about %.0f points either way) is several times the gain itself; on the",
     (kept[["cover_ic_all_high"]] - kept[["cover_ic_all_low"]]) / 2)
line("  scale of ratios the resampling interval excludes one and the model-based interval does not, and with four pools in the decisive cell")
line("  resampling intervals are known to be too narrow. We read this as an indication, not as evidence, that the ratio falls with more fragments.")

# ===========================================================================
rule("6. The article's models: what their interaction terms allow one to say")
# ===========================================================================
presence_model <- fit_presence(surveys); cover_model <- fit_cover(surveys)
report <- function(model, label, key, back) {
  table <- fixed_table(model); term <- "coded:Prop_Size"
  b <- table[term, "Estimate"]; se <- table[term, "Std. Error"]; p <- table[term, ncol(table)]
  z95 <- qnorm(0.975); z90 <- qnorm(0.95)
  line("  %s: interaction %.5f (SE %.5f), p = %s; 95%% interval %.5f to %.5f", label, b, se, p_text(p), b - z95 * se, b + z95 * se)
  line("    from 4 to 16 fragments the %s per further event changes by the factor %.4f (95%% %.4f to %.3f; 90%% %.4f to %.3f)", back, exp(12 * b), exp(12 * (b - z95 * se)), exp(12 * (b + z95 * se)), exp(12 * (b - z90 * se)), exp(12 * (b + z90 * se)))
  keep(sprintf("%s_interaction", key), b); keep(sprintf("%s_interaction_se", key), se); keep(sprintf("%s_interaction_p", key), p)
  keep(sprintf("%s_factor", key), exp(12 * b)); keep(sprintf("%s_factor_low", key), exp(12 * (b - z95 * se))); keep(sprintf("%s_factor_high", key), exp(12 * (b + z95 * se)))
  keep(sprintf("%s_factor_low90", key), exp(12 * (b - z90 * se))); keep(sprintf("%s_factor_high90", key), exp(12 * (b + z90 * se)))
}
report(presence_model, "Presence (all surveys, logit link, archived coding)", "presence_model", "odds ratio")
report(cover_model, "Cover where present (all surveys, log link, archived coding)", "cover_model", "ratio of cover")
line("  A test that does not reach p < 0.05 says that zero is inside the interval. It does not say that the interaction is zero or small. To call")
line("  the effects 'practically additive' one would have to name beforehand how large an interaction still counts as none, and the whole interval")
line("  would have to lie inside that margin. The article names no margin. With the 90%% interval, as in a two-one-sided test at 5%%:")
line("    cover: additivity on the log scale could be claimed only with a margin that accepts a factor of %.3f (the factor by which a further event",
     kept[["cover_model_factor_low90"]])
line("    multiplies cover would then be allowed to be %.0f%% lower at 16 fragments than at 4)", 100 * (1 - kept[["cover_model_factor_low90"]]))
line("    presence: only with a margin that accepts a factor of %.3f for the odds ratio", kept[["presence_model_factor_low90"]])

# ===========================================================================
rule("7. The same model, two scales")
# ===========================================================================
line("  The cover model has a log link: its effects multiply cover. Even with an interaction term of exactly zero, 'two events instead of one'")
line("  adds more points of cover where cover is higher. Predicted cover before the flood for a pool of median volume, pools with hydrilla:")
cover_additive <- glmmTMB(Per_Cover ~ coded + Prop_Size + log(Volume) + Flood_ref + (1 | Pool_ID), data = subset(surveys, Per_Cover > 0), family = Gamma(link = "log"))
grid <- expand.grid(Prop_Size = FRAGMENTS, coded = 1:2); grid$Volume <- median(archive$pools$Volume[archive$pools$Prop_Num != 0]); grid$Flood_ref <- factor("Pre-flood", levels = levels(surveys$Flood_ref)); grid$Pool_ID <- NA
grid$with_interaction <- predict(cover_model, newdata = grid, type = "response", re.form = NA, allow.new.levels = TRUE)
grid$without_interaction <- predict(cover_additive, newdata = grid, type = "response", re.form = NA, allow.new.levels = TRUE)
for (column in c("with_interaction", "without_interaction")) {
  one <- grid[[column]][grid$coded == 1]; two <- grid[[column]][grid$coded == 2]
  line("  model %s:", if (column == "with_interaction") "as archived (with the interaction term)" else "without the interaction term (additive on the log scale)")
  line("    one event  %s", paste(sprintf("%2d fragments %.4f", FRAGMENTS, one), collapse = "; "))
  line("    two events %s", paste(sprintf("%2d fragments %.4f", FRAGMENTS, two), collapse = "; "))
  line("    two minus one, in points of cover: %s;   two divided by one: %s", paste(sprintf("%+.4f", two - one), collapse = ", "), paste(sprintf("%.4f", two / one), collapse = ", "))
  for (i in 1:3) { keep(sprintf("predicted_%s_1_%d", column, FRAGMENTS[i]), one[i]); keep(sprintf("predicted_%s_2_%d", column, FRAGMENTS[i]), two[i]) }
}
line("  Without the interaction term the ratio is the same at every number of fragments and the difference in points is not: it grows with the")
line("  number of fragments. 'Additive' in the sense of Figure 1C (parallel lines on the scale of the outcome) and 'no interaction term in a model")
line("  with a log or logit link' are different statements. Each can hold without the other.")

# ===========================================================================
rule("8. The four statements")
# ===========================================================================
line("  (a) Both parts have positive effects. In the article's models the coefficients of events and of fragments are positive for cover and for")
line("      presence at the reference point; on day 42 the differences are positive in most cells, with wide intervals, and at 16 fragments the")
line("      sign of 'two events minus one' depends on whether the figure or the archive is right (section 2a).")
line("  (b) Additive on the scale of the model. Not shown and not refuted. The interaction terms of the article's models are negative with")
line("      intervals that include zero and reach to strong interactions (section 6). On day 42 the ratio of cover where present falls from")
line("      %.1f-fold at 4 fragments to %.1f-fold at 16 (section 5b), an indication against additivity on the log scale that rests on few pools.",
     observed[["ratio4"]], observed[["ratio16"]])
line("  (c) Additive on the scale of the outcome. Not tested by the article. On day 42 the mean cover of all pools comes close to it in the point")
line("      estimate (contrast A %+.2f points) and presence does not (%s points with the figure's counts, %s with the archive's); all intervals are far",
     observed[["ic_all"]], points(kept[["ic_share_figure"]]), points(kept[["ic_share_archive"]]))
line("      wider than the effects (sections 3 and 5). A model with a log link and no interaction term would itself imply non-additivity in cover (section 7).")
line("  (d) Precise enough to judge an interaction. No: 10 or 20 pools per cell at the one survey that compares one and two events before the flood.")
line("  What the article's sentence can therefore claim: the fitted models contain no interaction term that differs from zero at the 5%% level.")
line("  What it cannot claim: that the effects were shown to add, on either scale.")
line("  Limits. Day 42 only; pools with two events had received twice the fragments and their last fragments 14 days before, pools with one event")
line("  42 days before (armstrong_schedule.R); the allotment of treatments to pools is not described; the two sources disagree in one cell.")

if (!is.na(VALUES_FILE)) {
  out <- data.frame(key = names(kept), value = sapply(kept, function(v) format(v, digits = 17)), row.names = NULL)
  write.csv(out, VALUES_FILE, row.names = FALSE)
  line("\nValues written: %d (%s)", nrow(out), basename(VALUES_FILE))
}
