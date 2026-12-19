"""Checks the page's accessibility: roles and names, what a screen reader is told, focus return.
Usage: check_a11y.py <build.html | dist-directory>
- axe-core (the dev dependency `axe-core`, injected into the page) scans every menu screen and every
  window (confirm, pause, result, install offer, Board Library capture and viewer, piece chooser)
  and must report nothing. Two rules are set aside on purpose and listed here:
    meta-viewport   the page forbids pinch zoom because the touch controls and swipes own the
                    gestures (the owner's choice; WCAG 1.4.4 asks for zoom);
    color-contrast  counted and printed as [INFO] but not failed: the palette is a design decision
                    for the owner, see docs/archive/PROGRESS-phases-9-10.md (Phase 10d).
- every window has a dialog role and a name; a closed window cannot be read or reached
- the steppers, toggles and group resets have names with context ("Decrease DAS", "GHOST: ON"), and
  a toggle's name follows its value
- the toast is announced once through a hidden live region and its drawn copy is hidden from readers
- the pause menu, the result screen and the install offer are announced when they open
- closing the confirm window puts the focus back on the button that opened it
Real time, real key events. Exit code 0 = all checks pass.
Needs the single-file build (the `__h` test hook is not in the multi-file build)."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game, ROOT

AXE = (ROOT / "node_modules/axe-core/axe.min.js").read_text()
PROFILE = json.loads((ROOT / "tests/fixtures/legacy/profile-full.json").read_text())
ALLOWED_RULES = {"meta-viewport"}
INFO_RULES = {"color-contrast"}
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
WINDOW_IDS = ["ovStart", "ovPause", "ovOnlinePause", "ovOver", "ovCapture", "ovBoardView", "ovSnap", "cfModal", "pieceModal", "installPop"]
RUN_AXE = """async () => {
  const r = await axe.run(document, {
    runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']},
    resultTypes: ['violations']});
  return r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length,
    ex: v.nodes.slice(0, 2).map(n => n.html.replace(/\\s+/g, ' ').slice(0, 110))}));
}"""
SAID_JS = """()=>{window.__said=[]; const r=document.getElementById('srPolite');
  new MutationObserver(()=>{const t=r.textContent.trim(); if(t) window.__said.push(t);})
  .observe(r,{childList:true,characterData:true,subtree:true});}"""
SHOWN = "(id)=>{const e=document.getElementById(id); return !!e && !e.hidden && !e.classList.contains('hidden') && !e.hasAttribute('inert');}"
SAID_HAS = "(s)=>window.__said.some(t=>t.toLowerCase().includes(s.toLowerCase()))"


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail else ""))


def wait_for(g, js, seconds=8.0, step=200, arg=None):
    for _ in range(int(seconds * 1000 / step)):
        if (g.ev(js, arg) if arg is not None else g.ev(js)):
            return True
        g.run(step)
    return False


def scan(g, label):
    """Runs axe on the page as it is now. Fails on anything not set aside above."""
    if not g.ev("()=>typeof axe !== 'undefined'"):
        g.page.add_script_tag(content=AXE)
    found = g.page.evaluate(RUN_AXE)
    bad = [v for v in found if v["id"] not in ALLOWED_RULES and v["id"] not in INFO_RULES]
    for v in found:
        if v["id"] in INFO_RULES:
            print("[INFO] %s: %s on %d element(s)" % (label, v["id"], v["n"]))
    detail = "; ".join("%s x%d %s" % (v["id"], v["n"], " | ".join(v["ex"])[:160]) for v in bad)
    check("axe: " + label, not bad, detail)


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


def play_and_finish(g):
    g.ev("()=>__h.startSolo('endless')")
    if wait_for(g, "()=>__h.snap().state==='playing'", 9):
        g.ev("()=>__h.gameOver()")
        return True
    return False


def window_semantics(pw, target):
    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "9999999999999"}, seed=5)
    g.run(800)
    for wid in WINDOW_IDS:
        info = g.ev(
            """(id)=>{const e=document.getElementById(id); if(!e) return null;
            const role=e.getAttribute('role');
            let name=e.getAttribute('aria-label')||'';
            const by=e.getAttribute('aria-labelledby');
            if(!name && by){const l=document.getElementById(by); name=l?l.textContent.trim():'';}
            const closedOk = e.hidden || e.hasAttribute('inert') || !!e.closest('[inert],[hidden]');
            return {role, name, closedOk};}""",
            wid,
        )
        check("%s: has a dialog role" % wid, bool(info) and info["role"] in ("dialog", "alertdialog"), info and info["role"])
        if wid != "cfModal":  # its name is its text, which is set when it opens (axe checks it then)
            check("%s: has a name" % wid, bool(info) and bool(info["name"]), info and info["name"])
        if wid != "ovStart":
            check("%s: closed means unreadable and unreachable" % wid, bool(info) and info["closedOk"])
    check("cfModal: is an alertdialog", g.ev("()=>document.getElementById('cfModal').getAttribute('role')") == "alertdialog")
    check("live regions exist from the start", g.ev("()=>!!document.getElementById('srPolite') && !!document.getElementById('srAlert')"))
    check("no page error", not g.errors, g.errors[:2])
    g.close()


def menu_screens(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
    g.run(800)
    for name, path in SCREENS.items():
        if not open_screen(g, path):
            check("screen opens: " + name, False)
            continue
        scan(g, "screen " + name)
    g.close()


def control_names(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
    g.run(800)
    check("options screen opens", open_screen(g, ["options"]))
    steppers = g.ev(
        """()=>{const out=[]; document.querySelectorAll('#ovStart .menu-screen.active button[data-d]').forEach(b=>
          out.push(b.getAttribute('aria-label')||'')); return out;}"""
    )
    check("steppers: every minus and plus has a name with context", len(steppers) >= 10 and all(n.startswith(("Decrease ", "Increase ")) and len(n) > 9 for n in steppers), steppers[:3])
    check("steppers: DAS reads as 'Decrease DAS'", "Decrease DAS" in steppers, steppers[:4])
    resets = g.ev("()=>Array.from(document.querySelectorAll('#ovStart .menu-screen.active .grp-reset')).map(b=>b.getAttribute('aria-label'))")
    check("group resets: named after their group", len(resets) >= 4 and all((r or "").startswith("Reset ") and len(r) > 6 for r in resets), resets)
    toggles = g.ev(
        """()=>Array.from(document.querySelectorAll('#ovStart .menu-screen.active button.tgl')).map(b=>[b.getAttribute('aria-label')||'', b.textContent.trim()])"""
    )
    check("toggles: the name holds the visible text (WCAG 2.5.3)", len(toggles) >= 3 and all(t[1] and t[1].lower() in t[0].lower() and len(t[0]) > len(t[1]) + 2 for t in toggles), toggles[:3])
    check("volume slider has a name", bool(g.ev("()=>document.querySelector('#ovStart .menu-screen.active .vol-slider').getAttribute('aria-label')")))
    before = g.ev("()=>{const b=document.querySelector('#ovStart .menu-screen.active button.tgl:not(.wide)'); b.dataset.probe='1'; return b.getAttribute('aria-label');}")
    g.ev("()=>document.querySelector('[data-probe=\"1\"]').click()")
    g.run(300)
    after = g.ev("()=>document.querySelector('[data-probe=\"1\"]').getAttribute('aria-label')")
    check("a toggle's name follows its value", bool(before) and before != after, "%s -> %s" % (before, after))
    check("no page error", not g.errors, g.errors[:2])
    g.close()


def confirm_window(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=6)
    g.run(800)
    g.ev("()=>__h.showScreen('scores')")
    g.run(500)
    opener = g.ev("()=>{const b=document.querySelector('.clearscores'); if(!b) return false; b.focus(); b.click(); return true;}")
    g.run(300)
    check("confirm: CLEAR opens it", opener and g.ev("()=>!document.getElementById('cfModal').hidden"))
    check("confirm: the OK button has the focus", g.ev("()=>document.activeElement && document.activeElement.id") == "cfOk")
    scan(g, "confirm window")
    g.page.keyboard.press("Escape")
    g.run(400)
    check("confirm: Escape closes it", g.ev("()=>document.getElementById('cfModal').hidden"))
    back = g.ev("()=>{const a=document.activeElement; return a ? a.className : null;}")
    check("confirm: the focus goes back to CLEAR", bool(back) and "clearscores" in back, back)
    g.ev("()=>document.querySelector('.clearscores').click()")
    g.run(300)
    g.ev("()=>document.getElementById('cfCancel').click()")
    g.run(300)
    back = g.ev("()=>{const a=document.activeElement; return a ? a.className : null;}")
    check("confirm: CANCEL with the mouse also returns the focus", bool(back) and "clearscores" in back, back)
    check("no page error", not g.errors, g.errors[:2])
    g.close()


def toast_announcements(pw, target):
    g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=8)
    g.run(800)
    g.ev(SAID_JS)
    g.ev("()=>__h.toast('Board saved to the library')")
    check("toast: announced through the live region", wait_for(g, SAID_HAS, 3, 100, "Board saved to the library"), g.ev("()=>window.__said"))
    check("toast: its drawn copy is hidden from readers", g.ev("()=>document.getElementById('tzToast').getAttribute('aria-hidden')") == "true")
    g.run(300)
    g.ev("()=>__h.toast('Board saved to the library')")
    g.run(400)
    check("toast: the same message is announced again", g.ev("()=>window.__said.filter(t=>t.includes('Board saved')).length") == 2, g.ev("()=>window.__said"))
    g.close()


def game_windows(pw, target):
    g = Game(pw, target, virtual_clock=False, storage={"tetris_ipop": "0"}, seed=3)
    g.run(800)
    g.ev(SAID_JS)
    g.ev("()=>__h.startSolo('endless')")
    check("pause: a game starts", wait_for(g, "()=>__h.snap().state==='playing'", 9))
    g.page.keyboard.press("Escape")
    g.run(500)
    check("pause: the menu is open", g.ev(SHOWN, "ovPause"))
    check("pause: 'Paused' is announced", wait_for(g, SAID_HAS, 3, 100, "Paused"), g.ev("()=>window.__said"))
    scan(g, "pause menu")
    g.page.keyboard.press("Escape")
    g.run(600)
    check("pause: resuming closes it and makes it unreachable", g.ev("()=>{const e=document.getElementById('ovPause'); return e.hasAttribute('inert') && e.classList.contains('hidden');}"))
    title = ""
    g.ev("()=>__h.gameOver()")
    check("result: the screen opens", wait_for(g, SHOWN, 6, 200, "ovOver"))
    title = (g.ev("()=>document.getElementById('overTitle').textContent") or "").strip()
    check("result: the title is announced", bool(title) and wait_for(g, SAID_HAS, 3, 100, title), "%s | %s" % (title, g.ev("()=>window.__said")))
    scan(g, "result screen")
    check("install offer: opens after the game", wait_for(g, SHOWN, 8, 200, "installPop"))
    check("install offer: it is announced", wait_for(g, SAID_HAS, 3, 100, "INSTALL"), g.ev("()=>window.__said"))
    scan(g, "install offer")
    g.page.mouse.click(4, 4)
    g.run(500)
    check("install offer: closing it makes it unreachable", g.ev("()=>document.getElementById('installPop').hasAttribute('inert')"))
    check("no page error", not g.errors, g.errors[:2])
    g.close()


def versus_match(pw, target):
    bot = {"type": "bot", "dev": "key", "diff": 10, "autoPps": False, "pps": 1}
    cfg = {"diff": 10, "pps": 1, "rounds": 1, "submode": "battle", "autoPps": False,
           "players": [{"type": "user", "dev": "key"}, dict(bot), dict(bot), dict(bot)]}
    g = Game(pw, target, virtual_clock=False, storage={"tetris_bg": "0", "tetris_ipop": "9999999999999"}, seed=4)
    g.run(800)
    g.ev("(c)=>__h.startVs(c)", cfg)
    check("versus: a 4-player match starts", wait_for(g, "()=>__h.vsSnap().active && __h.vsSnap().state==='playing'", 12))
    scan(g, "versus match, 4 players")
    check("no page error", not g.errors, g.errors[:2])
    g.close()


def library_windows(pw, target):
    board = {"name": "BOARD 1", "cols": 10, "vis": 20, "grid": [[0] * 10 for _ in range(40)], "thumb": "", "fixedSize": True}
    saved = dict(PROFILE, tetris_practice=json.dumps({"boards": [board], "boardSel": -1}), tetris_ipop="9999999999999")
    g = Game(pw, target, virtual_clock=False, storage=saved, seed=5)
    g.run(800)
    check("library: practice screen opens", open_screen(g, ["singleplayer", "practice"]))
    g.ev("()=>{const b=document.getElementById('capOpenBtn')||document.getElementById('capOpenBtn2'); if(b) b.click();}")
    g.run(600)
    check("library: the capture screen opens", g.ev(SHOWN, "ovCapture"))
    scan(g, "board library")
    opened = g.ev("()=>{const b=document.querySelector('#capBoardList [data-bact=\"view\"]'); if(!b) return false; b.click(); return true;}")
    g.run(600)
    check("library: a saved board opens in the viewer", opened and g.ev(SHOWN, "ovBoardView"))
    scan(g, "board viewer")
    g.close()
    g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
    g.run(800)
    g.ev("()=>__h.startSolo('practice')")
    check("piece chooser: practice starts", wait_for(g, "()=>__h.snap().state==='playing'", 9))
    g.page.keyboard.press("KeyE")
    g.run(300)
    g.ev(
        "()=>{const c=document.getElementById('holdCv'); const r=c.getBoundingClientRect();"
        "c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.left+5,clientY:r.top+5,pointerId:1,pointerType:'mouse'}));}"
    )
    g.run(300)
    shown = g.ev("()=>!document.getElementById('pieceModal').hidden")
    check("piece chooser: opens from the hold slot in edit mode", shown)
    if shown:
        scan(g, "piece chooser")
    check("no page error", not g.errors, g.errors[:2])
    g.close()


def main(target):
    with sync_playwright() as pw:
        for part in (window_semantics, menu_screens, control_names, confirm_window, toast_announcements, game_windows, versus_match, library_windows):
            try:
                part(pw, target)
            except Exception as exc:
                check(part.__name__ + " finished", False, repr(exc)[:300])
    print("a11y: %s" % ("PASS" if all(results) and results else "FAIL"))
    return 0 if all(results) and results else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
