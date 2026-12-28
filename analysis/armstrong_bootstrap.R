#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Project analysis of licensed data using the shared preparation functions.
# The data remain under CC BY 4.0. No claim is made to the archive code.
# Project work: cluster resampling and eight alternative specifications.
# See ATTRIBUTION.md for full credits.
#
# Project check for Armstrong et al. (2027): intervals for the effect of the
# number of introductions on the two invasion rates that respect the repeated
# surveys of a pool and assume no distribution.
#
# Why
#   The article's models treat the six surveys of a pool as (conditionally)
#   independent and the responses as normal. Section 6 of armstrong_audit.R
#   shows that neither holds closely. Here whole pools are resampled, so the
#   dependence between the surveys of a pool stays in every resample, and the
#   Yeo-Johnson parameter is estimated again each time, so its uncertainty is
#   included.
#
# What is resampled
#   The 90 treated pools, with replacement, 1000 times (seed fixed below). Each
#   resample is analysed under all eight combinations of three choices, so
#   that any two analyses can be compared that differ in one choice only:
#     added cover              as in the data file | only where an introduction
#                              took place ('as designed')
#     number of introductions  as the archived script codes it | as received
#     time                     flood phase | one effect per survey day
#   The first combination (data file, archived code, flood phase) is the
#   article's analysis.
#   Reported: the average marginal effect of the number of introductions on the
#   absolute rate, on the transformed relative rate (also in standard-deviation
#   units, which can be compared across transformations) and on the relative
#   rate without transformation. Percentile intervals.
#
# Diagnostics
#   For every model fit the script records whether the fit is singular (the
#   variance between pools is estimated as zero), whether the optimiser
#   reported a convergence problem, any other warning, and whether the fit
#   failed. A failed fit would be left out of the intervals and counted; no
#   resample is left out for any other reason.
#
# Usage
#   Rscript analysis/armstrong_bootstrap.R path/to/unzipped/archive \
#       > analysis/armstrong_bootstrap_output.txt
#   --resamples=200   a quick run (the stored output uses 1000)
#   --cores=2         fit resamples in parallel (the result does not depend on it)
#   --keep=FILE       also write every resample's values and flags to FILE (CSV)
#
# Requirements: as for armstrong_models_check.R. Runtime depends on hardware and numerical libraries.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
source(file.path(script_dir(), "armstrong_common.R"))

option <- function(name, default) {
  found <- grep(sprintf("^--%s=", name), commandArgs(trailingOnly = TRUE), value = TRUE)
  if (length(found)) sub(sprintf("^--%s=", name), "", found[1]) else default
}
RESAMPLES <- as.integer(option("resamples", "1000"))
CORES <- as.integer(option("cores", "1"))
KEEP <- option("keep", "")
SEED <- 20261224L

line("Own check: pool-level bootstrap for the rate results of Armstrong et al. (2027)")
version_line()
line("Resamples of the 90 treated pools: %d; seed %d", RESAMPLES, SEED)

surveys <- read_surveys(archive_folder())$surveys
credited <- list(archived = add_rates(surveys, added_archived(surveys)), designed = add_rates(surveys, added_designed(surveys)))
versions <- expand.grid(time = c("flood", "day"), number = c("coded", "received"), cover = c("archived", "designed"), stringsAsFactors = FALSE)
versions$id <- paste(versions$cover, versions$number, versions$time, sep = "/")
version_title <- function(v) sprintf("added cover: %s; number of introductions: %s; time: %s",
  if (v$cover == "archived") "as in the data file" else "as designed", if (v$number == "coded") "archived code" else "number received",
  if (v$time == "flood") "flood phase" else "survey-day effects")

# Average marginal effect of the number of introductions in a linear model:
# coefficient + mean fragments per event x interaction (armstrong_audit.R, section 2).
linear_ame <- function(model, number) {
  beta <- fixef(model)
  unname(beta[[number]] + mean(model.frame(model)$Prop_Size) * beta[[paste0(number, ":Prop_Size")]])
}
CONVERGENCE <- "failed to converge|unable to evaluate scaled gradient|degenerate|nearly unidentifiable|convergence code"
# One fit with everything it reports. Messages (lme4 announces a singular fit as a message) are not shown; warnings are kept.
fit <- function(formula, data) {
  warned <- character(0)
  model <- withCallingHandlers(
    tryCatch(suppressMessages(lmer(formula, data = data)), error = function(e) e),
    warning = function(w) { warned <<- c(warned, conditionMessage(w)); invokeRestart("muffleWarning") })
  if (inherits(model, "error")) return(list(model = NULL, flags = c(failed = 1, singular = NA, convergence = NA, other_warning = NA)))
  reported <- c(warned, unlist(model@optinfo$conv$lme4$messages))
  list(model = model, flags = c(failed = 0, singular = as.numeric(isSingular(model)),
                                convergence = as.numeric(any(grepl(CONVERGENCE, reported))),
                                other_warning = as.numeric(any(!grepl(CONVERGENCE, warned)))))
}
MODELS <- c("absolute", "transformed", "untransformed")
analyse <- function(data, number, time, lambda) {
  finite <- data[is.finite(data$RGR), ]
  finite$RGR_model <- yjPower(finite$RGR, lambda = lambda)
  fits <- list(absolute = fit(model_formula("Growth_Rate", number, time), data),
               transformed = fit(model_formula("RGR_model", number, time), finite),
               untransformed = fit(model_formula("RGR", number, time), finite))
  value <- function(name) if (is.null(fits[[name]]$model)) NA_real_ else linear_ame(fits[[name]]$model, number)
  flags <- unlist(lapply(MODELS, function(name) setNames(fits[[name]]$flags, paste(name, names(fits[[name]]$flags), sep = "."))))
  c(absolute_rate = value("absolute"), relative_rate_transformed = value("transformed"),
    relative_rate_in_SD_units = value("transformed") / sd(finite$RGR_model), relative_rate_untransformed = value("untransformed"),
    lambda = lambda, pool_surveys_with_relative_rate = nrow(finite), flags)
}
# All eight analyses of one data set (the original pools or one resample). The transformation
# parameter depends only on how added cover is credited, so it is estimated once for each.
analyse_all <- function(data_by_cover) {
  lambda <- lapply(data_by_cover, function(data) {
    warned <- 0
    value <- withCallingHandlers(yj_lambda(data$RGR[is.finite(data$RGR)]), warning = function(w) { warned <<- 1; invokeRestart("muffleWarning") })
    c(value = value, warned = warned)
  })
  out <- lapply(seq_len(nrow(versions)), function(i) {
    v <- versions[i, ]
    c(analyse(data_by_cover[[v$cover]], v$number, v$time, lambda[[v$cover]][["value"]]), lambda_warning = lambda[[v$cover]][["warned"]])
  })
  do.call(rbind, out)
}

set.seed(SEED)
pool_ids <- levels(surveys$Pool_ID)
draws <- replicate(RESAMPLES, sample.int(length(pool_ids), length(pool_ids), replace = TRUE))   # the same resamples for all analyses
by_pool <- lapply(credited, function(data) split(data, data$Pool_ID))
resample <- function(column) {
  index <- draws[, column]
  analyse_all(lapply(by_pool, function(parts) {
    data <- do.call(rbind, lapply(seq_along(index), function(k) { part <- parts[[index[k]]]; part$Pool_ID <- k; part }))   # a pool drawn twice counts as two pools
    data$Pool_ID <- factor(data$Pool_ID)
    data
  }))
}
observed <- analyse_all(credited)
results <- if (CORES > 1) parallel::mclapply(seq_len(RESAMPLES), resample, mc.cores = CORES, mc.preschedule = TRUE) else lapply(seq_len(RESAMPLES), resample)
stopifnot(length(results) == RESAMPLES, all(vapply(results, is.matrix, logical(1))))
resampled <- simplify2array(results)                    # analysis x quantity x resample
QUANTITIES <- c("absolute_rate", "relative_rate_transformed", "relative_rate_in_SD_units", "relative_rate_untransformed", "lambda", "pool_surveys_with_relative_rate")

for (i in seq_len(nrow(versions))) {
  values <- resampled[i, QUANTITIES, , drop = TRUE]
  table <- data.frame(quantity = gsub("_", " ", QUANTITIES), observed = observed[i, QUANTITIES],
                      bootstrap_mean = rowMeans(values, na.rm = TRUE), bootstrap_SD = apply(values, 1, sd, na.rm = TRUE),
                      low = apply(values, 1, quantile, 0.025, na.rm = TRUE), high = apply(values, 1, quantile, 0.975, na.rm = TRUE),
                      share_below_zero = rowMeans(values < 0, na.rm = TRUE))
  rule(sprintf("%s (%s)", versions$id[i], version_title(versions[i, ])))
  show(table, digits = 4)
}
line("")
line("low, high: 2.5th and 97.5th percentile of the resamples. share below zero: fraction of resamples with a negative estimate.")
line("For lambda the columns describe the transformation parameter itself, which is negative throughout.")

rule("Diagnostics of the model fits")
line("One row per analysis and model. 'original': the fit to the 90 pools as they are (1 = singular). The next four columns count,")
line("among the %d resamples, the fits that were singular, reported a convergence problem, gave another warning, or failed.", RESAMPLES)
line("The last four columns give the percentile interval from all resamples and from those with a regular (non-singular) fit only.")
MODEL_QUANTITY <- c(absolute = "absolute_rate", transformed = "relative_rate_transformed", untransformed = "relative_rate_untransformed")
diagnostics <- do.call(rbind, lapply(seq_len(nrow(versions)), function(i) do.call(rbind, lapply(MODELS, function(model) {
  flag <- function(name) resampled[i, paste(model, name, sep = "."), ]
  values <- resampled[i, MODEL_QUANTITY[[model]], ]
  regular <- !is.na(flag("singular")) & flag("singular") == 0
  enough <- sum(regular) >= 50                                       # too few regular fits give no usable percentile interval
  data.frame(analysis = versions$id[i], model = model, original = observed[i, paste(model, "singular", sep = ".")],
             singular = sum(flag("singular") == 1, na.rm = TRUE), convergence = sum(flag("convergence") == 1, na.rm = TRUE),
             warning = sum(flag("other_warning") == 1, na.rm = TRUE), failed = sum(flag("failed") == 1, na.rm = TRUE),
             low_all = quantile(values, 0.025, na.rm = TRUE), high_all = quantile(values, 0.975, na.rm = TRUE),
             low_regular = if (enough) quantile(values[regular], 0.025) else NA_real_, high_regular = if (enough) quantile(values[regular], 0.975) else NA_real_)
}))))
show(diagnostics, digits = 4)
failed <- sum(resampled[, paste(MODELS, "failed", sep = "."), ] == 1, na.rm = TRUE)
line("Failed fits in all analyses together: %d. Resamples left out of an interval: %d.", failed, sum(is.na(resampled[, QUANTITIES[1:4], ])))
line("Resamples in which the estimation of the transformation parameter gave a warning: %d (added cover as in the data file), %d (as designed).",
     sum(resampled[which(versions$cover == "archived")[1], "lambda_warning", ] == 1), sum(resampled[which(versions$cover == "designed")[1], "lambda_warning", ] == 1))
line("")
line("A singular fit estimates the variance between pools as zero. The fixed effects are then those of an ordinary regression, so the")
line("point estimate of a resample stays valid; what a singular fit makes unreliable is the model's own standard error, which these")
line("intervals do not use. NA in the last two columns: fewer than 50 resamples had a regular fit. The model of the absolute rate is")
line("singular in the original data and in every resample, because successive surveys of a pool are negatively correlated.")

if (nzchar(KEEP)) {
  kept <- do.call(rbind, lapply(seq_len(RESAMPLES), function(r) data.frame(resample = r, analysis = versions$id, results[[r]], check.names = FALSE)))
  write.csv(kept, KEEP, row.names = FALSE)
}
