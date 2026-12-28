#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Archive methods reimplemented here. Any reproduced or adapted
# protected portions of the archived analysis retain CC BY 4.0.
# Project work: model reproduction and link-scale comparisons.
# See ATTRIBUTION.md for full credits.
#
# Project check for Armstrong et al. (2027): does the authors' archived
# script reproduce the numbers printed in the article, and what are those
# numbers?
#
# Questions
#   1. Do the four archived models give the printed estimates?
#   2. Which quantity does the article's Table 1 hold? Its caption says 'model
#      parameter estimates'; the values are average marginal effects.
#   3. Inside the tested range (4 to 16 fragments, 1 to 3 introductions), how
#      large are the slopes? The coefficients in the Results text are slopes at
#      zero of the other factor, a point outside the design.
#   4. Do the rank tests for the introduction after the flood reproduce?
#   5. Where do '7% more' and '20% more' cover before the flood come from?
#
# What it does not do
#   It does not judge the analysis. What changes under other defensible
#   choices is the subject of armstrong_audit.R. Everything printed here is our
#   own calculation, not a statement by the authors.
#
# Usage
#   Rscript analysis/armstrong_models_check.R path/to/unzipped/archive \
#       > analysis/armstrong_models_check_output.txt
#   (the folder can also be given in the environment variable ARMSTRONG_ARCHIVE)
#
# Requirements: R 4.4 or later with dplyr, tidyr, glmmTMB, lme4, lmerTest, car
# and marginaleffects. Runs in about ten seconds.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
source(file.path(script_dir(), "armstrong_common.R"))

line("Own check: models of Armstrong et al. (2027), re-run from the archived data and script")
version_line()

archive <- read_surveys(archive_folder())
data <- add_rates(archive$surveys, added_archived(archive$surveys))     # rates exactly as archived
line("Pool-surveys: %d (90 treated pools, 6 surveys); with a cover value: %d; coded as the archived script codes them",
     nrow(data), sum(!is.na(data$Per_Cover)))

presence <- fit_presence(data)
cover <- fit_cover(data)
air <- fit_air(data)
rir <- fit_rir(data)

# ---------------------------------------------------------------------------
rule("1. Model coefficients (link scale). A main-effect coefficient is the slope at zero of the other factor")
line("Presence, binomial with logit link, n = %d", nobs(presence)); show(coefficient_table(presence), row_names = TRUE)
line("  Article, Results 3.1: number 3.95 +/- 0.9; flood 2.59 +/- 0.34; 'interaction' 0.25 +/- 0.14, p = 0.07.")
line("  Here 0.25 with p = 0.07 is the coefficient of fragments per event; the interaction term is the third row.")
line("")
line("Cover where present, Gamma with log link, n = %d", nobs(cover)); show(coefficient_table(cover), row_names = TRUE)
line("  Article, Results 'Percent cover': number 1.00 +/- 0.32; fragments 0.16 +/- 0.06; interaction -0.04 +/- 0.03, p = 0.11; volume -0.49 +/- 0.10.")
line("")
line("Absolute invasion rate, linear mixed model, n = %d", nobs(air)); show(coefficient_table(air), row_names = TRUE)
line("  Article, Results 'Absolute invasion rate': number 0.02 +/- 0.01, p = 0.057.")
line("")
line("Relative invasion rate, Yeo-Johnson transformed (lambda %s), n = %d", num(attr(rir, "lambda"), 7), nobs(rir)); show(coefficient_table(rir), row_names = TRUE)
line("")
line("Pool-to-pool variance estimated as zero (singular fit): absolute rate %s, relative rate %s.",
     if (isSingular(air)) "yes" else "no", if (isSingular(rir)) "yes" else "no")

# ---------------------------------------------------------------------------
rule("2. Average marginal effects: the quantity in the article's Table 1")
line("The slope with respect to one factor, averaged over the pool-surveys in the model data.")
line("Absolute invasion rate"); show(ame(air))
line("  Article, Table 1: number 0.021, SE 0.006, 95%% CI 0.010 to 0.032, p < 0.005; fragments -2.40e-4, p = 0.722.")
line("Relative invasion rate (transformed scale)"); show(ame(rir))
line("  Article, Table 1: number 0.035, SE 0.005, 95%% CI 0.025 to 0.046, p < 0.005; fragments 4.50e-4, p = 0.529.")
line("Presence, as a change in probability (population level)"); show(ame(presence))
line("Cover where present, in percentage points of cover (population level)"); show(ame(cover))
line("  The article reports no average marginal effects for presence or cover.")

# ---------------------------------------------------------------------------
rule("3. Slopes inside the design (link scale)")
slope_rows <- function(model) {
  rows <- rbind(t(sapply(c(4, 8, 16), function(k) slope_at(model, k, "coded", "Prop_Size"))),
                t(sapply(1:3, function(k) slope_at(model, k, "Prop_Size", "coded"))))
  data.frame(slope = c(sprintf("per introduction, at %d fragments per event", c(4, 8, 16)),
                       sprintf("per fragment, at %d introduction(s)", 1:3)),
             estimate = rows[, "estimate"], SE = rows[, "SE"], p = rows[, "p"])
}
line("Presence (logit)"); show(slope_rows(presence))
line("Cover where present (log)"); show(slope_rows(cover))

# ---------------------------------------------------------------------------
rule("4. Day 84: third introduction after the flood (assigned 3) against none")
end <- subset(data, Day == 84); end$third <- end$Assigned == 3
report_test <- function(label, formula, data, printed) {
  test <- suppressWarnings(wilcox.test(formula, data = data))
  line("%-52s W = %.0f, p = %s, n = %d without / %d with   [article: %s]", label, test$statistic, num(test$p.value, 3),
       sum(!data$third), sum(data$third), printed)
}
report_test("Cover, all 90 pools", Per_Cover ~ third, end, "W = 156, p < 0.005")
report_test("Absolute rate, pools with hydrilla on day 70 only", Growth_Rate ~ third, subset(end, is.finite(RGR)), "W = 249, p = 0.16")
report_test("Relative rate, pools with hydrilla on day 70 only", RGR ~ third, subset(end, is.finite(RGR)), "W = 219, p = 0.55")
line("Mean cover on day 84: %s%% with the third introduction, %s%% without (ratio %s); medians %s%% and %s%%.",
     num(mean(end$Per_Cover[end$third])), num(mean(end$Per_Cover[!end$third])), num(mean(end$Per_Cover[end$third]) / mean(end$Per_Cover[!end$third])),
     num(median(end$Per_Cover[end$third])), num(median(end$Per_Cover[!end$third])))
line("  Article: about 7.5 times greater mean cover.")

# ---------------------------------------------------------------------------
rule("5. Day 42, last survey before the flood: cover by what a pool had received")
before <- subset(data, Day == 42 & is.finite(RGR))        # the subset the archived script uses for these means
by_number <- tapply(before$Per_Cover, before$coded, mean)
by_fragments <- tapply(before$Per_Cover, before$Prop_Size, mean)
line("Mean cover: one introduction %s%%, two %s%%: a difference of %s percentage points.", num(by_number[["1"]]), num(by_number[["2"]]), num(by_number[["2"]] - by_number[["1"]]))
line("Mean cover: 4 fragments %s%%, 8 fragments %s%%, 16 fragments %s%%: 16 against 4 differ by %s percentage points.",
     num(by_fragments[["4"]]), num(by_fragments[["8"]]), num(by_fragments[["16"]]), num(by_fragments[["16"]] - by_fragments[["4"]]))
line("  Article: '7%% more coverage' with two introductions and '20%% more cover' with 16 fragments.")
line("  These are differences in percentage points of mean cover, not relative differences.")
all42 <- subset(data, Day == 42)
two <- all42$Per_Cover[all42$received == 2]; one <- all42$Per_Cover[all42$received == 1]
test <- suppressWarnings(wilcox.test(two, one))
line("All 90 pools, two against one introduction received: medians %s%% and %s%%, Mann-Whitney p = %s.", num(median(two)), num(median(one)), num(test$p.value, 3))
trend <- suppressWarnings(cor.test(all42$Prop_Size, all42$Per_Cover, method = "spearman"))
line("All 90 pools, fragments per event: medians %s%%; Spearman rho = %s, p = %s.",
     paste(num(tapply(all42$Per_Cover, all42$Prop_Size, median)), collapse = ", "), num(trend$estimate, 3), num(trend$p.value, 3))
