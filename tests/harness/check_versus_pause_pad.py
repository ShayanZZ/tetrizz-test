"""Checks that a gamepad can use the pause menu of a local versus match.
Usage: check_versus_pause_pad.py <build.html | dist-directory>
Player 1 plays on the keyboard and player 2 on a gamepad. The match is paused and the pause menu must
answer the d-pad of the gamepad, whichever pad slot it is in, and must not close by itself.
- one pad, paused from the keyboard: the d-pad puts the focus mark inside the pause menu and moves it
- two pads, player 2 on the second one: the second pad moves the mark (the idle first pad must not matter)
- paused with the Start button of player 2's pad: the menu stays open and then answers the d-pad
- the d-pad was held in a menu just before the match started: the first press in the pause menu counts
- A on the focused control of the pause menu resumes the match
Real time, real key events, fake gamepads. Exit code 0 = all checks pass."""
import sys
from playwright.sync_api import sync_playwright
from lib import Game

results = []

PADS_JS = """(n)=>{
  const mk = (i) => ({ id: 'test pad ' + i, index: i, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
                       buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
  window.__pads = Array.from({ length: n }, (_, i) => mk(i));
  navigator.getGamepads = () => window.__pads;
  return n;
}"""
SET_BTN = "([k, b, on])=>{window.__pads[k].buttons[b]={pressed:on,value:on?1:0};}"
STATE = "()=>__h.vsSnap().state"
MARK_IN_PAUSE = "()=>{const k=document.querySelector('.kb-focus'); const e=document.getElementById('ovPause'); return !!(k && e && e.contains(k));}"
MARK_ID = "()=>{const k=document.querySelector('.kb-focus'); return k ? (k.id || k.textContent.trim().slice(0, 20)) : null;}"


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail else ""))


def press(g, pad, button, hold=160):
    g.ev(SET_BTN, [pad, button, True])
    g.run(hold)
    g.ev(SET_BTN, [pad, button, False])
    g.run(160)


def start_match(g, pad_slot, pads, held_before=None):
    """Opens the page, adds `pads` fake pads and starts a keyboard-versus-pad match."""
    g.run(800)
    g.ev(PADS_JS, pads)
    g.run(300)
    if held_before is not None:
        g.ev(SET_BTN, [0, held_before, True])
        g.run(400)
    cfg = {"diff": 5, "pps": 1, "rounds": 1, "submode": "battle", "autoPps": False,
           "players": [{"type": "user", "dev": "key"}, {"type": "user", "dev": "pad%d" % pad_slot},
                       {"type": "off", "dev": "key"}, {"type": "off", "dev": "key"}]}
    g.ev("(c)=>__h.startVs(c)", cfg)
    for _ in range(60):
        if g.ev(STATE) == "playing":
            break
        g.run(200)
    if held_before is not None:
        g.ev(SET_BTN, [0, held_before, False])
        g.run(300)
    return g.ev(STATE) == "playing"


def scenario(pw, target, label, pads, pad_slot, pause_with_pad=False, held_before=None):
    g = Game(pw, target, seed=3, storage={"tetris_bg": "0"}, virtual_clock=False)
    check(label + ": the match is running", start_match(g, pad_slot, pads, held_before))
    if pause_with_pad:
        press(g, pad_slot, 9, hold=140)
    else:
        g.page.keyboard.press("Escape")
        g.run(400)
    check(label + ": the match is paused", g.ev(STATE) == "paused", g.ev(STATE))
    g.run(600)
    check(label + ": the pause menu stays open", g.ev(STATE) == "paused", g.ev(STATE))
    press(g, pad_slot, 13)  # d-pad down on player 2's pad
    first = g.ev(MARK_ID)
    check(label + ": the d-pad puts the focus mark inside the pause menu", g.ev(MARK_IN_PAUSE), first)
    press(g, pad_slot, 13)
    second = g.ev(MARK_ID)
    check(label + ": the d-pad moves the mark on", second is not None and second != first, "%s -> %s" % (first, second))
    press(g, pad_slot, 12)  # d-pad up: back to the first button, RESUME
    press(g, pad_slot, 0)  # A
    g.run(500)
    return g


if __name__ == "__main__":
    target = sys.argv[1]
    with sync_playwright() as pw:
        g = scenario(pw, target, "one pad, paused from the keyboard", pads=1, pad_slot=0)
        check("one pad: A on the focused control resumes the match", g.ev(STATE) in ("playing", "countdown"), g.ev(STATE))
        g.close()
        g = scenario(pw, target, "two pads, player 2 on the second", pads=2, pad_slot=1)
        g.close()
        g = scenario(pw, target, "paused with player 2's Start button", pads=1, pad_slot=0, pause_with_pad=True)
        g.close()
        g = scenario(pw, target, "d-pad held before the match", pads=1, pad_slot=0, held_before=13)
        g.close()
    sys.exit(0 if all(results) else 1)
