"""Records the text of the Board Library (Phase 10e-2b-2c): the saved list, its notes, the rename,
delete and remove-all confirms, the board viewer with its queue editor, ADD PRESETS, the export,
import and fumen notes, a board made empty, and a board saved from a running practice game. The seeded list holds a board the player named, a
board of another size with a queue, and (after ADD PRESETS) the 18 presets.

Usage:
  dump_board_library.py <build.html> <out.json> [--pseudo]
      Writes {step: text}. With --pseudo the page shows the test language ("pseudo") first.
  dump_board_library.py --compare <before.json> <after.json>
      Prints every step whose text differs. Exit 0 = identical.
Needs the single-file build (the `__h` hook).
"""
import json, pathlib, re, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE, SCREENS, open_screen


def grid(rows, cols=10, vis=20):
    g = [[0] * cols for _ in range(vis)]
    for i, r in enumerate(rows):
        for x, ch in enumerate(r):
            g[vis - len(rows) + i][x] = int(ch)
    return g


SEED_BOARDS = [
    {"name": "MY BOARD", "cols": 10, "vis": 20, "grid": grid(["1100000000", "1111000000", "2222233333"]),
     "thumb": "", "fixedSize": True, "note": "my own note", "seq": {"q": [0, 1], "rem": [2, 3], "h": 4}},
    {"name": "SMALL ONE", "cols": 6, "vis": 10, "grid": grid(["110000", "111100"], 6, 10), "thumb": "", "fixedSize": True},
]

TEXT_JS = "(s)=>{const e=document.querySelector(s); return e ? e.textContent.trim() : null;}"
NOTES_JS = "()=>[...new Set([...document.querySelectorAll('#ovCapture [data-editnote]')].map(e=>e.textContent.trim()).filter(Boolean))].join(' | ')"
LIST_JS = """()=>{
  const l=document.getElementById('capBoardList'); if(!l) return null;
  const c=l.cloneNode(true);
  c.querySelectorAll('img').forEach(i=>i.setAttribute('src',''));
  c.querySelectorAll('[style]').forEach(e=>e.removeAttribute('style'));
  return c.innerHTML;
}"""
CONFIRM_JS = "()=>({text: document.getElementById('cfText').innerHTML, ok: document.getElementById('cfOk').textContent, cancel: document.getElementById('cfCancel').textContent, stay: document.getElementById('cfStay').hidden ? '' : document.getElementById('cfStay').textContent})"
STORED_JS = "()=>{const p=JSON.parse(localStorage.getItem('tetris_practice')||'{}'); return (p.boards||[]).map(b=>[b.name,b.note||'',b.cat||'',b.preset?1:0,b.edited?1:0])}"


def record(target, pseudo):
    out = {}
    with sync_playwright() as pw:
        storage = dict(PROFILE, tetris_ipop="9999999999999", tetris_practice=json.dumps({"boards": SEED_BOARDS, "boardSel": -1}))
        g = Game(pw, target, virtual_clock=False, storage=storage, seed=5)
        g.run(800)
        assert open_screen(g, SCREENS["practice"]), "practice screen does not open"
        if pseudo:
            g.ev("()=>__h.i18n.pseudo()")
            g.run(150)
        click = lambda sel: g.ev("(s)=>{const e=document.querySelector(s); if(!e) return false; e.click(); return true;}", sel)
        g.ev("()=>document.getElementById('capOpenBtn').click()")
        g.run(400)
        out["list: seeded"] = g.ev(LIST_JS)
        out["list: note, none selected"] = g.ev(TEXT_JS, "#capListNote")
        click("#capPresetsBtn")
        g.run(300)
        out["presets: note"] = g.ev(NOTES_JS)
        out["presets: list"] = g.ev(LIST_JS)
        out["presets: stored"] = g.ev(STORED_JS)
        click("#capPresetsBtn")
        g.run(300)
        out["presets again: note"] = g.ev(NOTES_JS)
        out["presets again: stored"] = g.ev(STORED_JS)
        click('#capBoardList .cbl-item[data-bi="0"] .cbl-info')
        g.run(200)
        out["list: note, one selected"] = g.ev(TEXT_JS, "#capListNote")
        click("#capSelNoneBtn")
        g.run(100)

        def confirm(step, sel, answer=None):
            click(sel)
            g.run(200)
            out[step + ": confirm"] = g.ev(CONFIRM_JS)
            if answer:
                out[step + ": input"] = g.ev("()=>{const i=document.getElementById('boardNameInput'); return i ? i.value : null}")
            click("#cfOk" if answer == "ok" else "#cfCancel")
            g.run(200)

        confirm("rename own board", '#capBoardList .cbl-item[data-bi="0"] [data-bact="name"]', "cancel")
        # a preset (the third board after the two seeded ones is the first preset, TETRIS WELL RIGHT)
        confirm("rename preset", '#capBoardList .cbl-item[data-bi="4"] [data-bact="name"]', "ok")
        out["rename preset, OK unchanged: stored"] = g.ev(STORED_JS)
        confirm("delete preset", '#capBoardList .cbl-item[data-bi="3"] [data-bact="del"]')
        confirm("remove all", "#capRemoveAllBtn")
        click('#capBoardList .cbl-item[data-bi="3"] [data-bact="view"]')
        g.run(400)
        out["viewer, preset: title"] = g.ev(TEXT_JS, "#bvTitle")
        out["viewer, preset: name field"] = g.ev("()=>document.getElementById('bvName').value")
        out["viewer, preset: size"] = g.ev(TEXT_JS, "#bvSize")
        out["viewer, preset: queue editor"] = g.ev("()=>['bvqHold','bvqNext','bvqThen'].map(i=>document.getElementById(i).innerHTML).join('||')")
        g.ev("()=>{const n=document.getElementById('bvName'); n.value='RENAMED'; n.dispatchEvent(new Event('input',{bubbles:true}));}")
        click("#bvSaveBtn")
        g.run(300)
        out["viewer, saved: toast and title"] = [g.ev(TEXT_JS, "#bvTitle"), g.ev("()=>{const e=document.getElementById('tzToast'); return e ? e.textContent.trim() : null}")]
        g.ev("()=>{const n=document.getElementById('bvName'); n.value='RENAMED2'; n.dispatchEvent(new Event('input',{bubbles:true}));}")
        g.page.keyboard.press("Escape")
        g.run(300)
        out["viewer, unsaved close: confirm"] = g.ev(CONFIRM_JS)
        click("#cfCancel")
        g.run(300)
        out["stored after viewer"] = g.ev(STORED_JS)
        # make an empty board, which opens the viewer as a draft
        click("#nbCreate")
        g.run(400)
        out["new board: viewer title"] = g.ev(TEXT_JS, "#bvTitle")
        out["new board: list note"] = g.ev(TEXT_JS, "#capListNote")
        g.page.keyboard.press("Escape")
        g.run(300)
        # files: export, import (not JSON, no boards, mixed), fumen messages
        click("#capExportFileBtn")
        g.run(300)
        out["export: note"] = g.ev(NOTES_JS)
        for step, body in (("not json", "{{{"), ("no boards", '{"x":1}'),
                           ("mixed", json.dumps({"boards": [{"name": "IN", "cols": 10, "vis": 2, "rows": ["0" * 10, "1" * 10]}, {"name": "BAD"}]})),
                           ("again", json.dumps({"boards": [{"name": "IN", "cols": 10, "vis": 2, "rows": ["0" * 10, "1" * 10]}]})),
                           ("two", json.dumps({"boards": [{"cols": 4, "vis": 2, "rows": ["0000", "1111"]}, {"name": "B2", "cols": 4, "vis": 2, "rows": ["0000", "1100"]}]}))):
            g.page.set_input_files("#capBoardsFile", files=[{"name": "b.json", "mimeType": "application/json", "buffer": body.encode()}])
            g.run(400)
            out["import %s: note" % step] = g.ev(NOTES_JS)
        out["after imports: list"] = g.ev(LIST_JS)
        g.ev("()=>{document.getElementById('fumenInput').value='';}")
        click("#fumenImportBtn")
        g.run(300)
        out["fumen: empty import"] = g.ev(NOTES_JS)
        g.ev("()=>{document.getElementById('fumenInput').value='not a fumen';}")
        click("#fumenImportBtn")
        g.run(1500)
        out["fumen: invalid import"] = g.ev(NOTES_JS)
        click("#capSelNoneBtn")
        click("#fumenExportBtn")
        g.run(300)
        out["fumen: export, nothing selected"] = g.ev(NOTES_JS)
        click('#capBoardList .cbl-item[data-bi="0"] .cbl-info')
        g.run(200)
        click("#fumenExportBtn")
        g.run(2500)
        out["fumen: export, a board selected"] = g.ev(NOTES_JS)
        # a board saved from a running practice game (the page reloads, so the test language is set again)
        assert open_screen(g, SCREENS["practice"]), "practice screen does not open"
        if pseudo:
            g.ev("()=>__h.i18n.pseudo()")
            g.run(150)
        click('#ovStart .menu-screen.active [data-nav="play"]')
        g.run(3200)
        click("#saveBoardBtn")
        g.run(300)
        out["practice game: saved board toast"] = g.ev("()=>{const e=document.getElementById('tzToast'); return e ? e.textContent.trim() : null}")
        out["practice game: stored"] = g.ev(STORED_JS)[-1:]
        out["script errors"] = g.errors
        g.close()
    return out


def clean(v):
    return json.loads(re.sub(r"\s+", " ", json.dumps(v)))


def main():
    if len(sys.argv) >= 2 and sys.argv[1] == "--compare":
        a, b = (json.load(open(p)) for p in sys.argv[2:4])
        bad = 0
        for k in sorted(set(a) | set(b)):
            if clean(a.get(k)) != clean(b.get(k)):
                bad += 1
                print("[DIFF] %s\n   before: %s\n   after:  %s" % (k, json.dumps(a.get(k))[:400], json.dumps(b.get(k))[:400]))
        print("board library: " + ("identical (%d steps)" % len(a) if not bad else "%d steps differ" % bad))
        sys.exit(1 if bad else 0)
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    data = record(sys.argv[1], "--pseudo" in sys.argv)
    json.dump(data, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
    print("wrote %d steps to %s" % (len(data), sys.argv[2]))


if __name__ == "__main__":
    main()
