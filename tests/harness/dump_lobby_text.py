"""Records the words of the versus setup screen and of a versus match's HUD (Phase 10e-3d): the
player cards (USER / BOT / OFF, HUMAN / CPU / EMPTY, KEYBOARD / MOUSE, the two controller notes), the
bot rows (CPU n, LEVEL, AUTO PPS, BOT PPS, ON / OFF, AUTO, the reset tooltip), the target strategy
button for all five choices, the phone's TOUCH / SWIPE buttons,
and in a running match the labels above each station's score (SCORE or ATTACK, LEVEL or APM, LINES)
everything the two extra arenas of a four-player match say (headings, stat labels, the names a
screen reader reads) and the countdown's GO on their banners.

Usage:
  dump_lobby_text.py <build.html> <out.json> [--pseudo]
      Writes {step: text}. With --pseudo the page shows the test language (\"pseudo\") first.
  dump_lobby_text.py --compare <before.json> <after.json>
      Prints every step whose text differs. Exit 0 = identical.
Needs the single-file build (the `__h` hook). Every step is recorded from the page's own DOM, so
an older build (the 10e-3c one) can be recorded as it is and compared.
"""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE

READ_SETUP = """() => {
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const lobby = document.querySelector('#ovStart .menu-screen.active .mp-lobby') || document.querySelector('.mp-lobby');
  const cards = lobby ? [...lobby.querySelectorAll('.mp-card')].map((c) => ({
    cls: c.className,
    head: norm(c.querySelector('.mp-head').textContent),
    types: [...c.querySelectorAll('.mp-type-btn')].map((b) => norm(b.textContent) + (b.classList.contains('on') ? '*' : '')),
    devs: [...c.querySelectorAll('.mp-devs button')].map((b) => norm(b.textContent) + (b.classList.contains('on') ? '*' : '')),
    note: c.querySelector('.mp-devs .mp-dev-none') ? c.querySelector('.mp-devs .mp-dev-none').innerHTML : null,
  })) : null;
  const steps = document.getElementById('botSettingsSteps');
  const bots = steps ? [...steps.children].map((e) => ({
    cls: e.className, text: norm(e.textContent),
    tips: [...e.querySelectorAll('[title]')].map((b) => b.getAttribute('title')),
  })) : null;
  const toggles = [...document.querySelectorAll('[data-vtgl]')].map((b) => b.dataset.vtgl + '=' + norm(b.textContent));
  return { cards, bots, toggles };
}"""

READ_HUD = """() => {
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const ids = ['pScoreH3', 'lvlK', 'lnK', 'botScoreH3', 'bLvlK', 'bLnK', 'st2ScoreH3', 'st2LvlK', 'st2LnK', 'st3ScoreH3', 'st3LvlK', 'st3LnK'];
  const hud = {};
  for (const id of ids) { const e = document.getElementById(id); hud[id] = e ? norm(e.textContent) : null; }
  const arena = (id) => {
    const a = document.getElementById(id);
    if (!a) return null;
    const out = [];
    const walk = (e) => {
      const label = e.getAttribute && e.getAttribute('aria-label');
      if (label) out.push(['aria', e.tagName.toLowerCase(), label]);
      if (!e.children.length) {
        const t = norm(e.textContent);
        if (t && !/^[\\d.:,\\-\\u2014]+$/.test(t)) out.push(['text', e.id || e.className || e.tagName, t]);
      }
      for (const c of e.children) walk(c);
    };
    walk(a);
    return out;
  };
  return { hud, arena2: arena('arena2'), arena3: arena('arena3') };
}"""

CLICK = """(sel) => { const e = document.querySelector(sel); if (!e) return false; e.click(); return true; }"""


def vs_config(players, mode="battle", target="lowest"):
    return json.dumps({"diff": 7, "pps": 1, "rounds": 3, "submode": mode, "autoPps": False,
                       "target": target, "players": players})


BOT7 = {"type": "bot", "dev": "key", "diff": 7, "autoPps": False, "pps": 1}
BOT3_AUTO = {"type": "bot", "dev": "key", "diff": 3, "autoPps": True, "pps": 2.5}


def prepare(pw, target, storage, pseudo, mobile=False):
    viewport = (390, 844) if mobile else (1280, 720)
    g = Game(pw, target, viewport=viewport, mobile=mobile, virtual_clock=False,
             storage=dict(PROFILE, tetris_ipop="9999999999999", **storage), seed=4)
    g.run(800)
    if pseudo:
        g.ev("()=>window.__h.i18n.pseudo()")
    return g


def open_setup(g):
    for step in ("multiplayer", "local"):
        ok = g.ev("(s)=>{const b=document.querySelector('#ovStart .menu-screen.active [data-nav=\"'+s+'\"],#ovStart .menu-screen.active [data-mode=\"'+s+'\"]'); if(!b) return false; b.click(); return true;}", step)
        if not ok:
            return False
        g.run(150)
    return True


def setup_steps(pw, target, pseudo):
    res = {}
    # desktop: keyboard and mouse both owned by a human, two bots (one on AUTO PPS)
    players = [{"type": "user", "dev": "key"}, BOT7, BOT3_AUTO, {"type": "user", "dev": "mouse"}]
    g = prepare(pw, target, {"tetris_vsbot": vs_config(players), "tetris_mouse": "1"}, pseudo)
    if not open_setup(g):
        res["setup"] = "the Versus setup screen did not open"
        g.close()
        return res
    res["setup: two humans and two bots"] = g.ev(READ_SETUP)
    # no controller is free: a bot cannot become a human, the card says so, then the note goes away
    g.ev(CLICK, '.mp-type-btn[data-slot="2"][data-type="user"]')
    g.run(150)
    res["setup: no free controller"] = g.ev(READ_SETUP)
    g.run(2800)
    res["setup: the note has gone"] = g.ev(READ_SETUP)
    # empty slots
    g.ev(CLICK, '.mp-type-btn[data-slot="3"][data-type="off"]')
    g.run(150)
    res["setup: slot 4 empty"] = g.ev(READ_SETUP)
    g.ev(CLICK, '.mp-type-btn[data-slot="2"][data-type="off"]')
    g.run(150)
    res["setup: slots 3 and 4 empty, one bot"] = g.ev(READ_SETUP)
    g.ev(CLICK, '.mp-type-btn[data-slot="2"][data-type="user"]')
    g.run(150)
    res["setup: slot 3 a human again"] = g.ev(READ_SETUP)
    # the bot rows: AUTO PPS switched on and off for the first bot
    g.ev(CLICK, '[data-bot-step][data-slot="1"][data-key="autoPps"] .tgl')
    g.run(100)
    res["setup: bot 2 on AUTO PPS"] = g.ev(READ_SETUP)
    g.ev(CLICK, '[data-bot-step][data-slot="1"][data-key="autoPps"] .tgl')
    g.run(100)
    res["setup: bot 2 off AUTO PPS"] = g.ev(READ_SETUP)
    # the target strategy is a drop-down: open it and take each of its five entries in turn.
    # Every setup screen has a copy of the button; only the one on screen can open the list.
    for i in range(5):
        g.ev("""()=>[...document.querySelectorAll('[data-vtgl="target"]')].find((e)=>e.offsetParent).click()""")
        g.run(80)
        g.ev("(i)=>document.querySelectorAll('.dd-opt')[i].click()", i)
        g.run(80)
        res["setup: target after click %d" % (i + 1)] = g.ev("()=>document.querySelector('[data-vtgl=\"target\"]').textContent.trim()")
    # a toggle of the rules
    g.ev(CLICK, '[data-vtgl="reverse"]')
    g.run(80)
    res["setup: a rule switched"] = g.ev(READ_SETUP)["toggles"]
    if g.errors:
        res["setup: page errors"] = g.errors
    g.close()
    # a phone: TOUCH and SWIPE next to the controller buttons
    g = prepare(pw, target, {"tetris_vsbot": vs_config([{"type": "user", "dev": ""}, BOT7, {"type": "off", "dev": ""}, {"type": "off", "dev": ""}])}, pseudo, mobile=True)
    if open_setup(g):
        res["phone: cards"] = g.ev(READ_SETUP)
        g.ev(CLICK, '.mp-dev-btn[data-slot="0"][data-toggle="touch"]')
        g.run(100)
        res["phone: touch switched"] = g.ev(READ_SETUP)
    else:
        res["phone"] = "the Versus setup screen did not open"
    if g.errors:
        res["phone: page errors"] = g.errors
    g.close()
    return res


def match_steps(pw, target, pseudo):
    res = {}
    for mode in ("battle", "endless"):
        players = [{"type": "user", "dev": "key"}, BOT7, BOT3_AUTO, {"type": "user", "dev": "mouse"}]
        g = prepare(pw, target, {"tetris_mouse": "1"}, pseudo)
        g.ev("(c)=>window.__h.startVs(c)", json.loads(vs_config(players, mode)))
        started = False
        for _ in range(100):
            if g.ev("()=>window.__h.vsSnap().state") == "playing":
                started = True
                break
            g.run(100)
        if not started:
            res[mode + ": match"] = "the match did not start"
            g.close()
            continue
        g.run(400)
        res[mode + ": four players"] = g.ev(READ_HUD)
        if g.errors:
            res[mode + ": page errors"] = g.errors
        g.close()
    # the solo HUD: SCORE, LEVEL, LINES
    g = prepare(pw, target, {}, pseudo)
    g.ev("()=>window.__h.startSolo('endless')")
    g.run(2500)
    solo = g.ev(READ_HUD)
    res["solo endless: HUD labels"] = {k: solo["hud"][k] for k in ("pScoreH3", "lvlK", "lnK")}
    if g.errors:
        res["solo: page errors"] = g.errors
    g.close()
    return res


def record(target, pseudo=False):
    res = {}
    with sync_playwright() as pw:
        res.update(setup_steps(pw, target, pseudo))
        res.update(match_steps(pw, target, pseudo))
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
            print("[DIFF] %s\n   before: %s\n   after:  %s" % (key, json.dumps(ra.get(key), ensure_ascii=False)[:700], json.dumps(rb.get(key), ensure_ascii=False)[:700]))
    print("%d steps, %d differ" % (len(set(ra) | set(rb)), bad))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if "--compare" in sys.argv:
        compare(args[0], args[1])
    elif len(args) == 2:
        dump(args[0], args[1], "--pseudo" in sys.argv)
    else:
        print(__doc__)
        sys.exit(2)
