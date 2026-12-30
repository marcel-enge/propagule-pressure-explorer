#!/usr/bin/env python3
"""Seed one defect at a time into a copy of the repository and record which check notices it.

    python3 tests/mutation/run.py                    every defect of mutations.json, checks of level 'quick'
    python3 tests/mutation/run.py --browser          defects of the interface are also tried against the browser tests (Chromium)
    python3 tests/mutation/run.py --only R01,D02     selected defects
    python3 tests/mutation/run.py --results FILE     write the result as JSON (default: print only)

For every defect the repository is copied to a temporary folder, the defect is applied there, and
`scripts/verify.py quick --fail-fast` is run on the copy. If that passes and --browser is given,
the browser tests named for the defect are run with `--max-failures=1`. The repository itself is
never changed. Before any defect is tried, the unchanged copy has to pass, otherwise the run stops.

A defect that no check notices ("survived") is a gap in the tests. The stored result of the last
run can be written to a fresh path with --results. Copies are retained in the temporary directory.
A browser hit requires an assertion failure and a passing unchanged control for that case.
The focused mode changes the order of the fail-fast checks, retaining every fallback check.

Needs Python 3.9+, Node.js 20+; for --browser the installed browser tests (cd tests && npm ci &&
npx playwright install chromium).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SKIP = shutil.ignore_patterns("node_modules", "test-results", "__pycache__", ".git", "playwright-report")


def set_path(data, path: str, value) -> None:
    """Set a value at a path such as predictions[id=D-E2].findings[id=D-E2.2].classification.uncertainty.value."""
    steps = re.findall(r"[^.\[\]]+(?:\[[^\]]+\])*", path)
    current = data
    for position, step in enumerate(steps):
        name, selectors = re.match(r"([^\[]+)((?:\[[^\]]+\])*)", step).groups()
        chosen = re.findall(r"\[([^\]]+)\]", selectors)
        last = position == len(steps) - 1
        if last and not chosen:
            if name not in current:
                raise KeyError(path)
            current[name] = value
            return
        current = current[name]
        for index, selector in enumerate(chosen):
            final = last and index == len(chosen) - 1
            if "=" in selector:
                field, wanted = selector.split("=", 1)
                current = next(entry for entry in current if str(entry.get(field)) == wanted)
            elif final:
                current[int(selector)] = value
                return
            else:
                current = current[int(selector)]


def apply(mutation: dict, copy: Path) -> None:
    target = copy / mutation["file"]
    text = target.read_text(encoding="utf-8")
    if "find" in mutation:
        if text.count(mutation["find"]) != 1:
            raise ValueError(f"{mutation['id']}: the text to change occurs {text.count(mutation['find'])} times in {mutation['file']}, not once")
        if mutation["find"] == mutation["replace"]:
            raise ValueError(f"{mutation['id']}: the replacement equals the text it replaces, so the defect changes nothing")
        target.write_text(text.replace(mutation["find"], mutation["replace"]), encoding="utf-8")
    else:
        data = json.loads(text)
        before = json.dumps(data, sort_keys=True)
        set_path(data, mutation["set"]["path"], mutation["set"]["value"])
        if json.dumps(data, sort_keys=True) == before:                # a 'defect' that changes nothing would survive every test
            raise ValueError(f"{mutation['id']}: {mutation['file']} already holds this value, so the defect changes nothing")
        target.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def quick(copy: Path, out: Path, selected=None) -> tuple[bool, str]:
    """Run the quick checks on a copy. Returns (noticed, name of the first check that failed)."""
    done = subprocess.run([sys.executable, "scripts/verify.py", "quick", "--fail-fast", "--out", str(out)] + (["--only", selected] if selected else []), cwd=copy, capture_output=True, text=True,
                          env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"})
    if done.returncode == 0:
        return False, ""
    report = out / "verify-report.json"
    if report.exists():
        failed = [result["id"] for result in json.loads(report.read_text(encoding="utf-8"))["results"] if result["status"] == "failed"]
        if len(failed) != 1:
            raise RuntimeError("No unique failing check in the verification report")
        return True, failed[0]
    raise RuntimeError("No verification report: " + (done.stdout + done.stderr)[-600:])


# Run the closest existing assertion first in focused mode. The full file set
# remains the fallback if the selected test cannot distinguish the two copies.
FIRST = {
    "U01": ("09-", "Back and Forward walk through the views"),
    "U02": ("03-", "Previous and Next walk through all predictions"),
    "U03": ("02-", "the reset button returns to every evidence record"),
    "U04": ("05-", "every small model: the verdicts shown"),
    "U05": ("10-", "landmarks, the live region"),
    "U06": ("13-", "every link of the list arrives"),
    "U07": ("01-", "the two last-survey records open"),
    "U08": ("01-", "direct links follow the joint filters"),
}


# A case that a configured stop left unstarted still carries the annotations declared in its test file.
DECLARED_ANNOTATIONS = {"provokes-errors", "stand-in-address"}


def declared_only(annotations) -> bool:
    return isinstance(annotations, list) and all(
        isinstance(note, dict) and note.get("type") in DECLARED_ANNOTATIONS for note in annotations)


def read_browser(report: dict, returncode: int) -> list:
    """Only an assertion failure can count. A timeout is inconclusive, even if the command failed."""
    # Playwright also announces a configured fail-fast stop as a global
    # message. Accept only that exact notice. The assertion, matched case
    # and unchanged control are still mandatory.
    errors = report.get("errors", [])
    stop_notice = (
        returncode == 1 and report.get("config", {}).get("maxFailures") == 1
        and len(errors) == 1 and set(errors[0]) == {"message"}
        and re.sub(r"\x1b\[[0-9;]*m", "", errors[0]["message"])
        == "Testing stopped early after 1 maximum allowed failures."
    )
    if returncode not in (0, 1) or (errors and not stop_notice) or not report.get("suites"):
        raise RuntimeError("Browser infrastructure failed or produced no test cases")

    def cases(suites):
        for suite in suites:
            yield from cases(suite.get("suites", []))
            for spec in suite.get("specs", []):
                for test in spec["tests"]:
                    yield spec, test

    runs = []
    failures = 0
    queued = 0
    seen = set()
    for spec, test in cases(report["suites"]):
        key = (spec["file"], spec["line"], spec["title"])
        if key in seen or test["expectedStatus"] != "passed" or test["projectName"] != "chromium":
            raise RuntimeError("Repeated case or unexpected browser configuration")
        seen.add(key)
        # With one worker a configured stop can leave later cases unstarted.
        # Require explicit queue metadata. Never count them as observations.
        if (stop_notice and test.get("status") == "skipped" and test["results"] == []
                and test.get("projectId") == "chromium" and declared_only(test.get("annotations"))
                and not test.get("error") and not test.get("errors")):
            queued += 1
            continue
        if len(test["results"]) != 1:
            raise RuntimeError("Missing or repeated browser result")
        result = test["results"][0]
        status = result["status"]
        if "status" in test and test["status"] != {"passed": "expected", "failed": "unexpected"}.get(status):
            raise RuntimeError("Inconsistent browser case status")
        if status == "failed":
            error = result.get("error", {})
            message = re.sub(r"\x1b\[[0-9;]*m", "", error.get("message", ""))
            if (not re.search(r"\bexpect(?:\.poll)?\(", message)
                    or re.search(r"Test timeout|Test ended|browser has been closed|Target (?:closed|crashed)|page crashed", message, re.I)
                    or len(result.get("errors", [])) != 1):
                raise RuntimeError("Failure without a single clear assertion in " + spec["title"])
            failures += 1
        elif status != "passed" or result.get("error") or result.get("errors"):
            raise RuntimeError(f"Inconclusive browser result ({status}) for {spec['title']}")
        runs.append((spec["file"], spec["line"], spec["title"], status))
    if not runs or failures != returncode or len(set(r[:3] for r in runs)) != len(runs):
        raise RuntimeError("Inconsistent browser report")
    stats = report.get("stats")
    if queued and (not stats or report["config"].get("workers") != 1):
        raise RuntimeError("Missing summary or unexpected number of workers")
    if stats is not None:
        totals = (len(runs) - failures, failures, queued, 0)
        if tuple(stats.get(k) for k in ("expected", "unexpected", "skipped", "flaky")) != totals:
            raise RuntimeError("Browser totals do not match the individual cases")
    return runs


def run_cases(folder: Path, selectors: list[str], port: str) -> list:
    modules = folder / "tests" / "node_modules"
    if not modules.exists():
        modules.symlink_to(ROOT / "tests" / "node_modules")
    output = Path(tempfile.mkdtemp(prefix="case-", dir=folder.parent)) / "results"
    done = subprocess.run(["npx", "playwright", "test", *selectors, "--project=chromium", "--max-failures=1",
                           "--workers=1", "--reporter=json", f"--output={output}"],
                          cwd=folder / "tests", capture_output=True, text=True, env={**os.environ, "TEST_PORT": port})
    try:
        report = json.loads(done.stdout)
    except ValueError as exc:
        raise RuntimeError("No readable browser report") from exc
    return read_browser(report, done.returncode)


def browser(copy: Path, base: Path, mutation: dict, port: str, focused: bool) -> tuple[bool, str]:
    """Require the very same case to succeed on the unchanged copy."""
    specs = mutation.get("specs", [])
    attempts = [specs]
    if focused and mutation["id"] in FIRST:
        prefix, title = FIRST[mutation["id"]]
        source = next(s for s in specs if Path(s).name.startswith(prefix))
        attempts.insert(0, [source, "--grep", title])
    for selectors in attempts:
        for name, line, title, status in run_cases(copy, selectors, port):
            if status != "failed":
                continue
            control = run_cases(base, [name, "--grep", re.escape(title) + "$"], port)
            if control != [(name, line, title, "passed")]:
                raise RuntimeError("The unchanged browser control failed or did not match the changed test")
            return True, f"{name}:{line}: {title} (unchanged control passed)"
    return False, ""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--focused", action="store_true", help="try checks closest to the changed component first")
    parser.add_argument("--only", help="ids of the defects to try, separated by commas")
    parser.add_argument("--browser", action="store_true", help="also try the browser tests for defects of the interface")
    parser.add_argument("--port", default="4181", help="port of the test server for the browser tests")
    parser.add_argument("--results", help="write the result to this file")
    args = parser.parse_args()
    listed = json.loads((HERE / "mutations.json").read_text(encoding="utf-8"))["mutations"]
    wanted = set(args.only.split(",")) if args.only else None
    mutations = [mutation for mutation in listed if wanted is None or mutation["id"] in wanted]
    if not mutations or (wanted is not None and wanted != {m["id"] for m in mutations}):
        parser.error("Select existing defect identifiers")
    work = Path(tempfile.mkdtemp(prefix="mutation-"))
    started = time.time()

    base = work / "unchanged"
    shutil.copytree(ROOT, base, ignore=SKIP)
    noticed, where = quick(base, work / "out-unchanged")
    if noticed:
        print(f"The unchanged copy does not pass ({where}); no defect was tried.")
        return 2
    print(f"The unchanged copy passes the quick checks. Trying {len(mutations)} defects, one at a time.", flush=True)

    print("Working copies:", work, flush=True)
    results = []
    for mutation in mutations:
        copy = work / mutation["id"]
        shutil.copytree(ROOT, copy, ignore=SKIP)
        t0 = time.time()
        try:
            apply(mutation, copy)
        except (ValueError, KeyError, StopIteration, IndexError) as error:
            results.append({"id": mutation["id"], "level": mutation["level"], "what": mutation["what"], "status": "not applicable", "by": str(error), "seconds": 0})
            print(f"  [n/a ] {mutation['id']}  {mutation['what']}: {error}", flush=True)
            continue
        # In a fail-fast run only the order varies. Continue with the full
        # suite whenever directed checks do not detect a change.
        directed = {"assets/js/rules.js": "unit_engines", "scripts/evidence_rules.py": "hand_cases,data",
                    "assets/js/deeper.js": "unit_deeper", "evaluation/score.py": "evaluation_tasks",
                    "evaluation/tasks.json": "evaluation_tasks", "exports/orkg/export.py": "orkg_export",
                    "extraction/pipeline.py": "extraction_pipeline,extraction_runs"}
        selected = directed.get(mutation["file"], "data" if mutation["file"].startswith("data/") else None)
        noticed, where, stage = False, "", "quick checks"
        ui = args.browser and (mutation["level"] == "interface" or mutation.get("specs"))
        if args.focused and selected:
            noticed, where = quick(copy, work / ("focused-" + mutation["id"]), selected)
        if args.focused and ui and not noticed:
            noticed, where = browser(copy, base, mutation, args.port, args.focused)
            stage = "browser tests"
        if not noticed:
            noticed, where = quick(copy, work / ("out-" + mutation["id"]))
            stage = "quick checks"
        if not noticed and ui and not args.focused:
            noticed, where = browser(copy, base, mutation, args.port, args.focused)
            stage = "browser tests"
        status = "noticed" if noticed else "survived"
        results.append({"id": mutation["id"], "level": mutation["level"], "what": mutation["what"], "status": status,
                        "by": f"{stage}: {where}" if noticed else "", "seconds": round(time.time() - t0)})
        print(f"  [{'ok  ' if noticed else 'MISS'}] {mutation['id']}  {mutation['what']}" + (f"  <- {where}" if noticed else ""), flush=True)

    noticed_count = sum(result["status"] == "noticed" for result in results)
    survived = [result["id"] for result in results if result["status"] == "survived"]
    summary = {"schema": "seeded-defects-result/1.0", "tried": len(results), "noticed": noticed_count, "survived": survived,
               "notApplicable": [result["id"] for result in results if result["status"] == "not applicable"],
               "browserTests": bool(args.browser), "seconds": round(time.time() - started), "results": results}
    print(f"\n{noticed_count} of {len(results)} defects noticed" + (f"; survived: {', '.join(survived)}" if survived else "") + f". {summary['seconds']} s.")
    if args.results:
        Path(args.results).write_text(json.dumps(summary, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0 if not survived and not summary["notApplicable"] else 1


if __name__ == "__main__":
    sys.exit(main())
