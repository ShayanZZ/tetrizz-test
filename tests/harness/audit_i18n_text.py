"""Counts the text that is still written inside the code instead of the string table (Phase 10e).
Usage: audit_i18n_text.py [--files]      Prints a count per source file (with --files) and the total.
Information only, never fails: it is the work list for moving text into `apps/web/src/i18n/locales/en.ts`.
What it counts, in `apps/web/src/**/*.ts` outside `i18n/`, `testing/` and `core/` (pure data modules):
  - words between tags in HTML written in a string or template (`<b>Name</b>`, `>SAVE<`);
  - a literal given to toast / announce / askConfirm / showGameAlert / showNote / showEditNote / setStatus-like calls;
  - `title=`, `aria-label=` or `placeholder=` with a literal value inside a string;
  - `.textContent =` or `.innerText =` assigned a literal that has letters.
A count is a pointer, not a promise: a hit can be a technical string, and a sentence built from
pieces counts once per piece.
Two things are left out on purpose (10e-3e-5b), so that a finished job reads 0:
  - the starting text of an element that code rewrites while the page runs (`.tgl` value buttons, `.mc-best`,
    `.mc-glyph`), which `tests/unit/i18n-templates.test.ts` allows for the same reason;
  - the strings in `TECHNICAL`, each with the reason it is not a word a player reads.
`tests/unit/i18n-dialog-literals.test.ts` fails the build when a dialog or note is given a literal.
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "apps/web/src"
PATTERNS = [
    re.compile(r">([^<>`${}\"'\\]*[A-Za-z]{2,}[^<>`${}\"'\\]*)<"),
    re.compile(r"\b(?:toast|announce|askConfirm|showGameAlert|showToast|showNote|showEditNote|capNote|setNote|setStatus)\(\s*[\"'`]([^\"'`]*[A-Za-z]{2,}[^\"'`]*)[\"'`]"),
    re.compile(r"(?:title|aria-label|placeholder)=\\?[\"']([^\"'<>${}]*[A-Za-z]{2,}[^\"'<>${}]*)\\?[\"']"),
    re.compile(r"\.(?:textContent|innerText)\s*=\s*[\"']([^\"']*[A-Za-z]{2,}[^\"']*)[\"']"),
]
SKIP_DIRS = {"i18n", "testing", "core", "telemetry"}
CODE_DRIVEN = re.compile(r"<(\w+)\b[^<>]*class=\\?\"[^\"]*\b(?:tgl|mc-best|mc-glyph)\b[^\"]*\\?\"[^<>]*>[^<>]*</\1>")
TECHNICAL = {
    ("net/transport.ts", "lanState.lanPeers as Set"): "a TypeScript type, not text",
    ("net/backends/supabase-channel.ts", "void, ms: number): ReturnType"): "a TypeScript type, not text",
    ("boot/35-replay.ts", "html.tz-promote header,html.tz-promote main,html.tz-promote #botArena,"): "a CSS selector",
    ("boot/18-screens.ts", "ABCDEF"): "a sample room code in an input, not a word",
}


def main(show_files):
    rows, total = [], 0
    for path in sorted(SRC.rglob("*.ts")):
        if SKIP_DIRS & set(path.relative_to(SRC).parts):
            continue
        text = CODE_DRIVEN.sub("", path.read_text(encoding="utf8"))
        name = str(path.relative_to(SRC))
        hits = [m.group(1).strip() for pattern in PATTERNS for m in pattern.finditer(text)]
        hits = [h for h in hits if h and not re.fullmatch(r"[a-z-]+", h) and not re.search(r"[=;{}\n]|\|\||&&|\w\(|Promise|IDB|\?.*:|^[():)]", h)]
        hits = [h for h in hits if not any(n == name and h.startswith(w) for (n, w) in TECHNICAL)]
        if hits:
            rows.append((len(hits), str(path.relative_to(SRC)), hits[:3]))
            total += len(hits)
    rows.sort(reverse=True)
    if show_files:
        for count, name, sample in rows:
            print("%4d  %-34s %s" % (count, name, " | ".join(s[:28] for s in sample)))
    print("[INFO] %d texts in %d files are still written in the code" % (total, len(rows)))


if __name__ == "__main__":
    main("--files" in sys.argv)
