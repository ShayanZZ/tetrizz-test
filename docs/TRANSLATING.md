# Translating TetriZZ

All text the player reads comes from a string table in `apps/web/src/i18n/locales/`. English
(`en.ts`) is the source; another language is **one more file** in that folder, named after its
language tag (`fa.ts`, `de.ts`, `pt-BR.ts`). The page finds the file by name; nothing else needs
registering. Options has a Language row that lists every file in that folder under the `name` in its
`meta`; it appears as soon as there is a second file, and a choice applies at once and is remembered
on the device.

## The file

```ts
import type { LocaleMeta } from "../../core/i18n";

export const meta: LocaleMeta = {
  id: "fa", // the file name
  name: "فارسی", // the language's own name, shown in the language list
  dir: "rtl", // "ltr" or "rtl"
  // numberingSystem: "arabext", // only when the language's usual digits are not the default
  // calendar: "gregory", // only when the language should not use its own calendar for dates
};

export const messages = {
  "menu.options": "تنظیمات",
  // ...
};
```

Copy `en.ts`, keep every key exactly, and translate the values. A key left out shows the English
text, so a language can be added a little at a time.

Leave out a key whose text is the same in every language (an acronym such as DAS or PPS): it
shows the English text anyway.

## Fonts

The page's fonts (IBM Plex Mono, Chakra Petch) have only Latin letters. A language written in
another script needs a face for it, and `styles/31-arabic-script-font.css` is how Arabic script
(Persian, Arabic, Urdu) gets one: Vazirmatn's Arabic subset, declared under the same family names
and the same weights as the page's own faces, limited to the Arabic character ranges. No
`font-family` rule changes. Add a weight to `fonts/fonts.css` (or to the Google Fonts link) and
add the same weight there. For another script, do the same with a font that has it and ask
`check_persian.py` how it did it: it asks Chromium which font drew a heading.

A space is not in the Arabic ranges (an English page would take its spaces from that file too), so
the font of the element draws the space between two words of an Arabic-script language, and IBM
Plex Mono's space (0.6 em) is more than twice Vazirmatn's (0.269 em). `styles/33-arabic-word-spacing.css`
and `ui/arabic-space.ts` close the difference with `word-spacing`: the page measures the space of
its text font and sets `--arabic-space-fix` on the root, only for these languages, and every rule
that picks Chakra Petch (whose space is already right) sets it back to 0. A new Arabic-script
language is added to `ARABIC_SCRIPT_LANGUAGES` in `core/i18n.ts` and to the `:lang()` list of that
stylesheet (a unit test keeps the two equal). A new stylesheet rule that picks Chakra Petch needs a
line in the reset list of the same file, and the same test says so.

## Messages

- `{name}` is a value the page fills in (a player's name, a number). Keep it as written, in the
  place the sentence needs it. Values are escaped, so a name can never add markup.
- `{!name}` is a value inserted as it is (the page has already made it safe). Keep it too.
- A choice by number: `{n, plural, one {# line} other {# lines}}`. `#` is the number. Write the
  categories your language has (`zero`, `one`, `two`, `few`, `many`, `other`); `other` is required.
  `=0 {none}` matches exactly 0.
- Inline markup is limited to `<b>`, `<i>`, `<br>`, `<span>` and `<kbd>`, and must be the same tags
  as the English message (the tests check it). Write `&amp;` for an ampersand.
- The names of keys, mouse buttons and gamepad buttons in the key-binding lists are messages too
  (`keyName.*`, `mouseName.*`, `padName.*`): translate the words (SPACE, ENTER, BACK, START, LEFT,
  WHEEL, STICK). The arrow symbols, the letters on a keycap and the labels printed on a controller
  (A, B, X, Y, LB, RB, LT, RT, LS, RS) are the same in every language and are not in the table.
  `{key}`, `{name}`, `{button}`, `{arrow}` and `{n}` are filled in by the page. `L‑SHIFT` and its
  like use a non-breaking hyphen (U+2011) so the name never wraps; keep it where your language
  writes a hyphen. The reset question names a device with a word of its own
  (`controls.deviceKey`, `controls.deviceMouse`, `controls.devicePad`: `keyboard`, `mouse`,
  `gamepad`, the same words as the tabs of the Controls screen).
- Button labels are short and drawn in capitals in English. Keep them short; the layout is
  designed for the English length.
- Right-to-left: set `dir: "rtl"` in the file's `meta`. The menus, dialogs and lists then mirror by
  themselves. The game itself keeps its layout (the playfield, hold and next, the HUDs, the touch
  buttons and the replay controls), and a control read as a number keeps minus, value, plus from
  left to right. Letter-spacing is switched off for a right-to-left language, because it breaks
  the letters of Arabic script apart, so write the words plainly. Do not write an arrow into
  `common.back`: the page draws it and turns it around. `online.hostOnlyTag` is the tag after
  the group titles that only the host can use; a stylesheet cannot call the string table, so the
  page hands that text over.

## Numbers, times and dates

The page writes its numbers through the language: scores with the language's grouping
(`1,234,567` in English), counts, clock times (`1:05`), dates, speeds and the values of the
steppers in Options, Practice and the versus setup, with its digits and decimal mark. A language
gets its usual digits and its usual calendar from the browser; set these in the file's `meta`
only to choose others:

- `numberingSystem`: `"latn"` keeps 0-9 in a language whose browser default is another script,
  `"arabext"` writes Persian digits, and so on.
- `calendar`: dates use the language's own calendar (the Persian calendar for `fa`, the
  Gregorian one for English and most others); `"gregory"` makes a language use the Gregorian
  calendar, `"persian"` the Persian one.

Three kinds of text are yours to translate:

- `size.bytes`, `size.kilobytes`, `size.megabytes`: a file size (`{n} KB`; `{n}` is the number,
  already written in your digits).
- `ping.ms`: a ping (`{n}ms`).
- `edit.rangeDecimal`, `edit.rangeWhole`: the hint under a value box while a number is typed
  (`{min}`, `{max}` and `{digits}` are already written in your digits); `edit.notSaved` is the
  toast when a typed value was refused (`{rule}` is the hint).

The clock mark `:` and the order of a date (year, month, day, then the time: `2026-12-02  14:05`)
stay as they are in every language; only the digits and the calendar change.

A player can type a stepper's value in any digits (`170`, `۱۷۰`, `١٧٠`) and with the language's
decimal mark; it is read back as the same number. What the page stores, sends or puts in a file
name is never written this way: it stays ASCII digits and the Gregorian date.

## Checking a language

`npm test` runs `tests/unit/i18n.test.ts` over every file in the folder: only keys that exist in
English, the same placeholders and tags as the English message, no scripting. The browser check
`python3 tests/harness/check_i18n.py <TetriZZ.html>` shows a language of changed English
("pseudo") and lists any text that is still not from the table. `tests/unit/i18n-dialog-literals.test.ts`
fails when a confirm window, a note, a toast or an announcement is given a text written in the code.
`python3 tests/harness/check_language_picker.py` builds the page with two throw-away languages and
checks the Language row in a real browser (it needs `npx` and the dev dependencies).
`python3 tests/harness/check_rtl_layout.py <TetriZZ.html>` shows the page in a throw-away
right-to-left language (the English words replaced by Arabic letters of the same length) and checks
the mirrored menus, the unmoved game and the number controls; `--shots DIR` also writes one image
per screen, English beside right-to-left. `tests/unit/i18n-css-content.test.ts` fails when a
stylesheet draws a word with `content:`. `python3 tests/harness/check_persian.py <TetriZZ.html>` (or the
address of a served multi-file build) shows the real Persian file on every menu screen, at a
desktop and a phone size, checks the texts of the table, that Persian letters are drawn with the
bundled font and that nothing scrolls sideways. It also measures the gap between two Persian words on all 11 menu screens (a Vazirmatn space, 0.24 to 0.30 em, when the page's own fonts are there; never under 0.2 em when they are not) and that measuring again changes nothing. It also reads `fa.ts` and compares every marked
text and tooltip on the 11 menu screens with the message of the table (so a translated key that
never reaches the screen fails), and looks at the texts that code writes while the page runs
(toggles, handling presets, key names, mode cards, the empty scoreboard, the touch buttons), the
versus setup screen (player cards, controllers, bot rows, target strategy) and the replay list
(including that the player count in a title is written in the language's digits). The check also fails when a key of English has no Persian text and is not on the list of keys that read
the same in every language (`tests/unit/persian-complete.test.ts` holds the same list), opens the
Online and LAN screens (the visibility toggle and its note, the six steps naming the buttons by their
own words), opens every confirm window and note of the menu screens and of a paused game, and reads the
names in the key, mouse and gamepad lists.

## For programmers

- Text in markup: `data-i18n="key"` (content), `data-i18n-words="key"` (a label that wraps between
  words), `data-i18n-attr="aria-label:key;title:key"` (attributes), `data-i18n-args='{"n":1}'`
  (values). The table fills them in when the page starts and on every language change.
- Text in code: `t("key", { name })` returns HTML (values escaped); `tPlain("key")` returns plain
  text for attributes and `textContent`; `formatNumber(n)` writes a number the way the language
  does (with grouping). `formatInt(n, minDigits)` and `formatFixed(n, digits)` write a count, a
  zero-padded number or a fixed number of decimals in the language's digits with no grouping:
  they are what `String(n)`, `padStart` and `toFixed` were. `formatFixed` rounds like `toFixed`
  (9.95 is 9.9), not like `Intl` (10.0), so the English page keeps the numbers it always showed.
  Clock times, dates, file sizes and pings are written by `ui/format-text.ts`. Never write a
  number the player reads with `toLocaleString`, `toFixed`, `String(n)` or `n + "ms"`; the test
  `tests/unit/number-text.test.ts` fails when a score or a unit comes back into the files that
  show them. Never build a sentence from pieces (`"Round " + n`): a language may need another order.
  Use one message with placeholders and plural marks.
- Text the code changes while the page runs (a label that toggles) must be set through `t` and set
  again when the language changes: `onLocaleChange(listener)`. `ui/mute-title.ts` is the example.
- A new key goes into `en.ts` first. The tests fail for a key that is used but missing, and for a
  key that nothing uses.
- A menu template written in code (`ui/screens.ts`) carries the same marks as `index.html`. Give an
  element `data-i18n` only when its text never changes while the page runs; a button whose label
  code rewrites (ON/OFF, a cycling choice, a best score) takes its text from `t` in that code and
  is set again in an `onLocaleChange` listener. `tests/unit/i18n-templates.test.ts` fails when
  text is written into a template again.
- The names of the choices Options and Controls show (ROUNDED, MATT, CLASSIC, ROT CW, GRAY, AUTO,
  ON and OFF, the names of the key-binding actions) are keys in `en.ts` (`shape.*`, `finish.*`,
  `colorTheme.*`, `gesture.*`, `value.*`, `action.*`, `common.on`, `common.off`, `common.auto`).
  `ui/option-labels.ts` turns a stored choice (`"rounded"`) into its text; the stored value is never
  the text. `ui/settings.ts` writes every such value again after a language change.
- A number passed to a message as a number is written the way the language writes numbers
  (`1,234`). Where the page must keep the plain digits for now (a count of lines in a score row)
  the code passes the number as a string. Which digits a language uses is decided in Phase 10e-3.
- A name that code stores or compares is an id, and what the player reads is looked up from it: the
  built-in handling presets are stored as `DEFAULT`, `RELAXED`, `FAST`, `INSTANT` and shown through
  `presetLabel` (`preset.*`). A preset the player saves keeps the name it was saved under.
- A list the page joins (the group names in the import confirm) is joined with
  `t("settingsFile.listSeparator")`; the separator is a message, so a language can use its own comma.
  Write it as plain characters; a message read with `tPlain` is trimmed, which is why `t` is used.
- In a file with `// @ts-nocheck` nothing warns about a variable that hides the imported `t`
  (a parameter named `t` did, once). Name element parameters `el`.
- A name or note the page writes when something is saved (a board saved from a replay) is written
  in the language of that moment and is stored as written; it is the player's data afterwards.
- A part of the page that code draws when a screen opens (the touch editor, the saved layouts) is
  drawn again at a language change only if it has been drawn already; text that code writes
  whenever its screen opens needs no listener, because the language can only be changed in Options.
- A window that code fills when it opens (the install window, the practice position) is filled
  again by a listener when the language changes while it is open.
- Content the page ships (the 18 preset boards) is shown from the table by id: `practice/presets.ts`
  has a key for each name, note and category (`boardPreset.*`, `boardPresetNote.*`,
  `boardPresetCat.*`), and `practice/board-labels.ts` turns a saved board into its text. The
  stored `name`, `note` and category text of a preset are identities (a copy in the player's list is
  recognised by its name): never change them; change the English in `en.ts` instead. A name or
  note the player typed is shown as stored.
- A line of facts ("PRESET · TETRIS · 24 BLOCKS") is a list of messages joined with
  `FACT_SEPARATOR` (a typographic bullet, the same in every language), not one sentence built from
  pieces; the parts that read as one sentence ("{summary} — presets are listed last...") are one
  message with a placeholder.
- A dialog, a note, a toast or an announcement gets its words from the table, always: the question
  of a confirm window is a message (HTML, values escaped by `t`), its OK button is a message too
  (`confirm.*`, `common.delete`). `ui/screens.ts` names the clicked element `t`, which hides the
  imported `t`, so the words of its dialogs and notes come from `ui/screen-text.ts`. The names of
  keys, mouse and gamepad buttons come from `input/binding-names.ts` and are worked out when a list
  is drawn (what a binding stores is `{ t: "key", code: "Space" }`, never the text).
- The mode a public room plays is shown from the table for the five ids the page knows
  (`publicRooms.mode*`); an id it does not know (a newer server's) is shown in capitals as before.
