"""Checks the drop-down menu (`ui/dropdown.ts`, `ui/choice-menus.ts`) that every setting with three or more
choices uses, and the language row.

- every such setting is a button that opens a rounded list; every choice in a list can be picked and the button shows it
- the list fades and slides in and out, and is gone after it; reduced motion skips that
- the mouse: a press outside closes it, a press on the button toggles it
- the keyboard: Enter opens it, arrows and Home/End move, Enter picks, Escape closes and gives the focus back
- a gesture another gesture already uses is shown but cannot be picked
- the list stays inside the window (also on a phone, also under a button near the bottom) and lines up with the
  button's end edge, in both directions
- the menu buttons next to the Z preview of Options keep clear of it, are as wide as the ghost piece button and never clip their word
- the gamepad: the d-pad moves, A picks, B closes
Real time, real events, a fake gamepad. Exit code 0 = all checks pass.  Usage: check_dropdown.py <TetriZZ.html>"""
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from dump_ui_html import ACTIVE, PROFILE, SCREENS, open_screen  # noqa: E402
from lib import Game, pick_choice  # noqa: E402

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail and not ok else ""))


STORAGE = dict(PROFILE, tetris_ipop="9999999999999")
TEXT = "(sel)=>document.querySelector(sel).textContent.trim()"
MENU = """()=>{
  const m = document.querySelector('.dd-menu');
  if (!m) return null;
  const r = m.getBoundingClientRect();
  const cs = getComputedStyle(m);
  const o = m.querySelector('.dd-opt');
  return { rect: [r.left, r.top, r.right, r.bottom], opacity: +cs.opacity, cls: m.className, radius: parseFloat(cs.borderTopLeftRadius),
           optRadius: o ? parseFloat(getComputedStyle(o).borderTopLeftRadius) : 0, count: document.querySelectorAll('.dd-menu').length,
           active: m.querySelector('.act') ? m.querySelector('.act').dataset.id : null,
           focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id || null : null,
           ids: [...m.querySelectorAll('.dd-opt')].map((x) => x.dataset.id) };
}"""
TRIGGER_RECT = "(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}"
FOCUSED_IS = "(sel)=>document.activeElement === document.querySelector(sel)"
SCREEN_NAME = "()=>document.querySelector('#ovStart .menu-screen.active').dataset.screen"
PAD_JS = """()=>{ window.__pad={id:'test pad',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],
  buttons:Array.from({length:17},()=>({pressed:false,value:0}))}; navigator.getGamepads=()=>[window.__pad]; return true; }"""

TRIGGERS = ["[data-blockshape]", "[data-blockstyle]", "[data-colortheme]", "[data-ghost]", "[data-motion]"]


def sel(css):
    return ACTIVE + " " + css


def pad_press(g, button, hold=140):
    g.ev("(b)=>{window.__pad.buttons[b]={pressed:true,value:1};}", button)
    g.run(hold)
    g.ev("(b)=>{window.__pad.buttons[b]={pressed:false,value:0};}", button)
    g.run(hold)


def reach(g, css):
    """Puts the keyboard's focus mark on a control the way a player does: one step away and back."""
    g.page.locator(css).scroll_into_view_if_needed()
    g.page.focus(css)
    g.page.keyboard.press("Shift+Tab")
    g.page.keyboard.press("Tab")
    g.run(80)
    return g.ev(FOCUSED_IS, css)


def fresh(pw, target, screen="options", **kw):
    g = Game(pw, target, virtual_clock=False, storage=STORAGE, seed=5, **kw)
    g.run(800)
    open_screen(g, SCREENS[screen])
    return g


def every_choice(pw, target):
    g = fresh(pw, target, viewport=(1100, 800))
    for css in TRIGGERS:
        s = sel(css)
        check("%s is a menu button" % css, g.ev("(s)=>{const t=document.querySelector(s);return t.classList.contains('dd-trigger') && t.getAttribute('aria-haspopup')==='listbox'}", s))
        g.page.locator(s).scroll_into_view_if_needed()
        g.page.locator(s).click()
        g.run(250)
        m = g.ev(MENU)
        check("%s: the press opens one list" % css, m is not None and m["count"] == 1 and "open" in m["cls"], m)
        if m is None:
            continue
        check("%s: the list has at least three choices" % css, len(m["ids"]) >= 3, m["ids"])
        check("%s: the button says the choice that is set" % css,
              g.ev("(s)=>document.querySelector(s).textContent.trim()", s) == g.ev("()=>document.querySelector('.dd-opt[aria-selected=\"true\"]').textContent.trim()"))
        g.page.keyboard.press("Escape")
        g.run(300)
        wanted = {}
        for cid in m["ids"]:
            got = pick_choice(g.page, s, cid)
            g.run(220)
            label = [lab for i, lab in got["offered"] if i == cid][0]
            wanted[cid] = (g.ev(TEXT, s) == label)
        check("%s: every choice can be picked and the button shows it" % css, all(wanted.values()), wanted)
    check("no page errors", not g.errors, str(g.errors[:3]))
    g.close()


def look_and_motion(pw, target):
    g = fresh(pw, target, viewport=(1100, 800))
    s = sel("[data-colortheme]")
    g.page.locator(s).scroll_into_view_if_needed()
    g.page.locator(s).click()
    g.run(16)
    early = g.ev(MENU)
    g.run(400)
    done = g.ev(MENU)
    check("the list fades in (not fully drawn on the first frame, fully drawn after)", early and done and early["opacity"] < 0.99 and done["opacity"] > 0.99, (early, done))
    check("the list has rounded corners (box and choices)", done["radius"] >= 12 and done["optRadius"] >= 8, (done["radius"], done["optRadius"]))
    check("the button's arrow turns up while open", g.ev("(s)=>document.querySelector(s).getAttribute('aria-expanded')", s) == "true")
    trig = g.ev(TRIGGER_RECT, s)
    check("the list lines up with the button's end edge and sits under it", abs(done["rect"][2] - trig[2]) <= 1.5 and done["rect"][1] >= trig[3], (trig, done["rect"]))
    # a press on the button closes it, with a fade
    g.page.locator(s).click()
    g.run(30)
    closing = g.ev(MENU)
    check("a press on the button closes the list, which fades out first", closing is not None and "closing" in closing["cls"] and "open" not in closing["cls"], closing)
    g.run(400)
    check("the list is gone after the fade", g.ev(MENU) is None)
    check("the button says closed again", g.ev("(s)=>document.querySelector(s).getAttribute('aria-expanded')", s) == "false")
    # a press outside closes it
    g.page.locator(s).click()
    g.run(300)
    g.page.mouse.click(30, 400)
    g.run(400)
    check("a press outside closes the list", g.ev(MENU) is None)
    check("...and the screen is still Options", g.ev(SCREEN_NAME) == "options")
    # one list at a time
    g.page.locator(s).click()
    g.run(200)
    other = sel("[data-blockstyle]")
    g.page.locator(other).scroll_into_view_if_needed()
    g.page.locator(other).click()
    g.run(500)
    m = g.ev(MENU)
    check("opening another button's list closes the first (one list at a time)", m is not None and m["count"] == 1, m)
    g.page.keyboard.press("Escape")
    g.run(300)

    # reduced motion: no fade
    pick_choice(g.page, sel("[data-motion]"), "on")
    g.run(200)
    g.page.locator(s).scroll_into_view_if_needed()
    g.page.locator(s).click()
    g.run(30)
    m = g.ev(MENU)
    check("reduce motion ON: the list is drawn at once", m is not None and "instant" in m["cls"] and m["opacity"] > 0.99, m)
    g.page.keyboard.press("Escape")
    g.run(30)
    check("reduce motion ON: and removed at once", g.ev(MENU) is None)
    check("no page errors", not g.errors, str(g.errors[:3]))
    g.close()


def keyboard(pw, target):
    g = fresh(pw, target, viewport=(1100, 800))
    s = sel("[data-blockshape]")
    check("the keyboard reaches the button", reach(g, s))
    g.page.keyboard.press("Enter")
    g.run(250)
    m = g.ev(MENU)
    check("Enter opens the list and puts the focus on the choice that is set", m is not None and m["focus"] == "rounded" and m["active"] == "rounded", m)
    g.page.keyboard.press("ArrowDown")
    g.page.keyboard.press("ArrowDown")
    g.run(60)
    m = g.ev(MENU)
    check("ArrowDown twice moves two choices", m["active"] == m["ids"][2] and m["focus"] == m["ids"][2], m)
    g.page.keyboard.press("End")
    check("End goes to the last choice", g.ev(MENU)["active"] == m["ids"][-1])
    g.page.keyboard.press("Home")
    check("Home goes to the first", g.ev(MENU)["active"] == m["ids"][0])
    g.page.keyboard.press("ArrowUp")
    check("ArrowUp from the first wraps to the last", g.ev(MENU)["active"] == m["ids"][-1])
    g.page.keyboard.press("ArrowDown")
    g.page.keyboard.press("ArrowDown")
    g.page.keyboard.press("Enter")
    g.run(300)
    check("Enter picks the choice", g.ev(TEXT, s) == "SQUARE", g.ev(TEXT, s))
    check("the list closed and the focus is back on the button", g.ev(MENU) is None and g.ev(FOCUSED_IS, s))
    g.page.keyboard.press("Enter")
    g.run(250)
    g.page.keyboard.press("ArrowDown")
    g.page.keyboard.press("Space")
    g.run(300)
    check("Space picks too", g.ev(MENU) is None and g.ev(TEXT, s) == "FLAT", g.ev(TEXT, s))
    g.page.keyboard.press("Enter")
    g.run(250)
    g.page.keyboard.press("Escape")
    g.run(300)
    check("Escape closes it, changes nothing and does not leave Options",
          g.ev(MENU) is None and g.ev(TEXT, s) == "FLAT" and g.ev(SCREEN_NAME) == "options" and g.ev(FOCUSED_IS, s))
    g.page.keyboard.press("Enter")
    g.run(250)
    g.page.keyboard.press("Tab")
    g.run(300)
    check("Tab closes the list and moves on", g.ev(MENU) is None and not g.ev(FOCUSED_IS, s) and g.ev(SCREEN_NAME) == "options")
    check("no page errors", not g.errors, str(g.errors[:3]))
    g.close()


def gestures(pw, target):
    g = fresh(pw, target, screen="controls", viewport=(390, 844), mobile=True)
    buttons = g.ev("()=>[...document.querySelectorAll('#ovStart .menu-screen.active [data-gesture]')].map((b)=>b.dataset.gesture)")
    check("the gesture buttons are menu buttons", len(buttons) == 5 and g.ev("()=>[...document.querySelectorAll('#ovStart .menu-screen.active [data-gesture]')].every((b)=>b.classList.contains('dd-trigger'))"), buttons)
    first = sel('[data-gesture="%s"]' % buttons[0])
    second = sel('[data-gesture="%s"]' % buttons[1])
    g.page.locator(first).scroll_into_view_if_needed()
    used = g.ev(TEXT, second)
    shown = g.ev(TEXT, first)
    g.page.locator(first).click()
    g.run(250)
    info = g.ev("""()=>[...document.querySelectorAll('.dd-opt')].map((o)=>[o.dataset.id,o.textContent,o.getAttribute('aria-disabled'),o.title])""")
    disabled = [i for i in info if i[2] == "true"]
    check("an action another gesture already uses is shown but disabled", any(i[1] == used for i in disabled) and all(i[3] for i in disabled), info)
    check("NONE is never disabled", all(i[2] != "true" for i in info if i[0] == "none"), info)
    if disabled:
        g.page.locator(".dd-opt[aria-disabled='true']").first.click(force=True)
        g.run(250)
        check("pressing a disabled choice does nothing and keeps the list open", g.ev(MENU) is not None and g.ev(TEXT, first) == shown)
    g.page.keyboard.press("Escape")
    g.run(300)
    check("no page errors", not g.errors, str(g.errors[:3]))
    g.close()


def placement(pw, target):
    # A phone: the list stays inside the window, also under a button that has no room below it.
    g = fresh(pw, target, viewport=(390, 844), mobile=True)
    for css in ("[data-blockshape]", "[data-colortheme]", "[data-motion]"):
        s = sel(css)
        g.page.locator(s).scroll_into_view_if_needed()
        g.page.locator(s).click()
        g.run(300)
        m = g.ev(MENU)
        check("phone, %s: the list is inside the window" % css, m is not None and m["rect"][0] >= 0 and m["rect"][2] <= 390 and m["rect"][1] >= 0 and m["rect"][3] <= 844, m and m["rect"])
        g.page.mouse.click(5, 300)
        g.run(300)
    # Put the button at the very bottom of a short window: the list opens upward.
    g.close()
    g = fresh(pw, target, viewport=(900, 420))
    s = sel("[data-colortheme]")
    g.page.locator(s).scroll_into_view_if_needed()
    g.page.locator(s).click()
    g.run(300)
    m = g.ev(MENU)
    trig = g.ev(TRIGGER_RECT, s)
    inside = m is not None and m["rect"][1] >= 0 and m["rect"][3] <= 420
    check("short window: the list fits (it opens up when there is more room above, and scrolls if needed)", inside, (trig, m and m["rect"]))
    g.page.mouse.wheel(0, 60)
    g.run(200)
    trig2 = g.ev(TRIGGER_RECT, s)
    m2 = g.ev(MENU)
    if m2 is not None and abs(trig2[1] - trig[1]) > 1:
        check("...the list moved with the button", abs((m2["rect"][1] - m["rect"][1]) - (trig2[1] - trig[1])) <= 2, (trig, trig2, m["rect"], m2["rect"]))
    g.close()


def right_to_left(pw, target):
    g = fresh(pw, target, viewport=(1100, 800))
    ok = g.ev("()=>__h.i18n.available().includes('fa')")
    if not ok:
        check("(no Persian in this build: right-to-left placement skipped)", True)
        g.close()
        return
    g.ev("()=>{__h.i18n.set('fa')}")
    g.run(700)
    s = sel("[data-colortheme]")
    g.page.locator(s).scroll_into_view_if_needed()
    g.page.locator(s).click()
    g.run(300)
    m = g.ev(MENU)
    trig = g.ev(TRIGGER_RECT, s)
    check("Persian: the list lines up with the button's left (end) edge", m is not None and abs(m["rect"][0] - trig[0]) <= 1.5, (trig, m and m["rect"]))
    g.page.keyboard.press("Escape")
    g.run(300)
    ls = sel(".lang-select")
    g.page.locator(ls).scroll_into_view_if_needed()
    g.page.locator(ls).click()
    g.run(300)
    names = g.ev("()=>[...document.querySelectorAll('.dd-opt')].map((o)=>[o.dataset.id,o.textContent,o.dir])")
    check("the language list names each language in its own direction", names == [["en", "English", "ltr"], ["fa", "فارسی", "rtl"]], names)
    g.page.keyboard.press("Escape")
    g.run(300)
    check("no page errors", not g.errors, str(g.errors[:3]))
    g.close()


BESIDE_PREVIEW = """()=>{
  const act = document.querySelector('#ovStart .menu-screen.active');
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const pv = box(act.querySelector('.theme-preview'));
  const out = { preview: pv, buttons: {}, labels: {}, loaded: [...document.fonts].some((f) => f.family.includes('IBM Plex Mono') && f.status === 'loaded') };
  for (const k of ['blockshape', 'blockstyle', 'colortheme', 'ghost']) {
    const b = act.querySelector('[data-' + k + ']');
    out.buttons[k] = { rect: box(b), clipped: b.scrollWidth > b.clientWidth };
  }
  for (const k of ['blockshape', 'blockstyle', 'colortheme']) {
    const range = document.createRange();
    range.selectNodeContents(act.querySelector('[data-s="' + k + '"] .lb'));
    out.labels[k] = [...range.getClientRects()].map((r) => [r.left, r.top, r.right, r.bottom]);
  }
  out.scrollsSideways = document.documentElement.scrollWidth > document.documentElement.clientWidth;
  return out;
}"""


def apart(a, b):
    """The horizontal space between two boxes that share some height (negative when they overlap); None when they are on different lines."""
    if a[1] >= b[3] or b[1] >= a[3]:
        return None
    return max(a[0] - b[2], b[0] - a[2])


def beside_the_preview(pw, target):
    # The block shape, style and theme menus stand next to the preview of the Z piece. Their buttons, the names of
    # their rows and the ghost piece menu (the same kind of button, in the next row) keep clear of it and of each other.
    for label, size, mobile, lang in (("desktop", (1280, 720), False, None), ("laptop", (1024, 600), False, None),
                                      ("phone 360", (360, 740), True, None), ("phone 412", (412, 840), True, None),
                                      ("Persian", (1100, 800), False, "fa"), ("Persian phone", (390, 844), True, "fa")):
        g = fresh(pw, target, viewport=size, mobile=mobile)
        if lang:
            if not g.ev("()=>__h.i18n.available().includes('" + lang + "')"):
                check("(no Persian in this build: %s skipped)" % label, True)
                g.close()
                continue
            g.ev("()=>{__h.i18n.set('" + lang + "')}")
            g.run(700)
        g.ev("()=>{document.querySelector('#ovStart .menu-screen.active .theme-picker').scrollIntoView({block:'center'})}")
        g.run(300)
        m = g.ev(BESIDE_PREVIEW)
        gaps = {k: apart(m["preview"], b["rect"]) for k, b in m["buttons"].items() if k != "ghost"}
        check("%s: the Z preview keeps 8px or more clear of the three menu buttons" % label, all(v is not None and v >= 8 for v in gaps.values()), gaps)
        widths = {k: round(b["rect"][2] - b["rect"][0], 1) for k, b in m["buttons"].items()}
        check("%s: the ghost piece menu button is as wide as the other three" % label, len(set(widths.values())) == 1, widths)
        check("%s: the menu buttons are no wider than the ON/OFF buttons (120px)" % label, max(widths.values()) <= 120.5, widths)
        if m["loaded"]:
            check("%s: no menu button clips its word" % label, not any(b["clipped"] for b in m["buttons"].values()), {k: b["clipped"] for k, b in m["buttons"].items()})
        if size[0] >= 360:
            overlaps = {k: [r for r in rects if apart(r, m["preview"]) is not None and apart(r, m["preview"]) < 0] for k, rects in m["labels"].items()}
            check("%s: the names of the three rows stay out of the preview" % label, not any(overlaps.values()), overlaps)
        check("%s: the page does not scroll sideways" % label, not m["scrollsSideways"])
        check("%s: no page errors" % label, not g.errors, str(g.errors[:3]))
        g.close()


def gamepad(pw, target):
    g = fresh(pw, target, viewport=(1100, 800))
    g.ev(PAD_JS)
    s = sel("[data-ghost]")
    check("the keyboard reaches the button", reach(g, s))
    before = g.ev(TEXT, s)
    g.page.keyboard.press("Enter")
    g.run(250)
    check("the list is open (for the gamepad)", g.ev(MENU) is not None)
    at = g.ev(MENU)["active"]
    pad_press(g, 13)  # d-pad down
    moved = g.ev(MENU)["active"]
    check("gamepad: the d-pad moves inside the list, not behind it", moved != at and g.ev(SCREEN_NAME) == "options", (at, moved))
    pad_press(g, 0)  # A
    g.run(300)
    check("gamepad: A picks the choice and closes the list", g.ev(MENU) is None and g.ev(TEXT, s) != before, (before, g.ev(TEXT, s)))
    g.page.keyboard.press("Enter")
    g.run(250)
    pad_press(g, 1)  # B
    g.run(300)
    check("gamepad: B closes the list and stays on Options", g.ev(MENU) is None and g.ev(SCREEN_NAME) == "options", g.ev(SCREEN_NAME))
    check("no page errors", not g.errors, str(g.errors[:3]))
    g.close()


def main():
    target = sys.argv[1] if len(sys.argv) > 1 else str(pathlib.Path(__file__).resolve().parents[2] / "apps/web/dist-single/TetriZZ.html")
    with sync_playwright() as pw:
        every_choice(pw, target)
        look_and_motion(pw, target)
        keyboard(pw, target)
        gestures(pw, target)
        placement(pw, target)
        right_to_left(pw, target)
        beside_the_preview(pw, target)
        gamepad(pw, target)
    print("%d/%d checks passed" % (sum(results), len(results)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
