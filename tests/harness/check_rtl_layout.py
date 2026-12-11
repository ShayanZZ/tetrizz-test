#!/usr/bin/env python3
"""Phase 10e-4b: the page in a right-to-left language.

Shows the page in a throw-away right-to-left language (the English table with every word replaced by
Arabic letters of the same length, so lengths and joins are realistic) and checks, on every menu
screen at a desktop and a phone size:

- the menus mirror: the sticky bar's BACK is on the right and SAVE on the left, labels sit right of
  their controls, nothing scrolls sideways;
- the controls that are read as a number line keep their order (minus, value, plus) and sliders fill
  from the left;
- the game keeps its layout: `main`, the touch layers and the replay controls stay left-to-right and
  the boxes of the playfield columns do not move by a pixel from English;
- letter-spacing is off for Arabic text and kept for the brand; drop-down arrows are on the left;
- the BACK arrow is turned around, and the Board Library window's steppers and arrows keep their order.

With --only desktop|phone it runs one size. With --shots DIR it writes one image per screen, English on the left and right-to-left on the right.
Needs the single-file build. Exit 0 = pass.
"""
import pathlib
import re
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE, SCREENS, open_screen

results = []
VARIANTS = {"desktop": dict(viewport=(1280, 720), mobile=False), "phone": dict(viewport=(390, 844), mobile=True)}
META = {"id": "fa", "name": "فارسی تست", "dir": "rtl"}
TABLE_JS = """()=>{
  const en = __h.i18n.english();
  const L = "ابتجحخدرزسشصعغفقكلمنهوي";
  const keep = /(\\{[^}]*\\}|<[^>]*>|&[#a-z0-9]+;)/;
  const word = (w) => { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    let o = ""; for (let i = 0; i < w.length; i++) { h = (h * 1103515245 + 12345) >>> 0; o += L[h % L.length]; } return o; };
  const out = {};
  for (const [k, v] of Object.entries(en)) {
    if (/,\\s*(plural|select|selectordinal)\\s*,/.test(v)) { out[k] = v; continue; }
    out[k] = v.split(keep).map((p, i) => (i % 2 ? p : p.replace(/[A-Za-z]+/g, word))).join("");
  }
  return out;
}"""
VS_CFG = {"diff": 6, "pps": 3, "rounds": 1, "submode": "battle", "autoPps": False,
          "players": [{"type": "user", "dev": "key"}, {"type": "bot", "dev": "key", "diff": 6, "autoPps": False, "pps": 3}]}
ACTIVE = "#ovStart .menu-screen.active"

MEASURE_JS = """(A)=>{
  const q = (s, r) => (r || document).querySelector(s);
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return {l: r.left, r: r.right, t: r.top, b: r.bottom}; };
  const cs = (el, p) => (el ? getComputedStyle(el)[p] : null);
  const scr = q(A);
  const bar = q('.sticky-bar', scr);
  const step = scr ? [...scr.querySelectorAll('.step')].find((x) => x.querySelector('button[data-d]') && x.getBoundingClientRect().width > 0) : null;
  const slider = q('.slider', scr);
  return {
    docOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    bodyOverflow: scr ? (q('.screen-body', scr) ? q('.screen-body', scr).scrollWidth > q('.screen-body', scr).clientWidth + 1 : false) : null,
    back: bar ? box(q('.back-btn', bar)) : null,
    save: bar ? box(q('.save-btn', bar)) : null,
    title: bar ? box(q('.bar-title', bar)) : null,
    backArrow: bar && q('.back-btn', bar) ? getComputedStyle(q('.back-btn', bar), '::before').content : null,
    barSpacing: bar ? cs(q('.bar-title', bar), 'letterSpacing') : null,
    stepLabel: step ? box(q('.lb', step)) : null,
    stepCtl: step ? box(q('.ctl', step)) : null,
    minus: step ? box(q('button[data-d^="-"]', step)) : null,
    val: step ? box(q('.val', step)) : null,
    plus: step ? box(q('button[data-d]:not([data-d^="-"])', step)) : null,
    sliderDir: slider ? cs(slider, 'direction') : null,
    selectPos: q('.lang-select', scr) ? cs(q('.lang-select', scr), 'backgroundPosition') : null,
    mainDir: cs(q('main'), 'direction'), touchDir: cs(q('#touch'), 'direction'),
    brandSpacing: cs(q('.brand .name, .brand span, .brand'), 'letterSpacing'),
  };
}"""
COLS_JS = """()=>['.col-left','.col-right','#board','#cv','canvas'].map((s) => { const e = document.querySelector(s);
  if (!e) return null; const r = e.getBoundingClientRect(); return [s, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })"""


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail and not ok else ""))


def new_game(pw, target, **kw):
    storage = dict(PROFILE, tetris_ipop="9999999999999")
    g = Game(pw, target, virtual_clock=False, storage=storage, seed=5, **kw)
    g.run(800)
    return g


def montage(left, right, out):
    from PIL import Image
    a, b = Image.open(left), Image.open(right)
    gap = 12
    img = Image.new("RGB", (a.width + b.width + gap, max(a.height, b.height)), (60, 60, 60))
    img.paste(a, (0, 0)); img.paste(b, (a.width + gap, 0))
    if img.width > 1800:
        img = img.resize((1800, int(img.height * 1800 / img.width)), Image.LANCZOS)
    img.save(out)


def screens(pw, target, label, cfg, shots):
    g = new_game(pw, target, **cfg)
    table = g.ev(TABLE_JS)
    check(label + ": the throw-away table has every key", len(table) == len(g.ev("()=>__h.i18n.keys()")))
    for name, path in SCREENS.items():
        tag = "%s %s" % (label, name)
        if not open_screen(g, path):
            check(tag + ": opens", False)
            continue
        en = g.ev(MEASURE_JS, ACTIVE)
        if shots:
            g.page.screenshot(path="%s/%s-%s-en.png" % (shots, label, name.replace(" ", "_")))
        g.ev("(a)=>__h.i18n.use(a[0], a[1])", [table, META])
        g.run(450)
        rt = g.ev(MEASURE_JS, ACTIVE)
        if shots:
            base = "%s/%s-%s" % (shots, label, name.replace(" ", "_"))
            g.page.screenshot(path=base + "-rtl.png")
            montage(base + "-en.png", base + "-rtl.png", base + ".png")
        check(tag + ": the document is rtl", g.ev("()=>document.documentElement.dir") == "rtl")
        check(tag + ": nothing scrolls sideways", not rt["docOverflow"] and not rt["bodyOverflow"], str(rt["docOverflow"]) + " " + str(rt["bodyOverflow"]))
        check(tag + ": the game surface stays left-to-right", rt["mainDir"] == "ltr" and rt["touchDir"] == "ltr", "%s %s" % (rt["mainDir"], rt["touchDir"]))
        if rt["back"] and rt["save"] and rt["title"]:
            check(tag + ": BACK is right of the title, SAVE left of it",
                  rt["back"]["l"] > rt["title"]["l"] and rt["save"]["r"] < rt["title"]["r"], "%s %s %s" % (rt["back"], rt["title"], rt["save"]))
            check(tag + ": the sticky bar's title has no letter-spacing", rt["barSpacing"] == "normal", rt["barSpacing"])
            check(tag + ": the BACK arrow points left in English and right in RTL", '‹' in (en["backArrow"] or "") and '›' in (rt["backArrow"] or ""), "%s -> %s" % (en["backArrow"], rt["backArrow"]))
        if rt["stepLabel"] and rt["stepCtl"]:
            check(tag + ": a stepper's label is right of its controls", rt["stepLabel"]["l"] > rt["stepCtl"]["l"], "%s %s" % (rt["stepLabel"], rt["stepCtl"]))
            check(tag + ": a stepper keeps minus, value, plus from left to right",
                  rt["minus"]["l"] < rt["val"]["l"] < rt["plus"]["l"], "%s %s %s" % (rt["minus"], rt["val"], rt["plus"]))
        if rt["sliderDir"]:
            check(tag + ": a slider runs left to right", rt["sliderDir"] == "ltr", rt["sliderDir"])
        if rt["selectPos"]:
            halves = [float(x) for x in re.findall(r"([\d.]+)px", rt["selectPos"] or "")]
            check(tag + ": the language list's arrow is on the left, its two halves in order (left half first)",
                  len(halves) == 2 and halves[0] < halves[1] < 30, rt["selectPos"])
        check(tag + ": the brand keeps its letter-spacing", rt["brandSpacing"] == en["brandSpacing"], "%s -> %s" % (en["brandSpacing"], rt["brandSpacing"]))
    g.close()


def game_surface(pw, target, label, cfg, start):
    """The boxes of the game's columns and canvases do not move when only the direction changes."""
    g = new_game(pw, target, **cfg)
    g.ev(start[0], start[1])
    g.run(1500)
    before = g.ev(COLS_JS)
    g.ev("(m)=>__h.i18n.use({}, m)", META)        # no words changed: only the direction differs
    g.run(500)
    after = g.ev(COLS_JS)
    check(label + ": the boxes of the columns and canvases are the same as in English", before == after, "%s -> %s" % (before, after))
    check(label + ": the page really is right-to-left", g.ev("()=>document.documentElement.dir") == "rtl")
    g.close()


LIB_JS = """()=>{const o = document.getElementById('ovCapture'); o.classList.remove('hidden'); o.removeAttribute('inert');
  o.querySelectorAll('.hidden').forEach((e) => e.classList.remove('hidden'));
  const r = document.querySelector('.cap-adj-row'); let e = r;
  while (e && e !== document.body) { if (getComputedStyle(e).display === 'none') e.style.display = 'block'; e = e.parentElement; }
  const L = (s) => { const x = document.querySelector(s); return x ? Math.round(x.getBoundingClientRect().left) : null; };
  const row = document.getElementById('capPcM').closest('.cap-adj-row');
  return {sizeM: L('[data-nbstep="W:-1"]'), sizeV: L('#nbW'), sizeP: L('[data-nbstep="W:1"]'),
          sizeM2: L('[data-nbstep="H:-1"]'), sizeV2: L('#nbH'), sizeP2: L('[data-nbstep="H:1"]'),
          colM: L('#capPcM'), colV: L('#capPcV'), colP: L('#capPcP'), colLb: Math.round(row.querySelector('.lb').getBoundingClientRect().left),
          moveL: L('#capPsL'), moveR: L('#capPsR')};
}"""


def library_window(pw, target, label, cfg):
    """The Board Library window: its size row and the capture rows keep their physical order."""
    g = new_game(pw, target, **cfg)
    g.ev("(a)=>__h.i18n.use({}, a)", META)
    g.run(400)
    m = g.ev(LIB_JS)
    g.run(300)
    check(label + " library: both size steppers read minus, value, plus from left to right",
          m["sizeM"] < m["sizeV"] < m["sizeP"] and m["sizeM2"] < m["sizeV2"] < m["sizeP2"], str(m))
    check(label + " library: the width stepper is left of the height stepper, as in English", m["sizeP"] < m["sizeM2"], str(m))
    check(label + " library: the capture rows read minus, value, plus, with the label at the right end",
          m["colM"] < m["colV"] < m["colP"] < m["colLb"], str(m))
    check(label + " library: the arrow that moves the selection left is on the left", m["moveL"] < m["moveR"], str(m))
    g.close()


def main():
    args = sys.argv[1:]
    shots = None
    if "--shots" in args:
        i = args.index("--shots"); shots = args[i + 1]; del args[i:i + 2]
        pathlib.Path(shots).mkdir(parents=True, exist_ok=True)
    only = None
    if "--only" in args:
        i = args.index("--only"); only = args[i + 1]; del args[i:i + 2]
    target = args[0] if args else "apps/web/dist-single/TetriZZ.html"
    with sync_playwright() as pw:
        for label, cfg in VARIANTS.items():
            if only and label != only:
                continue
            screens(pw, target, label, cfg, shots)
            game_surface(pw, target, label + " solo game", cfg, ("()=>__h.startSolo('endless')", None))
            game_surface(pw, target, label + " versus match", cfg, ("(c)=>__h.startVs(c)", VS_CFG))
            library_window(pw, target, label, cfg)
    print("%d/%d checks passed" % (sum(results), len(results)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
