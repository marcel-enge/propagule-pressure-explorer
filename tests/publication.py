#!/usr/bin/env python3
"""Exercise the distribution gate on separate, retained directories. No network."""

import hashlib
import json
import re
import struct
import sys
import tempfile
import zlib
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[1]


def load_gate():
    # Resolve the checker from this distribution even when launched from another directory.
    sys.path.insert(0, str(ROOT / "scripts"))
    import check_before_publishing

    return check_before_publishing


gate = load_gate()

R = "README.md"
A = "ATTRIBUTION.md"
L = "LICENSE"
ENTRY = "index.html"
V = "assets/js/figures.js"
F = gate.FONT
T = "exports/orkg/evidence.ttl"
S = "docs/screenshots/01-overview.png"
D = "data/evidence.json"
old = "Joshua" + "9280"
alias = "Chat" + "GPT"
private = "/ho" + "me/" + "clau" + "de" + "/notes"
contact = "private" + "@" + "example.invalid"
# A synthetic passage exercises the same normalized fingerprint matching as
# the protected-source index, without distributing the source passage itself.
sentence = "Bright yellow leaves moved across the stony basin after the autumn rain"
extra = (hashlib.sha256(" ".join(gate.normalized(sentence)).encode()).hexdigest()[:20],)


def replace_once(a, b):
    def mutate(data):
        if a.encode() not in data:
            raise ValueError("Mutation target absent: " + a[:25])
        return data.replace(a.encode(), b.encode(), 1)

    return mutate


def append(s):
    return lambda data: data + b"\n" + s.encode() + b"\n"


def png_issue(data):
    value = b"Software" + bytes([0]) + b"Unreviewed generator"
    payload = b"tEXt" + value
    chunk = struct.pack(">I", len(value)) + payload + struct.pack(">I", zlib.crc32(payload))
    return data[:-12] + chunk + data[-12:]


def cases():
    yield L, None, "missing-mit"
    yield L, replace_once("free of charge", "for a fee"), "mit-text"
    yield L, replace_once(gate.HOLDER, "Example Organization"), "copyright"
    yield A, None, "missing-credits"
    yield R, replace_once("[MIT License](LICENSE)", "[MIT License](BROKEN)"), "licence-link"
    yield A, replace_once(old, "OtherCreator"), "creator"
    yield A, replace_once(gate.DOI, gate.DOI[:-1] + "1"), "archive-doi"
    yield R, replace_once("CC BY 4.0", "CC BY " + "3.0"), "cc-version"
    yield A, replace_once("selects and reshapes pool and survey records", "uses data"), "adaptation"
    yield F, None, "font-licence"
    yield (
        A,
        replace_once(
            "Neither project licence applies to the font software.", "Fonts use the software licence."
        ),
        "font-scope",
    )
    yield (
        R,
        lambda b: re.sub(rb"## Use of AI tools.*?## Licence", b"## Licence", b, flags=re.S),
        "ai-missing",
    )
    yield (
        R,
        replace_once("application development, documentation and automated testing", "documentation"),
        "ai-incomplete",
    )
    yield R, append("LICENCE-" + "NOT-DECIDED"), "unfinished"
    yield ENTRY, append(private), "personal-path"
    yield R, append(contact), "private-contact"
    yield S, png_issue, "metadata"
    yield (
        "docs/testing.md",
        append(
            sentence.replace("yellow leaves", "yellow&nbsp;leaves").replace(
                "stony basin", "stony—basin"
            )
        ),
        "source-text",
    )
    yield A, append("Pool data are licensed " + "under " + "MIT."), "third-party-scope"
    yield (
        T,
        replace_once("CC BY 4.0 for independently licensable project annotations", "Public domain"),
        "export-scope",
    )
    yield V, replace_once("Data derived from " + old, "Data from a study"), "figure-credit"
    yield "data/study.xlsx", lambda b: bytes.fromhex("504b0304"), "private-source"
    yield S, lambda b: (ROOT / "docs/screenshots/02-explorer.png").read_bytes(), "screenshot"
    yield A, replace_once("M. Enders, M. Bagni", "M. Enders"), "network"
    yield ENTRY, append("/ro" + "ot/" + "clau" + "de-science-work/example"), "personal-path"
    yield ENTRY, append("/work" + "space/scratch/session"), "personal-path"
    yield "data/new.csv", append("x,y"), "unreviewed"
    yield ENTRY, append("ghp_" + "a" * 32), "secret"
    yield ENTRY, append("<!-- " + alias + " -->"), "ai-provenance"
    yield ENTRY, replace_once("AI-generated text and analyses", "Notes"), "entry-notice"
    yield D, replace_once("hoce-evidence/4.0", "hoce-evidence/" + "3.0"), "data-version"
    yield "analysis/armstrong_common.R", replace_once(gate.DOI, "No reference"), "script-credit"
    yield A, replace_once("Josh Armstrong", "Another author"), "script-author"
    yield (
        "exports/orkg/evidence.jsonld",
        replace_once("Third-party terms and rights remain", "Rights waived"),
        "export-scope",
    )
    yield (
        "assets/fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2",
        lambda b: b + b"added",
        "font-metadata",
    )
    yield R, append("## Methodology\n" + "word " * 481), "readme"
    yield R, replace_once("## Methodology\n", "## Methodology\n" + "word " * 481), "method-length"
    yield (
        "analysis/endpoint_checks.py",
        append("C:" + chr(92) + "Users" + chr(92) + "Sample" + chr(92) + "analysis"),
        "personal-path",
    )
    yield "data/private.dat", lambda b: bytes.fromhex("25504446"), "private-source"
    yield R, append("Reference " + "44" + "/2026"), "confidential"
    yield "extraction/runs/direct-D/run.json", replace_once("reader", "reader" + alias), "ai-provenance"
    yield A, replace_once("version 3.0. 2024", "version 2.0. 2020"), "network"
    yield "docs/testing.md", append("Demo" + "@" + "private.example"), "private-contact"
    yield "scripts/check_before_publishing.py", append("# " + private), "personal-path"
    yield "assets/img/favicon.svg", append("<meta" + "data>profile</meta" + "data>"), "metadata"
    yield "tests/package.json", append("unmatched"), "invalid-json"
    yield (
        R,
        replace_once("I coordinated the development process", "I independently validated all results"),
        "ai-incomplete",
    )
    yield "docs/data-model.md", append("This is a third-" + "version " + "draft"), "unfinished"

    yield "assets/js/views.js", replace_once("AI-generated analysis", "Analysis"), "detail-notice"
    yield (
        "docs/statistical-audit.md",
        replace_once("AI-generated text and analyses", "Report"),
        "report-notice",
    )

    yield ENTRY, append("%252Fwo" + "rkspace%252Fsample%252Ffile"), "personal-path"
    yield (
        "docs/testing.md",
        append("file:%2F%2F%2FC%3A%5CUs" + "ers%5Cexample%5Cnotes"),
        "personal-path",
    )
    yield R, replace_once("47 reported comparisons", "48 reported comparisons"), "record-count"
    yield R, append("48 reported " + "results"), "record-count"
    yield (
        T,
        replace_once(
            "ex:test-A-E8.1 ppx:outcome ppx:outcome-none",
            "ex:test-A-E8.1 ppx:outcome ppx:outcome-supports",
        ),
        "gap-export",
    )
    yield D, replace_once('"id": "A-E8.1"', '"id": "A-E8.9"'), "gap-basis"

    yield (
        "assets/js/views.js",
        replace_once(
            "'record-disclosure' }, 'AI-generated text and analyses'",
            "'record-disclosure' }, 'Analysis'",
        ),
        "narrow-notice",
    )
    yield (
        "assets/css/styles.css",
        replace_once(".record-disclosure { display: block", ".record-disclosure { display: none"),
        "narrow-notice",
    )

    yield A, replace_once("https://www.hi-knowledge.org/tools/ORKG", "#lost"), "graph-rights"
    yield A, replace_once("https://creativecommons.org/licenses/by-sa/4.0/", "#lost"), "graph-policy"
    yield "exports/orkg/README.md", replace_once("Papers With Code", "one provider"), "graph-rights"
    yield "exports/orkg/README.md", replace_once("origin of every label", "everything"), "graph-policy"
    yield A, replace_once("© 2018 Cassey et al.", "2018"), "cassey-credit"
    yield A, replace_once("extraction/README.md#abstracts-only", "extraction/README.md"), "quotation-context"
    yield "extraction/README.md", replace_once("Results §3(a)", "Abstract"), "quotation-context"
    yield "assets/js/review.js", replace_once("spellcheck: 'false'", "spellcheck: 'true'"), "field-privacy"
    yield "assets/js/views.js", replace_once("autocorrect: 'off'", "autocorrect: 'on'"), "field-privacy"
    yield A, append("All ORKG materials are CC0."), "graph-conflict"
    yield "exports/orkg/README.md", append("Papers With Code is also public domain."), "graph-conflict"
    yield A, replace_once("with an exception for material from", "which includes all data from"), "graph-rights"
    yield "assets/js/review.js", replace_once("maxlength: 60, autocomplete: 'off'", "maxlength: 60, autocomplete: 'on'"), "field-privacy"

    page = "impressum/"
    link = "[Impressum & Datenschutz · Legal notice and privacy]("
    yield ENTRY, replace_once(page, "contact/"), "public-notice"
    yield R, replace_once(page, "notice/"), "public-notice"
    yield R, append(link + "https://example.org/)"), "public-notice"
    yield ENTRY, append('<b id="legal-notice"></b>'), "public-notice"
    yield "impressum/index.html", append("<p>Test</p>"), "private-notice"
    yield ENTRY, append("<address>Test</address>"), "private-notice"
    answer = "extraction/runs/abstract/answers.json"
    omitted = "[8 words from the abstract omitted]"
    yield answer, replace_once(omitted, "[excerpt]"), "omission-trace"
    yield answer, replace_once(omitted + ", population growth included", omitted), "omission-trace"
    yield "extraction/README.md", replace_once(omitted, "[excerpt]"), "omission-trace"
    yield A, replace_once("omission of eight words", "source text"), "omission-trace"


def run():
    issues, files = gate.audit(ROOT)
    if issues:
        raise SystemExit("Baseline failed: " + str(issues[:6]))
    work = Path(tempfile.mkdtemp(prefix="release-checks-"))
    rows = []
    for number, (name, change, label) in enumerate(cases(), 1):
        copy = work / str(number)
        copy.mkdir()
        for path, content in files.items():
            if path == name:
                continue
            target = copy / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
        if change:
            changed = change(files.get(name, b""))
            if changed == files.get(name):
                raise ValueError("Unchanged test input")
            (copy / name).parent.mkdir(parents=True, exist_ok=True)
            (copy / name).write_bytes(changed)
        found, _ = gate.audit(copy, extra_fingerprints=extra if label == "source-text" else ())
        detected = label in {f.split(" ")[0] for f in found}
        rows.append(dict(number=number, file=name, expected=label, detected=detected, findings=found))
        print(number, name, label, "PASS" if detected else "FAIL", flush=True)
    report = dict(
        baseline="passed", total=len(rows), detected=sum(r["detected"] for r in rows), cases=rows
    )
    (work / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print("Retained results:", work / "report.json")
    print(report["detected"], "of", report["total"], "specific detectors passed")
    return int(report["detected"] != report["total"])


if __name__ == "__main__":
    sys.exit(run())
