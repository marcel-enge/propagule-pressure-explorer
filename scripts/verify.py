#!/usr/bin/env python3
"""Verify this repository at one of three levels, each with one command.

    python3 scripts/verify.py quick
        Data, rules and links, the checks set by hand, the unit tests, and every own analysis that needs no
        download, run again and compared with its stored output. Needs Python 3.9+ and Node.js 20+.

    python3 scripts/verify.py full
        Everything of 'quick', then the browser tests (interaction, layout, keyboard, accessibility) in three
        engines. Needs, once:  cd tests && npm ci && npx playwright install chromium firefox webkit
        --engine chromium runs one engine.

    python3 scripts/verify.py science --archive path/to/unzipped/archive [--workbook FILE] [--kizuka-figure FILE]
        Everything of 'quick', then the integrity of the archive of Armstrong et al., every analysis of it in R
        (models, sensitivity, bootstrap) compared with the stored outputs within stated tolerances; if the workbook
        of the Hi Knowledge network is given, its counts; if Figure 2 of Kizuka et al. is given as an image, the
        reading of that figure. Needs R with the packages of analysis/r-packages.csv.
        For both optional inputs use Python 3.11+ and scripts/requirements.txt.
        Selected inputs must match the source files recorded in analysis/manifest.json.
        --skip-long leaves out the bootstrap.

Options
    --out DIR         where new results and the report are written (default: a new temporary folder). It must lie
                      outside the repository.
    --report FILE     the machine-readable report (default: DIR/verify-report.json)
    --fail-fast       stop at the first check that fails
    --only ID[,ID]    run only the named checks (ids as printed)

The stored outputs in analysis/ and data/ are references. No check writes into the repository: new results go
to DIR, and the script compares a list of checksums of the repository before and after and fails if anything
changed. Exit status: 0 all checks passed, 1 a check failed, 2 a requirement is missing.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IGNORED = {"node_modules", "test-results", "__pycache__", ".git", "playwright-report"}
NUMBER = re.compile(r"[-+−]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?")
VERSION_LINE = re.compile(r"^(R \d|glmmTMB was built|Python \d)")
PATH_LINE = re.compile(r"^(Values|Counts|Resamples) written to ")     # names the folder of the run, which differs by design


# ----------------------------------------------------------------------------------------------------------------------
# Small tools
# ----------------------------------------------------------------------------------------------------------------------

def checksums() -> dict[str, str]:
    out = {}
    for path in sorted(ROOT.rglob("*")):
        relative = path.relative_to(ROOT)
        if path.is_file() and not IGNORED & set(relative.parts):
            out[str(relative)] = hashlib.sha256(path.read_bytes()).hexdigest()
    return out


def run(command: list[str], cwd: Path = ROOT, timeout: int = 3600, env: dict | None = None) -> tuple[int, str, str, float]:
    started = time.time()
    environment = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", **(env or {})}
    try:
        done = subprocess.run(command, cwd=cwd, capture_output=True, text=True, timeout=timeout, env=environment)
        return done.returncode, done.stdout, done.stderr, time.time() - started
    except FileNotFoundError:
        return 127, "", f"'{command[0]}' was not found", time.time() - started
    except subprocess.TimeoutExpired:
        return 124, "", f"no result after {timeout} seconds", time.time() - started


def version_of(program: str, argument: str = "--version") -> tuple[int, ...] | None:
    code, out, err, _ = run([program, argument], timeout=60)
    match = re.search(r"(\d+)\.(\d+)(?:\.(\d+))?", out + err)
    return tuple(int(part) for part in match.groups(default="0")) if code == 0 and match else None


def last_digit(text: str) -> float:
    """The value of one unit of the last printed digit of a number: 0.001 for '0.123', 1e-14 for '3.68e-12'."""
    mantissa, _, exponent = text.lower().replace("−", "-").partition("e")
    decimals = len(mantissa.split(".")[1]) if "." in mantissa else 0
    return 10.0 ** (int(exponent or 0) - decimals)


def compare_text(reference: str, new: str, tolerance: dict, ignore: list[str] | None = None) -> list[str]:
    """Differences between two outputs. Words must be equal; numbers may differ within the tolerance.

    Lines that name versions of R or its packages are compared separately: other versions are reported
    as a note, not as a difference of results."""
    problems: list[str] = []
    keep = lambda line: not VERSION_LINE.match(line) and not PATH_LINE.match(line.strip()) and not any(text in line for text in (ignore or []))   # noqa: E731
    old_lines = [line.rstrip() for line in reference.splitlines() if keep(line)]
    new_lines = [line.rstrip() for line in new.splitlines() if keep(line)]
    if len(old_lines) != len(new_lines):
        problems.append(f"{len(new_lines)} lines instead of {len(old_lines)}")
    for number, (old, fresh) in enumerate(zip(old_lines, new_lines), start=1):
        if old == fresh:
            continue
        old_words, new_words = NUMBER.sub("#", old), NUMBER.sub("#", fresh)
        if re.sub(r"\s+", " ", old_words) != re.sub(r"\s+", " ", new_words):
            problems.append(f"line {number}: wording differs\n      stored: {old.strip()[:160]}\n      new:    {fresh.strip()[:160]}")
            continue
        for a, b in zip(NUMBER.findall(old), NUMBER.findall(fresh)):
            x, y = float(a.replace("−", "-")), float(b.replace("−", "-"))
            # Results of numerical optimisation that agree within the tolerance can still print differently in the last
            # digit (0.12345 and 0.12355 print as 0.1234 and 0.1236). One unit of the last printed digit is therefore
            # allowed where the tolerance is not the one for plain arithmetic.
            allowed = max(tolerance["absolute"], tolerance["relative"] * max(abs(x), abs(y)), last_digit(a) if tolerance["relative"] > 1e-8 else 0.0)
            if abs(x - y) > allowed * (1 + 1e-9):
                problems.append(f"line {number}: {a} stored, {b} new\n      {old.strip()[:160]}")
                break
        if len(problems) >= 12:
            problems.append("(further differences not listed)")
            break
    return problems


def compare_values(reference: Path, new: Path, tolerance: dict) -> list[str]:
    """Differences between two files of key numbers (JSON, or CSV with the columns key and value)."""
    def flat(node, prefix=""):
        if isinstance(node, dict):
            for key, value in node.items():
                yield from flat(value, f"{prefix}{key}.")
        elif isinstance(node, list):
            for index, value in enumerate(node):
                yield from flat(value, f"{prefix}{index}.")
        else:
            yield prefix.rstrip("."), node

    def load(path: Path) -> dict:
        if path.suffix == ".json":
            return dict(flat(json.loads(path.read_text(encoding="utf-8"))))
        rows = [line.split(",", 1) for line in path.read_text(encoding="utf-8").splitlines()[1:] if line.strip()]
        return {key.strip('"'): value.strip().strip('"') for key, value in rows}

    old, fresh = load(reference), load(new)
    problems = [f"key '{key}' is missing in the new result" for key in old if key not in fresh] + [f"key '{key}' is new" for key in fresh if key not in old]
    for key in old:
        if key not in fresh:
            continue
        a, b = old[key], fresh[key]
        try:
            x, y = float(a), float(b)
        except (TypeError, ValueError):
            if a != b:
                problems.append(f"{key}: '{a}' stored, '{b}' new")
            continue
        if isinstance(a, bool) or isinstance(b, bool):
            if a != b:
                problems.append(f"{key}: {a} stored, {b} new")
        elif abs(x - y) > max(tolerance["absolute"], tolerance["relative"] * max(abs(x), abs(y))):
            problems.append(f"{key}: {a} stored, {b} new")
    return problems[:12]


# ----------------------------------------------------------------------------------------------------------------------
# The checks
# ----------------------------------------------------------------------------------------------------------------------

class Report:
    def __init__(self, level: str, out: Path, fail_fast: bool, only: set[str] | None):
        self.level, self.out, self.fail_fast, self.only = level, out, fail_fast, only
        self.results: list[dict] = []
        self.stopped = False

    def wanted(self, check_id: str) -> bool:
        return not self.stopped and (self.only is None or check_id in self.only)

    def add(self, check_id: str, title: str, status: str, seconds: float = 0.0, detail: str = "") -> None:
        self.results.append({"id": check_id, "title": title, "status": status, "seconds": round(seconds, 1), "detail": detail})
        mark = {"passed": "ok  ", "failed": "FAIL", "skipped": "skip", "note": "note"}[status]
        print(f"  [{mark}] {check_id:<38} {title}  ({seconds:.0f} s)" if seconds >= 1 else f"  [{mark}] {check_id:<38} {title}", flush=True)
        if detail and status != "passed":
            for line in detail.strip().splitlines()[:14]:
                print(f"           {line}")
        if status == "failed" and self.fail_fast:
            self.stopped = True

    def command(self, check_id: str, title: str, command: list[str], cwd: Path = ROOT, timeout: int = 3600, expect: str | None = None, env: dict | None = None) -> bool:
        if not self.wanted(check_id):
            return True
        code, out, err, seconds = run(command, cwd=cwd, timeout=timeout, env=env)
        (self.out / f"{check_id}.log").write_text(f"$ {' '.join(command)}\n\n{out}\n{err}", encoding="utf-8")
        passed = code == 0 and (expect is None or expect in out)
        detail = "" if passed else "\n".join(out.strip().splitlines()[-12:] + ([err.strip()[-600:]] if err.strip() else []))
        self.add(check_id, title, "passed" if passed else "failed", seconds, detail)
        return passed


def analysis(report: Report, entry: dict, tolerances: dict, places: dict[str, str]) -> None:
    check_id = entry["id"]
    if not report.wanted(check_id):
        return
    new_values = report.out / "analysis" / Path(entry["values"]).name if entry.get("values") else None
    absent = [name for name in (entry.get("output"), entry.get("values")) if name and not (ROOT / name).exists()]
    if absent:
        report.add(check_id, entry["about"], "failed", detail="the stored reference is missing: " + ", ".join(absent))
        return
    command = [part.format(archive=places.get("archive", ""), workbook=places.get("workbook", ""), figure=places.get("kizuka-figure", ""), values=new_values) for part in entry["run"]]
    if command[0] == "python3":
        command[0] = sys.executable
    code, out, err, seconds = run(command, timeout=max(600, entry.get("seconds", 10) * 12))
    new_output = report.out / "analysis" / Path(entry["output"]).name if entry.get("output") else None
    if new_output:
        new_output.write_text(out, encoding="utf-8")
    if code != 0:
        report.add(check_id, entry["about"], "failed", seconds, f"the script stopped with status {code}\n{err.strip()[-800:]}")
        return
    if entry.get("expect"):
        report.add(check_id, entry["about"], "passed" if entry["expect"] in out else "failed", seconds, "" if entry["expect"] in out else f"expected to read '{entry['expect']}'\n{out.strip()[-400:]}")
        return
    tolerance = tolerances[entry["tolerance"]]
    problems = compare_text((ROOT / entry["output"]).read_text(encoding="utf-8"), out, tolerance, entry.get("ignoreLines"))
    if new_values is not None:
        problems += [f"{Path(entry['values']).name}: {problem}" for problem in compare_values(ROOT / entry["values"], new_values, tolerance)]
    versions_old = [line for line in (ROOT / entry["output"]).read_text(encoding="utf-8").splitlines() if VERSION_LINE.match(line)]
    versions_new = [line for line in out.splitlines() if VERSION_LINE.match(line)]
    detail = "\n".join(problems)
    if not problems and versions_old != versions_new:
        detail = "same results with other versions: " + "; ".join(versions_new)[:200]
    report.add(check_id, f"{entry['about']} (new run equals the stored output within '{entry['tolerance']}')", "failed" if problems else "passed", seconds, detail)
    if not problems and versions_old != versions_new:
        print(f"           note: {detail}")


def main() -> int:
    arguments = sys.argv[1:]
    if not arguments or arguments[0] not in ("quick", "full", "science") or "--help" in arguments or "-h" in arguments:
        print(__doc__)
        return 0 if ("--help" in arguments or "-h" in arguments) else 2
    level = arguments[0]

    def option(name: str, default: str | None = None) -> str | None:
        for index, argument in enumerate(arguments):
            if argument == name and index + 1 < len(arguments):
                return arguments[index + 1]
            if argument.startswith(name + "="):
                return argument.split("=", 1)[1]
        return default

    out = Path(option("--out") or tempfile.mkdtemp(prefix="verify-")).resolve()
    if out == ROOT or ROOT in out.parents:
        print(f"--out must lie outside the repository, so that no check can write into it: {out}")
        return 2
    (out / "analysis").mkdir(parents=True, exist_ok=True)
    selected = option("--only")
    only = {item.strip() for item in selected.split(",")} if selected is not None else None
    if (only is None and "--only" in arguments) or (only is not None and any(not name or name.startswith("-") for name in only)):
        print("--only needs one or more check IDs separated by commas.")
        return 2
    report = Report(level, out, "--fail-fast" in arguments, only)
    manifest = json.loads((ROOT / "analysis" / "manifest.json").read_text(encoding="utf-8"))
    places: dict[str, str] = {}

    # ---- requirements ----------------------------------------------------------------------------------------------------
    missing: list[str] = []
    if sys.version_info < (3, 9):
        missing.append(f"Python 3.9 or later is needed; this is {sys.version.split()[0]}.")
    node = version_of("node")
    if node is None or node < (20, 0, 0):
        missing.append(f"Node.js 20 or later is needed for the unit tests ('node --test'); found {'none' if node is None else '.'.join(map(str, node))}. See https://nodejs.org/.")
    if level == "full" and not (ROOT / "tests" / "node_modules" / "@playwright" / "test").exists():
        missing.append("The browser tests are not installed. Run once:  cd tests && npm ci && npx playwright install chromium firefox webkit")
    if level == "science":
        archive = option("--archive") or os.environ.get("ARMSTRONG_ARCHIVE")
        if not archive or not (Path(archive) / "Rockpool_Prop_Press.csv").is_file():
            missing.append(f"--archive must name the unzipped archive of Armstrong et al. (the folder with Rockpool_Prop_Press.csv). Download: {manifest['inputs']['archive']['url']}")
        else:
            places["archive"] = str(Path(archive).resolve())
        rscript = version_of("Rscript")
        if rscript is None or rscript < (4, 4, 0):
            missing.append(f"R 4.4 or later is needed (Rscript); found {'none' if rscript is None else '.'.join(map(str, rscript))}. Packages: analysis/r-packages.csv.")
        # Check both optional inputs before spending time on the bootstrap.
        # Probe the same interpreter used to run the analysis scripts.
        for name, check_id, package, probe in (
            ("workbook", "hi_knowledge_workbook", "openpyxl", "from openpyxl import load_workbook"),
            ("kizuka-figure", "kizuka_figure_reading", "Pillow", "from PIL import Image"),
        ):
            flag = f"--{name}"
            given = option(flag)
            if given is None and flag not in arguments:
                continue
            if not given or given.startswith("--") or not Path(given).is_file():
                missing.append(f"{flag} needs a readable file.")
                continue
            source = Path(given).resolve()
            places[name] = str(source)
            if not report.wanted(check_id):
                continue
            try:
                digest = hashlib.sha256(source.read_bytes()).hexdigest()
            except OSError:
                missing.append(f"{flag} could not be read.")
                continue
            if digest != manifest["inputs"][name]["sha256"]:
                missing.append(f"{flag}: SHA-256 differs from analysis/manifest.json. Check the source version.")
            code, _, _, _ = run([sys.executable, "-c", probe], timeout=30)
            if code != 0:
                missing.append(f"{flag} requires a working {package} installation. See scripts/requirements.txt and docs/reproduce.md.")
    if missing:
        print("Cannot start:")
        for line in missing:
            print(f"  - {line}")
        return 2

    print(f"Level: {level}. New results and logs: {out}")
    before = checksums()
    started = time.time()
    python = sys.executable

    # ---- quick -----------------------------------------------------------------------------------------------------------
    print("Data, rules and references")
    report.command("data", "the evidence file against its schema and 23 conditions of consistency", [python, "scripts/validate_data.py"], expect="OK:")
    report.command("hand_cases", "outcomes, requirements and small models against expectations set by hand", [python, "scripts/check_hand_cases.py"], expect="OK:")
    report.command("small_models", "the verdicts of the small models, derived again with exact arithmetic", [python, "scripts/conclusion_rules.py", "--check"], expect="OK:")
    report.command("trace", "the map from statements to data, code and tests is current", [python, "scripts/build_trace.py", "--check"])
    report.command("review_priorities", "the list of what a second reader should check first is current", [python, "scripts/review_priorities.py", "--check"])
    report.command("links", "links to files of the repository and addresses of application states", [python, "scripts/check_links.py"], expect="OK:")
    report.command("evaluation_tasks", "the tasks of the evaluation set and their scorer", [python, "evaluation/check_tasks.py"], expect="OK:")
    report.command("orkg_export", "the RDF export: current, true to the templates, readable back", [python, "exports/orkg/check_export.py"], expect="OK:")
    report.command("extraction_pipeline", "the extraction pipeline, tested with constructed data", [python, "extraction/pipeline.py", "selftest"], expect="OK:")
    report.command("extraction_runs", "the stored extraction runs: scores, reports and the judges' results, computed again", [python, "extraction/pipeline.py", "check"], expect="OK:")
    print("Own analyses that need no download: run again, compared with the stored outputs")
    for entry in manifest["analyses"]:
        if entry["level"] == "quick":
            analysis(report, entry, manifest["tolerances"], places)
    print("Unit tests of the rules and calculations of the application")
    for name in sorted(path.name for path in (ROOT / "tests" / "unit").glob("*.test.mjs")):
        report.command(f"unit_{name.split('.')[0]}", f"tests/unit/{name}", ["node", "--test", f"tests/unit/{name}"], timeout=900)

    # ---- full ------------------------------------------------------------------------------------------------------------
    if level == "full":
        print("Browser tests: interaction, layout, keyboard, accessibility")
        engines = [option("--engine")] if option("--engine") else ["chromium", "firefox", "webkit"]
        for engine in engines:
            report.command(f"browser_{engine}", f"all browser tests in {engine}",
                           ["npx", "playwright", "test", f"--project={engine}", f"--output={out / ('test-results-' + engine)}", "--reporter=line"],
                           cwd=ROOT / "tests", timeout=5400, env={"TEST_PORT": option("--port", "4179")})

    # ---- science ---------------------------------------------------------------------------------------------------------
    if level == "science":
        print("Integrity of the archive")
        for name, expected in manifest["inputs"]["archive"]["files"].items():
            path = Path(places["archive"]) / name
            actual = hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None
            if report.wanted(f"archive_{name}"):
                report.add(f"archive_{name}", f"{name} is the file the stored outputs were computed from (SHA-256)", "passed" if actual == expected["sha256"] else "failed",
                           detail="" if actual == expected["sha256"] else f"expected {expected['sha256']}\nfound    {actual}\nThe archive may be another version; results can differ for that reason alone.")
        print("Analyses of the archive in R and Python: run again, compared with the stored outputs")
        code, r_out, r_err, _ = run(["Rscript", "analysis/check_r_environment.R"], timeout=300)
        if report.wanted("r_packages"):
            report.add("r_packages", "the R packages of analysis/r-packages.csv are installed", "passed" if code == 0 else "failed", detail=(r_out + r_err).strip()[-900:])
            if code == 0 and "differs" in r_out:
                print("           note: " + "; ".join(line.strip() for line in r_out.splitlines() if "differs" in line)[:300])
        for entry in manifest["analyses"] + manifest["extraChecks"]:
            if entry["level"] != "science":
                continue
            if entry.get("long") and "--skip-long" in arguments:
                if report.wanted(entry["id"]):
                    report.add(entry["id"], entry["about"], "skipped", detail="left out with --skip-long")
                continue
            if "workbook" in entry["needs"] and "workbook" not in places:
                if report.wanted(entry["id"]):
                    report.add(entry["id"], entry["about"], "skipped", detail="no --workbook given; the workbook is not redistributed with this repository")
                continue
            if "kizuka-figure" in entry["needs"] and "kizuka-figure" not in places:
                if report.wanted(entry["id"]):
                    report.add(entry["id"], entry["about"], "skipped", detail="no --kizuka-figure given (Figure 2 of Kizuka et al. as the large PNG of the publisher)")
                continue
            analysis(report, entry, manifest["tolerances"], places)

    # ---- nothing in the repository was changed -----------------------------------------------------------------------------
    after = checksums()
    changed = sorted(name for name in set(before) | set(after) if before.get(name) != after.get(name))
    report.add("repository_untouched", "no check wrote into the repository", "failed" if changed else "passed", detail="changed: " + ", ".join(changed[:20]))

    # A clean working tree alone cannot establish that the requested checks ran.
    if only is not None and not report.stopped:
        absent = only.difference(item["id"] for item in report.results)
        if absent:
            report.add("requested_checks", "all requested IDs are available at this level", "failed",
                       detail="No check at this level for: " + ", ".join(sorted(absent)))
    failed = [result for result in report.results if result["status"] == "failed"]
    skipped = [result for result in report.results if result["status"] == "skipped"]
    summary = {"level": level, "passed": sum(result["status"] == "passed" for result in report.results), "failed": len(failed), "skipped": len(skipped),
               "seconds": round(time.time() - started), "python": sys.version.split()[0], "node": ".".join(map(str, node)), "stoppedEarly": report.stopped,
               "results": report.results}
    report_file = Path(option("--report") or out / "verify-report.json").resolve()
    if report_file == ROOT or ROOT in report_file.parents:
        print("--report must lie outside the repository; the report was not written.")
    else:
        report_file.write_text(json.dumps(summary, indent=1) + "\n", encoding="utf-8")
    print(f"\n{summary['passed']} passed, {len(failed)} failed, {len(skipped)} skipped, in {summary['seconds']} s."
          + (" Stopped at the first failure." if report.stopped else "") + f" Report: {report_file}")
    if skipped:
        print("Skipped: " + "; ".join(f"{result['id']} ({result['detail']})" for result in skipped))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
