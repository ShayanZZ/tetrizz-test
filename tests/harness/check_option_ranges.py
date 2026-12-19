"""Checks the ranges of the numeric options and that every typed value stays visible in its box.
Usage: check_option_ranges.py <build.html | dist-directory>
For each option it types the lowest and highest allowed value (and one value past the range) into the
value box, on a phone-sized and a desktop-sized screen. While typing, the whole number must be visible in
the text field; after Enter the value must show in full and not be clipped; a value out of range must be
refused and leave the old value in place. Exit code 0 = all checks pass.
It also checks the guide under a value box: the hint that names the range and the decimals while a value is typed,
the exact display of tiny values (0.000001 must not read 0), the refusal of a value with too many decimals or text
around the number, and the toast when a refused value is left by clicking away."""
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from dump_ui_html import PROFILE, SCREENS, open_screen  # noqa: E402
from lib import Game  # noqa: E402

STORAGE = dict(PROFILE, tetris_ipop="9999999999999")
results = []

# screen, attribute that names the option, option, values that must be accepted, value that must be refused
CASES = [
    ("options", "data-s", "das", ["0", "1000"], "1001"),
    ("options", "data-s", "arr", ["0", "500"], "501"),
    ("options", "data-s", "fx", ["0", "200"], "201"),
    ("options", "data-s", "clearFx", ["0", "120"], "121"),
    ("practice", "data-t", "level", ["0", "99"], "100"),
    ("practice", "data-t", "autoIntervalMax", ["3600"], "3601"),
    ("practice", "data-t", "autoMax", ["40"], "41"),
    ("versus setup", "data-v", "rounds", ["1", "99"], "100"),
    ("versus setup", "data-v", "grav", ["0.0001", "20"], "21"),
    ("versus setup", "data-v", "gravInc", ["0", "1"], "1.5"),
    ("versus setup", "data-v", "gravMargin", ["0", "3600"], "3601"),
    ("versus setup", "data-v", "gMult", ["0", "100"], "101"),
    ("versus setup", "data-v", "gMargin", ["3600"], "3601"),
    ("versus setup", "data-v", "gInc", ["1"], "1.5"),
]

VALUE = """(sel)=>{
  const b = [...document.querySelectorAll(sel + ' .val')].find((e) => e.getClientRects().length);
  if (!b) return null;
  const i = b.querySelector('input');
  const r = (i || b).getBoundingClientRect();
  return { text: i ? i.value : b.textContent.trim(), editing: !!i,
           clipped: i ? i.scrollWidth > i.clientWidth + 1 : b.scrollWidth > b.clientWidth + 1,
           right: r.right, left: r.left, vw: innerWidth };
}"""


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail else ""))


def vis(g, css):
    return g.page.locator(css + ":visible").first


def shown(g, sel):
    g.run(120)
    return g.ev(VALUE, sel)


def run_case(g, screen, attr, key, accepted, refused, label):
    sel = '.step[%s="%s"]' % (attr, key)
    box = vis(g, sel + " .val")
    box.scroll_into_view_if_needed()
    for typed in accepted:
        before = shown(g, sel)
        box.click()
        inp = vis(g, sel + " .val input")
        inp.fill(typed)
        mid = shown(g, sel)
        check("%s %s: typing %s shows the whole number in the field" % (label, key, typed),
              mid["editing"] and mid["text"] == typed and not mid["clipped"]
              and mid["left"] >= 0 and mid["right"] <= mid["vw"], mid)
        inp.press("Enter")
        after = shown(g, sel)
        want = float(typed)
        text = after["text"]
        got = float(text.split()[0]) if text and text[0].isdigit() else (0.0 if text == "OFF" else None)
        check("%s %s: %s is accepted and shown in full" % (label, key, typed),
              not after["editing"] and got == want and not after["clipped"], "%s (was %s)" % (after, before["text"]))
    keep = shown(g, sel)
    box.click()
    inp = vis(g, sel + " .val input")
    inp.fill(refused)
    inp.press("Enter")
    g.run(150)
    mid = shown(g, sel)
    check("%s %s: %s is refused (field stays open)" % (label, key, refused), mid["editing"], mid)
    inp.press("Escape")
    after = shown(g, sel)
    check("%s %s: leaving the field keeps the old value" % (label, key),
          not after["editing"] and after["text"] == keep["text"], "%s -> %s" % (keep["text"], after["text"]))


# screen, attribute, option, a tiny value that must be accepted and shown in full, a value with one decimal too many,
# the hint the box must show
PRECISION = [
    ("versus setup", "data-v", "gravInc", "0.000001", "0.0000001", "Allowed: 0 to 1, up to 6 decimals"),
    ("versus setup", "data-v", "gInc", "0.000001", "0.0000001", "Allowed: 0 to 1, up to 6 decimals"),
    ("versus setup", "data-v", "grav", "0.0001", "0.00001", "Allowed: 0.0001 to 20, up to 4 decimals"),
    ("versus setup", "data-v", "gMult", "0.0001", "0.00001", "Allowed: 0 to 100, up to 4 decimals"),
    ("versus setup", "data-v", "gravMargin", "0.001", "0.0001", "Allowed: 0 to 3600, up to 3 decimals"),
    ("versus setup", "data-v", "rounds", "7", "2.5", "Allowed: whole numbers from 1 to 99"),
    ("options", "data-s", "das", "10", "10.5", "Allowed: whole numbers from 0 to 1000"),
]
HINT = """()=>{const h=document.querySelector('.val-hint'); if(!h) return null;
  const r=h.getBoundingClientRect();
  return {text:h.textContent, bad:h.classList.contains('bad'), left:r.left, right:r.right, top:r.top, bottom:r.bottom,
          vw:innerWidth, vh:innerHeight, count:document.querySelectorAll('.val-hint').length};}"""


def run_precision(g, attr, key, tiny, extra, hint, label):
    sel = '.step[%s="%s"]' % (attr, key)
    box = vis(g, sel + " .val")
    box.scroll_into_view_if_needed()
    box.click()
    g.run(150)
    h = g.ev(HINT)
    check("%s %s: the hint names the range and the decimals while the box is open" % (label, key),
          h is not None and h["text"] == hint and not h["bad"] and h["count"] == 1, h)
    check("%s %s: the hint is on the screen" % (label, key),
          h is not None and h["left"] >= 0 and h["right"] <= h["vw"] and h["top"] >= 0 and h["bottom"] <= h["vh"], h)
    inp = vis(g, sel + " .val input")
    inp.fill(extra)
    inp.press("Enter")
    g.run(150)
    h = g.ev(HINT)
    check("%s %s: %s (too many decimals or not whole) is refused and the hint turns red" % (label, key, extra),
          shown(g, sel)["editing"] and h is not None and h["bad"] and h["text"] == hint, h)
    inp.fill(tiny)
    inp.press("Enter")
    after = shown(g, sel)
    check("%s %s: %s is accepted and shown in full (not rounded)" % (label, key, tiny),
          not after["editing"] and after["text"] == tiny and not after["clipped"], after)
    check("%s %s: the hint is gone once the box closes" % (label, key), g.ev(HINT) is None)
    # clicking away from a refused value keeps the old one and says so
    keep = shown(g, sel)["text"]
    box.click()
    g.run(100)
    vis(g, sel + " .val input").fill(extra)
    g.page.mouse.click(2, 2)
    g.run(200)
    after = shown(g, sel)
    toast = g.ev("()=>{const t=document.getElementById('tzToast'); return t&&t.classList.contains('show')?t.textContent:null}")
    check("%s %s: clicking away from a refused value keeps %s and shows the toast" % (label, key, keep),
          not after["editing"] and after["text"] == keep and toast == "Not saved. " + hint, "%s / %s" % (after, toast))
    g.run(2800)


def run_text(g, label):
    """Text around a number, an exponent and an empty box are refused; Escape leaves no hint behind."""
    sel = '.step[data-v="rounds"]'
    box = vis(g, sel + " .val")
    box.scroll_into_view_if_needed()
    for typed in ("12abc", "1e1", "abc", "5-"):
        box.click()
        g.run(100)
        inp = vis(g, sel + " .val input")
        inp.fill(typed)
        inp.press("Enter")
        g.run(100)
        check("%s rounds: %r is refused" % (label, typed), shown(g, sel)["editing"])
        inp.press("Escape")
        g.run(100)
    check("%s rounds: no hint is left after Escape" % (label), g.ev(HINT) is None)


def main(target):
    with sync_playwright() as pw:
        for label, viewport in (("phone", (390, 800)), ("desktop", (1280, 800))):
            for screen in ("options", "practice", "versus setup"):
                g = Game(pw, target, virtual_clock=False, storage=STORAGE, seed=5, viewport=viewport)
                g.run(800)
                open_screen(g, SCREENS[screen])
                for scr, attr, key, accepted, refused in CASES:
                    if scr == screen:
                        run_case(g, scr, attr, key, accepted, refused, label)
                for scr, attr, key, tiny, extra, hint in PRECISION:
                    if scr == screen:
                        run_precision(g, attr, key, tiny, extra, hint, label)
                if screen == "versus setup":
                    run_text(g, label)
                errs = g.ev("()=>window.__errors ? window.__errors.length : 0")
                check("%s %s: no page errors" % (label, screen), not errs, errs)
                g.close()
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
