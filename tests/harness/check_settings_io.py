"""Checks the Options extras: handling presets, RESET per section, and the settings file.
Usage: check_settings_io.py <build.html>
- the four built-in presets are there; applying one changes DAS, ARR and SDF but stores nothing until SAVE
- SAVE CURRENT adds a preset that is loaded at the next start; built-in names are refused; DELETE asks first
- RESET puts a section back to its defaults without saving it
- EXPORT writes only settings (never the player key, scores or replays)
- IMPORT asks first, replaces the settings, ignores keys outside the allowlist, refuses bad files
  and a file from a newer version, and a file made by EXPORT loads into a fresh page
Exit code 0 = all checks pass."""
import json, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game

CLICK = "(sel)=>document.querySelector(sel).click()"
TEXT = "(sel)=>document.querySelector(sel).textContent"
STORED = "(k)=>localStorage.getItem(k)"
OPEN_OPTIONS = "()=>__h.showScreen('options')"
SAVE_OPTIONS = (
    "()=>[...document.querySelectorAll('.sticky-bar')]"
    ".find(b=>b.textContent.includes('Options')).querySelector('.save-btn').click()"
)
CHIPS = "()=>[...document.querySelector('.hp-list').querySelectorAll('.hp-apply')].map(b=>b.dataset.name)"
ACTIVE = "()=>[...document.querySelector('.hp-list').querySelectorAll('.hp-chip.active .hp-apply')].map(b=>b.dataset.name)"
STEP = "([s,d])=>document.querySelector(`.step[data-s=\"${s}\"] button[data-d=\"${d}\"]`).click()"
VAL = "(s)=>document.querySelector(`.step[data-s=\"${s}\"] .val`).textContent"
SAVE_PRESET = (
    "(name)=>{const b=document.querySelector('.hp-save');"
    "b.closest('.tp-saverow').querySelector('.hp-name').value=name;b.click();}"
)
CF_OPEN = "()=>!document.getElementById('cfModal').hidden"
CF_TEXT = "()=>document.getElementById('cfText').textContent"
CF_OK_HIDDEN = "()=>document.getElementById('cfOk').hidden"
NOTE = "()=>[...document.querySelectorAll('[data-editnote]')].map(e=>e.textContent).join('|')"


def settings_file(path, settings):
    data = {"app": "TetriZZ", "kind": "settings", "version": 1, "exported": "2026-11-23T00:00:00Z",
            "settings": settings}
    path.write_text(json.dumps(data))
    return str(path)


def restart(pw, target, g, **over):
    """Start a new page with the storage the old one ended with, as a later visit would find it.
    (A browser reload right after a write can lose it on a busy machine, which says nothing about the page.)"""
    dump = g.ev("()=>Object.fromEntries(Object.entries(localStorage))")
    g.close()
    dump.update(over)
    g = Game(pw, target, seed=3, virtual_clock=False, storage=dump)
    g.run(500)
    return g


def pick_file(g, path):
    """Press IMPORT with a real click (a file chooser needs one) and give it `path`."""
    with g.page.expect_file_chooser() as fc:
        g.page.locator(".sf-import:visible").first.click()
    fc.value.set_files(path)
    g.run(400)


def main(target):
    ok = True

    def check(name, cond, detail=""):
        nonlocal ok
        print(("[PASS] " if cond else "[FAIL] ") + name + (" " + str(detail) if detail else ""))
        ok = ok and cond

    tmp = pathlib.Path(tempfile.mkdtemp())
    with sync_playwright() as pw:
        # ---------- presets ----------
        g = Game(pw, target, seed=3, virtual_clock=False)
        g.run(500)
        g.ev(OPEN_OPTIONS)
        g.run(300)
        check("four built-in presets are listed", g.ev(CHIPS) == ["DEFAULT", "RELAXED", "FAST", "INSTANT"], g.ev(CHIPS))
        check("DEFAULT is marked while the values are the defaults", g.ev(ACTIVE) == ["DEFAULT"], g.ev(ACTIVE))
        check("built-in presets have no delete button", g.ev("()=>document.querySelectorAll('.hp-del').length") == 0)
        g.ev(CLICK, '.hp-apply[data-name="FAST"]')
        vals = (g.ev(VAL, "das"), g.ev(VAL, "arr"), g.ev(VAL, "sdf"))
        check("FAST sets DAS 110, ARR 10, SDF 6", vals == ("110", "10", "6"), vals)
        check("FAST is the marked preset", g.ev(ACTIVE) == ["FAST"], g.ev(ACTIVE))
        check("nothing is stored before SAVE", g.ev(STORED, "tetris_das") is None)
        g.ev(CLICK, '.hp-apply[data-name="INSTANT"]')
        check("INSTANT shows SDF as the infinity sign", g.ev(VAL, "sdf") == "∞", g.ev(VAL, "sdf"))
        g.ev(CLICK, '.hp-apply[data-name="FAST"]')
        g.ev(SAVE_OPTIONS)
        g.run(300)
        stored = (g.ev(STORED, "tetris_das"), g.ev(STORED, "tetris_arr"), g.ev(STORED, "tetris_sdf"))
        check("SAVE stores the preset's values (SDF as its option index)", stored == ("110", "10", "5"), stored)
        g.ev(STEP, ["das", 10])
        check("changing a value by hand clears the marked preset", g.ev(ACTIVE) == [], g.ev(ACTIVE))
        g.ev(STEP, ["das", -10])
        check("going back to the same values marks it again", g.ev(ACTIVE) == ["FAST"], g.ev(ACTIVE))

        g.ev(SAVE_PRESET, "my  set!")
        g.run(200)
        check("SAVE CURRENT adds a cleaned-up preset", g.ev(CHIPS)[-1] == "MY SET", g.ev(CHIPS))
        saved = json.loads(g.ev(STORED, "tetris_handling_presets") or "[]")
        check("the saved list holds the current values", saved == [{"name": "MY SET", "das": 110, "arr": 10, "sdf": 6}], saved)
        g.ev(SAVE_PRESET, "fast")
        g.run(200)
        check("a built-in name is refused", g.ev(CHIPS).count("FAST") == 1 and "built-in" in g.ev(NOTE), g.ev(NOTE))
        g.ev(SAVE_PRESET, "")
        g.run(200)
        check("an empty name gets a free one (SET 1)", "SET 1" in g.ev(CHIPS), g.ev(CHIPS))
        g = restart(pw, target, g)
        g.ev(OPEN_OPTIONS)
        g.run(300)
        check("saved presets are loaded at the next start", g.ev(CHIPS)[4:] == ["MY SET", "SET 1"], (g.ev(CHIPS), g.ev(STORED, "tetris_handling_presets")))
        g.ev(CLICK, '.hp-del[data-name="MY SET"]')
        g.run(100)
        check("DELETE asks first", g.ev(CF_OPEN) and "MY SET" in g.ev(CF_TEXT), g.ev(CF_TEXT))
        check("the preset is still there while asking", "MY SET" in g.ev(CHIPS))
        g.ev(CLICK, "#cfOk")
        g.run(200)
        check("confirming removes it from the screen and storage",
              "MY SET" not in g.ev(CHIPS) and "MY SET" not in (g.ev(STORED, "tetris_handling_presets") or ""))
        g = restart(pw, target, g, tetris_handling_presets="{broken")
        g.ev(OPEN_OPTIONS)
        g.run(300)
        check("a damaged saved list is ignored", g.ev(CHIPS) == ["DEFAULT", "RELAXED", "FAST", "INSTANT"], g.ev(CHIPS))
        check("no page errors with presets", not g.errors, g.errors[:2])
        g.close()

        # ---------- reset a section ----------
        g = Game(pw, target, seed=3, storage={"tetris_das": "200", "tetris_arr": "70", "tetris_grid": "20"},
                 virtual_clock=False)
        g.run(500)
        g.ev(OPEN_OPTIONS)
        g.run(300)
        check("saved values are shown", (g.ev(VAL, "das"), g.ev(VAL, "arr"), g.ev(VAL, "grid")) == ("200", "70", "20"))
        g.ev(CLICK, '.grp-reset[data-grp="handling"]')
        vals = (g.ev(VAL, "das"), g.ev(VAL, "arr"), g.ev(VAL, "sdf"))
        check("RESET on Handling restores DAS 150, ARR 30, SDF 4", vals == ("150", "30", "4"), vals)
        check("RESET on Handling leaves other sections alone", g.ev(VAL, "grid") == "20", g.ev(VAL, "grid"))
        check("RESET is not saved until SAVE", g.ev(STORED, "tetris_das") == "200", g.ev(STORED, "tetris_das"))
        g.ev(CLICK, '.grp-reset[data-grp="display"]')
        check("RESET on Display restores the grid to 60", g.ev(VAL, "grid") == "60", g.ev(VAL, "grid"))
        g.ev(SAVE_OPTIONS)
        g.run(300)
        check("SAVE then keeps the reset values", (g.ev(STORED, "tetris_das"), g.ev(STORED, "tetris_grid")) == ("150", "60"))
        g.ev("()=>{document.querySelector('.vol-slider').value=15;document.querySelector('.vol-slider').dispatchEvent(new Event('input',{bubbles:true}))}")
        check("the volume slider moved", g.ev("()=>document.querySelector('.vol-val').textContent") == "15")
        g.ev(CLICK, '.grp-reset[data-grp="audio"]')
        check("RESET on Audio restores the volume to 80", g.ev("()=>document.querySelector('.vol-val').textContent") == "80")
        check("no page errors with RESET", not g.errors, g.errors[:2])
        g.close()

        # ---------- export ----------
        g = Game(pw, target, seed=3, virtual_clock=False, storage={
            "tetris_das": "120", "tetris_vol": "35", "tetris_pkey": "ab" * 32,
            "tetris_scores": '[{"mode":"sprint","ms":41000}]', "tetris_replays": "[]",
            "tetris_username": "Someone", "tetris_handling_presets": '[{"name":"MINE","das":100,"arr":5,"sdf":null}]'})
        g.run(500)
        g.ev(OPEN_OPTIONS)
        g.run(300)
        with g.page.expect_download() as dl:
            g.page.locator(".sf-export:visible").first.click()
        d = dl.value
        exported = json.loads(pathlib.Path(d.path()).read_text())
        check("the download is named for settings and the date", d.suggested_filename.startswith("tetrizz-settings-")
              and d.suggested_filename.endswith(".json"), d.suggested_filename)
        check("the file says what it is", (exported["app"], exported["kind"], exported["version"]) == ("TetriZZ", "settings", 1))
        s = exported["settings"]
        check("saved settings are in the file", s.get("tetris_das") == "120" and s.get("tetris_vol") == "35"
              and "MINE" in s.get("tetris_handling_presets", ""), sorted(s))
        check("the player key, scores, replays and name are not", not any(
            k in s for k in ("tetris_pkey", "tetris_scores", "tetris_replays", "tetris_username")), sorted(s))
        keep = tmp / "export.json"
        keep.write_text(json.dumps(exported))
        g.close()

        # ---------- import ----------
        g = Game(pw, target, seed=3, virtual_clock=False, storage={
            "tetris_pkey": "ab" * 32, "tetris_scores": '[{"mode":"sprint","ms":41000}]'})
        g.run(500)
        g.ev(OPEN_OPTIONS)
        g.run(300)
        # keys the import must never write (the game sets some of them itself at boot)
        untouched = {k: g.ev(STORED, k) for k in ("tetris_pkey", "tetris_scores", "tetris_mode")}
        check("the player key and scores exist before the import", untouched["tetris_pkey"] and untouched["tetris_scores"])
        keys_same = lambda: {k: g.ev(STORED, k) for k in untouched} == untouched

        pick_file(g, settings_file(tmp / "good.json", {
            "tetris_das": "90", "tetris_arr": "0", "tetris_sdf": "6", "tetris_vol": "30", "tetris_theme": "light",
            "tetris_pkey": "cd" * 32, "tetris_scores": "[]", "tetris_mode": "sprint"}))
        check("IMPORT asks first and says what it replaces", g.ev(CF_OPEN) and "handling" in g.ev(CF_TEXT)
              and "good.json" in g.ev(CF_TEXT) and "3 unknown" in g.ev(CF_TEXT), g.ev(CF_TEXT))
        check("nothing changed while asking", g.ev(STORED, "tetris_das") is None)
        g.ev(CLICK, "#cfCancel")
        g.run(200)
        check("CANCEL leaves everything as it was", g.ev(STORED, "tetris_das") is None and g.ev(VAL, "das") == "150")

        pick_file(g, str(tmp / "good.json"))
        g.ev(CLICK, "#cfOk")
        g.run(400)
        check("IMPORT stores the settings", (g.ev(STORED, "tetris_das"), g.ev(STORED, "tetris_arr"),
              g.ev(STORED, "tetris_sdf"), g.ev(STORED, "tetris_vol")) == ("90", "0", "6", "30"))
        check("the Options screen shows them",
              (g.ev(VAL, "das"), g.ev(VAL, "arr"), g.ev(VAL, "sdf")) == ("90", "0", "∞"),
              (g.ev(VAL, "das"), g.ev(VAL, "arr"), g.ev(VAL, "sdf")))
        check("the volume and the theme are applied", g.ev("()=>document.querySelector('.vol-val').textContent") == "30"
              and g.ev("()=>document.documentElement.dataset.theme") == "light")
        check("INSTANT is marked (values match)", g.ev(ACTIVE) == ["INSTANT"], g.ev(ACTIVE))
        check("the player key, scores and mode were not touched", keys_same(), {k: g.ev(STORED, k) for k in untouched})

        for label, name, raw in [
            ("a file that is not JSON", "bad1.json", "this is not json"),
            ("a file from another app", "bad2.json", json.dumps({"app": "Other", "kind": "settings", "version": 1, "settings": {"tetris_das": "1"}})),
            ("a boards file", "bad3.json", json.dumps({"app": "TetriZZ", "kind": "boards", "version": 1, "boards": []})),
            ("a file from a newer version", "bad4.json", json.dumps({"app": "TetriZZ", "kind": "settings", "version": 99, "settings": {"tetris_das": "1"}})),
            ("a file with only unknown keys", "bad5.json", json.dumps({"app": "TetriZZ", "kind": "settings", "version": 1, "settings": {"tetris_pkey": "x"}})),
        ]:
            p = tmp / name
            p.write_text(raw)
            pick_file(g, str(p))
            msg = g.ev(CF_TEXT) if g.ev(CF_OPEN) else ""
            check(label + " is refused with a message and no choice to import",
                  bool(msg) and g.ev(CF_OK_HIDDEN) is False and "Import settings" not in msg, msg)
            g.ev(CLICK, "#cfOk")
            g.run(150)
            check(label + " changed nothing", g.ev(STORED, "tetris_das") == "90" and keys_same())

        pick_file(g, str(keep))
        check("a file made by EXPORT is accepted", g.ev(CF_OPEN) and "Import settings" in g.ev(CF_TEXT), g.ev(CF_TEXT))
        g.ev(CLICK, "#cfOk")
        g.run(400)
        check("and loads its values (DAS 120, volume 35, preset MINE)",
              g.ev(VAL, "das") == "120" and g.ev("()=>document.querySelector('.vol-val').textContent") == "35"
              and "MINE" in g.ev(CHIPS), (g.ev(VAL, "das"), g.ev(CHIPS)))
        g = restart(pw, target, g)
        g.ev(OPEN_OPTIONS)
        g.run(300)
        check("imported settings are loaded at the next start", g.ev(VAL, "das") == "120" and "MINE" in g.ev(CHIPS), (g.ev(VAL, "das"), g.ev(STORED, "tetris_das"), g.ev(STORED, "tetris_handling_presets")))
        check("no page errors with the settings file", not g.errors, g.errors[:2])
        g.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
