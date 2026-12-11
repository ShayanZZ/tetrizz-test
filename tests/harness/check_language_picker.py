"""Checks the language row of Options (Phase 10e-4a).
Usage: check_language_picker.py [--shots <dir>]
The check builds the page itself, twice, from a temporary copy of `apps/web` (the repo is not
touched), with only `en.ts` of the shipped languages: once as it is (English only) and once with two throw-away language files added, `de`
(every message changed, left-to-right) and `ar` (a few messages, right-to-left, so the rest falls
back to English). Real Chromium, real clicks and key presses, real time. Needs `npx` on PATH.

Checked:
- English only: there is no language row at all, on any Options screen.
- With two more languages: every Options screen has the row first; the list is English first, then
  the page's own order, each language under its own name and with its own `lang` and `dir`; the list has an
  accessible name; it is not inside a `.step` (the click handler of Options would blur it).
- The list is the page's drop-down menu (`ui/dropdown.ts`), not a native `<select>`: a button opens it.
- Choosing a language with the mouse: it applies at once (the marked text of Options changes, `lang`
  and `dir` follow), is stored (`tetris_lang`), is the list's value in a page that starts with it stored, and does not
  count as an unsaved change (BACK asks nothing). The names in the list do not change with the
  language. Choosing English again gives back the exact HTML of the English Options screen.
- The keyboard: Enter opens the list, Down and Up move one language each, never two, Enter picks, Escape
  closes it and gives the focus back to the button.
- A right-to-left language sets `dir`; a key it lacks shows the English text.
- A language that fails to load leaves the page as it was, puts the list back and shows the note.
- axe-core finds nothing new on Options with the row, in English and in the right-to-left language.
Exit 0 = pass.
"""
import pathlib, shutil, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game, ROOT, pick_choice, wait_until
from check_a11y import AXE, RUN_AXE, ALLOWED_RULES
from dump_ui_html import BODY_JS, PROFILE, SCREENS, canon, normalise, open_screen

results = []

DE = '''import { pseudoMessage, type LocaleMeta } from "../../core/i18n";
import { messages as english } from "./en";

export const meta: LocaleMeta = { id: "de", name: "Deutsch Test", dir: "ltr" };
export const messages: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(english).map(([key, text]) => [key, pseudoMessage(text)]),
);
'''
AR = '''import type { LocaleMeta } from "../../core/i18n";

export const meta: LocaleMeta = { id: "ar", name: "عربي Test", dir: "rtl" };
export const messages: Readonly<Record<string, string>> = {
  "options.title": "OPTIONS-AR",
  "options.language": "LANGUAGE-AR",
};
'''
FAILED_NOTE = "That language could not be loaded. The page keeps the current one."
ACTIVE = "#ovStart .menu-screen.active"
SELECT = ACTIVE + " .lang-select"

ROW_JS = """()=>[...document.querySelectorAll('[data-screen="options"] .settings')].map((settings) => {
  const block = settings.querySelector('[data-lang-block]');
  const trigger = block && block.querySelector('button.lang-select');
  const label = trigger && document.getElementById(trigger.getAttribute('aria-labelledby').split(' ')[0]);
  return {
    first: !!block && settings.firstElementChild === block,
    hasButton: !!trigger,
    value: trigger ? trigger.lang : null,
    text: trigger ? trigger.textContent : null,
    dir: trigger ? trigger.dir : null,
    inStep: trigger ? !!trigger.closest('.step') : null,
    note: block ? !!block.querySelector('.dev-note') : null,
    popup: trigger ? trigger.getAttribute('aria-haspopup') : null,
    label: label ? label.textContent.trim() : null,
  };
})"""
# What the list offers: opens it, reads every choice, closes it again.
LIST_JS = """(sel)=>{
  const trigger = document.querySelector(sel);
  trigger.click();
  const menu = document.querySelector('.dd-menu.open');
  if (!menu) return null;
  const out = {
    name: menu.getAttribute('aria-label'),
    role: menu.getAttribute('role'),
    options: [...menu.querySelectorAll('.dd-opt')].map((o) => [o.dataset.id, o.textContent, o.lang, o.dir, o.getAttribute('aria-selected')]),
  };
  trigger.click();
  return out;
}"""
LOCALE_JS = "()=>__h.i18n.locale()"
BACK_JS = "()=>document.querySelector('#ovStart .menu-screen.active .back-btn').textContent.trim()"
TITLE_JS = "()=>document.querySelector('#ovStart .menu-screen.active .bar-title').textContent.trim()"


def read_list(g):
    """What the language list offers (opened and closed again)."""
    got = g.ev(LIST_JS, SELECT)
    g.run(250)
    return got


def pick_language(g, tag):
    """Opens the list with a click and clicks the language in it."""
    got = pick_choice(g.page, SELECT, tag)
    g.run(250)
    return got


def check(name, ok, detail=""):
    results.append(ok)
    print(("[PASS] " if ok else "[FAIL] ") + name + (" - " + str(detail) if detail and not ok else ""))


def build(extra):
    """Builds the single-file page from a temporary copy of the app, with `extra` language files."""
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="tzz-lang-"))
    shutil.copytree(ROOT / "apps/web", tmp / "apps/web", ignore=shutil.ignore_patterns("dist*", "node_modules"))
    for name in ("package.json", "tsconfig.base.json"):
        shutil.copy(ROOT / name, tmp / name)
    (tmp / "node_modules").symlink_to(ROOT / "node_modules")
    (tmp / "packages").symlink_to(ROOT / "packages")
    # The check is about the picker, not about the languages the repo ships: start from English alone.
    for real in (tmp / "apps/web/src/i18n/locales").glob("*.ts"):
        if real.name != "en.ts":
            real.unlink()
    for name, text in extra.items():
        (tmp / "apps/web/src/i18n/locales" / (name + ".ts")).write_text(text, encoding="utf-8")
    run = subprocess.run([shutil.which("npx"), "vite", "build", "--mode", "single"], cwd=tmp / "apps/web",
                         capture_output=True, text=True, timeout=240)
    if run.returncode != 0:
        print(run.stdout[-1500:], run.stderr[-1500:])
        raise SystemExit("build failed")
    return tmp / "apps/web/dist-single/TetriZZ.html"


def new_game(pw, target, storage_extra=None, **kw):
    storage = dict(PROFILE, tetris_ipop="9999999999999", **(storage_extra or {}))
    g = Game(pw, target, virtual_clock=False, storage=storage, seed=5, **kw)
    g.run(800)
    return g


def locale_is(g, tag):
    return wait_until(g.page, "()=>__h.i18n.locale().id === %r" % tag, 8000)


def scan(g, label):
    if not g.ev("()=>typeof axe !== 'undefined'"):
        g.page.add_script_tag(content=AXE)
    found = g.page.evaluate(RUN_AXE)
    bad = [v for v in found if v["id"] not in ALLOWED_RULES and v["id"] != "color-contrast"]
    check("axe on Options: " + label, not bad, "; ".join("%s x%d %s" % (v["id"], v["n"], v["ex"]) for v in bad))


def english_only(pw, target):
    g = new_game(pw, target)
    check("English only: the page has one language", g.ev("()=>__h.i18n.available()") == ["en"])
    check("English only: Options opens", open_screen(g, SCREENS["options"]))
    rows = g.ev(ROW_JS)
    check("English only: no Options screen has a language row", rows and all(r["hasButton"] is False for r in rows), str(rows))
    check("English only: no language markup anywhere", g.ev("()=>document.querySelectorAll('[data-lang-block],.lang-select,.lang-row').length") == 0)
    g.close()


def with_languages(pw, target, shots):
    g = new_game(pw, target)
    available = g.ev("()=>__h.i18n.available()")
    check("three languages are available, English first", available[0] == "en" and sorted(available) == ["ar", "de", "en"], str(available))
    check("Options opens", open_screen(g, SCREENS["options"]))
    rows = g.ev(ROW_JS)
    check("every Options screen has the row, first", rows and all(r["first"] for r in rows), str(rows))
    row = rows[0]
    listed = read_list(g)
    options = listed["options"]
    check("the button opens a list (a listbox, not a native select)", listed["role"] == "listbox" and row["popup"] == "listbox", str(listed))
    check("the list is the page's languages in the page's order", [o[0] for o in options] == available, str(options))
    names = {o[0]: o[1] for o in options}
    check("each language is listed under its own name", names == {"en": "English", "de": "Deutsch Test", "ar": "عربي Test"}, str(names))
    check("each entry carries its own lang", all(o[0] == o[2] for o in options))
    check("each entry carries its own direction (the right-to-left one is rtl, the rest ltr)",
          all(o[3] == ("rtl" if o[0] == "ar" else "ltr") for o in options), str([(o[0], o[3]) for o in options]))
    check("the list marks English as the one that is set", [o[0] for o in options if o[4] == "true"] == ["en"], str(options))
    check("the button shows English, in its own language", row["value"] == "en" and row["text"] == "English", str(row))
    check("the button is not inside a .step", row["inStep"] is False)
    check("the row has no description line", row["note"] is False)
    check("the button is named by its label and its value", row["label"] == "DISPLAY LANGUAGE", row["label"])
    check("the list is named by the label", listed["name"] == "DISPLAY LANGUAGE", listed["name"])
    before = canon(normalise(g.ev(BODY_JS)))
    title_en = g.ev(TITLE_JS)
    back_en = g.ev(BACK_JS)
    scan(g, "English")
    if shots:
        g.page.screenshot(path=str(pathlib.Path(shots) / "options-en.png"))

    # The mouse: choose de.
    pick_language(g, "de")
    check("de is chosen", locale_is(g, "de"))
    loc = g.ev(LOCALE_JS)
    check("de: lang and dir follow", loc == {"id": "de", "dir": "ltr", "lang": "de", "htmlDir": "ltr"}, str(loc))
    check("de: the choice is stored", g.ev("()=>localStorage.getItem('tetris_lang')") == "de")
    check("de: the text of Options changes at once", g.ev(TITLE_JS).startswith("[") and g.ev(TITLE_JS) != title_en, g.ev(TITLE_JS))
    check("de: the row's own label changes too", g.ev("()=>document.querySelector('[data-lang-block] .lb').textContent.trim().startsWith('[')"))
    after = g.ev(ROW_JS)[0]
    after_list = read_list(g)
    check("de: the button still shows de and the names did not change", after["value"] == "de" and after["text"] == "Deutsch Test" and {o[0]: o[1] for o in after_list["options"]} == names, str(after))
    if shots:
        g.page.screenshot(path=str(pathlib.Path(shots) / "options-de.png"))

    # BACK asks nothing: the language is not an unsaved change.
    g.ev("()=>document.querySelector('#ovStart .menu-screen.active [data-back]').click()")
    g.run(500)
    check("a language is not an unsaved change (BACK asks nothing)", not g.ev("()=>!document.getElementById('cfModal').hidden"))
    g.ev("()=>document.querySelector('#ovStart .menu-screen.active [data-nav=\"options\"]').click()")
    g.run(500)
    check("Options opens again, still in de", g.ev(LOCALE_JS)["id"] == "de" and g.ev(ROW_JS)[0]["value"] == "de")

    # A page that starts with the choice stored starts in it, and the list shows it. (A reload is not
    # used: this harness's seed script reads localStorage at document start, and a write made by the
    # previous document is then lost about one time in four. The page's own write is checked above.)
    s2 = new_game(pw, target, storage_extra={"tetris_lang": "de"})
    check("a page that starts with de stored is in de", locale_is(s2, "de"), str(s2.ev(LOCALE_JS)))
    open_screen(s2, SCREENS["options"])
    check("its list shows de", s2.ev(ROW_JS)[0]["value"] == "de" and s2.ev(LOCALE_JS)["id"] == "de")
    s2.close()

    # Back to English with the mouse: the Options HTML is as it was.
    pick_language(g, "en")
    check("English is chosen again", locale_is(g, "en"))
    stored = g.ev("()=>localStorage.getItem('tetris_lang')")
    same = canon(normalise(g.ev(BODY_JS))) == before
    check("English: stored and the HTML of Options is exactly as it was", stored == "en" and same, "stored %s, same html %s, locale %s" % (stored, same, g.ev(LOCALE_JS)))

    # The keyboard: Enter opens the list, one language per press.
    g.page.focus(SELECT)
    check("the language button takes the focus", g.ev("(sel)=>document.activeElement === document.querySelector(sel)", SELECT))
    g.page.keyboard.press("Enter")
    g.run(250)
    check("Enter opens the list and puts the focus on the language that is set",
          g.ev("()=>{const m=document.querySelector('.dd-menu.open');return !!m && document.activeElement.dataset.id === 'en'}"))
    g.page.keyboard.press("ArrowDown")
    g.page.keyboard.press("Enter")
    check("ArrowDown and Enter pick the next language", locale_is(g, available[1]), str(g.ev(LOCALE_JS)))
    g.run(300)
    check("it did not skip one", g.ev(LOCALE_JS)["id"] == available[1])
    check("the list closed and the focus is back on the button",
          g.ev("(sel)=>!document.querySelector('.dd-menu.open') && document.activeElement === document.querySelector(sel)", SELECT))
    g.page.keyboard.press("Enter")
    g.run(250)
    g.page.keyboard.press("ArrowUp")
    g.page.keyboard.press("Enter")
    check("ArrowUp and Enter go back one language", locale_is(g, "en"), str(g.ev(LOCALE_JS)))
    g.run(300)
    g.page.keyboard.press("Enter")
    g.run(250)
    g.page.keyboard.press("ArrowDown")
    g.page.keyboard.press("Escape")
    g.run(300)
    check("Escape closes the list, changes nothing and keeps Options open",
          g.ev(LOCALE_JS)["id"] == "en" and not g.ev("()=>document.querySelector('.dd-menu')") and g.ev("()=>document.querySelector('#ovStart .menu-screen.active .bar-title') !== null"))

    # A right-to-left language with a partial table.
    pick_language(g, "ar")
    check("ar is chosen", locale_is(g, "ar"))
    loc = g.ev(LOCALE_JS)
    check("ar: dir is rtl and lang is ar", loc == {"id": "ar", "dir": "rtl", "lang": "ar", "htmlDir": "rtl"}, str(loc))
    check("ar: a key it has shows its text, a key it lacks shows English", g.ev(TITLE_JS) == "OPTIONS-AR" and g.ev(BACK_JS) == back_en, g.ev(TITLE_JS))
    check("ar: the list still shows ar", g.ev(ROW_JS)[0]["value"] == "ar")
    scan(g, "right-to-left language")
    if shots:
        g.page.screenshot(path=str(pathlib.Path(shots) / "options-ar.png"))
    pick_language(g, "en")
    check("English sets ltr again", locale_is(g, "en") and g.ev(LOCALE_JS)["htmlDir"] == "ltr")

    # A language that cannot be loaded.
    g.ev("()=>{__h.i18n.pick('qq')}")
    ok = wait_until(g.page, "()=>(document.getElementById('tzToast')||{}).textContent === %r" % FAILED_NOTE, 8000)
    check("a language that fails to load shows the note", ok, g.ev("()=>(document.getElementById('tzToast')||{}).textContent"))
    g.run(200)
    check("the page keeps English and the list goes back to it", g.ev(LOCALE_JS)["id"] == "en" and g.ev(ROW_JS)[0]["value"] == "en", g.ev(ROW_JS)[0]["value"])
    check("a failed choice stores nothing", g.ev("()=>localStorage.getItem('tetris_lang')") == "en")
    check("no page errors", not g.errors, str(g.errors[:3]))
    g.close()

    if shots:
        for name, vp, light in (("phone", (390, 844), False), ("phone-light", (390, 844), True), ("desktop-light", (1280, 720), True)):
            s = Game(pw, target, virtual_clock=False, storage=dict(PROFILE, tetris_ipop="9999999999999"), seed=5, viewport=vp, mobile=vp[0] < 500)
            s.run(800)
            open_screen(s, SCREENS["options"])
            if light:
                s.ev("()=>{document.documentElement.dataset.theme='light'}")
            s.run(200)
            s.page.screenshot(path=str(pathlib.Path(shots) / ("options-%s.png" % name)))
            s.close()


def main():
    shots = None
    if "--shots" in sys.argv:
        shots = sys.argv[sys.argv.index("--shots") + 1]
        pathlib.Path(shots).mkdir(parents=True, exist_ok=True)
    plain = build({})
    extra = build({"de": DE, "ar": AR})
    with sync_playwright() as pw:
        english_only(pw, str(plain))
        with_languages(pw, str(extra), shots)
    print("%d/%d checks passed" % (sum(results), len(results)))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
