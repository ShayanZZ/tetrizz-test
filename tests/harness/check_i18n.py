"""Checks the page's string table (Phase 10e).
Usage: check_i18n.py <build.html | dist-directory> [--part table|runtime|settings_io|... ...]
Without --part every part runs, in the order of PARTS at the end of the file; the parts do not depend on each
other, so a CI job can run some of them (`--part` may be repeated).
- Every element marked for the table (data-i18n, data-i18n-words, data-i18n-attr) is filled in, and
  in the `pseudo` language (every table string visibly changed) every one of them shows the changed
  text: nothing marked keeps a copy of English.
- Switching to the pseudo language and back leaves the page's HTML exactly as it was.
- A language that says it is right-to-left sets `dir` and `lang` on the document, and English sets
  them back.
- Every extra language file the build has (none yet, or any added later) loads, sets `lang` and
  `dir`, is stored, is the start language after a reload, and switching back to English restores
  the page; a language the page does not have is refused.
- Text that code writes while the page runs comes from the table too (Phase 10e-2b): the values of
  the toggles and steppers in Options and Controls, the best score on a mode card, the rows of the
  scoreboard (and its empty message), the names, tooltips and the prompt of the key-binding lists,
  and the confirm window that asks to move a key. In the `pseudo` language each of them changes
  and in English each is as it was.
- The Board Library's text comes from the table too (Phase 10e-2b-2c): the preset boards (name, note
  and category by the preset's id), the saved list and its notes, the rename, delete and remove-all
  confirms, the board viewer with its queue editor, the export, import and fumen notes, and what is
  written when a board is saved. A name the player typed stays as typed, and what is stored never
  depends on the language. `dump_board_library.py` proves the English page unchanged against an
  older build.
- The capture window's text comes from the table too (Phase 10e-2b-2d): the notes for a missing or
  unreadable image, a screen capture that is unsupported, cancelled, waiting or running, a missing
  camera, a selection that is missing or too small, an area with no blocks, the preview's info line
  (with the detector's notes) and the notes after a save. What is stored for a saved board is written in
  the language of that moment. `dump_capture.py` proves the English page unchanged against an older
  build.
- A versus match's text comes from the table too (Phase 10e-3b): the ROUND banners and the HUD's ROUND
  label, ROUND WON and ROUND LOST on every board, VICTORY and DEFEAT, the result screen's title, the name
  of each row (` · HUMAN`, `(LV n)`) with its tooltip and short stats, and the stat boxes of all five
  versus modes. `dump_versus_text.py` proves the English page unchanged against an older build.
- The replay screens' text comes from the table too (Phase 10e-3c): the title of each saved replay (the
  mode by its id), the rounds, PLAY and the tooltips of a card, the empty-list note, the rename, delete
  and list-full windows (SAVE, WATCH ONLY), the four messages about a replay file, the toast when the
  browser has no room, the ROUND choices and banner of a replay, and the result screen's SAVE REPLAY /
  SAVED button. `dump_replay_text.py` proves the English page unchanged against an older build.
- The versus setup screen and a match's HUD come from the table too (Phase 10e-3d): the player cards (USER,
  BOT, OFF, HUMAN, CPU, EMPTY, KEYBOARD, MOUSE, TOUCH, SWIPE and the two notes about a controller), the bot
  rows (CPU n, LEVEL, AUTO PPS, BOT PPS, AUTO, ON / OFF and the reset tooltip), the five target strategies,
  the labels above each station's score (SCORE or ATTACK, LEVEL or APM, LINES), the extra arenas of a
  four-player match (headings, stat labels and the names a screen reader reads) and the countdown's GO.
  `dump_lobby_text.py` proves the English page unchanged against an older build.
- [INFO] lists, per screen, the visible text that is still not from the table (it stays English in
  every language). That list is the work left for the later parts of Phase 10e; it is not a failure.
Needs the single-file build (the `__h` test hook is not in the multi-file build). Exit 0 = pass.
"""
import json
import pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game, ROOT
from dump_ui_html import BODY_JS, SCREENS, PROFILE, canon, normalise, open_screen
from dump_board_library import LIST_JS, SEED_BOARDS, record as record_board_library
from dump_capture import record as record_capture
from dump_game_text import record as record_game_text
from dump_versus_text import MODES as VERSUS_MODES, record as record_versus_text
from dump_replay_text import record as record_replay_text
from dump_lobby_text import record as record_lobby_text

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + ((" - " + detail) if detail and not ok else ""))


MARKED_JS = """()=>{
  const out = {text: [], words: [], attrs: []};
  for (const e of document.querySelectorAll('[data-i18n]')) out.text.push([e.dataset.i18n, e.textContent.trim()]);
  for (const e of document.querySelectorAll('[data-i18n-words]')) out.words.push([e.dataset.i18nWords, e.textContent.trim(), e.querySelectorAll('span.w').length]);
  for (const e of document.querySelectorAll('[data-i18n-attr]'))
    for (const pair of e.dataset.i18nAttr.split(';')) { const [a, k] = pair.split(':'); out.attrs.push([k, a, e.getAttribute(a) || '']); }
  return out;
}"""

LEFTOVER_JS = """()=>{
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue.replace(/\\s+/g, ' ').trim();
    const p = n.parentElement;
    if (!text || !/[A-Za-z]{2}/.test(text) || !p) continue;
    if (['SCRIPT', 'STYLE'].includes(p.tagName) || p.closest('svg')) continue;
    if (!p.getClientRects().length) continue;
    if (!text.startsWith('[')) out.push(text);
  }
  return out;
}"""

TOGGLES = ("[data-ghost],[data-bg],[data-motion],[data-adaptive],[data-mouse],[data-mousesteer],"
           "[data-blockshape],[data-blockstyle],[data-colortheme],[data-gesture],[data-touchbtns],[data-swipeges]")


def runtime_values(target):
    """Text the page's code writes (not the markup) follows a language change and comes back."""
    with sync_playwright() as pw:
        scores = [
            {"d": "2026-01-02T10:00:00.000Z", "m": "endless", "s": 12345, "l": 40, "lv": 5, "t": 90000},
            {"d": "2026-01-03T10:00:00.000Z", "m": "ultra", "s": 8000, "l": 25, "lv": 3, "t": 120000},
            {"d": "2026-01-04T10:00:00.000Z", "m": "sprint", "s": 3000, "l": 40, "lv": 3, "t": 61000},
            {"d": "2026-01-05T10:00:00.000Z", "m": "sprint", "s": 900, "l": 12, "lv": 1, "t": 30000},
        ]
        g = Game(pw, target, virtual_clock=False,
                 storage=dict(PROFILE, tetris_ipop="9999999999999", tetris_fx="0", tetris_clearfx="0",
                              tetris_scores=json.dumps(scores)), seed=5)
        g.run(800)

        def texts(selector, attr=None):
            return g.ev("([s,a])=>[...document.querySelectorAll(s)].map(e=>(a?e.getAttribute(a):e.textContent)||'').map(x=>x.trim())", [selector, attr])

        def switch(to_pseudo):
            g.ev("()=>__h.i18n.pseudo()" if to_pseudo else "()=>__h.i18n.reset()")
            g.run(150)

        def changed(values):
            return bool(values) and all(v.startswith("[") for v in values)

        def plain(values):
            return bool(values) and all(v and not v.startswith("[") for v in values)

        # Options and Controls values, steppers, mode cards (all are in the page from the start).
        eng = texts(TOGGLES)
        check("runtime: English toggle values are filled in (%d)" % len(eng), plain(eng))
        steppers = texts('.step[data-s="fx"] .val, .step[data-s="clearFx"] .val')
        check("runtime: English steppers at zero say OFF", bool(steppers) and all(v == "OFF" for v in steppers), str(steppers))
        cards_en = texts(".mode-card:not([data-mode=vsbot]) .mc-best")
        check("runtime: English mode cards say BEST or CUSTOM (%d)" % len(cards_en), plain(cards_en) and all(v.startswith(("BEST", "CUSTOM")) for v in cards_en), str(cards_en))
        switch(True)
        check("runtime pseudo: every toggle value changes", changed(texts(TOGGLES)), str([v for v in texts(TOGGLES) if not v.startswith("[")]))
        check("runtime pseudo: the OFF of a stepper changes", changed(texts('.step[data-s="fx"] .val, .step[data-s="clearFx"] .val')))
        check("runtime pseudo: mode cards change", changed(texts(".mode-card:not([data-mode=vsbot]) .mc-best")))
        switch(False)
        check("runtime back to English: toggles, steppers and mode cards are as they were",
              texts(TOGGLES) == eng and texts('.step[data-s="fx"] .val, .step[data-s="clearFx"] .val') == steppers
              and texts(".mode-card:not([data-mode=vsbot]) .mc-best") == cards_en)

        # Scoreboard rows and the empty message.
        check("scores screen opens", open_screen(g, ["scores"]))
        for tab in ("endless", "sprint", "ultra"):
            g.ev("(t)=>document.querySelector('[data-scoretab=\"'+t+'\"]').click()", tab)
            g.run(100)
            rows = texts(".scoreList .sx")
            before = texts(".scoreList")
            expected = {"endless": ["LV 5 · 40 LINES"], "ultra": ["25 LINES"], "sprint": ["CLEAR", "DNF"]}[tab]
            check("scores %s: English rows read %s" % (tab, expected), sorted(set(rows)) == sorted(expected), str(rows))
            switch(True)
            check("scores %s pseudo: the row texts change" % tab, changed(texts(".scoreList .sx")))
            switch(False)
            check("scores %s back to English: the list is as it was" % tab, texts(".scoreList") == before)
        g.ev("()=>localStorage.removeItem('tetris_scores')")
        g.ev("()=>document.querySelector('[data-scoretab=\"endless\"]').click()")
        g.run(100)
        empty = texts(".scoreList .dev-note")
        check("scores: English empty message", empty and empty[0] == "No records yet — go set one!", str(empty))
        switch(True)
        check("scores pseudo: the empty message changes", changed(texts(".scoreList .dev-note")))
        switch(False)
        check("scores back to English: the empty message is as it was", texts(".scoreList .dev-note") == empty)

        # Key bindings: names, tooltips, the listening prompt, the confirm to move a key.
        check("controls screen opens", open_screen(g, ["controls"]))
        names = texts('.bindList[data-dev="key"] .bl')
        tips = texts('.bindList[data-dev="key"] .addbind, .bindList[data-dev="key"] .rm, .bindList[data-dev="key"] .rstrow', "title")
        check("controls: English action names and tooltips (%d, %d)" % (len(names), len(tips)), plain(names) and "MOVE LEFT" in names and plain(tips) and "Add binding" in tips and "Remove" in tips and "Reset" in tips, str(names[:3] + tips[:3]))
        switch(True)
        check("controls pseudo: action names change", changed(texts('.bindList[data-dev="key"] .bl')))
        check("controls pseudo: tooltips change", changed(texts('.bindList[data-dev="key"] .addbind, .bindList[data-dev="key"] .rm, .bindList[data-dev="key"] .rstrow', "title")))
        switch(False)
        check("controls back to English: names and tooltips are as they were",
              texts('.bindList[data-dev="key"] .bl') == names
              and texts('.bindList[data-dev="key"] .addbind, .bindList[data-dev="key"] .rm, .bindList[data-dev="key"] .rstrow', "title") == tips)

        g.ev("()=>document.querySelector('.bindList[data-dev=\"key\"] .addbind[data-act=\"moveLeft\"]').click()")
        g.run(100)
        prompt = texts(".bindList[data-dev=\"key\"] .listening")
        check("controls: English listening prompt", bool(prompt) and prompt[0].startswith("PRESS A KEY"), str(prompt))
        switch(True)
        check("controls pseudo: the listening prompt changes", changed(texts(".bindList[data-dev=\"key\"] .listening")))
        switch(False)
        check("controls back to English: the prompt is as it was", texts(".bindList[data-dev=\"key\"] .listening") == prompt)

        g.page.keyboard.press("ArrowRight")
        g.run(150)
        shown = g.ev("()=>!document.getElementById('cfModal').hidden")
        confirm = g.ev("()=>[document.getElementById('cfText').textContent, document.getElementById('cfOk').textContent, document.getElementById('cfCancel').textContent]")
        check("controls: English confirm to move a key", shown and "is already used by" in confirm[0] and "MOVE RIGHT" in confirm[0] and confirm[1:] == ["MOVE IT HERE", "CANCEL"], str(confirm))
        switch(True)
        pseudo_confirm = g.ev("()=>[document.getElementById('cfText').textContent, document.getElementById('cfOk').textContent, document.getElementById('cfCancel').textContent]")
        check("controls pseudo: the confirm window changes", "is already used by" not in pseudo_confirm[0] and all(v.startswith("[") for v in pseudo_confirm[1:]), str(pseudo_confirm))
        switch(False)
        check("controls back to English: the confirm window is as it was",
              g.ev("()=>[document.getElementById('cfText').textContent, document.getElementById('cfOk').textContent, document.getElementById('cfCancel').textContent]") == confirm)
        g.ev("()=>document.getElementById('cfCancel').click()")
        g.run(100)
        check("controls: no script error", not g.errors, str(g.errors[:2]))
        g.close()


def settings_io_values(target):
    """Text that ui/settings-io.ts writes (preset chips, notes, confirm windows) follows a language change."""
    import tempfile
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
        g.run(800)

        def texts(selector, attr=None):
            return g.ev("([s,a])=>[...document.querySelectorAll(s)].map(e=>(a?e.getAttribute(a):e.textContent)||'').map(x=>x.trim())", [selector, attr])

        def switch(to_pseudo):
            g.ev("()=>__h.i18n.pseudo()" if to_pseudo else "()=>__h.i18n.reset()")
            g.run(150)

        def note():
            shown = g.ev("()=>[...document.querySelectorAll('[data-editnote]')].map(e=>e.textContent).filter(Boolean)")
            return shown[0] if shown else ""

        def confirm():
            return g.ev("()=>[document.getElementById('cfText').textContent, document.getElementById('cfOk').textContent, document.getElementById('cfCancel').textContent]")

        def close_confirm():
            g.ev("()=>document.getElementById('cfCancel').click()")
            g.run(100)

        def pick_file(path):
            with g.page.expect_file_chooser() as fc:
                g.page.locator(".sf-import:visible").first.click()
            fc.value.set_files(path)
            g.run(400)

        def temp_file(name, text):
            path = tempfile.mkdtemp() + "/" + name
            pathlib.Path(path).write_text(text)
            return path

        def export_note():
            with g.page.expect_download():
                g.page.locator(".sf-export:visible").first.click()
            g.run(100)
            return note()

        check("settings io: options screen opens", open_screen(g, ["options"]))

        # Preset chips: the four built-in names and their tooltips.
        labels = texts(".hp-list .hp-apply")[:4]
        tips = texts(".hp-list .hp-apply", "title")[:4]
        check("settings io: English built-in presets and tooltips", labels == ["DEFAULT", "RELAXED", "FAST", "INSTANT"] and tips == ["DAS 150 ms · ARR 30 ms · SDF ×4", "DAS 190 ms · ARR 60 ms · SDF ×3", "DAS 110 ms · ARR 10 ms · SDF ×6", "DAS 90 ms · ARR 0 ms · SDF ∞"], str(labels + tips))
        switch(True)
        check("settings io pseudo: the preset names change", all(v.startswith("[") for v in texts(".hp-list .hp-apply")), str(texts(".hp-list .hp-apply")))
        check("settings io pseudo: the preset tooltips change", all(v.startswith("[") for v in texts(".hp-list .hp-apply", "title")), str(texts(".hp-list .hp-apply", "title")))
        switch(False)
        check("settings io back to English: chips are as they were", texts(".hp-list .hp-apply")[:4] == labels and texts(".hp-list .hp-apply", "title")[:4] == tips)

        # Export note (nothing unsaved yet), in both languages.
        check("settings io: English export note", export_note() == "Settings exported ✓", note())
        switch(True)
        check("settings io pseudo: the export note changes", export_note().startswith("["), note())
        switch(False)

        # Save a preset of the player's own: the note, then the delete tooltip.
        g.ev("()=>{document.querySelector('.hp-name').value='MYSET'; document.querySelector('.hp-save').click();}")
        g.run(100)
        check("settings io: English note after saving a preset", note() == "MYSET saved ✓", note())
        check("settings io: English delete tooltip", set(texts(".hp-del", "title")) == {"Delete preset"}, str(texts(".hp-del", "title")))
        switch(True)
        check("settings io pseudo: the delete tooltip changes", all(v.startswith("[") for v in texts(".hp-del", "title")) and texts(".hp-del", "title"), str(texts(".hp-del", "title")))
        check("settings io pseudo: a saved preset keeps the name it was saved under", "MYSET" in texts(".hp-list .hp-apply"), str(texts(".hp-list .hp-apply")))
        switch(False)

        # Notes for apply and for resetting a group, then the export note with unsaved changes.
        g.ev("()=>document.querySelector('.hp-apply[data-name=\"FAST\"]').click()")
        g.run(100)
        check("settings io: English note after applying a preset", note() == "FAST applied. Press SAVE to keep it.", note())
        switch(True)
        g.ev("()=>document.querySelector('.hp-apply[data-name=\"FAST\"]').click()")
        g.run(100)
        check("settings io pseudo: the note after applying a preset changes", note().startswith("["), note())
        switch(False)
        g.ev("()=>document.querySelector('.grp-reset[data-grp=\"audio\"]').click()")
        g.run(100)
        check("settings io: English note after resetting a group", note() == "Audio reset to defaults. Press SAVE to keep it.", note())
        switch(True)
        g.ev("()=>document.querySelector('.grp-reset[data-grp=\"audio\"]').click()")
        g.run(100)
        check("settings io pseudo: the note after a reset changes", note().startswith("[") and "Audio reset" not in note(), note())
        switch(False)
        check("settings io: English export note with unsaved changes", export_note() == "Exported the saved settings. Unsaved changes are not in the file.", note())
        switch(True)
        check("settings io pseudo: that export note changes", export_note().startswith("["), note())
        switch(False)

        # The delete confirm.
        g.page.locator(".hp-del:visible").first.click()
        g.run(150)
        c = confirm()
        check("settings io: English delete confirm", c[0].startswith("Delete preset MYSET?") and c[0].endswith("This cannot be undone.") and c[1:] == ["DELETE", "CANCEL"], str(c))
        close_confirm()
        switch(True)
        g.page.locator(".hp-del:visible").first.click()
        g.run(150)
        c = confirm()
        check("settings io pseudo: the delete confirm changes", "This cannot be undone" not in c[0] and "MYSET" in c[0] and all(v.startswith("[") for v in c[1:]), str(c))
        close_confirm()
        switch(False)

        # The import confirms: a file that is no settings file, and a good one with unknown entries.
        bad = temp_file("bad.json", "not json at all")
        good = temp_file("mine.json", '{"app":"TetriZZ","kind":"settings","version":1,"settings":{"tetris_das":"120","tetris_vol":"30","tetris_nope":"x"}}')
        pick_file(bad)
        c = confirm()
        check("settings io: English message for a file that is no settings file", c[0] == "That file is not a settings file (it could not be read)." and c[1] == "OK", str(c))
        close_confirm()
        pick_file(good)
        c = confirm()
        check("settings io: English import confirm", c[0] == "Import settings from mine.json?This replaces your saved handling, audio settings. Unsaved changes in Options are lost.1 unknown entries in the file are ignored." and c[1:] == ["IMPORT", "CANCEL"], str(c))
        close_confirm()
        switch(True)
        pick_file(bad)
        c = confirm()
        check("settings io pseudo: the message for a bad file changes", c[0].startswith("[") and c[1].startswith("["), str(c))
        close_confirm()
        pick_file(good)
        c = confirm()
        check("settings io pseudo: the import confirm changes", "This replaces your saved" not in c[0] and "mine.json" in c[0] and all(v.startswith("[") for v in c[1:]), str(c))
        close_confirm()
        switch(False)
        check("settings io: no script error", not g.errors, str(g.errors[:2]))
        g.close()


def install_snapshot_touch_values(target):
    """Text that ui/install.ts, practice/snapshot.ts and input/touch.ts write follows a language change."""
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
        g.run(800)

        def texts(selector, attr=None):
            return g.ev("([s,a])=>[...document.querySelectorAll(s)].map(e=>(a?e.getAttribute(a):e.textContent)||'').map(x=>x.trim())", [selector, attr])

        def switch(to_pseudo):
            g.ev("()=>__h.i18n.pseudo()" if to_pseudo else "()=>__h.i18n.reset()")
            g.run(150)

        def changed(values):
            return len(values) > 0 and all(v.startswith("[") for v in values)

        # Touch buttons: the bar, the editor, the saved layouts (the last two are drawn when the screen opens).
        check("touch: controls screen opens", open_screen(g, SCREENS["controls"]))
        g.ev("()=>document.querySelector('.ctrl-tab[data-ctrltab=\"touch\"]').click()")
        g.run(150)
        bar = texts("#touch .tbtn", "aria-label")
        want_aria = ["Hold", "Rotate CCW", "Rotate CW", "180°", "Soft Drop", "Move Left", "Move Right", "Hard Drop"]
        check("touch: English button names on the bar", bar == want_aria, str(bar))
        check("touch: English button names in the editor", texts(".touch-edit-btn", "aria-label")[:8] == want_aria, str(texts(".touch-edit-btn", "aria-label")))
        short = texts(".touch-edit-btn .te-label")[:8]
        check("touch: English short labels in the editor", short == ["HOLD", "CCW", "CW", "180°", "SOFT", "LEFT", "RIGHT", "DROP"], str(short))
        words = texts("#touch .tbtn")
        check("touch: English words on the bar", [w for w in words if w] == ["HOLD", "180°", "SOFT", "DROP"], str(words))
        empty = texts(".touch-preset-list .tp-empty")
        check("touch: English empty message", empty[:1] == ["No saved presets yet — arrange the buttons above, then save."], str(empty))
        g.ev("()=>{const b=document.querySelector('.tp-saverow .tp-save'); b.click();}")
        g.run(100)
        check("touch: a saved layout has the English delete tooltip", texts(".touch-preset-list .tp-del", "title")[:1] == ["Delete preset"], str(texts(".touch-preset-list .tp-del", "title")))
        switch(True)
        check("touch pseudo: the bar's names and words change", changed(texts("#touch .tbtn", "aria-label")) and changed([w for w in texts("#touch .tbtn") if w]), str(texts("#touch .tbtn", "aria-label")))
        check("touch pseudo: the editor's names and labels change", changed(texts(".touch-edit-btn", "aria-label")) and changed(texts(".touch-edit-btn .te-label")), str(texts(".touch-edit-btn .te-label")))
        check("touch pseudo: the delete tooltip changes", changed(texts(".touch-preset-list .tp-del", "title")), str(texts(".touch-preset-list .tp-del", "title")))
        g.ev("()=>{const b=document.querySelector('.touch-preset-list .tp-del'); b.click();}")
        g.run(150)
        g.ev("()=>{const c=document.getElementById('cfOk'); if (c) c.click();}")
        g.run(150)
        check("touch pseudo: the empty message changes", changed(texts(".touch-preset-list .tp-empty")), str(texts(".touch-preset-list .tp-empty")))
        switch(False)
        check("touch: back in English the bar and editor read as before", texts("#touch .tbtn", "aria-label") == want_aria and texts(".touch-edit-btn .te-label")[:8] == ["HOLD", "CCW", "CW", "180°", "SOFT", "LEFT", "RIGHT", "DROP"])

        # Practice settings toggles: written by refreshPractice whenever the screen opens (open_screen
        # reloads the page, which drops the test language, so the screen is left and opened again in place).
        tgl = '[data-tgl="levelUp"],[data-tgl="disableHold"],[data-tgl="infiniteHold"],[data-tgl="disableLock"],[data-tgl="autoGarbage"]'

        def reopen_practice():
            g.ev("()=>document.querySelector('#ovStart .menu-screen.active [data-back]').click()")
            g.run(450)
            g.ev("()=>document.querySelector('#ovStart .menu-screen.active [data-nav=\"practice\"],#ovStart .menu-screen.active [data-mode=\"practice\"]').click()")
            g.run(450)

        open_screen(g, SCREENS["practice"])
        before = texts(tgl)
        check("practice toggles: English ON or OFF", len(before) > 0 and all(v in ("ON", "OFF") for v in before), str(before))
        switch(True)
        reopen_practice()
        check("practice toggles pseudo: every one changes when the screen opens", changed(texts(tgl)), str(texts(tgl)))
        switch(False)
        reopen_practice()
        check("practice toggles: back in English as before", texts(tgl) == before, str(texts(tgl)))

        # Install window: each way a browser installs, in English, pseudo and English again.
        def pop():
            return g.ev("()=>[document.getElementById('ipopSub').textContent.trim(), document.getElementById('ipopSteps').textContent.trim(), document.getElementById('ipopSteps').classList.contains('show'), document.getElementById('ipopInstall').textContent.trim()]")

        manual = "Your browser doesn't offer automatic install here — add it manually:"
        g.ev("()=>__h.openInstallPop()")
        g.run(150)
        sub, steps, shown, btn = pop()
        check("install: desktop steps in English", sub == manual and steps.startswith("1. Look for the install icon") and shown and btn == "GOT IT", str((sub, steps[:40], shown, btn)))
        switch(True)
        sub, steps, shown, btn = pop()
        check("install pseudo: an open window is written again", changed([sub, steps, btn]) and shown, str((sub[:20], steps[:20], btn)))
        switch(False)
        sub, steps, shown, btn = pop()
        check("install: back in English", sub == manual and steps.startswith("1. Look for the install icon") and btn == "GOT IT", str((sub, steps[:40], btn)))
        for name, agent, first in (("Android", "Mozilla/5.0 (Linux; Android 14; Pixel) Chrome/150.0", "1. Tap the browser menu"), ("iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/605.1", "1. Tap the Share button")):
            g.ev("(ua)=>Object.defineProperty(navigator,'userAgent',{get:()=>ua,configurable:true})", agent)
            g.ev("()=>__h.openInstallPop()")
            g.run(100)
            sub, steps, shown, btn = pop()
            ok = steps.startswith(first) and shown and btn == "GOT IT" and (sub == manual if name == "Android" else sub.startswith("Safari deletes a site's saved data"))
            check("install: %s steps in English" % name, ok, str((sub[:30], steps[:30], shown, btn)))
            switch(True)
            sub, steps, shown, btn = pop()
            check("install pseudo: %s window changes" % name, changed([sub, steps, btn]), str((sub[:20], steps[:20], btn)))
            switch(False)
        g.ev("()=>window.dispatchEvent(new Event('beforeinstallprompt',{cancelable:true}))")
        g.run(100)
        sub, steps, shown, btn = pop()
        check("install: the browser's own prompt changes an open window", sub.startswith("Install the app for full screen") and btn == "INSTALL APP" and not shown, str((sub[:30], shown, btn)))
        switch(True)
        sub, steps, shown, btn = pop()
        check("install pseudo: the prompt variant changes", changed([sub, btn]), str((sub[:20], btn)))
        switch(False)
        g.ev("()=>{document.getElementById('installPop').classList.add('hidden'); document.getElementById('installPop').setAttribute('inert','');}")

        # Practice position from a replay: pick or view window, its title and its save button.
        check("snapshot: replays screen opens", open_screen(g, ["replays"]))
        g.ev("()=>document.querySelector('.rp-btn.play[data-replay-id]').click()")
        g.run(1500)
        g.ev("()=>document.getElementById('rpToPracticeBtn').click()")
        g.run(300)
        opened = g.ev("()=>!document.getElementById('ovSnap').classList.contains('hidden')")
        check("snapshot: the practice-position window opens from a replay", opened)
        if opened:
            def snap():
                return g.ev("()=>[document.getElementById('snapTitle').textContent.trim(), (document.getElementById('snInfo')||{textContent:''}).textContent.trim(), [...document.querySelectorAll('#snapBody .snap-lb')].map(e=>e.textContent.trim()), (document.getElementById('snSave')||{textContent:''}).textContent.trim(), (document.getElementById('snPlay')||{textContent:''}).textContent.trim(), (document.querySelector('#snapBody .dev-note')||{textContent:''}).textContent.trim()]")
            title, info, labels, save, play, note = snap()
            multi = not labels
            if multi:
                check("snapshot: English choose-a-board window", title == "Choose a board" and note.startswith("Tap the board you want to practice from."), str((title, note[:30])))
                switch(True)
                title, info, labels, save, play, note = snap()
                check("snapshot pseudo: the open pick window changes", changed([title, note]), str((title, note[:20])))
                switch(False)
                g.ev("()=>document.querySelector('#snapBody .snap-card').click()")
                g.run(200)
                title, info, labels, save, play, note = snap()
            check("snapshot: English view window", title.endswith("Practice position") and labels == ["HOLD", "CURRENT", "NEXT"] and save == "SAVE BOARD" and play == "PRACTICE NOW" and " blocks · " in info and " board · hold: " in info and " · current: " in info and " · next: " in info, str((title, labels, save, play, info)))
            switch(True)
            title, info2, labels2, save2, play2, _ = snap()
            check("snapshot pseudo: title, labels, buttons and the info line change", changed([title, info2, save2, play2]) and changed(labels2), str((title, info2, labels2, save2, play2)))
            switch(False)
            title, info3, labels3, save3, play3, _ = snap()
            check("snapshot: back in English the view reads as before", info3 == info and labels3 == labels and save3 == save and play3 == play, str((info3, labels3, save3, play3)))
            g.ev("()=>document.getElementById('snSave').click()")
            g.run(150)
            saved = g.ev("()=>[document.getElementById('snSave').textContent.trim(), document.getElementById('tzToast').textContent.trim()]")
            check("snapshot: saving shows the English button and toast", saved == ["SAVED ✓", "Saved to Board Library ✓"], str(saved))
        g.close()


def board_library_values(target):
    """The Board Library's text (Phase 10e-2b-2c): the preset boards come from the table by their id,
    the page's own notes and confirms follow the language, a name the player typed stays as typed,
    and what is stored never depends on the language."""
    import re
    en = record_board_library(target, False)
    ps = record_board_library(target, True)
    wrapped = lambda v: isinstance(v, str) and v.startswith("[")
    names = lambda html: re.findall(r'class="cbl-name">(.*?)</span>', html or "")
    metas = lambda html: re.findall(r'class="cbl-meta">(.*?)</span>', html or "")
    titles = lambda html: re.findall(r' title="(.*?)"', html or "")

    check("library English: the seeded list shows both boards and no preset yet", names(en["list: seeded"]) == ["MY BOARD", "SMALL ONE"], str(names(en["list: seeded"])))
    check("library English: ADD PRESETS adds the 18 presets under their English names", len(names(en["presets: list"])) == 20 and names(en["presets: list"])[2] == "TETRIS WELL RIGHT", str(names(en["presets: list"])[:4]))

    pnames = names(ps["presets: list"])
    check("library pseudo: the 18 presets show their names from the table, the two typed names stay", pnames[:2] == ["MY BOARD", "SMALL ONE"] and len(pnames) == 20 and all(wrapped(n) for n in pnames[2:]), str(pnames[:4]))
    check("library pseudo: every preset's note and category are from the table", all(wrapped(n) for n in re.findall(r'class="cbl-meta cbl-note">(.*?)</span>', ps["presets: list"])[1:]) and all(m.startswith("[PRESET") or "PRESET" not in m for m in metas(ps["presets: list"])[2:]) and all(wrapped(m.split(" · ")[0]) or re.match(r"^\d+×\d+", m.split(" · ")[0]) for m in metas(ps["presets: list"])), str(metas(ps["presets: list"])[:3]))
    check("library pseudo: the tooltips of a row change", titles(ps["presets: list"]) and all(wrapped(t) for t in titles(ps["presets: list"])), str(titles(ps["presets: list"])[:4]))
    check("library pseudo: a board's line (size, blocks, queue) changes", all(wrapped(m.split(" · ")[0]) or re.match(r"^\d+×\d+", m.split(" · ")[0]) for m in metas(ps["list: seeded"])), str(metas(ps["list: seeded"])))
    check("library pseudo: the typed note of a board stays", "my own note" in ps["list: seeded"])
    check("library pseudo: the list's notes change", wrapped(ps["list: note, none selected"]) and wrapped(ps["list: note, one selected"]), str(ps["list: note, none selected"]))
    check("library pseudo: ADD PRESETS' note changes, for added and for refreshed", wrapped(ps["presets: note"]) and wrapped(ps["presets again: note"]), str(ps["presets: note"]))
    check("library: what is stored is the same in every language (names, notes, categories, flags)", ps["presets: stored"] == en["presets: stored"] and ps["presets again: stored"] == en["presets again: stored"] and ps["rename preset, OK unchanged: stored"] == en["rename preset, OK unchanged: stored"])

    for step in ("rename own board", "rename preset", "delete preset", "remove all"):
        c = ps[step + ": confirm"]
        check("library pseudo: %s confirm changes (text, OK, cancel)" % step, wrapped(c["text"]) or "[" in c["text"], str(c))
        check("library pseudo: %s buttons change" % step, wrapped(c["ok"]) and wrapped(c["cancel"]), str(c))
    check("library pseudo: the rename box shows a typed name as typed and a preset's name from the table", ps["rename own board: input"] == "MY BOARD" and wrapped(ps["rename preset: input"]), "%s / %s" % (ps["rename own board: input"], ps["rename preset: input"]))
    check("library pseudo: the delete confirm names the preset in the current language", "[" in ps["delete preset: confirm"]["text"] and "TETRIS WELL" not in ps["delete preset: confirm"]["text"], ps["delete preset: confirm"]["text"])
    check("library pseudo: the board viewer's title, name field and size line change", wrapped(ps["viewer, preset: title"]) and wrapped(ps["viewer, preset: name field"]) and wrapped(ps["viewer, preset: size"]), str([ps["viewer, preset: title"], ps["viewer, preset: name field"], ps["viewer, preset: size"]]))
    check("library pseudo: the queue editor's empty messages and tooltips change", "[" in ps["viewer, preset: queue editor"] and "RANDOM BAG" not in ps["viewer, preset: queue editor"] and "NONE" not in ps["viewer, preset: queue editor"], ps["viewer, preset: queue editor"][-300:])
    check("library pseudo: a name typed in the viewer stays as typed, and the save toast changes", ps["viewer, saved: toast and title"][0] == "RENAMED" and wrapped(ps["viewer, saved: toast and title"][1]), str(ps["viewer, saved: toast and title"]))
    c = ps["viewer, unsaved close: confirm"]
    check("library pseudo: the unsaved-changes confirm and its three buttons change", wrapped(c["text"]) and wrapped(c["ok"]) and wrapped(c["cancel"]) and wrapped(c["stay"]), str(c))
    check("library pseudo: an empty board is named in the language of that moment", wrapped(ps["new board: viewer title"]), ps["new board: viewer title"])

    def newest(step):
        return [x for x in ps[step].split(" | ") if wrapped(x)]

    for step in ("export: note", "import not json: note", "import no boards: note", "import mixed: note", "import again: note", "import two: note", "fumen: empty import", "fumen: invalid import", "fumen: export, nothing selected", "fumen: export, a board selected"):
        check("library pseudo: %s changes" % step.replace(": note", ""), bool(newest(step)), ps[step])
    check("library pseudo: the board saved from a practice game is named and noted in the language of that moment", wrapped(ps["practice game: saved board toast"]) and wrapped(ps["practice game: stored"][0][0]) and wrapped(ps["practice game: stored"][0][1]), str(ps["practice game: stored"]))
    check("library pseudo: no script error", ps["script errors"] == [] and en["script errors"] == [], str(ps["script errors"] + en["script errors"]))

    # A language change redraws the list that is already drawn, and English comes back as it was.
    with sync_playwright() as pw:
        storage = dict(PROFILE, tetris_ipop="9999999999999", tetris_practice=json.dumps({"boards": SEED_BOARDS, "boardSel": -1}))
        g = Game(pw, target, virtual_clock=False, storage=storage, seed=5)
        g.run(800)
        open_screen(g, SCREENS["practice"])
        g.ev("()=>document.getElementById('capOpenBtn').click()")
        g.run(300)
        g.ev("()=>document.getElementById('capPresetsBtn').click()")
        g.run(300)
        before = g.ev(LIST_JS)
        g.ev("()=>__h.i18n.pseudo()")
        g.run(200)
        during = g.ev(LIST_JS)
        check("library: a language change redraws the open list at once", during != before and wrapped(names(during)[2]), str(names(during)[:3]))
        g.ev("()=>__h.i18n.reset()")
        g.run(200)
        check("library: back in English the list is exactly as it was", g.ev(LIST_JS) == before)
        g.close()


def capture_values(target):
    """The capture window's text (Phase 10e-2b-2d): every note comes from the table, keeps its error mark,
    and the preview's info line (and the detector's notes in it) follows the language."""
    en = record_capture(target, False)
    ps = record_capture(target, True)
    wrapped = lambda v: isinstance(v, str) and v.startswith("[")

    NOTES = {
        "apply with no image": "Load or capture an image first.",
        "unreadable image": "Could not read that image.",
        "screen: unsupported": "Screen capture is not supported in this browser.",
        "screen: cancelled": "Screen capture was cancelled.",
        "screen: waiting for a choice": "Choose the window or screen that shows the board…",
        "screen: running": "Switch to the board window if needed — the frame freezes automatically in 3 seconds, or click CAPTURE FRAME now.",
        "screen: frozen after 3 s": "Drag over the board — or over the whole screenshot, or just the stack. The detector finds the cells, the field and the stack by itself.",
        "image loaded": "Drag over the board — or over the whole screenshot, or just the stack. The detector finds the cells, the field and the stack by itself.",
        "apply with no selection": "Drag on the image to select an area first — the whole screenshot, just the board, or only the stack all work.",
        "selection too small": "Selection too small — drag across the whole playfield.",
        "nothing to save": "No blocks found — nothing to save.",
        "empty picture: after reading": "Could not find any blocks to read in that area. Try a bigger area that includes some coloured blocks.",
        "saved": "Board saved ✓ (34 blocks) — it is selected in Saved Boards below.",
        "camera: not available": "Camera is not available here.",
    }
    ERRORS = {"apply with no image", "unreadable image", "screen: unsupported", "screen: cancelled", "apply with no selection",
              "selection too small", "nothing to save", "empty picture: after reading", "camera: not available"}
    for step, text in NOTES.items():
        check("capture English: %s reads as it did" % step, en[step][0] == text, str(en[step]))
        check("capture English: %s has its error mark only when it was an error" % step, (en[step][1] == "error") == (step in ERRORS), str(en[step]))
        check("capture pseudo: %s changes and keeps its error mark" % step, wrapped(ps[step][0]) and ps[step][1] == en[step][1], str(ps[step]))
    check("capture pseudo: the shared-screen note gives the button's name from the table", "CAPTURE FRAME" not in ps["screen: running"][0] and "[" in ps["screen: running"][0][1:], ps["screen: running"][0])
    check("capture pseudo: the saved note names the board list from the table", "Saved Boards" not in ps["saved"][0] and ps["saved"][0].count("[") == 2, ps["saved"][0])

    # the preview's info line: the facts, then the detector's notes as one more fact
    plain = en["first read: preview"]["info"]
    check("capture English: the info line of a plain read", plain == "34 blocks · 10×20 board · cell ≈ 24 px", plain)
    check("capture English: the short board adds its note", en["short board: preview"]["info"] == "33 blocks · 10×4 board · cell ≈ 24 px · Stack is taller than the board — top rows were cut.", en["short board: preview"]["info"])
    check("capture English: the narrow stack adds its note", en["narrow stack, 10 columns: preview"]["info"].endswith("px · The selection is narrower than the board — placed in the middle (use ◀ ▶ to move it)."), en["narrow stack, 10 columns: preview"]["info"])
    check("capture English: the grey board adds its note", en["grey board: preview"]["info"] == "34 blocks · 10×20 board · cell ≈ 24 px · (grey-only board)", en["grey board: preview"]["info"])
    check("capture English: the column and row numbers beside the preview", (en["first read: preview"]["cols"], en["first read: preview"]["rows"], en["short board: preview"]["rows"]) == ("10", "20", "4"))
    for step in ("first read: preview", "short board: preview", "narrow stack, 10 columns: preview", "grey board: preview"):
        info = ps[step]["info"]
        check("capture pseudo: the info line of '%s' changes, its numbers stay" % step.replace(": preview", ""), wrapped(info) and "blocks" not in info and "×" in info, info)
    for step in ("short board: preview", "narrow stack, 10 columns: preview", "grey board: preview"):
        check("capture pseudo: the detector's note in '%s' is its own fact from the table" % step.replace(": preview", ""), ps[step]["info"].count("] · [") == 1, ps[step]["info"])
    check("capture pseudo: the numbers beside the preview are the same in every language", [ps[k]["cols"] for k in ("first read: preview", "short board: preview")] == [en[k]["cols"] for k in ("first read: preview", "short board: preview")])

    # what is stored: a saved board is named and noted in the language of that moment
    check("capture English: the saved board is named BOARD 1 and noted as before", en["saved: stored"] == [["BOARD 1", "Captured from an image.", 10, 20, 0]], str(en["saved: stored"]))
    check("capture pseudo: the saved board is named and noted in the language of that moment", len(ps["saved: stored"]) == 1 and wrapped(ps["saved: stored"][0][0]) and wrapped(ps["saved: stored"][0][1]) and ps["saved: stored"][0][2:] == [10, 20, 0], str(ps["saved: stored"]))
    check("capture: nothing is stored when there is nothing to save", en["nothing to save: stored"] == [] and ps["nothing to save: stored"] == [])
    check("capture: no script error", en["script errors"] == [] and ps["script errors"] == [], str(en["script errors"] + ps["script errors"]))


def game_text_values(target):
    """The text a running game writes (Phase 10e-3a): the names of a lock, the action line and the chips,
    the PERFECT CLEAR banner, the result screen of every solo mode, and the window that asks before
    leaving Options with changes. English is as the code wrote it; in the test language every text changes."""
    en = record_game_text(target, False)
    ps = record_game_text(target, True)
    wrapped = lambda v: isinstance(v, str) and v.startswith("[")

    check("game text: English names of a lock", en["lock 1 plain"][0] == "SINGLE" and en["lock 2 plain"][0] == "DOUBLE"
          and en["lock 3 plain"][0] == "TRIPLE" and en["lock 4 plain"][0] == "TETRIS"
          and en["lock 0 spin"][5] == "T-SPIN" and en["lock 1 mini"][5] == "T-SPIN MINI SINGLE"
          and en["lock 4 spin"][5] == "T-SPIN TRIPLE", str(en["lock 1 mini"]))
    check("game text: English action line and chips", en["tetris b2b combo"]["action"] == "TETRIS +3350 · B2B ×2 · COMBO ×3"
          and en["tetris b2b combo"]["b2b"] == "B2B ×2" and en["tetris b2b combo"]["combo"] == "COMBO ×3"
          and en["single perfect clear"]["action"] == "SINGLE +900"
          and "banner=PERFECT CLEAR" in en["single perfect clear"]["banners"], str(en["tetris b2b combo"]))
    check("game text: English result screens", en["endless new best"]["goText"] == "GAME OVER"
          and en["endless new best"]["bestHtml"] == 'BEST 12,345<span class="nb">NEW BEST</span>'
          and en["endless not best"]["bestHtml"] == "BEST 12,345"
          and en["ultra no score"]["bestHtml"] == "BEST —"
          and en["sprint clear"]["goText"] == "CLEAR!" and en["sprint clear"]["bestHtml"] == "BEST 0:32.3"
          and en["sprint over"]["goText"] == "GAME OVER"
          and en["ultra"]["goText"] == "TIME'S UP!"
          and en["practice"]["bestHtml"] == "PRACTICE · NO RECORDS", str(en["ultra no score"]))
    check("game text: English leave-Options window", en["options unsaved confirm"]["buttons"] == ["SAVE & EXIT", "KEEP EDITING", "DISCARD"]
          and "unsaved changes" in en["options unsaved confirm"]["text"], str(en["options unsaved confirm"]))

    names = [n for key, v in ps.items() if key.startswith("lock ") and key.split()[1] != "0" or key in ("lock 0 spin", "lock 0 mini") for n in v]
    check("game text pseudo: every name of a lock changes", names and all(wrapped(n) for n in names), str(names[:3]))
    check("game text pseudo: the piece letter survives in a spin name", ps["lock 1 spin"][5].startswith("[[T-"), ps["lock 1 spin"][5])
    act = ps["tetris b2b combo"]
    check("game text pseudo: the action line, both chips and the banner change",
          wrapped(act["b2b"]) and wrapped(act["combo"]) and "×2" in act["b2b"] and "×3" in act["combo"]
          and "+3350" in act["action"] and "B2B" not in act["action"] and "COMBO" not in act["action"]
          and "PERFECT CLEAR" not in ps["single perfect clear"]["banners"] and "banner=[" in ps["single perfect clear"]["banners"], str(act))
    for step in ("endless new best", "endless not best", "sprint clear", "sprint over", "ultra", "practice"):
        r = ps[step]
        labels = [r[k] for k in ("fLevelK", "fLinesK", "fComboK", "fTimeK", "fPiecesK", "fPpsK", "goText", "overTitle", "bestLine")]
        check("game text pseudo: %s result screen changes" % step, all(wrapped(v) for v in labels), str(labels))
    check("game text pseudo: NEW BEST and BEST change, the numbers stay", "ɃÉŠŢ 12,345" in ps["endless new best"]["bestHtml"]
          and 'class="nb">[' in ps["endless new best"]["bestHtml"] and "12,345" in ps["endless not best"]["bestHtml"], ps["endless new best"]["bestHtml"])
    conf = ps["options unsaved confirm"]
    check("game text pseudo: the leave-Options window changes (message and three buttons)", all(wrapped(b) for b in conf["buttons"]) and len(conf["buttons"]) == 3
          and "<b>" in conf["html"] and "unsaved" not in conf["text"], str(conf["buttons"]))
    check("game text: no page error in either language", not en.get("page errors") and not en["page errors 2"] and not ps.get("page errors") and not ps["page errors 2"],
          str(en.get("page errors")) + str(ps.get("page errors")))


def versus_text_values(target):
    """The words of a versus match (Phase 10e-3b): the round banners and HUD label, ROUND WON / ROUND LOST,
    VICTORY / DEFEAT, the result screen's title, rows and stat boxes, for all five versus modes. English is as
    the code wrote it; in the test language every word changes and the names and numbers stay."""
    en = record_versus_text(target, False)
    ps = record_versus_text(target, True)
    wrapped = lambda v: isinstance(v, str) and v.startswith("[")
    ks = lambda step: [b["k"] for b in step["boxes"] if b["shown"]]

    nxt = en["battle round 2 begins"]
    check("versus text: English round banners and HUD label", en["battle round end"]["banners"] == ["ROUND WON", "ROUND LOST", "ROUND LOST", "ROUND LOST"]
          and en["battle round end"]["hud"] == "ROUND 1" and en["battle round 2 label"]["hud2"] == "ROUND 2"
          and "ROUND 2" in nxt["bannerLog"] and en["battle round 1 start"]["hud"] == "ROUND 1", str(nxt["bannerLog"]))
    end = en["battle match end"]
    check("versus text: English result screen", end["title"] == "P1 WINS" and end["banners"] == ["VICTORY", "DEFEAT", "DEFEAT", "DEFEAT"]
          and end["headlineLabel"] == "TOTAL ATTACK SENT"
          and ks(end) == ["ATTACK SENT", "ATTACK RECEIVED", "APM", "WINS", "LINES", "MAX COMBO", "PPS", "PIECES", "TIME"], str(ks(end)))
    names = [r["html"].split("</span>")[0].split(">")[-1] for r in end["rows"]]
    check("versus text: English row names (human, bot level) and tooltip", names == ["P1 · HUMAN", "B2 (LV 7)", "P4 · HUMAN", "B3 (LV 3)"]
          and all(r["tip"] == "Tap to see this player's details" for r in end["rows"]), str(names))
    check("versus text: English stat boxes of the other modes", ks(en["sprint match end"]) == ["WINS", "LINES", "PIECES", "PPS", "MAX COMBO", "SCORE", "LEVEL"]
          and en["sprint match end"]["headlineLabel"] == "CLEAR TIME" and en["ultra match end"]["headlineLabel"] == "FINAL SCORE"
          and en["endless match end"]["headlineLabel"] == "SURVIVAL TIME", str(ks(en["sprint match end"])))

    check("versus text pseudo: ROUND WON, ROUND LOST and the HUD label change, the round number stays",
          all(wrapped(b) for b in ps["battle round end"]["banners"]) and wrapped(ps["battle round end"]["hud"]) and wrapped(ps["battle round end"]["hud2"])
          and ps["battle round 2 label"]["hud"].endswith("2]"), str(ps["battle round end"]))
    log = ps["battle round 2 begins"]["bannerLog"]
    check("versus text pseudo: the banner of the next round changes", any(wrapped(x) and x.endswith("2]") for x in log) and "ROUND 2" not in log, str(log))
    pend = ps["battle match end"]
    check("versus text pseudo: the title, VICTORY and DEFEAT change, the name stays", wrapped(pend["title"]) and pend["title"].startswith("[P1 ")
          and all(wrapped(b) for b in pend["banners"]) and "WINS" not in pend["title"], str(pend["title"]) + str(pend["banners"]))
    rows = [r["html"].split("</span>")[0].split(">")[-1] for r in pend["rows"]]
    check("versus text pseudo: the row names and tooltips change, the names of players stay",
          all(wrapped(n) for n in rows) and rows[0].startswith("[P1 ·") and "HUMAN" not in rows[0] and rows[1].startswith("[B2 (") and "LV" not in rows[1]
          and all(r["tip"] and not r["tip"].startswith("Tap") for r in pend["rows"]), str(rows))
    for mode in VERSUS_MODES:
        step = ps[mode + " match end"]
        labels = ks(step) + [step["headlineLabel"]]
        shorts = [x.group(1) for r in step["rows"] for x in __import__("re").finditer(r'st2k">([^<]*)<', r["html"])]
        check("versus text pseudo: %s stat labels and short stats change" % mode, labels and all(wrapped(v) for v in labels + shorts), str(labels[:4]) + str(shorts[:3]))
    second = ps["battle second row selected"]
    check("versus text pseudo: the other player's numbers use the changed labels", all(wrapped(v) for v in ks(second)) and wrapped(second["headlineLabel"]), str(ks(second)[:3]))
    check("versus text: no page error in either language", not any(k.endswith("page errors") for k in list(en) + list(ps)),
          str([k for k in list(en) + list(ps) if k.endswith("page errors")]))


def lobby_text_values(target):
    """The words of the versus setup screen and of a match's HUD (Phase 10e-3d): the player cards, the bot rows, the
    five target strategies, the phone's TOUCH / SWIPE, the labels above each station's score, the extra arenas'
    headings and screen reader names, and the countdown's GO. English is as the code wrote it; in the test language
    every word changes and the player names (P1, B2) and the numbers stay."""
    en = record_lobby_text(target, False)
    ps = record_lobby_text(target, True)
    wrapped = lambda v: isinstance(v, str) and v.startswith("[")
    heads = lambda step: [c["head"] for c in step["cards"]]

    two = en["setup: two humans and two bots"]
    check("lobby text: English cards", heads(two) == ["P1HUMAN", "B2CPU", "B3CPU", "P4HUMAN"]
          and [c["types"] for c in two["cards"]][:3] == [["USER*", "BOT"], ["USER", "BOT*"], ["USER", "BOT*", "OFF"]]
          and two["cards"][0]["devs"] == ["KEYBOARD*", "MOUSE"] and two["cards"][1]["note"] == "CPU CONTROLLED", str(two["cards"]))
    check("lobby text: English bot rows (CPU n, LEVEL, AUTO PPS, BOT PPS, AUTO, reset tooltip)", [b["text"] for b in two["bots"]] == [
        "CPU 2", "LEVEL\u22127+\u21ba", "AUTO PPSOFF", "BOT PPS\u22121+\u21ba", "CPU 3", "LEVEL\u22123+\u21ba", "AUTO PPSON", "BOT PPS\u2212AUTO+\u21ba"]
          and [t for b in two["bots"] for t in b["tips"]] == ["Reset"] * 4, str([b["text"] for b in two["bots"]]))
    free = en["setup: no free controller"]["cards"][2]["note"]
    check("lobby text: English controller note and its end", free == "NO FREE CONTROLLER<br>REASSIGN ONE FIRST"
          and en["setup: the note has gone"]["cards"][2]["note"] == "CPU CONTROLLED", str(free))
    check("lobby text: English empty slots", [c["head"] for c in en["setup: slots 3 and 4 empty, one bot"]["cards"]] == ["P1HUMAN", "B2CPU", "P3EMPTY", "P4EMPTY"], str(heads(en["setup: slots 3 and 4 empty, one bot"])))
    targets = [en["setup: target after click %d" % i] for i in range(1, 6)]
    check("lobby text: English target strategies", targets == ["RANDOM", "LAST ATTACKER", "LEAST GARBAGE", "MOST GARBAGE", "LOWEST STACK"], str(targets))
    check("lobby text: English phone buttons", en["phone: cards"]["cards"][0]["devs"] == ["TOUCH*", "SWIPE*"], str(en["phone: cards"]["cards"][0]))
    battle, endless, solo = en["battle: four players"], en["endless: four players"], en["solo endless: HUD labels"]
    check("lobby text: English HUD labels (battle: ATTACK / APM, the others: SCORE / LEVEL)",
          all(v == "LINES" for k, v in battle["hud"].items() if k.endswith("LnK") or k == "lnK")
          and {v for k, v in battle["hud"].items() if k.endswith("ScoreH3")} == {"ATTACK"} and {v for k, v in battle["hud"].items() if k.lower().endswith("lvlk")} == {"APM"}
          and {v for k, v in endless["hud"].items() if k.endswith("ScoreH3")} == {"SCORE"} and {v for k, v in endless["hud"].items() if k.lower().endswith("lvlk")} == {"LEVEL"}
          and solo == {"pScoreH3": "SCORE", "lvlK": "LEVEL", "lnK": "LINES"}, str(battle["hud"]))
    texts = [x[2] for x in battle["arena2"] if x[0] == "text"]
    aria = [x[2] for x in battle["arena2"] if x[0] == "aria"]
    check("lobby text: English extra arena", aria[:2] == ["Player 3", "Player 3 hold and score"] and "Player 3 next piece 5" in aria and "Player 3 playfield" in aria
          and set(["Hold", "Next", "PING", "CPU LEVEL", "B2B", "TIME", "PIECES", "PPS", "GO"]) <= set(texts), str(aria) + str(texts))

    pseudo_cards = ps["setup: two humans and two bots"]["cards"]
    check("lobby text pseudo: the types, devices and notes change and the player names stay",
          all(wrapped(b.rstrip("*")) for c in pseudo_cards for b in c["types"] + c["devs"]) and all(wrapped(c["note"]) for c in pseudo_cards[1:3])
          and [c["head"][:2] for c in pseudo_cards] == ["P1", "B2", "B3", "P4"] and all(c["head"][2:].startswith("[") for c in pseudo_cards), str(heads(ps["setup: two humans and two bots"])))
    pbots = ps["setup: two humans and two bots"]["bots"]
    check("lobby text pseudo: the bot rows and the reset tooltip change", all(wrapped(b["text"]) for b in pbots) and pbots[0]["text"].endswith("2]")
          and all(wrapped(t) for b in pbots for t in b["tips"]) and "CPU" not in "".join(b["text"] for b in pbots), str([b["text"] for b in pbots]))
    pfree = ps["setup: no free controller"]["cards"][2]["note"]
    check("lobby text pseudo: the controller note changes and keeps its line break", wrapped(pfree) and "<br>" in pfree and "FREE" not in pfree, str(pfree))
    ptargets = [ps["setup: target after click %d" % i] for i in range(1, 6)]
    check("lobby text pseudo: every target strategy changes", all(wrapped(t) for t in ptargets) and len(set(ptargets)) == 5, str(ptargets))
    check("lobby text pseudo: the phone buttons and the empty-slot cards change", all(wrapped(b.rstrip("*")) for b in ps["phone: cards"]["cards"][0]["devs"])
          and all(c["head"][2:].startswith("[") for c in ps["setup: slots 3 and 4 empty, one bot"]["cards"]), str(ps["phone: cards"]["cards"][0]))
    for mode in ("battle", "endless"):
        step = ps[mode + ": four players"]
        arena = step["arena2"] + step["arena3"]
        check("lobby text pseudo: %s HUD labels change" % mode, all(wrapped(v) for v in step["hud"].values()), str(step["hud"]))
        check("lobby text pseudo: %s extra arenas (headings, stat labels, banner GO, screen reader names) change" % mode,
              arena and all(wrapped(x[2]) for x in arena if x[0] in ("aria", "text")) and any(x[2].endswith("3]") for x in step["arena2"] if x[0] == "aria"),
              str([x for x in arena if not wrapped(x[2])][:4]))
    check("lobby text pseudo: the solo HUD labels change", all(wrapped(v) for v in ps["solo endless: HUD labels"].values()), str(ps["solo endless: HUD labels"]))
    check("lobby text: no page error in either language", not any(k.endswith("page errors") for k in list(en) + list(ps)),
          str([k for k in list(en) + list(ps) if k.endswith("page errors")]))


def online_text_values(target):
    """The words of the Online screen (Phase 10e-3e-1): the template's marked texts, the password and visibility
    toggles and the visibility note (their state is the `off` class, so a language change keeps ON / PUBLIC), the
    row labels of the room list and the leave / transfer / kick windows. English is as the code wrote it; in the
    test language every one of them changes, the state stays, and English comes back exactly."""
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE), seed=5)
        g.run(800)

        def texts(selector):
            return g.ev("(s)=>[...document.querySelectorAll(s)].map(e=>e.textContent.trim())", selector)

        def one(selector):
            return g.ev("(s)=>{const e=document.querySelector(s); return e?e.textContent.trim():null}", selector)

        def click(selector):
            g.ev("(s)=>document.querySelector(s).click()", selector)
            g.run(120)

        def switch(to_pseudo):
            g.ev("()=>__h.i18n.pseudo()" if to_pseudo else "()=>__h.i18n.reset()")
            g.run(200)

        wrapped = lambda v: isinstance(v, str) and v.startswith("[")
        check("online: the Online screen opens", open_screen(g, SCREENS["online lobby"]))
        screen = '[data-screen="online-lobby"] '
        marked = screen + "[data-i18n]"
        before = texts(marked)
        check("online: English marked texts as before", before[:3] == ["BACK", "ONLINE", "LEAVE"]
              and "Create a Room" in before and "Join a Room" in before and "COPY CODE" in before and "MOVE TO SPECTATORS" in before
              and "CHANGE PASSWORD" in before and "Players" in before and "Game Mode" in before, str(before[:12]))
        check("online: English toggles and note", one("#tglOnlinePwd") == "OFF" and one("#tglOnlineVis") == "PRIVATE"
              and one("#onlineVisNote") == "Only players with the room code can join.", str([one("#tglOnlinePwd"), one("#tglOnlineVis")]))
        check("online: the name field's placeholder", g.ev("()=>document.getElementById('onlineUsername').getAttribute('placeholder')") == "PLAYER"
              and g.ev("()=>document.getElementById('onlineRoomPassword').getAttribute('placeholder')") == "ENTER PASSWORD")

        click("#tglOnlinePwd")
        click("#tglOnlineVis")
        check("online: ON and PUBLIC after a click, with the public note", one("#tglOnlinePwd") == "ON" and one("#tglOnlineVis") == "PUBLIC"
              and one("#onlineVisNote") == "Listed under Public Rooms for everyone. You can still set a password.",
              str([one("#tglOnlinePwd"), one("#tglOnlineVis"), one("#onlineVisNote")]))

        state_on = texts(marked)
        switch(True)
        after = texts(marked)
        check("online pseudo: every marked text on the Online screen changes", len(after) == len(state_on) and all(wrapped(v) for v in after),
              str([v for v in after if not wrapped(v)][:5]))
        phold = g.ev("()=>[document.getElementById('onlineUsername'),document.getElementById('onlineRoomPassword')].map(e=>e.getAttribute('placeholder'))")
        check("online pseudo: the placeholders change", all(wrapped(v) for v in phold), str(phold))
        check("online pseudo: the toggles keep their state (ON, PUBLIC) and their text changes",
              wrapped(one("#tglOnlinePwd")) and wrapped(one("#tglOnlineVis")) and wrapped(one("#onlineVisNote")), str([one("#tglOnlinePwd"), one("#tglOnlineVis")]))
        on_class = g.ev("()=>['tglOnlinePwd','tglOnlineVis'].map(i=>document.getElementById(i).classList.contains('off'))")
        check("online pseudo: both toggles are still on in their class", on_class == [False, False], str(on_class))
        pub_note = one("#onlineVisNote")
        click("#tglOnlineVis")
        check("online pseudo: a click gives the private note and text in the test language", wrapped(one("#tglOnlineVis")) and wrapped(one("#onlineVisNote"))
              and one("#onlineVisNote") != pub_note, str([one("#tglOnlineVis"), one("#onlineVisNote")]))
        click("#tglOnlineVis")

        switch(False)
        check("online: English comes back exactly (texts, toggles, note)", texts(marked) == state_on and one("#tglOnlinePwd") == "ON" and one("#tglOnlineVis") == "PUBLIC"
              and one("#onlineVisNote") == "Listed under Public Rooms for everyone. You can still set a password.", str([one("#tglOnlinePwd"), one("#tglOnlineVis")]))
        click("#tglOnlinePwd")
        click("#tglOnlineVis")
        check("online: OFF and PRIVATE again after two more clicks", one("#tglOnlinePwd") == "OFF" and one("#tglOnlineVis") == "PRIVATE"
              and one("#onlineVisNote") == "Only players with the room code can join.", str([one("#tglOnlinePwd"), one("#tglOnlineVis")]))

        check("online: no page error", not g.errors, str(g.errors))
        g.close()


def replay_text_values(target):
    """The words of the replay screens (Phase 10e-3c): titles and cards of the list, the rename, delete and list-full
    windows, the four file messages, the storage toast, the ROUND choices and banner of a replay, the result screen's
    save button. English is as the code wrote it; in the test language every word changes and the names, the numbers
    and the stored mode name of an unknown mode stay."""
    import re
    en = record_replay_text(target, False)
    ps = record_replay_text(target, True)
    wrapped = lambda v: isinstance(v, str) and v.startswith("[")
    titles = lambda html: re.findall(r'replay-card-title">(.*?)</div>', html)
    metas = lambda html: re.findall(r'replay-card-meta">(.*?)</div>', html)

    check("replay text: English empty list", en["list empty"].endswith(">No saved replays yet. Finish a game and tap SAVE REPLAY.</div>"), en["list empty"][-80:])
    check("replay text: English titles of eight replays", titles(en["list of eight"]) == [
        "MULTIPLAYER · LOCAL · BATTLE · 2P · 1 BOT", "SINGLE · SPRINT", "MULTIPLAYER · ONLINE · 4 WIDE · 4P · 3 BOTS",
        "MULTIPLAYER · LOCAL · ULTRA · 3P · 1 BOT", "SINGLE · PRACTICE", "SINGLE · MARATHON X", "My &lt;b&gt;best&lt;/b&gt; run",
        "MULTIPLAYER · LOCAL · BATTLE · 2P"], str(titles(en["list of eight"])))
    check("replay text: English rounds, buttons and tooltips", [m.split(" · ")[1] for m in metas(en["list of eight"])][:3] == ["1 ROUND", "1 ROUND", "3 ROUNDS"]
          and sorted(set(re.findall(r'title="([^"]*)"', en["list of eight"]))) == ["Delete", "Download", "Rename"] and ">PLAY</button>" in en["list of eight"].replace("</svg>", ">"),
          str(metas(en["list of eight"])[:3]))
    check("replay text: English rename and delete windows", en["rename window"]["ok"] == "SAVE" and en["rename window"]["html"].startswith("Rename this replay:<br>")
          and en["rename window"]["inputLabel"] == "Replay name" and en["delete window"]["html"] == "Delete this <b>replay</b>?" and en["delete window"]["ok"] == "DELETE", str(en["rename window"]))
    full = en["list full window"]
    check("replay text: English list-full window", full["html"] == "The replay list is full (12 saved).<br>Saving this one deletes the oldest: <b>OLDEST &lt;i&gt;ONE&lt;/i&gt;</b>."
          and full["ok"] == "SAVE" and full["cancel"] == "WATCH ONLY" and en["list after watch only"] == 12, str(full))
    check("replay text: English file messages and storage toast", [en[k]["html"] for k in ("export failed", "file invalid", "file not json", "file compressed, no support")] == [
        "Could not export the replay.", "Invalid replay file.", "Failed to parse replay file.", "This replay is compressed and this browser can't open it."]
          and en["toast storage full"] == "Storage is nearly full: the oldest replay was removed to make room.", str(en["toast storage full"]))
    r1, r2 = en["watch only: playing, round 1"], en["watch only: round 2 chosen"]
    check("replay text: English ROUND choices and banner", r1["options"] == ["ROUND 1", "ROUND 2", "ROUND 3"] and r1["selectShown"] and "ROUND 2" in r2["log"]
          and r2["banners"] == ["ROUND 2"] * 4, str(r2))
    check("replay text: English result screen button", en["result screen before saving"]["label"] == "SAVE REPLAY" and en["result screen after saving"]["label"] == "SAVED ✓"
          and en["saved count"] == 1, str(en["result screen after saving"]))

    check("replay text pseudo: the empty list note changes and names the changed button", wrapped(ps["list empty"].split(">", 1)[1]) and "SAVE REPLAY" not in ps["list empty"], ps["list empty"][-90:])
    pt = titles(ps["list of eight"])
    check("replay text pseudo: every title of a known mode changes, an unknown mode and a typed name stay",
          all(wrapped(t) for t in pt[:5] + pt[7:]) and pt[5].endswith("MARATHON X]") and "SINGLE" not in pt[5] and pt[6] == "My &lt;b&gt;best&lt;/b&gt; run", str(pt))
    check("replay text pseudo: the number of bots and players stays", "3" in pt[2] and "4" in pt[2] and "1" in pt[0] and "2" in pt[0], pt[2])
    rounds_ps = [m.split(" · ")[1] for m in metas(ps["list of eight"])]
    check("replay text pseudo: rounds, PLAY and tooltips change", all(wrapped(r) for r in rounds_ps) and "ROUND" not in " ".join(rounds_ps)
          and not set(re.findall(r'title="([^"]*)"', ps["list of eight"])) & {"Delete", "Download", "Rename"} and "PLAY<" not in ps["list of eight"], str(rounds_ps[:2]))
    check("replay text pseudo: rename, delete and list-full windows change, names stay",
          wrapped(ps["rename window"]["html"]) and wrapped(ps["rename window"]["ok"]) and wrapped(ps["rename window"]["inputLabel"]) and wrapped(ps["delete window"]["html"])
          and wrapped(ps["delete window"]["ok"]) and wrapped(ps["list full window"]["html"]) and wrapped(ps["list full window"]["cancel"]) and wrapped(ps["list full window"]["ok"])
          and "OLDEST &lt;i&gt;ONE&lt;/i&gt;" in ps["list full window"]["html"] and "12" in ps["list full window"]["html"], str(ps["list full window"]["html"]))
    check("replay text pseudo: the four file messages and the storage toast change", all(wrapped(ps[k]["html"]) for k in ("export failed", "file invalid", "file not json", "file compressed, no support"))
          and wrapped(ps["toast storage full"]), str(ps["toast storage full"]))
    p1, p2 = ps["watch only: playing, round 1"], ps["watch only: round 2 chosen"]
    check("replay text pseudo: the ROUND choices and the banner of the round change, the number stays",
          all(wrapped(o) for o in p1["options"]) and [o[-2] for o in p1["options"]] == ["1", "2", "3"] and any(wrapped(x) and x.endswith("2]") for x in p2["log"]) and "ROUND 2" not in p2["log"], str(p2))
    check("replay text pseudo: the result screen's button changes before and after saving", wrapped(ps["result screen before saving"]["label"]) and wrapped(ps["result screen after saving"]["label"])
          and ps["result screen after saving"]["opacity"] == "0.65", str(ps["result screen after saving"]))
    bad = [k for k in list(en) + list(ps) if k.startswith("page errors")]
    check("replay text: no page error in either language", not bad, str(bad))


def number_text_values(target):
    """The numbers the page writes (Phase 10e-3e-4): scores, ranks, clock times, dates, counts. English is as the code
    wrote it before; in a test language with its own digits (Extended Arabic-Indic) every one of them is written in
    those digits, in the lists, on the mode cards and on the running HUD, and English comes back exactly."""
    import re
    scores = [
        {"d": "2026-01-02T10:00:00.000Z", "m": "endless", "s": 12345, "l": 40, "lv": 5, "t": 90000},
        {"d": "2026-01-03T10:00:00.000Z", "m": "ultra", "s": 8000, "l": 25, "lv": 3, "t": 120000},
        {"d": "2026-01-04T10:00:00.000Z", "m": "sprint", "s": 3000, "l": 40, "lv": 3, "t": 61000},
        {"d": "2026-01-05T10:00:00.000Z", "m": "sprint", "s": 900, "l": 12, "lv": 1, "t": 30000},
    ]
    ascii_digit = re.compile(r"[0-9]")
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False,
                 storage=dict(PROFILE, tetris_ipop="9999999999999", tetris_fx="0", tetris_clearfx="0",
                              tetris_scores=json.dumps(scores)), seed=5)
        errors = []
        g.page.on("pageerror", lambda e: errors.append(str(e)))
        g.run(800)

        def texts(selector):
            return g.ev("(s)=>[...document.querySelectorAll(s)].map(e=>(e.textContent||'').trim())", selector)

        def first_list(selector):
            """The page holds the scoreboard three times (menu, options, game over); read the first."""
            return g.ev("(s)=>[...document.querySelector('.scoreList').querySelectorAll(s)].map(e=>(e.textContent||'').trim())", selector)

        def digits_language(on):
            g.ev("()=>__h.i18n.use({}, {id:'en', name:'x', dir:'ltr', numberingSystem:'arabext'})" if on else "()=>__h.i18n.reset()")
            g.run(150)

        def tab(name):
            g.ev("(t)=>document.querySelector('[data-scoretab=\"'+t+'\"]').click()", name)
            g.run(100)

        cards_en = texts(".mode-card:not([data-mode=vsbot]) .mc-best")
        check("numbers: English mode cards write the best score with a comma", any(v == "BEST 12,345" for v in cards_en) and any(v == "BEST 8,000" for v in cards_en), str(cards_en))
        digits_language(True)
        cards_d = texts(".mode-card:not([data-mode=vsbot]) .mc-best")
        check("numbers: the best score on a mode card is written in the language's digits", bool(cards_d) and not any(ascii_digit.search(v) for v in cards_d if v.startswith("BEST")) and any(v.startswith("BEST") for v in cards_d), str(cards_d))
        digits_language(False)
        check("numbers: English mode cards are as they were after the switch back", texts(".mode-card:not([data-mode=vsbot]) .mc-best") == cards_en)

        check("numbers: the scores screen opens", open_screen(g, ["scores"]))
        english = {}
        for name, sv, rk in (("endless", ["12,345"], ["1"]), ("ultra", ["8,000"], ["1"]), ("sprint", ["1:01.0", "12 LINES"], ["1", "2"])):
            tab(name)
            english[name] = {k: first_list(k) for k in (".rk", ".sv", ".sd", ".sx")}
            e = english[name]
            check("numbers %s: English values, ranks and dates as before" % name,
                  e[".sv"] == sv and e[".rk"] == rk and all(re.fullmatch(r"\d{4}-\d{2}-\d{2}  \d{2}:\d{2}", d) for d in e[".sd"]) and len(e[".sd"]) == len(sv), str(e))
            digits_language(True)
            d = {k: first_list(k) for k in (".rk", ".sv", ".sd", ".sx")}
            check("numbers %s: in the test language no value, rank, date or count keeps an ASCII digit" % name,
                  all(v and not ascii_digit.search(x) for k in d for v in [1] for x in d[k]) and len(d[".sv"]) == len(sv), str(d))
            check("numbers %s: the clock mark and the lines of dates stay" % name,
                  all(":" in x for x in d[".sd"]) and all("-" in x for x in d[".sd"]), str(d[".sd"]))
            digits_language(False)
            back = {k: first_list(k) for k in (".rk", ".sv", ".sd", ".sx")}
            check("numbers %s: English comes back exactly" % name, back == e, str(back))

        # The running HUD: score, level, lines, pieces and time are written with the language's digits.
        hud = "()=>[...document.querySelectorAll('#score, #level, #lines, #stPieces, #stTime, #stPps')].map(e=>(e.textContent||'').trim())"
        g.ev("()=>__h.startSolo('endless')")
        g.run(4500)
        hud_en = g.ev(hud)
        g.reload()
        g.run(800)
        digits_language(True)
        g.ev("()=>__h.startSolo('endless')")
        g.run(4500)
        hud_d = g.ev(hud)
        digits_language(False)
        check("numbers HUD: English values are plain digits", len(hud_en) == 6 and all(ascii_digit.search(v) for v in hud_en), str(hud_en))
        check("numbers HUD: in the test language every HUD value is in the language's digits", len(hud_d) == 6 and not any(ascii_digit.search(v) for v in hud_d), str(hud_d))
        check("numbers HUD: the time keeps its colon and the speed its decimal mark", ":" in hud_d[3] and len(hud_d[5]) == 4 and "٫" in hud_d[5], str(hud_d))
        check("numbers: no page error while the digits changed", not errors, str(errors[:2]))
        g.close()


def stepper_values(target):
    """The values of the steppers and the typed fields (Phase 10e-3e-5a). English is what the page wrote before; in a test
    language with its own digits (Extended Arabic-Indic) every stepper value on Options, the practice settings and the
    versus setup is written in those digits (with the language's decimal mark), a value typed in either kind of digits is
    read back and stored as the same number, and the note for a number out of range is written in the language's digits."""
    import re
    from dump_ui_html import ACTIVE
    ascii_digit = re.compile(r"[0-9]")
    arabext = "()=>__h.i18n.use({}, {id:'en', name:'x', dir:'ltr', numberingSystem:'arabext'})"
    vals_js = "()=>[...document.querySelectorAll('%s .step .val, %s .vol-val')].map(e=>(e.textContent||'').trim())" % (ACTIVE, ACTIVE)
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999", tetris_fx="0", tetris_clearfx="0"), seed=5)
        errors = []
        g.page.on("pageerror", lambda e: errors.append(str(e)))
        g.run(800)

        def open_in(path, digits):
            """Opens a screen after the language is chosen (these screens write their numbers when they open)."""
            g.reload()
            g.run(500)
            if digits:
                g.ev(arabext)
                g.run(150)
            for step in path:
                ok = g.ev("(s)=>{const b=document.querySelector('%s [data-nav=\"'+s+'\"],%s [data-mode=\"'+s+'\"]'); if(!b) return false; b.click(); return true;}" % (ACTIVE, ACTIVE), step)
                if not ok:
                    return False
                g.run(450)
            return True

        screens = {"options": ["options"], "practice settings": ["singleplayer", "practice"], "versus setup": ["multiplayer", "local"]}
        english = {}
        for name, path in screens.items():
            check("steppers %s: the screen opens in English" % name, open_in(path, False))
            english[name] = g.ev(vals_js)
            check("steppers %s: English values are plain numbers or words" % name,
                  len(english[name]) >= 3 and all(re.fullmatch(r"[0-9]+(\.[0-9]+)?|OFF|AUTO|∞", v) for v in english[name]), str(english[name]))
            check("steppers %s: the screen opens in the test language" % name, open_in(path, True))
            d = g.ev(vals_js)
            check("steppers %s: in the test language no value keeps an ASCII digit" % name,
                  len(d) == len(english[name]) and not any(ascii_digit.search(v) for v in d), str(d))
            check("steppers %s: the words and signs among the values stay" % name,
                  all((e == x) for e, x in zip(english[name], d) if not ascii_digit.search(e)), str(d))
            if name == "versus setup":
                check("steppers versus setup: a decimal value is written with the language's decimal mark",
                      any("٫" in v for v in d) and not any("." in v for v in d), str(d))

        # Typed values (Options, DAS: 50 to 300).
        das = "%s .step[data-s=das] .val" % ACTIVE
        note = "()=>[...document.querySelectorAll('%s [data-editnote]')].map(e=>(e.textContent||'').trim()).filter(Boolean)" % ACTIVE

        def type_into(text, enter=True):
            g.page.click(das)
            g.run(120)
            g.page.fill(das + " input", text)
            if enter:
                g.page.keyboard.press("Enter")
                g.run(150)

        def save():
            """Options keeps a typed value until SAVE is pressed."""
            g.page.click("%s .save-btn" % ACTIVE)
            g.run(150)

        stored = "()=>localStorage.getItem('tetris_das')"
        shown_das = "(s)=>document.querySelector(s).textContent"
        check("typed numbers: Options opens (English)", open_in(["options"], False))
        type_into("999")
        n = g.ev(note)
        check("typed numbers: English note for a number out of range", n == ["Enter a number between 50 and 300"], str(n))
        check("typed numbers: the field stays open after a refused number", g.ev("(s)=>!!document.querySelector(s+' input')", das))
        g.page.keyboard.press("Escape")
        g.run(150)
        type_into("170")
        save()
        check("typed numbers: English value is stored", g.ev(stored) == "170" and g.ev(shown_das, das) == "170", str((g.ev(stored), g.ev(shown_das, das))))

        check("typed numbers: Options opens (test language)", open_in(["options"], True))
        g.page.click(das)
        g.run(120)
        shown = g.ev("(s)=>document.querySelector(s+' input').value", das)
        check("typed numbers: the field opens with the value in the language's digits", bool(shown) and not ascii_digit.search(shown), shown)
        g.page.keyboard.press("Escape")
        g.run(150)
        type_into("۱۶۰")
        save()
        check("typed numbers: digits of the language are read back and written back", g.ev(stored) == "160" and g.ev(shown_das, das) == "۱۶۰", str((g.ev(stored), g.ev(shown_das, das))))
        type_into("175")
        save()
        check("typed numbers: ASCII digits are read too", g.ev(stored) == "175" and g.ev(shown_das, das) == "۱۷۵", str((g.ev(stored), g.ev(shown_das, das))))
        type_into("\u0661\u0666\u0665")
        save()
        check("typed numbers: Arabic-Indic digits are read too", g.ev(stored) == "165" and g.ev(shown_das, das) == "۱۶۵", str((g.ev(stored), g.ev(shown_das, das))))
        type_into("۹۹۹")
        n = g.ev(note)
        check("typed numbers: the note for a number out of range is written in the language's digits", len(n) == 1 and "۵۰" in n[0] and "۳۰۰" in n[0] and not ascii_digit.search(n[0]), str(n))
        g.page.keyboard.press("Escape")
        g.run(150)
        save()
        check("typed numbers: leaving a refused number keeps the old value", g.ev(stored) == "165" and g.ev(shown_das, das) == "۱۶۵", str((g.ev(stored), g.ev(shown_das, das))))
        check("typed numbers: no page error", not errors, str(errors[:2]))
        g.close()


def dialog_text_values(target):
    """The words of the dialogs and notes that the menu screens' click handler opens, and the names in the key-binding lists
    (Phase 10e-3e-5b). Every one is opened by a real click, in English (exactly what the code wrote before) and in the
    test language (every text changes; a preset name stays), and English comes back."""
    from dump_ui_html import ACTIVE
    CF = "()=>[document.getElementById('cfModal').hidden, document.getElementById('cfText').textContent, document.getElementById('cfOk').textContent]"
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999", tetris_fx="0", tetris_clearfx="0", tetris_mouse="1"), seed=5)
        errors = []
        g.page.on("pageerror", lambda e: errors.append(str(e)))
        g.run(800)

        def switch(to_pseudo):
            g.ev("()=>__h.i18n.pseudo()" if to_pseudo else "()=>__h.i18n.reset()")
            g.run(120)

        def click(selector):
            ok = g.ev("(s)=>{const e=document.querySelector(s); if(!e) return false; e.click(); return true;}", selector)
            g.run(150)
            return ok

        def confirm_text():
            v = g.ev(CF)
            return None if v[0] else (v[1], v[2])

        def close_confirm():
            g.ev("()=>{const c=document.getElementById('cfCancel'); if(c) c.click();}")
            g.run(120)

        def question(name, opener, expected, label, pseudo_keeps=None):
            """Opens a confirm window with `opener` in English, in the test language and in English again (a window is
            written when it opens and a language can only be changed in Options, so each reading opens it afresh)."""
            check("dialog %s: the click opens a window" % name, opener())
            en = confirm_text()
            check("dialog %s: English text and button" % name, en == (expected, label), str(en))
            close_confirm()
            switch(True)
            opener()
            ps = confirm_text()
            keeps = ps is not None and all(k in ps[0] for k in (pseudo_keeps or []))
            check("dialog %s pseudo: text and button change" % name,
                  ps is not None and ps[0] != expected and ps[1].startswith("[") and ps[1] != label and keeps, str(ps))
            close_confirm()
            switch(False)
            opener()
            check("dialog %s back to English: as it was" % name, confirm_text() == en)
            close_confirm()

        # Options: SAVE.
        check("dialog texts: Options opens", open_screen(g, ["options"]))
        check("note SAVE: the click shows it", click("%s .save-btn" % ACTIVE))
        en = g.ev("()=>[...document.querySelectorAll('[data-editnote]')].map(e=>e.textContent.trim()).filter(Boolean)")
        check("note SAVE: English text", "Settings saved ✓" in en, str(en))
        g.run(2800)
        g.ev("()=>__h.i18n.pseudo()")
        g.run(120)
        click("%s .save-btn" % ACTIVE)
        ps = g.ev("()=>[...document.querySelectorAll('[data-editnote]')].map(e=>e.textContent.trim()).filter(Boolean)")
        check("note SAVE pseudo: the text changes", bool(ps) and all(v.startswith("[") for v in ps), str(ps))
        switch(False)
        g.run(2800)

        # Scoreboard: CLEAR.
        check("dialog texts: the scoreboard opens", open_screen(g, ["scores"]))
        question("clear scores", lambda: click("%s .clearscores" % ACTIVE),
                 "Delete all scoreboard records?This cannot be undone.", "DELETE ALL")

        # Practice and versus resets.
        check("dialog texts: practice settings open", open_screen(g, ["singleplayer", "practice"]))
        question("practice reset", lambda: click("%s .practicereset" % ACTIVE),
                 "Reset Practice settings to defaults?Your saved boards are kept.", "RESET")
        check("dialog texts: the versus setup opens", open_screen(g, ["multiplayer", "local"]))
        question("versus reset", lambda: click("%s .vsreset" % ACTIVE),
                 "Reset Versus settings to defaults?", "RESET")

        # Controls: one reset question per device, the layout presets and the input-method note.
        check("dialog texts: Controls opens", open_screen(g, ["controls"]))
        for dev, word in (("key", "keyboard"), ("mouse", "mouse"), ("pad", "gamepad")):
            click('[data-ctrltab="%s"]' % dev)
            question("reset %s bindings" % dev, lambda: click("%s .resetbind" % ACTIVE),
                     "Reset %s bindings to defaults?" % word, "RESET")
        click('[data-ctrltab="touch"]')
        question("reset touch layout", lambda: click("%s .resetbind" % ACTIVE),
                 "Reset touch layout and gestures to defaults?", "RESET")

        g.ev("(a)=>{const i=document.querySelector(a+' .tp-saverow .tp-name'); if(i) i.value='MY SET';}", ACTIVE)
        click("%s .tp-saverow .tp-save" % ACTIVE)
        question("delete a layout preset", lambda: click('%s .tp-del[data-name="MY SET"]' % ACTIVE),
                 "Delete preset MY SET?This cannot be undone.", "DELETE", ["MY SET"])
        click('[data-swipeges]')
        click('[data-touchbtns]')
        en = g.ev("()=>[...document.querySelectorAll('[data-bindnote]')].map(e=>e.textContent.trim()).filter(Boolean)")
        check("note input methods: English text", "Keep at least one input method enabled" in en, str(en))
        g.run(3700)
        switch(True)
        click('[data-touchbtns]')
        ps = g.ev("()=>[...document.querySelectorAll('[data-bindnote]')].map(e=>e.textContent.trim()).filter(Boolean)")
        check("note input methods pseudo: the text changes", bool(ps) and all(v.startswith("[") for v in ps), str(ps))
        switch(False)
        click('[data-swipeges]')

        # The names in the key-binding lists.
        chips_js = "(dev)=>[...document.querySelectorAll('.bindList[data-dev=\"'+dev+'\"] .bchip')].map(e=>e.firstChild.textContent.trim())"
        for dev, words in (("key", ["SPACE"]), ("mouse", ["MOUSE LEFT", "WHEEL ▲\ufe0e"]), ("pad", ["GP A", "GP START", "STICK ◀\ufe0e", "GP ▲\ufe0e"])):
            click('[data-ctrltab="%s"]' % dev)
            en = g.ev(chips_js, dev)
            seen = [w for w in words if w in en]
            check("binding names %s: English chips include %s" % (dev, words), len(seen) >= 1 and (dev != "pad" or len(seen) == len(words)) , str(en))
            switch(True)
            ps = g.ev(chips_js, dev)
            wordy = [e for e in en if len(set("ABCDEFGHIJKLMNOPQRSTUVWXYZ") & set(e)) >= 2 and not e.startswith("NUM") or e.startswith("NUM")]
            changed = [x for x, y in zip(en, ps) if x in wordy and y == x]
            arrows = [x for x, y in zip(en, ps) if x in ("◀\ufe0e", "▶\ufe0e", "▲\ufe0e", "▼\ufe0e") and y != x]
            check("binding names %s pseudo: every word changes, the arrow keys do not" % dev,
                  len(ps) == len(en) and not changed and not arrows, str([(x, y) for x, y in zip(en, ps) if x == y][:6]))
            switch(False)
            check("binding names %s back to English: the chips are as they were" % dev, g.ev(chips_js, dev) == en)

        # The leave, quit and restart questions of a game that is paused.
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
            question("quit to menu", lambda: click('#ovPause [data-nav="menu"]'),
                     "Quit to MAIN MENU?Your current game will be lost.", "QUIT")
            question("restart", lambda: click('#ovPause [data-nav="restart"]'),
                     "Restart this game?Your current progress will be lost.", "RESTART")
        check("dialog texts: no page error", not errors, str(errors[:2]))
        g.close()

        # Versus on a phone layout (the TOUCH and SWIPE switches only exist there): the last of the two cannot be turned off.
        g = Game(pw, target, virtual_clock=False, mobile=True, viewport=(412, 800),
                 storage=dict(PROFILE, tetris_ipop="9999999999999", tetris_fx="0", tetris_clearfx="0"), seed=5)
        phone_errors = []
        g.page.on("pageerror", lambda e: phone_errors.append(str(e)))
        g.run(800)
        notes_js = "()=>[...document.querySelectorAll('[data-editnote]')].map(e=>e.textContent.trim()).filter(Boolean)"

        def two_toggles():
            for kind in ("touch", "swipe"):
                g.ev("(k)=>{const b=document.querySelector('%s [data-toggle=\"'+k+'\"][data-slot=\"0\"]'); if(b) b.click();}" % ACTIVE, kind)
                g.run(120)

        check("dialog texts: the versus setup opens on a phone layout", open_screen(g, ["multiplayer", "local"]))
        check("note versus: the TOUCH and SWIPE switches are there",
              g.ev("(a)=>document.querySelectorAll(a+' [data-toggle=\"touch\"][data-slot=\"0\"], '+a+' [data-toggle=\"swipe\"][data-slot=\"0\"]').length", ACTIVE) == 2)
        # Both start on: turning TOUCH off is allowed, turning SWIPE off after it is not.
        two_toggles()
        en = g.ev(notes_js)
        check("note versus TOUCH / SWIPE: English text", "At least one of TOUCH / SWIPE must stay on" in en, str(en))
        g.run(2800)
        switch(True)
        g.ev("(a)=>{const b=document.querySelector(a+' [data-toggle=\"swipe\"][data-slot=\"0\"]'); if(b) b.click();}", ACTIVE)
        g.run(150)
        ps = g.ev(notes_js)
        check("note versus TOUCH / SWIPE pseudo: the text changes", bool(ps) and all(v.startswith("[") for v in ps), str(ps))
        switch(False)
        check("dialog texts: no page error on a phone layout", not phone_errors, str(phone_errors[:2]))
        g.close()


def table_values(target):
    with sync_playwright() as pw:
        g = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5)
        g.run(800)

        english = g.ev(MARKED_JS)
        empty = [k for k, t in english["text"] if not t] + [k for k, t, _ in english["words"] if not t] + [k for k, _, v in english["attrs"] if not v]
        check("English: every marked element is filled in (%d text, %d word, %d attribute)" % (len(english["text"]), len(english["words"]), len(english["attrs"])), not empty, "empty: " + ", ".join(sorted(set(empty))[:8]))
        check("English: the page is ltr and lang=en", g.ev("()=>__h.i18n.locale()") == {"id": "en", "dir": "ltr", "lang": "en", "htmlDir": "ltr"})

        before = {}
        for name, path in SCREENS.items():
            check("screen opens: " + name, open_screen(g, path))
            before[name] = canon(normalise(g.ev(BODY_JS)))

        g.ev("()=>__h.i18n.pseudo()")
        g.run(200)
        pseudo = g.ev(MARKED_JS)
        bad = [k for k, t in pseudo["text"] if not t.startswith("[")] + [k for k, t, _ in pseudo["words"] if not t.startswith("[")] + [k for k, _, v in pseudo["attrs"] if not v.startswith("[")]
        check("pseudo: every marked element shows the changed text", not bad, "still English: " + ", ".join(sorted(set(bad))[:8]))
        words_ok = all(n == len(t.split()) for _, t, n in pseudo["words"])
        check("pseudo: a words label has one span per word", words_ok)
        g.ev("()=>__h.i18n.reset()")
        g.run(200)
        after = g.ev(MARKED_JS)
        check("back to English: the marked text is as it was", after == english)

        same = True
        for name, path in SCREENS.items():
            open_screen(g, path)
            g.ev("()=>__h.i18n.pseudo()")
            g.ev("()=>__h.i18n.reset()")
            if canon(normalise(g.ev(BODY_JS))) != before[name]:
                same = False
                print("  html differs after pseudo and back on: " + name)
        check("pseudo and back leaves the HTML of every screen unchanged", same)

        g.ev("()=>__h.i18n.use({}, {id:'fa', name:'x', dir:'rtl'})")
        check("a right-to-left language sets dir and lang", g.ev("()=>__h.i18n.locale()") == {"id": "fa", "dir": "rtl", "lang": "fa", "htmlDir": "rtl"})
        g.ev("()=>__h.i18n.reset()")
        check("English sets them back", g.ev("()=>__h.i18n.locale()") == {"id": "en", "dir": "ltr", "lang": "en", "htmlDir": "ltr"})

        check("a language the page does not have is refused", g.ev("()=>__h.i18n.set('nope')") is False)
        have = g.ev("()=>__h.i18n.available()")
        check("English is the first language", have[:1] == ["en"], str(have))
        for lang in [x for x in have if x != "en"]:
            ok = g.ev("(id)=>__h.i18n.set(id)", lang)
            loc = g.ev("()=>__h.i18n.locale()")
            check("%s: loads and sets lang and dir" % lang, ok is True and loc["id"] == lang and loc["lang"] == lang and loc["htmlDir"] == loc["dir"], str(loc))
            check("%s: the choice is stored" % lang, g.ev("()=>localStorage.getItem('tetris_lang')") == lang)
            marked = g.ev(MARKED_JS)
            check("%s: marked text is filled in" % lang, not [k for k, t in marked["text"] if not t])
            # Not a reload: this harness's seed script reads localStorage at document start, and a
            # write made by the previous document is then lost about one time in four. A page that
            # starts with the choice stored is the same test and does not depend on that race.
            started = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999", tetris_lang=lang), seed=5)
            started.run(900)
            check("%s: a page that starts with it stored is in it" % lang, started.ev("()=>__h.i18n.locale()")["id"] == lang)
            started.close()
            g.ev("()=>__h.i18n.set('en')")
            check("%s: English can be chosen again" % lang, g.ev("()=>__h.i18n.locale()")["id"] == "en")
            check("%s: English matches the first start after the switch back" % lang, g.ev(MARKED_JS) == english)
        g.reload()
        g.run(800)

        total = 0
        for name, path in SCREENS.items():
            open_screen(g, path)
            g.ev("()=>__h.i18n.pseudo()")
            left = g.ev(LEFTOVER_JS)
            g.ev("()=>__h.i18n.reset()")
            total += len(left)
            print("[INFO] %-13s %3d visible texts not from the table, e.g. %s" % (name, len(left), "; ".join(sorted(set(left))[:5])[:150]))
        print("[INFO] total %d (to be moved into the table in the next parts of Phase 10e)" % total)
        g.close()


PARTS = {
    "table": table_values,
    "runtime": runtime_values,
    "settings_io": settings_io_values,
    "install_snapshot_touch": install_snapshot_touch_values,
    "board_library": board_library_values,
    "capture": capture_values,
    "game_text": game_text_values,
    "versus_text": versus_text_values,
    "replay_text": replay_text_values,
    "lobby_text": lobby_text_values,
    "online_text": online_text_values,
    "number_text": number_text_values,
    "stepper": stepper_values,
    "dialog_text": dialog_text_values,
}


def main(target, chosen):
    for name in chosen:
        PARTS[name](target)
    ok = bool(results) and all(results)
    print("i18n: " + ("PASS" if ok else "FAIL (%d)" % results.count(False)))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    args = sys.argv[1:]
    chosen = [args[i + 1] for i, a in enumerate(args) if a == "--part" and i + 1 < len(args)]
    rest = [a for i, a in enumerate(args) if a != "--part" and not (i > 0 and args[i - 1] == "--part")]
    if len(rest) != 1 or any(name not in PARTS for name in chosen) or args.count("--part") != len(chosen):
        print(__doc__)
        print("Parts: " + ", ".join(PARTS))
        sys.exit(2)
    main(rest[0], chosen or list(PARTS))
