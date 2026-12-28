#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Archive methods reimplemented here. Any reproduced or adapted
# protected portions of the archived analysis retain CC BY 4.0.
# Project work: model reproduction and alternative coding of scheduled exposure.
# See ATTRIBUTION.md for full credits.
#
# Project check for Armstrong et al. (2027): what the reported results rest
# on, and how they change under other defensible choices.
#
# Sections
#   1. Equation 2 as printed and as computed (a factor of 196)
#   2. Two estimands for one factor: the coefficient at zero fragments and the
#      average marginal slope
#   3. Added cover: what the data file credits, and a like-for-like comparison
#      with added cover credited only where an introduction took place
#   4. Exposure over time: what the archive codes and what pools had received;
#      what the design can and cannot identify
#   5. Observation counts: 538 or 537, 260 or 259
#   6. Model assumptions and implementation: singular fit, repeated surveys,
#      zeros, normality, and a check of the two generalized models that does
#      not use TMB
#
# How to read it
#   The article's analysis is one defensible analysis among several. This
#   script changes one choice at a time and prints what moves. A result that
#   keeps its direction and size under every choice is robust; one that does
#   not is fragile. Neither word says that the authors are wrong.
#   Everything printed here is our own calculation, not a statement by the
#   authors. The interpretation is in docs/statistical-audit.md.
#
# Usage
#   Rscript analysis/armstrong_audit.R path/to/unzipped/archive \
#       > analysis/armstrong_audit_output.txt
#
# Requirements: as for armstrong_models_check.R. Runs in about one minute.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
source(file.path(script_dir(), "armstrong_common.R"))

line("Own check: statistical audit of Armstrong et al. (2027), from the archived data and script")
version_line()

archive <- read_surveys(archive_folder())
pools <- archive$pools; surveys <- archive$surveys
A <- add_rates(surveys, added_archived(surveys))      # rates as archived
B <- add_rates(surveys, added_designed(surveys))      # added cover credited only where an introduction took place
A$status <- rate_status(A); B$status <- rate_status(B)
t <- INTERVAL

percent <- function(new, old) sprintf("%+.1f%%", 100 * (new / old - 1))
share <- function(yes, n) sprintf("%d/%d", yes, n)

# ===========================================================================
rule("1. Equation 2 as printed and as computed")
# ===========================================================================
fin <- subset(A, is.finite(RGR))
ratio <- fin$RGR_printed[fin$RGR != 0] / fin$RGR[fin$RGR != 0]
line("Printed (PDF p. 6 and the article's web page):  RIR = change / (start / t)")
line("Archived script (Prop_Press_Final.Rmd):           RGR = change / start / t")
line("  change = ln(cover now + 1) - ln(cover before + added cover + 1); start = ln(cover before + added cover + 1); t = %d days", t)
line("Ratio printed / computed over the %d pool-surveys with a defined rate: %s to %s, that is t squared = %d.",
     length(ratio), num(min(ratio), 6), num(max(ratio), 6), t^2)
line("Unit stated in the article for the relative rate: per day. Only the computed form has that unit; the printed form has the unit days.")

lambda_computed <- yj_lambda(fin$RGR); lambda_printed <- yj_lambda(fin$RGR_printed)
as_printed <- fin; as_printed$RGR <- as_printed$RGR_printed
m_computed <- fit_rir(fin); m_printed <- fit_rir(as_printed)
e1 <- rbind(cbind(version = "as computed in the archive", ame_number(m_computed)),
            cbind(version = "as printed in Equation 2", ame_number(m_printed)))
e1$lambda <- c(lambda_computed, lambda_printed)
e1$in_SD_units <- e1$estimate / c(attr(m_computed, "response_sd"), attr(m_printed, "response_sd"))
line("")
line("Relative-rate model under each form (average marginal effect of the number of introductions, transformed scale):")
show(e1[, c("version", "lambda", "estimate", "SE", "low", "high", "z", "in_SD_units")], digits = 5)
line("  Article, Table 1: 0.035, SE 0.005, 95%% CI 0.025 to 0.046.")
floor_value <- -1 / t
at_floor <- abs(fin$RGR - floor_value) < 1e-12
line("")
line("Values of the computed rate: %d below zero, %d above; %d of %d (%.1f%%) are exactly -1/%d = %s,",
     sum(fin$RGR < 0), sum(fin$RGR > 0), sum(at_floor), nrow(fin), 100 * mean(at_floor), t, num(floor_value, 6))
line("the value of every pool-survey that ends with no hydrilla, whatever was there before.")
line("Share at that value by coded number of introductions: %s.",
     paste(sprintf("%s: %s", names(table(fin$coded)), sprintf("%d of %d", tapply(at_floor, fin$coded, sum), tapply(at_floor, fin$coded, length))), collapse = "; "))
line("")
line("Reading: the printed equation and the code differ by a constant factor. The reported numbers follow the code.")
line("The factor does not change the direction or the strength of evidence (z and the effect in SD units are close),")
line("but the estimated transformation differs, so Table 1 cannot be read in the units of the printed equation.")

# ===========================================================================
rule("2. Two estimands for the number of introductions")
# ===========================================================================
air <- fit_air(A); rir <- fit_rir(A)
estimands <- function(model, label) {
  frame <- model.frame(model); mean_fragments <- mean(frame$Prop_Size)
  beta <- fixef(model); V <- as.matrix(vcov(model))
  rows <- rbind(slope_at(model, 0), slope_at(model, 4), slope_at(model, 8), slope_at(model, mean_fragments), slope_at(model, 16))
  table <- data.frame(slope = c("at 0 fragments: the model coefficient", "at 4 fragments", "at 8 fragments",
                                sprintf("at the mean of the data (%s)", num(mean_fragments, 5)), "at 16 fragments"),
                      estimate = rows[, "estimate"], SE = rows[, "SE"], z = rows[, "z"], p = rows[, "p"])
  line("%s, n = %d", label, nobs(model)); show(table, digits = 5)
  marginal <- ame_number(model)
  line("  average marginal effect (marginaleffects::avg_slopes): %s, SE %s, z %s, p %s",
       num(marginal$estimate, 5), num(marginal$SE, 5), num(marginal$z, 4), p_text(marginal$p))
  line("  coefficient + mean fragments x interaction:            %s (difference to the line above: %s)",
       num(beta[["coded"]] + mean_fragments * beta[["coded:Prop_Size"]], 5),
       num(abs(beta[["coded"]] + mean_fragments * beta[["coded:Prop_Size"]] - marginal$estimate), 2))
  satterthwaite <- coef(summary(model))["coded", ]
  line("  test of the coefficient as the article's text reports it (t with %s df): p = %s", num(satterthwaite[["df"]], 4), p_text(satterthwaite[["Pr(>|t|)"]]))
  L <- rbind(as.numeric(names(beta) == "coded"), as.numeric(names(beta) == "coded:Prop_Size"))
  wald <- as.numeric(t(L %*% beta) %*% solve(L %*% V %*% t(L)) %*% (L %*% beta))
  line("  joint Wald test that the number has no effect at any number of fragments (coefficient and interaction both zero): chi-square %s, 2 df, p = %s",
       num(wald, 4), p_text(pchisq(wald, 2, lower.tail = FALSE)))
  line("")
}
estimands(air, "Absolute invasion rate")
estimands(rir, "Relative invasion rate (transformed)")
line("Reading: Results text and Table 1 come from one fitted model and answer different questions.")
line("  Text:    the slope per introduction at zero fragments per event, a point outside the design (4 to 16).")
line("           Null hypothesis: that slope is zero.")
line("  Table 1: the slope per introduction averaged over the pool-surveys in the data, equal to the slope at the mean number of fragments.")
line("           Null hypothesis: that average slope is zero.")
line("The estimates almost coincide because the interaction is close to zero; the precision differs because zero fragments lies far from the data.")

# ===========================================================================
rule("3. Added cover: what the file credits, and a like-for-like comparison")
# ===========================================================================
treated <- pools[pools$Prop_Num != 0, ]
same_value <- all(abs(treated$Add_Cover_14 - treated$Add_Cover_42) < 1e-12 & abs(treated$Add_Cover_14 - treated$Add_Cover_70) < 1e-12)
none_between <- all(treated$Add_Cover_28 == 0 & treated$Add_Cover_56 == 0 & treated$Add_Cover_84 == 0)
fragment_area <- range(treated$Add_Cover_14 * treated$SA_cm2 / 100 / treated$Prop_Size_cm2)
credited <- surveys$Add_Cover > 0
line("Added cover in the data file: the same value in every treated pool at the surveys of days 14, 42 and 70: %s; zero at days 28, 56 and 84: %s.",
     if (same_value) "yes" else "no", if (none_between) "yes" else "no")
line("That value is the area of one event's fragments as a share of the pool surface (ratio to Prop_Size_cm2 / SA_cm2: %s to %s).", num(fragment_area[1], 6), num(fragment_area[2], 6))
line("Pool-surveys with added cover above zero: %d. With an introduction in the interval before them, by the design: %d. Credited without one: %d.",
     sum(credited), sum(credited & surveys$due), sum(credited & !surveys$due))
print(table("survey day" = surveys$Day[credited & !surveys$due], "introductions assigned" = surveys$Assigned[credited & !surveys$due]))
line("")
line("3a. Which pool-surveys have a relative rate")
line("As archived:"); print(table(A$status, "survey day" = A$Day))
line("Added cover as designed:"); print(table(B$status, "survey day" = B$Day))
SA <- which(is.finite(A$RGR)); SB <- which(is.finite(B$RGR))
only_archived <- A[setdiff(SA, SB), ]
changed <- SB[abs(A$RGR[SB] - B$RGR[SB]) > 1e-12]
line("Defined as archived: %d. Defined as designed: %d, all of them among the %d. Defined only as archived: %d.", length(SA), length(SB), length(SA), nrow(only_archived))
line("The %d: by survey day and introductions assigned", nrow(only_archived))
print(table("survey day" = only_archived$Day, "introductions assigned" = only_archived$Assigned))
line("  %d of them end with no hydrilla and so carry the lowest possible value, %s; they are empty pools to which cover was credited.",
     sum(only_archived$Per_Cover == 0), num(floor_value, 6))
line("Among the %d pool-surveys defined either way, the value differs in %d.", length(SB), length(changed))
line("The absolute rate is defined in the same %d pool-surveys either way; its value differs in %d.",
     sum(is.finite(A$Growth_Rate)), sum(abs(A$Growth_Rate - B$Growth_Rate) > 1e-12, na.rm = TRUE))

line("")
line("3b. Transformation parameter (Yeo-Johnson lambda, estimated from the values that enter the model)")
lambda_A <- yj_lambda(A$RGR[SA]); lambda_A_common <- yj_lambda(A$RGR[SB]); lambda_B <- yj_lambda(B$RGR[SB])
lambdas <- data.frame(values = c("as archived, its 424 pool-surveys", "as archived, the common 359", "as designed, the common 359"),
                      lambda = c(lambda_A, lambda_A_common, lambda_B),
                      at_lowest_value = c(sum(abs(A$RGR[SA] - floor_value) < 1e-12), sum(abs(A$RGR[SB] - floor_value) < 1e-12), sum(abs(B$RGR[SB] - floor_value) < 1e-12)),
                      n = c(length(SA), length(SB), length(SB)))
show(lambdas, digits = 7)

line("")
line("3c. Relative rate: one change at a time (average marginal effect of the number of introductions)")
rir_row <- function(label, data, rows, lambda = NULL, raw = FALSE) {
  subset_data <- data[rows, ]
  model <- fit_rir(subset_data, lambda = lambda, raw = raw)
  marginal <- ame_number(model); coefficient <- coefficient_table(model)["number of introductions", ]
  data.frame(analysis = label, n = nobs(model), lambda = attr(model, "lambda"), coefficient = coefficient$estimate, coef_p = coefficient$p,
             AME = marginal$estimate, low = marginal$low, high = marginal$high, p = marginal$p, in_SD_units = marginal$estimate / attr(model, "response_sd"))
}
steps <- rbind(
  rir_row("1 as archived (the article)", A, SA, lambda_A),
  rir_row("2 same formula, common 359, same lambda", A, SB, lambda_A),
  rir_row("3 same formula, common 359, lambda re-estimated", A, SB, lambda_A_common),
  rir_row("4 as designed, common 359, lambda of 1", B, SB, lambda_A),
  rir_row("5 as designed, common 359, lambda of 3", B, SB, lambda_A_common),
  rir_row("6 as designed, common 359, lambda re-estimated", B, SB, lambda_B))
show(steps, digits = 5, p_columns = c("p", "coef_p"))
line("  1 -> 2  fewer pool-surveys, same formula, same lambda:        %s -> %s  (%s)", num(steps$AME[1], 5), num(steps$AME[2], 5), percent(steps$AME[2], steps$AME[1]))
line("  2 -> 4  formula changed, same pool-surveys, same lambda:      %s -> %s  (%s)", num(steps$AME[2], 5), num(steps$AME[4], 5), percent(steps$AME[4], steps$AME[2]))
line("  4 -> 6  lambda re-estimated, same formula and pool-surveys:   %s -> %s  (%s)", num(steps$AME[4], 5), num(steps$AME[6], 5), percent(steps$AME[6], steps$AME[4]))
line("  1 -> 6  all three together:                                   %s -> %s  (%s)", num(steps$AME[1], 5), num(steps$AME[6], 5), percent(steps$AME[6], steps$AME[1]))
total <- steps$AME[6] - steps$AME[1]
line("  Shares of the total change: pool-surveys %.0f%%, formula %.0f%%, lambda %.0f%%.",
     100 * (steps$AME[2] - steps$AME[1]) / total, 100 * (steps$AME[4] - steps$AME[2]) / total, 100 * (steps$AME[6] - steps$AME[4]) / total)

line("")
line("  Different lambdas give different scales. These numerical shares depend on the path. For fixed-scale comparisons see armstrong_sensitivity_output.txt, section 1b.")
line("3d. Relative rate on its original scale (per day, no transformation)")
original <- rbind(rir_row("as archived, 424", A, SA, raw = TRUE), rir_row("same formula, common 359", A, SB, raw = TRUE), rir_row("as designed, common 359", B, SB, raw = TRUE))
show(original[, c("analysis", "n", "coefficient", "coef_p", "AME", "low", "high", "p")], digits = 5, p_columns = c("p", "coef_p"))
line("  (model-based intervals; intervals that respect the repeated surveys of a pool are in armstrong_bootstrap_output.txt)")
yj_inverse <- function(z, lambda) ifelse(z >= 0, (lambda * z + 1)^(1 / lambda) - 1, 1 - (1 - (2 - lambda) * z)^(1 / (2 - lambda)))
predicted <- function(model, lambda) {
  grid <- expand.grid(coded = 1:3, Flood_ref = c("Pre-flood", "Post-flood"), stringsAsFactors = FALSE)
  grid <- grid[!(grid$coded == 3 & grid$Flood_ref == "Pre-flood"), ]            # three introductions exist only after the flood
  grid$Flood_ref <- factor(grid$Flood_ref, levels = levels(A$Flood_ref))
  grid$Prop_Size <- 8; grid$Volume <- median(treated$Volume)
  grid$relative_rate_per_day <- yj_inverse(predict(model, newdata = grid, re.form = NA), lambda)
  grid$log_cover_change_over_14_days_as_share_of_start <- grid$relative_rate_per_day * t
  grid[, c("Flood_ref", "coded", "relative_rate_per_day", "log_cover_change_over_14_days_as_share_of_start")]
}
line("Back-transformed predictions of the archived model (8 fragments per event, median pool volume, pool effect zero):")
show(predicted(rir, lambda_A), digits = 4)
line("  -1/14 = %s per day is the loss of everything; 0 is no change.", num(floor_value, 4))

line("")
line("3e. Absolute rate (no transformation; the same %d pool-surveys either way)", sum(is.finite(A$Growth_Rate)))
air_B <- fit_air(B)
air_rows <- rbind(cbind(analysis = "as archived", coefficient_table(air)["number of introductions", c("estimate", "p")], ame_number(air)[, c("estimate", "low", "high", "p")]),
                  cbind(analysis = "added cover as designed", coefficient_table(air_B)["number of introductions", c("estimate", "p")], ame_number(air_B)[, c("estimate", "low", "high", "p")]))
names(air_rows) <- c("analysis", "coefficient", "coef_p", "AME", "low", "high", "p")
show(air_rows, digits = 5, p_columns = c("p", "coef_p"))
line("  change of the average marginal effect: %s. In plain terms: per further introduction, (cover + 1) changes over a 14-day interval",
     percent(air_rows$AME[2], air_rows$AME[1]))
line("  by a factor of %s as archived and %s as designed.", num(exp(t * air_rows$AME[1]), 4), num(exp(t * air_rows$AME[2]), 4))

# ===========================================================================
rule("4. Exposure over time")
# ===========================================================================
line("4a. 'Number of introductions' as the archived script codes it (rows: assigned; columns: survey day)")
print(with(surveys, tapply(coded, list(assigned = Assigned, day = Day), unique)))
line("Introductions a pool had received before each survey (introductions on days 0, 28 and 56, each after that day's survey)")
print(with(surveys, tapply(received, list(assigned = Assigned, day = Day), unique)))
line("Pool-surveys coded higher than what had been received: %d of %d.", sum(surveys$coded > surveys$received), nrow(surveys))
print(with(subset(surveys, coded > received), table("introductions assigned" = Assigned, "survey day" = Day)))

line("")
line("4b. Did the survey of a day come before that day's introduction? The article does not say. Three checks in the data:")
line("  - Day 0: cover is zero in all %d treated pools: %s. The first survey preceded the first introduction.", nrow(treated), if (all(treated$Per_Cover_0 == 0)) "yes" else "no")
line("  - The file credits the cover added on days 0, 28 and 56 to the intervals that end on days 14, 42 and 70, not to days 0, 28 and 56.")
occupied <- function(day, assigned) { x <- subset(surveys, Day == day & Assigned %in% assigned & !is.na(presence)); share(sum(x$presence), nrow(x)) }
line("  - Pools assigned three introductions: occupied %s on day 56 and %s on day 70. Pools assigned two or three: %s on day 28 and %s on day 42.",
     occupied(56, 3), occupied(70, 3), occupied(28, 2:3), occupied(42, 2:3))
line("    Pools assigned one: %s on day 28 and %s on day 42.", occupied(28, 1), occupied(42, 1))

line("")
line("4c. What the design can identify: pool-surveys by what had been received and survey day")
print(with(surveys, table("introductions received" = received, "survey day" = Day)))
line("  One against two introductions can be compared before the flood at one survey (day 42) and after it at three.")
line("  Three introductions exist only after the flood (days 70 and 84), so 'a third event' and 'an event after the flood' are the same pools.")
line("  Every pool went through the same calendar; the flood is a before-and-after comparison without an unflooded group of useful size (see 4h).")

line("")
line("4d. The four models with the archived code and with the number received (number of introductions: coefficient at zero fragments; average marginal effect)")
variant_row <- function(model, label, number) {
  coefficient <- coefficient_table(model, number)["number of introductions", ]; marginal <- ame_number(model, number)
  data.frame(coding = label, n = nobs(model), coefficient = coefficient$estimate, coef_p = coefficient$p, AME = marginal$estimate, low = marginal$low, high = marginal$high, p = marginal$p)
}
variants <- list(c("archived code, flood phase (the article)", "coded", "flood"), c("number received, flood phase", "received", "flood"),
                 c("archived code, survey-day effects", "coded", "day"), c("number received, survey-day effects", "received", "day"))
compare_codings <- function(fit, data, title, ...) {
  rows <- do.call(rbind, lapply(variants, function(v) variant_row(suppressWarnings(fit(data, number = v[2], time = v[3], ...)), v[1], v[2])))
  line("%s", title); show(rows, digits = 4, p_columns = c("p", "coef_p"))
  invisible(rows)
}
compare_codings(fit_presence, A, "Presence (coefficient on the logit scale; average marginal effect as a change in probability)")
compare_codings(fit_cover, A, "Cover where present (coefficient on the log scale; average marginal effect in percentage points)")
compare_codings(fit_air, A, "Absolute rate, added cover as archived")
compare_codings(fit_rir, A, "Relative rate (transformed), added cover as archived", lambda = lambda_A)

line("")
line("4e. Second and third introduction as separate steps, with survey-day effects")
steps_data <- function(data) {
  data$second_before_flood <- as.integer(data$received >= 2 & data$Day == 42)
  data$second_after_flood <- as.integer(data$received >= 2 & data$Day > 42)
  data$third <- as.integer(data$received == 3)
  data$third_day_70 <- data$third * (data$Day == 70); data$third_day_84 <- data$third * (data$Day == 84)
  data
}
SA_steps <- steps_data(A); SB_steps <- steps_data(B)
step_terms <- c("second_before_flood", "second_after_flood", "third")
step_table <- function(model, terms) { table <- fixed_table(model)[terms, , drop = FALSE]; data.frame(step = terms, estimate = table[, "Estimate"], SE = table[, "Std. Error"], p = table[, ncol(table)]) }
presence_steps <- glmmTMB(presence ~ second_before_flood + second_after_flood + third + Prop_Size + log(Volume) + DayF + (1 | Pool_ID), data = SA_steps, family = binomial)
cover_steps <- glmmTMB(Per_Cover ~ second_before_flood + second_after_flood + third + Prop_Size + log(Volume) + DayF + (1 | Pool_ID), data = subset(SA_steps, Per_Cover > 0), family = Gamma(link = "log"))
line("Presence (logit scale)"); show(step_table(presence_steps, step_terms))
line("Cover where present (log scale)"); show(step_table(cover_steps, step_terms))
line("  occupied pool-surveys behind the cover model, by what had been received and survey day:")
print(with(subset(SA_steps, Per_Cover > 0), table("introductions received" = received, "survey day" = Day)))
rate_terms <- c("second_before_flood", "second_after_flood", "third_day_70", "third_day_84")
air_steps <- function(data) suppressMessages(lmer(Growth_Rate ~ second_before_flood + second_after_flood + third_day_70 + third_day_84 + Prop_Size + log(Volume) + DayF + (1 | Pool_ID), data = data))
line("Absolute rate, added cover as archived (the step in the interval that ends at the named survey)"); show(step_table(air_steps(SA_steps), rate_terms))
line("Absolute rate, added cover as designed"); show(step_table(air_steps(SB_steps), rate_terms))
line("Mean absolute rate by what had been received and survey day, added cover as designed")
means <- with(B, tapply(Growth_Rate, list("introductions received" = received, "survey day" = Day), mean, na.rm = TRUE))
print(noquote(ifelse(is.na(means), "-", formatC(means, digits = 4, format = "f"))), right = TRUE)

line("")
line("4f. Did the groups differ before their treatments differed? (until day 28 every pool had received one introduction)")
for (day in c(14, 28)) {
  x <- subset(surveys, Day == day & !is.na(presence)); counts <- table(x$Assigned, x$presence)
  line("  Day %d, occupied by introductions assigned (1, 2, 3): %s. Exact test over the three groups p = %s; assigned 2 against assigned 3 p = %s.",
       day, paste(share(counts[, "1"], rowSums(counts)), collapse = ", "), p_text(fisher.test(counts)$p.value), p_text(fisher.test(counts[c("2", "3"), ])$p.value))
  line("          median cover: %s; Kruskal-Wallis p = %s.", paste(num(tapply(x$Per_Cover, x$Assigned, median), 3), collapse = ", "), p_text(kruskal.test(Per_Cover ~ factor(Assigned), data = x)$p.value))
}
early <- subset(A, Day <= 28)
placebo <- glmmTMB(presence ~ coded * Prop_Size + log(Volume) + DayF + (1 | Pool_ID), data = early, family = binomial)
placebo_effect <- ame_number(placebo)
line("  Days 14 and 28 only, archived code (2 = a pool that would later receive more): average marginal effect on presence %s (95%% CI %s to %s, p = %s).",
     num(placebo_effect$estimate), num(placebo_effect$low), num(placebo_effect$high), p_text(placebo_effect$p))
line("  A difference here cannot be an effect of the number of introductions: the pools had all received one.")

line("")
line("4g. Rates with added cover as designed, under the same four codings")
compare_codings(fit_air, B, "Absolute rate, added cover as designed")
rir_designed <- compare_codings(fit_rir, B, "Relative rate (transformed), added cover as designed", lambda = lambda_B)

line("")
line("4h. The flood: pools it did not reach")
flood_ft <- 3.05 / 0.3048
dry <- treated[treated$Flood_Hgt_ft > flood_ft, ]; wet <- treated[treated$Flood_Hgt_ft <= flood_ft, ]
kept <- function(x) share(sum(x$Per_Cover_42 > 0 & x$Per_Cover_56 > 0), sum(x$Per_Cover_42 > 0))
line("  Treated pools with a flood height above 3.05 m (%s ft): %d. Occupied on day 42 and still on day 56: %s; among the %d flooded pools: %s.",
     num(flood_ft, 5), nrow(dry), kept(dry), nrow(wet), kept(wet))
line("  The loss between day 42 and day 56 cannot be separated from other changes over those two weeks by comparing flooded and unflooded pools.")

# ===========================================================================
rule("5. Observation counts")
# ===========================================================================
line("Pool-surveys of the 90 treated pools: %d. With the file's presence column (Occ): %d, of which occupied: %d.", nrow(surveys), sum(!is.na(surveys$Occ)), sum(surveys$Occ == 1, na.rm = TRUE))
line("With a cover value: %d, of which above zero: %d. The models take presence from cover, so they use %d and %d.",
     sum(!is.na(surveys$Per_Cover)), sum(surveys$Per_Cover > 0, na.rm = TRUE), sum(!is.na(surveys$Per_Cover)), sum(surveys$Per_Cover > 0, na.rm = TRUE))
odd <- subset(surveys, is.na(Per_Cover) | is.na(Occ) | (Occ == 1) != (Per_Cover > 0))
line("Pool-surveys in which the two columns are not both present and in agreement:")
print(odd[, c("Pool_ID", "Assigned", "Prop_Size", "Day", "Occ", "Per_Cover")], row.names = FALSE)
line("Absolute rate: %d (also needs the cover at the previous survey). Relative rate: %d (also needs a start above zero).", sum(is.finite(A$Growth_Rate)), sum(is.finite(A$RGR)))
line("The article names two excluded data points, on day 28 and on day 84. The archive has %d pool-surveys without cover, %d of them on day 84.",
     sum(is.na(surveys$Per_Cover)), sum(is.na(surveys$Per_Cover) & surveys$Day == 84))

# ===========================================================================
rule("6. Model assumptions and implementation")
# ===========================================================================
line("6a. Absolute rate: the pool-to-pool variance is estimated as zero")
ols <- lm(Growth_Rate ~ coded * Prop_Size + log(Volume) + Flood_ref, data = A)
line("  Variance of the pool effect: %s. Largest difference to ordinary least squares: coefficients %s, standard errors %s.",
     num(as.numeric(VarCorr(air)$Pool_ID[1]), 3), num(max(abs(fixef(air) - coef(ols))), 2), num(max(abs(sqrt(diag(as.matrix(vcov(air)))) - sqrt(diag(vcov(ols))))), 2))
used <- rows_used(ols, A)
residuals <- data.frame(Pool_ID = A$Pool_ID[used], Day = A$Day[used], residual = resid(ols))
wide <- reshape(residuals, idvar = "Pool_ID", timevar = "Day", direction = "wide")
correlations <- cor(wide[, -1], use = "pairwise.complete.obs"); dimnames(correlations) <- list(paste("day", SURVEY_DAYS), paste("day", SURVEY_DAYS))
line("  Correlation of the residuals of one pool between surveys:"); print(round(correlations, 2))
neighbours <- unlist(lapply(split(residuals, residuals$Pool_ID), function(x) { x <- x[order(x$Day), ]; if (nrow(x) > 1) x$residual[-1] * x$residual[-nrow(x)] else NULL }))
between <- anova(lm(residual ~ Pool_ID, data = residuals)); k <- nrow(residuals) / nlevels(residuals$Pool_ID)
icc <- (between$`Mean Sq`[1] - between$`Mean Sq`[2]) / (between$`Mean Sq`[1] + (k - 1) * between$`Mean Sq`[2])
line("  Lag-one autocorrelation within pools: %s. Intraclass correlation (analysis-of-variance estimate, may be negative): %s.", num(mean(neighbours) / var(residuals$residual), 3), num(icc, 3))
line("  A random intercept can only describe a positive correlation, so its variance goes to zero and the model treats the surveys of a pool as independent.")

cluster_vcov <- function(fit, cluster) {          # sandwich estimator with pools as clusters (CR1)
  X <- model.matrix(fit); u <- resid(fit); bread <- solve(crossprod(X))
  meat <- Reduce(`+`, lapply(split(seq_along(u), cluster), function(i) { score <- crossprod(X[i, , drop = FALSE], u[i]); score %*% t(score) }))
  G <- length(unique(cluster)); bread %*% meat %*% bread * (G / (G - 1)) * ((length(u) - 1) / (length(u) - ncol(X)))
}
clustered <- function(label, data, number, time) {
  formula <- as.formula(sprintf("Growth_Rate ~ %s * Prop_Size + log(Volume) + %s", number, if (time == "flood") "Flood_ref" else "DayF"))
  fit <- lm(formula, data = data); frame <- model.frame(fit)
  cluster <- droplevels(data$Pool_ID[rows_used(frame, data)]); G <- nlevels(cluster)
  weights <- as.numeric(names(coef(fit)) == number) + mean(frame$Prop_Size) * as.numeric(names(coef(fit)) == paste0(number, ":Prop_Size"))
  estimate <- sum(weights * coef(fit)); se_model <- sqrt(as.numeric(t(weights) %*% vcov(fit) %*% weights)); se_cluster <- sqrt(as.numeric(t(weights) %*% cluster_vcov(fit, cluster) %*% weights))
  data.frame(analysis = label, AME = estimate, SE_model = se_model, SE_pool_clustered = se_cluster,
             low = estimate - qt(0.975, G - 1) * se_cluster, high = estimate + qt(0.975, G - 1) * se_cluster, p = 2 * pt(-abs(estimate / se_cluster), G - 1))
}
line("")
line("6b. Absolute rate with standard errors that allow for the repeated surveys of a pool (least squares, pools as clusters, %d df)", nlevels(A$Pool_ID) - 1)
show(rbind(clustered("as archived (the article)", A, "coded", "flood"),
           clustered("added cover as designed", B, "coded", "flood"),
           clustered("as designed, number received", B, "received", "flood"),
           clustered("as designed, number received, survey-day effects", B, "received", "day")), digits = 4)
line("  The pool-clustered standard errors are smaller than the model's: with a negative correlation within pools the model is cautious, not optimistic.")

line("")
line("6c. Zeros and the distribution of the responses")
line("  Absolute rate, as archived: %d values; exactly zero (empty at both surveys, nothing credited): %d; complete loss (start above zero, end zero): %d.",
     sum(is.finite(A$Growth_Rate)), sum(A$Growth_Rate == 0, na.rm = TRUE), sum(A$Per_Cover == 0 & A$start_log > 0, na.rm = TRUE))
line("  Absolute rate, as designed: exactly zero: %d.", sum(B$Growth_Rate == 0, na.rm = TRUE))
line("  Shapiro-Wilk test of the model residuals: absolute rate W = %s, p = %s; transformed relative rate W = %s, p = %s.",
     num(shapiro.test(resid(air))$statistic), p_text(shapiro.test(resid(air))$p.value), num(shapiro.test(resid(rir))$statistic), p_text(shapiro.test(resid(rir))$p.value))
line("  The article states that both followed a normal distribution. The intervals in armstrong_bootstrap_output.txt do not assume it.")

line("")
line("6d. Presence and cover without TMB: marginal likelihood by Gauss-Hermite quadrature, written out in base R")
gauss_hermite <- function(n) {                    # nodes and weights for the weight exp(-x^2), Golub-Welsch
  i <- seq_len(n - 1); J <- matrix(0, n, n); J[cbind(i, i + 1)] <- J[cbind(i + 1, i)] <- sqrt(i / 2)
  e <- eigen(J, symmetric = TRUE); list(x = e$values, w = sqrt(pi) * e$vectors[1, ]^2)
}
quadrature_fit <- function(formula, data, family, nodes = 61) {
  frame <- model.frame(formula, data); y <- model.response(frame); X <- model.matrix(formula, frame)
  pool <- as.integer(droplevels(data$Pool_ID[rows_used(frame, data)])); rule_points <- gauss_hermite(nodes); k <- ncol(X)
  stopifnot(!anyNA(pool))
  negative_loglik <- function(par) {
    eta <- as.vector(X %*% par[1:k]); sd_pool <- exp(par[k + 1])
    E <- outer(eta, sqrt(2) * sd_pool * rule_points$x, `+`)                       # pool-surveys x nodes
    log_density <- if (family == "binomial") y * E - log1p(exp(E)) else {
      shape <- exp(par[k + 2]); suppressWarnings(dgamma(y, shape = shape, scale = exp(E) / shape, log = TRUE))
    }
    per_pool <- rowsum(log_density, pool); top <- apply(per_pool, 1, max)
    value <- -sum(top + log(as.vector(exp(per_pool - top) %*% (rule_points$w / sqrt(pi)))))
    if (is.finite(value)) value else 1e10
  }
  start <- c(coef(glm(formula, data = data, family = if (family == "binomial") binomial() else Gamma(link = "log"))), 0, if (family == "gamma") 0)
  fit <- optim(start, negative_loglik, method = "BFGS", hessian = TRUE, control = list(maxit = 2000, reltol = 1e-12))
  list(estimate = setNames(fit$par[1:k], colnames(X)), SE = setNames(sqrt(diag(solve(fit$hessian)))[1:k], colnames(X)), sd_pool = exp(fit$par[k + 1]), logLik = -fit$value, convergence = fit$convergence)
}
presence <- fit_presence(A); cover <- fit_cover(A)
q_presence <- quadrature_fit(presence ~ coded * Prop_Size + log(Volume) + Flood_ref, A, "binomial")
q_cover <- quadrature_fit(Per_Cover ~ coded * Prop_Size + log(Volume) + Flood_ref, subset(A, Per_Cover > 0), "gamma")
implementation <- function(label, tmb, own) {
  beta <- fixef(tmb)$cond; se <- sqrt(diag(vcov(tmb)$cond))
  table <- data.frame(term = names(beta), glmmTMB = beta, quadrature = own$estimate[names(beta)], SE_glmmTMB = se, SE_quadrature = own$SE[names(beta)])
  line("%s", label); show(table, digits = 5)
  line("  standard deviation between pools: glmmTMB %s, quadrature %s; log-likelihood: glmmTMB (Laplace approximation) %s, quadrature (61 nodes) %s; optimizer code %d.",
       num(sqrt(VarCorr(tmb)$cond$Pool_ID[1]), 5), num(own$sd_pool, 5), formatC(as.numeric(logLik(tmb)), digits = 3, format = "f"), formatC(own$logLik, digits = 3, format = "f"), own$convergence)
  line("  largest difference of a coefficient in units of its standard error: %s.", num(max(abs(beta - own$estimate[names(beta)]) / se), 2))
}
implementation("Presence", presence, q_presence)
implementation("Cover where present", cover, q_cover)
line("  glmmTMB uses the Laplace approximation of the same integral, so small differences are expected.")
line("  The quadrature shares no code with TMB. Agreement means the version note at the top of this file does not affect the estimates.")
