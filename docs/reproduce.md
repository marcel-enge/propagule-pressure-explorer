# Verify and reproduce

Everything in this repository can be checked at three levels, each with one command, run from the
repository root.

| Level | Command | What it establishes | Needs | Time |
|---|---|---|---|---|
| Quick | `python3 scripts/verify.py quick` | The data are valid and consistent; the classification rules give the expected outcomes; internal references and links hold; every calculation that needs no download gives the stored result again; the unit tests pass | Python 3.9+, Node.js 20+ | varies by machine |
| Full | `python3 scripts/verify.py full` | In addition: the browser tests for interaction, layout, keyboard use and accessibility, in three browser engines | in addition the browser tests, installed once (below) | varies by machine |
| Scientific | `python3 scripts/verify.py science --archive <folder>` | In addition: the archive of Armstrong et al. is the file version the stored outputs were computed from; every model, sensitivity analysis and bootstrap in R gives the stored result again within stated tolerances | in addition R 4.4+ with the packages of `analysis/r-packages.csv`, and the archive (below) | varies by machine; `--skip-long` leaves out the bootstrap |

`full` and `science` each include `quick`. They are independent of each other.

## Reference outputs are never overwritten

The files in `analysis/*_output.txt`, `analysis/*_values.*` and `data/` are the references. A
verification run writes its new results to a folder **outside** the repository (a new temporary
folder, or the one given with `--out`), compares them with the references, and at the end compares
checksums of the project files with those taken at the start. Version control, installed packages, caches and browser outputs are excluded from this particular comparison. If any file changed, the
run fails with the check `repository_untouched`. `--out` is refused if it points into the
repository.

The run ends with counts of passed, failed and skipped checks and writes a machine-readable report,
`verify-report.json`, into the output folder: every check with its status, duration and, on
failure, the first differing lines. Exit status 0 means no executed check failed. Inspect skipped checks separately.
Status 1 indicates at least one failure. Status 2 indicates a setup problem such as a missing
prerequisite, an invalid level or an output folder inside the project.

The unit-test command below uses Bash to expand the file pattern. On shared machines, run the
levels one at a time for more reliable timing.

Useful options: `--fail-fast` stops at the first failure; `--only data,links` runs the named checks;
`--engine chromium` restricts `full` to one browser engine. An empty selection or a check ID unavailable at the chosen level cannot give a successful run. A skipped input is listed separately.

## What “gives the stored result again” means

A new run is compared with the stored output line by line. Words must be equal. Numbers may differ
within a tolerance that depends on the kind of calculation; the tolerances and their reasons are
stored in `analysis/manifest.json`, together with the command, the inputs and the reference files of
every analysis.

| Class | Relative tolerance | Applies to | Reason |
|---|---|---|---|
| `arithmetic` | 1e-9 | counts, exact fractions, closed formulas (Python standard library) | any larger difference is an error |
| `model` | 1e-4 | estimates of mixed models (glmmTMB, lme4) | numerical optimization moves the fifth or sixth significant digit between versions of R, the packages and the linear-algebra library; the outputs print four digits and no statement here depends on more than three |
| `resampling` | 2e-3 | percentile intervals from resamples with a fixed seed | every resample refits a model, so the differences of `model` add up in the tails |

Lines that name versions of R or of packages are not compared; if they differ and the results agree,
the run says so as a note. Lines that name the output folder of a run are ignored.

## Requirements

**Quick.** Python 3.9 or later and Node.js 20 or later. Nothing is installed; the scripts use the
standard libraries only.

**Full.** Once:

```bash
cd tests
npm ci
npx playwright install chromium firefox webkit
cd ..
```

**Scientific.** R 4.4 or later. The stored outputs were computed with R 4.5.3 and the package versions
listed in `analysis/r-packages.csv` (the packages that the scripts load, and their dependencies).
`Rscript analysis/check_r_environment.R` reports missing packages and other versions;
`Rscript analysis/check_r_environment.R --install` prints the commands that install the recorded
versions and installs nothing itself. Other versions are not an error: the comparison within
tolerances is the test that counts.

The archive of Armstrong et al. is not part of this repository. Download it from
<https://doi.org/10.5281/zenodo.21266684> and unzip it; `--archive` names the folder that contains
`Rockpool_Prop_Press.csv`. The run first checks the SHA-256 checksums of the data file and of the
authors' script against those recorded in `analysis/manifest.json`, so that a later version of the
archive is recognized as such.

Two optional inputs add checks to the scientific level:

- `--workbook <file>`: the workbook `Hi-K_Propagule_pressure.xlsx` of the Hi Knowledge network (not redistributed here; the address is at the top of `scripts/check_hi_knowledge_workbook.py`). Needs the Python package `openpyxl` (`scripts/requirements.txt`).
- `--kizuka-figure <file>`: Figure 2 of Kizuka et al. as the large image of the publisher, for the reading of that figure. This step uses `Pillow`.

For both checks, use an environment outside the repository. In the environment used for the run, install the packages with `python3 -m pip install -r scripts/requirements.txt`. The recorded Pillow version requires Python 3.11 or later. To check just the workbook, `openpyxl` suffices. Neither package is required for `quick` or for the application.

The scientific checks first test the imports required by the selected inputs and compare the files with the SHA-256 values in `analysis/manifest.json`. An unavailable package, a directory passed as a file or a different input stops the reference run before model fitting. A hash mismatch can reflect a change in metadata alone. Check the source and use the individual scripts to investigate other versions. Matching files still have to pass the numerical checks.

## Single steps

Every check that `verify.py` runs can be run on its own. None of these commands writes a file.

```bash
python3 scripts/validate_data.py              # schema and 23 conditions of consistency; --table prints every outcome
python3 scripts/check_hand_cases.py           # outcomes, requirements and small models against expectations set by hand
python3 scripts/conclusion_rules.py --check   # the verdicts of the small models, derived again with exact arithmetic
python3 scripts/build_trace.py --check        # the map from evidence records to data, code and tests is current
python3 scripts/check_links.py                # links between files, and addresses of application states; --external also fetches web addresses
python3 evaluation/check_tasks.py             # the evaluation set and its scorer
python3 exports/orkg/check_export.py          # the RDF export
python3 extraction/pipeline.py selftest       # the extraction pipeline, with constructed data
node --test tests/unit/*.test.mjs                       # unit tests of rules and calculations
python3 analysis/kizuka_tree_check.py         # one analysis; prints to the terminal
```

Analyses that write a file of key numbers take the target as an option
(`--values=<file outside the repository>`); without it they only print.

## Look at the application locally

```bash
python3 -m http.server 8000        # then open http://localhost:8000/
node tests/serve.mjs               # the same under a subdirectory, as GitHub Pages serves a project site: http://127.0.0.1:4173/pages-subdirectory/
```

Opening `index.html` directly from a folder does not work, because browsers do not let a page read
a data file that way; the page says so if it happens.

## Changing the repository (not part of verification)

After a deliberate change to the data or to an analysis, the derived files and references are
rewritten with the commands below. They **do** write into the repository and are therefore kept
apart from everything above.

```bash
python3 scripts/export_tables.py              # the CSV tables and data/combinations.json from data/evidence.json
python3 scripts/conclusion_rules.py --write   # the stored verdict tables of the small models
python3 scripts/build_trace.py                # data/trace.json
python3 scripts/review_priorities.py          # data/review_priorities.json
python3 exports/orkg/export.py                # the RDF export
python3 evaluation/check_tasks.py --write     # the example files of the evaluation set
```

A reference output of an analysis is replaced by running the command recorded for it in
`analysis/manifest.json` and storing what it prints.

## What was run, and where

The stored outputs are reference results. Use the report from your own run for the pass, failure and skip status. A run without the original workbook or figure cannot check those inputs. The versions below distinguish the original R environment from the environment used for additional checks.

## Versions used

| Purpose | Requirement | Version used here |
|---|---|---|
| Viewing the application | a current browser with JavaScript | Chromium 158 and 159, Firefox 155, WebKit 26.6 (headless) |
| `scripts/`, `analysis/*.py`, `evaluation/`, `exports/`, `extraction/` | Python 3.9 or later for the baseline checks, standard library except as listed below | Python 3.12.16 and 3.13.18 |
| Unit tests | Node.js 20 or later | Node.js 24.24.0 and 22.24.0 |
| Browser tests | `@playwright/test`, `@axe-core/playwright` | Playwright 1.63.0 and axe integration 4.14.1 (pinned in `tests/package-lock.json`) |
| `analysis/*.R` | R 4.4 or later with `dplyr`, `tidyr`, `glmmTMB`, `lme4`, `lmerTest`, `car`, `marginaleffects` | R 4.5.3, reference versions in `analysis/r-packages.csv` |
| `scripts/check_hi_knowledge_workbook.py` | `openpyxl` | 3.1.5 |
| Original figure with `analysis/kizuka_tree_switches.py --figure` | `Pillow` with Python 3.11 or later for this version | 13.0.0 |
| Optional second reading of the RDF export | `rdflib` | 7.1.4 |

Where a row names two versions, the second is the one of the last complete verification before this release.

### Release checks

Run `python3 scripts/check_before_publishing.py` and `python3 tests/publication.py` on a clean copy before installing optional dependencies. See [testing](testing.md). The release inventory is a record of reviewed bytes. After a substantive change repeat the content and rights review before making a new inventory. Rebuilding the scientific tables or graph does not rewrite it.

The verification environment also used R 4.5.3, with ggplot2 4.0.5, lme4 2.1-0, Matrix 1.7-6, S7 1.0.1, survival 3.8-12 and vctrs 0.7.4 differing from the reference. Reproduction compares outputs using the tolerances in the manifest. A package version alone cannot establish equivalence.
