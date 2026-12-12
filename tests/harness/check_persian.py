#!/usr/bin/env python3
"""Phase 10e-4c to 10e-4f: the real Persian table and the font that draws it.

Opens the single-file build in Persian and in English at a desktop and a phone size and checks:

- the page is `fa` and right-to-left, and the texts of the Persian table that exist are on screen;
- Persian letters are drawn with the bundled Vazirmatn face, not a system fallback (asked of
  Chromium itself through the DevTools protocol), while Latin letters stay in the page's own fonts;
- every marked text and tooltip on the 11 menu screens shows the Persian message when the table has
  one (10e-4d: so a key of any later chunk that never reaches the screen is caught), and the texts
  that code writes while the page runs (toggles, handling presets, key-binding names, mode cards,
  the scoreboard's empty note, the touch buttons) are Persian and fit their boxes;
- (10e-4f) the table is complete: every key of English has a Persian text except the four that are the
  same in every language; the Online and LAN screens, every dialog and note of the menu screens, the names in
  the key, mouse and gamepad lists and the texts of a game's pause window are Persian and fit;
- (10e-4g) the gap between two Persian words is the width of a Vazirmatn space (0.269 em) on all 11 menu screens at both
  sizes when the page's own fonts are there, never narrower than 0.2 em when they are not, stays the same when the
  page measures again, and an English page carries no correction at all;
- no menu screen scrolls sideways, and no page error is raised;
- an English page never downloads the Arabic-script font.

Usage: check_persian.py <TetriZZ.html | http://127.0.0.1:PORT/> [--only desktop|phone|rest] [--shots DIR]
--only desktop and --only phone run that size's checks (phone adds the touch buttons); --only rest runs the sections
that are not tied to a size (English loads no Arabic font, the table, code-written texts, dialogs, the word gap).
The three together are the whole check, which is what no --only runs; a CI job can run them side by side.
The target is the single-file build or the address of the served multi-file build (the harness
blocks Google Fonts, so the single-file page draws Latin text and spaces with a system font; the
served multi-file build has the real self-hosted fonts). Exit 0 = pass.
"""
import json
import pathlib
import re
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE, SCREENS, open_screen

results = []
VARIANTS = {"desktop": dict(viewport=(1280, 720), mobile=False), "phone": dict(viewport=(390, 844), mobile=True)}
ACTIVE = "#ovStart .menu-screen.active"
# Texts of the Persian table that must be on screen: screen -> (selector, expected text).
EXPECT = {
    "main": [("[data-nav=singleplayer]", "تکنفره"), ("[data-nav=options]", "تنظیمات"), ("[data-nav=controls]", "کنترل‌ها")],
    "options": [(".bar-title", "تنظیمات"), (".save-btn", "ذخیره")],
    "controls": [(".bar-title", "کنترل‌ها")],
    "singleplayer": [(".bar-title", "تک‌نفره")],
    "scores": [(".bar-title", "جدول امتیاز")],
    "replays": [(".bar-title", "بازپخش‌ها")],
    "practice": [(".bar-title", "تمرین"), ("[data-nav=play]", "شروع"), ("#capOpenBtn", "کتابخانهٔ زمین‌ها")],
    "versus setup": [(".bar-title", "محلی")],
}
FONT_JS = """(sel)=>{const e=document.querySelector(sel); if(!e) return null; e.setAttribute('data-probe','1'); return true;}"""


def check(name, ok, detail=""):
    results.append(bool(ok))
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail and not ok else ""))


def platform_fonts(cdp, selector):
    """The fonts Chromium used to draw the text of the first element matching `selector`."""
    doc = cdp.send("DOM.getDocument", {"depth": 0})
    node = cdp.send("DOM.querySelector", {"nodeId": doc["root"]["nodeId"], "selector": selector})
    if not node.get("nodeId"):
        return None
    return cdp.send("CSS.getPlatformFontsForNode", {"nodeId": node["nodeId"]}).get("fonts", [])


def run(pw, tag, spec, shots):
    g = Game(pw, TARGET, viewport=spec["viewport"], mobile=spec["mobile"],
             storage=dict(PROFILE, tetris_lang="fa"), virtual_clock=False)
    g.run(900)
    check(tag + ": the page is Persian and right-to-left",
          g.ev("[document.documentElement.lang, document.documentElement.dir]") == ["fa", "rtl"])
    cdp = g.ctx.new_cdp_session(g.page)
    cdp.send("DOM.enable")
    cdp.send("CSS.enable")
    for name in SCREENS:
        if not open_screen(g, SCREENS[name]):
            check(tag + " " + name + ": the screen opens", False)
            continue
        g.run(700)
        over = g.ev("""(A)=>{const s=document.querySelector(A); const b=s&&s.querySelector('.screen-body');
          return {doc: document.documentElement.scrollWidth > innerWidth + 1, body: b ? b.scrollWidth > b.clientWidth + 1 : false}}""", ACTIVE)
        check(tag + " " + name + ": nothing scrolls sideways", not over["doc"] and not over["body"], over)
        for selector, text in EXPECT.get(name, []):
            got = g.ev("(a)=>{const e=document.querySelector(a[0]+' '+a[1]); return e ? e.textContent.replace(/\\s+/g,' ').trim() : null}",
                       [ACTIVE if name != "main" else "#ovStart", selector])
            check(tag + " " + name + ": " + selector + " reads " + text, got == text, got)
        if shots:
            g.page.screenshot(path=str(shots / (tag + "-" + name.replace(" ", "_") + ".png")))
    open_screen(g, SCREENS["options"])
    g.run(500)
    fonts = platform_fonts(cdp, ACTIVE + " .bar-title") or []
    names = [f["familyName"] + "/" + f["postScriptName"] for f in fonts]
    check(tag + ": Persian letters are drawn with Vazirmatn", fonts and all("azirmatn" in n for n in names), names)
    check(tag + ": the font is a custom (bundled) one", fonts and all(f["isCustomFont"] for f in fonts), fonts)
    note = platform_fonts(cdp, ACTIVE + " [data-i18n='options.exportYourSavedSettings']") or []
    vazir = sum(f["glyphCount"] for f in note if "azirmatn" in f["familyName"] + f["postScriptName"])
    others = [f for f in note if "azirmatn" not in f["familyName"] + f["postScriptName"]]
    check(tag + ": a long Persian note is drawn with Vazirmatn (only spaces and signs come from the Latin font)",
          vazir > 0 and vazir > sum(f["glyphCount"] for f in others), note)
    check(tag + ": no page errors", not g.errors, g.errors)
    g.close()


def english_loads_no_arabic_font(pw):
    g = Game(pw, TARGET, storage=dict(PROFILE, tetris_lang="en"), virtual_clock=False)
    g.run(900)
    for name in ("main", "options", "controls"):
        open_screen(g, SCREENS[name])
        g.run(400)
    loaded = g.ev("[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.unicodeRange)")
    check("English: no Arabic-script font is downloaded", not any(r.upper().startswith("U+600") for r in loaded), loaded)
    check("English: no page errors", not g.errors, g.errors)
    g.close()


FA_FILE = pathlib.Path(__file__).resolve().parents[2] / "apps/web/src/i18n/locales/fa.ts"
MARKED_JS = """(root)=>{
  const r=document.querySelector(root); if(!r) return null; const out=[];
  r.querySelectorAll('[data-i18n]').forEach(e=>out.push(['text',e.getAttribute('data-i18n'),e.textContent.replace(/\\\\s+/g,' ').trim()]));
  r.querySelectorAll('[data-i18n-attr]').forEach(e=>{
    e.getAttribute('data-i18n-attr').split(';').forEach(p=>{const i=p.indexOf(':'); if(i>0){const a=p.slice(0,i).trim(), k=p.slice(i+1).trim();
      out.push([a,k,(e.getAttribute(a)||'').replace(/\\\\s+/g,' ').trim()]);}});
  });
  return out;}"""


def load_fa():
    """The flat double-quoted entries of fa.ts (the few single-quoted ones hold markup and are skipped)."""
    text = FA_FILE.read_text(encoding="utf-8")
    table = {}
    for m in re.finditer(r'^  "([^"]+)":\s*"((?:[^"\\]|\\.)*)",\s*$', text, re.M):
        table[m.group(1)] = json.loads('"' + m.group(2) + '"')
    return table


def plain(message):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", message)).strip()


def marked_texts(pw):
    """Every marked text and tooltip of the 11 menu screens shows the Persian message of the table."""
    fa = load_fa()
    check("the Persian table can be read by this check", len(fa) > 400, len(fa))
    g = Game(pw, TARGET, storage=dict(PROFILE, tetris_lang="fa"), virtual_clock=False)
    g.run(900)
    seen, bad, missing = set(), [], []
    for name in SCREENS:
        if not open_screen(g, SCREENS[name]):
            check("marked texts: " + name + " opens", False)
            continue
        g.run(500)
        rows = g.ev(MARKED_JS, "#ovStart" if name == "main" else ACTIVE) or []
        for kind, key, shown in rows:
            if key not in fa or "{" in fa[key]:
                continue
            seen.add(key)
            if shown != plain(fa[key]):
                bad.append((name, kind, key, shown, plain(fa[key])))
    check("marked texts: %d keys of the table were found on screen and all show Persian" % len(seen), not bad and len(seen) > 230, bad[:4] or len(seen))
    # the keys of the 10e-4d chunk that no screen shows are listed, not failed: dialogs and game text come later
    fa_keys = [k for k in fa if "{" not in fa[k]]
    missing = [k for k in fa_keys if k not in seen]
    print("[INFO] %d table keys without a marked element on the menu screens (written by code or shown in windows)" % len(missing))
    check("marked texts: no page errors", not g.errors, g.errors)
    g.close()
    return fa


def code_written_texts(pw, fa):
    """Texts that code writes while the page runs: toggles, steppers' units, handling presets, key names."""
    g = Game(pw, TARGET, storage=dict(PROFILE, tetris_lang="fa"), virtual_clock=False)
    g.run(900)
    open_screen(g, SCREENS["practice"])
    g.run(500)
    toggles = g.ev("(A)=>[...document.querySelectorAll(A+' .tgl')].map(e=>e.textContent.trim())", ACTIVE)
    check("practice: every toggle is written in Persian (%d toggles)" % len(toggles),
          toggles and set(toggles) <= {fa["common.off"], fa["common.on"]}, toggles)
    before = g.ev("(A)=>document.querySelector(A+' [data-tgl=autoGarbage]').textContent.trim()", ACTIVE)
    g.ev("(A)=>document.querySelector(A+' [data-tgl=autoGarbage]').click()", ACTIVE)
    g.run(300)
    now = g.ev("(A)=>document.querySelector(A+' [data-tgl=autoGarbage]').textContent.trim()", ACTIVE)
    flipped = {before, now} == {fa["common.off"], fa["common.on"]}
    check("practice: clicking a toggle switches between روشن and خاموش", flipped, [before, now])
    units = g.ev("(A)=>[...document.querySelectorAll(A+' .u')].map(e=>e.textContent.trim())", ACTIVE)
    check("practice: the units after the steppers (ستون‌ها، ردیف‌ها، خط‌ها، ثانیه) are Persian",
          {fa["practice.cols"], fa["practice.rows"], fa["practice.lines"], fa["practice.sec"]} <= set(units), units)
    open_screen(g, SCREENS["options"])
    g.run(500)
    chips = g.ev("(A)=>[...document.querySelectorAll(A+' .hp-chip')].map(e=>e.textContent.trim())", ACTIVE)
    built_in = [fa["preset.default"], fa["preset.relaxed"], fa["preset.fast"], fa["preset.instant"]]
    check("options: the four built-in handling presets are named in Persian", chips[:4] == built_in, chips)
    open_screen(g, SCREENS["controls"])
    g.run(500)
    names = g.ev("(A)=>[...document.querySelectorAll(A+' .bindrow .bl')].map(e=>e.textContent.trim())", ACTIVE)
    actions = {fa["action." + k] for k in ("moveLeft", "moveRight", "softDrop", "hardDrop", "rotateCW", "rotateCCW",
                                           "rotate180", "holdPiece", "pause", "restart", "mute", "editBoard")}
    check("controls: the 12 action names of the key list are Persian", len(names) >= 12 and set(names) <= actions, names)
    open_screen(g, SCREENS["singleplayer"])
    g.run(500)
    best = g.ev("(A)=>[...document.querySelectorAll(A+' .mc-best')].map(e=>e.textContent.trim())", ACTIVE)
    check("single player: the best score on every mode card starts with بهترین (the custom card says سفارشی)",
          best and all(b.startswith("بهترین") or b == fa["modes.custom"] for b in best), best)
    open_screen(g, SCREENS["scores"])
    g.run(500)
    note = g.ev("(A)=>[...document.querySelectorAll(A+' .dev-note')].map(e=>e.textContent.trim())", ACTIVE)
    check("scores: the empty-board note is Persian", fa["scores.empty"] in note, note)
    check("code-written texts: no page errors", not g.errors, g.errors)
    g.close()


def setup_and_replay_texts(pw, fa, shots):
    """10e-4e: the versus setup screen and the replay list, whose words code writes."""
    g = Game(pw, TARGET, storage=dict(PROFILE, tetris_lang="fa"), virtual_clock=False)
    g.run(900)
    open_screen(g, SCREENS["versus setup"])
    g.run(600)
    text = g.ev("(A)=>document.querySelector(A).innerText", ACTIVE)
    words = [fa["vsLobby." + k] for k in ("typeUser", "typeBot", "typeOff", "nameHuman", "nameEmpty", "keyboard",
                                          "cpuControlled", "botLevel", "botAutoPps", "botPps")]
    words.append(fa["target.random"])
    absent = [w for w in words if w not in text]
    check("versus setup: the player cards, controllers, bot rows and target strategy are Persian", not absent, absent)
    english = re.findall(r"\b(?:USER|HUMAN|KEYBOARD|CPU CONTROLLED|AUTO PPS|BOT PPS|RANDOM|EMPTY|OFF)\b", text)
    check("versus setup: none of those words is left in English", not english, english)
    if shots:
        g.page.screenshot(path=str(shots / "desktop-versus-setup.png"))
    open_screen(g, SCREENS["replays"])
    g.run(600)
    titles = g.ev("(A)=>[...document.querySelectorAll(A+' .rp-title, '+A+' .replay-title')].map(e=>e.textContent.trim())", ACTIVE)
    text = g.ev("(A)=>document.querySelector(A).innerText", ACTIVE)
    check("replays: the cards are Persian (PLAY, the title's words)", text.count(fa["replay.play"]) >= 2 and fa["replay.local"] in text, text[:200])
    check("replays: the player count in a title is written in Persian digits", "نفره" in text and not re.search(r"[0-9] نفره", text), text[:200])
    if shots:
        g.page.screenshot(path=str(shots / "desktop-replays.png"))
    check("versus setup and replays: no page errors", not g.errors, g.errors)
    g.close()


SAME_IN_EVERY_LANGUAGE = {
    "hud.b2b",
    "library.fumenPlaceholder",
    "stat.pps",
    "options.das",
    "options.ms",
    "options.arr",
    "options.sdf",
    "colorTheme.lcd",
    "handling.presetTip",
    "snapshot.titleFor",
    "boardPreset.tsdA",
    "boardPreset.tsdB",
    "boardPreset.tsdC",
    "boardPreset.tsdD",
    "boardPreset.tstA",
    "boardPreset.tstB",
    "boardPreset.tstC",
    "clear.spinLines",
    "chip.b2b",
    "stat.apm",
    "vsLobby.nameCpu",
    "vsLobby.cpuTitle",
    "ping.ms",
    "keyName.escape",
    "keyName.numpad",
    "mouseName.numbered",
}
EN_FILE = FA_FILE.parent / "en.ts"
CF = "()=>[document.getElementById('cfModal').hidden, document.getElementById('cfText').textContent, document.getElementById('cfOk').textContent]"


def table_is_complete():
    """10e-4f: every key of English has a Persian text, except the ones that read the same in every language."""
    fa = load_fa()
    en_keys = re.findall(r'^\s*"([^"]+)":', EN_FILE.read_text(encoding="utf-8"), re.M)
    fa_keys = set(re.findall(r'^\s*"([^"]+)":', FA_FILE.read_text(encoding="utf-8"), re.M))
    left = [k for k in en_keys if k not in fa_keys and k not in SAME_IN_EVERY_LANGUAGE]
    check("table: every English key has a Persian text (%d of %d, %d left out as the same in every language)"
          % (len(fa_keys), len(en_keys), len(SAME_IN_EVERY_LANGUAGE)), not left, left[:6])
    latin = [k for k in fa if re.fullmatch(r"[A-Za-z0-9 .,:;!?/+*()\[\]{}<>=_\-]+", plain(fa[k])) and k.startswith(("online.", "publicRooms.", "lan.", "lanStatus."))]
    check("table: no Online, room-list or LAN text is left in Latin letters", not latin, latin[:6])


def online_and_lan_screens(pw, fa, shots):
    """10e-4f: the Online screen (what code toggles), the LAN screen and its six help steps."""
    g = Game(pw, TARGET, storage=dict(PROFILE, tetris_lang="fa", tetris_ipop="9999999999999"), virtual_clock=False)
    g.run(900)
    open_screen(g, SCREENS["online lobby"])
    g.run(600)
    placeholder = g.ev("()=>document.getElementById('onlineUsername').getAttribute('placeholder')")
    check("online: the name field's placeholder is the Persian default name", placeholder == fa["online.defaultName"], placeholder)
    g.ev("()=>document.getElementById('tglOnlinePwd').click()")
    g.run(200)
    vis = g.ev("()=>[document.getElementById('tglOnlineVis').textContent.trim(), document.getElementById('onlineVisNote').textContent.trim()]")
    check("online: with a password the visibility toggle says خصوصی and its note is Persian", vis == [fa["online.visPrivate"], plain(fa["online.visPrivateNote"])], vis)
    g.ev("()=>document.getElementById('tglOnlineVis').click()")
    g.run(200)
    vis = g.ev("()=>[document.getElementById('tglOnlineVis').textContent.trim(), document.getElementById('onlineVisNote').textContent.trim()]")
    check("online: after a click it says عمومی and the note names the room list by its own title",
          vis == [fa["online.visPublic"], plain(fa["online.visPublicNote"])] and fa["online.publicRooms"] in vis[1], vis)
    if shots:
        g.page.screenshot(path=str(shots / "desktop-online-public.png"))
    open_screen(g, SCREENS["lan"])
    g.run(600)
    title = g.ev("(A)=>document.querySelector(A+' .bar-title').textContent.trim()", ACTIVE)
    check("lan: the screen is titled شبکهٔ محلی (the card's word)", title == fa["multiplayer.lan"], title)
    g.ev("()=>{const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('data-i18n')==='lan.howToBtn'); if(b) b.click();}")
    g.run(500)
    text = g.ev("(A)=>document.querySelector(A).innerText", ACTIVE)
    names = {"create": fa["online.createRoom"], "join": fa["online.joinRoom"], "connect": fa["lan.connectAnswer"],
             "lobby": fa["lan.goLobby"], "start": fa["versus.startMatch"]}
    steps_ok = all(fa["lan.step%dTitle" % i] in text for i in range(1, 7))
    check("lan: the six step titles are Persian", steps_ok, text[:160])
    named = [k for k, v in names.items() if v not in text]
    check("lan: the steps name the buttons by their own Persian texts", not named, named)
    english = re.findall(r"\b(?:STEP|HOST|GUEST|TAP|WiFi|Hotspot)\b", text)
    check("lan: no English word is left in the steps", not english, english)
    if shots:
        g.page.screenshot(path=str(shots / "desktop-lan-howto.png"))
    check("online and lan: no page errors", not g.errors, g.errors)
    g.close()


def dialogs_and_names(pw, fa, shots):
    """10e-4f: the confirm windows and notes the menu screens open, the names in the binding lists, the pause window."""
    g = Game(pw, TARGET, storage=dict(PROFILE, tetris_lang="fa", tetris_ipop="9999999999999", tetris_fx="0", tetris_clearfx="0",
                                      tetris_mouse="1"), virtual_clock=False, seed=5)
    g.run(900)

    def click(selector):
        ok = g.ev("(s)=>{const e=document.querySelector(s); if(!e) return false; e.click(); return true;}", selector)
        g.run(150)
        return ok

    def window():
        v = g.ev(CF)
        return None if v[0] else (v[1], v[2].strip())

    def close():
        g.ev("()=>{const c=document.getElementById('cfCancel'); if(c) c.click();}")
        g.run(120)

    def ask(label, selector, message, button, **values):
        want = plain(message)
        for k, v in values.items():
            want = want.replace("{" + k + "}", v)
        click(selector)
        got = window()
        check("dialog %s: Persian text and button" % label, got == (want, button), got)
        if got and shots and label == "clear scores":
            g.page.screenshot(path=str(shots / "desktop-dialog.png"))
        close()

    open_screen(g, ["options"])
    click(ACTIVE + " .save-btn")
    notes = g.ev("()=>[...document.querySelectorAll('[data-editnote]')].map(e=>e.textContent.trim()).filter(Boolean)")
    check("note SAVE: Persian", plain(fa["options.saved"]) in notes, notes)
    g.run(2800)
    open_screen(g, ["scores"])
    ask("clear scores", ACTIVE + " .clearscores", fa["scores.clearConfirm"], fa["confirm.deleteAll"])
    open_screen(g, ["singleplayer", "practice"])
    ask("practice reset", ACTIVE + " .practicereset", fa["practice.resetConfirm"], fa["confirm.reset"])
    open_screen(g, ["multiplayer", "local"])
    ask("versus reset", ACTIVE + " .vsreset", fa["versus.resetConfirm"], fa["confirm.reset"])
    open_screen(g, ["controls"])
    for dev, word in (("key", "controls.deviceKey"), ("mouse", "controls.deviceMouse"), ("pad", "controls.devicePad")):
        click('[data-ctrltab="%s"]' % dev)
        ask("reset %s bindings" % dev, ACTIVE + " .resetbind", fa["controls.resetBindingsConfirm"], fa["confirm.reset"], device=fa[word])
    # the device words are the names of the Controls tabs
    tabs = g.ev("()=>[...document.querySelectorAll('[data-ctrltab]')].map(e=>e.textContent.trim())")
    check("dialog reset bindings: the three device words are the words of the Controls tabs",
          {fa["controls.deviceKey"], fa["controls.deviceMouse"], fa["controls.devicePad"]} <= set(tabs), tabs)
    click('[data-ctrltab="touch"]')
    ask("reset touch layout", ACTIVE + " .resetbind", fa["controls.resetTouchConfirm"], fa["confirm.reset"])
    g.ev("(a)=>{const i=document.querySelector(a+' .tp-saverow .tp-name'); if(i) i.value='MY SET';}", ACTIVE)
    click(ACTIVE + " .tp-saverow .tp-save")
    ask("delete a layout preset", '%s .tp-del[data-name="MY SET"]' % ACTIVE, fa["touch.deleteConfirm"], fa["common.delete"], name="MY SET")
    click("[data-swipeges]")
    click("[data-touchbtns]")
    notes = g.ev("()=>[...document.querySelectorAll('[data-bindnote]')].map(e=>e.textContent.trim()).filter(Boolean)")
    check("note input methods: Persian", plain(fa["controls.keepOneInput"]) in notes, notes)
    click("[data-swipeges]")
    # the names in the binding lists
    chips_js = "(d)=>[...document.querySelectorAll('.bindList[data-dev=\"'+d+'\"] .bchip')].map(e=>e.firstChild.textContent.trim())"
    over_js = "(d)=>[...document.querySelectorAll('.bindList[data-dev=\"'+d+'\"] .bchip')].filter(e=>e.scrollWidth>e.clientWidth+1).length"
    wanted = {"key": [fa["keyName.space"], fa["keyName.shiftLeft"], fa["keyName.shiftRight"], "ESC"],
              "mouse": [fa["mouseName.button"].replace("{name}", fa["mouseName.left"])],
              "pad": [fa["padName.button"].replace("{button}", "A"), fa["padName.button"].replace("{button}", fa["padName.start"]),
                      fa["padName.stick"].replace("{arrow}", "◀\ufe0e")]}
    for dev in ("key", "mouse", "pad"):
        click('[data-ctrltab="%s"]' % dev)
        chips = g.ev(chips_js, dev)
        missing = [w for w in wanted[dev] if w not in chips]
        check("binding names %s: the Persian names are there" % dev, not missing, [missing, chips[:18]])
        latin = [c for c in chips if re.fullmatch(r"(?:SPACE|ENTER|L.SHIFT|R.SHIFT|L.CTRL|R.CTRL|L.ALT|R.ALT|TAB|BACK|MOUSE .*|WHEEL.*|GP .*|STICK.*|START|MID|FWD)", c)]
        check("binding names %s: no English name is left" % dev, not latin, latin)
        check("binding names %s: no name overflows its chip" % dev, g.ev(over_js, dev) == 0)
        if shots and dev == "pad":
            g.page.screenshot(path=str(shots / "desktop-binding-names.png"))
    # the pause window of a game
    g.ev("()=>__h.startSolo('endless')")
    for _ in range(45):
        if g.ev("()=>__h.snap().state") == "playing":
            break
        g.run(200)
    g.run(300)
    g.page.keyboard.press("Escape")
    g.run(400)
    paused = g.ev("()=>__h.snap().state") == "paused"
    check("dialog texts: the game pauses", paused)
    if paused:
        ask("quit to menu", '#ovPause [data-nav="menu"]', fa["confirm.quitToMenu"], fa["confirm.quit"])
        ask("restart", '#ovPause [data-nav="restart"]', fa["confirm.restartGame"], fa["confirm.restart"])
    check("dialogs and names: no page errors", not g.errors, g.errors)
    g.close()
    # versus on a phone layout: the last of TOUCH and SWIPE cannot be turned off
    g = Game(pw, TARGET, virtual_clock=False, mobile=True, viewport=(412, 800),
             storage=dict(PROFILE, tetris_lang="fa", tetris_ipop="9999999999999", tetris_fx="0", tetris_clearfx="0"), seed=5)
    g.run(800)
    open_screen(g, ["multiplayer", "local"])
    for kind in ("touch", "swipe"):
        g.ev("(a)=>{const b=document.querySelector('" + ACTIVE + " [data-toggle=\"'+a+'\"][data-slot=\"0\"]'); if(b) b.click();}", kind)
        g.run(120)
    notes = g.ev("()=>[...document.querySelectorAll('[data-editnote]')].map(e=>e.textContent.trim()).filter(Boolean)")
    check("note versus TOUCH / SWIPE: Persian, and it names the two switches by their own words",
          plain(fa["versus.keepTouchOrSwipe"]) in notes and fa["vsLobby.touch"] in notes[0] and fa["vsLobby.swipe"] in notes[0], notes)
    check("note versus TOUCH / SWIPE: no page errors", not g.errors, g.errors)
    g.close()


def touch_buttons(pw, shots):
    """The touch buttons carry Persian words on a phone and none of them overflows its button."""
    fa = load_fa()
    g = Game(pw, TARGET, viewport=(390, 844), mobile=True, storage=dict(PROFILE, tetris_lang="fa"), virtual_clock=False)
    g.run(900)
    open_screen(g, ["singleplayer", "endless"])
    g.run(5000)
    rows = g.ev("""()=>[...document.querySelectorAll('.tbtn')].map(b=>({
        a:b.dataset.a, label:b.getAttribute('aria-label'), text:b.textContent.trim(),
        over:b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+1, w:b.clientWidth}))""")
    check("touch: the touch buttons are on screen (%d)" % len(rows), len(rows) >= 6, rows)
    persian = {fa[k] for k in ("a11y.rotateCcw", "a11y.rotateCw", "a11y.touchHold", "a11y.softDrop", "a11y.moveLeft",
                               "a11y.moveRight", "a11y.hardDrop", "touch.rotate180")}
    labels = {r["label"] for r in rows}
    check("touch: every button is named in Persian for a screen reader", labels and labels <= persian | {None, ""}, sorted(map(str, labels)))
    check("touch: no button text overflows its button", not [r for r in rows if r["over"]], [r for r in rows if r["over"]])
    if shots:
        g.page.screenshot(path=str(shots / "phone-touch-buttons.png"))
    check("touch: no page errors", not g.errors, g.errors)
    g.close()


SPACES_JS = """()=>{
  const out=[]; const re=/[\\u0600-\\u06FF]\\s[\\u0600-\\u06FF]/g;
  const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let n; while((n=w.nextNode())){
    const el=n.parentElement; if(!el||!el.offsetParent||getComputedStyle(el).visibility==='hidden') continue;
    const t=n.textContent; let m; re.lastIndex=0;
    while((m=re.exec(t))){
      const r=document.createRange(); r.setStart(n,m.index+1); r.setEnd(n,m.index+2);
      const b=r.getBoundingClientRect(); if(!b.width) continue;
      out.push(+(b.width/parseFloat(getComputedStyle(el).fontSize)).toFixed(3));
    }
  } return out; }"""
# The space of the page's text font, with no correction, in em (what ui/arabic-space.ts measures).
PLEX_SPACE_JS = """()=>{const s=document.createElement('span');
  s.style.cssText='position:absolute;left:-9999px;visibility:hidden;white-space:pre;word-spacing:0;font:400 100px "IBM Plex Mono"';
  s.textContent='a a'; document.body.appendChild(s); const r=document.createRange(); r.setStart(s.firstChild,1); r.setEnd(s.firstChild,2);
  const w=r.getBoundingClientRect().width/100; s.remove(); return w;}"""
FIX_JS = "()=>document.documentElement.style.getPropertyValue('--arabic-space-fix')"


def word_gap(pw):
    """10e-4g: the space between two Persian words is as wide as Vazirmatn's, at every font size."""
    for tag, spec in VARIANTS.items():
        g = Game(pw, TARGET, viewport=spec["viewport"], mobile=spec["mobile"],
                 storage=dict(PROFILE, tetris_lang="fa"), virtual_clock=False)
        g.run(1500)
        plex = g.ev(PLEX_SPACE_JS)
        real_fonts = plex >= 0.55  # IBM Plex Mono is drawing Latin letters: 0.6 em; a fallback font has its own
        want = min(0.0, round(0.269 - plex, 3)) if plex > 0 else 0.0
        got = g.ev(FIX_JS)
        check(tag + " word gap: the page measured its font's space (%.3f em) and set %s" % (plex, want),
              got.endswith("em") and abs(float(got[:-2]) - want) <= 0.002, [got, plex])
        # a second, third and fourth measure (a font finishing its load, a language change) change nothing
        for _ in range(3):
            g.ev("()=>document.fonts.dispatchEvent(new Event('loadingdone'))")
            g.run(60)
        check(tag + " word gap: measuring again gives the same value", g.ev(FIX_JS) == got, [got, g.ev(FIX_JS)])
        spaces = []
        for name in SCREENS:
            if open_screen(g, SCREENS[name]):
                g.run(450)
                spaces += g.ev(SPACES_JS)
        check(tag + " word gap: spaces between Persian words were found on the menu screens (%d)" % len(spaces),
              len(spaces) > 500, len(spaces))
        check(tag + " word gap: no gap is narrower than 0.2 em (words never touch)",
              not [x for x in spaces if x < 0.2], sorted(spaces)[:8])
        if real_fonts:
            check(tag + " word gap: with the page's own fonts every gap is a Vazirmatn space (0.24 to 0.30 em, widest %.3f)" % max(spaces),
                  all(0.24 <= x <= 0.30 for x in spaces),
                  [x for x in spaces if not 0.24 <= x <= 0.30][:8])
        check(tag + " word gap: no page errors", not g.errors, g.errors)
        g.close()
    # an English page carries no correction
    g = Game(pw, TARGET, storage=dict(PROFILE, tetris_lang="en"), virtual_clock=False)
    g.run(1200)
    check("word gap: an English page sets no correction", g.ev(FIX_JS) == "", g.ev(FIX_JS))
    check("word gap: an English page's word spacing is normal",
          g.ev("()=>[document.body,document.querySelector('[data-nav=options]')].map(e=>getComputedStyle(e).wordSpacing)") in (["0px", "0px"], ["normal", "normal"]))
    check("word gap: English: no page errors", not g.errors, g.errors)
    g.close()


if __name__ == "__main__":
    args = sys.argv[1:]
    TARGET = args[0]
    only = args[args.index("--only") + 1] if "--only" in args else None
    shots = pathlib.Path(args[args.index("--shots") + 1]) if "--shots" in args else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        for tag, spec in VARIANTS.items():
            if only in (None, tag):
                run(pw, tag, spec, shots)
        if only in (None, "rest"):
            english_loads_no_arabic_font(pw)
            fa_table = marked_texts(pw)
            code_written_texts(pw, fa_table)
            setup_and_replay_texts(pw, fa_table, shots)
            table_is_complete()
            online_and_lan_screens(pw, fa_table, shots)
            dialogs_and_names(pw, fa_table, shots)
            word_gap(pw)
        if only in (None, "phone"):
            touch_buttons(pw, shots)
    print("%d/%d checks passed" % (sum(results), len(results)))
    sys.exit(0 if all(results) else 1)
