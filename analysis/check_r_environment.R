#!/usr/bin/env Rscript
# Compare the installed R packages with analysis/r-packages.csv, the versions with which the stored outputs
# were computed. Called by scripts/verify.py before the analyses of the 'science' level.
#
#   Rscript analysis/check_r_environment.R            report; exit status 1 if a package that the scripts load is missing
#   Rscript analysis/check_r_environment.R --install  print the commands that install the recorded versions (nothing is installed)
#
# Another version is reported and is not an error: the analyses are compared with the stored outputs within
# tolerances (analysis/manifest.json), which is the test that counts.

script_dir <- function() {
  file_arg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(file_arg)) dirname(normalizePath(sub("^--file=", "", file_arg[1]))) else "."
}
lines <- readLines(file.path(script_dir(), "r-packages.csv"))
recorded_r <- sub("^# R ", "", lines[1])
wanted <- read.csv(text = paste(lines[-1], collapse = "\n"), stringsAsFactors = FALSE)

if ("--install" %in% commandArgs(TRUE)) {
  cat("# Commands that install the recorded versions from CRAN (run them yourself; this script installs nothing):\n")
  cat('install.packages("remotes")\n')
  for (i in seq_len(nrow(wanted))) cat(sprintf('remotes::install_version("%s", version = "%s", upgrade = "never")\n', wanted$package[i], wanted$version[i]))
  quit(status = 0)
}

cat(sprintf("R: recorded %s, installed %s%s\n", recorded_r, getRversion(), if (recorded_r == as.character(getRversion())) "" else " (differs)"))
installed <- installed.packages()[, "Version"]
missing <- character(0)
for (i in seq_len(nrow(wanted))) {
  package <- wanted$package[i]
  if (!package %in% names(installed)) {
    cat(sprintf("%s: not installed (recorded %s; %s)\n", package, wanted$version[i], wanted$role[i]))
    if (wanted$role[i] == "loaded by the scripts") missing <- c(missing, package)
  } else if (installed[[package]] != wanted$version[i]) {
    cat(sprintf("%s: installed %s differs from the recorded %s\n", package, installed[[package]], wanted$version[i]))
  }
}
if (length(missing)) {
  cat(sprintf("Missing: %s. Install them, for example with the commands printed by --install.\n", paste(missing, collapse = ", ")))
  quit(status = 1)
}
cat(sprintf("%d packages checked.\n", nrow(wanted)))
