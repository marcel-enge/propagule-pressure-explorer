# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Archive methods reimplemented here. Any reproduced or adapted
# protected portions of the archived analysis retain CC BY 4.0.
# Project work: shared data preparation, exposure coding and rate calculations.
# See ATTRIBUTION.md for full credits.
#
# Shared code for the own checks of Armstrong et al. (2027).
#
# Sourced by armstrong_models_check.R, armstrong_audit.R and
# armstrong_bootstrap.R, so that all three read the archive, compute the two
# invasion rates and code the number of introductions in exactly the same way.
#
# Nothing here rounds. Every function returns full-precision numbers; rounding
# happens only where a value is printed (functions num(), p_text() and show()).
#
# Data and code
#   Rockpool_Prop_Press.csv and Prop_Press_Final.Rmd from
#   https://doi.org/10.5281/zenodo.21266684 (Creative Commons Attribution 4.0).
#   The archive is the version submitted for review.

suppressPackageStartupMessages({
  library(dplyr); library(tidyr); library(glmmTMB); library(lme4)
  library(lmerTest); library(car); library(marginaleffects)
})
options(width = 140, marginaleffects_safe = FALSE)

# ---------------------------------------------------------------------------
# Printing
# ---------------------------------------------------------------------------

line <- function(...) cat(sprintf(...), "\n", sep = "")
rule <- function(title) cat("\n", title, "\n", strrep("-", nchar(title)), "\n", sep = "")

# A number with a given count of significant digits, for printing only.
num <- function(x, digits = 4) ifelse(is.na(x), "NA", formatC(x, digits = digits, format = "g", flag = "#"))
p_text <- function(p) ifelse(is.na(p), "NA", ifelse(p < 0.001, formatC(p, digits = 2, format = "e"), formatC(p, digits = 4, format = "f")))

# Print a data frame of full-precision numbers with a fixed number of significant digits.
show <- function(table, digits = 4, row_names = FALSE, p_columns = c("p", "p_interaction")) {
  out <- table
  for (column in names(out)) {
    values <- out[[column]]
    if (!is.numeric(values)) next
    known <- values[!is.na(values)]
    whole <- length(known) > 0 && all(known == round(known)) && max(abs(known)) < 1e6
    out[[column]] <- if (column %in% p_columns) p_text(values) else if (whole) ifelse(is.na(values), "NA", formatC(values, format = "d")) else num(values, digits)
  }
  print(out, row.names = row_names, right = TRUE)
  invisible(table)
}

version_line <- function() {
  built <- get0(".TMB.build.version", envir = asNamespace("glmmTMB"), inherits = FALSE)
  line("R %s; glmmTMB %s; TMB %s; lme4 %s; lmerTest %s; car %s; marginaleffects %s",
       getRversion(), packageVersion("glmmTMB"), packageVersion("TMB"), packageVersion("lme4"),
       packageVersion("lmerTest"), packageVersion("car"), packageVersion("marginaleffects"))
  if (!is.null(built)) {
    line("glmmTMB was built with TMB %s; TMB at run time is %s: %s", built, packageVersion("TMB"),
         if (as.character(built) == as.character(packageVersion("TMB"))) "the versions match" else "the versions differ (see docs/statistical-audit.md, section 6)")
  }
}

# ---------------------------------------------------------------------------
# The archive
# ---------------------------------------------------------------------------

archive_folder <- function() {
  args <- commandArgs(trailingOnly = TRUE)
  args <- args[!grepl("^--", args)]
  folder <- Sys.getenv("ARMSTRONG_ARCHIVE", unset = if (length(args) >= 1) args[1] else "")
  if (!nzchar(folder) || !file.exists(file.path(folder, "Rockpool_Prop_Press.csv"))) {
    stop("Pass the unzipped archive folder that contains Rockpool_Prop_Press.csv.", call. = FALSE)
  }
  folder
}

SURVEY_DAYS <- c(14, 28, 42, 56, 70, 84)   # introductions on days 0, 28 and 56; flood on day 52
INTERVAL <- 14                             # days between two surveys

# One row per treated pool and survey, as the archived script builds it. The
# ten control pools are not modelled.
#   Per_Cover   cover at the survey (%)            Past_Cover  cover at the previous survey (%)
#   Add_Cover   cover credited as added in between  Occ         the data file's own presence column
#   Assigned    introductions the pool was assigned (1, 2 or 3)
#   coded       'number of introductions' as the archived script codes it:
#               pools assigned 3 count as 2 up to day 56, nothing else is changed
#   received    introductions the pool had actually received before the survey
#               (every introduction followed the survey of the same day; see armstrong_audit.R, section 4)
#   due         TRUE where an introduction took place in the interval that ends at this survey
read_surveys <- function(folder) {
  pools <- read.csv(file.path(folder, "Rockpool_Prop_Press.csv"), check.names = FALSE)
  names(pools)[names(pools) == "Volume _cm3"] <- "Volume"
  pools$Pool_ID <- factor(pools$Pool_ID)
  long <- function(prefix, value) {
    pools %>%
      select(Pool_ID, starts_with(prefix)) %>%
      pivot_longer(-Pool_ID, names_to = "Day", names_prefix = prefix, names_transform = as.integer, values_to = value)
  }
  surveys <- long("Per_Cover_", "Per_Cover") %>%
    filter(Day != 0) %>%
    left_join(long("Past_Cover_", "Past_Cover"), by = c("Pool_ID", "Day")) %>%
    left_join(long("Add_Cover_", "Add_Cover"), by = c("Pool_ID", "Day")) %>%
    left_join(long("Occ_", "Occ"), by = c("Pool_ID", "Day")) %>%
    left_join(select(pools, Pool_ID, Prop_Num, Prop_Size, Volume, Flood_Hgt_ft), by = "Pool_ID") %>%
    filter(Prop_Num != 0) %>%
    mutate(Assigned = Prop_Num,
           Flood_ref = factor(if_else(Day > 42, "Post-flood", "Pre-flood")),
           DayF = factor(Day),
           coded = if_else(Day <= 56 & Assigned == 3, 2, Assigned),
           received = 1 + (Assigned >= 2 & Day > 28) + (Assigned >= 3 & Day > 56),
           due = Day == 14 | (Day == 42 & Assigned >= 2) | (Day == 70 & Assigned == 3),
           presence = as.integer(Per_Cover > 0)) %>%
    as.data.frame()
  surveys$Pool_ID <- droplevels(surveys$Pool_ID)
  list(pools = pools, surveys = surveys)
}

# ---------------------------------------------------------------------------
# The two invasion rates
# ---------------------------------------------------------------------------

# start        log of the cover at the start of the interval, including the cover credited as added
# change       log cover at the end minus start
# Growth_Rate  absolute rate, Equation 1 and archived script: change / t
# RGR          relative rate as the archived script computes it: change / start / t
# RGR_printed  relative rate as Equation 2 is typeset:           change / (start / t)
#              The two differ by the factor t^2 (196 for 14 days); see armstrong_audit.R, section 1.
# RGR is undefined where start is zero: an empty pool to which nothing is credited.
add_rates <- function(data, added, t = INTERVAL) {
  start <- log(data$Past_Cover + added + 1)
  change <- log(data$Per_Cover + 1) - start
  data$start_log <- start
  data$Growth_Rate <- change / t
  data$RGR <- change / start / t
  data$RGR_printed <- change / (start / t)
  data
}

# Added cover as the data file has it, and credited only where an introduction took place.
added_archived <- function(surveys) surveys$Add_Cover
added_designed <- function(surveys) ifelse(surveys$due, surveys$Add_Cover, 0)

# Why a pool-survey has no relative rate.
rate_status <- function(data) {
  ifelse(is.na(data$Per_Cover), "no cover value at this survey",
  ifelse(is.na(data$Past_Cover), "no cover value at the previous survey",
  ifelse(data$start_log == 0 & data$Per_Cover == 0, "empty at start and end, nothing credited (0/0)",
  ifelse(data$start_log == 0 & data$Per_Cover > 0, "empty at start, hydrilla at end, nothing credited (x/0)", "defined"))))
}

yj_lambda <- function(y) unname(powerTransform(y, family = "yjPower")$lambda)

# ---------------------------------------------------------------------------
# Models and summaries
# ---------------------------------------------------------------------------

# Right-hand side of the archived models. 'number' names the column that codes
# the number of introductions; 'time' is the flood phase (as archived) or one
# effect per survey day.
model_rhs <- function(number = "coded", time = c("flood", "day")) {
  time <- match.arg(time)
  sprintf("%s * Prop_Size + log(Volume) + %s + (1 | Pool_ID)", number, if (time == "flood") "Flood_ref" else "DayF")
}
model_formula <- function(response, ...) as.formula(paste(response, "~", model_rhs(...)))

fit_presence <- function(data, ...) glmmTMB(model_formula("presence", ...), data = data, family = binomial)
fit_cover <- function(data, ...) glmmTMB(model_formula("Per_Cover", ...), data = subset(data, Per_Cover > 0), family = Gamma(link = "log"))
fit_air <- function(data, ...) suppressMessages(lmer(model_formula("Growth_Rate", ...), data = data))
# Relative rate: Yeo-Johnson transformation with the given parameter, or with the
# parameter estimated from the values that enter the model (as the archived script does).
fit_rir <- function(data, lambda = NULL, raw = FALSE, ...) {
  finite <- data[is.finite(data$RGR), ]
  if (is.null(lambda)) lambda <- yj_lambda(finite$RGR)
  finite$RGR_model <- if (raw) finite$RGR else yjPower(finite$RGR, lambda = lambda)
  model <- suppressMessages(lmer(model_formula("RGR_model", ...), data = finite))
  attr(model, "lambda") <- if (raw) NA_real_ else lambda
  attr(model, "response_sd") <- sd(finite$RGR_model)
  model
}

fixed_table <- function(model) if (inherits(model, "glmmTMB")) summary(model)$coefficients$cond else coef(summary(model))

# The rows of 'data' that a fitted model or a model frame uses (matched by row name, so subsets are safe).
rows_used <- function(frame, data) match(rownames(if (is.data.frame(frame)) frame else model.frame(frame)), rownames(data))

# Model coefficients, unrounded. Each main-effect coefficient is the slope at zero of the other factor.
coefficient_table <- function(model, number = "coded") {
  table <- fixed_table(model)
  terms <- c(number, "Prop_Size", paste0(number, ":Prop_Size"), "Flood_refPre-flood", "log(Volume)")
  labels <- c("number of introductions", "fragments per event", "number x fragments", "before vs after flood", "log pool volume")
  keep <- terms %in% rownames(table)
  out <- data.frame(estimate = table[terms[keep], "Estimate"], SE = table[terms[keep], "Std. Error"], p = table[terms[keep], ncol(table)], check.names = FALSE)
  rownames(out) <- labels[keep]
  out
}

# Average marginal effects (slope averaged over the pool-surveys in the model data), unrounded.
# For the two generalized models the effect is on the response scale at the population level.
ame <- function(model, number = "coded") {
  slopes <- if (inherits(model, "glmmTMB")) avg_slopes(model, variables = c(number, "Prop_Size"), re.form = NA) else avg_slopes(model, variables = c(number, "Prop_Size"))
  out <- as.data.frame(slopes)
  out <- out[order(out$term != number), ]                       # the number of introductions first
  data.frame(term = ifelse(out$term == number, "number of introductions", "fragments per event"),
             estimate = out$estimate, SE = out$std.error, low = out$conf.low, high = out$conf.high, z = out$statistic, p = out$p.value)
}
ame_number <- function(model, number = "coded") { table <- ame(model, number); table[table$term == "number of introductions", ] }

# Slope of one factor ('main') at a given value of the other ('other'), from the
# coefficients and their covariance: beta_main + at * beta_interaction.
slope_at <- function(model, at, main = "coded", other = "Prop_Size") {
  beta <- if (inherits(model, "glmmTMB")) fixef(model)$cond else fixef(model)
  V <- as.matrix(if (inherits(model, "glmmTMB")) vcov(model)$cond else vcov(model))
  cross <- intersect(c(paste0(main, ":", other), paste0(other, ":", main)), names(beta))
  stopifnot(length(cross) == 1)
  estimate <- beta[[main]] + at * beta[[cross]]
  se <- sqrt(V[main, main] + at^2 * V[cross, cross] + 2 * at * V[main, cross])
  c(estimate = estimate, SE = se, z = estimate / se, p = 2 * pnorm(-abs(estimate / se)))
}
