#!/usr/bin/env python3
"""Check an unpacked, clean distribution before release. Python standard library.
Names and codes locate problems without printing the suspect content. Check each
flag against the source. Phrase fingerprints are a screening aid, not a licence
or a legal threshold. New files require review. The inventory is not self-authenticating.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import struct
import sys
import unicodedata
import zlib
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent

# Installed and generated folders cannot appear in the distribution.
SKIPPED_FOLDERS = {".git", "node_modules", "test-results", "playwright-report", "__pycache__"}
# The notes are assembled here so that this script does not find itself.
NOTES = {
    "PAGES-URL-" + "NOT-SET": "the address of the hosted application is not set",
    "AI-DISCLOSURE-" + "NOT-" + "FINAL": "the disclosure of AI tools is marked as not final",
    "LICENCE-" + "NOT-DECIDED": "no licence has been chosen",
}
# The methodology is meant to fit on one page. About 480 words of running text in six paragraphs fill
# one A4 page with 2.5 cm margins at 12 point and a line spacing of up to 1.3 (or at 11 point and 1.4);
# the section was checked that way when it was written.
METHODOLOGY_HEADING = "## Methodology"
METHODOLOGY_MAX_WORDS = 480

EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
PERSONAL_PATH = re.compile(
    r"(?:/ho"
    r"me/[^/\s\"']+|/Us"
    r"ers/[^/\s\"']+|/ro"
    r"ot/|[A-Za-z]:\\\\?Users\\\\?[^\\\s\"']+|One"
    r"Drive|Drop"
    r"box|iCl"
    r"oud)"
)
SECRET_PATTERN = re.compile(
    r"(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|gh[ousr]_[A-Za-z0-9]{20,}"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----"
    r"|\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\b\s*[:=]\s*[\"']?[^\s\"']{6,})",
    re.IGNORECASE,
)
UNWANTED_NAME = re.compile(
    r"(?:^PRIVAT|^PRIVATE|\.env$|\.zip$|\.7z$|\.tar$|\.gz$|\.docx$|\.pem$|\.key$|^id_rsa)",
    re.IGNORECASE,
)


INVENTORY = "scripts/release-inventory.json"
SOFTWARE = "3bdbba827e7e24155ec178dae1056027c798933ff660dfedb17a22a712a15418"
CC = "https://creativecommons.org/licenses/by/4.0/"
DOI = "https://doi.org/10.5281/zenodo.21266684"
FONT = "assets/fonts/OFL.txt"
FF = "scripts/source-fingerprints.json"
HOLDER = "Marcel" + " Enge"
MYNAME = "marcel" + "-enge"
UPSTREAM = ("Chat" + "GPT", "Open" + "AI", "Clau" + "de", "Anthro" + "pic")
ORIGINS = re.compile("|".join(UPSTREAM) + r"|\b(?:gpt|opus|sonnet|fable)[- ]\d", re.I)
PATHS = re.compile(
    r"(?:[a-z]:[/\\](?:users|documents and settings)[/\\]|[/\\](?:home|users|root|workspace|mnt[/\\]data|private[/\\]tmp|tmp|var[/\\]tmp)[/\\])",
    re.I,
)
PROJECT = re.compile(r"\b(?:" + "Eco" + "AIRE|Hog" + "refe|T" + "IB|44" + "/2026" + r")\b", re.I)
UNREVIEWED = re.compile(
    r"\{\{[A-Z_]{2,}\}\}|(?:T"
    + "ODO|FIX"
    + "ME|TO BE FIL"
    + "LED|NOT-"
    + "FINAL|T"
    + "BD)"
    + r"\b|(?:hoce-evidence|pp-explorer)/3[.]0|(?:version|release)\s+3\s+draft|third[- ]version\s+(?:screenshot|draft|build)",
    re.I,
)
EXTRA_SECRET_PATTERN = re.compile(
    r"\b(?:AKIA[A-Z0-9]{16}|sk[-_](?:proj[-_])?[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{15,}|Bearer\s+[A-Za-z0-9._/-]{12,})\b",
    re.I,
)
CREDIT = "ATTRIBUTION.md"


def digest(b):
    return hashlib.sha256(b).hexdigest()


def release_paths(root):
    return [
        p
        for p in sorted(root.rglob("*"))
        if (p.is_symlink() or p.is_file()) and ".git" not in p.relative_to(root).parts
    ]


def normalized(s):
    s = unicodedata.normalize("NFKC", html.unescape(html.unescape(s))).casefold().replace("\u00ad", "")
    s = re.sub(r"(?<=\w)[-‐‑]\s*\n\s*(?=\w)", "", s)
    s = re.sub(r"<[^>\n]{0,160}>", " ", s)
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r" \1 ", s)
    return re.findall(r"[^\W_]+", s)


def possible_match(s, fingerprints):
    words = normalized(s)
    # A specific excerpt removed from one historical response, independently
    # of the general 12-word screening rule. Neither span is a legal threshold.
    for i, word in enumerate(words):
        if word == "the" and i + 8 <= len(words):
            if digest(" ".join(words[i:i+8]).encode()) == "05cd681569331a108db5d5780432398f9159605e2aa29f244d60acb0552a2ee2":
                return True
    for i in range(len(words) - 11):
        if digest(" ".join(words[i : i + 12]).encode())[:20] in fingerprints:
            return True
    return False


def png_check(data):
    if data[:8] != bytes.fromhex("89504e470d0a1a0a"):
        return False
    types = []
    at = 8
    while at + 12 <= len(data):
        size = struct.unpack_from(">I", data, at)[0]
        chunk = data[at + 4 : at + 8]
        end = at + 8 + size
        if chunk not in (
            b"IHDR",
            b"IDAT",
            b"IEND",
            b"sRGB",
            b"gAMA",
            b"cHRM",
            b"pHYs",
            b"PLTE",
            b"tRNS",
        ) or end + 4 > len(data):
            return False
        if zlib.crc32(data[at + 4 : end]) != int.from_bytes(data[end : end + 4], "big"):
            return False
        types.append(chunk)
        at = end + 4
        if chunk == b"IEND":
            return at == len(data) and types[0] == b"IHDR" and b"IDAT" in types and size == 0
    return False


@lru_cache(maxsize=600)
def inspect_file(name, data, fingerprints):
    errors = set()
    ext = Path(name).suffix.lower()
    if UNWANTED_NAME.search(Path(name).name) or ext in {
        ".pdf",
        ".xlsx",
        ".xls",
        ".rds",
        ".rmd",
        ".docx",
        ".gz",
        ".zip",
        ".pem",
        ".env",
        ".7z",
        ".log",
        ".pkl",
        ".tgz",
        ".sqlite",
        ".doc",
        ".pptx",
    }:
        errors.add("private-source")
    if set(Path(name).parts) & (
        SKIPPED_FOLDERS | {"venv", ".venv", "tmp", "cache", ".cache", "dist"}
    ) or Path(name).name in {"_audit.mjs", "_overflow.mjs", "set_pages_url.py", ".DS_Store"}:
        errors.add("development-file")
    if data.startswith((b"PK\x03\x04", b"%PDF", b"\x1f\x8b", b"\xd0\xcf\x11\xe0")):
        errors.add("private-source")
    if ext == ".png":
        if not png_check(data):
            errors.add("metadata")
        return errors
    if ext == ".woff2":
        if (
            len(data) < 48
            or data[:4] != b"wOF2"
            or int.from_bytes(data[8:12], "big") != len(data)
            or any(data[28:48])
        ):
            errors.add("font-metadata")
        return errors
    try:
        s = data.decode("utf-8")
    except UnicodeError:
        return errors | {"unreadable"}
    if ext in (".json", ".jsonld"):
        try:
            s = json.dumps(json.loads(s), ensure_ascii=False)
        except (ValueError, TypeError):
            errors.add("invalid-json")
    s = html.unescape(unicodedata.normalize("NFKC", s))
    if any(n in s for n in NOTES) or UNREVIEWED.search(s):
        errors.add("unfinished")
    if PROJECT.search(s):
        errors.add("confidential")
    # Check both literal and encoded paths, including twice-escaped links in exports.
    decoded = unquote(unquote(s)) if "%" in s else s
    if (
        PATHS.search(s)
        or PERSONAL_PATH.search(s)
        or PATHS.search(decoded)
        or PERSONAL_PATH.search(decoded)
    ):
        errors.add("personal-path")
    if ("@" in s and EMAIL.search(s)) or re.search(
        r"(?<![.\d])(?:\+49|0049)[ ()/-]*\d(?:[ ()/-]*\d){7,13}", s
    ):
        errors.add("private-contact")
    if SECRET_PATTERN.search(s) or EXTRA_SECRET_PATTERN.search(s):
        errors.add("secret")
    if re.search(
        r"(?:data:[^,\s]{0,75};base64,|<meta"
        r"data\b|\b(?:XMP"
        r"Toolkit|dc:cre"
        r"ator|LastMod"
        r"ifiedBy)\b)",
        s,
        re.I,
    ):
        errors.add("metadata")
    if re.search(
        r"(?i)(?:third.party|font files|archive (?:code|data)|pool data|article (?:text|figures)|entire repository).{0,85}(?:under|licensed|covered by)\s+(?:the )?MIT\b",
        s,
    ):
        errors.add("third-party-scope")
    if name not in ("README.md", "LICENSE") and HOLDER in s:
        errors.add("identity")
    if name != FF and possible_match(s, fingerprints):
        errors.add("source-text")
    if re.search(r"(?:creativecommons\.org/licenses/by/(?!4\.0/)|CC BY (?!4\.0)\d)", s, re.I):
        errors.add("cc-version")
    if re.search(r"(?:doi\.org/)?10\.5281/zenodo\.(?!21266684(?!\d))\d+", s, re.I):
        errors.add("archive-doi")
    return errors


def audit(root, extra_fingerprints=()):
    issues = []
    files = {}
    for path in release_paths(root):
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            issues.append("symlink " + name)
            continue
        files[name] = path.read_bytes()

    def read(name):
        return files.get(name, b"").decode("utf-8", errors="replace")

    def require(ok, label, name):
        if not ok:
            issues.append(label + " " + name)

    try:
        inventory = json.loads(read(INVENTORY))
        fingerprints = frozenset(json.loads(read(FF))) | frozenset(extra_fingerprints)
        if not isinstance(inventory, dict) or not all(isinstance(v, str) for v in inventory.values()):
            raise ValueError
    except (ValueError, TypeError):
        return ["invalid-inventory " + INVENTORY], files
    require(
        digest(files.get(FF, b""))
        == "d0250e21ba49be42c677f3ecbe89f894aee927787649fe3084686389c7b7f86d",
        "source-control",
        FF,
    )
    require(
        read(INVENTORY) == json.dumps(inventory, sort_keys=True, indent=1) + "\n",
        "inventory-format",
        INVENTORY,
    )
    for n in sorted(set(inventory) - set(files)):
        issues.append("missing " + n)
    for name, b in files.items():
        current = digest(b)
        if name != INVENTORY:
            require(name in inventory, "unreviewed", name)
            require(inventory.get(name) == current, "changed", name)
        if name.startswith("docs/screenshots/") and inventory.get(name) != current:
            issues.append("screenshot " + name)
        text = read(name) if not name.endswith((".woff2", ".png")) else ""
        if ORIGINS.search(text):
            authorized = False
            if name == "README.md":
                authorized = (
                    text.count(UPSTREAM[0]) == text.count(UPSTREAM[1]) == text.count(UPSTREAM[3]) == 1
                    and text.count(UPSTREAM[2]) == 2
                    and len(ORIGINS.findall(text)) == 5
                    and all(
                        k in text.partition("## Use of AI tools")[2].partition("\n## ")[0]
                        for k in UPSTREAM
                    )
                )
            elif name == "extraction/README.md" or re.fullmatch(
                r"extraction/runs/[^/]+/run\.json", name
            ):
                authorized = (
                    current == inventory.get(name)
                    and len(ORIGINS.findall(text)) == 2
                    and all(k in text for k in UPSTREAM[2:])
                )
            require(authorized, "ai-provenance", name)
        for tag in sorted(inspect_file(name, b, fingerprints)):
            issues.append(tag + " " + name)
    md = read("README.md")
    attribution = read(CREDIT)
    require("LICENSE" in files, "missing-mit", "LICENSE")
    require(digest(files.get("LICENSE", b"")) == SOFTWARE, "mit-text", "LICENSE")
    require(
        read("LICENSE").splitlines()[2:3] == ["Copyright (c) 2026 " + HOLDER], "copyright", "LICENSE"
    )
    require(CREDIT in files, "missing-credits", CREDIT)
    require("README.md" in files and md.count("## Methodology") == 1, "readme", "README.md")

    def section(name):
        return md.partition("## " + name + "\n")[2].split("\n## ", 1)[0].strip()

    require(
        0 < len(section("Methodology").split()) <= METHODOLOGY_MAX_WORDS, "method-length", "README.md"
    )
    licence = section("Licence and third-party material")
    ai = section("Use of AI tools")
    require(md.count("## Use of AI tools") == 1 and bool(ai), "ai-missing", "README.md")
    require(
        digest(ai.encode()) == "8cb78adc420e95f9d832dcba392c9a7012652938a8856eab7040b180bf8a1fdb",
        "ai-incomplete",
        "README.md",
    )
    require(
        digest(licence.encode()) == "5751dd535f326608800efe8d25c1e268af6df93f8a78247776dcb7459a4a623b",
        "readme-scope",
        "README.md",
    )
    require(
        (
            "https://"
            + MYNAME
            + ".github.io/propagule-pressure-explorer/)\n\n**"
            + HOLDER
            + "** · [GitHub](https://github.com/"
            + MYNAME
            + ")"
        )
        in md
        and md.count(HOLDER) == 1,
        "author",
        "README.md",
    )
    require(
        "[MIT License](LICENSE)" in licence
        and "(ATTRIBUTION.md)" in licence
        and "(assets/fonts/OFL.txt)" in licence
        and CC in licence,
        "licence-link",
        "README.md",
    )
    require(
        "Third-party material is excluded" in attribution
        and "independently licensable project software" in attribution
        and "applicable database rights" in attribution
        and "No exclusive rights" in attribution,
        "project-scope",
        CREDIT,
    )
    require(
        "Neither project licence applies to the font software." in attribution
        and "SIL Open Font License 1.1](assets/fonts/OFL.txt)" in attribution,
        "font-scope",
        CREDIT,
    )
    for n in ("README.md", CREDIT):
        text = read(n)
        require("Joshua9280 (2026)" in text and DOI in text, "creator", n)
        require(CC in text and "CC BY 4.0" in text, "cc-version", n)
        for value in (
            "10.1098/rsbl.2005.0375",
            "10.1371/journal.pone.0099709",
            "10.1007/s10530-026-04002-2",
            "10.1371/journal.pbio.2005987",
        ):
            require("https://doi.org/" + value in text, "article-doi", n)
    require(
        "Prop_Press_Final.Rmd" in attribution
        and "Josh Armstrong" in attribution
        and "Version Publish, 8 July 2026" in attribution,
        "script-author",
        CREDIT,
    )
    require(
        "selects and reshapes pool and survey records" in attribution
        and "protected portions of the archived script retain" in attribution,
        "adaptation",
        CREDIT,
    )
    for term in (
        "© 2005 The Royal Society",
        "© 2014 Kizuka et al.",
        "© The Author(s) 2026",
        "separately credited archive",
        "Open Research Knowledge Graph",
        "R55006",
        "Jeschke and Starzer",
    ):
        require(term in attribution, "publication-credit", CREDIT)
    for term in (
        "Hi-Knowledge.org, version 2.0",
        "J. M. Jeschke, M. Enders, M. Bagni, D. Aumann, P. Jeschke, M. Zimmermann and T. Heger",
        "Hi Knowledge, version 3.0. 2024",
        "Jonathan Jeschke, Tina Heger, Martin Enders, Frank Havemann, Dietmar Aumann, Marco Bagni, Pascal Jeschke, Francesco Sarcone and Max Zimmermann",
        "Hi-K_Propagule_pressure.xlsx",
    ):
        require(term in attribution, "network", CREDIT)
    ev = read("data/evidence.json")
    require(
        "hoce-evidence/4.0" in ev
        and "Hi-Knowledge.org, version 2.0" in ev
        and "Hi Knowledge, version 3.0. 2024" in ev,
        "data-version",
        "data/evidence.json",
    )
    require(
        digest(files.get(FONT, b""))
        == "474a034e99845062f661855caaa505880d0e9009deddc2727a92795eab374955"
        and "Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors" in read(FONT),
        "font-licence",
        FONT,
    )
    require(len([n for n in files if n.endswith(".woff2")]) == 3, "fonts", "assets/fonts")
    for n in files:
        if (
            n.startswith("analysis/armstrong_")
            and n.endswith((".R", ".py"))
            or n == "analysis/endpoint_checks.py"
        ):
            require(
                all(
                    v in "\n".join(read(n).splitlines()[:10])
                    for v in ["Joshua9280 (2026)", DOI, CC, CREDIT]
                ),
                "script-credit",
                n,
            )
    plot = read("assets/js/figures.js")
    require(
        all(
            v in plot
            for v in [
                "Data derived from Joshua9280 (2026)",
                DOI,
                CC,
                "selected, reshaped and visualized",
                "? archiveCredit()",
                "Kizuka et al. (2014)",
            ]
        ),
        "figure-credit",
        "assets/js/figures.js",
    )
    require(
        "AI-generated text and analyses" in read("index.html")
        and "README.md#use-of-ai-tools" in read("index.html"),
        "entry-notice",
        "index.html",
    )
    for name in ("evidence.jsonld", "evidence.ttl", "vocab.ttl", "mapping.json"):
        path = "exports/orkg/" + name
        require(
            "CC BY 4.0 for independently licensable project annotations and local vocabulary only"
            in read(path)
            and "Third-party terms and rights remain" in read(path)
            and (name == "mapping.json" or CC in read(path)),
            "export-scope",
            path,
        )
    require(
        "AI-generated analysis" in read("assets/js/views.js"), "detail-notice", "assets/js/views.js"
    )
    require(
        "'record-disclosure' }, 'AI-generated text and analyses'" in read("assets/js/views.js")
        and ".record-disclosure { display: block" in read("assets/css/styles.css"),
        "narrow-notice",
        "assets/js/views.js",
    )
    for note in ["docs/statistical-audit.md", "docs/endpoint-checks.md"]:
        require(
            "AI-generated text and analyses" in read(note)[:145]
            and "../README.md#use-of-ai-tools" in read(note)[:190],
            "report-notice",
            note,
        )
    # Read the study data independently of the display strings. An empty comparison
    # must not silently become evidence when a document or export is regenerated.
    try:
        records = [row for p in json.loads(ev)["predictions"] for row in p["findings"]]
        gaps = [r for r in records if r["classification"]["test"]["value"] == "none"]
        contrasts = len(records) - len(gaps)
        require(
            len(gaps) == 1
            and gaps[0]["id"] == "A-E8.1"
            and gaps[0]["observed"]["sign"] == "unreported",
            "gap-basis",
            "data/evidence.json",
        )
        require(
            f"{contrasts} reported comparisons" in md
            and f"{len(records)} records" in md
            and "missing comparison" in md
            and f"{len(records)} reported results" not in md.casefold(),
            "record-count",
            "README.md",
        )
        for gap in gaps:
            node = "ex:test-" + gap["id"] + " "
            lines = [
                line for line in read("exports/orkg/evidence.ttl").splitlines() if line.startswith(node)
            ]
            require(
                node + "ppx:outcome ppx:outcome-none ." in lines
                and node + 'ppx:test "none"^^xsd:string .' in lines,
                "gap-export",
                "exports/orkg/evidence.ttl",
            )
    except (TypeError, KeyError, ValueError):
        issues.append("gap-basis data/evidence.json")
    # A profile, repository landing page or the application itself is not our reviewed notice.
    account_root = "https://github.com/" + MYNAME
    account_paths = {account_root, account_root + "/propagule-pressure-explorer",
                     "https://" + MYNAME + ".github.io/propagule-pressure-explorer"}
    # Pin only the website address. Check the actual bilingual page separately
    # in the private website build. No operator data belongs in this project.
    expected_notice_hash = "d7b44e807794aec353b00f63d1836c6c8841a8e1794e7adb38b2b7245c7fec3b"
    landing = read("index.html")
    targets = re.findall(r'<a id="legal-notice" class="button" href="(https://[^"]+)" rel="noreferrer noopener" target="_blank">', landing)
    require(
        len(targets) == 1
        and targets[0].lower().rstrip("/").replace("://www.github.com/", "://github.com/") not in account_paths
        and hashlib.sha256(targets[0].encode()).hexdigest() == expected_notice_hash
        and landing.count('id="legal-notice"') == 1
        and md.count("[Impressum & Datenschutz · Legal notice and privacy](") == 1
        and md.splitlines().count(f"[Impressum & Datenschutz · Legal notice and privacy]({targets[0]})") == 1
        and '<span lang="de">Impressum &amp; Datenschutz</span>' in landing,
        "public-notice", "index.html",
    )
    require(
        '<meta name="referrer" content="no-referrer">' in landing
        and 'id: \'review-memory\'' in read("assets/js/reference.js")
        and 'if (!onDevice) return;' in read("assets/js/review.js")
        and "id: 'review-privacy', href: document.getElementById('legal-notice').href" in read("assets/js/reference.js")
        and "rel: 'noreferrer noopener' }, 'Privacy and legal notice (opens in a new tab)'" in read("assets/js/reference.js")
        and 'The review mode offers a temporary session' in md,
        "storage-mode", "assets/js/review.js",
    )
    require(
        not any(p.casefold().split("/")[0] in {"impressum", "impressum.html"} for p in files)
        and all("<address" not in read(p).casefold() for p in files if p.lower().endswith((".htm", ".html"))),
        "private-notice", "index.html",
    )
    # Identify the public source of each interpretation, even after a release inventory rebuild.
    semantic = read("exports/orkg/README.md")
    for doc, text in ((CREDIT, attribution), ("exports/orkg/README.md", semantic)):
        require(
            all(token in text for token in (
                "(https://www.hi-knowledge.org/tools/ORKG)", "(https://orkg.org/page/license)",
                "CC0 1.0", "Papers With Code", "CC BY-SA 4.0",
            )) and (
                "with an exception for material from Papers With Code under [CC BY-SA 4.0]" in text
                if doc == CREDIT else
                "Its exception for material from Papers With Code is CC BY-SA 4.0." in text
            ), "graph-rights", doc,
        )
    require(
        "[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)" in attribution
        and "[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)" in attribution
        and "(https://orkg.org/page/terms-of-use)" in semantic and "origin of every label" in semantic,
        "graph-policy", CREDIT,
    )
    require(
        "A meta-analysis of the propagule pressure effect](https://doi.org/10.1371/journal.pbio.2005987)" in attribution
        and "© 2018 Cassey et al. [CC BY 4.0](" + CC + ")" in attribution, "cassey-credit", CREDIT,
    )
    for doc, text in ((CREDIT, attribution), ("exports/orkg/README.md", semantic)):
        # Also reject contradictory assertions added outside the approved paragraph.
        plain = re.sub(r"\]\([^)]*\)", "", html.unescape(text)).replace("[", "")
        plain = re.sub(r"[\s*_`-]+", " ", plain.casefold())
        require(
            not re.search(
                r"(?:papers with code|pwc)\b[^.\n]{0,80}\b(?:cc0|public domain|mit|cc by (?!sa)\d)"
                r"|(?:all|every) orkg\b[^.\n]{0,60}\b(?:cc0|mit|public domain)\b"
                r"|(?:cc0|public domain|mit)\b[^.\n]{0,35}\b(?:also|even|includes?|including|covers?)\b[^.\n]{0,25}\b(?:papers with code|pwc)\b",
                plain,
            ), "graph-conflict", doc,
        )
    excerpt = read("extraction/README.md")
    require(
        "(extraction/README.md#abstracts-only)" in attribution
        and all(term in excerpt for term in (
            "(https://doi.org/10.1098/rsbl.2005.0375)", "D-L7-03", "sources[0].where",
            "runs/abstract/answers.json", "runs/abstract/report.json", "Results §3(a)",
            "p < 0.0001", "requires abstention",
        )), "quotation-context", "extraction/README.md",
    )
    # This recorded decision and its source must survive regeneration.
    # Only the attributed excerpt in the locator is withheld.
    history = "extraction/runs/abstract/answers.json"
    try:
        answer = json.loads(read(history))["answers"]["D-L7-03"]
    except (ValueError, KeyError, TypeError):
        answer = None
    omitted = "[8 words from the abstract omitted]"
    require(
        answer == {
            "answer": {"value": "supported"},
            "sources": [{"doc": "drake2005", "where": f"Abstract ({omitted}, population growth included)"}],
        }
        and omitted in excerpt
        and "omission of eight words" in attribution
        and "reader’s interpretation" in excerpt
        and "exact excerpt is unavailable" in excerpt,
        "omission-trace", history,
    )
    for field, path in (("prediction-search", "assets/js/views.js"),
                        ("review-note", "assets/js/review.js"), ("review-name", "assets/js/review.js")):
        controls = re.findall(r"h\('(?:input|textarea)',\s*\{([^}]+)\}", read(path))
        ours = [attrs for attrs in controls if "id: '" + field + "'" in attrs]
        require(
            len(ours) == 1 and all(re.findall(key + r":\s*'([^']*)'", ours[0]) == [value]
                                   for key, value in (("spellcheck", "false"), ("autocomplete", "off"), ("autocorrect", "off"))),
            "field-privacy", path,
        )
    return issues, files


if __name__ == "__main__":
    issues, files = audit(ROOT)
    for name in sorted(files):
        print("   ", name)
    for issue in issues:
        print("FOUND", issue)
    print(
        f"{len(files)} files, {len(issues)} findings. "
        + ("Review required." if issues else "OK: local release checks passed.")
    )
    sys.exit(int(bool(issues)))
