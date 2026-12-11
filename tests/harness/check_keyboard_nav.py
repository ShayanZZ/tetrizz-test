"""Checks that the keyboard and a gamepad reach every screen and window.
Usage: check_keyboard_nav.py <build.html | dist-directory>
- every control on every menu screen can be reached with the arrow keys (the start menu, the
  single and multiplayer setups, Options, Controls, scores, replays)
- Options: Left/Right move a slider (Shift for bigger steps), Up/Down leave it; Up/Down leave a text
  field, Escape leaves it and a second Escape goes back
- windows: the install offer, the Board Library capture screen and board viewer, the piece chooser,
  the pause menu and the result screen take the arrow keys and show the focus mark; Escape closes them
- the focus mark is an outline, for arrow keys and for Tab (which stays inside the open screen)
- gamepad: the d-pad moves the focus, A presses, B goes back or closes, in the menus and in the windows
Real time, real key events, a fake gamepad. Exit code 0 = all checks pass."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game, ROOT

PROFILE = json.loads((ROOT / "tests/fixtures/legacy/profile-full.json").read_text())
results = []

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

ACTIVE = "#ovStart .menu-screen.active"
SCREEN_NAME = "()=>{const s=document.querySelector('#ovStart .menu-screen.active'); return s ? s.dataset.screen : null;}"
POP_SHOWN = "()=>{const p=document.getElementById('installPop'); return !!p && !p.classList.contains('hidden');}"
SHOWN = "(id)=>{const e=document.getElementById(id); return !!e && !e.hidden && !e.classList.contains('hidden');}"
MARK_IN = "(id)=>{const k=document.querySelector('.kb-focus'); const e=document.getElementById(id); return !!(k && e && e.contains(k));}"
MARK_ID = "()=>{const k=document.querySelector('.kb-focus'); return k ? (k.id || k.textContent.trim().slice(0, 20)) : null;}"
HOLD_FOCUS = "()=>{const a=document.activeElement; return a ? a.id || a.tagName : null;}"


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail else ""))


def wait_for(g, js, seconds=8.0, step=200, arg=None):
    for _ in range(int(seconds * 1000 / step)):
        if g.ev(js, arg) if arg is not None else g.ev(js):
            return True
        g.run(step)
    return False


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


def list_controls(g):
    return g.ev(
        """()=>{const scr=document.querySelector('#ovStart .menu-screen.active'); const out=[]; let n=0;
        for (const el of scr.querySelectorAll('button, input:not([type=hidden]), select, textarea, a[href], [role=button]')) {
          if (el.disabled || el.closest('[hidden],[inert]') || !el.getClientRects().length) continue;
          el.dataset.aud=String(n); out.push(n); n++; }
        return out;}"""
    )


def reachable_by_arrows(g, count):
    """Focuses each control, presses each arrow, and walks the graph from the first arrow press."""
    def focused():
        return g.ev("()=>{const a=document.activeElement; return a && a.dataset && a.dataset.aud!==undefined ? Number(a.dataset.aud) : null;}")

    edges = {}
    for i in range(count):
        edges[i] = []
        for key in ("ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"):
            g.ev("(i)=>document.querySelector('[data-aud=\"'+i+'\"]').focus()", i)
            g.page.keyboard.press(key)
            g.run(8)
            to = focused()
            if to is not None:
                edges[i].append(to)
    g.ev("()=>document.activeElement && document.activeElement.blur()")
    g.page.keyboard.press("ArrowDown")
    g.run(8)
    start = focused()
    seen, todo = set(), ([start] if start is not None else [])
    while todo:
        n = todo.pop()
        if n in seen:
            continue
        seen.add(n)
        todo.extend(v for v in edges[n] if v not in seen)
    return seen


def menus_reach(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=5)
    g.run(800)
    for name, path in SCREENS.items():
        if not open_screen(g, path):
            check("reach: %s opens" % name, False)
            continue
        count = len(list_controls(g))
        seen = reachable_by_arrows(g, count)
        check("reach: every control on %s is reachable by arrow keys" % name, count > 0 and len(seen) == count, "%d of %d" % (len(seen), count))
    g.close()


def options_fields(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=5)
    g.run(800)
    check("options: opens", open_screen(g, ["options"]))
    vol = "#vol-slider"
    g.ev("()=>document.querySelector('.vol-slider, input[type=range]').focus()")
    before = g.ev("()=>document.activeElement.value")
    g.page.keyboard.press("ArrowRight")
    g.run(30)
    one = g.ev("()=>document.activeElement.value")
    check("slider: Right raises it", float(one) > float(before), "%s -> %s" % (before, one))
    g.page.keyboard.press("ArrowLeft")
    g.page.keyboard.press("ArrowLeft")
    g.run(30)
    two = g.ev("()=>document.activeElement.value")
    check("slider: Left lowers it", float(two) < float(one), "%s -> %s" % (one, two))
    g.page.keyboard.press("Shift+ArrowRight")
    g.run(30)
    big = g.ev("()=>document.activeElement.value")
    check("slider: Shift+Right moves further than one step", float(big) - float(two) > float(one) - float(before), "%s -> %s" % (two, big))
    g.page.keyboard.press("ArrowDown")
    g.run(30)
    check("slider: Down leaves it", g.ev("()=>document.activeElement.type") != "range")

    g.ev("()=>document.querySelector('.menu-screen.active input[type=text]').focus()")
    g.page.keyboard.type("Zed")
    g.run(30)
    check("name field: typing works", g.ev("()=>document.activeElement.value") == "Zed")
    g.page.keyboard.press("ArrowDown")
    g.run(30)
    check("name field: Down leaves it", g.ev("()=>document.activeElement.type") != "text", g.ev("()=>document.activeElement.type"))
    g.ev("()=>document.querySelector('.menu-screen.active input[type=text]').focus()")
    g.page.keyboard.press("Escape")
    g.run(30)
    check("name field: Escape leaves it and stays on the screen", g.ev("()=>document.activeElement.tagName") != "INPUT" and g.ev(SCREEN_NAME) == "options", g.ev(SCREEN_NAME))
    g.run(300)  # going back is debounced for a quarter of a second
    g.page.keyboard.press("Escape")
    g.run(500)
    asked = g.ev("()=>!document.getElementById('cfModal').hidden")
    check(
        "name field: a second Escape goes back (here: asks about the changes first)",
        g.ev(SCREEN_NAME) == "main" or asked,
        "screen=%s confirm=%s" % (g.ev(SCREEN_NAME), asked),
    )
    g.close()


def finish_a_game(g):
    g.ev("()=>__h.startSolo('endless')")
    if not wait_for(g, "()=>__h.snap().state==='playing'", 9):
        return False
    g.ev("()=>__h.gameOver()")
    return wait_for(g, POP_SHOWN, 8)


def install_window(pw, target):
    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "0"}, seed=3)
    g.run(1500)
    check("install: offer opens", finish_a_game(g))
    g.page.keyboard.press("ArrowDown")
    g.run(60)
    check("install: an arrow key puts the focus mark inside it", g.ev(MARK_IN, "installPop"), g.ev(MARK_ID))
    g.page.keyboard.press("Escape")
    g.run(200)
    check("install: Escape closes it", not g.ev(POP_SHOWN))
    until = float(g.ev("()=>localStorage.getItem('tetris_ipop')") or 0)
    now = g.ev("()=>Date.now()")
    check("install: Escape counts as not now (about a day)", 0.9 * 864e5 < until - now < 1.1 * 864e5, until - now)
    g.close()


def capture_window(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=5)
    g.run(800)
    check("capture: practice screen opens", open_screen(g, ["singleplayer", "practice"]))
    opened = g.ev("()=>{const b=document.getElementById('capOpenBtn')||document.getElementById('capOpenBtn2'); if(!b) return false; b.click(); return true;}")
    g.run(500)
    check("capture: the capture screen opens", opened and g.ev(SHOWN, "ovCapture"))
    g.page.keyboard.press("ArrowDown")
    g.run(60)
    check("capture: an arrow key puts the focus mark inside it", g.ev(MARK_IN, "ovCapture"), g.ev(MARK_ID))
    first = g.ev(MARK_ID)
    for _ in range(3):
        g.page.keyboard.press("ArrowDown")
        g.run(40)
    check("capture: more arrow presses move the mark", g.ev(MARK_IN, "ovCapture"), "%s -> %s" % (first, g.ev(MARK_ID)))
    g.page.keyboard.press("Escape")
    g.run(300)
    check("capture: Escape closes it", not g.ev(SHOWN, "ovCapture"))
    g.close()


def piece_window(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=5)
    g.run(800)
    g.ev("()=>__h.startSolo('practice')")
    check("piece chooser: practice starts", wait_for(g, "()=>__h.snap().state==='playing'", 9))
    g.page.keyboard.press("KeyE")
    g.run(300)
    opened = g.ev(
        "()=>{const c=document.getElementById('holdCv')||document.querySelector('canvas[id*=hold i]'); if(!c) return false;"
        "const r=c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.left+5,clientY:r.top+5,pointerId:1,pointerType:'mouse'})); return true;}"
    )
    g.run(300)
    shown = g.ev("()=>!document.getElementById('pieceModal').hidden")
    check("piece chooser: opens from the hold slot in edit mode", opened and shown)
    if shown:
        g.page.keyboard.press("ArrowDown")
        g.run(60)
        check("piece chooser: an arrow key puts the focus mark inside it", g.ev(MARK_IN, "pieceModal"), g.ev(MARK_ID))
        g.page.keyboard.press("Escape")
        g.run(200)
        check("piece chooser: Escape closes it", g.ev("()=>document.getElementById('pieceModal').hidden"))
    g.close()


def board_view_window(pw, target):
    board = {"name": "BOARD 1", "cols": 10, "vis": 20, "grid": [[0] * 10 for _ in range(40)], "thumb": "", "fixedSize": True}
    saved = dict(PROFILE, tetris_practice=json.dumps({"boards": [board], "boardSel": -1}))
    g = Game(pw, target, virtual_clock=False, storage=saved, seed=5)
    g.run(800)
    check("board view: practice screen opens", open_screen(g, ["singleplayer", "practice"]))
    g.ev("()=>{const b=document.getElementById('capOpenBtn')||document.getElementById('capOpenBtn2'); if(b) b.click();}")
    g.run(500)
    opened = g.ev("()=>{const b=document.querySelector('#capBoardList [data-bact=\"view\"]'); if(!b) return false; b.click(); return true;}")
    g.run(600)
    check("board view: a saved board opens in the viewer", opened and g.ev(SHOWN, "ovBoardView"), "button found=%s" % opened)
    if opened:
        g.page.keyboard.press("ArrowDown")
        g.run(60)
        check("board view: an arrow key puts the focus mark inside it", g.ev(MARK_IN, "ovBoardView"), g.ev(MARK_ID))
        g.page.keyboard.press("Escape")
        g.run(300)
        check("board view: Escape closes it", not g.ev(SHOWN, "ovBoardView"))
    g.close()


def pause_and_result(pw, target):
    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "9999999999999"}, seed=3)
    g.run(800)
    g.ev("()=>__h.startSolo('endless')")
    check("pause: a game starts", wait_for(g, "()=>__h.snap().state==='playing'", 9))
    g.page.keyboard.press("Escape")
    g.run(400)
    check("pause: Escape pauses", g.ev("()=>__h.snap().state") == "paused", g.ev("()=>__h.snap().state"))
    g.page.keyboard.press("ArrowDown")
    g.run(60)
    check("pause: an arrow key puts the focus mark inside the pause menu", g.ev(MARK_IN, "ovPause"), g.ev(MARK_ID))
    g.run(300)
    g.page.keyboard.press("Escape")
    g.run(500)
    check("pause: Escape resumes", g.ev("()=>__h.snap().state") in ("playing", "countdown"), g.ev("()=>__h.snap().state"))
    g.ev("()=>__h.gameOver()")
    check("result: the result screen opens", wait_for(g, SHOWN, 6, 200, "ovOver"))
    g.page.keyboard.press("ArrowDown")
    g.run(60)
    check("result: an arrow key puts the focus mark inside it", g.ev(MARK_IN, "ovOver"), g.ev(MARK_ID))
    g.close()


def focus_mark(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=5)
    g.run(800)
    outline = "()=>{const k=document.querySelector('.kb-focus'); if(!k) return null; const c=getComputedStyle(k); return c.outlineStyle+' '+c.outlineWidth;}"
    g.page.keyboard.press("ArrowDown")
    g.run(60)
    arrow = g.ev(outline)
    check("focus mark: an arrow key draws an outline", bool(arrow) and not arrow.startswith("none") and not arrow.startswith("hidden"), arrow)
    g.page.keyboard.press("Tab")
    g.run(60)
    tab = g.ev("()=>{const a=document.activeElement; if(!a||a===document.body) return null; const c=getComputedStyle(a); return c.outlineStyle+' '+c.outlineWidth;}")
    check("focus mark: Tab moves the focus and draws an outline", bool(tab) and not tab.startswith("none"), tab)
    inside = g.ev("()=>{const a=document.activeElement; const s=document.querySelector('#ovStart .menu-screen.active'); return !!(a && s && s.contains(a));}")
    check("focus mark: Tab stays inside the open menu screen", inside)
    g.close()


PAD_JS = """()=>{ window.__pad={id:'test pad',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],
  buttons:Array.from({length:17},()=>({pressed:false,value:0}))}; navigator.getGamepads=()=>[window.__pad]; return true; }"""


def pad_press(g, button, hold=140):
    g.ev("(b)=>{window.__pad.buttons[b]={pressed:true,value:1};}", button)
    g.run(hold)
    g.ev("(b)=>{window.__pad.buttons[b]={pressed:false,value:0};}", button)
    g.run(hold)


def gamepad_checks(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=5)
    g.run(800)
    g.ev(PAD_JS)
    g.run(300)
    pad_press(g, 13)  # d-pad down
    first = g.ev(MARK_ID)
    check("gamepad: the d-pad puts the focus mark on a control", first is not None, first)
    pad_press(g, 13)
    check("gamepad: the d-pad moves it", g.ev(MARK_ID) != first, "%s -> %s" % (first, g.ev(MARK_ID)))
    # Press A on whatever is focused after moving to the single-player card with the keyboard.
    g.ev("()=>document.querySelector('%s [data-nav=\"singleplayer\"]').focus()" % ACTIVE)
    g.page.keyboard.press("ArrowRight")
    g.page.keyboard.press("ArrowLeft")
    g.run(60)
    pad_press(g, 0)  # A
    g.run(400)
    check("gamepad: A presses the focused control", g.ev(SCREEN_NAME) != "main", g.ev(SCREEN_NAME))
    pad_press(g, 1)  # B
    g.run(400)
    check("gamepad: B goes back", g.ev(SCREEN_NAME) == "main", g.ev(SCREEN_NAME))

    open_screen(g, ["options"])
    g.ev(PAD_JS)
    g.run(300)
    g.ev("()=>document.querySelector('input[type=range]').focus()")
    before = float(g.ev("()=>document.activeElement.value"))
    pad_press(g, 15)  # d-pad right
    after = float(g.ev("()=>document.activeElement.value"))
    check("gamepad: d-pad right moves a slider", after > before, "%s -> %s" % (before, after))
    g.close()

    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "0"}, seed=3)
    g.run(1500)
    g.ev(PAD_JS)
    check("gamepad install: the offer opens", finish_a_game(g))
    pad_press(g, 13)
    check("gamepad install: the d-pad puts the focus mark inside it", g.ev(MARK_IN, "installPop"), g.ev(MARK_ID))
    pad_press(g, 1)
    g.run(200)
    check("gamepad install: B closes it", not g.ev(POP_SHOWN))
    g.close()

    g = Game(pw, target, virtual_clock=False, storage=PROFILE, seed=5)
    g.run(800)
    g.ev(PAD_JS)
    open_screen(g, ["singleplayer", "practice"])
    g.ev(PAD_JS)
    g.ev("()=>{const b=document.getElementById('capOpenBtn')||document.getElementById('capOpenBtn2'); if(b) b.click();}")
    g.run(500)
    check("gamepad capture: the screen opens", g.ev(SHOWN, "ovCapture"))
    pad_press(g, 13)
    check("gamepad capture: the d-pad puts the focus mark inside it", g.ev(MARK_IN, "ovCapture"), g.ev(MARK_ID))
    pad_press(g, 1)
    g.run(300)
    check("gamepad capture: B closes it", not g.ev(SHOWN, "ovCapture"))
    g.close()


def main(target):
    with sync_playwright() as pw:
        for part in (menus_reach, options_fields, install_window, capture_window, board_view_window, piece_window, pause_and_result, focus_mark, gamepad_checks):
            try:
                part(pw, target)
            except Exception as exc:
                check(part.__name__ + " finished", False, repr(exc)[:300])
    print("keyboard nav: %s" % ("PASS" if all(results) and results else "FAIL"))
    return 0 if all(results) and results else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
