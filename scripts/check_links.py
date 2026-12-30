#!/usr/bin/env python3
"""Check that links inside the repository lead somewhere.

    python3 scripts/check_links.py              every link to a file of this repository, and every address of a state
                                                of the application that the README or the documents give
    python3 scripts/check_links.py --external   in addition, request every external address once (needs a network)

What is checked without a network
  1. Markdown files (README.md, docs/*.md and the other *.md files): the target of every link and image
     that is not an external address exists in the repository.
  2. Addresses of application states ('#view=...', also behind the address of the hosted application): every
     key is one the application knows, and every value names something that exists (a view, a figure, an example,
     a prediction, an evidence record, an optional part).
  3. data/evidence.json: every reference to a file of this repository names a file that exists.
  4. The page shell and the scripts of the application: every data file and repository file they name exists.

The script reads; it never writes a file. Exit status 0 if nothing is broken, 1 otherwise.
"""
from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {"node_modules", "test-results", "__pycache__", ".git"}
LINK = re.compile(r"(?<!\\)!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
HTML_LINK = re.compile(r"""(?:href|src)\s*=\s*["']([^"']+)["']""")
STATE = re.compile(r"#(view=[^\s)\"'<>`]*)")


def markdown_files() -> list[Path]:
    return sorted(path for path in ROOT.rglob("*.md") if not SKIP_DIRS & set(path.relative_to(ROOT).parts))


def known_state() -> dict[str, set[str] | None]:
    """The keys of an address and, where they are a closed list, their values: read from the data files."""
    data = json.loads((ROOT / "data" / "evidence.json").read_text(encoding="utf-8"))
    conclusions = json.loads((ROOT / "data" / "conclusions.json").read_text(encoding="utf-8"))
    store = (ROOT / "assets" / "js" / "store.js").read_text(encoding="utf-8")

    def listed(name: str) -> set[str]:
        match = re.search(rf"export const {name} = \[([^\]]*)\]", store)
        return set(re.findall(r"'([^']+)'", match.group(1))) if match else set()

    findings = {finding["id"] for prediction in data["predictions"] for finding in prediction["findings"]}
    predictions = {prediction["id"] for prediction in data["predictions"]}
    models = {model["id"] for model in conclusions["models"]} | {entry["id"] for lens in conclusions["lenses"] for entry in lens.get("questions", [])}
    known: dict[str, set[str] | None] = {
        "view": {"overview", "explore", "compare", "numbers", "method"},
        "part": listed("PARTS") or {"H", "O", "C", "E", "X", "Q"},
        "lens": {lens["id"] for lens in conclusions["lenses"]},
        "model": models,
        "figure": {"design", "trees", "pools", "rates", "cover"},
        "more": listed("MORE"),
        "course": listed("COURSES"),
        "section": listed("SECTIONS"),
        "unit": listed("UNITS"),
        "test": predictions, "result": findings, "why": predictions | {study["id"] for study in data["studies"]},
        "rule": {rule["id"] for rule in data["assessment"]["rules"]},
        "reporting": {option["id"] for option in data["assessment"]["reporting"]["options"]},
        "pool": {str(pool["id"]) for pool in data["figures"]["armstrongPools"]["pools"]},
        "with": None, "pools": None, "by": None, "pin": None, "try": None,
    }
    for requirement in data["requirements"]:
        known[requirement["id"]] = {option["id"] for option in requirement["options"]}
    return known


def check_state(hash_text: str, known: dict[str, set[str] | None]) -> list[str]:
    problems = []
    for pair in hash_text.split("&"):
        if not pair:
            continue
        key, _, value = pair.partition("=")
        value = urllib.parse.unquote(value)
        if key not in known:
            problems.append(f"unknown key '{key}'")
        elif known[key] is not None and value not in known[key]:
            problems.append(f"'{key}={value}' names nothing that exists")
    return problems


def main() -> int:
    external = "--external" in sys.argv[1:]
    problems: list[str] = []
    seen_external: dict[str, str] = {}
    known = known_state()
    checked = {"files": 0, "states": 0, "external": 0}

    def local(source: Path, target: str) -> None:
        clean = target.split("#", 1)[0].split("?", 1)[0]
        if not clean:
            return
        path = (source.parent / urllib.parse.unquote(clean)).resolve()
        checked["files"] += 1
        if not path.exists():
            problems.append(f"{source.relative_to(ROOT)}: '{target}' does not exist")
        elif ROOT not in path.parents and path != ROOT:
            problems.append(f"{source.relative_to(ROOT)}: '{target}' leads out of the repository")

    # 1 and 2: Markdown
    for source in markdown_files():
        text = source.read_text(encoding="utf-8")
        text_without_code = re.sub(r"```.*?```", "", text, flags=re.S)
        for target in LINK.findall(text_without_code) + HTML_LINK.findall(text_without_code) + re.findall(r'<(https?://[^<>\s]+)>', text_without_code):
            if target.startswith(("http://", "https://")):
                seen_external.setdefault(target.split("#", 1)[0], str(source.relative_to(ROOT)))
            elif target.startswith(("mailto:", "#")):
                pass
            else:
                local(source, target)
        for hash_text in STATE.findall(text):
            checked["states"] += 1
            for problem in check_state(hash_text.rstrip(".,;"), known):
                problems.append(f"{source.relative_to(ROOT)}: address '#{hash_text}': {problem}")

    # 3: references of the evidence file to files of this repository
    data = json.loads((ROOT / "data" / "evidence.json").read_text(encoding="utf-8"))

    def walk(node, where="evidence.json"):
        if isinstance(node, dict):
            if node.get("doc") == "repository":
                for candidate in re.findall(r"(?:analysis|scripts|data|docs|tests)/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+", node.get("where", "") + " " + node.get("url", "")):
                    checked["files"] += 1
                    if not (ROOT / candidate).exists():
                        problems.append(f"data/evidence.json, {where}: the repository file '{candidate}' does not exist")
            for key in ("script", "output"):
                if isinstance(node.get(key), str) and "/" in node[key]:
                    checked["files"] += 1
                    if not (ROOT / node[key]).exists():
                        problems.append(f"data/evidence.json, {where}: '{node[key]}' does not exist")
            if isinstance(node.get("url"), str) and node["url"].startswith(("http://", "https://")):
                seen_external.setdefault(node["url"].split("#", 1)[0], "data/evidence.json")
            for key, value in node.items():
                walk(value, node.get("id", where) if isinstance(node.get("id"), str) else where)
        elif isinstance(node, list):
            for value in node:
                walk(value, where)

    walk(data)
    for name in ("deeper.json", "conclusions.json", "trace.json"):
        extra = json.loads((ROOT / "data" / name).read_text(encoding="utf-8"))
        for candidate in set(re.findall(r"\"((?:analysis|scripts|data|docs|tests|assets)/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)", json.dumps(extra))):
            checked["files"] += 1
            if not (ROOT / candidate).exists():
                problems.append(f"data/{name}: the repository file '{candidate}' does not exist")

    # 4: the page shell and the scripts of the application
    sources = [ROOT / "index.html", *sorted((ROOT / "assets" / "js").glob("*.js"))]
    for source in sources:
        text = source.read_text(encoding="utf-8")
        named = set(re.findall(r"""['"`]((?:data|docs|analysis|scripts|tests|assets)/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)['"`]""", text))
        for candidate in named:
            checked["files"] += 1
            if not (ROOT / candidate).exists():
                problems.append(f"{source.relative_to(ROOT)}: names '{candidate}', which does not exist")
        for hash_text in re.findall(r"""['"`]#(view=[A-Za-z0-9=&._-]+)['"`]""", text):
            checked["states"] += 1
            for problem in check_state(hash_text, known):
                problems.append(f"{source.relative_to(ROOT)}: address '#{hash_text}': {problem}")

    # external addresses
    if external:
        for address, source in sorted(seen_external.items()):
            if (address.startswith("https://marcel-enge.github.io/propagule-pressure-explorer/")
                or address.startswith("https://github.com/marcel-enge")):
                print(f"Own address, not requested (it shows the deployed state, not the state under check): {address}")
                continue
            checked["external"] += 1
            request = urllib.request.Request(address, method="GET", headers={"User-Agent": "link check of a research repository"})
            try:
                with urllib.request.urlopen(request, timeout=20) as response:
                    print(f"HTTP {response.status} {address}")
                    if response.status >= 400:
                        problems.append(f"{source}: {address} answered {response.status}")
            except urllib.error.HTTPError as error:
                # publishers often refuse automatic requests; that is reported, and it is not proof of a dead link
                problems.append(f"{address} answered {error.code} to an automatic request ({source})")
            except (urllib.error.URLError, TimeoutError, OSError) as error:
                problems.append(f"{source}: {address} could not be reached ({error})")

    if problems:
        print(f"{len(problems)} problem(s):")
        for problem in problems:
            print(f"  - {problem}")
        return 1
    print(f"OK: {checked['files']} references to files of the repository and {checked['states']} addresses of application states lead somewhere"
          + (f"; {checked['external']} external addresses answered" if external else f"; {len(seen_external)} external addresses not requested (use --external)") + ".")
    return 0


if __name__ == "__main__":
    sys.exit(main())
