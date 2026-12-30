# How to challenge a result

Start with [reproduction](reproduce.md). Save new outputs outside this directory. The [invariants](invariants.md) describe scientific constraints that survive changes in presentation. The distribution check reads the complete clean tree, including generated files that the reproduction check treats as local caches. Test success cannot establish that an article was interpreted correctly.

The extraction self-test and the fourth-study and metamorphic tests keep their synthetic
fixtures in fresh directories under the system temporary directory. Look for the prefixes
`extraction-sources-`, `extraction-runs-`, `fourth-study-` and `metamorphic-`.
Set `TMPDIR` to a separate existing directory on Linux to collect these files for inspection.
They are outside the distribution.

## Layers

1. Validate the schema and conditions C1–C23. Compare the decisions in Python and JavaScript for 648 settings. The 54 requirement combinations repeat under alternative rules and readings. Six browser tests cover the full sequence in groups of 108. Each later group repeats the preceding endpoint so that all transitions are checked. When no result remains, the tests also verify the exact set missing one requirement.
2. Check independent examples in [hand cases](../tests/domain/hand_cases.json), exact arithmetic, derived tables, priorities and the trace. Unit tests cover agreement, edits, additional models, the two engines, a [synthetic fourth study](../tests/fourth-study/synthetic.mjs), transformations and review. A constructed study is test input only.
3. Recompute the [evaluation](../evaluation/README.md), [extraction](../extraction/README.md) and [semantic export](../exports/orkg/README.md). Stored responses are preserved. Recomputing a score does not repeat the model calls or supply an independent reference coder.
4. Run the scripts in [the manifest](../analysis/manifest.json) against the archive and optional external inputs. Check counts independently, fit models and compare diagnostics and resampling results at the recorded tolerances. The extra endpoint check rejects substitutions between reported and recalculated counts.
5. Exercise the site in Chromium, Firefox and WebKit with the project hosted below a path prefix. [Measured paths](measurements.md) complement the interaction tests.

## Browser specifications

| Specification in [tests/specs](../tests/specs/) | What can go wrong |
|---|---|
| 01 | Entry screen loses a study or the first interaction |
| 02 | Selection, counts or comparison of settings disagree |
| 03 | The detail sheet loses its source, focus or address |
| 04 | A chart, table or accessible count changes meaning |
| 05 | A contrast or model gives the wrong comparison |
| 06 | The method, evidence base or source trail becomes inaccessible |
| 07 | A keyboard action loses focus or traps the reader |
| 08 | Narrow, wide or zoomed content overflows |
| 09 | Missing resources, hostile markup, deep links, simulated Pages paths or history break |
| 10 | Automated axe checks, landmarks or heading order fail |
| 11 | A changed setting or deeper calculation gives the wrong answer |
| 12 | An irrelevant change alters a conclusion |
| 13 | Short answers and records of scale diverge from their inputs |
| 14 | A synthetic study breaks assumptions about the three studies |
| 15 | Source credits, disclosure, the implementation trace or flood denominators disappear |

## Loading the page from a link

A linked view can request a file just before the background preload does. The browser tests hold that file while the other two finish and check that the view opens with one request. They cover the models, the workbook counts and the evidence trace. [Loading tests](../tests/unit/loading.test.mjs) also check that independent files can finish out of order, that a failed request can be retried and that an incomplete model index never becomes visible.

## Copying a link twice

Specification 02 keeps the check for an ordinary copy. A second test controls the order of browser replies and advances the feedback timer. A late reply must not replace the current button or the manual fallback, and repeated confirmations must restore the original label.

## Confirming a seeded browser defect

The mutation runner reads the browser's structured results. It requires an assertion failure and checks that the same file, line and case title pass in the unchanged copy. A test timeout, an interruption, a browser crash or a failed control stops the run without credit. A failed expectation after waiting for a particular value is distinct from exhausting the test's overall time budget. Inspect the failed assertion to assess whether it actually concerns the seeded change.

A configured stop can leave queued tests without a result. The checker requires the explicit stop notice, a single worker, matching case metadata and matching totals. An unstarted case may carry only the annotations that its test file declares. It gives no credit for unstarted cases. The focus check first tries closing the detail view after moving to another prediction. This distinguishes the intended return target from the control that originally opened the view.

With `--focused` the most relevant existing case runs first for each interface change. If it passes, the runner still tries the original files. The browser uses one worker and the normal time limits. Leave the results outside the repository.

## Fast changes to the address

Specification 02 still checks all 648 selections and the transitions between batches. Four further cases check repeated reads, a burst followed by an immediate copy, a newly followed link and a slider followed by Back and Forward. They exercise the browser history itself. The controls for a late reply from the clipboard remain separate.

Reading a correct link makes no replacement. For rapid changes within one view, the page keeps the latest replacement and briefly delays writing it after 50 history updates within ten seconds. The selection and the copy button update immediately. A change of view completes the previous entry first. This limits unnecessary writes on browsers with a rate limit. It does not guarantee that any number of separate navigations will be accepted.

## Concurrent reviews

The storage checks also simulate denied reads, writes and removals during a lock. All three require a visible warning, preservation of the saved data and access to the temporary copy. An uncaught exception fails the test even if the warning is present.

Specification 06 opens two tabs in the same browser profile. A stale copy must never replace a newer rating, restore a cleared entry, erase an update or undo it by changing the export type. The original tab can still export its own copy. A device update takes a short exclusive Web Lock and checks that the saved entry still matches the last one read or written by this tab. An unavailable lock or a changed entry leaves this copy temporary. Temporary reviews do not read device storage.

## Seeded defects

Run after installing the browser tests. Use fresh destinations and allow space for retained working copies.

    python3 tests/mutation/run.py --browser --focused --results ../mutation-results.json
    python3 tests/publication.py
    python3 scripts/check_before_publishing.py

[The 38 changes](../tests/mutation/mutations.json) cover rules, data, calculations, evaluation, exports, extraction and interface behaviour. The unchanged copy must pass quick verification. Focused mode tries the most relevant check first. A surviving mutation still runs the remaining checks. Each change uses its own copy. A skipped mutation, infrastructure failure or survivor requires investigation. Compare the named failure with the intended defect. File fingerprints are deliberately kept outside the scientific mutation suite so they cannot mask a weak rule test.

The publication suite works on isolated copies, including missing permissions, altered provenance, hidden metadata, unreviewed sources and cross-format inconsistencies. The checks also cover encoded paths and the treatment of the missing flood comparison in the README, source data and semantic export. The inventory binds the edited distribution to the reviewed files. It does not grant permission to use them. A different byte sequence requires a new review. The inventory cannot authenticate itself without an independent digest of the archive.

Regenerate screenshots with a new output directory, for example by running `node tests/screenshots.mjs ../new-screens`. Add `--check` after the output directory to compare every fresh PNG with the stored files, including missing or extra images. Use the same Chromium build, fonts and operating system. The stored files were made with the Chromium that Playwright 1.63.0 installs (159.0.8154.112), headless on Linux. A byte difference calls for inspection as rendering may vary between platforms. The check leaves both sets intact. The script refuses to reuse an existing directory. Review each image and its metadata before release.

## Limits

Local routing and automatic accessibility rules do not measure performance on a live host, actual assistive technology or human understanding. No sighted or blind user trial is claimed. Checks of external addresses can encounter access restrictions. Compare the record, version and content, not just HTTP status.

### Source and input checks

The publication checks cover the source of the ecology templates, the scope of the graph licences, the link between the abstract-only verdict and its source, and the settings of three free-text fields. Search text, optional notes and file labels request that the browser disable completion, spelling checks and automatic correction. These preferences cannot control extensions or the keyboard on a particular device.
