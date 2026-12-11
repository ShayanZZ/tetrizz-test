"""Records the text a versus match writes (Phase 10e-3b): the ROUND banner at the start, the HUD's
ROUND label, ROUND WON / ROUND LOST on every board, and at the end of a match VICTORY / DEFEAT,
the result screen's title (`P1 WINS`), its row per player (name, ` · HUMAN`, `(LV n)`, the row's tooltip and
the three short stats) and the nine stat boxes of the selected player, for all five versus modes
(battle, wide, endless, ultra, sprint).

Usage:
  dump_versus_text.py <build.html> <out.json> [--pseudo]
      Writes {step: text}. With --pseudo the page shows the test language ("pseudo") first.
  dump_versus_text.py --compare <before.json> <after.json>
      Prints every step whose text differs. Exit 0 = identical.
Needs the single-file build (the `__h` hook). The hook of both builds must have `text.vs` (the
`harness-hook.ts` of 10e-3b); to compare against an older build, give it the same hook.
"""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE

MODES = ["battle", "wide", "endless", "ultra", "sprint"]

READ_HUD = """() => {
  const q = (id) => { const e = document.getElementById(id); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; };
  return { hud: q('vsRoundLbl'), hud2: q('vsRoundLbl2'), banners: window.__h.text.vs.banners().map((b) => (b || '').replace(/\\s+/g, ' ').trim()) };
}"""

READ_END = """() => {
  const q = (id) => { const e = document.getElementById(id); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; };
  const out = { title: q('overTitle'), headline: q('finalScore'), headlineLabel: q('bestLine') };
  out.boxes = [...document.querySelectorAll('#ovOver .gstats .gs')].map((b) => ({
    shown: b.style.display !== 'none', v: (b.querySelector('.v') || {}).textContent, k: (b.querySelector('.k') || {}).textContent }));
  out.rows = [...document.querySelectorAll('#vsFinal .vfr')].map((r) => ({
    slot: r.dataset.slot, cls: r.className, tip: r.getAttribute('title'), html: r.innerHTML }));
  out.banners = window.__h.text.vs.banners().map((b) => (b || '').replace(/\\s+/g, ' ').trim());
  return out;
}"""

CUM = [
    {"atk": 31, "recv": 12, "score": 123456, "lines": 44, "pieces": 120, "ms": 95000, "combo": 6, "lvl": 5},
    {"atk": 12, "recv": 31, "score": 54321, "lines": 20, "pieces": 90, "ms": 95000, "combo": 2, "lvl": 3},
    {"atk": 0, "recv": 0, "score": 0, "lines": 0, "pieces": 0, "ms": 0, "combo": 0, "lvl": 1},
    {"atk": 5, "recv": 7, "score": 999, "lines": 3, "pieces": 10, "ms": 20000, "combo": 1, "lvl": 1},
]


def config(mode):
    bot7 = {"type": "bot", "dev": "key", "diff": 7, "autoPps": False, "pps": 1}
    bot3 = {"type": "bot", "dev": "key", "diff": 3, "autoPps": False, "pps": 1}
    return {"diff": 7, "pps": 1, "rounds": 3, "submode": mode, "autoPps": False,
            "players": [{"type": "user", "dev": "key"}, bot7, bot3, {"type": "user", "dev": "mouse"}]}


OBSERVE = """() => {
  window.__bl = [];
  const seen = new Set();
  for (const b of window.__h.text.vs.elements()) {
    if (!b || seen.has(b)) continue;
    seen.add(b);
    new MutationObserver(() => {
      const t = b.textContent.replace(/\\s+/g, ' ').trim();
      if (t && window.__bl[window.__bl.length - 1] !== t) window.__bl.push(t);
    }).observe(b, { childList: true, characterData: true, subtree: true });
  }
}"""


def start(g, mode):
    g.ev("(c)=>window.__h.startVs(c)", config(mode))
    g.ev(OBSERVE)
    for _ in range(100):
        if g.ev("()=>window.__h.vsSnap().state") == "playing":
            return True
        g.run(100)
    return False


def record(target, pseudo=False):
    """Plays the steps and returns {step: text}."""
    res = {}
    with sync_playwright() as pw:
        for mode in MODES:
            g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999", tetris_mouse="1"), seed=4)
            g.run(800)
            if pseudo:
                g.ev("()=>window.__h.i18n.pseudo()")
            if not start(g, mode):
                res[mode + " start"] = "the match did not start"
                g.close()
                continue
            first = g.ev(READ_HUD)
            first["bannerLog"] = g.ev("()=>window.__bl")
            res[mode + " round 1 start"] = first
            g.ev("()=>window.__h.text.vs.roundEnd(0)")
            g.run(120)
            res[mode + " round end"] = g.ev(READ_HUD)
            if mode == "battle":
                # the real next round: the timer starts it, the countdown runs, then the ROUND 2 banner
                g.run(9000)
                nxt = g.ev(READ_HUD)
                nxt["bannerLog"] = g.ev("()=>window.__bl")
                nxt["state"] = g.ev("()=>window.__h.vsSnap().state")
                res[mode + " round 2 begins"] = nxt
            g.ev("()=>window.__h.text.vs.setRound(2)")
            res[mode + " round 2 label"] = g.ev(READ_HUD)
            # the numbers are set after the rounds ended: a round adds its real elapsed time to them
            for slot, cum in enumerate(CUM):
                g.ev("([s,c])=>window.__h.text.vs.setCum(s,c)", [slot, cum])
            g.ev("()=>window.__h.text.vs.setWins([2, 1, 0, 0])")
            g.ev("()=>window.__h.text.vs.matchEnd(0)")
            g.run(200)
            res[mode + " match end"] = g.ev(READ_END)
            # a click on another player's row shows that player's numbers
            g.ev("()=>{const r=document.querySelectorAll('#vsFinal .vfr')[1]; if (r) r.click();}")
            g.run(150)
            res[mode + " second row selected"] = g.ev(READ_END)
            if g.errors:
                res[mode + " page errors"] = g.errors
            g.close()
    return res


def dump(target, out, pseudo=False):
    res = record(target, pseudo)
    pathlib.Path(out).write_text(json.dumps(res, indent=1, ensure_ascii=False, sort_keys=True))
    print("recorded %d steps" % len(res))


def compare(a, b):
    ra, rb = json.loads(pathlib.Path(a).read_text()), json.loads(pathlib.Path(b).read_text())
    bad = 0
    for key in sorted(set(ra) | set(rb)):
        if ra.get(key) != rb.get(key):
            bad += 1
            print("[DIFF] %s\n   before: %s\n   after:  %s" % (key, json.dumps(ra.get(key), ensure_ascii=False)[:600], json.dumps(rb.get(key), ensure_ascii=False)[:600]))
    print("%d steps, %d differ" % (len(set(ra) | set(rb)), bad))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    if sys.argv[1] == "--compare":
        compare(sys.argv[2], sys.argv[3])
    else:
        dump(sys.argv[1], sys.argv[2], "--pseudo" in sys.argv)
