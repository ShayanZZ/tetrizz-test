"""Checks the shared dialogs (confirm window, toast) and when the install dialog is offered.
Usage: check_dialogs.py <build.html | dist-directory>
- install offer: not at load; opens over the result screen of a finished game; a quick retry or a
  new game cancels it; an answered offer stays away for the saved time
- confirm window: clearing scores, deleting a replay and quitting a paused game ask first; CANCEL and
  Escape change nothing, OK and Enter act
- replay list full: saving asks, names the oldest replay, CANCEL keeps all, SAVE drops only the oldest
- toast: shows, does not block clicks, fades away
Real time, real input events. Exit code 0 = all checks pass."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game, ROOT

PROFILE = json.loads((ROOT / "tests/fixtures/legacy/profile-full.json").read_text())
results = []

POP_SHOWN = "()=>{const p=document.getElementById('installPop'); return !!p && !p.classList.contains('hidden');}"
RESULTS_SHOWN = "()=>{const o=document.getElementById('ovOver'); return !!o && !o.classList.contains('hidden');}"
SAVE_BTN_SHOWN = "()=>{const b=document.getElementById('saveReplayBtn'); return !!b && b.offsetParent!==null;}"
CONFIRM_OPEN = "()=>!document.getElementById('cfModal').hidden"
CONFIRM_TEXT = "()=>document.getElementById('cfText').textContent"
STATE = "()=>__h.snap().state"


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail else ""))


def watch(g):
    g.console_errors = []

    def on_console(msg):
        text = msg.text
        if msg.type == "error" and "Failed to load resource" not in text and "net::ERR" not in text:
            g.console_errors.append(text)

    g.page.on("console", on_console)


def no_errors(name, g):
    check(name + ": no page or console error", not g.errors and not g.console_errors, (g.errors + g.console_errors)[:3])


def wait_for(g, js, seconds=8.0, step=200):
    for _ in range(int(seconds * 1000 / step)):
        if g.ev(js):
            return True
        g.run(step)
    return False


def play_and_finish(g):
    """Starts an endless game, waits until it plays, then ends it."""
    g.ev("()=>__h.startSolo('endless')")
    started = wait_for(g, "()=>__h.snap().state==='playing'", 9)
    if started:
        g.ev("()=>__h.gameOver()")
    return started


def saved(g, key):
    return g.ev("(k)=>localStorage.getItem(k)", key)


def install_offer(pw, target):
    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "0"}, seed=3)
    watch(g)
    g.run(3000)
    check("install: not offered over the main menu at load", not g.ev(POP_SHOWN))

    check("install: a game starts", play_and_finish(g))
    g.run(1800)
    check("install: not offered before the result screen has had its moment", not g.ev(POP_SHOWN))
    shown = wait_for(g, POP_SHOWN, 6)
    check("install: offered after the finished game", shown)
    check("install: it opens over the result screen", g.ev(RESULTS_SHOWN))
    g.page.mouse.click(4, 4)
    g.run(300)
    check("install: closing the offer hides it", not g.ev(POP_SHOWN))
    until = int(saved(g, "tetris_ipop") or 0)
    now = g.ev("()=>Date.now()")
    check("install: closing it keeps it away for about a day", 0.9 * 864e5 < until - now < 1.1 * 864e5, until - now)

    check("install: a second game starts", play_and_finish(g))
    g.run(4600)
    check("install: not offered again while the saved time has not passed", not g.ev(POP_SHOWN))
    no_errors("install offer", g)
    g.close()

    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "0"}, seed=4)
    watch(g)
    g.run(800)
    check("install retry: a game starts", play_and_finish(g))
    g.run(1700)
    g.ev("()=>__h.startSolo('endless')")
    wait_for(g, "()=>__h.snap().state==='playing'", 9)
    g.run(4200)
    check("install retry: a quick retry cancels the offer", not g.ev(POP_SHOWN))
    check("install retry: nothing was saved", saved(g, "tetris_ipop") == "0", saved(g, "tetris_ipop"))
    no_errors("install retry", g)
    g.close()

    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "0"}, seed=5)
    watch(g)
    g.run(800)
    check("install cover: a game starts", play_and_finish(g))
    check("install cover: the offer opens", wait_for(g, POP_SHOWN, 6))
    g.ev("()=>__h.startSolo('endless')")
    g.run(500)
    check("install cover: a new game closes the offer", not g.ev(POP_SHOWN))
    until = int(saved(g, "tetris_ipop") or 0)
    now = g.ev("()=>Date.now()")
    check("install cover: and counts as not now (a day)", 0.9 * 864e5 < until - now < 1.1 * 864e5, until - now)
    no_errors("install cover", g)
    g.close()


def confirm_checks(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=6)
    watch(g)
    g.run(800)

    g.ev("()=>__h.showScreen('scores')")
    g.run(400)
    before = saved(g, "tetris_scores")
    opened = g.ev("()=>{const b=document.querySelector('.clearscores'); if(!b) return false; b.click(); return true;}")
    check("confirm: CLEAR on the scoreboard asks first", opened and g.ev(CONFIRM_OPEN), g.ev(CONFIRM_TEXT) if opened else "no button")
    g.page.click("#cfCancel")
    g.run(200)
    check("confirm: CANCEL closes it and keeps the scores", not g.ev(CONFIRM_OPEN) and saved(g, "tetris_scores") == before)
    g.ev("()=>document.querySelector('.clearscores').click()")
    g.run(200)
    g.page.keyboard.press("Escape")
    g.run(200)
    check("confirm: Escape closes it and keeps the scores", not g.ev(CONFIRM_OPEN) and saved(g, "tetris_scores") == before)
    g.ev("()=>document.querySelector('.clearscores').click()")
    g.run(200)
    g.page.click("#cfOk")
    g.run(300)
    check("confirm: OK clears the scores", not g.ev(CONFIRM_OPEN) and saved(g, "tetris_scores") != before)

    g.ev("()=>__h.showScreen('replays')")
    g.run(500)
    count = lambda: g.ev("()=>document.querySelectorAll('[data-replay-del]').length")
    n = count()
    check("confirm: the replay list has replays to delete", n >= 2, n)
    g.ev("()=>document.querySelector('[data-replay-del]').click()")
    g.run(200)
    check("confirm: deleting a replay asks first", g.ev(CONFIRM_OPEN), g.ev(CONFIRM_TEXT))
    g.page.click("#cfCancel")
    g.run(300)
    check("confirm: CANCEL keeps the replay", count() == n and not g.ev(CONFIRM_OPEN))
    g.ev("()=>document.querySelector('[data-replay-del]').click()")
    g.run(200)
    g.page.keyboard.press("Enter")
    g.run(500)
    check("confirm: Enter on OK deletes it", count() == n - 1, "%s -> %s" % (n, count()))

    g.ev("()=>__h.startSolo('endless')")
    check("confirm: a game starts", wait_for(g, "()=>__h.snap().state==='playing'", 9))
    g.ev("()=>__h.togglePause()")
    g.run(400)
    g.ev("()=>document.querySelector('#ovPause [data-nav=\"menu\"]').click()")
    g.run(300)
    check("confirm: MAIN MENU from a paused game asks first", g.ev(CONFIRM_OPEN) and "MAIN MENU" in g.ev(CONFIRM_TEXT), g.ev(CONFIRM_TEXT))
    g.page.click("#cfCancel")
    g.run(300)
    check("confirm: CANCEL keeps the game paused", g.ev(STATE) == "paused", g.ev(STATE))
    g.ev("()=>document.querySelector('#ovPause [data-nav=\"restart\"]').click()")
    g.run(300)
    check("confirm: RESTART from a paused game asks first", g.ev(CONFIRM_OPEN), g.ev(CONFIRM_TEXT))
    g.page.click("#cfCancel")
    g.run(300)
    check("confirm: CANCEL keeps the game paused (restart)", g.ev(STATE) == "paused", g.ev(STATE))
    g.ev("()=>document.querySelector('#ovPause [data-nav=\"menu\"]').click()")
    g.run(300)
    g.page.click("#cfOk")
    g.run(500)
    check("confirm: OK leaves the game", g.ev(STATE) != "paused", g.ev(STATE))
    no_errors("confirm", g)
    g.close()


def replay_full(pw, target):
    entry = json.loads(PROFILE["tetris_replays"])[0]
    entries = []
    for i in range(12):
        e = dict(entry, id="seed-%02d" % i, name="")
        entries.append(e)
    entries[-1]["name"] = "OLDEST ONE"
    storage = dict(PROFILE, tetris_replays=json.dumps(entries))
    g = Game(pw, target, virtual_clock=False, storage=storage, seed=7)
    watch(g)
    g.run(800)
    check("replay full: a game finishes", play_and_finish(g))
    check("replay full: the result screen has SAVE REPLAY", wait_for(g, SAVE_BTN_SHOWN, 6))
    g.page.click("#saveReplayBtn")
    g.run(300)
    text = g.ev(CONFIRM_TEXT) if g.ev(CONFIRM_OPEN) else ""
    check("replay full: saving a 13th replay asks first", "OLDEST ONE" in text and "12" in text, text)
    g.page.click("#cfCancel")
    g.run(300)
    kept = json.loads(saved(g, "tetris_replays"))
    check("replay full: CANCEL keeps all twelve", len(kept) == 12 and kept[-1]["id"] == "seed-11", [e["id"] for e in kept][-2:])
    label = g.ev("()=>document.getElementById('saveReplayBtn').textContent")
    check("replay full: and the button still offers SAVE", "SAVED" not in label.upper(), label)
    g.page.click("#saveReplayBtn")
    g.run(300)
    g.page.click("#cfOk")
    done = wait_for(g, "()=>JSON.parse(localStorage.getItem('tetris_replays')||'[]').every(e=>e.id!=='seed-11')", 6)
    after = json.loads(saved(g, "tetris_replays"))
    check("replay full: SAVE drops only the oldest and adds the new one",
          done and len(after) == 12 and not any(e["id"] == "seed-11" for e in after)
          and any(e["id"] == "seed-00" for e in after) and after[0]["id"] not in {e["id"] for e in entries},
          [e["id"] for e in after][:3])
    label = g.ev("()=>document.getElementById('saveReplayBtn').textContent")
    check("replay full: the button shows SAVED", "SAVED" in label.upper(), label)
    no_errors("replay full", g)
    g.close()


def toast_checks(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=8)
    watch(g)
    g.run(800)
    g.ev("()=>__h.toast('Board saved to the library')")
    g.run(350)
    info = g.ev("""()=>{const t=document.getElementById('tzToast'); if(!t) return null;
      const s=getComputedStyle(t), r=t.getBoundingClientRect();
      const hit=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
      return {text:t.textContent, opacity:s.opacity, events:s.pointerEvents, position:s.position,
              covers:hit===t, inView:r.bottom<=innerHeight && r.top>=0};}""")
    check("toast: shows its message", bool(info) and info["text"] == "Board saved to the library" and info["opacity"] == "1", info)
    check("toast: sits above the page and never blocks a click", bool(info) and info["position"] == "fixed" and info["events"] == "none" and not info["covers"] and info["inView"], info)
    g.page.screenshot(path="/tmp/toast.png")
    g.ev("()=>__h.toast('Second message')")
    g.run(300)
    check("toast: a new message replaces the old one", g.ev("()=>document.querySelectorAll('#tzToast').length")==1 and g.ev("()=>document.getElementById('tzToast').textContent")=="Second message")
    g.run(3300)
    check("toast: fades away on its own", g.ev("()=>getComputedStyle(document.getElementById('tzToast')).opacity") == "0")
    no_errors("toast", g)
    g.close()


def main(target):
    with sync_playwright() as pw:
        for part in (install_offer, confirm_checks, replay_full, toast_checks):
            try:
                part(pw, target)
            except Exception as exc:
                check(part.__name__ + " finished", False, repr(exc)[:300])
    print("dialogs: %s" % ("PASS" if all(results) and results else "FAIL"))
    return 0 if all(results) and results else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
