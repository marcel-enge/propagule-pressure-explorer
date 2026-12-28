#!/usr/bin/env Rscript
# Research sources
# Joshua9280 (2026), Zenodo, version Publish.
# https://doi.org/10.5281/zenodo.21266684
# Original analysis script: Prop_Press_Final.Rmd, Josh Armstrong.
# Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
# Project analysis of licensed data using the shared preparation functions.
# The data remain under CC BY 4.0. No claim is made to the archive code.
# Project work: survey transitions and persistence.
# See ATTRIBUTION.md for full credits.
#
# Own check for Armstrong et al. (2027): what happened to each pool, survey by survey.
#
# The article reports how many pools held hydrilla at a survey. Counts of that kind cannot tell a
# pool in which the plant was found at every survey from a pool in which it was not found and
# then found again. This script follows the 90 treated pools one by one through the six surveys.
#
# Sections
#   1. States and whole sequences
#   2. Every transition between two consecutive surveys
#   3. Kinds of course: found throughout, first found, found again after a gap, no longer found
#   4. Days 42, 56, 70 and 84 by what a pool was assigned, had received, by fragments and by the flood
#   5. Two against three introductions: the same history up to day 56
#   6. What the published totals alone fix (bounds), and the actual counts
#   7. Day 56: survey first or introduction first?
#   8. What these courses can and cannot show
#
# Everything here is our own count from the presence column of the authors' archived data. It never
# counts as a result reported by the article. Nothing is rounded before it is printed.
#
# Usage
#   Rscript analysis/armstrong_trajectories.R path/to/unzipped/archive [--values=FILE]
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

line("Own check: the course of every pool in Armstrong et al. (2027)")
version_line()
folder <- archive_folder()
pools <- read.csv(file.path(folder, "Rockpool_Prop_Press.csv"), check.names = FALSE)
pools <- pools[pools$Prop_Num != 0, ]
DAYS <- SURVEY_DAYS
FLOOD_PEAK_M <- 3.05                       # the article: the natural flood of day 52 reached 3.05 m
occ <- as.matrix(pools[, paste0("Occ_", DAYS)])
colnames(occ) <- DAYS
# One letter per survey: 1 found, 0 not found, - no record.
letter <- ifelse(is.na(occ), "-", ifelse(occ == 1, "1", "0"))
pools$course <- apply(letter, 1, paste, collapse = "")
pools$flooded <- pools$Flood_Hgt_ft * 0.3048 <= FLOOD_PEAK_M
assigned_name <- c("one", "two", "three")
pools$group <- factor(assigned_name[pools$Prop_Num], levels = c("three", "two", "one"))
state <- function(day) letter[, as.character(day)]

# ===========================================================================
rule("1. States and whole sequences")
# ===========================================================================
line("  A pool at a survey is in one of three states: hydrilla found (1), not found (0), no record (-).")
line("  'Not found' is what the data file records. It is not the same as 'not there': see section 8.")
line("  Treated pools: %d. Surveys: days %s. Records: %d found, %d not found, %d without a record.",
     nrow(pools), paste(DAYS, collapse = ", "), sum(letter == "1"), sum(letter == "0"), sum(letter == "-"))
keep("records_found", sum(letter == "1")); keep("records_not_found", sum(letter == "0")); keep("records_missing", sum(letter == "-"))
missing <- which(letter == "-", arr.ind = TRUE)
for (i in seq_len(nrow(missing))) line("    no record: pool %s, day %s (assigned %s x %d fragments)", pools$Pool_ID[missing[i, 1]], DAYS[missing[i, 2]], assigned_name[pools$Prop_Num[missing[i, 1]]], pools$Prop_Size[missing[i, 1]])
cat("\n  Pools found per survey, by introductions assigned (pools without a record are left out of that survey)\n")
per_survey <- sapply(DAYS, function(day) tapply(seq_len(nrow(pools)), pools$group, function(rows) share(sum(state(day)[rows] == "1"), sum(state(day)[rows] != "-"))))
colnames(per_survey) <- paste("day", DAYS)
print(noquote(per_survey))
cat("\n  Whole sequences (six surveys, days 14 to 84), most frequent first\n")
sequences <- as.data.frame(table(course = pools$course), stringsAsFactors = FALSE)
sequences <- sequences[order(-sequences$Freq, sequences$course), ]
by_group <- sapply(levels(pools$group), function(g) sapply(sequences$course, function(s) sum(pools$course == s & pools$group == g)))
print(noquote(cbind(sequence = sequences$course, pools = sequences$Freq, by_group)), row.names = FALSE)
line("  Different sequences: %d (of %d possible without gaps in the record).", nrow(sequences), 2^6)
keep("different_sequences", nrow(sequences))

# ===========================================================================
rule("2. Every transition between two consecutive surveys")
# ===========================================================================
line("  Rows: state at the earlier survey. Columns: state at the later survey.")
steps <- cbind(DAYS[-length(DAYS)], DAYS[-1])
transition <- function(from, to, rows = rep(TRUE, nrow(pools))) table(factor(state(from)[rows], levels = c("1", "0", "-")), factor(state(to)[rows], levels = c("1", "0", "-")))
totals <- matrix(0, 3, 3, dimnames = list(c("1", "0", "-"), c("1", "0", "-")))
for (i in seq_len(nrow(steps))) {
  tab <- transition(steps[i, 1], steps[i, 2])
  totals <- totals + tab
  note <- c("28" = "  (second introduction on day 28, after that day's survey)", "56" = "  (flood on day 52)", "70" = "  (third introduction on day 56, after that day's survey)")[as.character(steps[i, 2])]
  line("  day %d -> day %d%s", steps[i, 1], steps[i, 2], if (is.na(note)) "" else note)
  line("      found -> found %2d   found -> not found %2d   found -> no record %d", tab["1", "1"], tab["1", "0"], tab["1", "-"])
  line("  not found -> found %2d   not found -> not found %2d   not found -> no record %d", tab["0", "1"], tab["0", "0"], tab["0", "-"])
  if (sum(tab["-", ])) line("  no record -> found %2d   no record -> not found %2d", tab["-", "1"], tab["-", "0"])
  for (a in c("1", "0")) for (b in c("1", "0")) keep(sprintf("step_%d_%d_%s%s", steps[i, 1], steps[i, 2], a, b), tab[a, b])
}
line("  All five steps together (450 pool-steps): found -> found %d, found -> not found %d, not found -> found %d, not found -> not found %d; with a missing record on either side %d.",
     totals["1", "1"], totals["1", "0"], totals["0", "1"], totals["0", "0"], sum(totals) - sum(totals[c("1", "0"), c("1", "0")]))
keep("steps_11", totals["1", "1"]); keep("steps_10", totals["1", "0"]); keep("steps_01", totals["0", "1"]); keep("steps_00", totals["0", "0"])
line("  Hydrilla was lost from the record %d times and entered or re-entered it %d times. The first survey (day 14) adds %d first records.",
     totals["1", "0"], totals["0", "1"], sum(state(14) == "1"))

# ===========================================================================
rule("3. Kinds of course")
# ===========================================================================
line("  Definitions, applied to the surveys that have a record:")
line("    found throughout   found at every survey")
line("    never found        not found at any survey")
line("    first found        the first survey at which the pool was found")
line("    found again        found, then not found at one survey or more, then found again (1 ... 0 ... 1)")
line("    no longer found    found at some survey and not found at the last one (day 84)")
first_found <- apply(letter, 1, function(x) { hit <- which(x == "1"); if (length(hit)) DAYS[hit[1]] else NA })
last_found <- apply(letter, 1, function(x) { hit <- which(x == "1"); if (length(hit)) DAYS[hit[length(hit)]] else NA })
gaps <- sapply(pools$course, function(s) lengths(regmatches(s, gregexpr("1[0-]*0[0-]*(?=1)", s, perl = TRUE))))    # 1, at least one 0, then 1
pools$never <- is.na(first_found)
pools$throughout <- apply(letter, 1, function(x) all(x[x != "-"] == "1"))
pools$again <- gaps > 0
pools$end <- state(84) == "1"
pools$lost <- !pools$never & !pools$end
kinds <- function(rows) c(pools = sum(rows), found_throughout = sum(pools$throughout[rows]), never_found = sum(pools$never[rows]), found_again = sum(pools$again[rows]),
                           no_longer_found = sum(pools$lost[rows]), found_at_end = sum(pools$end[rows]))
table3 <- rbind(sapply(levels(pools$group), function(g) kinds(pools$group == g)) |> t(), all = kinds(rep(TRUE, nrow(pools))))
print(table3)
for (name in colnames(table3)) for (g in rownames(table3)) keep(sprintf("kind_%s_%s", name, g), table3[g, name])
line("  The kinds overlap: a pool that was found again can also be found at the end.")
line("  Found throughout includes %d pool(s) with a missing record at a survey.", sum(pools$throughout & grepl("-", pools$course)))
cat("\n  First found, by survey (pools found for the first time at that survey)\n")
first_table <- table(factor(ifelse(is.na(first_found), "never", first_found), levels = c(DAYS, "never")), pools$group)
print(first_table)
unknown_first <- sum(sapply(seq_len(nrow(pools)), function(i) { x <- letter[i, ]; hit <- which(x == "1"); length(hit) > 0 && any(x[seq_len(hit[1] - 1)] == "-") }))
line("  For %d pool(s) the first record is missing, so the first survey with hydrilla may have been earlier than shown.", unknown_first)
cat("\n  Found again after a gap: where the gap lies\n")
again_rows <- which(pools$again)
gap_table <- data.frame(pool = pools$Pool_ID[again_rows], assigned = as.character(pools$group[again_rows]), fragments = pools$Prop_Size[again_rows],
                        flooded = ifelse(pools$flooded[again_rows], "yes", "no"), course = pools$course[again_rows])
gap_table$gap_spans_flood <- sapply(gap_table$course, function(s) { x <- strsplit(s, "")[[1]]; any(x[1:3] == "1") && x[4] == "0" && any(x[5:6] == "1") })
gap_table$found_again_before_flood <- substr(gap_table$course, 1, 3) == "101"
print(gap_table[order(gap_table$assigned, gap_table$pool), ], row.names = FALSE)
line("  Pools found again after a gap: %d. The gap includes day 56 (first survey after the flood) in %d of them; %d were found again already before the flood (day 28 not found, day 14 and day 42 found).",
     nrow(gap_table), sum(gap_table$gap_spans_flood), sum(gap_table$found_again_before_flood))
keep("again_all", nrow(gap_table)); keep("again_gap_spans_flood", sum(gap_table$gap_spans_flood)); keep("again_before_flood", sum(gap_table$found_again_before_flood))
line("  The %d pools found again before the flood (1 0 1 over days 14, 28, 42) were all assigned two or three introductions: %s. They had received new",
     sum(gap_table$found_again_before_flood), if (all(gap_table$assigned[gap_table$found_again_before_flood] != "one")) "yes" else "no")
line("  fragments on day 28, so their second record can come from those fragments.")
line("  Pools assigned one introduction that were found, then not found, then found again: %d (%s). Nothing was added to these pools after day 0.",
     sum(pools$group == "one" & pools$again), paste(sprintf("pool %s: %s", pools$Pool_ID[pools$group == "one" & pools$again], pools$course[pools$group == "one" & pools$again]), collapse = "; "))
keep("again_one", sum(pools$group == "one" & pools$again)); keep("again_two", sum(pools$group == "two" & pools$again)); keep("again_three", sum(pools$group == "three" & pools$again))
line("  Of these, not found at two surveys in a row before they were found again: %d.", sum(pools$group == "one" & grepl("100+1", pools$course)))
keep("again_one_after_two_empty", sum(pools$group == "one" & grepl("100+1", pools$course)))

# ===========================================================================
rule("4. Days 42, 56, 70 and 84")
# ===========================================================================
late <- apply(letter[, c("42", "56", "70", "84")], 1, paste, collapse = "")
line("  Day 42 is the last survey before the flood (day 52), day 56 the first after it. The third introduction followed the survey of day 56.")
line("  Four letters: days 42, 56, 70, 84. No record is missing at these four surveys: %s.", if (!any(grepl("-", late))) "yes" else "NO")
label <- c("1111" = "found at all four", "1011" = "found before, not right after the flood, then found again", "1001" = "found before, found again only on day 84",
           "1000" = "found before the flood, never after", "1100" = "found through the flood, lost later", "1110" = "found through the flood, lost at the end",
           "1010" = "found before, again on day 70, not on day 84", "1101" = "found through the flood, gap on day 70",
           "0000" = "not found at any of the four", "0011" = "first found here on day 70, then also on day 84", "0001" = "first found here on day 84", "0010" = "found on day 70 only",
           "0100" = "found on day 56 only", "0110" = "found on days 56 and 70 only", "0111" = "found from day 56 on", "0101" = "found on days 56 and 84")
pattern_table <- function(by, title) {
  cat("\n  ", title, "\n", sep = "")
  tab <- table(factor(late, levels = names(label)), by)
  tab <- tab[rowSums(tab) > 0, , drop = FALSE]
  out <- cbind(as.data.frame.matrix(tab), all = rowSums(tab), meaning = label[rownames(tab)])
  print(out)
  invisible(tab)
}
by_assigned <- pattern_table(pools$group, "4a. By introductions assigned (= received by day 84; on days 42 and 56 pools assigned two and three had both received two)")
for (p in rownames(by_assigned)) for (g in colnames(by_assigned)) keep(sprintf("late_%s_%s", p, g), by_assigned[p, g])
pattern_table(factor(paste(pools$Prop_Size, "fragments"), levels = paste(c(4, 8, 16), "fragments")), "4b. By fragments per event")
by_flood <- pattern_table(factor(ifelse(pools$flooded, "reached by the flood", "not reached"), levels = c("reached by the flood", "not reached")),
                          sprintf("4c. By whether the flood reached the pool (flood height of the pool at or below %.2f m)", FLOOD_PEAK_M))
line("  Pools not reached by the flood: %d (%s).", sum(!pools$flooded), paste(sprintf("pool %s: assigned %s x %d, course %s", pools$Pool_ID[!pools$flooded], pools$group[!pools$flooded], pools$Prop_Size[!pools$flooded], pools$course[!pools$flooded]), collapse = "; "))
keep("not_flooded", sum(!pools$flooded))
cat("\n4d. The three steps, by introductions assigned (found -> found / found -> not found / not found -> found / not found -> not found)\n")
for (i in 3:5) {
  for (g in levels(pools$group)) {
    tab <- transition(steps[i, 1], steps[i, 2], pools$group == g)
    line("  day %d -> %d, assigned %-5s  %2d / %2d / %2d / %2d", steps[i, 1], steps[i, 2], g, tab["1", "1"], tab["1", "0"], tab["0", "1"], tab["0", "0"])
    for (a in c("1", "0")) for (b in c("1", "0")) keep(sprintf("step_%d_%d_%s%s_%s", steps[i, 1], steps[i, 2], a, b, g), tab[a, b])
  }
}
cat("\n    The flood step by what a pool had received by then (pools assigned two and three had both received two)\n")
for (g in list(list("one", pools$Prop_Num == 1), list("two", pools$Prop_Num >= 2))) {
  tab <- transition(42, 56, g[[2]])
  line("  day 42 -> 56, received %-5s  %2d / %2d / %2d / %2d", g[[1]], tab["1", "1"], tab["1", "0"], tab["0", "1"], tab["0", "0"])
  for (a in c("1", "0")) for (b in c("1", "0")) keep(sprintf("step_42_56_%s%s_received_%s", a, b, g[[1]]), tab[a, b])
}
cat("\n4e. The flood step (day 42 -> day 56): pools found on day 42 that were still found on day 56\n")
kept_through <- function(rows) share(sum(state(42)[rows] == "1" & state(56)[rows] == "1"), sum(state(42)[rows] == "1"))
line("  all pools %s; reached by the flood %s; not reached %s", kept_through(rep(TRUE, nrow(pools))), kept_through(pools$flooded), kept_through(!pools$flooded))
line("  by fragments per event: 4: %s; 8: %s; 16: %s", kept_through(pools$Prop_Size == 4), kept_through(pools$Prop_Size == 8), kept_through(pools$Prop_Size == 16))
line("  by introductions received by then: one %s; two %s", kept_through(pools$Prop_Num == 1), kept_through(pools$Prop_Num >= 2))
found42 <- sum(state(42) == "1"); kept56 <- sum(state(42) == "1" & state(56) == "1")
keep("found_42", found42); keep("found_42_and_56", kept56); keep("lost_42_56", found42 - kept56)
line("  Not found on day 56 after being found on day 42: %d of %d (%.4f). The article states 51 of 62 (0.8226); the archive has 60 pools with hydrilla on day 42.", found42 - kept56, found42, (found42 - kept56) / found42)
back <- function(rows) sum(state(42)[rows] == "1" & state(56)[rows] == "0" & (state(70)[rows] == "1" | state(84)[rows] == "1"))
gone <- function(rows) sum(state(42)[rows] == "1" & state(56)[rows] == "0")
line("  Of those %d pools, found again on day 70 or day 84: assigned three %s; assigned two %s; assigned one %s.", found42 - kept56,
     share(back(pools$group == "three"), gone(pools$group == "three")), share(back(pools$group == "two"), gone(pools$group == "two")), share(back(pools$group == "one"), gone(pools$group == "one")))
for (g in levels(pools$group)) { keep(sprintf("gone_after_flood_%s", g), gone(pools$group == g)); keep(sprintf("back_after_gone_%s", g), back(pools$group == g)) }
no_new <- pools$group != "three"
line("  Without any introduction after the flood (assigned one or two): %s were found again. For these pools 'not found on day 56' was not the end of the plant in the pool.",
     share(back(no_new), gone(no_new)))
keep("back_without_new", back(no_new)); keep("gone_without_new", gone(no_new))
line("  Not found on day 42 but found on day 56, with no introduction in between: %d pool(s) (%s).", sum(state(42) == "0" & state(56) == "1"),
     paste(sprintf("pool %s, assigned %s, %s", pools$Pool_ID[state(42) == "0" & state(56) == "1"], pools$group[state(42) == "0" & state(56) == "1"],
                   ifelse(pools$flooded[state(42) == "0" & state(56) == "1"], "reached by the flood", "not reached by the flood")), collapse = "; "))
keep("new_on_56", sum(state(42) == "0" & state(56) == "1"))

# ===========================================================================
rule("5. Two against three introductions: the same history up to day 56")
# ===========================================================================
three <- pools$group == "three"; two <- pools$group == "two"; one <- pools$group == "one"
line("  Pools assigned two and pools assigned three introductions were treated alike until the survey of day 56: fragments on days 0 and 28.")
line("  Only pools assigned three then received fragments again. Before that step the two groups looked like this:")
for (day in c(14, 28, 42, 56)) {
  a <- sum(state(day)[three] == "1"); b <- sum(state(day)[two] == "1")
  line("    day %d: found in %s (three) and %s (two); Fisher's exact test p = %s", day, share(a, 30), share(b, 30), p_text(fisher.test(matrix(c(a, 30 - a, b, 30 - b), 2))$p.value))
}
line("  On day 14 the groups differ although nothing had been done differently (22 against 13 of 30). The article does not say how treatments were")
line("  allotted to pools, so a difference between the groups after day 56 cannot be read as the effect of the third introduction without that caveat.")
cat("\n5a. Pools not found on day 56: found later?\n")
empty56 <- state(56) == "0"
later <- function(rows, day) c(sum(state(day)[rows & empty56] == "1"), sum(rows & empty56))
for (day in c(70, 84)) {
  a <- later(three, day); b <- later(two, day); c1 <- later(one, day)
  d <- difference(a[1], a[2], b[1], b[2])
  line("  found on day %d: three %s, two %s, one %s; three minus two %+.4f (95%% interval %+.4f to %+.4f); Fisher p = %s", day, share(a[1], a[2]), share(b[1], b[2]), share(c1[1], c1[2]),
       d[["difference"]], d[["low"]], d[["high"]], p_text(fisher.test(matrix(c(a[1], a[2] - a[1], b[1], b[2] - b[1]), 2))$p.value))
  keep(sprintf("empty56_found%d_three", day), a[1]); keep("empty56_three", a[2]); keep(sprintf("empty56_found%d_two", day), b[1]); keep("empty56_two", b[2])
  keep(sprintf("empty56_found%d_one", day), c1[1]); keep("empty56_one", c1[2]); keep(sprintf("empty56_found%d_difference", day), d[["difference"]])
}
a <- later(three, 84); b <- later(two, 84); c1 <- later(one, 84)
line("  Expected among the %d empty pools of the group assigned three if they had behaved like the group assigned two: %.4f pools; like both groups without a third introduction: %.4f pools.",
     a[2], a[2] * b[1] / b[2], a[2] * (b[1] + c1[1]) / (b[2] + c1[2]))
keep("expected_back_like_two", a[2] * b[1] / b[2]); keep("expected_back_like_one_and_two", a[2] * (b[1] + c1[1]) / (b[2] + c1[2]))
cat("\n5b. Pools found on day 56: still found later?\n")
full56 <- state(56) == "1"
for (g in levels(pools$group)) {
  rows <- pools$group == g & full56
  line("  assigned %-5s found on day 56: %d; of these found on day 70: %d; on day 84: %d; on both: %d", g, sum(rows), sum(state(70)[rows] == "1"), sum(state(84)[rows] == "1"), sum(state(70)[rows] == "1" & state(84)[rows] == "1"))
  keep(sprintf("found56_%s", g), sum(rows)); keep(sprintf("found56_and_84_%s", g), sum(state(84)[rows] == "1")); keep(sprintf("found56_70_84_%s", g), sum(state(70)[rows] == "1" & state(84)[rows] == "1"))
}
cat("\n5c. Three ways to describe day 84\n")
line("  end state: found on day 84.   observed through: found on days 56, 70 and 84.   found again: not found on day 56, found on day 84.")
for (g in levels(pools$group)) {
  rows <- pools$group == g
  end <- sum(state(84)[rows] == "1"); through <- sum(state(56)[rows] == "1" & state(70)[rows] == "1" & state(84)[rows] == "1"); again <- sum(state(56)[rows] == "0" & state(84)[rows] == "1")
  other <- end - through - again
  line("  assigned %-5s end state %s; observed through %d; found again %d; other courses %d", g, share(end, sum(rows)), through, again, other)
  keep(sprintf("end_%s", g), end); keep(sprintf("through_%s", g), through); keep(sprintf("again84_%s", g), again); keep(sprintf("other84_%s", g), other)
}
all_end <- sum(state(84) == "1"); all_again <- sum(state(56) == "0" & state(84) == "1")
line("  All pools: found on day 84: %d; of these not found on day 56: %d (%.4f).", all_end, all_again, all_again / all_end)
keep("end_all", all_end); keep("again84_all", all_again)
through_flood <- sum(state(42) == "1" & state(56) == "1" & state(70) == "1" & state(84) == "1")
line("  Found at every survey from day 42 to day 84 (through the flood and to the end): %d pools (three %d, two %d, one %d).", through_flood,
     sum(three & late == "1111"), sum(two & late == "1111"), sum(one & late == "1111"))
keep("through_flood_all", through_flood); for (g in levels(pools$group)) keep(sprintf("through_flood_%s", g), sum(pools$group == g & late == "1111"))
no_supply_through <- sum(no_new & late == "1111")
line("  Of these, pools that received nothing after day 28 (assigned one or two): %d. They are the only pools in which hydrilla was observed to last", no_supply_through)
line("  through the flood and four weeks beyond it without new fragments; pools assigned one had received nothing since day 0.")
keep("through_flood_without_new", no_supply_through)

# ===========================================================================
rule("6. What the published totals alone fix, and the actual counts")
# ===========================================================================
line("  Per group the totals give the pools found on day 56 (a) and on day 84 (b), of n pools. The pools not found on day 56 number n - a.")
line("  Of these, between max(0, b - a) and min(b, n - a) were found on day 84: at most a of the b pools can be pools that were found on day 56.")
bounds <- function(n, a, b) c(low = max(0, b - a), high = min(b, n - a), of = n - a)
for (g in c("three", "two", "one")) {
  rows <- pools$group == g; n <- sum(rows); a <- sum(state(56)[rows] == "1"); b <- sum(state(84)[rows] == "1")
  bd <- bounds(n, a, b); actual <- sum(state(56)[rows] == "0" & state(84)[rows] == "1")
  line("  assigned %-5s n = %d, found day 56: %d, found day 84: %d  ->  between %d and %d of %d; actual %d of %d", g, n, a, b, bd[["low"]], bd[["high"]], bd[["of"]], actual, bd[["of"]])
  keep(sprintf("bound_low_%s", g), bd[["low"]]); keep(sprintf("bound_high_%s", g), bd[["high"]]); keep(sprintf("bound_of_%s", g), bd[["of"]]); keep(sprintf("bound_actual_%s", g), actual)
}
b3 <- bounds(30, sum(state(56)[three] == "1"), sum(state(84)[three] == "1")); b2 <- bounds(30, sum(state(56)[two] == "1"), sum(state(84)[two] == "1"))
smallest <- b3[["low"]] / b3[["of"]] - b2[["high"]] / b2[["of"]]; largest <- b3[["high"]] / b3[["of"]] - b2[["low"]] / b2[["of"]]
actual <- sum(state(56)[three] == "0" & state(84)[three] == "1") / b3[["of"]] - sum(state(56)[two] == "0" & state(84)[two] == "1") / b2[["of"]]
line("  Difference of the two shares (three minus two): at least %d/%d - %d/%d = %.6f, at most %d/%d - %d/%d = %.6f; actual %.6f.",
     b3[["low"]], b3[["of"]], b2[["high"]], b2[["of"]], smallest, b3[["high"]], b3[["of"]], b2[["low"]], b2[["of"]], largest, actual)
keep("bound_difference_low", smallest); keep("bound_difference_high", largest); keep("bound_difference_actual", actual)
line("  These bounds use the archive's counts for day 56 (4 and 1 of 30), which the article does not print; its Figure 3 gives day 84 only (28 and 4 of 30).")

# ===========================================================================
rule("7. Day 56: survey first or introduction first?")
# ===========================================================================
line("  Supplementary Figure S5 shows 'introduction and measurement' on days 28 and 56 without saying which came first. Four checks in the data:")
line("  - Day 0: cover is zero in all %d treated pools: %s.", nrow(pools), if (all(pools$Per_Cover_0 == 0)) "yes" else "no")
line("  - Pools assigned three: found on day 56 in %s. Had fresh fragments been counted, nearly all 30 would be on record.", share(sum(state(56)[three] == "1"), 30))
line("  - Pools assigned two or three: found on day 28 in %s; pools assigned one in %s. The same holds for the second introduction.",
     share(sum(state(28)[!one] == "1"), sum(state(28)[!one] != "-")), share(sum(state(28)[one] == "1"), sum(state(28)[one] != "-")))
credited <- all(pools$Add_Cover_28 == 0, pools$Add_Cover_56 == 0, pools$Add_Cover_84 == 0, pools$Add_Cover_14 > 0, pools$Add_Cover_42 > 0, pools$Add_Cover_70 > 0)
line("  - The data file credits the cover of added fragments to the surveys of days 14, 42 and 70, never to days 28, 56 or 84: %s.", if (isTRUE(credited)) "yes" else "no")
cover56 <- pools$Per_Cover_56[three & state(56) == "1"]; added <- pools$Add_Cover_70[three & state(56) == "1"]
line("  - The %d pools assigned three that were found on day 56: cover %s per cent; the cover of one event's fragments in these pools would be %s per cent.",
     length(cover56), paste(format(cover56), collapse = ", "), paste(sprintf("%.3f", added), collapse = ", "))
line("  Reading: the status of day 56 does not include the fragments of the third introduction. Either the survey came first, or fresh fragments")
line("  were not counted as presence; the data cannot tell these apart, and for the counts above it makes no difference.")
line("  What stays open: whether plants seen on day 70 in a pool assigned three are survivors, regrowth, or the fragments added 14 days before.")

# ===========================================================================
rule("8. What these courses can and cannot show")
# ===========================================================================
line("  - 'Not found' is not 'gone'. Of the pools that lost their record over the flood and received nothing afterwards, %s were found again", share(back(no_new), gone(no_new)))
line("    (section 4e); %d pools assigned one introduction were found again after one or two surveys without a record (section 3). A survey can", sum(one & pools$again))
line("    miss plants, and buried or detached parts can regrow. The ten control pools show that fragments carried in by the flood were rare,")
line("    not that they were impossible.")
line("  - In the %d pools assigned three that were empty on day 56 and occupied on day 84, the plants can be survivors of the flood that were", sum(three & state(56) == "0" & state(84) == "1"))
line("    missed on day 56, regrowth from remains, or the fragments of day 56. The record cannot tell these apart for any single pool.")
line("  - Across pools the comparison with the group assigned two (section 5a) suggests that most of them would not have been found again without")
line("    the third introduction, if the two groups were alike. That is a statement about the group, not about a pool, and it rests on the allotment.")
line("  - Found at the end is therefore three different things: observed through the whole period, found again without new fragments, and found")
line("    after new fragments. Only the first is a record of lasting; none is a record of a population that sustains itself.")

if (!is.na(VALUES_FILE)) {
  out <- data.frame(key = names(kept), value = sapply(kept, function(v) format(v, digits = 17)), row.names = NULL)
  write.csv(out, VALUES_FILE, row.names = FALSE)
  line("\nValues written: %d (%s)", nrow(out), basename(VALUES_FILE))
}
