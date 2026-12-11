"""Records the text a running game writes (Phase 10e-3a): the names of a lock (every row count, spins
and minis for every piece), the action line and the chips for a SINGLE with a perfect clear and for a
TETRIS with back-to-back and a combo, the result screen of every solo mode (GAME OVER, CLEAR!, TIME'S UP!,
BEST with and without a new record, no records in practice) and the two windows that ask before
leaving (unsaved Options changes).

Usage:
  dump_game_text.py <build.html> <out.json> [--pseudo]
      Writes {step: text}. With --pseudo the page shows the test language (\"pseudo\") first.
  dump_game_text.py --compare <before.json> <after.json>
      Prints every step whose text differs. Exit 0 = identical.
Needs the single-file build (the `__h` hook). The hook of both builds must have `text` (the
`harness-hook.ts` of 10e-3a); to compare against an older build, give it the same hook.
"""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE, open_screen


READ_ACTION = """() => {
  const q = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : null; };
  const banners = [...document.querySelectorAll('[id*="anner"]')].map((e) => e.id + '=' + e.innerText.replace(/\\s+/g, ' ').trim()).filter((s) => !s.endsWith('='));
  return { action: q('#actionLine'), combo: q('#comboChip'), b2b: q('#b2bChip'), banners: banners.join(' | ') };
}"""

READ_OVER = """() => {
  const q = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : null; };
  const ids = ['overTitle', 'bestLine', 'finalScore', 'fLevelK', 'fLevel', 'fLinesK', 'fLines', 'fComboK', 'fCombo',
               'fTimeK', 'fTime', 'fPiecesK', 'fPieces', 'fPpsK', 'fPps'];
  const out = {};
  for (const id of ids) out[id] = q('#' + id);
  out.bestHtml = document.getElementById('bestLine').innerHTML;
  const go = document.querySelector('#goText span');
  out.goText = go ? go.textContent : null;
  return out;
}"""

SETUP_PIECE = """(a) => {
  const h = window.__h;
  const rows = h.board().length, cols = h.board()[0].length;
  const cells = [];
  for (const r of a.rows) for (let c = 0; c < cols; c++) if (!a.gap.includes(c)) cells.push([rows - 1 - r, c, 3]);
  h.text.setCells(cells);
  h.text.setGame(Object.assign({ piece: { type: 0, rot: a.rot, x: a.x, y: 0, lockT: 0, lockResets: 0, lastRotate: null, softSounded: false } }, a.game));
  h.act('drop');
}"""


def start(g, mode):
    """Starts a solo game and waits (real time) until the countdown is over and the game is playing."""
    g.ev("(m)=>{window.__h.startSolo(m)}", mode)
    for _ in range(100):
        if g.ev("()=>window.__h.snap().state") == "playing":
            return
        g.run(200)
    raise RuntimeError("the game did not start: " + mode)


def result(g, mode, fields):
    start(g, mode)
    g.ev("(f)=>{window.__h.text.setGame(f); window.__h.gameOver();}", fields)
    g.run(300)
    data = g.ev(READ_OVER)
    g.ev("()=>{window.__h.quitToMenu()}")
    g.run(300)
    return data


def record(target, pseudo=False):
    """Plays the steps and returns {step: text}."""
    res = {}
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
        g.run(800)
        if pseudo:
            g.ev("()=>window.__h.i18n.pseudo()")
        for rows in range(0, 5):
            for kind, spin in (("plain", None), ("spin", {"mini": False}), ("mini", {"mini": True})):
                names = [g.ev("([n,s,t])=>window.__h.text.lockLabel(n,s,t)", [rows, spin, t]) for t in range(7)]
                res["lock %d %s" % (rows, kind)] = names
        # SINGLE that leaves an empty board: PERFECT CLEAR, with points only
        start(g, "endless")
        g.ev(SETUP_PIECE, {"rows": [0], "gap": [3, 4, 5, 6], "rot": 0, "x": 3, "game": {}})
        g.run(150)
        res["single perfect clear"] = g.ev(READ_ACTION)
        g.ev("()=>{window.__h.quitToMenu()}")
        g.run(300)
        # TETRIS with a back-to-back chain and a combo
        start(g, "endless")
        g.ev(SETUP_PIECE, {"rows": [0, 1, 2, 3], "gap": [9], "rot": 1, "x": 7, "game": {"b2bChain": 1, "combo": 2}})
        g.run(150)
        res["tetris b2b combo"] = g.ev(READ_ACTION)
        g.ev("()=>{window.__h.quitToMenu()}")
        g.run(300)
        base = {"score": 12345, "lines": 12, "level": 2, "pieces": 60, "playMs": 45000, "maxCombo": 3}
        res["endless new best"] = result(g, "endless", base)
        res["endless not best"] = result(g, "endless", dict(base, score=500))
        res["ultra no score"] = result(g, "ultra", dict(base, score=0))
        res["sprint clear"] = result(g, "sprint", dict(base, lines=40, playMs=62000))
        res["sprint clear again slower"] = result(g, "sprint", dict(base, lines=40, playMs=70000))
        res["sprint over"] = result(g, "sprint", dict(base, lines=12))
        res["ultra"] = result(g, "ultra", base)
        res["practice"] = result(g, "practice", base)
        g.errors and res.__setitem__("page errors", g.errors)
        g.close()
        # the window that asks before leaving Options with changes
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
        g.run(800)
        if not open_screen(g, ["options"]):
            print("[FAIL] options does not open")
            sys.exit(1)
        if pseudo:
            g.ev("()=>window.__h.i18n.pseudo()")
        g.ev("()=>{document.querySelector('.menu-screen.active [data-ghost]').click()}")
        g.run(200)
        # GHOST PIECE is a drop-down: that click opens its list, and picking another entry is the change
        g.ev("()=>{document.querySelector('.dd-opt:not([aria-selected=true])').click()}")
        g.run(200)
        g.ev("()=>{document.querySelector('.menu-screen.active [data-back]').click()}")
        g.run(400)
        res["options unsaved confirm"] = g.ev("""() => {
          const m = document.getElementById('cfModal');
          const buttons = [...m.querySelectorAll('button')].filter((b) => b.offsetParent !== null).map((b) => b.innerText.trim());
          return { open: m.classList.contains('show') || m.offsetParent !== null, text: m.innerText.replace(/\\s+/g, ' ').trim(), html: (m.querySelector('.cf-msg') || m).innerHTML, buttons: buttons };
        }""")
        res["page errors 2"] = g.errors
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
            print("[DIFF] %s\n   before: %s\n   after:  %s" % (key, json.dumps(ra.get(key), ensure_ascii=False)[:400], json.dumps(rb.get(key), ensure_ascii=False)[:400]))
    print("%d steps, %d differ" % (len(set(ra) | set(rb)), bad))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    if sys.argv[1] == "--compare":
        compare(sys.argv[2], sys.argv[3])
    else:
        dump(sys.argv[1], sys.argv[2], "--pseudo" in sys.argv)
