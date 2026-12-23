"""Records the page's HTML on every menu screen, so a change that moves text around (the string table,
for example) can be proven to leave the English page exactly as it was.

Usage:
  dump_ui_html.py <build.html | dist-directory> <out.json> [--locale en]
      Opens each menu screen in real Chromium and writes {screen name: normalised body HTML}.
  dump_ui_html.py --compare <before.json> <after.json>
      Prints every screen whose HTML differs (first difference, with context). Exit 0 = identical.

Normalised: script and style text is dropped, canvas size attributes and the version label are
blanked, runs of whitespace are collapsed, and whitespace just inside an element's edges is
ignored, and attributes are put in alphabetical order, so only markup and text are compared.
"""
import difflib, json, pathlib, re, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game, ROOT

PROFILE = json.loads((ROOT / "tests/fixtures/legacy/profile-full.json").read_text())
ACTIVE = "#ovStart .menu-screen.active"
SCREENS = {
    "main": [],
    "singleplayer": ["singleplayer"],
    "practice": ["singleplayer", "practice"],
    "multiplayer": ["multiplayer"],
    "versus setup": ["multiplayer", "local"],
    "lan": ["multiplayer", "lan"],
    "online lobby": ["multiplayer", "online"],
    "options": ["options"],
    "controls": ["controls"],
    "scores": ["scores"],
    "replays": ["replays"],
}
BODY_JS = """()=>{
  const c=document.body.cloneNode(true);
  c.querySelectorAll('script,style,canvas').forEach(e=>e.remove());
  c.querySelectorAll('[width],[height]').forEach(e=>{e.removeAttribute('width');e.removeAttribute('height');});
  c.querySelectorAll('[style]').forEach(e=>e.removeAttribute('style'));
  c.querySelectorAll('.ver, #verLabel, [data-version]').forEach(e=>{e.textContent='';});
  return c.innerHTML;
}"""


def normalise(html):
    return re.sub(r"\s+", " ", html).strip()


def _sorted_tag(match):
    """An opening tag with its attributes in alphabetical order (the order they were set in is not drawn)."""
    attrs = re.findall(r"""[^\s=>/]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?""", match.group(2))
    return "<%s%s%s>" % (match.group(1), "".join(" " + a for a in sorted(attrs)), match.group(3))


def canon(html):
    """Stricter form used when comparing: whitespace right after an opening tag or right before a
    closing tag is dropped (it is never drawn), the space between two inline elements is kept."""
    # the string table's marks and the bare `<span data-i18n>` that holds text next to an icon are
    # not part of what is drawn
    html = re.sub(r'<span data-i18n="[^"]*"[^>]*>([^<]*)</span>', r"\1", html)
    html = re.sub(r"""\s+data-i18n(?:-[a-z]+)?=(?:"[^"]*"|'[^']*')""", "", html)
    # `boot/35-replay.ts` sets tabindex="-1" on every button once, at start. A button that code draws
    # again later does not have it (as after opening Options), and that is the same page for the player
    html = re.sub(r'\s+tabindex="-1"', "", html)
    html = re.sub(r"<([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s=>/]+(?:=(?:\"[^\"]*\"|'[^']*'|[^\s>]*))?)*)\s*(/?)>", _sorted_tag, html)
    html = re.sub(r"(<[A-Za-z][^>]*>)\s+", r"\1", html)
    return re.sub(r"\s+(</)", r"\1", html)


def open_screen(g, path):
    g.reload()
    g.run(500)
    for step in path:
        ok = g.ev(
            "(s)=>{const b=document.querySelector('%s [data-nav=\"'+s+'\"],%s [data-mode=\"'+s+'\"]'); if(!b) return false; b.click(); return true;}"
            % (ACTIVE, ACTIVE),
            step,
        )
        if not ok:
            return False
        g.run(450)
    return True


def dump(target, out):
    result = {}
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
        g.run(800)
        for name, path in SCREENS.items():
            if not open_screen(g, path):
                print("[FAIL] screen does not open: " + name)
                sys.exit(1)
            result[name] = normalise(g.ev(BODY_JS))
        g.close()
    pathlib.Path(out).write_text(json.dumps(result, indent=1, ensure_ascii=False))
    print("wrote %d screens to %s (%d bytes of HTML)" % (len(result), out, sum(len(v) for v in result.values())))


def compare(a_path, b_path):
    a = {k: canon(v) for k, v in json.loads(pathlib.Path(a_path).read_text()).items()}
    b = {k: canon(v) for k, v in json.loads(pathlib.Path(b_path).read_text()).items()}
    bad = 0
    for name in sorted(set(a) | set(b)):
        if a.get(name) == b.get(name):
            print("[SAME] " + name)
            continue
        bad += 1
        x, y = a.get(name, ""), b.get(name, "")
        i = next((k for k in range(min(len(x), len(y))) if x[k] != y[k]), min(len(x), len(y)))
        print("[DIFF] %s at %d:\n  before: ...%s\n  after : ...%s" % (name, i, x[max(0, i - 60) : i + 100], y[max(0, i - 60) : i + 100]))
    print("ui html: " + ("identical" if not bad else "%d screen(s) differ" % bad))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--compare":
        compare(sys.argv[2], sys.argv[3])
    elif len(sys.argv) >= 3:
        dump(sys.argv[1], sys.argv[2])
    else:
        print(__doc__)
        sys.exit(2)
