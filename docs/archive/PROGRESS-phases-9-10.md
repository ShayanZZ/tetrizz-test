# TetriZZ progress log, archive: Phases 9a to 10e-4g

> Moved here word for word from `docs/PROGRESS.md` on 14 Dec 2026 so that the live file stays short. Sections are newest first. Find one with `grep -n "^## Phase" docs/archive/PROGRESS-phases-9-10.md`, then read it with `sed -n`. Do not read the whole file.

## Phase 10e-4g - the word gap of Persian (done)

Built in a chat of 7 Dec 2026 from the Phase 10e-4f zip (the owner said "continue"). Delivered as `TetriZZ_phase10e4g.zip`, with the single-file page `TetriZZ.html`. Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; the security release announced for 9 December was not out), installed from the npm `node` package into a local prefix. No new dependency.

### What I found first

The open question of 10e-4c, 10e-4d and 10e-4f: short Persian labels showed a gap between words about as wide as a monospace space. Cause, read from the font files: a space is not in the Arabic ranges of `31-arabic-script-font.css` (it must not be, or an English page would take its spaces from that file and download it), so the font of the element draws the space between two Persian words. IBM Plex Mono, the page's default, has 0.600 em; Chakra Petch 0.253 em; Vazirmatn 0.269 em. Measured on the 11 menu screens with the real fonts (served multi-file build), 1,336 of the 1,901 gaps were 0.6 em (every text under Plex Mono) and the other 565 were about 0.27 em (every text under Chakra Petch).

### Two ways that do not work (both tried, both measured)

- `word-spacing: -0.331em` set once on the root. A length is turned into pixels where it is declared and inherited as that number, so every smaller text was over-tightened (gaps of 0.01 to 0.19 em in notes and card descriptions).
- `word-spacing: -55%`. Chromium reads a percentage against the font size, not against the width of the space (the gap came out 0.05 em, 0.6 - 0.55), so engines would also differ.

### What changed

- `styles/33-arabic-word-spacing.css` (new, last in `main.css`): `:root:is(:lang(fa), ...) * { word-spacing: var(--arabic-space-fix, 0px) }`, so every element resolves the `em` of the custom property against its own font size (an unregistered custom property is inherited as text), and a reset `--arabic-space-fix: 0px` on the 53 selectors of the 50 rules that pick Chakra Petch and on `[style*="Chakra Petch"]` (the inline styles of the Online and LAN templates). The language list is `fa, ar, ur, ps, ckb, ug, sd`.
- `ui/arabic-space.ts` (new) and `boot/41-arabic-space.ts`: for these languages only, a hidden span names `"IBM Plex Mono"` alone (the worst case: a rule that gives no generic family) and a range over its one space gives the page's real space width; the root gets `--arabic-space-fix: min(0, 0.269 - width)em`. The measure runs at boot, after every language change and after every `loadingdone` of `document.fonts`, because the page's fonts arrive late. With the fonts' files missing (offline, a blocked Google Fonts) the system font's space is narrower, the value is 0 and the words never touch. For any other language the property is removed.
- `core/i18n.ts`: `ARABIC_SCRIPT_LANGUAGES`, `usesArabicScript`, `ARABIC_SPACE_EM` (0.269, read from the font file) and `arabicSpaceFix` (pure, 0 for an unusable measure).
- `tests/unit/arabic-word-spacing.test.ts` (new, 6 tests): the arithmetic (IBM Plex Mono -0.331, DejaVu Sans Mono -0.333, Consolas -0.281, a narrower font 0, a bad measure 0), the language list in the code equals the `:lang()` list of the stylesheet, the `*` rule reads the property with a default of 0px, and the reset list equals the Chakra Petch rules of the other stylesheets (a new rule without a line fails, a dead line fails).
- `tests/harness/check_persian.py`: a `word_gap` section (15 checks on a build with the real fonts, 13 without) at a desktop and a phone size: the page's value equals the value computed from an independent measure, measuring again four times changes nothing, over 1,900 gaps on the 11 screens, none under 0.2 em, all between 0.24 and 0.30 em when the page's own fonts are there, an English page has no property and a normal word spacing.
- `CHANGELOG.md`, `docs/TRANSLATING.md` (how a new Arabic-script language joins, how the Chakra Petch list is kept).

### A fault of mine, found by the browser check and fixed

The first version of `ui/arabic-space.ts` measured with a span that inherited the correction it was measuring: the first measure gave 0.6 em and set -0.331 em, the next gave 0.269 em and set 0, and so on, so the value depended on how many times fonts had finished loading (it ended right on the served build by luck and wrong on the single-file page with its fonts online). The span now sets its own `word-spacing: 0`. With that line removed on purpose, the check "measuring again gives the same value" fails on both sizes (13 of 15); it was restored.

### Verified

- `tsc` clean, ESLint 0 errors (77 warnings, as before), Prettier clean, `vitest`: 74 files, 950 passed, 34 skipped (944 before plus the 6 new tests). Four deliberate breaks of the unit test (a new Chakra Petch rule without a line, a line removed, a language dropped from the stylesheet, the default changed) each failed it; the files were restored byte for byte.
- Measured gaps between Persian words on the 11 menu screens: served multi-file build with its real fonts 1,905 gaps, 0.264 to 0.274 em (median 0.271; a Vazirmatn space is 0.269); the single-file page with Plex Mono and Chakra Petch served from local files in place of Google Fonts (a copy made for the measure, not kept) the same; the single-file page as the harness runs it (fonts blocked) none under 0.25 em.
- `check_persian.py`: 131 of 131 on the served multi-file build, 129 of 129 on the single-file build. `check_rtl_layout.py` 148 of 148, `check_language_picker.py` 48 of 48, `check_ui_smoke.py`, `check_a11y.py` and `check_keyboard_nav.py` pass.
- The English page is identical on all 11 menu screens (`dump_ui_html.py` against a build of the 10e-4f zip).

### What I did not do, and what I saw

- Not run in this chat: `check_dropdown.py` (no markup or style of English changed), `check_i18n.py`, `check_fixtures.py`, the screenshot comparison, the relay and server checks. `check_fixtures.py` and the screenshot comparison fail in this sandbox in the same way as for the 10e-4e-2 zip.
- I looked at numbers, not at screenshots, this time: the gaps were measured in the browser on every screen, but no one has looked at the Persian page with the tighter gap yet. The owner can change the aim (`ARABIC_SPACE_EM`) if the gap feels too tight; 0.269 is the font's own.
- Only Chromium. The technique (a custom property that carries `em`, `word-spacing` on every element) is plain CSS, but Firefox and Safari were not run. Latin words inside a Persian line (DAS, the key names) get the same tighter gap after them; the words themselves do not change.
- No Persian reader has read the table yet (the first things to ask a native speaker are listed in 10e-4f).
- **A fault in English, not touched (the owner decides):** in `net/online-lobby.ts` (lines about 1205 and 1211, the two small section labels of the room) a `font:700 11px/1 "Chakra Petch",sans-serif` sits inside an attribute that is itself written with double quotes, so the attribute ends at the first quote and the label's font, letter spacing, colour and upper case after it are most likely lost. Putting single quotes there would change how the English page looks, so it was left alone in a part that promises an identical English page.

### Notes for later

- When the CSS tokens of Phase 11 turn the font names into variables, the Chakra Petch reset list can be replaced by one variable; the unit test that keeps the list honest then goes away with it.
- A new Arabic-script language needs its code in `ARABIC_SCRIPT_LANGUAGES` and in the `:lang()` list (one unit test checks they are equal).

## Phase 10e-4f - the last part of the Persian table (done)

Built in a chat of 6 Dec 2026 from the Phase 10e-4e-3 zip (the owner said "continue"). Delivered as `TetriZZ_phase10e4f.zip`, with the single-file page `TetriZZ.html`. Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; the security release announced for 9 December was not out), installed from the npm package `node` into a local prefix. No new dependency, no code of the page changed.

### What changed

- `locales/fa.ts`: 243 new keys in the order of `en.ts`, `online.title` (the 675th) to `publicRooms.modeSprint` (the last). The file has 895 keys now. 4 keys of this range are left out because the text is the same in every language (`ping.ms`, `keyName.escape`, `keyName.numpad`, `mouseName.numbered`), 26 in all. Every other key of English has a Persian text.
- Words I chose (the owner or a Persian reader can change any of them), in addition to those of 10e-4c to 10e-4e: room «اتاق», host «میزبان», spectators «تماشاگران», ready «آماده», kick «اخراج», profile «پروفایل», password «رمز عبور», public and private «عمومی» and «خصوصی»; to join a room is «ورود» (not «پیوستن», shorter on a button, and what Persian game menus use); the fallback relay «رلهٔ پشتیبان»; the LAN screen is «شبکهٔ محلی», the word the Multi Player card already had; the connection offer and answer of the LAN steps are «پیشنهاد» and «پاسخ»; a player who left or was kicked reads «خارج شد» and «اخراج شد»; no password reads «ندارد»; a file size is «بایت»، «کیلوبایت»، «مگابایت». Key names are the loan words Persian tutorials write, «اسپیس، اینتر، تب، بک‌اسپیس» and «شیفت‑چپ، کنترل‑راست، آلت‑چپ» (with the non-breaking hyphen U+2011, as in English); `ESC`, `NUM{key}` and `B{n}` stay Latin. Mouse: «ماوس چپ»، «ماوس وسط»، «ماوس راست»، «عقب»، «جلو»، «چرخ ▲». Gamepad: «دسته A»، «دسته استارت»، «دسته بک»، «استیک ◀», `LB`, `RB`, `LT`, `RT` stay as printed on a controller. The arrow in `online.rcClosedNote` points left («چندنفره ← آنلاین»), the way the sentence reads.
- Texts that name a button or another text must match it. New pairs (the unit test pins them): `online.visPublicNote` quotes `online.publicRooms`; `publicRooms.empty` quotes `online.visPublic`; `online.rcClosedNote` quotes `multiplayer.title` and `multiplayer.online`; `online.save` is `options.save`; `online.leave` is `confirm.leave`; `confirm.reset` is `common.resetTip`; `confirm.deleteAll` is `library.deleteAll`; `controls.deviceKey`, `deviceMouse` and `devicePad` are `controls.keyboard`, `mouse` and `gamepad` (the tabs of the Controls screen); the four mode names of a public room's row are `common.fourWide`, `endless`, `ultra`, `sprint` and `replay.modeBattle`; `versus.keepTouchOrSwipe` quotes `vsLobby.touch` and `vsLobby.swipe`. The LAN steps' `{create}`, `{join}`, `{connect}`, `{lobby}`, `{start}` are filled by the page from `online.createRoom`, `online.joinRoom`, `lan.connectAnswer`, `lan.goLobby` and `versus.startMatch`.
- `tests/unit/persian-complete.test.ts` (new, 4 tests): every English key has a Persian text unless it is on the list of 26; the list holds no key that has a text and no key that English lacks; the pairs above match. A deliberate break (the line of `online.kick` removed) failed the first test; the file was restored.
- `tests/harness/check_persian.py` (116 checks, 80 before): `table_is_complete` (the same rule in the browser check, and no Online, room-list or LAN text left in Latin letters), `online_and_lan_screens` (the name field's placeholder, the visibility toggle and its note, the LAN screen's title, the six step titles, the steps naming the buttons by their own Persian texts, no English word left), `dialogs_and_names` (the confirm window of every reset and delete question, the Options save note, the input-method note, the TOUCH / SWIPE note on a phone layout, the quit and restart questions of a paused game, the names in the key, mouse and gamepad lists with no name overflowing its chip). The marked-text check now expects more than 230 keys on screen (243 found; it was 195). A deliberate break in a copy of the built page (one key name, one dialog text and one LAN step title changed) failed exactly those three checks (113 of 116); the copy was not kept.
- `CHANGELOG.md`, `docs/TRANSLATING.md` (what the check covers).

### Verified

- `tsc` clean, ESLint 0 errors (77 warnings, as before), Prettier clean on the touched files, `vitest`: 73 files, 944 passed, 34 skipped (940 before plus the 4 new tests). Both builds succeed.
- `check_persian.py`: 116 of 116 on the single-file build and 116 of 116 on the served multi-file build with its real self-hosted fonts.
- `check_rtl_layout.py` 148 of 148, `check_a11y.py`, `check_keyboard_nav.py`, `check_ui_smoke.py` pass; `check_dropdown.py` 108 of 108 and `check_language_picker.py` 48 of 48 when run alone (each had one failure while four other checks ran at the same time: timing under load, not the page).
- Screenshots looked at by me: the Persian Online screen (desktop, multi-file build with real fonts), the LAN help screen (desktop and phone). Nothing scrolls sideways on the Online and LAN screens at 1280x720 and 390x844.

### What I did not do, and what I saw

- Not looked at by me: the Persian lobby of a room with players (the player and spectator lists, the ready chips, the transfer and kick tips), the reconnect and failure panels, the public room list's rows, the LAN host and guest panels with their status lines, and the Persian pause window. They are covered by the table tests (placeholders and tags) and the pairs above, not by a rendered check. The English and test-language checks that drive two pages through the fake server (`check_online_lobby_text.py`, `check_lan_text.py`) were not rerun and were not extended to Persian: they compare English words.
- The visibility toggle of the Online screen is hidden in the harness (no server that takes public rooms), so `online_and_lan_screens` reads its text from the page instead of looking at it.
- **`word-spacing` for Persian was not done in this part (done in 10e-4g)** and it was the most visible thing left: with the real fonts, short labels such as «نام کاربری», «رمز عبور» and «کد اتاق» show a gap between the words about the width of a monospace space (see the 10e-4d note). A rule such as `:lang(fa) { word-spacing: -0.25em }` would tighten it and also touches Latin words in a Persian line (DAS, key names). The owner's call.
- No Persian reader has read the new text. First things I would ask a native speaker to check: the key names in loan words, «رمز عبور» against «گذرواژه», «ورود» for joining a room, «پیشنهاد» and «پاسخ» in the LAN steps, and «رلهٔ پشتیبان».
- Not run in this chat: `check_i18n.py` (longer than the sandbox limit; its 215 checks up to the capture section passed in 10e-4e-2), `check_fixtures.py` and the screenshot comparison (they fail in this sandbox in the same way as for the 10e-4e-2 zip), the relay and server checks.

### Notes for later

- The Persian table is complete, so the "draft" flag for a language is not needed; a new language can still be added a part at a time (a key left out shows English).
- When a key is added to `en.ts`, `persian-complete.test.ts` fails until `fa.ts` has it (or the key is added to the same-in-every-language list with a reason).

## Phase 10e-4e-3 - the menu buttons and the Z preview (done)

Built in a chat of 6 Dec 2026 from the Phase 10e-4e-2 zip, after the owner tested it. Delivered as `TetriZZ_phase10e4e3.zip`, with the single-file page `TetriZZ.html`. Node: looked up live (nodejs.org lists 26.14.0 as the latest LTS; the security release announced for 9 December was not out), installed from the npm package `node` into a local prefix.

### What the owner asked

After block shape, block style and colour theme became drop-down menus, their buttons were wider and overlapped the Z preview in Options: make the buttons smaller, the ghost piece button too.

### Cause

`32-dropdown.css` gave a menu button `width: clamp(104px, 28vw, 150px)` (to leave room for the arrow) while `.theme-preview` is placed `calc(var(--tglW) + 12px)` from the row's end edge, the width of an ON/OFF button (at most 120 px). Measured before the fix: the preview's end edge 18 px inside the buttons on a 1280 px window, 9 px on a 360 px phone, 8.6 px on a 412 px phone.

### What changed (styles only)

- `03-base.css`: `--ddW: clamp(94px, 25vw, 120px)`, the width of every menu button. 120 px on a desktop (the same as the ON/OFF buttons, so the column lines up); at least 94 px because the longest English words (ROUNDED, CLASSIC) need about 59 px of text room at the narrowest phone, 66 px of room are left after the arrow.
- `32-dropdown.css`: `.step .tgl.dd-trigger:not(.wide)` uses `var(--ddW)`; the padding is `0 20px 0 0.5em` (was `0 24px 0 0.6em`). `30-rtl.css` mirrors it. The ghost piece, reduce motion and server buttons are the same kind of button, so they have the same width.
- `16-settings-controls.css`: `.theme-preview` is placed `calc(var(--ddW) + 12px)` from the end edge (the gap to the buttons is 12 px at every size). The three rows beside it (`.theme-steps .step`) use `minmax(0, 1fr) auto` columns and their `.lb` names reserve the preview's width (`padding-inline-end`, from the heights of the three rows; no script, so no feedback loop), so on a phone BLOCK SHAPE, BLOCK STYLE and COLOR THEME wrap onto two lines instead of running under the preview, which they also did before the drop-down menus (the preview's offset and the buttons' width were then the same `--tglW`, so the names were just as close; I measured it on the 10e-4e-2 build, not on an older one). Without `minmax(0, ...)` the reserved width pushed the buttons out of the row.

### Checks

- `tests/harness/check_dropdown.py`: new `beside_the_preview` (42 checks, 112 in all) on a desktop, a laptop, phones of 360 and 412 px, and Persian on a desktop and on a phone: the preview keeps 8 px or more clear of the three buttons, the ghost button is as wide as the others, no button is wider than 120 px, no button clips its word (only when IBM Plex Mono is loaded, which the multi-file build has and the single-file build in the harness does not), the names of the rows stay out of the preview (from 360 px), the page does not scroll sideways, no page errors. Two deliberate breaks (the old preview offset; the old 150 px width) fail 3 checks and 8 or more (the list was cut at eight); the fix was restored and both builds rebuilt.
- `tsc`, ESLint (0 errors, 73 warnings), Prettier, vitest (940 passed, 34 skipped), `check_rtl_layout` 148, `check_persian` 80, `check_language_picker` 48, `check_motion_setting`, `check_a11y`, `check_keyboard_nav`, `check_ui_smoke`, `check_backend_pick` (on `apps/web/dist`; run it alone, it shares ports with other checks) all pass.
- Not run: `check_i18n.py` (longer than the sandbox limit), `check_fixtures.py` and the screenshot comparison (they fail in this sandbox in the same way as for the 10e-4e-2 zip).

### Notes for later

- A 320 px wide screen is still 6 px short: the word BLOCK, the preview and the button do not fit in 284 px. The old build had the same fault. If it matters, scale the preview down below 340 px.
- Harness fact: the single-file build in the harness has no IBM Plex Mono (the outside font request is answered empty), so button text is drawn in a wider fallback font there; measure widths on the multi-file build (`apps/web/dist` served over http).

## Phase 10e-4e-2 - drop-down menus, the language note, Persian undo and redo (done)

Built in a chat of 6 Dec 2026 from the Phase 10e-4e zip, after the owner tested it. Delivered as `TetriZZ_phase10e4e2.zip`, with the single-file page `TetriZZ.html`. Node: looked up live (nodejs.org lists 26.14.0 as the latest LTS), installed from the npm package `node` into a local prefix. The 247 keys of Phase 10e-4f were NOT started: the owner's requests came first.

### What the owner asked

1. Remove the description in the Language section. 2. Persian practice undo and redo: «بازگشت به عقب» / «انجام دوباره حرکت». 3. Every option with more than two choices a drop-down menu like the display language, not a toggle that steps through the choices (block shape, style, theme "and others"). 4. The list with rounded corners (the buttons are rounded) and an appear and disappear animation.

### What changed

- `ui/dropdown.ts` (new): the one drop-down component. A `position: fixed` list on `<body>` (no scrolling screen can clip it), placed under the button or over it when there is more room above, lined up with the button's end edge (left in right-to-left), kept on the button by a frame loop while it is open (closed when the button is gone). Fade and slide in and out (`.open`, `.closing`; `.instant` when `isReducedMotion()`), one list at a time. Pointer: a press outside closes it, a press on the button toggles it. Keyboard (capture phase, so the page's own handler never sees the keys while a list is open): Up/Down/Left/Right, Home, End, Enter, Space, Escape (closes, focus back on the button), Tab (closes, moves on). Gamepad: `input/gamepad.ts` calls `dropdownMove`, `dropdownConfirm`, `closeDropdown` first while a list is open. `toggleDropdown(trigger, spec, byKeyboard)`: a click with `detail === 0` (Enter, gamepad A, a script) puts the focus into the list and back on the button when it closes.
- `ui/choice-menus.ts` (new, `@ts-nocheck` like the other UI modules): `choiceMenuFor(button)` reads the button's `data-` attribute and returns its list: `blockshape`, `blockstyle`, `colortheme`, `ghost`, `motion`, `netbackend`, `gesture`, `vtgl="target"`. The list is built when it opens (labels follow the language; the flat shape is left out without Path2D; a gesture action another gesture uses is shown disabled with the title `gesture.taken`). A button is a menu button when its markup has the class `dd-trigger` (and `aria-haspopup="listbox"`); the click handler in `ui/screens.ts` has one branch for them, where the gesture and target branches were.
- `ui/settings.ts`: `cycleBlockShape`, `cycleBlockStyle`, `cycleColorTheme` became `setBlockShape`, `setBlockStyle`, `setColorTheme`, plus `setGhostMode`, `setMotionMode`, `setOnlineBackend` (the three that were cases of the `.step` click handler). `engine/engine.ts`: `cycleGesture` became `gestureTaken` and `setGesture`. `nextBackendChoice` stays (its unit test), no longer used by the page.
- `ui/language-picker.ts`: the `<select>` is a `button.lang-select.dd-trigger` with the same list component (each entry in its own `lang` and `dir`; the button shows the language that is set, in its own language and direction); the description line is gone. `chooseLanguage` is exported and reachable as `__h.i18n.pick(id)` for the harness (a failed load shows the note and keeps the language).
- Styles: `32-dropdown.css` (new: the arrow, up while open, the list, the choices, the light theme); `16-settings-controls.css` lost the select rules; `30-rtl.css` places the arrow on the left in Persian. The caret rules use `.step .tgl.dd-trigger` / `.lang-select.dd-trigger`: `.step button` sets `background:` with a higher specificity than a lone class and would hide the arrow. Menu buttons are a little wider (`clamp(104px, 28vw, 150px)`) to leave room for the arrow.
- Text: `options.languageNote` removed from `en.ts` and `fa.ts`; `gesture.taken` added to both; `controls.tapTheValueTo` now says "pick an action" (it said "cycle"); Persian `edit.undo` = «بازگشت به عقب», `edit.redo` = «انجام دوباره حرکت», and `modes.practiceDesc` uses the same words. The key count of `fa.ts` is unchanged (one key out, one in, both before `online.title`).
- Not changed on purpose: the player-slot buttons of the versus setup (`.mp-type-btn`, `.mp-dev-btn`) are a row of buttons, not a toggle that steps through choices. Space does not press a focused menu button (it never did: only Enter is mapped); Space does pick inside an open list.

### Checks (single-file build, this sandbox)

- `tsc`, `eslint` (0 errors, the same 77 warnings as the Phase 10e-4e zip), `prettier --check`, `vitest`: 937 passed plus 3 new (`tests/unit/choice-menus.test.ts` pairs every `dd-trigger` button in the markup with a branch of `choiceMenuFor`, and bans the old `cycle*` names).
- New `tests/harness/check_dropdown.py`: 70 checks (every choice of five settings can be picked; the fade; rounded corners; outside press, toggle, one list at a time; reduce motion; keyboard; the disabled gesture choices; phone, short window and scrolling; Persian placement; the gamepad). `lib.py` has `pick_choice(page, selector, id)`.
- Updated for the lists: `check_language_picker.py` (48/48), `check_motion_setting.py`, `check_backend_pick.py` (run on `apps/web/dist`). Passing unchanged: `check_a11y`, `check_ui_smoke`, `check_rtl_layout` (148), `check_keyboard_nav` (57), `check_persian` (80).
- `check_i18n.py`: 215 checks passed and none failed, but the run is longer than the sandbox's 5-minute limit, so its final line was never printed. Run it where there is no such limit.
- `check_fixtures.py` FAILS (`replaysText`, `scoresText`: the saved text has "‹ BACK", the page gives "BACK") and the screenshot comparison reports 31 failures: both fail in exactly the same way on a build of the Phase 10e-4e zip in this sandbox, so they are the sandbox's Chromium (the CSS `content: "‹ "` in `innerText`; rendering), not this phase. CI is the judge.

### Notes for later

- If the owner wants the player-slot buttons of the versus setup as lists too, `setDropdownSpec(button, spec)` is the way for a button that is not one of the settings in `choice-menus.ts`.
- Phase 10e-4f is next, as in the Status block.

## Phase 10e-4e - the third part of the Persian table (done)

Built in a chat of 5 Dec 2026 from the Phase 10e-4d zip. Delivered as `TetriZZ_phase10e4e.zip`, with the single-file page `TetriZZ.html` built from it. Node: looked up live (nodejs.org still lists 26.14.0 as the latest LTS; the security release announced for 9 December was not out), installed from the npm package `node` into a local prefix. No new dependency.

### What changed

- `locales/fa.ts`: 157 new keys in the order of `en.ts`, `library.exported` (the 513th) to `a11y.playerNextPiece` (the 674th). The file has 652 keys now. 5 keys of this range are left out because the text is the same in every language (`clear.spinLines`, `chip.b2b`, `stat.apm`, `vsLobby.nameCpu`, `vsLobby.cpuTitle`), 22 in the first 674 in all. 247 keys are left (`online.title`, the 675th, to `publicRooms.modeSprint`). The split differs from the one written in 10e-4d (the capture window as the end of this part): the natural end of what a player sees outside the Online and LAN screens is the screen-reader names of a player's board, and it leaves one part for the whole network side.
- Words I chose (the owner or a Persian reader can change any of them), in addition to those of 10e-4c and 10e-4d: the names of a clear are the loan words the Persian Tetris community writes, «سینگل، دوبل، تریپل، تتریس» (a spin is `{piece}-اسپین`, a mini `{piece}-اسپین مینی`, the same spelling as the preset board names); combo «کامبو»; PERFECT CLEAR «پرفکت کلیر» (as the preset board); a round is «دور» (`ROUND WON` «برد دور», `ROUND LOST` «باخت دور»); VERSUS is «نبرد», as in the Controls screen's note from 10e-4c (so the result screens say «نبرد · بدون رکورد»); stack «پشته»; room «اتاق»; download «دانلود»; a player's controller «لمس» and «کشیدن» as in the Controls screen; `ATK SENT` and `ATK RECV` are the short «حمله ارسالی» and «حمله دریافتی», the long ones «حمله‌ٔ ارسال‌شده» and «حمله‌ٔ دریافت‌شده»; the target strategies «تصادفی، آخرین مهاجم، کمترین خط مزاحم، بیشترین خط مزاحم، پایین‌ترین پشته»; `GO` is «شروع». The plural marks use only `other` (Persian does not change the noun after a number).
- Texts that name a button or another text must match it. New pairs: `fumen.selectFirst` quotes `library.saved` and `library.exportSelected`; `library.deleteAll` is `library.removeAll`; `view.saveExit`, `view.discard` and `view.keepEditing` are the same words as `options.saveExit`, `options.discard` and `options.keepEditing`; `stat.score` is `hud.score`; `replay.empty` and `capture.freezeSoon` take the button's name from the page. Keep them in step when a word changes.
- `apps/web/src/replay/replay-labels.ts`: `players` goes to the string table as a number, not as `String(...)`. A number is written in the language's digits and a string is not, so a Persian title read «2 نفره» next to «۱ ربات». Found by looking at the real Persian replay list, not by an assertion; English is unchanged (`replayTitleText` English tests pass).
- Tests: `tests/unit/replay-text.test.ts` has one new test (a language with its own digits writes the player count and the bot count in them; it fails on the old code, checked). `tests/harness/check_persian.py` has a new `setup_and_replay_texts` (80 checks, 75 before): the versus setup screen (the player cards, controllers, bot rows and target strategy are Persian and none of those words is left in English) and the replay list (the cards are Persian, the player count is in Persian digits); `--shots` writes the two screens.
- `CHANGELOG.md`, `docs/TRANSLATING.md` (what the check compares).

### Verified

- `tsc` clean, Prettier clean on `apps/web/src`, the touched test and the check, ESLint 0 errors (8 warnings in the folders I linted), unit tests: 71 files, 937 passed, 34 skipped (the keys test and the `fa.ts` checks of `i18n.test.ts` cover the new keys: only English keys, same placeholders, same tags in the same order). Both builds succeed.
- `check_persian.py`: 80 of 80 on the single-file build. A deliberate break (the player count passed as `String(...)` again) failed the digits check (79 of 80); the fix was restored and both builds rebuilt. (A first attempt with `--only desktop` skipped the new section and proved nothing; the break was repeated with the full run.)
- `check_rtl_layout.py` 148 of 148, `check_language_picker.py` 40 of 40.
- Screenshots looked at by me: the Persian versus setup screen and the replay list (desktop).

### What I did not do, and what I saw

- The 157 new texts are mostly in windows, toasts and a running game, so the marked-text comparison does not reach them (390 keys of the table have no marked element on the menu screens); only the versus setup screen and the replay list are looked at by the check. Not looked at by me: the Board Library's delete and import windows, the capture window's notes, the board editor's leave window, a running solo game and a versus match (the clear names, the combo chip, the result screens), the HUD labels. Those show in the next chat's checks if the owner wants a recording of them.
- No Persian reader has read the new text. The loan words for a clear and a spin, `پایین‌ترین پشته`, `کیسهٔ تصادفی` and the fumen messages are the first things I would ask a native speaker to check.
- `word-spacing` for Persian is still not done, and the half-finished Persian is still listed in the picker; a "draft" flag is not worth adding now, because 10e-4f finishes the table.
- Not run in this chat: `check_a11y`, `check_keyboard_nav`, `check_ui_smoke`, `compare_screens`, the later sections of `check_i18n.py`, the relay and server checks (a table file, one label line, a check and docs changed).

## Phase 10e-4d - the second part of the Persian table (done)

Built in a chat of 5 Dec 2026 from the Phase 10e-4c zip. Delivered as `TetriZZ_phase10e4d.zip`, with the single-file page `TetriZZ.html` built from it. Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; the security release for 26.x, 24.x and 22.x is announced for 9 December and was not out), installed from the npm package `node` into a local prefix. No new dependency, no code of the page changed: only `locales/fa.ts`, the browser check and the docs.

### What changed

- `locales/fa.ts`: 242 new keys, in the order of `en.ts`: `rules.rulesTitle` (the 261st) to `library.noExport` (the 512th). The file has 495 keys now. 17 keys of the first 512 are left out because the text is the same in every language (the 7 of 10e-4c, and `colorTheme.lcd`, `handling.presetTip`, `snapshot.titleFor`, `boardPreset.tsdA`, `tsdB`, `tsdC`, `tsdD`, `tstA`, `tstB`, `tstC`). 409 keys are left (the 513th, `library.exported`, to `publicRooms.modeSprint`).
- Words I chose (the owner or a Persian reader can change any of them), in addition to those of 10e-4c: gravity «گرانش»; garbage lines «خط‌های مزاحم» (one line «خط مزاحم»); the hole in a garbage line «حفره»; "messiness" «بی‌نظمی»; lock reset «بازنشانی قفل»; the rules of a match «قوانین»; "margin" (the time until something starts to increase) «مهلت»; block shapes «گوشه‌گرد، مربع، تخت، دایره، کاشی», finishes «مات، پخ‌دار، براق، شیشه‌ای»; clockwise «ساعتگرد», counter-clockwise «پادساعتگرد»; the sprint result tags CLEAR and DNF «کامل» and «ناتمام»; the preset boards are named «چاه تتریس», «تی‌اسپین دوبل», «تی‌اسپین سه‌گانه», «پرفکت کلیر», «پایین‌چینی» (downstack), «خط مزاحم پنیری» (cheese); a kick is «کیک»; the built-in handling presets «پیش‌فرض، آرام، سریع، فوری»; a bot is «ربات»; the Local versus screen is «محلی».
- Texts that name a button must match it. New pairs: `handling.applied`, `options.groupReset` and `handling` quote «ذخیره» (`options.save`); `library.noteReplay`, `library.noteSelected` and `library.noteNone` quote «شروع» (`practice.start`) and «خط‌های مزاحم» (`practice.garbageLines`); `library.bagLeftover`, `bagThen` and `bagNext` repeat `queue.leftover`, `queue.then` and `hud.next`; `library.empty` names the Board Library's buttons. Keep them in step when a word changes.
- The three platform steps (`install.iosSteps`, `androidSteps`, `desktopSteps`) keep the English name of each menu entry in brackets next to the Persian one (for example «افزودن به صفحهٔ اصلی (Add to Home Screen)»), because a phone or browser set to English shows the English name; the tag order is the same as in `en.ts` (the keys test enforces it). The install steps say the install icon is on the right of the address bar, as in English; a browser with a right-to-left interface puts it on the left.
- `tests/harness/check_persian.py` (75 checks, 52 before): `marked_texts` reads `fa.ts` and compares every `data-i18n` text and every `data-i18n-attr` tooltip on the 11 menu screens with the message of the table (195 keys found on screen, all equal; the keys with placeholders are skipped); `code_written_texts` (Practice toggles and what a click does, the units after the steppers, the four built-in handling presets, the 12 action names of the key list, the best score on the mode cards, the empty scoreboard note); `touch_buttons` (a phone, a solo game: the 16 touch buttons are named in Persian and none overflows its button). `EXPECT` has the Practice and Local versus titles. The touch check starts the game through the menus, so it runs on the served multi-file build too.
- `CHANGELOG.md`, `docs/TRANSLATING.md` (what the check compares).

### Verified

- `tsc` clean, Prettier clean on the two touched code files, ESLint clean on `apps/web/src/i18n`, unit tests: 71 files, 936 passed, 34 skipped (the keys test and the `fa.ts` checks of `i18n.test.ts` cover the new keys: only English keys, same placeholders, same tags in the same order). Both builds succeed.
- `check_persian.py`: 75 of 75 on the single-file build and 75 of 75 on the served multi-file build with its real self-hosted fonts. A deliberate break (one Persian text in the built page changed, `قوانین` to `قوانینX`) failed the marked-text check on every screen that holds the rules title (twice on Main, Local versus, LAN); the broken copy was not kept.
- `check_rtl_layout.py` 148 of 148 (73 desktop, 75 phone), `check_language_picker.py` 40 of 40, `check_i18n.py` up to its capture section (215 checks, no failure, among them the load of `fa` as an extra language), cut at 285 s by the tool limit as in earlier parts.
- Screenshots looked at by me: Persian Practice and Local versus (desktop), the touch buttons on a phone (390x844).

### What I did not do, and what I saw

- Not looked at by me: the Persian Options handling presets and Controls bindings by eye (read back by assertions only), the install window and the Board Library lists in Persian, the light theme, a running versus match.
- **`word-spacing` for Persian is still not done** (it was left open in 10e-4c). It shows on short labels of Practice: «سطح شروع» has a gap about the width of a monospace space. A rule such as `:lang(fa) { word-spacing: -0.25em }` would tighten it; it also touches Latin words in a Persian line (DAS, key names). The owner's call.
- **A half-finished Persian is still listed in the picker in every build** (10e-4c asked; no answer yet). With 54% of the keys done, a player who picks Persian now sees English for the rest (the HUD, the result screens, the replay and Online screens are in the next parts). Recommendation: add a `draft` flag to `LocaleMeta` that hides a language from the list unless it is already stored, and set it on `fa` until 10e-4f is done (one flag, one filter in `languageChoices`, one test, about half an hour).
- The HUD label `SCORE` in a running game still shows English in Persian (`stat.score` is in a later part); the touch buttons' words are the only part of a game in Persian so far.
- No Persian reader has read the new text. The wording of the preset notes (T-spin and downstack terms) follows what I know of the Persian Tetris community's usage and is the first thing I would ask a native speaker to check.
- Not run in this chat: `check_a11y`, `check_keyboard_nav`, `check_ui_smoke`, `compare_screens` (a table file, a check file and docs changed), the later sections of `check_i18n.py` (English and pseudo-language only), the relay and server checks.

## Phase 10e-4c - the Persian font and the first part of the Persian table (done)

Built in chats of 5 Dec 2026 from the Phase 10e-4b zip. Delivered as `TetriZZ_phase10e4c.zip`, with the single-file page `TetriZZ.html` built from it. Node: looked up live (nodejs.org still lists 26.14.0 as the latest LTS; the security release announced for 9 December was not out), installed in a local prefix. The font package version was looked up on the npm registry the same day.

### The font (chosen by me; the owner can change it)

- **Vazirmatn**, the variable build (`@fontsource-variable/vazirmatn` 5.3.0, pinned, OFL-1.1). It is the usual open Persian interface font and has the whole Persian range. Only the Arabic subset file is used (`vazirmatn-arabic-wght-normal.woff2`, 46 KB). Latin letters, digits written as 0-9, spaces and the signs of the Latin range stay in the page's own fonts, so a Persian page still shows DAS, ARR, SDF, key names and the brand in IBM Plex Mono and Chakra Petch.
- **How it is applied: no `font-family` declaration changes.** `styles/31-arabic-script-font.css` declares the Arabic file six times, once under each weight of each font the page uses for text (IBM Plex Mono 400, 500, 600; Chakra Petch 500, 600, 700), limited to the Arabic ranges (U+0600 to U+06FF and the extension and presentation blocks, plus U+200C to U+200F). Rubik Mono One only draws the logo and has no overlay. The ranges leave out U+2010 to U+2011 on purpose (the non-breaking hyphen in the key names belongs to the Latin faces).
- **The weights must be repeated exactly.** The first version of the file had one face per family with `font-weight: 100 900`; it worked in the single-file build under the harness (no Google Fonts there) and did nothing in the multi-file build: a browser picks the face by weight first and only then joins faces of the same weight by character range, so the Latin face of weight 400 won and Arabic letters fell to a system font. Found by looking at the real-font build, not by an assertion. The comment at the top of the file says so, and `check_persian.py` asks Chromium which font drew a Persian heading and a long Persian note.
- **An English page never downloads the file** (checked: no loaded font with an Arabic range after Main, Options and Controls in English). In the multi-file build the file is a hashed asset that the service worker already precaches with the others (all files or none). In the single-file build it is inlined once per face, so `TetriZZ.html` is about 1.41 MB (1.0 MB in 10e-4b); its Content Security Policy allows `data:` fonts, the multi-file page's still names only `'self'`.
- Not done: a subset of Vazirmatn that keeps only the Persian letters (would be smaller, needs a font tool in the build), and `word-spacing` for Persian (the space of IBM Plex Mono is wider than Vazirmatn's, so words in short labels sit a little far apart; long notes look fine).

### The first part of the table

- `locales/fa.ts`: `meta` `{ id: "fa", name: "فارسی", dir: "rtl" }` and 253 translated keys, the first 260 keys of `en.ts` in file order (`a11y` to `vsMode`). The next key is `rules.rulesTitle`. 7 keys are left out because the text is the same in every language (`hud.b2b`, `options.das`, `options.arr`, `options.sdf`, `options.ms`, `stat.pps`, `library.fumenPlaceholder`); a key left out shows the English text.
- Words I chose (the owner or a Persian reader can change any of them): the grid you play on and the board of Practice are both «زمین» (and «زمین بازی» for the playfield), because «صفحه» is the web page and the keyboard; the web page itself is «برنامه»; import and export are «درون‌ریزی» and «برون‌بری»; hold is «هولد»; garbage lines are «خط مزاحم»; DAS, ARR and SDF stay in Latin letters next to a short Persian gloss in their tooltips; pieces are «قطعه»; presets «پیش‌تنظیم». Sentences use the polite plural («کنید»); buttons use nouns. Digits written inside a text are Persian digits (۴ ستونه, ۲:۰۰); numbers the page writes follow the language's own digits.
- Two texts name a button and must match it: `library.savedNote` quotes `library.selectNone` («بدون انتخاب»), `view.queueNote` quotes `queue.leftover` and `queue.then`, `options.presetsSetDasArr` and `options.languageNote` quote «ذخیره». Keep them in step when a word changes.
- The zero-width non-joiner (U+200C) is written in the compound words (`ذخیره‌شده`, `می‌شود`, `بازپخش‌ها`). It is in the file as the real character.

### A fault from 10e-4b, found by real Persian

The drop-down arrow of the language list and of the replay's round list is two half triangles drawn by two gradients side by side. The right-to-left rule had moved them with the positions in the wrong order, so the arrow showed as two broken corners. `30-rtl.css` now puts the left half first (`8px, 12px` and `6px, 10px`), and `check_rtl_layout.py` fails if the two positions are not in increasing order. The 10e-4b check only asked on which side the arrow was.

### What this changes for the player and for deployments

- **Options shows the Language row in every build now, English included**, because the picker lists every file in the locales folder. English-only pages (as in 10e-4b) are gone until `fa.ts` is removed. The Persian table is about a quarter done, so a player who picks Persian sees English in the rest. The owner decides whether to hold the file back from live deployments until 10e-4f, or whether I should add a "draft" flag that hides a language from the list unless it is already stored (not done: one flag in `LocaleMeta`, one filter in `languageChoices`, a test).
- `check_language_picker.py` builds from English alone now (it deletes every shipped language from its temporary copy), so it keeps testing the picker and not the languages that happen to ship.

### Verified

- `tsc` clean, ESLint 0 errors (77 warnings, as before), Prettier clean, unit tests: 936 passed, 34 skipped, 0 failed (3 new tests: the checks of `i18n.test.ts` over `fa.ts`). Both builds succeed.
- `check_persian.py` (new, in `ci.yml` after `check_rtl_layout.py`): 52 of 52 on the single-file build and on the served multi-file build with its real self-hosted fonts. It opens all 11 menu screens in Persian at 1280x720 and 390x844 (nothing scrolls sideways), reads back the texts of the table on Main, Options, Controls, Single Player, Scores and Replays, asks Chromium through the DevTools protocol which font drew a Persian heading and a long Persian note (Vazirmatn, bundled), and checks that an English page loads no Arabic-range font.
- `check_rtl_layout.py` 73 of 73 at desktop and 75 of 75 at phone; `check_language_picker.py` 40 of 40; `check_i18n.py` loads `fa` among the extra languages and shows no failure.
- Screenshots looked at by me: Persian Main (desktop and phone), Options (desktop, with the single-file build and with the multi-file build and its real fonts), Controls and Single Player (desktop), and a crop of the drop-down before and after its fix.

### What I did not do

- Not looked at by me: the other Persian screens beyond those named above, the light theme, an actual match in Persian (the HUD words are in later chunks).
- Canvas text (the QR code's caption and the logo) is drawn with the Latin fonts only; no translated text is drawn on a canvas in this chunk. Check again when the versus and LAN chunks are in.
- `check_a11y.py`, `check_keyboard_nav.py`, `check_ui_smoke.py`, `compare_screens.py` were not rerun in this build: the changes are a stylesheet of `@font-face` rules, one arrow position pair and a new locale file.

## Phase 10e-4b - right-to-left layout (done)

Built in a chat of 4 Dec 2026 from the Phase 10e-4a zip. Delivered as `TetriZZ_phase10e4b.zip`, with the single-file page `TetriZZ.html` built from it. Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; a security release for 26.x, 24.x and 22.x was announced for 9 December and was not out yet), installed in a local prefix; Playwright 1.63.0 as pinned.

### What I found first

- The page already sets `dir` on `<html>` from the language's `meta`, so the browser mirrors every flex and grid row, every menu and every dialog by itself. What was left was small: about 50 `left`/`right` declarations (most of them `left: 0; right: 0` stretches that do not care), 17 asymmetric margin, padding, text-align and border rules, two `translateX` that are symmetric, a slider fill drawn with `90deg`, two drop-down arrows placed from the right, and the arrows written as characters.
- The note in 10e-4a that the browser mirrors the `‹` of BACK was wrong. U+2039 is not a mirrored character (only « and » are); I rendered it to see. It stayed `‹`, pointing the wrong way.
- In a versus match `<body>` is the flex row that puts the player's arena beside the opponent's, and `<body>` inherits `rtl` from `<html>`, so the two arenas swapped sides. Forcing `main` to `ltr` did not help: it is one level up.
- `20-responsive-versus.css` drew ` (HOST ONLY)` with `content:`. The text audit reads the sources and the page, not the stylesheets, so it had never seen it.
- A `.ctl` that is forced to `direction: ltr` would resolve its own `margin-inline-start` as `margin-left`, so `.ctl` is reversed with `flex-direction: row-reverse` instead.

### What changed

- `styles/30-rtl.css` (new, last in `main.css`): `body` stays `ltr` and the header, `.overlay`, `.cf-modal`, `.ipop-wrap`, `#tip`, `.tz-toast` and `#dropZone` are set back to `rtl`; `.ctl` and `.nb-grp` are `row-reverse` so a stepper reads minus, value, plus from left to right; sliders and the replay seek bar are `ltr`; the capture window's `.cap-adj-row` is `ltr` with its label in the right-hand column; the two drop-down arrows are on the left; `letter-spacing: normal !important` for everything but `.brand` and `.online-code-input` (letter-spacing breaks the joins of Arabic script); the BACK arrow is `\203A` in `rtl`.
- 17 physical rules moved to logical ones in `05-header`, `10-overlays`, `15-mode-screens`, `16-settings-controls`, `17-touch-controls`, `21-online-rooms`, `22-responsive-online`, `23-replay`, `24-install-popup` and `25-board-library` (`margin-inline-start`, `padding-inline`, `text-align: start` or `end`, `inset-inline-end`, `border-inline-start`).
- `common.back` is now `BACK`; the arrow is `[data-i18n="common.back"]::before` in `15-mode-screens.css` (with an empty alternative text, so a screen reader does not read it).
- `online.hostOnlyTag` (new key); `net/online-lobby.ts` sets `--host-only` where it already toggles `host-disabled`; the CSS reads `content: var(--host-only)`.
- `ui/language-picker.ts`: each `<option>` carries its language's `dir`.
- `testing/harness-hook.ts`: `__h.i18n.english()` returns the English table.
- `tests/harness/check_rtl_layout.py` (new, in `ci.yml` after the language picker check); `check_language_picker.py` asserts each entry's `dir` (40 checks); `check_i18n.py` expects `BACK` where it expected `‹ BACK`; `tests/unit/i18n-css-content.test.ts` (new).
- `docs/TRANSLATING.md`: what a right-to-left language needs and the two new checks.

### Rules I chose (the owner can change them)

- The game keeps its layout in every language: the playfield, hold and next, the HUDs, the arenas of a versus match, the touch buttons and the replay controls. Menus, dialogs, lists and the header mirror.
- A control read as a number keeps minus, value, plus from left to right (and the arrows that move a selection in the capture window stay where they are), so Left and Right on the keyboard still mean less and more and no key handling changed.
- Letter-spacing is off in a right-to-left language, except for the brand and the room code.
- The BACK arrow is drawn by CSS, not written by the translator.
- A stylesheet may never draw a word with `content:`.

### Verified

- `tsc` clean, ESLint 0 errors (77 warnings, as before), Prettier clean, 71 test files: 933 passed, 34 skipped, 0 failed. Both builds succeed.
- `check_rtl_layout.py`: 72 checks at 1280x720 and 74 at 390x844, all passed. It opens all 11 menu screens in a throw-away right-to-left language (the English table with every word replaced by Arabic letters of the same length) and checks: the document is `rtl`; nothing scrolls sideways; BACK is right of the title and SAVE left of it; the BACK arrow is `\2039` in English and `\203A` here; a stepper's label is right of its controls and reads minus, value, plus; sliders run left to right; the drop-down arrow is on the left; the brand keeps its letter-spacing; `main` and the touch layers are `ltr`; the boxes of the columns and canvases in a solo game and a versus match are the same as in English; the Board Library's size steppers, capture rows and selection arrows keep their order. With the two library fixes undone by injected overrides the same conditions fail (checked).
- English against the 10e-4a build, `screens.py` and `compare_screens.py` over four variants (desktop and phone, dark and light), 76 shots: 74 identical. `phone-dark/menu-singleplayer` and `phone-light/menu-singleplayer` differ by 173 pixels (0.05%, over the tolerance of 0.01%): the arrow of BACK is now a separate text run, the button is a fraction of a pixel wider or narrower, and the centred title moves by that much.
- `check_language_picker.py` 40 of 40, `check_a11y.py` 85 of 85, `check_ui_smoke.py` 22 of 22, `check_keyboard_nav.py` 57 of 57, `check_dialogs.py` passed. `check_i18n.py` by section (it takes longer than one call): everything up to `capture_values` passed (209 checks, no failure), then `capture_values` 61, `game_text_values` 16, `versus_text_values` 15, `replay_text_values` 17, `lobby_text_values` 19, `online_text_values` 13, `number_text_values` 20, `stepper_values` 28, `dialog_text_values` 66, all passed.
- `(HOST ONLY)`: probed on the lobby screen with `host-disabled` set by hand: the computed `::after` text is ` (HOST ONLY)` in English and the translated tag in the pseudo language after the lobby is shown again (the lobby is redrawn when it is shown, like its other texts, and a language is chosen in Options, not in the lobby).
- Screenshots looked at by me, English beside right-to-left: Main, Options, Practice, Online lobby, the Board Library (size row and capture rows), the replay with its control bar, and a crop of BACK.

### What I did not do, and what I found about the harness

- Not looked at by me: the Scores, Controls, Replays, Versus setup, Multiplayer, LAN and Singleplayer screens (checked by the assertions only), the install popup, the confirm window, the light theme, the phone images.
- No real Persian text was seen, only the throw-away language. The font stack (`IBM Plex Mono` and system fonts) has no Arabic-script glyphs, so Persian falls back to a system font: choose the Persian font in 10e-4c.
- `check_online_lobby_text.py` and `check_lan_text.py` fail with `__h.showScreen is not a function` on the 10e-4a build as well, with a directory argument or with the file; I did not find out why. They are run by hand and are not in `ci.yml`.
- Probed, not a fault: the Practice toggles keep their English `ON` when the language is changed while Practice is already open; opened after the change they are translated.
- The replay bar looked missing in one right-to-left image: it had auto-hidden (measured: present, `ltr`, same box as in English).

## Phase 10e-4a - the language picker (done)

Built in a chat of 4 Dec 2026 from the Phase 10e-3e-5c zip. Delivered as `TetriZZ_phase10e4a.zip`, with the single-file page `TetriZZ.html` built from it. Node: looked up live (nodejs.org lists 26.14.0 as the latest LTS, released 2026-11-30; the npm `node` package has 26.14.0 as `latest`); the sandbox tool is `node` 26.14.0 from that package in a local prefix, the repo's `.nvmrc` stays `26`.

### What I found first

The runtime already did everything but the row: `i18n/index.ts` finds language files by name, loads them lazily, falls back to English, sets `lang` and `dir`, stores the choice (`tetris_lang`) and tells listeners. `ui/focus-layers.ts` already moves a drop-down with Left and Right and dispatches both `input` and `change`. The click handler of Options treats every control inside a `.step` as a button of its own and ends in `blur(t)`, so a list put in a `.step` would lose the focus the moment it opened. That decided where the row lives.

### What changed

- `ui/language-picker.ts` (new): `mountLanguagePicker()` puts a block at the top of every Options screen (`wireUI` calls it right after the Options markup is made): a `Language` group title, a row (`.lang-row`, not a `.step`) with a label and a `<select class="lang-select">`, and a note. Every entry is one language under its own name (`meta.name`) with its own `lang`. A change calls `setLocale(id, true)`; while one is loading another is ignored; if the file cannot be loaded the list goes back to the language showing and the toast `options.languageFailed` is shown. A listener keeps every list on the language showing, whoever changed it.
- `core/i18n.ts`: `languageChoices(locales)` (pure): nothing for fewer than two languages, a tag listed twice only once, order kept. 3 unit tests.
- `i18n/locales/en.ts`: `options.languageTitle`, `options.language`, `options.languageTip`, `options.languageNote`, `options.languageFailed`.
- `styles/16-settings-controls.css`: `.lang-row` and `.lang-select` (the look of the replay screen's round list, in the Options row size, with a monospace fallback, light-theme override, logical `padding-inline-start` and `text-align: start`).
- `tests/harness/check_language_picker.py` (new, in `ci.yml` after the string-table check); `tests/harness/check_i18n.py`: its loop over extra languages (it had never run, there was no second language) no longer reloads the page, see the last section.

### Rules I chose (the owner can change them)

- The row is built only when the page has two languages or more. With English alone nothing is added, so the English page is byte-identical.
- It is at the top of Options, under its own group title, so a player who picked a language they cannot read finds it in the same place on every screen size. Each language is written in its own script, never translated.
- The choice is not part of the SAVE draft and not in the settings file: it is stored at once by `setLocale`, and BACK asks nothing after it.
- The label is `DISPLAY LANGUAGE`; the order is English first, then by the languages' own names (`availableLocales()`).
- There is no first-visit question: the start language is still the saved choice, then the browser's list, then English.

### Verified

- `tsc` clean, ESLint 0 errors (77 warnings, as before), Prettier clean, 70 test files: 932 passed, 34 skipped, 0 failed.
- Both builds succeed. `dump_ui_html.py` of the 10e-3e-5c build against this build: identical on all 11 menu screens (the same 2,316,252 bytes of HTML).
- `check_language_picker.py`: 39 checks, 6 runs in a row, all passed. English only: no row and no row markup anywhere. With two throw-away languages (`de`, every message changed; `ar`, right-to-left, two messages, the rest falls back to English): the row is first on every Options screen, the list is in the page's order with each language under its own name and `lang`, it is named by its label and is not inside a `.step`; a choice made with the mouse applies at once (Options text, `lang`, `dir`), is stored, is shown by the list, is not an unsaved change; a page that starts with the choice stored starts in it; going back to English gives the English Options HTML exactly; Right and Left on the focused list move one language each, never two; `ar` sets `dir` and shows English for the keys it lacks; a language that fails to load shows the note, keeps English, stores nothing; axe finds nothing on Options in English and in `ar`.
- `check_i18n.py` against a build with the two throw-away languages (the first part, up to the extra-language loop): all passed for both. `check_a11y.py` (85 checks) and `check_keyboard_nav.py` (57 checks) pass on the single-file build.
- Screenshots looked at by me: Options on a desktop and a phone viewport, dark and light, and with the right-to-left language.

### What I found about the harness (read this before writing a check that reloads)

A value the page stores was lost on a reload about one time in four (`stored None` after a reload that came more than a second after the write). The page does not remove it: nothing in the page removes `tetris_lang`, a hook on `setItem`, `removeItem` and `clear` showed one `set` and no removal, and a plain key written by an `evaluate` call was lost as often. A plain Chromium page without the harness's init scripts lost none in 50 tries; adding `lib.SEED_JS` (its `localStorage.getItem` at document start) brought the loss back (2 of 8), and waiting longer before the reload did not help. So a write followed by a reload in a `Game` is not a test of the page. Rule: to test "a page that starts with this stored", start a new `Game` with the key in `storage=`. `check_language_picker.py` and the extra-language loop of `check_i18n.py` do that now. Not audited: the other checks that reload after the page has written something (`check_motion_setting.py`, `check_network_config.py`, `check_perf_overlay.py`, `check_bot_lobby.py`); they passed in every earlier run, but they have the same exposure.

### Found for 10e-4b

With `dir="rtl"` on the document the browser already mirrors most of the page: on Options the sticky bar's buttons swap sides, the rows and steppers run right to left, the chevron of BACK is reordered and mirrored by the bidi rules, and the language row followed without any rule of its own. What still has to be looked at by hand: rules that say `left`, `right`, `padding-left`, `margin-left` or `text-align: left` (for example `.step .lb`), the slider fills, the positions of the corner buttons and banners, arrows drawn as characters, and the parts that must stay left-to-right (the playfield, the HUD, the piece queue).

### What is left

- 10e-4b: right-to-left layout; 10e-4c to 10e-4f: the Persian table in chunks with a browser check each. Then 10c-2 if the owner wants it, Phase 8g, Phase 11, Phase 12.
- Where the project stands (4 Dec 2026): 58 parts delivered, about 24 left (range 20 to 28), about 71% of the planned parts.
- Not run: Firefox and Safari (only Chromium), the full `verify.py` goldens (nothing in the English-only build changed in behaviour), a real second language, CI for the new step.

## Phase 10e-3e-5c - the two English wordings, Kubernetes in the plan, where the project stands (done)

Built in a chat of 3 Dec 2026 from the Phase 10e-3e-5b zip. Delivered as `TetriZZ_phase10e3e5c.zip`. Node: looked up live again (nodejs.org lists 26.13.0 as the latest LTS release; the npm `node` package has 26.13.1 and 26.14.0 on the same line); the sandbox tool is `node` 26.13.1 from that package in a local prefix, the repo's `.nvmrc` stays `26`.

### The two wordings (the owner said: do what is professional)

- **The reset question** says `keyboard`, `mouse` or `gamepad` (`controls.deviceKey`, `controls.devicePad`; the mouse word was already right). They are the words of the three Controls tabs, so one device has one name on the screen. `docs/TRANSLATING.md` says so for translators. Before: `key`, `pad`.
- **A public room playing the four-wide battle** reads `4 WIDE` on its row (`publicRooms.modeWide`). A saved replay's title already names that mode `4 WIDE` and a normal battle `BATTLE` (`common.fourWide`, `replay.modeBattle`); the row now uses the same two names. The longer `BATTLE (4 WIDE)` stays on the Versus mode card, where it has to be told apart from `BATTLE (NORMAL)` beside it, and it would also have cut the watcher count off a narrow row (the row is one line and ends in an ellipsis). Before: `WIDE`.
- **Tests.** `screen-text.test.ts` pins the three device words and that they equal the lower-cased tab names; it also pins that every room mode (`battle`, `wide`, `endless`, `ultra`, `sprint`) is named as a replay title names it. `public-rooms.test.ts` pins `4 WIDE`. With `pad` and `WIDE` put back on purpose, 4 tests failed; they were restored.
- **Browser check.** `check_i18n.py` now expects the new reset words for all three devices.

### Verified

- `tsc` clean, ESLint 0 errors (77 warnings, as before), Prettier clean, 70 test files: 929 passed, 34 skipped, 0 failed.
- Both builds succeed. The English page is identical on all 11 menu screens (`dump_ui_html.py` against a build of the 5b zip). The dialog-text section of `check_i18n.py` ran on the single-file build: 66 checks, 0 failed. The whole of `check_i18n.py` no longer fits in one 300 s call; run the dialog-text section alone with a small script that imports the module and calls `dialog_text_values(target)`, or the file in two halves.

### Kubernetes added to the plan

`docs/PLAN.md` has Phase 8g (section 13.1) with a locked-decisions row, a phase row, a deployment-targets row, a tool-versions row, a milestone entry, an open-items entry and eight parts (8g-1 to 8g-8). Nothing was built. The first version of this entry ran one server pod because the room model is one process's memory; the owner (rightly) asked for a production deployment, so the plan now changes the server instead. The design in one paragraph: every room has one owner pod; a page may connect to any pod, which forwards its frames to the owner through a Redis-compatible backplane; each owner snapshots its rooms so another pod can adopt them when it dies or is drained on SIGTERM; jobs that were per process run one pod at a time; PostgreSQL is required with more than one pod; `compose.cluster.yaml` proves it locally with three server containers. Packaging: a Helm chart as the source, Kustomize overlays (dev, staging, production) and Argo CD and Flux examples; at least two replicas with a PodDisruptionBudget, spread across nodes, autoscaling, a restricted pod profile, a NetworkPolicy, Ingress and Gateway API, monitoring and backups; images published to GHCR; validated here by lint, schema and policy checks and several real server processes, and in CI by a multi-node kind job (install, rolling update, rollback, pod kill). All versions are looked up live when 8g-1 starts.

### Where the project stands (3 Dec 2026)

- **Delivered parts: 57** (Phases 0 to 9 are finished, Phase 10 has 21 parts delivered).
- **Left, estimated: about 25 parts** (range 21 to 29): 10e-4 about 8 (the picker 1, right-to-left layout 2 to 3, Persian in chunks of about 250 keys 4), 10c-2 about 1 to 2 (optional), Phase 8g 8, Phase 11 about 4 to 5, Phase 12 about 1 to 2, fixes after the test repo's CI runs about 1 to 2.
- That is about 70% of the planned parts done (66% to 73% over the range); adding the multi-pod Kubernetes work moved it down from 72%. Parts are not equal in size, and Persian and right-to-left are the least predictable.
- Milestones (nothing is tagged; `package.json` is still 1.2.0): M2 (Phases 6, 9) and M3 (7, 8) are complete apart from 8g; M1 (0 to 5, 11) waits for Phase 11; M4 (10, 12) waits for 10e-4 and Phase 12.
- Phase 11 still lacks: `CONTRIBUTING.md`, `docs/ARCHITECTURE.md`, `EXTENDING.md`, `NETWORKING.md`, `TESTING.md`, issue and PR templates, the comment pass, CSS tokens and the 340 `!important` cleanup. Exist already: README, CHANGELOG, LICENSE, PRIVACY, `docs/DEPLOYMENT.md`, `DOCKER.md`, `SERVER.md`, `TRANSLATING.md`.

### What the language runtime already has (found while scoping 10e-4)

`i18n/index.ts` already loads locale files lazily (found by a glob, so a new file needs no registration), falls back to English, sets `lang` and `dir` on the document, stores the choice, tells listeners, and exposes `availableLocales()` and `setLocale(id, persist)`. Missing is only the picker row in Options. Suggested split: **10e-4a** the picker (a row built at run time only when more than one language is available, so the English page stays identical; it applies and stores the choice at once and is not part of the SAVE draft or the settings file; checked in a browser with a throw-away second language), **10e-4b** right-to-left layout (logical properties, mirrored arrows and sliders, the canvas and HUD kept left-to-right where the game needs it), **10e-4c to 10e-4f** the Persian table in chunks with a browser check each.

## Phase 10e-3e-5b - key names, the last dialogs and notes, the mode of a public room (done)

Built in a chat of 3 Dec 2026 from the Phase 10e-3e-5a zip. Delivered as `TetriZZ_phase10e3e5b.zip`. Node: looked up live again (nodejs.org lists 26.13.0 as the latest LTS release; the npm `node` package has 26.13.1 on that line); the sandbox tool is `node` 26.13.1 from that package in a local prefix, the repo's `.nvmrc` stays `26`.

### What I found first

- The audit said 50 texts in 5 files, 46 in `ui/screens.ts`. Of those 46, 30 are the starting text of elements that code rewrites (`.tgl` values, `.mc-best`, `.mc-glyph`), which `tests/unit/i18n-templates.test.ts` allows on purpose; the other 16 were pieces of 9 confirm windows. The audit did not know `showNote` and `showEditNote`, so four note calls were not in its list at all; a scan of every call with a literal first argument found 13 calls (9 confirm windows, 4 notes). The four other hits are not words (two TypeScript types, a CSS selector, a sample room code).
- The names of keys were two tables in `boot/04-bindings.ts` (`KEYNAME`, `PADBTN`) and string pieces in `prettyDesc`: `"MOUSE " + name`, `"WHEEL ▼"`, `"STICK ◀"`, `"GP B" + n`, `"NUM" + code`.
- The reset question for one device was built as `"Reset <b>" + dev + "</b> bindings to defaults?"` where `dev` is the stored id (`key`, `mouse`, `pad`): the id was shown to the player, and unescaped.
- Four small faults, fixed on the way: the delete-layout-preset confirm put the preset's name into markup unescaped (names are sanitised when saved, but a hand-edited or imported file is not); the key chips in the binding lists were written into markup unescaped (a stored binding only has to be a string); `bindingsState.KEYNAME[code]` answered a function for a code such as `constructor`; and the key-conflict window kept a key name written at the moment the conflict arose (it now works the name out when it draws, so it follows the language).
- `ui/screens.ts` names the clicked element `t` in its click handler, which hides the imported `t`: that is why the words of its dialogs are functions in `ui/screen-text.ts`.

### What changed

- `i18n/locales/en.ts`: 49 keys. Notes: `options.saved`, `controls.keepOneInput`, `versus.keepTouchOrSwipe`. Questions: `touch.deleteConfirm`, `scores.clearConfirm`, `practice.resetConfirm`, `versus.resetConfirm`, `controls.resetTouchConfirm`, `controls.resetBindingsConfirm` (+ `controls.deviceKey`, `controls.deviceMouse`, `controls.devicePad`), `confirm.leaveToMenu`, `confirm.quitToMenu`, `confirm.restartGame`; OK buttons `confirm.reset`, `confirm.deleteAll`, `confirm.quit`, `confirm.restart` (LEAVE and DELETE were keys already). Names: `keyName.*` (12), `mouseName.*` (8), `padName.*` (5). Public room: `publicRooms.modeBattle` and four more.
- `input/binding-names.ts` (new, typed): `keyName`, `mouseButtonName`, `wheelName`, `stickName`, `padButtonName`. The arrows, the letters of a key and the labels printed on a controller (A, B, X, Y, LB, RB, LT, RT, LS, RS) are symbols, not text, and stay in the code. `input/bindings.ts` `prettyDesc` uses them; `KEYNAME`, `PADBTN` and `prettyKey` are gone from the code and from `bindingsState`.
- `ui/screen-text.ts` (new, typed): the questions, OK labels and notes of the click handler. `ui/screens.ts` calls them.
- `ui/settings.ts`: chips escape the key name; the conflict window calls `prettyDesc(pending.desc)`; `pending.pretty` is gone.
- `net/public-rooms.ts`: `modeLabel` names the five modes the page knows (`battle`, `wide`, `endless`, `ultra`, `sprint`) from the table, and reads any other id as a label as before.
- `core/glyphs.ts` (new): `VS`; `core/config.ts` re-exports it. (A pure module could not import `VS` from `core/config.ts` in a unit test: that file imports the lobby and with it half the page.)
- `tests/harness/audit_i18n_text.py`: leaves out the code-driven elements and four listed non-words, knows `showNote`, `showEditNote` and `capNote`; reads 0 now and still finds a new literal (tried).
- Tests: `tests/unit/binding-names.test.ts` (4: every name equals the old code's over every code, button, wheel and stick direction; prototype names; every word changes in the test language and the symbols do not), `tests/unit/screen-text.test.ts` (4: every text equals the old literal; escaping; the test language; the mode label), `tests/unit/i18n-dialog-literals.test.ts` (1: no dialog, note, toast or announce call in the source gets a literal). `tests/harness/check_i18n.py`: new section `dialog_text_values`.
- `docs/TRANSLATING.md`, `CHANGELOG.md`.

### What I verified

- Typecheck clean; both builds; Prettier clean; ESLint 0 errors, 77 warnings (the same as before); the whole unit suite: 70 files, 927 tests passed, 34 skipped (67 files and 918 before).
- English page: `dump_ui_html.py` identical on all 11 menu screens against an untouched single-file build of the 10e-3e-5a zip (run twice, the second time on the final build).
- `check_i18n.py` on the single-file build, by section (the whole file does not fit in one 300 s call, so the sections ran separately): the opening part PASS; `runtime_values` 32, `settings_io_values` 24, `install_snapshot_touch_values` 32, `board_library_values` 39, `capture_values` 61, `game_text_values` 16, `versus_text_values` 15, `replay_text_values` 17, `lobby_text_values` 19, `online_text_values` 13, `number_text_values` 20, `stepper_values` 28, and the new `dialog_text_values` 66: all passed, none failed.
- `dialog_text_values` clicks, for real: SAVE in Options; CLEAR on the scoreboard; the reset buttons of Practice and Versus; the reset of the key, mouse, pad and touch controls; delete of a layout preset (made in the page); the input-methods note; the TOUCH / SWIPE note (on a phone layout, where those switches exist); QUIT and RESTART from a paused game; and the names in the key, mouse and gamepad lists. Each is read in English (equal to the old text), in the test language (changed, a typed name kept, arrows unchanged) and in English again. A window is written when it opens, so each reading opens it afresh.
- A deliberate break: with a literal put back into the quit question and the Space name, the section failed 2 checks and passed with the code restored.
- Behaviour, multi-file build: `verify.py --part solo` (traces differing: none), `--part vs` (4-player bot match trace identical), `--part fixtures` (PASS).
- The `[INFO]` list of visible texts not from the table in the pseudo language reads 57 over the 11 screens (79 when last recorded, in 10e-2b-2c; the parts in between did not record it). I did not look at each one. The examples it prints are code-driven starting values (`BEST 0`, `ON`, `OFF`, `AUTO PPS`), the page title and the sample replay cards; the way the check works (it switches the language on a screen that is already open) is a likely reason they do not change, but I did not confirm that.
- Not run in this chat: `verify.py --part screens` (the sandbox renders differently from the goldens), `check_a11y`, `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, the relay and server checks, `dump_board_library.py` and the other `dump_*` comparisons of earlier parts (their screens were not touched).
- Not covered by a browser check: the LEAVE question of an online game (it needs a running online match; the text is covered by `screen-text.test.ts` and by the call-site test), the name of the mode on a public room's row in a driven page (unit test only), and a binding that is a mouse button without a name (`MOUSE B7`; unit test only).

### Open for the owner (English wordings I kept so the English page is unchanged; both settled in Phase 10e-3e-5c)

- The reset question names the device as the id: "Reset key bindings", "Reset pad bindings" (and "mouse"). "keyboard" and "gamepad" would read better; the words are now the keys `controls.deviceKey`, `controls.deviceMouse`, `controls.devicePad`, so it is a three-line change in `en.ts`.
- A public room whose rules are the four-wide battle shows `WIDE` on its row (the id uppercased, as before). The Versus mode card calls it `BATTLE (4 WIDE)`. `publicRooms.modeWide` is the one key to change.

### What is left

- Phase 10e-3 is finished: nothing the audit can see is still written in the code. Next is 10e-4 (language picker, Persian, right-to-left; see the Status block).

## Phase 10e-3e-5a - the owner's decisions on numbers, applied (done)

Built in a chat of 3 Dec 2026 from the Phase 10e-3e-4 zip. Delivered as `TetriZZ_phase10e3e5a.zip`. Node: looked up live again (nodejs.org lists 26.13.0 as the latest LTS release; the npm `node` package has 26.13.1 and 26.14.0 on the same line); the sandbox tool is `node` 26.13.1 from that package in a local prefix, the repo's `.nvmrc` stays `26`.

### The owner's decision

The owner did not understand the first of the three open points of 10e-3e-4 (a time of 9.95 to 9.99 s reading `0:010.0`) and said: do what is best and recommended in professional projects, for it and for the other two. Taken as follows.

- **The English time and size quirks are bugs and are fixed.** A value is rounded first and only then split into minutes, seconds and tenths, so a carry is never written twice: 9.96 s reads `0:10.0` (was `0:010.0`), 59.96 s reads `1:00.0` (was `0:60.0`; `1:60.0` for a time in the second minute), a size of 1,048,575 bytes reads `1.00 MB` (was `1024.0 KB`). The solo result's pieces-per-second reads `0.00` (was `0`) when no time has passed, like every other value of that box. Everything else in English is as before: the new unit test compares the formats with the old code over thousands of values and skips only the cases where the old code was wrong.
- **Dates follow the language's calendar** (the standard way, through `Intl.DateTimeFormat`), and a language file can name another one with `calendar` in its `meta` (`"gregory"`, `"persian"`). English is Gregorian by itself, so the English page is unchanged. The order (year, month, day, then the time) and the marks (`-`, `/`, `:`) are the same in every language; only the digits and the calendar change. This replaces the 10e-3e-4 rule "the calendar is always the Gregorian one". Persian will therefore show the Persian calendar (`2026-12-02` is `1405/09/11`) unless its file says `calendar: "gregory"`; that is the owner's to flip in 10e-4.
- **Stored data, the wire and file names stay ASCII digits and the Gregorian date** (unchanged; the standard rule: what a machine reads or sorts is never localised).
- **The values of the steppers and typed fields are written in the language's digits, and a typed number is read in any digits.** This was the last open point; the reason it was open (many browsers refuse other digits in a number field) does not apply, because these fields are text fields (`type="text"`, `inputmode="decimal"`) and the page reads them itself. A number typed as `170`, `۱۷۰` or `١٧٠`, with `.` or the language's decimal mark (`٫`), gives the same number. A comma counts as a decimal mark only in a language that writes one. Grouping marks, spaces and direction marks are dropped. What is stored is unchanged.

### What I found first

- Typed fields are text fields already (`ui/controls.ts`, `openValueEditor`), so no input type changed.
- Nothing reads a stepper's shown text back as a number (checked by search), so writing it in other digits is safe. Practice and versus steppers are written when their screen opens, not when the language changes (as before), so a language change from Options is seen when the player goes there.
- Options keeps a typed value until SAVE is pressed, by design; the new browser check presses SAVE before reading what is stored.
- All four files with stepper code are `@ts-nocheck`: the typecheck cannot see a missing import there (the fault of 10e-3e-4). After the edits I scanned every file that uses a number helper for its import (none missing) and ESLint is at 77 warnings, 0 errors, the same as before.

### What changed

- `core/i18n.ts`: `LocaleMeta.calendar`; `normalizeNumberText(text, decimalMark)` (19 digit scripts, the Arabic decimal mark, minus signs, grouping and direction marks).
- `i18n/index.ts`: `formatTrimmed(value, maxDigits)` (no trailing zeros, rounds like `formatFixed`), `decimalMark()`, `readNumberText(text)`, `dateTexts(date)` (year, month, day, hour, minute as the language writes them; cached formatter; falls back to English if the browser refuses the tag), and one shared `localeTag` that adds the numbering system and the calendar.
- `ui/format-text.ts`: `fmtTimeP` and `fmtSize` carry as above; `fmtStamp` is built from `dateTexts`.
- `game/game.ts` (PPS `0.00`), `ui/settings.ts` (Options and Controls steppers, volume), `practice/snapshot.ts` (Practice steppers), `versus/lobby.ts` (versus and bot steppers; `trimN` is now `formatTrimmed`), `ui/controls.ts` (the typed field opens in the language's digits, reads any digits, and its range note is the table text `edit.numberRange`: `Enter a number between {min} and {max}`).
- `docs/TRANSLATING.md` (numbers, calendar, typed values) and `CHANGELOG.md`.
- Tests: `tests/unit/number-text.test.ts` now has 23 tests (11 new): the carry cases and a sweep that no time is written with a third digit or 60 seconds, sizes, dates in English, in a language that names the Persian calendar and in `fa`, an unknown calendar, `formatTrimmed` against the old `trimN`, `normalizeNumberText` over every digit script, read-back of what is shown. `tests/harness/check_i18n.py`: new section `stepper_values` (28 checks).

### What I verified

- Typecheck clean; both builds; Prettier clean; ESLint 0 errors, 77 warnings (the same as the 10e-3e-4 zip); the whole unit suite: 67 files, 918 tests passed, 34 skipped.
- English page: `dump_ui_html.py` identical on all 11 menu screens against an untouched single-file build of the 10e-3e-4 zip.
- `check_i18n.py` on the single-file build, by section: `runtime_values`, `game_text_values`, `versus_text_values` 63 of 63; `lobby_text_values`, `online_text_values`, `settings_io_values` 56 of 56; `number_text_values` and `replay_text_values` 37 of 37; the new `stepper_values` 28 of 28.
- A deliberate break of the new check: with the old typed-field reading and the old DAS text put back, `stepper_values` failed 5 checks (a stepper value in ASCII; typed Persian, ASCII and Arabic-Indic digits not read; a refused number not kept) and passed again with the code restored.
- Behaviour, multi-file build: `verify.py --part solo` (traces differing: none), `--part vs` (4-player bot match trace identical), `--part fixtures` (PASS).
- Not run in this chat: `verify.py --part screens` (the sandbox renders differently from the goldens: 73 screenshots failed the same way on the untouched 10e-3e-4 build in the last chat), `install_snapshot_touch_values`, `board_library_values` and `capture_values`, `check_a11y`, `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, the relay and server checks.
- Not covered by a browser check: the replay list's date in the Persian calendar (the unit test covers `fmtStamp` in a language that names it, not a driven page), the bot LEVEL and BOT PPS steppers (the check reads whatever is on the versus setup; the default setup may have no bot rows), and an old browser without the Persian calendar (the fallback to English is unit-tested by an unknown calendar name).

### What is left for 10e-3e-5b

- The names of keys such as SPACE and GP A.
- The callers of `askConfirm` / `showGameAlert` / `showNote` / `showEditNote` that still pass a literal: `Settings saved ✓` (the SAVE button of Options), `Keep at least one input method enabled`, the reset-touch-layout confirm and the rest of the 46 texts of `ui/screens.ts`.
- `modeLabel` in `net/public-rooms.ts`.
- Then 10e-4 (language picker, Persian, right-to-left).

## Phase 10e-3e-4 - the numbers, times and dates (done)

Built in a chat of 2 Dec 2026 from the Phase 10e-3e-3 zip. Delivered as `TetriZZ_phase10e3e4.zip`. Node 26.14.0 from the npm `node` package into a local prefix, as before. Looked up live again: the nodejs.org page a search returned lists 26.13.0 as the latest LTS release, and the npm `node` package has 26.13.1 and 26.14.0 (`latest`) on the same line. Same call as the last two parts: the newest 26.x is only the sandbox tool; the repo's `.nvmrc` stays `26`.

### What I found first

- The audit tool only finds words, so the list of number code came from reading: 12 uses of `toLocaleString("en-US")` (scores in `ui/settings.ts`, `ui/menus.ts`, `game/game.ts`, `versus/rounds.ts`, `versus/stations.ts`), `toFixed` for speeds and tenths, `String(n)` and `padStart` for counts and clock times, two hand-built date formats, `fmtSize` with its three unit words, and two places that glued `"ms"` to a ping (the station HUD and the chip in the Online lobby).
- A real difference, found by the first run of the new unit test: `Intl.NumberFormat` rounds the shortest text of a number (9.95 becomes `10.0`), where `toFixed` rounds the exact value of the double (9.95 is 9.949999..., so `9.9`). The same for 1.005 with two decimals. A language-aware `formatFixed` built on `Intl` alone would have changed English speeds and times in rare cases. It rounds with `toFixed` first and only then writes the digits and the decimal mark.
- A fault of mine that the lint count caught: Prettier re-wrapped the ping chip in `net/online-lobby.ts` before my second edit, so the replace did not match, and the file (`@ts-nocheck`) was left calling `formatInt` without importing it. The typecheck cannot see that. ESLint went from 77 to 78 warnings (`pingText` imported and unused); I fixed the chip and then scanned every `@ts-nocheck` file for number helpers that are used but not imported (none left).
- (Decided in 10e-3e-5a: the first two quirks below are bugs and are fixed; the PPS `0` is `0.00`.) Kept as it was in this part, because the English page must not change (owner decision): a time of 9.95 to 9.99 seconds in `fmtTimeP` reads `0:010.0` (the code adds a zero for seconds below ten and then rounds up to `10.0`; 59.95 and up reads `60.0`). The solo result screen's PPS shows `0` (not `0.00`) when no time has passed. A file size of 1,048,575 bytes reads `1024.0 KB`. A test pins the first and the last.

### Rules I chose (the owner can change them)

- Every number the player reads follows the language: scores with its grouping (`formatNumber`, `1,234,567` in English), counts, ranks, clock times and dates with its digits and no grouping (`formatInt`), speeds and tenths with its digits and decimal mark (`formatFixed`). A language file can set `numberingSystem` in its `meta` to choose other digits.
- The clock mark `:` and the order and separators of a date (`2026-12-02  14:05` in the scoreboard, `2026/12/02  14:05` in the replay list) stay the same in every language, and the calendar is always the Gregorian one. The date stays numeric because a name of a month would need a table of its own.
- What is stored, sent or put into a file name is never written this way (the date in an exported replay's file name, the scores in storage, the wire values).
- The unit words of a file size and the ping are table texts: `size.bytes`, `size.kilobytes`, `size.megabytes` (`{n} KB`) and `ping.ms` (`{n}ms`), with `{n}` already written in the language's digits.

### What changed

- `i18n/index.ts`: `formatInt(n, minDigits)` and `formatFixed(n, digits)`. The formatters are kept for the language showing now (the HUD asks for several on every frame; building one is slow).
- `ui/format-text.ts` (new, type-checked): `fmtTime`, `fmtTimeP`, `fmtStamp` (the date builder both lists used), `fmtSize`, `pingText`. `ui/menus.ts` re-exports `fmtTime` and `fmtTimeP`, so no caller changed its import.
- `ui/menus.ts` and `versus/stations.ts` (the HUD: score, level, lines, pieces, time, PPS, APM), `game/game.ts` (the solo result screen and the best line), `versus/rounds.ts` (the stat boxes of every versus result and the ping), `ui/settings.ts` (the scoreboard rows with rank, date and counts, the mode cards' best score), `replay/replay.ts` (the card's date and size), `net/online-lobby.ts` (the ping chip).
- `i18n/locales/en.ts`: the four keys above. `docs/TRANSLATING.md`: a section on numbers and the helpers.
- `tests/unit/number-text.test.ts` (new, 12 tests): English compared with the old code (copied into the test) over edge values and 3,000 repeatable samples each for clock times, tenths, file sizes, dates; `formatFixed` against `toFixed` for exact ties, 40,000 values that look like ties (`k/1000`, `k/100`) and 5,000 samples; scores against `toLocaleString`; a test language with its own digits leaves no ASCII digit in any of the five formats; the pseudo language changes the unit words; English comes back exactly; no `toLocaleString` and no unit glued to a number in the seven files. `tests/unit/versus-text.test.ts`: its old assertion that `rounds.ts` still used `toLocaleString` (a placeholder for this part) now says the opposite.
- `tests/harness/check_i18n.py`: a new section `number_text_values` (20 checks): English scoreboard values, ranks, dates and mode cards as before; in the test language (Extended Arabic-Indic digits) every value, rank, date and count on the three scoreboards, the mode cards and the running HUD has no ASCII digit while the clock mark and the decimal mark stay; English comes back exactly; no page error. It is called from `main`.

### What I verified

- Typecheck clean; both builds; Prettier clean; ESLint 0 errors and 77 warnings (the same as the 10e-3e-3 zip, compared warning by warning); the whole unit suite: 67 files, 907 tests passed, 34 skipped.
- English page: `dump_ui_html.py` identical on all 11 menu screens against an untouched single-file build of the 10e-3e-3 zip.
- `check_i18n.py` on the single-file build, by section (it takes longer than one call): `runtime_values`, `game_text_values` and `versus_text_values` 63 of 63; `lobby_text_values`, `online_text_values` and `settings_io_values` 56 of 56; `number_text_values` and `replay_text_values` 37 of 37. The first run of the new section found two faults in my own check (it read the scoreboard that the page holds three times, and read the HUD before the game had written it in the new language); the page was right both times.
- Behaviour, multi-file build: `verify.py --part solo` (traces differing: none), `--part vs` (4-player bot match trace identical), `--part fixtures` (PASS).
- `verify.py --part screens` fails 73 screenshots against the goldens in this sandbox, and fails exactly the same 73 with exactly the same percentages on an untouched build of the 10e-3e-3 zip. So the renderer here differs from the one the goldens were recorded with (the fonts or the Chromium build); the check tells nothing about this part except that the pictures did not change between the two builds.
- Not run in this chat: the `install_snapshot_touch_values`, `board_library_values` and `capture_values` sections of `check_i18n.py` (no number code changed there), `check_a11y`, `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, the relay and server checks.
- Not covered by a browser check: the ping chips (the station HUD's ping and the Online lobby chip are covered by the unit test of `pingText` and by reading, not by a driven online match), the replay card's date and size in a digits language, and the solo and versus result screens in a digits language. No deliberate break was made in this part.

### What is left for 10e-3e-5

- Numbers that are still ASCII in every language: the values of the steppers in Options and Controls, and in the versus setup (`trimN` and `vnum` in `versus/lobby.ts`: BOT PPS, gravity and the rest). They are also typed by the player, and a number typed in other digits has to be read back, which many browsers' number fields refuse. Needs an owner decision together with the Persian work: write them in the language's digits and read both kinds of digits back, or keep ASCII digits in these fields.
- The numbers of the hidden performance overlay (a developer tool) stay as they are.
- The names of keys such as SPACE and GP A.
- The callers of `askConfirm` / `showGameAlert` that still pass a literal, for example the reset-touch-layout confirm in `ui/screens.ts` (46 texts in the audit; read the file, the count is a pointer).
- `modeLabel` in `net/public-rooms.ts` shows a mode's id in capitals (`BATTLE`); it can use the names the replay screens already have.
- Then 10e-4 (language picker, Persian, right-to-left).

## Phase 10e-3e-3 - the words of `net/lan.ts` (done)

Built in a chat of 2 Dec 2026 from the Phase 10e-3e-2 zip. Delivered as `TetriZZ_phase10e3e3.zip`. Node 26.14.0, installed from the npm `node` package into a local prefix as before. Looked up live: the nodejs.org page I could open lists 26.13.0 as the latest LTS release; the npm `node` package has 26.13.1 and 26.14.0 on the same line (26.14.0 is from 1 Dec). Same call as last time: I used the newest 26.x only as the sandbox tool; the repo's `.nvmrc` stays `26`.

### What I found first

- The audit said 71 texts; reading the file gave about 90 (the six help steps, the 22 status lines, the player rows, the camera prompt, the alerts, two `aria-label`s, a tooltip, the share-sheet title and the words drawn on the QR canvas are not all counted). The audit now says 50 texts in 5 files (121 in 6 before); `net/lan.ts` is clear. What is left: 46 in `ui/screens.ts` (a pointer, not a promise), and one each in `net/transport.ts`, `net/backends/supabase-channel.ts`, `boot/35-replay.ts` and `boot/18-screens.ts` that are not texts to translate.
- A bug, not only a missing translation: `lanBoxByLabel` found the Online lobby's room code box and room password box by their English words (`ROOM CODE`, `ROOM PASSWORD`, and a `LAN CODE` that no template has). In another language both boxes would have stayed visible in LAN mode. They are found by what they hold now (`#displayRoomCode` and `#olPwdBox`, each up to its `.online-lobby-box`), and what the boxes do is unchanged, including that leaving LAN mode clears `display` instead of restoring it.
- The `LAN` title was written as a name without a mark. `multiplayer.lan` is a table text, so the title follows the same text as the mode card.
- The help text names buttons (`CREATE ROOM`, `JOIN ROOM`, `CONNECT ANSWER`, `GO TO LOBBY`, `START MATCH`). Those names are parameters filled with the buttons' own texts, so a step and its button cannot say different things in a language.
- The status line was written as text from about 25 places. It is stored as an id (and the browser's own error text where there is one) and written from that, so a language change can write it again.
- Wire value: when a leaving guest is not in the host's list, the `left` message carried `name: "PLAYER"`. It carries `""` now and the receiver already falls back to its own default name (`p.name || defaultPlayerName()` in `net/relay.ts`). English shows the same; no other reader of that field exists.
- Kept as it was, on purpose: the alert for missing QR libraries still says `Please paste the full contents of qrcode.min.js and jsQR.min.js into TetriZZ.html.` It is a leftover from the single-file days and means nothing to a player now. It is a table text (`lan.libsMissing`), so rewording it later is one line. Owner decision.

### What changed

- `i18n/locales/en.ts`: 72 new keys. `lan.*` for the screen (labels, buttons, the six steps as `stepNTitle` / `stepNBody`, titles, alerts) and `lanStatus.*` for the status lines. Keys are two parts (`group.name`); the keys test enforces it.
- `net/lan-labels.ts` (new, type-checked, because `net/lan.ts` is `@ts-nocheck`): `LanStatusId`, `lanStatusText`, `setMarkedText`, `lanHelpHtml`, `lanPlayersListHtml`, `lanNoPlayersHtml`, `lanCameraPromptHtml` and the small alert / title helpers.
- `net/lan.ts`: the template holds marks and no words; `applyStatic` fills them when the screen is made. What code writes (the help, the player list, the status line) is written by `lanFillTexts`, called when the screen is made and by a language-change listener. The listener also draws the QR canvas again when it holds the "too long for a QR" note. `lanSetScreenTitle` takes a key. `lanBoxByLabel` became `lanSetCodeBoxes`. The `escapeHtml` import is gone (the label module escapes names).
- `tests/unit/lan-text.test.ts` (new, 6 tests): the English as the code wrote it (the six steps and the player list compared with the old code copied into the test, all 22 status lines), escaping of a hostile name and error text, the help naming buttons by their texts, every text changing in the pseudo language and coming back, none of the old English left in `net/lan.ts`, the template holding no words and every key named in `net/lan.ts` existing.
- `tests/harness/check_lan_text.py` (new, run by hand like `check_online_lobby_text.py`, not in CI): `python3 tests/harness/check_lan_text.py <dist-dir> [en|pseudo]`. 27 checks in English and 25 in the pseudo language: the start page, HOW TO CONNECT, a host panel (title, status before and after the offer exists, labels, the list with `(YOU)` and the host chip), the leave window and CANCEL, a wrong answer (the status carries the browser's own error), the LAN lobby (boxes hidden, ADD LAN PLAYER, tooltip, title), a guest panel (title, label, JOIN, a wrong host code, the camera alert), and, in the English run, a language change while the host panel is open and English coming back exactly.

### What I verified

- Typecheck clean; both builds; Prettier clean; ESLint 0 errors and 77 warnings (the same as the 10e-3e-2 zip); the whole unit suite: 66 files, 895 tests passed, 34 skipped.
- English page: `dump_ui_html.py` identical on all 11 screens against an untouched build of the 10e-3e-2 zip, with one exception that the tool does not ignore: the help wrapper of the LAN screen has `id="lanHelpSteps"` now (the code fills it). I took that id out of the new dump and the tool said identical.
- `check_lan_text.py`: 27 of 27 in English and 25 of 25 in the pseudo language. `check_online_lobby_text.py`: 20 of 20 in both.
- Regression, multi-file build: `check_server_room` (63), `check_relay_leave` (18), `check_relay_join_errors` (13), `check_relay_handshake` (7).
- `check_i18n.py` on the single-file build: 290 checks, all passed (run detached and unbuffered, about 11 minutes; it has no section switch, so earlier chats split it by hand).
- Two deliberate breaks, each caught by `check_lan_text.py`: the code boxes not hidden (the pseudo run failed with both boxes still `block`), and the language-change listener turned into a no-op (the English run failed on "a language change rewrites what code wrote"). The file was restored and rebuilt after each.
- A rule I broke once and the keys test caught: keys are two parts. `lan.st.waiting` and its 21 siblings were renamed to `lanStatus.*`.
- Not covered: a real connection between two devices (the check stops at the offer and at wrong codes, since the WebRTC handshake needs a second peer and a camera is not available in headless Chromium), the camera picture itself, DOWNLOAD QR and SHARE QR (the share-sheet title is a plain function, tested in the unit test only), and the right-to-left look of the LAN screen (10e-4).
- Not run in this chat: `check_a11y`, `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, `check_settings_io` (single file), `check_backend_pick`, `check_relay_room`, the solo and bot harness. The change touches no game code; run them in the next chat if the owner wants the full set.

### What is left for 10e-3e-4

- Numbers and dates: every `toLocaleString` / `Intl` use (the best score and the score on the result screen, the units in `fmtSize` of `replay/replay.ts`, the `ms` of the ping chip in `net/online-lobby.ts`).
- The names of keys such as SPACE and GP A.
- The callers of `askConfirm` / `showGameAlert` that still pass a literal, for example the reset-touch-layout confirm in `ui/screens.ts` (46 texts in the audit; read the file, the count is a pointer).
- `modeLabel` in `net/public-rooms.ts` shows a mode's id in capitals (`BATTLE`); it can use the names the replay screens already have.
- Then 10e-4 (language picker, Persian, right-to-left).

## Phase 10e-3e-2 - the words of `net/online-lobby.ts` (done)

Built in a chat of 2 Dec 2026 from the Phase 10e-3e-1 zip. Delivered as `TetriZZ_phase10e3e2.zip`. Node 26.14.0, installed from the npm `node` package into a local prefix as before. Looked up live: the nodejs.org page I could open lists 26.13.0 as the latest LTS; the npm package lists 26.14.0 as the newest 26.x (published 1 Dec 2026, 00:48 UTC), and I could not open a nodejs.org page for 26.14.0, so I took the newest of the 26 line. It is only the tool in my sandbox: `.nvmrc` (`26`) and `engines` are unchanged.

### What I found first

- The audit listed 32 texts for the file; reading it gave about 60 (the status notes, the windows and the player rows hide most of them). The audit now says 121 texts in 6 files (153 in 7 before); `net/online-lobby.ts` is clear. What it still holds is the `ms` of the ping chip (a unit, left for the numbers part) and the `4` of the player limit (a number).
- Other files wrote Online texts too: `forcedLeave` is called with a literal from five files (`net/online-sync.ts`, `net/relay.ts`, `net/backends/supabase-channel.ts`, `net/net-handlers.ts`, `boot/30-online-session.ts`), `You are now the HOST` from three, and `boot/35-replay.ts` passes the text of the reconnect panel. All of them take the text from `net/online-labels.ts` now. `forcedLeave` still takes a message; the callers pass `forcedLeaveText(reason)`.
- Three places put text into markup without escaping it, which is a bug and not only a missing translation: the names of the players who are not ready in the START MATCH window (a name with markup ran as HTML on the host's page), the room code the player typed in three windows, and the host's own room password in the `value` of the CHANGE PASSWORD field (a `"` in it broke the field). All go through `t` / `escapeHtml` now. English is unchanged for ordinary names, codes and passwords; the browser check proves the three cases.
- The room's lists skip a redraw when nothing in the room changed (`_rlSig`). After a language change they would have kept the old language until the next change in the room. The signature holds `currentLocale()` now.
- The room code in the reconnect panel is styled (`<b style=...>`). The message keeps the code as a raw parameter (`{!room}`) and the label module builds the styled, escaped code, so no style lives in the table.
- `RECONNECT_NOTE_CANCEL` is gone: its sentence is part of one message (`online.rcClosedNote`), so a language can order the words as it needs.
- English the page shows has two spellings of one text on purpose: the template says `Restoring your match. Please wait.` (`online.restoring`) and the code writes `Restoring your match — please wait.` (`online.rcRestoring`). Both stay as they were.

### What changed

- `i18n/locales/en.ts`: 66 new keys, all `online.*` (join, save, pleaseWait, creating, joining, the notes and windows of create and join, `rc*` for the reconnect panel, the headings and chips of the lists, the match-in-progress box, the START MATCH refusals, `forced*`).
- `net/online-labels.ts`: `forcedLeaveText`, `nowHostText`, `joinPasswordPromptHtml`, `changePasswordPromptHtml`, `wrongPasswordForHtml`, `versionMismatchHtml`, `couldNotJoinHtml`, `reconnectRoomPrefixHtml`, `reconnectSubHtml`, `reconnectNotFoundHtml`, `reconnectProtectedHtml`, `reconnectCouldNotReachHtml`, `allReadyHtml`, `needTwoHtml`, `matchInProgressHtml`, `playersHeadingHtml`, `spectatorsHeadingHtml`, `playerRowLabels`.
- `net/online-lobby.ts`: every text goes through the label module or `tPlain`; `askRoomPassword` takes a flag for the red header instead of markup.
- The six other files named above.
- `tests/unit/online-text.test.ts`: 5 new tests (11 in all): the English as the code wrote it, escaping, every text changing in the pseudo language and coming back, none of the old English left in the seven files, the language in the redraw signature.
- `tests/harness/check_online_lobby_text.py` (new, run by hand like `check_server_room.py`, not in CI): `python3 tests/harness/check_online_lobby_text.py <dist-dir> [en|pseudo]`. 20 checks per language: the password prompt and the red header, the host's lists, START MATCH with a guest who is not ready, a name with markup, CHANGE PASSWORD (a quote stays whole), the kick window, the reconnect and failure panels.

### What I verified

- Typecheck clean; both builds; Prettier clean; ESLint 0 errors and 77 warnings (the same as the 10e-3e-1 zip); the whole unit suite: 65 files, 889 tests passed, 34 skipped.
- English page: `dump_ui_html.py` identical on all 11 screens against the untouched 10e-3e-1 build.
- `check_online_lobby_text.py`: 20 of 20 in English and 20 of 20 in the pseudo language.
- `check_i18n.py` takes longer than one tool call here, so it ran by section on the single-file build: runtime, settings, install/touch, board library (148 checks in the first call), capture (61), game text (16), lobby (19), versus (15), online (13), replay (17); none failed.
- Regression, multi-file build: `check_server_room` (63), `check_relay_leave`, `check_relay_join_errors`, `check_relay_handshake`.
- Two deliberate breaks, each caught by the unit test: `currentLocale()` taken out of the redraw signature, and the kicked message put back as a literal in `net/relay.ts`.
- Not run in this chat: `check_a11y`, `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, `check_settings_io` (single file), `check_backend_pick`, `check_relay_room`, the solo and bot harness. The change touches no game code; run them in the next chat if you want the full set.

### What is left for 10e-3e-3 (`net/lan.ts`)

- 71 texts in the audit, and the `LAN` / `ONLINE` title it writes (`online.screenTitle` exists). The LAN screens use the same `askConfirm` / `showEditNote` helpers; add `net/lan-labels.ts` or extend `online-labels.ts`.
- `modeLabel` in `net/public-rooms.ts` shows a mode's id in capitals (`BATTLE`); it can use the names the replay screens already have.

## Phase 10e-3e-1 - the words of the Online screen, except `net/online-lobby.ts` (done)

Built in a chat of 1 Dec 2026 from the Phase 10e-3d zip. Delivered as `TetriZZ_phase10e3e1.zip`. Node 26.13.1 (latest LTS, looked up live again before use: nodejs.org lists 26.13.0 as the LTS release and the npm `node` package has 26.13.1 as the newest 26.x; installed from that package into a local prefix, as before). I split 10e-3e in two because `net/online-lobby.ts` has 2,248 lines and its texts are tangled with the reconnect panel and the join refusals: this part is the template and the four small files, 10e-3e-2 is `net/online-lobby.ts`.

### What I found first

- The Online screen's title is written by `net/lan.ts` (`lanSetScreenTitle`): the template says `Online`, and the first time the screen opens `lan.ts` writes `ONLINE` (or `LAN` in LAN mode). Both are English the page shows, so there are two keys (`online.title` for the template, `online.screenTitle` for the `lan.ts` write), and `lanSetScreenTitle(text, key)` sets the `data-i18n` mark for a table text and removes it for the name `LAN`. My first try used one key `ONLINE`; the 11-screen comparison showed nine screens differing and I split it.
- Three places read the state of a toggle from its text: `net/online-lobby.ts` (`textContent === "ON"` for the password, `"PUBLIC"` for the visibility), `boot/34-online-sync.ts` (`"OFF"`) and `boot/36-public-rooms.ts` (`"PRIVATE"`). All read the `off` class now. The three code-driven starting values (OFF, PRIVATE, and the note under them) carry marks, and a listener in `boot/34` and one in `boot/36` write them again from the class after `applyStatic` at a language change (`applyStatic` runs before the listeners).
- The click handler of `boot/34-online-sync.ts` has a local `t` (the clicked element) that hides the imported `t`; the file imports it as `translate`. A first edit of mine used `t(...)` in that handler and would have called a button; I caught it on reading, before the first build.
- `net/online-sync.ts`, `net/online-session.ts` and `net/relay.ts` write the same banner in four places (`"X LEFT"`, `"KICKED"`, with `"PLAYER"` or `"HOST"` as the name of a seat with none). A banner is drawn on a canvas, so it goes through `tPlain` (the name is not escaped).
- A confirm text with markup (`<b>name</b>`) goes through `t`, so the name is escaped; the others go through `tPlain`.
- `check_i18n.py` takes more than 300 s in one call here, and a run started in the background is killed when the tool call ends. Run it by function (`python3 -c "import check_i18n as c; c.online_text_values(path)"`), a few sections per call.

### What changed

- `i18n/locales/en.ts`: 53 new keys (722 in all). `online.*` (title, screenTitle, leave, reconnecting, restoring, retry, profile, username, defaultName, hostName, createRoomTitle, enablePassword, password, passwordPlaceholder, roomVisibility, visPrivate, visPublic, visPrivateNote, visPublicNote, createRoom, joinRoomTitle, roomCode, joinRoom, publicRooms, waitingForHost, copyCode, shareLink, roomPassword, changePassword, spectators, joinAsPlayer, moveToSpectators, copied, shareText, left, playerLeft, kicked, confirmStopWatching, toLobby, confirmTransfer, transfer, confirmKick, kick) and `publicRooms.*` (loading, failed, noneOpen, empty, open, more, watching, watch, join, seatsTip, lockTip). The Players and Game Mode headings and START MATCH use the keys of the versus screen, BACK and CANCEL the common ones; the confirm of leaving a room uses `confirm.leaveRoom` and `confirm.leave`.
- `net/online-labels.ts` (new, type-checked): `visibilityText`, `visibilityNoteText`, `defaultPlayerName`, `hostFallbackName`, `leftBannerText`, `kickedBannerText`, `transferConfirmHtml`, `kickConfirmHtml`.
- `boot/18-screens.ts`: the template carries marks (text and the two placeholders). The only English left in it is the example code `ABCDEF` in the room code field's placeholder.
- `net/public-rooms.ts`: every text goes through `t` / `tPlain`; the padlock's name is written when the row is drawn. `boot/36-public-rooms.ts`: the notes and the toggle go through the label module. `boot/34-online-sync.ts`, `net/lan.ts`, `net/online-sync.ts`, `net/online-session.ts`, `net/relay.ts`: as above. `net/online-lobby.ts`: only the two reads of the toggles.
- `tests/unit/online-text.test.ts` (6 tests): the English as the code wrote it, escaping (a hostile name in a confirm, a banner and a row), every text changing in the pseudo language and coming back, none of the old English left in the files that moved, the toggles' state not read from text.
- `tests/harness/check_i18n.py`: a new section `online_text_values` (13 checks): the marked texts of the Online screen, the placeholders, ON and PUBLIC after a click with the public note, the pseudo language (all marked texts change, the toggles keep their state and a click still works), English back exactly, OFF and PRIVATE after two more clicks, no page error. It runs with the rest of `main`.

### What I verified

- Audit: 200 texts in 9 files before, 153 in 7 after (`boot/34`, `net/public-rooms.ts` and `net/online-sync.ts` are clear; `boot/18-screens.ts` keeps `ABCDEF`).
- Typecheck clean; both builds; Prettier clean; ESLint 0 errors and 73 warnings (77 before); the whole unit suite: 65 files, 884 tests passed, 34 skipped (878 + 6).
- English page: `dump_ui_html.py` identical on all 11 screens against the untouched 10e-3d build (final build).
- `check_i18n.py`: every section passes (the Online, versus, replay and lobby sections on the final build; the runtime, settings, install/touch, board library, capture and game text sections on the build just before the title key split).
- Three deliberate breaks, each caught: the locale listener removed from `boot/34` (the Online section fails at "English comes back exactly"), `" LEFT"` put back in `net/relay.ts` and `textContent === "ON"` put back in `net/online-lobby.ts` (the unit test fails on both).
- Regression, multi-file build: `check_relay_room`, `check_relay_leave` (17), `check_relay_join_errors` (12), `check_backend_pick` (25), `check_server_room` (62: the public / private choice and the room list). Single-file build: `check_a11y` (85), `check_dialogs` (47), `check_keyboard_nav` (57), `check_ui_smoke` (22), `check_settings_io` (56), `verify.py --part fixtures`. The ones other than `check_a11y` and `check_ui_smoke` ran on the build just before the title key split, which touches only the title of the Online screen. Not run here: the solo and versus traces and the screenshot comparison (no game code changed).
- Not covered by a browser check: the pseudo-language banners (LEFT, KICKED) and the confirm windows of transfer and kick are covered by the unit test; the browser checks of the relay (`check_relay_leave`) pass on the English page.

### What is left for 10e-3e-2 (`net/online-lobby.ts`)

- The audit lists 32 texts; the code holds more. Seen while reading: the join refusals (`Wrong password!`, `... is protected.`, `... runs a different version of ...`), `RECONNECT FAILED`, `Please wait before creating another room`, the status notes of the create / join buttons (`olBusy` keeps the button's text in `data-orig` and puts it back), `rcTitle` / `rcSub` / `rcNote` of the reconnect panel (the template's starting texts are in the table now; the code overwrites them), the READY / IN GAME chips and the `|| "PLAYER"` fallbacks (use `defaultPlayerName()`), and `START MATCH` written by code. Read the file for every literal; do not trust the audit count (the lesson of 10e-3d).
- `showEditNote`, `showJoinRefusal` and the other notes go through `t`/`tPlain`; extend `net/online-labels.ts` and `online_text_values` in `check_i18n.py`. A fake server for a browser check of the refusals is in `check_server_room.py`.
- `modeLabel` in `net/public-rooms.ts` shows a mode's id in capitals (`BATTLE`); it can use the names the replay screens already have.

## Phase 10e-3d - the words of the versus setup screen (done)

Built in a chat of 30 Nov and 1 Dec 2026 from the Phase 10e-3c zip. Delivered as `TetriZZ_phase10e3d.zip`. Node 26.13.1 (latest LTS, looked up live again before use: nodejs.org lists 26.13.0 as the LTS release, endoflife.date gives 26.13.1 as the newest of the 26 line, `npm view node versions` lists 26.13.1 last; installed from the npm package `node` into a local prefix). No new dependency. This is the fourth part of 10e-3 (the later parts are in the Status block).

### What I found first

- The audit tool lists 20 texts in `versus/lobby.ts` (220 in 10 files before, 200 in 9 after). Reading the code found more, in three files: `versus/lobby.ts` (the type buttons USER / BOT / OFF, the card names HUMAN / CPU / EMPTY, KEYBOARD, MOUSE, TOUCH, SWIPE, the three notes about a controller, the five target strategies, the bot rows with CPU n, LEVEL, AUTO PPS, BOT PPS, AUTO, ON / OFF and the Reset tooltip, and the template of the extra arenas: six headings, five stat labels, B2B and 6 screen reader names); `ui/menus.ts` (`updateStatsCore` writes SCORE or ATTACK, LEVEL or APM and LINES above every station's score on each update, in the solo HUD and in every station of a match; neither the audit nor 10e-3b had listed them); `game/game.ts` (the countdown's `GO` on the banners; `3`, `2`, `1` are numbers and stay).
- `mpLobbySummary` ("2P · 1 HUMAN", the line for the Versus mode card) cannot be reached: `updateModeCards` only writes it for a card whose `data-mode` is `vsbot`, and no card has that id (the cards are endless, ultra, sprint, wide, practice, local, lan, online; `local` has no summary line). I checked the DOM in a browser. I deleted the function, its branch in `ui/settings.ts` and its key instead of translating dead text. (10e-2b-1 had counted it among the mode card texts.)
- `NO CONTROLLER AVAILABLE` cannot be reached either: a card always gets KEYBOARD (desktop) or TOUCH and SWIPE (phone). It is in the table (and the unit test) in case a later change makes the list empty.
- `setText` in `ui/menus.ts` remembers the last text it wrote and skips a write of the same text. The string table writes the same elements again at a language change (`applyStatic`), so after a change and back the cache would say SCORE while the element shows the table's text. The HUD labels now go through a small `setLabelText` that compares with what the element shows.
- `tPlain` takes markup out of a message and folds a line break into a space, so the controller note that holds `<br>` goes through `t` (HTML) instead. That mistake showed up first in my own unit test (a `<b>` in a hostile value disappeared before the escaping), which was fixed in the test, not the code.
- `lobby.ts`, `menus.ts` and `game.ts` are `@ts-nocheck`; I built after every import change, as noted in 10e-3c.

### What changed

- `i18n/locales/en.ts`: 30 new keys (669 in all). `stat.attack`; `target.random|attacker|least|most|lowest`; `vsLobby.typeUser|typeBot|typeOff`, `nameHuman|nameCpu|nameEmpty`, `keyboard|mouse|touch|swipe`, `noController|noFreeController|cpuControlled`, `cpuTitle` (`CPU {n}`), `botLevel|botAutoPps|botPps`; `a11y.playerRegion|playerHoldAndScore|playerHoldPiece|playerPlayfield|playerNextPieces|playerNextPiece` (`{n}` is the player, `{piece}` the piece); `countdown.go`. Reused: `common.auto`, `common.resetTip`, `hud.hold|score|next|ping|cpuLevel|b2b`, `stat.level|lines|time|pieces|pps|score|apm`, and `onOff` for ON / OFF.
- `versus/lobby-labels.ts` (new, type-checked): `slotTypeText`, `slotNameText`, `deviceLabelText`, `touchSwitchText`, `deviceNoteHtml`, `targetLabelText` (an id the page does not know, even `constructor`, reads as RANDOM), `botRowLabels`, `autoValueText`, `arenaNames`, `arenaHeadings`, and the three HUD label functions used by `ui/menus.ts`.
- `versus/lobby.ts`: every text above goes through the label module; `TARGET_LABEL` and `mpLobbySummary` are gone. `ui/menus.ts`: the HUD labels. `ui/settings.ts`: the dead branch and import are gone. `game/game.ts`: the two `GO` banners (the phase id `"GO"` stays an id).
- `tests/unit/lobby-text.test.ts` (11 tests): the English as the code wrote it, ids that exist on every object, escaping (a bot row, an arena name, a heading), every text changing in the pseudo language and coming back, the countdown, and a guard that the three files hold none of the old English and that `mpLobbySummary` is gone.
- `tests/harness/dump_lobby_text.py` (new): records 19 steps from the page's own DOM: the setup screen with two humans (keyboard and mouse) and two bots (one on AUTO PPS), the card that cannot get a controller and the same card after the note has gone, empty slots, a slot that becomes human again, AUTO PPS switched on and off, the target after each of five clicks, a switched rule, a phone's cards before and after TOUCH is switched, a four-player match in battle mode and in endless mode (the HUD labels of all four stations and everything the two extra arenas say, including the banner's GO) and the solo HUD.
- `tests/harness/check_i18n.py`: `lobby_text_values` (19 checks, same CI step); the docstring lists the new recorder.

### Rules I chose (the owner can change them)

- The words of a screen and of a match are written when the screen is drawn or the match is built; a language can only be changed in Options. The extra arenas are built at the start of each match, so they need no redraw.
- `GP1`, `GP2` and the player names (`P1`, `B2`, the tile letters) are names and stay; the key names are part of the "key names" part later.
- `vsLobby.keyboard|mouse|touch|swipe` are their own keys, not the Controls screen's tabs (TOUCH here is a switch for a player's on-screen buttons, and a language may need another word).
- The extra arenas use the same keys as the main HUD (`hud.*`, `stat.*`) for their headings and labels; their screen reader names are new keys with the player number as `{n}`.
- AUTO in the PPS stepper is `common.auto`, the same word as the toggles'.

### Checks

- Whole suite 878 passed, 34 skipped (867 before; 11 new). Typecheck clean; ESLint 0 errors, 77 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on a build of the 10e-3c code (single-file, real Chromium, 11 menu screens) and on this one: identical on all 11.
- `dump_lobby_text.py` on a build of the 10e-3c code and on this one: identical on all 19 steps (English). In the pseudo language every text changes (checked field by field; the only unchanged words were `GO` on the extra arenas' banners, which led to the countdown key) and the player names and numbers stay.
- `verify.py` fixtures, solo traces and the 4-player bot match on both builds (single-file and multi-file): identical to the goldens.
- Three deliberate breaks, made together: NO FREE CONTROLLER written in English again in `lobby.ts`, the HUD score label written in English again in `menus.ts`, the countdown GO written in English again in `game.ts`. The unit guard failed on each (3 tests) and the browser check failed on 6 of its 19 checks (the controller note, the battle and endless HUD labels, both arenas' banners, the solo HUD). The files were restored and the rebuilt page is byte-identical to the tested one.
- Regression, single file (PASS lines, no failure): `check_i18n` (whole run, 276), `check_a11y` (axe, 85, no findings), `check_dialogs` (47), `check_keyboard_nav` (57), `check_ui_smoke` (22), `check_settings_io` (56); multi-file: `check_offline_site` (19), `check_update_flow` (15 of 15).

### Not checked, and things to know

- Not run: `check_motion_setting`, `check_backend_pick`, `check_network_config`, `check_hidden_tab`, `check_perf_overlay`, `check_telemetry`, `check_bot_*`, `check_solo_lowfps`, the relay and server checks, the screenshot comparison (`verify.py --part screens`). CI will run them.
- The recording covers a desktop viewport for the cards and a phone viewport for TOUCH and SWIPE; gamepad buttons (`GP1`, `GP2`) were not recorded (no pad in the harness) but go through the same code as KEYBOARD and MOUSE and keep their names.
- A bot row's LEVEL and BOT PPS values are numbers and stay as they are (the numbers part).
- Still English after a language change: the online and LAN files (and the `LEFT` banner of `net/online-sync.ts`), `boot/18-screens.ts`, numbers and dates, key names, and the literal callers of `askConfirm`. The audit tool counts 200 texts in 9 files (`net/lan.ts` 71, `ui/screens.ts` 46 (mostly values the code rewrites), `boot/18-screens.ts` 36, `net/online-lobby.ts` 32, `boot/34-online-sync.ts` 7, `net/public-rooms.ts` 5, and three single hits that are not texts).
- No translator or native speaker has read any of the new English text; the keys were made from the existing words and were not reworded.

## Phase 10e-3c - the words of the replay screens (done)

Built in a chat of 29 and 30 Nov 2026 from the Phase 10e-3b zip. Delivered as `TetriZZ_phase10e3c.zip`. Node 26.13.1 (latest LTS, looked up live again before use: nodejs.org lists 26.13.0 as the LTS release, endoflife.date gives 26.13.1 as the newest of the 26 line; installed from the npm package `node` into a local prefix). No new dependency. This is the third part of 10e-3 (the later parts are in the Status block).

### What I found first

- The audit tool lists 13 texts in `replay/replay.ts`; reading the code found about 30 across two files. In `replay.ts`: the `SAVE REPLAY` label put back at the start of every round, `ROUND n` twice (the banner and the round choices), `replayTitle` (SINGLE, MULTIPLAYER, ONLINE, LOCAL, `nP`, `n BOT(S)` and the mode names), the card (`n ROUND(S)`, PLAY, three tooltips), the empty note, the full-list confirm with its SAVE and WATCH ONLY, the storage notice and the four file messages. In `ui/screens.ts` (the same screen's click handlers): `SAVED ✓`, a `REPLAY SAVED ✓` fallback that cannot show (the button always has its `.mm-label`), the delete confirm, the rename prompt and the name box's aria-label.
- `meta.modeName` is stored with every replay (English) and also names an exported file. So the title names a mode it knows by its id (`meta.mode`, or `meta.submode` for a match) and keeps the stored name only for an id the page does not know.
- `replay.ts` and `ui/screens.ts` are `@ts-nocheck`: I imported `replayTitleText` from the wrong module in `screens.ts`, typecheck said nothing, and the only sign was a build that failed with a misleading error (the single-file plugin could not find `index.html`). Found by applying the `replay.ts` changes one hunk at a time. When a nocheck file gains an import, build before trusting typecheck.
- Renaming a replay with a blank name stores the current title as its name, so that name is in the language active at that moment. It is a name the player accepted, so I left it.
- `check_i18n.py`'s INFO list ("visible text not from the table") opens each screen in English and then switches to the test language, so a list that the code draws when the screen opens (the replay cards, the scoreboard) still shows as English there. The recorders (`dump_*_text.py`) switch first and are the real check.

### What changed

- `i18n/locales/en.ts`: 24 new keys (639 in all). `replay.titleSingle`, `replay.titleMulti`, `replay.titleMultiBots` (the bots as a plural), `replay.online`, `replay.local`, `replay.modeBattle`, `replay.rounds` (plural), `replay.play`, `replay.rename|download|delete` (tooltips), `replay.empty` (`{button}` is the result screen's own SAVE REPLAY text), `replay.save`, `replay.watchOnly`, `replay.listFull`, `replay.storageFull`, `replay.exportFailed|noDecompress|invalidFile|parseFailed`, `replay.deleteConfirm`, `replay.renamePrompt`, `replay.nameLabel`, and `over.replaySaved`. Reused: `over.saveReplay`, `common.endless|ultra|sprint|fourWide|delete`, `modes.practice`, `round.label`.
- `replay/replay-labels.ts` (new, type-checked): `replayTitleText`, `replayModeName` (known id, then the stored name, then the old fallbacks; `Object.hasOwn` so an id such as `constructor` is not a mode), `replayRoundsText`, `replayEmptyHtml`, `replayListFullHtml`, `replayTipAttr`, `replayPlayHtml`, `replaySaveReplayLabel`, `replaySaveOkLabel`, `replayWatchOnlyLabel`, `replayDeleteOkLabel`, `replayDeleteConfirmHtml`, `replayRenamePromptHtml`, `replayNameLabelAttr`, `replayStorageFullText`, `replayProblemHtml`. All calls to `t` live here because `screens.ts` has a local `t` that hides the import.
- `replay/replay.ts`: every text above goes through the label module; `replayTitle` is replaced by `replayTitleText`; `ROUND n` uses `roundLabelText` from 10e-3b. `ui/screens.ts`: the same for its replay texts; the title is imported from `replay-labels`.
- `tests/unit/replay-text.test.ts` (14 tests): the English as the code wrote it, the fallbacks, ids that exist on every object, escaping (list-full name, tooltip, aria-label), every text changing in the pseudo language, and a guard that the two files hold none of the old English.
- `tests/harness/dump_replay_text.py` (new): records 16 steps: the empty list and a list of eight (real and made-up replays: single, multi, online, bots, three rounds, an unknown mode, a typed name, an old one without `submode`), the rename and delete windows, a failed export (`URL.createObjectURL` made to throw), the invalid, not-JSON and compressed-without-support files, the storage notice (the first write made to throw), the list-full window with a full list, WATCH ONLY and the ROUND choices and banner of a three-round replay, and the result screen's button before and after saving.
- `tests/harness/check_i18n.py`: `replay_text_values` (17 checks, same CI step); the docstring lists the new recorder.

### Rules I chose (the owner can change them)

- A replay's words are written when they appear; a language can only be changed in Options.
- The title is two whole messages (with and without bots), not parts glued with a separator, so a language can reorder it. Counts in titles are passed as strings; only the plural counts are numbers.
- `replay.save` (SAVE) is its own key for the replay windows; DELETE reuses `common.delete`.
- What a replay stores never depends on the language: `meta.modeName` and the exported file's name stay English.
- Numbers, the units in `fmtSize` and the dates are untouched (the numbers part).

### Checks

- Whole suite 867 passed, 34 skipped (853 before; 14 new). Typecheck clean; ESLint 0 errors, 77 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on a build of the 10e-3b code (single-file, real Chromium, 11 menu screens) and on this one: identical on all 11.
- `dump_replay_text.py` on a build of the 10e-3b code and on this one: identical on all 16 steps (English). In the pseudo language 14 steps change; the two that do not are counts (12 saved replays after WATCH ONLY, 1 after saving). Every title of a known mode, the rounds, PLAY, the tooltips, the three windows, the four file messages, the storage notice, the ROUND choices and banner and the result button change; the two typed names and the stored name of an unknown mode stay.
- `verify.py` fixtures, solo traces and the 4-player bot match on both builds (single-file and multi-file): identical to the goldens. (`--part` has to be repeated for each part.)
- Three deliberate breaks, made together in `replay.ts` and each caught by its own browser check: WATCH ONLY written in English again (the list-full window check), the ROUND choices written in English again (the ROUND choices check), the Rename tooltip written in English again (the tooltips check); the unit guard caught the first. The file was restored and the rebuilt page is byte-identical to the tested one.
- Regression, single file (PASS lines, no failure): `check_i18n` (whole run, 257), `check_a11y` (axe, 85, no findings), `check_dialogs` (47), `check_keyboard_nav` (57), `check_ui_smoke` (22), `check_settings_io` (56); multi-file: `check_offline_site` (19), `check_update_flow` (15 of 15).

### Not checked, and things to know

- `check_motion_setting` ("a reload restores both") failed once in four runs on this build and once in six on the 10e-3b build, with and without a longer wait, so it is timing noise in the check, not the page. It now prints the two values it saw, so the next failure says what the page showed. Everything else in it passed every time.
- Edge cases that read differently in English: a replay with 0 rounds now says "0 ROUNDS" (it said "0 ROUND"; only a hand-made file has no round); the `REPLAY SAVED ✓` fallback is gone (unreachable); a known mode is named by its id, so a foreign file whose stored name disagrees with its id shows the id's name; a match replay with no `submode` keeps its stored English name.
- Not moved: the byte units and decimals in `fmtSize`, the date and time formats of a card (the numbers part), and the file name of an export.
- Not run: `check_backend_pick`, `check_network_config`, `check_hidden_tab`, `check_perf_overlay`, `check_telemetry`, `check_bot_*`, `check_solo_lowfps`, the relay and server checks, the screenshot comparison (`verify.py --part screens`). CI will run them.
- Still English after a language change: `versus/lobby.ts`, the online and LAN files (and the `LEFT` banner of `net/online-sync.ts`), `boot/18-screens.ts`, numbers and dates, key names, and the literal callers of `askConfirm`.
- No translator or native speaker has read any of the new English text; the keys were made from the existing words and were not reworded.

## Phase 10e-3b - the words of a versus match (done)

Built in a chat of 29 Nov 2026 from the Phase 10e-3a zip. Delivered as `TetriZZ_phase10e3b.zip`. Node 26.13.1 (latest LTS, looked up live again before use: nodejs.org lists 26.13.0 as the LTS release (28 Oct 2026), endoflife.date and `npm view node versions` give 26.13.1 as the newest of the 26 line; installed from the npm package `node` into a local prefix). No new dependency. This is the second part of 10e-3 (the third and later parts are in the Status block).

### What I found first

- The audit tool lists one text in `versus/rounds.ts`; reading the code found about 60. `ROUND n` is written four times in `rounds.ts` (the banner at the start of a round in two paths, and the two HUD labels `vsRoundLbl` and `vsRoundLbl2`), twice more as the literal `ROUND 1` in `index.html` (the HUD labels; 10e-1 left them on purpose because code rewrites them) and twice in `replay/replay.ts` (not moved here). `ROUND WON`/`ROUND LOST`, `VICTORY`/`DEFEAT`, the title `{label} WINS`, the row names (` · YOU`, ` · HUMAN`, ` (LV n)`), the row tooltip, and 46 stat labels in `vsBriefStats` (12) and `vsDetailStats` (34).
- The ROUND banner of the _first_ round is not shown at all (the countdown 3, 2, 1, GO is); the first `ROUND n` banner a player sees is `ROUND 2`.
- `tPlain` takes markup out of a message (a translator's `<b>` would disappear), so the row tooltip, which goes into a quoted attribute, is `escapeHtml(tPlain(...))`.
- The replay recorder (`boot/35-replay.ts`) stores the banner text of every `stBanner` event as it was written, so a recording keeps its banner words in the language it was recorded in (same rule as 10e-3a's action names).

### What changed

- `i18n/locales/en.ts`: 21 new keys (615 in all). `round.label` (`ROUND {n}`), `round.won`, `round.lost`; `match.victory`, `match.defeat`, `match.winnerTitle` (`{name} WINS`), `match.nameYou` (`{name} · YOU`), `match.nameBot` (`{name} (LV {level})`), `match.nameHuman` (`{name} · HUMAN`), `match.rowTip`; and 11 new `stat.*` keys: `wins`, `score`, `atkSent`, `atkRecv`, `attackSent`, `attackReceived`, `apm`, `totalAttackSent`, `clearTime`, `finalScore`, `survivalTime`. Reused from earlier parts: `stat.level|lines|maxCombo|pieces|pps|time`.
- `versus/round-labels.ts` (new, type-checked): `roundLabelText`, `roundResultText`, `matchResultText`, `winnerTitleText`, `playerRowNameHtml` (kind `plain`, `you`, `human` or `bot`, with the bot's level), `playerRowTip`, `vsStatLabel` over a `VsStatId` union.
- `versus/rounds.ts`: every text above goes through it. The structure of the two stat tables is unchanged: only the labels moved, so the values and their formatting (`fmtTime`, `fmtTimeP`, `toLocaleString("en-US")`, the `—` placeholder) are exactly as before. The `escapeHtml` import is gone (the label module escapes the name).
- `index.html`: `#vsRoundLbl` and `#vsRoundLbl2` are marked `data-i18n="round.label"` with `data-i18n-args='{"n":1}'`.
- `testing/harness-hook.ts`: `__h.text.vs` (`roundEnd`, `matchEnd`, `setCum`, `setWins`, `setRound`, `elements`, `banners`), only present when the harness creates `window.__h`.
- `tests/unit/versus-text.test.ts` (7 tests): the English as the code wrote it, row names with escaping, the tooltip escaped for an attribute, every stat label, every text changing in the pseudo language and English coming back, and a guard that `rounds.ts` and `index.html` hold none of the old English.
- `tests/harness/dump_versus_text.py` (new): records 26 steps for all five versus modes (the start of round 1 with the banner log; the round end; the real next round with its `ROUND 2` banner; the HUD label; the match end with title, banners, nine stat boxes and the four rows; and the same after a click on the second row). It sets the numbers through the hook after the rounds ended, because a round adds its real elapsed time to them (the first recordings differed by a tenth of a second for that reason, not for any text).
- `tests/harness/check_i18n.py`: `versus_text_values` (15 checks, same CI step).

### Rules I chose (the owner can change them)

- A match's words are written when they appear; a language can only be changed in Options, never in a running match or on a result screen.
- The row names are whole messages with `{name}` (not a name plus a suffix), so a language can put the word before or after the name. The name is a name and is never translated; a bot's level is passed as a string.
- `stat.atkSent` (`ATK SENT`) and `stat.attackSent` (`ATTACK SENT`) are separate keys, as are `stat.score`/`stat.finalScore` and `stat.time`/`stat.clearTime`/`stat.survivalTime`: the short form on a row and the long form in a box can need different words.
- Numbers, the `—` placeholder and the `ms` unit are untouched (the numbers part).

### Checks

- Whole suite 853 passed, 34 skipped (846 before; 7 new). Typecheck clean; ESLint 0 errors, 77 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on a build of the 10e-3a code (single-file, real Chromium, 11 menu screens) and on this one: identical on all 11.
- `dump_versus_text.py` on a build of the 10e-3a code (with the hook added to it, nothing else) and on this one: identical on all 26 steps (English). In the pseudo language every banner, the HUD label, the title, the four row names and their tooltips, and every stat label of all five modes change; the names `P1`, `B2` and the numbers stay.
- `verify.py` fixtures, solo traces and the 4-player bot match on both builds (single-file and multi-file): identical to the goldens.
- Three deliberate breaks, made together in `rounds.ts` and each caught by its own check: VICTORY/DEFEAT written in English again (the pseudo title check), the row tooltip written in English again (the pseudo row check), the HUD label written in English again (the pseudo HUD check); the unit guard caught them too. The file was restored.
- Regression, single file: `check_i18n` (whole run, 242 checks), `check_a11y` (axe, including a 4-player match: no findings), `check_dialogs` (48), `check_keyboard_nav` (58), `check_ui_smoke` (23), `check_settings_io` (56), `check_motion_setting` (13); multi-file: `check_offline_site` (19), `check_update_flow` (15).

### Not checked, and things to know

- `check_motion_setting` failed once on this build ("a reload restores both", a 300 ms wait after a reload), then passed 13 of 13 on three more runs and on the 10e-3a build. Treated as timing noise; if it shows up in CI, widen that wait.
- The browser recording uses bots and a second local player. The names an online match writes (` · YOU` for the local player, nothing for the others) need an online match and are pinned by the unit test only.
- Not run: `check_backend_pick`, `check_network_config`, `check_hidden_tab`, `check_perf_overlay`, `check_telemetry`, `check_bot_*`, `check_solo_lowfps`, the relay and server checks, the screenshot comparison. CI will run them.
- Still English after a language change: `replay/replay.ts` (including its two `ROUND n` texts), `versus/lobby.ts`, the online and LAN files (and the `LEFT` banner of `net/online-sync.ts`), `boot/18-screens.ts`, numbers and dates, key names, and the literal callers of `askConfirm`. A replay recorded earlier keeps its banner words in the language of the recording.
- No translator or native speaker has read any of the new English text; the keys were made from the existing words and were not reworded.

## Phase 10e-3a - the words of a running game (done)

Built in a chat of 29 Nov 2026 from the Phase 10e-2b-2d zip. Delivered as `TetriZZ_phase10e3a.zip`. Node 26.13.1 (latest LTS, looked up live again: nodejs.org lists 26.13.0 'Lithium' as the LTS release (28 Oct 2026) and endoflife.date gives 26.13.1 (11 Nov 2026) as the newest of the 26 line; installed from the npm package `node` into a local prefix). No new dependency. 10e-3 was split: this is the first part (the game's own words); the other parts are in the Status block.

### What I found first

- The audit tool lists 14 texts in `game/game.ts`; reading the code found the real list, spread over five files. The words of a lock (`SINGLE`, `T-SPIN MINI SINGLE`, `TETRIS`) are built in one place, `calcLockLabel` (`versus/garbage.ts`), from `LINE_WORD` in `packages/core/src/pieces.ts` (English words inside the pure package). The line under the action name (`+800 · B2B ×2 · COMBO ×3`) was built in three places (`game/game.ts`, `versus/stations.ts`, `bot/bot-control.ts`), the chips by `updateChipsFor` (`render/render.ts`). `PERFECT CLEAR` was written in four places, and `stBanner` found it again by comparing the text and made a two-line form `PERFECT\nCLEAR` for the 4-wide board.
- The result screen's six stat labels (LEVEL, LINES, MAX COMBO, TIME, PIECES, PPS) already had keys from 10e-1; `game.ts` wrote them again at every game over (`versus/rounds.ts` overwrites them with its own labels), and so did the title (GAME OVER already had `over.title`) and the BEST line (`modes.best`, `modes.bestNone`, 10e-2b-1). The other texts there (CLEAR!, TIME'S UP!, NEW BEST, the two NO RECORDS lines) and the two windows asked by `goBack` (leave a room; leave Options with unsaved changes) had no keys.
- `tPlain` folds line breaks into spaces, so the two-line PERFECT CLEAR cannot be read with it.

### What changed

- `i18n/locales/en.ts`: 22 new keys in one block (594 in all). `clear.single|double|triple|tetris`, `clear.spin` (`{piece}-SPIN`), `clear.spinMini`, `clear.spinLines` (`{spin} {lines}`); `chip.b2b`, `chip.combo` (`{n}`; `hud.b2b` is the HUD label B2B and stays); `banner.perfectClear`, `banner.perfectClearTall`; `over.clear`, `over.timesUp`, `over.newBest`, `over.practiceNoRecords`, `over.versusNoRecords`; `confirm.leaveRoom`, `confirm.leave`; `options.unsaved`, `options.saveExit`, `options.discard`, `options.keepEditing`. Reused: `over.title`, `stat.*`, `modes.best`, `modes.bestNone`.
- `game/action-labels.ts` (new, type-checked): `clearWordText`, `spinLabelText`, `actionSubText`, `perfectClearText` and `ACTION_SEPARATOR` (the `·`, a symbol, not a message). The piece letter in a spin name is a name and is not translated.
- `versus/garbage.ts`: `calcLockLabel` uses them. `LINE_WORD` is removed from `packages/core` (nothing else used it).
- `game/game.ts`, `versus/stations.ts`, `bot/bot-control.ts`, `render/render.ts`: every text above goes through `tPlain` / `t`; the three copies of the action line are one call (`actionSubText`); `stBanner` compares with the table's PERFECT CLEAR instead of an English literal.
- `testing/harness-hook.ts`: `__h.text` (`setGame`, `setCells`, `lockLabel`), only present when the harness creates `window.__h`.
- `tests/unit/game-text.test.ts` (8 tests): the English as the code wrote it, spins and minis, four rows with a spin named as three (as before), the line under an action name, both forms of the banner, every new key changing in the pseudo language, and a guard that the five files hold none of the old English.
- `tests/harness/dump_game_text.py` (new): records 27 steps (the names of a lock for every row count, spin, mini and piece; a SINGLE that leaves an empty board (PERFECT CLEAR); a TETRIS with back-to-back and a combo, with the chips; the result screen of endless (new best, not best), ultra, sprint (cleared, cleared slower, not cleared) and practice; the leave-Options window) and compares two recordings. It sets the board and the piece through the hook, so the lock is the real one.
- `tests/harness/check_i18n.py`: `game_text_values` (16 checks, same CI step).

### Rules I chose (the owner can change them)

- A game's words are written when they appear (the action line, the banner, the result screen); a language can only be changed in Options, never in a running game or on a result screen.
- The counts in a chip (`×2`) are passed as strings, as before, so the English stays as it was.
- Four rows with a spin are named `TRIPLE`, as the code always did (a spin of four rows cannot happen in the rules; it was never fixed, and fixing it is a change of English).
- `LEAVE`, `SAVE & EXIT`, `DISCARD` and `KEEP EDITING` of the Options window are their own keys (`options.discard` is not `view.discard`): the same English word can need another word in another language.

### Checks

- Whole suite 846 passed, 34 skipped (838 before; 8 new). Typecheck clean; ESLint 0 errors, 77 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on the 10e-2b-2d build and on this one (single-file build, real Chromium, 11 menu screens): identical on all 11.
- `dump_game_text.py` on the 10e-2b-2d build (with the hook added to it, nothing else) and on this one: identical on all 27 steps (English). In the pseudo language every name, chip, banner, result label, BEST line and the three buttons and the message of the leave-Options window change, the numbers stay.
- `verify.py` fixtures, solo traces and the 4-player bot match on both builds: identical to the goldens (game code changed in the lock path, so these were run).
- Two deliberate breaks were each caught: the SAVE & EXIT button written in English again (the unit guard and the pseudo check of the window) and the PERFECT CLEAR banner of `versus/stations.ts` written in English again (the unit guard only, see below). The files were restored.
- Regression (single file): `check_a11y` (axe: no findings), `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, `check_settings_io`, `check_motion_setting`; multi-file: `check_offline_site`. See the result lines in the chat.

### Not checked, and things to know

- The versus path (`versus/stations.ts`, `bot/bot-control.ts`: PERFECT CLEAR and the action line of a station) is not in the browser recording; the unit tests and the guard cover it, and the verify traces prove the game did not change. A browser step for it needs a versus match with a prepared board.
- The leave-a-room window (`goBack` in an online lobby) is pinned by the unit test only; no browser step makes a room.
- Not run: `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks, `check_perf_overlay`, `check_telemetry`, the screenshot comparison. CI will run them.
- Still English after a language change: `versus/rounds.ts` (round banners, ROUND WON/LOST, VICTORY/DEFEAT, the versus result rows and tables), `replay/replay.ts`, `versus/lobby.ts`, the online and LAN files, `boot/18-screens.ts`, numbers and dates (the score on the result screen is still written `toLocaleString("en-US")`), key names, and the literal callers of `askConfirm`.
- No translator or native speaker has read any of the new English text; the keys were made from the existing words and were not reworded.

## Phase 10e-2b-2d - the text of the capture window (done)

Built in a chat of 28 Nov 2026 from the Phase 10e-2b-2c zip. Delivered as `TetriZZ_phase10e2b2d.zip`. Node 26.13.1 (latest LTS, looked up live: nodejs.org lists 26.13.0 'Lithium' as the LTS release (28 Oct 2026) and endoflife.date gives 26.13.1 (11 Nov 2026) as the newest of the 26 line; installed from the npm package `node` into a local prefix). No new dependency.

### What I found first

- `practice/capture.ts` (`// @ts-nocheck`) held 14 notes the player reads (written with `capNote(text, isError)`, which sets `textContent` and a red colour for errors), the detector's notes (`capReadBoard` returned one string, `note`, built from pieces with leading spaces), the preview's info line (`N blocks · C×R board · cell ≈ P px` plus the notes) and the note stored with a saved capture (`Captured from an image.`). The audit tool does not list the file at all (its patterns miss `capNote`), as with `fumen.ts`; the list above was found by reading the file.
- The shared-screen note names the CAPTURE FRAME button and says "3 seconds"; the saved-board note names the "Saved Boards" list. All three words already exist in the table or in a constant.
- `capNote("")` calls in `ui/screens.ts` and `boot/16-snapshot.ts` clear the note and hold no text. The names a captured board gets (`BOARD n`) come from `addBoardEntry`, done in 10e-2b-2c.

### What changed

- `i18n/locales/en.ts`: 20 new keys in one block (572 in all), group `capture.*`: `imageUnreadable`, `screenUnsupported`, `chooseWindow`, `screenCancelled`, `cameraUnavailable`, `freezeSoon` (placeholders `{seconds}` and `{button}`), `dragPlayfield`, `dragAnything`, `selectionTooSmall`, `needImage`, `needSelection`, `noBlocksInArea`, `nothingToSave`, `boardSaved` (`{n}` and `{library}`), `savedNote`, `info` (`{blocks}`, `{cols}`, `{rows}`, `{px}`) and four detector notes `noteNoBlocks`, `noteNarrower`, `noteClipped`, `noteGrey`.
- `practice/capture-labels.ts` (new, type-checked): `CAPTURE_NOTE` (the four detector notes as typed keys), `captureNotesText` and `captureInfoText`. The detector now returns `notes` (a list of keys) instead of `note` (text), so the info line is written in the language showing when it is drawn. `capReadBoard` is otherwise unchanged.
- `practice/capture.ts`: every text above goes through `tPlain`; `LIVE_FREEZE_MS` (3000) is one constant for the timer and the "3 seconds" in the note.
- `tests/unit/capture-text.test.ts` (7 tests): the English as the code wrote it, the info line with every combination of notes, the pseudo language changing each note inside the line and English coming back, every `capture.*` key changing in the pseudo language, the four note keys equal to the `capture.note*` keys of the table, and a guard that `capture.ts` holds none of the old English.
- `tests/harness/dump_capture.py` (new): records the capture window over 34 steps (no image, an unreadable file, screen capture unsupported, cancelled, waiting, running and frozen, retake, no selection, a selection too small, the info line for a full board, a short board (rows set below the stack), a narrow stack with the columns set wider, a grey-only board, an empty picture, an erase sweep and nothing to save, a save with what is stored, and a missing camera) and compares two recordings. It uses generated screenshots (Pillow) and a stubbed `navigator.mediaDevices`.
- `tests/harness/check_i18n.py`: `capture_values` (61 checks, same CI step); its docstring had literal `\n` sequences from earlier parts, now real line breaks.

### Rules I chose (the owner can change them)

- A note is written when it appears and is not written again at a language change: the capture window is a full overlay and the language can only be changed in Options. The info line is drawn from keys each time `capPrevDraw` runs.
- The detector's notes are sentences joined with one space (`NOTE_SEPARATOR` in `capture-labels.ts`, a constant, not a message), and the whole group is one fact of the info line, joined to the others with `FACT_SEPARATOR`. A language that writes sentences without spaces will need that constant looked at in 10e-4.
- As for the other saved boards, the note `Captured from an image.` is stored in the language of that moment and stays as stored.
- `{n} blocks` keeps its English as it was (also for 1); a plural form is a change of English the owner can ask for.

### Checks

- Whole suite 838 passed, 34 skipped (831 before; 7 new). Typecheck clean; ESLint 0 errors, 77 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on the 10e-2b-2c build and on this one (single-file build, real Chromium, 11 menu screens): identical on all 11. `dump_board_library.py`: identical on all 38 steps. `dump_capture.py`: identical on all 34 steps (English).
- `check_i18n.py` 209 checks, 0 failing (148 before; 61 new); the `[INFO]` count of visible texts not from the table over the 11 screens is unchanged (79).
- Three deliberate breaks were each caught by the right check and the file restored: a note written in English again (the pseudo check of that note and the unit guard), the stored note written in English again (the stored-data check and the unit guard), and one detector note left in English inside the info line (the pseudo check of the grey board; the unit test caught it too once it used all three notes, which I changed after this break).
- Regression on this build (single file): `check_a11y` (axe: no findings), `check_dialogs`, `check_keyboard_nav` (57), `check_ui_smoke`, `check_settings_io` and `check_motion_setting` pass; `verify.py --part fixtures` passes on both builds; `check_offline_site` passes on the multi-file build (19 checks).
- Screenshots: `screens.py` recorded the 10e-2b-2c build and this build in the same sandbox, one variant at a time, `compare_screens.py`: 76 shots, 0 failing, worst 0.0002%.

### Not checked, and things to know

- Not run: `verify.py` solo and vs traces (no game code was touched), `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks, `check_perf_overlay`, `check_telemetry`. CI will run them.
- The detector's own note `No blocks found in the selection.` (`capture.noteNoBlocks`) was not seen in a browser: none of the generated pictures reaches that path (an empty picture ends earlier, as `capture.noBlocksInArea`). The English and the key are pinned by the unit tests.
- A real screen share and a real camera were not used: the screen capture is a stubbed `getDisplayMedia` with a canvas stream, the camera case is a page with no camera input.
- The multi-file build prints Vite's `INEFFECTIVE_DYNAMIC_IMPORT` warning for `i18n/locales/en.ts` (imported both dynamically and statically). It comes from code of 10e-1; I did not check whether it was already printed before.
- Still English after a language change: the reset-touch-layout confirm in `ui/screens.ts` and everything in 10e-3 (the network, lobby, game and replay files, `boot/18-screens.ts`, `mpLobbySummary`, numbers and dates, key names).
- The audit tool does not list `capture.ts`, `fumen.ts` or `boardBagText`; its count (253 texts in 14 files) is a pointer, not the whole list. When 10e-3 starts, search the remaining files for English sentences by hand as well.
- No translator or native speaker has read any of the new English text; the keys were made from the existing words and were not reworded.

## Phase 10e-2b-2c - the text of the Board Library and the preset boards (done)

Built in a chat of 28 Nov 2026 from the Phase 10e-2b-2b zip. Delivered as `TetriZZ_phase10e2b2c.zip`. Node 26.13.1 (latest LTS, looked up live: nodejs.org lists 26.13.x as the LTS line and endoflife.date shows 26.13.1 as the newest 26.x (11 Nov 2026); the npm package `node` has 26.13.1; installed from that package into a local prefix, as before).

### The owner's decision

The open question of Phase 10e-2b-2b was answered with "do whatever is more professional": option (a), show a preset's name, note and category from the table, no stored data changed.

### What I found first

- There are **18** preset boards, not 22 (the earlier notes miscounted). They are in 6 categories and use 10 different notes (the four TSDs say the same thing, so do both perfect clears).
- `practice/board-library.ts` (`// @ts-nocheck`) held the preset data, the saved list with its tooltips, notes and meta line, the rename and delete confirms, the board viewer (title, size line, queue editor, unsaved-changes confirm), the export, import and save texts, and two default names. `boot/16-snapshot.ts` held the ADD PRESETS note, the empty board's name and note, the remove-all confirm and two notes. `boardBagText` (`practice/practice.ts`, used only by the list) wrote LEFTOVER / THEN / NEXT / HOLD. `practice/fumen.ts` (not on the plan; the audit tool does not list it) wrote 14 messages, the fumen import note and the name `FUMEN n`.
- A copy of a preset in the saved list is recognised by its stored English `name` (and by the `preset` flag); the saved list may also be read by older pages, so the stored `name`, `note` and `cat` stay English.

### What changed

- `practice/presets.ts` (new, type-checked): the 18 presets as data (`name`, `note`, `category`, `nameKey`, `noteKey`, `rows`, `queue`, `leftover`), `PRESET_CATEGORY_STORED` and `PRESET_CATEGORY_KEYS`, `presetGrid`, `presetTypes`, `presetByName`, `categoryOfStored`, `isPresetBoard` (moved from `board-library.ts`). The data was compared with the old array by a script: 0 differences. Its comment says that `name`, `note` and the stored category text are identities and never change.
- `practice/board-labels.ts` (new): `boardName`, `boardNote`, `boardCategory` (what the player reads) and `FACT_SEPARATOR`.
- `i18n/locales/en.ts`: 103 new keys in one block (552 in all): `boardPreset.*` (18 names), `boardPresetNote.*` (10), `boardPresetCat.*` (6), `library.*` (43), `view.*` (9), `fumen.*` (17). Counts that the English already wrote in singular and plural (`1 board`, `3 boards`) are plural messages; the rest keep the English as it was.
- `practice/board-library.ts`: every text goes through `t` / `tPlain`; the tooltips go through a small `tip()` that escapes; the meta line is a list of facts joined with `FACT_SEPARATOR`; a listener draws the list again at a language change, only if it has been drawn.
- `boot/16-snapshot.ts`, `practice/practice.ts` (`boardBagText`), `practice/fumen.ts`: texts from the table. The fumen import note is a lead message plus optional facts joined with `FACT_SEPARATOR`.
- `tests/unit/board-presets.test.ts` (13 tests): the 18 stored names are pinned; every row is 10 wide; `presetGrid`; `isPresetBoard`; English in the table equals the stored text; the pseudo language changes a preset copy and leaves a typed name and note alone; a guard that the four code files hold none of the old English.
- `tests/harness/dump_board_library.py` (new): records the Board Library's text over 38 steps (list, ADD PRESETS twice, notes, rename and delete and remove-all confirms, the viewer and its unsaved-changes confirm, an empty board, export and four imports, the fumen messages that need no network, a board saved from a running practice game, and the stored data after each) and compares two recordings.
- `tests/harness/check_i18n.py`: `board_library_values` (about 40 checks, same CI step).

### Rules I chose (the owner can change them)

- A saved board whose stored name still equals a preset's name is shown with the preset's name and note in the language showing now, also after its grid was edited. A name or note the player typed is shown as typed.
- The rename box and the viewer's name field start from the name shown, and a name is stored only when the player changed it, so opening and saving never turns a translated name into stored data.
- A name or note the page writes when a board is saved (`PRACTICE 3`, `NEW 10×20`, `BOARD 2`, `FUMEN 4`, `IMPORTED`) is written in the language of that moment and stays as stored.
- Presets that say the same thing share one note key, so there are 34 preset keys, not the 66 I first estimated.
- `{n} presets added` keeps its English as it was (also for 1); the plural form is a change of English the owner can ask for.
- `fumen.ts` is in this part because it is the Board Library's import and export. It throws its errors with the text of the moment, which is shown at once.

### Checks

- Whole suite 831 passed, 34 skipped (818 before; 13 new). Typecheck clean; ESLint 0 errors, 77 warnings (78 before); Prettier clean; both builds produced.
- `dump_ui_html.py` on the 10e-2b-2b build and on this one (single-file build, real Chromium, 11 menu screens): identical on all 11.
- `dump_board_library.py` on both builds, English: identical on all 38 steps, including the stored data after ADD PRESETS, a rename, a viewer save and a practice-game save.
- `check_i18n.py` (148 checks, 0 failing): in the pseudo language the presets' names, notes and categories, the list's tooltips and meta lines, the notes, all four confirms, the viewer and its queue editor, the unsaved-changes confirm, the export, import and fumen notes and the practice-game save change; typed names stay; the stored data is the same in both languages; a language change redraws an open list and English comes back exactly.
- Three deliberate breaks were each caught by the right check (a tooltip written back in English, the rename box showing the stored name, the listener removed); the file was restored.
- Regression on the new build (single file): `check_a11y` (axe: no findings), `check_dialogs`, `check_keyboard_nav` (57), `check_ui_smoke`, `check_settings_io` (56) and `check_motion_setting` (13) pass; `verify.py --part fixtures` passes on both builds; `check_offline_site` passes on the multi-file build.
- Screenshots: `screens.py` recorded the 10e-2b-2b build and this build in the same sandbox, `compare_screens.py`: 76 shots, 0 failing, worst 0.0001%. (The first recording of the old build's phone-dark variant produced no shots, a harness flake; it was recorded again.)
- `audit_i18n_text.py`: 271 texts in 16 files before, 253 in 14 now. The `[INFO]` count over the 11 menu screens is unchanged (79).

### Not checked, and things to know

- Not run: `verify.py` solo and vs traces (no game code was touched), `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks, `check_perf_overlay`, `check_telemetry`. CI will run them.
- The fumen messages for a successful import or export need the fumen library from the network or a chunk; the sandbox could not load it, so only the messages that need no library were run. Those two paths changed only in how their text is built (a lead plus facts joined with a separator); the unit test pins the pieces.
- Still English after a language change: `practice/capture.ts` (the next part), the reset-touch-layout confirm in `ui/screens.ts`, and everything listed in "Phase 10e-2b-2b".
- The audit tool does not list `practice/fumen.ts` or `boardBagText`; its count is a pointer, not the whole list. When 10e-3 starts, search the remaining files for English sentences by hand as well.
- No translator or native speaker has read any of the new English text; the keys were made from the existing words and were not reworded.

## Phase 10e-2b-2b - the text of the install window, the practice position and the touch buttons (done)

Built in a chat of 27 Nov 2026 from the Phase 10e-2b-2a zip. Delivered as `TetriZZ_phase10e2b2b.zip`. Node 26.13.1 (latest LTS, looked up live: nodejs.org lists 26.13.0 'Lithium' as the LTS release (28 Oct 2026) and the newest 26.x on npm is 26.13.1; installed from the npm package `node` into a local prefix). No new dependency. Part 10e-2b-2 was split again: this part is the five smaller files of the owner's list; `practice/board-library.ts` and `practice/capture.ts` (and the rest of `boot/16-snapshot.ts`) are the next part.

### What I found first

- `ui/install.ts` wrote the install window's text in three places (the browser's own prompt, iPhone, Android, desktop), and `boot/36-install.ts` wrote the prompt variant again when `beforeinstallprompt` arrived while the window was open. The window's markup carries `install.subtitle` and `install.button` for the prompt variant, so a language change would have put those two back over the manual variants.
- `practice/snapshot.ts` (the practice position taken from a replay) wrote the pick and view windows' text, the player names, the info line, two toasts, the saved board's name and note, the name of the temporary board, and the ON/OFF of five practice toggles. `snapLabel` removed " (BOT)" with a regular expression to get a name, which cannot work in another language.
- `boot/16-snapshot.ts` writes the snapshot's SAVED button and toast; the rest of that file is the Board Library's code and belongs to the next part.
- `input/touch.ts` wrote the touch buttons' names (aria-label), the words on text buttons (HOLD, SOFT, DROP, 180°), the editor's short labels, the empty message and the delete tooltip of the saved layouts.
- Four parameters named `t` in `practice/snapshot.ts` (the file has `// @ts-nocheck`) would have hidden the imported `t`; they are renamed (`type`, `k`, `el`), as the 10e-2b-2a lesson says.

### What changed

- `i18n/locales/en.ts`: 38 new keys in one block (449 in all). `install.gotIt`, `install.iosSubtitle`, `install.iosSteps`, `install.manualSubtitle`, `install.androidSteps`, `install.desktopSteps`; `snapshot.choose`, `.pickNote`, `.titleFor`, `.player`, `.withBot`, `.hold`, `.current`, `.next`, `.practiceNow`, `.info`, `.none`, `.pressPlay`, `.noBoardData`, `.boardName`, `.boardNote`, `.positionName`, `.saved`, `.savedToast`; `touch.ccw`, `.cw`, `.left`, `.right`, `.rotate180`, `.deletePreset`, `.noPresets`; `a11y.rotateCcw`, `.rotateCw`, `.touchHold`, `.softDrop`, `.moveLeft`, `.moveRight`, `.hardDrop`. Reused: `install.subtitle`, `install.button`, `snapshot.title`, `edit.saveBoard` (the view window's SAVE BOARD), `touch.hold`, `touch.softDrop`, `touch.hardDrop`, `common.on`, `common.off`.
- `ui/install.ts`: `fillInstallPop()` (new, exported) writes the window for the way this browser installs; `openInstallPop` calls it; an `onLocaleChange` listener calls it when the window is open. `boot/36-install.ts` calls it when the browser's own prompt arrives.
- `practice/snapshot.ts`: every text above goes through `t` and `tPlain`; `snapName(o, i)` returns the name without " (BOT)" and `snapLabel` adds the suffix through a message (the regular expression is gone); the info line is one message with placeholders; the practice toggles use `onOff`. A listener writes the practice-position window again if it is open when the language changes.
- `input/touch.ts`: the names come from two key tables (`TOUCH_ARIA_KEYS`, `TOUCH_SHORT_KEYS`); values that go into an attribute are escaped. A listener draws the bar again, and the editor and saved layouts only if they have been drawn.
- `boot/16-snapshot.ts`: the SAVED button and its toast come from the table.
- `tests/unit/option-labels.test.ts`: 2 new tests (the English of the new messages as the code wrote it before, and a guard that the five files hold none of that English any more).
- `tests/harness/check_i18n.py`: `install_snapshot_touch_values` (32 checks, same CI step).

### Rules I chose (the owner can change them)

- The default name of a touch layout stays `LAYOUT 1`, `LAYOUT 2` (as `SET n` for handling presets): a name the player types is cut to capitals, digits, space, `_` and `-`.
- A name or note that the page writes when something is saved (`REPLAY PLAYER 1`, `From a replay — hold and queue saved with it.`) is written in the language of that moment and stays as stored; it is the player's data from then on, and the player can rename it. The temporary board's name `REPLAY POSITION` is written when the position is taken.
- The size of a board stays written as `10×20` in code (a symbol, not a word).
- The toggles on the practice settings screen are written whenever that screen opens (as before), so they need no listener: the language can only be changed in Options.
- A part of the page that is drawn when a screen opens (the touch editor, the saved layouts) is drawn again at a language change only if it has been drawn; otherwise the change would fill hidden panels and the page's HTML would no longer come back to what it was.

### Checks

- Whole suite 818 passed, 34 skipped (816 before; 2 new). Typecheck clean; ESLint 0 errors, 78 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on the 10e-2b-2a build and on this one (single-file build, real Chromium, 11 menu screens): identical on all 11.
- `check_i18n.py` extended (32 checks): in the pseudo language the touch bar's names and words, the editor's names and labels, the delete tooltip and the empty message, the practice toggles (after the screen is opened again in place), the install window in all four variants (desktop, Android and iPhone by changing the browser's user agent, and the browser's own prompt by a synthetic `beforeinstallprompt`, each while open), the practice-position pick window and view window (a saved replay opened and sent to practice), their labels, buttons and info line all show changed text, and each reads as before after English is chosen again; the SAVED button and toast are checked in English. Three deliberate breaks were made and caught: the bar no longer redrawn on a language change (touch bar check), the iPhone steps written as English (iPhone window check), and PRACTICE NOW written as a literal (view window check). The first runs also found two faults of mine, fixed: a listener that drew the hidden touch editor, and a listener that called `refreshPractice` (it filled the practice steppers' values); both broke the existing check that pseudo and back leaves every screen's HTML unchanged.
- Regression on the new build (single file): `check_a11y` (axe: no findings), `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, `check_settings_io` and `check_motion_setting` pass; `verify.py --part fixtures` passes on both builds; `check_offline_site` passes on the multi-file build.
- Screenshots: `screens.py` recorded the 10e-2b-2a build and this build in the same sandbox, `compare_screens.py`: 76 shots, 0 failing, worst 0.0002%.
- `audit_i18n_text.py`: 308 texts in 20 files before, 271 in 16 files now. The `[INFO]` count of visible texts not from the table over the 11 menu screens is unchanged (79): these files' texts are not on those screens.

### Not checked, and things to know

- Not run on this build: `verify.py` solo and vs traces (no game code was touched), `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks, `check_perf_overlay`, `check_telemetry`. CI will run them.
- The install window was checked with a changed user agent and a synthetic `beforeinstallprompt`; no real iPhone, Android or installable-page run was made.
- `open_screen` in `dump_ui_html.py` reloads the page, which drops the pseudo language; a check that needs the test language to stay on has to move between screens in place (`check_i18n.py` does that for the practice screen).
- Still English after a language change: the rest of `boot/16-snapshot.ts` and `practice/board-library.ts` (notes, confirms, the 22 preset boards' names, notes and categories, the board list's tooltips), `practice/capture.ts`, the reset-touch-layout confirm in `ui/screens.ts`, and everything listed in the 10e-2b-1 and 10e-2b-2a sections that is not named above.
- No translator or native speaker has read any of the new English text; the new keys were made from the existing words and were not reworded.

### Open decision for the owner (before 10e-2b-2c; decided in 10e-2b-2c: option (a))

`practice/board-library.ts` holds 22 preset boards (TETRIS WELL, T-spin doubles and triples, perfect clears, 4-WIDE, garbage) with an English name, note and category each. They are copied into the player's saved list, and the list is refreshed from the presets when "ADD PRESETS" is used, so the stored text is English. Two ways: (a) show a preset's name, note and category from the table by the preset's id (the stored English is then only a fallback), which translates them and follows a language change; (b) keep the stored English as it is and translate only the words around it. I would do (a); it adds about 66 keys and changes no stored data. Say which, and I start 10e-2b-2c from the new zip.

## Phase 10e-2b-2a - the text of `ui/settings-io.ts` and `core/settings-file.ts` (done)

Built in a chat of 27 Nov 2026 from the Phase 10e-2b-1 zip. Delivered as `TetriZZ_phase10e2b2a.zip`. Node 26.13.1 (latest LTS, looked up live: nodejs.org lists 26.13.0 'Lithium' as the LTS release (28 Oct 2026) and endoflife.date gives 26.13.1 (11 Nov 2026) as the newest of the 26 line; installed from the npm package `node` into a local prefix). No new dependency. Part 10e-2b-2 was split again: this part is the file the owner's list began with and what it uses; the other files are 10e-2b-2b.

### What I found first

- `ui/settings-io.ts` wrote English in: the tooltip of a preset chip (`DAS 150 ms · ARR 30 ms · SDF ×4`) and of its delete button, five preset notes (applied, built-in name, list full, updated, saved), the group-reset note (built from a small label table plus a sentence), two export notes, two import notes, the import confirm (a sentence joined from pieces, with the file name and a joined list of group names escaped by hand, and a line about skipped entries), the delete confirm, and the button labels IMPORT, DELETE and OK. The chip labels of the four built-in presets (DEFAULT, RELAXED, FAST, INSTANT) are text too.
- `core/settings-file.ts` (pure) held English as well: the group names (`label`) and `settingsFileErrorText`.
- `ui/confirm.ts` had `"CANCEL"` (the default cancel label) and `"OK"` (`showGameAlert`) in code.

### What changed

- `i18n/locales/en.ts`: 35 new keys in one block (411 in all). `common.ok`, `common.delete`; `preset.default`, `preset.relaxed`, `preset.fast`, `preset.instant`; `handling.presetTip`, `handling.deleteTip`, `handling.applied`, `handling.builtIn`, `handling.full`, `handling.updated`, `handling.saved`, `handling.deleteConfirm`; `options.groupReset`; `settingsFile.exported`, `.exportedUnsaved`, `.imported`, `.importFailed`, `.importConfirm`, `.skipped`, `.listSeparator`, `.unreadable`, `.tooLarge`, `.notJson`, `.wrongFile`, `.newerVersion`, `.noSettings` and seven group names (`settingsFile.groupHandling` and so on). The group-reset note reuses the Options group titles (`options.handling`, `.audio`, `.effects`, `.display`, `.motion`); the import confirm's button reuses `options.import`.
- `core/settings-file.ts` stays free of language: `SETTINGS_GROUPS` entries carry `labelKey` (a key of the table, type-only import of `MessageKey`) instead of `label`; `groupsPresent` and the `groups` of a parsed file are keys; `settingsFileErrorText` is replaced by `settingsFileErrorKey`. The page turns keys into text.
- `ui/option-labels.ts`: `presetLabel(name)` (a built-in preset is translated; a preset the player saved shows the name it was saved under).
- `ui/settings-io.ts`: every text above goes through `t` and `tPlain`. Values go in as strings so the English stays as it was; the file name and the preset name are escaped by `t` (the hand-made `escapeHtml` calls for them are gone). No new locale listener: the one in `ui/settings.ts` already calls `refreshOpts()`, which draws the preset chips again.
- `ui/confirm.ts`: the default cancel label and the OK of `showGameAlert` come from `common.cancel` and `common.ok`.
- **A real fault found by the new browser check, and fixed:** `handleSettingsIoClick(t)` named its parameter `t` (the clicked element), which hid the imported `t`; the first version of the delete confirm called the element and threw. The file has `// @ts-nocheck`, so neither the typecheck nor the unit tests saw it. Parameter renamed `el`. Lesson: in an unchecked file, grep for a variable named `t` before importing `t`.

### Rules I chose (the owner can change them)

- A preset's stored name is its id. The four built-ins are shown through `preset.*`; a saved preset is shown as saved. The default name for an unnamed preset stays `SET 1`, `SET 2`: `sanitizePresetName` only keeps capitals, digits, space, `_` and `-`, so a name in another script would be cut to nothing. What presets are called in a language with another script is a decision for 10e-4.
- The separator between group names in the import confirm is a message (`settingsFile.listSeparator`, English `, `). It is read with `t`, because `tPlain` trims a message and would lose the space; a translator writes it as plain characters.
- As in 10e-2b-1: numbers go into messages as strings, and the English wording is kept even where it is not grammatical (`1 unknown entries in the file are ignored.`); a plural form is a change to the English text and is left for the owner to ask for.
- A confirm window that is open when the language changes is not written again (the move-a-key confirm of 10e-2b-1 is the exception, because Controls does it); nothing lets the player change the language while a modal window is open.

### Checks

- Whole suite 816 passed, 34 skipped (812 before; 4 new: the group names of the settings file, the built-in preset labels, and two guards in `tests/unit/option-labels.test.ts` that `ui/settings-io.ts`, `core/settings-file.ts` and `ui/confirm.ts` hold no English sentence or button label any more (comments are not read); the test of the failure wording now checks five distinct keys). Typecheck clean; ESLint 0 errors, 78 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on the 10e-2b-1 build and on this one (single-file build, real Chromium, 11 menu screens, preset chips included): identical on all 11.
- `check_i18n.py` extended with `settings_io_values` (24 checks, same CI step): the four built-in chips and their tooltips in English as they were; in the pseudo language the chip names and tooltips, the delete tooltip, the export note (also with unsaved changes), the notes after applying a preset and resetting a group, the delete confirm, the message for a file that is no settings file and the import confirm (a real file chosen through the file chooser, with an unknown entry in it) all change; a saved preset keeps its name; back in English every one reads as before; no script error. The first run failed 6 checks and found the shadowed `t`; a deliberate break (the English tooltip written back into `describePreset`) failed the tooltip check; both are restored and it passes. The `[INFO]` count of visible texts not from the table over the 11 screens fell from 83 to 79.
- Regression on the new build (single file): `check_a11y` (axe: no findings), `check_dialogs`, `check_keyboard_nav`, `check_ui_smoke`, `check_settings_io` (no failure) and `check_motion_setting` pass; `check_fixtures` passes on both builds; `check_offline_site` passes on the multi-file build.
- Screenshots: `screens.py` recorded the 10e-2b-1 build and this build in the same sandbox, `compare_screens.py`: 76 shots, 0 failing, worst 0.0002%.

### Not checked, and things to know

- Not run on this build: `verify.py` solo and vs traces (no game code was touched), `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks, `check_perf_overlay`, `check_telemetry`. CI will run them.
- Still English after a language change: every other caller of `askConfirm` and `showGameAlert` that passes a literal button label or message (the files of 10e-2b-2b and 10e-3), the notes other files pass to `showNote` and `showEditNote`, and everything listed in the 10e-2b-1 section that is not named above.
- `verify.py` takes the target first (`verify.py <build> --part fixtures`); with the arguments the other way round it reports a bare `[FAIL] fixtures:`.
- No translator or native speaker has read any of the new English text; the new keys were made from the existing words and were not reworded.

## Phase 10e-2b-1 - the text that `ui/settings.ts` writes while the page runs (done)

Built in a chat of 26 Nov 2026 from the Phase 10e-2a zip. Delivered as `TetriZZ_phase10e2b1.zip`. Node 26.13.1 (latest LTS, looked up live: nodejs.org lists 26.13.0 'Lithium' as the LTS release and endoflife.date gives 26.13.1 (11 Nov 2026) as the newest of the 26 line; the npm package `node` has `latest` pointing at a 27 alpha, so the version was pinned by hand and installed into a local prefix). No new dependency. Part 10e-2b was split again: this part is the one file the owner's list started with and the label tables it uses; the other files of 10e-2b are 10e-2b-2.

### What I found first

- `ui/settings.ts` writes text in these places: the `.tgl` values (ON, OFF, GRAY, COLOR, AUTO, the block shape, the block finish, the colour theme, the online backend, the four gesture choices), the zero of the FX and CLEAR FX steppers (OFF), the score rows (`n LINES`, `LV n · n LINES`, CLEAR, DNF) and their empty message, the mode cards (CUSTOM, BEST n, BEST -), the key-binding lists (action names, the prompts PRESS A KEY and the two others, the tooltips Remove, Cancel, Add binding, Reset) and the confirm window that asks to move a key (MOVE IT HERE, CANCEL and the sentence).
- Four of those texts came from tables in other files (`SHAPE_LABEL` and `FINISH_LABEL` in `core/config.ts`, `GESTURE_ACT_LABEL` in `game/state.ts`, the `label` of each action in `input/bindings.ts`); nothing but `ui/settings.ts` used them.
- `syncVsButtons` wrote "MAIN MENU" into the result screen's menu buttons every time it ran, although the markup already carries `menu.mainMenu` for them (10e-1). After a language change the next call would have put English back. The write is removed.
- The sentence of the move-a-key confirm was joined from pieces and the key name and action names went into `innerHTML` as they were. It is one message with placeholders now and the values are escaped.

### What changed

- `i18n/locales/en.ts`: 55 new keys in one block. Groups: `common.on`, `common.off`, `common.auto`; `value.*` (GRAY, COLOR); `backend.server`; `shape.*`, `finish.*`, `colorTheme.*`, `gesture.*`, `action.*` (one per stored choice or action id); `scores.lines`, `scores.levelLines`, `scores.sprintCleared`, `scores.sprintDnf`, `scores.empty`; `modes.custom`, `modes.best`, `modes.bestNone`; `controls.pressKey`, `controls.clickAnywhere`, `controls.pressPad`, `controls.remove`, `controls.cancelListen`, `controls.addBinding`, `controls.moveItHere`, `controls.conflict`. The reset tooltip reuses `common.resetTip`, the confirm's cancel reuses `common.cancel`.
- `ui/option-labels.ts` (new, type-checked): `onOff`, `shapeLabel`, `finishLabel`, `colorThemeLabel`, `gestureLabel`, `ghostLabel`, `motionLabel`, `backendLabel`. Each turns a stored choice into the text of the current language; an unknown choice falls back to its upper-case id (a dash for a gesture). Only the words of an online backend are translated; SUPABASE and MQTT are names and stay.
- `ui/settings.ts`: every text above is written through those functions or through `t` and `tPlain`. The binding lists carry `data-i18n-attr` marks for their tooltips and `renderBindLists` calls `applyStatic` on what it draws. One `onLocaleChange` listener at the end of the file writes it all again: `refreshOpts()` (steppers, volume, toggles, handling presets), `updateModeCards()`, the open score tab, `renderBindLists()`.
- `core/config.ts`, `game/state.ts` lose the three English tables; `input/bindings.ts` actions carry `labelKey` instead of `label`.
- `tests/harness/dump_ui_html.py`: the comparison ignores `tabindex="-1"`. `boot/35-replay.ts` sets it on every button once at start; a button that code draws again later (the handling presets, after any `refreshOpts`) does not have it, which is already so whenever Options is opened. The new listener redraws the presets, so a before-and-after comparison saw the difference. It is not a change for the player.
- `docs/TRANSLATING.md` has the two new rules (choices and their keys; numbers passed as strings).

### Rules I chose (the owner can change them)

- A stored value is never the text. `"rounded"` is stored, `shape.rounded` is looked up when it is shown.
- The count in a score row is passed to the message as a string. A number would be written the language's way (`1,234`), and the English page has to stay as it was (`1234`). `{n} LINES` keeps the old wording for one line too ("1 LINES"); a plural form is a change to the English text, so it is left for the owner to ask for. Which digits a language uses is decided with the other numbers in 10e-3.
- The row result CLEAR and DNF have their own keys (`scores.sprintCleared`, `scores.sprintDnf`); the CLEAR button of the Scoreboard is `scores.clear`. The same English word, a different meaning.
- `common.auto` and `library.auto` (the Board Library's AUTO) are two keys with the same English text, on purpose: a language may need two words.

### Checks

- Whole suite 812 passed, 34 skipped (805 before; 7 new in `tests/unit/option-labels.test.ts`: the English of every choice as the old tables had it, the fallbacks, the action keys, and that `ui/settings.ts` no longer holds the main-menu label or the English of a toggle or mode card). Typecheck clean; ESLint 0 errors, 78 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on the 10e-2a build and on this one (single-file build, real Chromium, 11 menu screens): identical on all 11.
- `check_i18n.py` extended (32 new checks, in the same CI step): in the pseudo language every toggle value (64 elements), the OFF of the steppers, the mode cards, the score rows of the Endless, Sprint and Ultra tabs (seeded scores, so CLEAR, DNF and both row forms are seen), the empty message, the action names and tooltips of the key list (48 and 160 elements), the listening prompt and the move-a-key confirm (opened with a real key press) show changed text, and each is as it was after English is chosen again. Two deliberate breaks were made and caught: the empty best score written as "BEST -" again (mode cards check failed) and `applyStatic` removed from `renderBindLists` (names and tooltips checks failed). The `[INFO]` count of visible texts not from the table over the 11 screens fell from 107 to 83.
- Regression on the new build (single file): `check_a11y` (axe: no findings), `check_keyboard_nav`, `check_dialogs`, `check_ui_smoke`, `check_settings_io` (56 checks), `check_motion_setting` (13) pass; `verify.py --part fixtures` passes on both builds; `check_offline_site` passes on the multi-file build (19 checks).
- Screenshots: `screens.py` recorded the 10e-2a build and this build in the same sandbox, `compare_screens.py`: 76 shots, 0 failing, worst 0.0001%.

### Not checked, and things to know

- Not run on this build: `verify.py` solo and vs traces (no game code was touched), `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks, `check_perf_overlay`, `check_telemetry`. CI will run them.
- Still English after a language change: the vs-bot mode card's text (`mpLobbySummary()` in `versus/lobby.ts`, 10e-3); the numbers of a best score and of a score row (`toLocaleString("en-US")`, 10e-3); the date of a score row (a fixed neutral format); the key names (SPACE, ESC, L-SHIFT, GP A, the arrows), which are technical names, to be decided in 10e-3 or 10e-4; every note and toast that other files pass to `showNote` and `showEditNote`; the handling preset tooltips and the delete tooltip (`ui/settings-io.ts`, 10e-2b-2); the Online lobby, the pop-up windows and all other files listed in the 10e-1 section.
- The listener calls `refreshOpts()`, which draws the handling presets again. It will need no change when `ui/settings-io.ts` moves its text in 10e-2b-2.
- A screenshot run started in the background is killed when the tool call that started it ends; run `screens.py` in the foreground, one `--variant` at a time (about 40 s each).
- No translator or native speaker has read any of the new English text; the new keys were made from the existing words and were not reworded.

## Phase 10e-2a - the text of the menu templates in `ui/screens.ts` (done)

Built in a chat of 26 Nov 2026 from the Phase 10e-1 zip. Delivered as `TetriZZ_phase10e2a.zip`. Node 26.13.1 (the 26.x line is LTS since 28 Oct 2026; looked up live: nodejs.org lists 26.13.0 as the LTS release and the newest 26.x on npm is 26.13.1; installed from the npm package `node` into a local prefix). No new dependency. Part 10e-2 was split again: this part is the nine static templates of one file; the code that writes text while the page runs is 10e-2b.

### What I found first

- `ui/screens.ts` has eleven one-line template constants (`OPTIONS_INNER`, `TOUCH_LEGEND`, `CONTROLS_INNER`, `REPLAYS_INNER`, `SCORES_INNER`, `MODES_INNER`, `MULTIPLAYER_INNER`, `VSM_GRID_HTML`, `MP_RULES_HTML`, `PRACTICE_INNER`, `VS_INNER`). Two of them only nest others (`${TOUCH_LEGEND}`, `${VSM_GRID_HTML}`, `${MP_RULES_HTML}`); all are static text, so they could be converted by a parser instead of by hand. 265 texts: 185 text nodes and 80 `title` / `placeholder` attributes.
- Some of that text is not a label but a starting value that code overwrites: the `.tgl` buttons (ON, OFF, ROUNDED, MATT, CLASSIC, GRAY, AUTO, the gesture names, RANDOM), the best score on a mode card (`.mc-best`, rewritten by `updateModeCards` in `ui/settings.ts`) and the picture-like marks (`.mc-glyph`, "PR", "4W"). A mark on those would put the template's text back at every language change, so they are left alone (see "Not done").

### What changed

- A codemod (scratch script, not kept; its rules are in this list) read each template with an HTML tokenizer and rewrote it the way 10e-1 rewrote `index.html`: an element whose only content is text gets `data-i18n="key"` and starts empty; a `title`, `aria-label` or `placeholder` becomes `data-i18n-attr="title:key"`; the five group titles that share a box with a RESET button (`Handling<button>`) get the text in a bare `<span data-i18n="key"></span>`. `wireUI` calls `applyStatic(el)` after each of the nine `el.innerHTML = ...` lines, so the screens are filled at start and again on a language change.
- `i18n/locales/en.ts`: 184 new keys in 10 blocks. Key rules: `<screen>.<words of the text>` (`options.ghostPiece`); the tooltip of a labelled row is the label's key plus `Tip` (`options.ghostPieceTip`); a bar title is `<screen>.title`; a group title ends in `Title`; a mode card's description is the name's key plus `Desc`; a text that is a button's label and appears on more than one screen is `common.*` (`common.saveCurrent`, `common.resetAll`, `common.endless`, `common.fourWide`, `common.resetTip`); `‹ BACK` reuses `common.back`. Names are made from the English words, so they are readable but not meaningful; a translator reads the value.
- `ui/a11y.ts`: `ownText` also reads a bare marked `<span>`. Found by the HTML comparison below: the group reset buttons were named "Reset" instead of "Reset Handling", because the group title's text now sits in a span and the name was built from direct text nodes only.
- `tests/unit/i18n-keys.test.ts` now also reads the marks written in code templates (outside `i18n/`), so a missing or unused key in a template fails. `tests/unit/i18n-templates.test.ts` (new, 4 tests) reads the templates of `ui/screens.ts` and fails when a visible text or a tooltip is written into one again (it fails on the 10e-1 version of the file; checked). The three kinds of element that code rewrites are its only exceptions.

### Checks

- Whole suite 805 passed, 34 skipped (801 before; 4 new). Typecheck clean; ESLint 0 errors, 78 warnings (as before); Prettier clean; both builds produced.
- `dump_ui_html.py` on the 10e-1 build and on this one (single-file build, real Chromium, 11 menu screens): identical on all 11, after the `ownText` fix. Before it, all 11 differed in one place (the group reset names), so the comparison does see a change of this size.
- `check_i18n.py` passes (pseudo language changes every marked element, back to English leaves the HTML unchanged, right-to-left, unknown language refused). The `[INFO]` count of visible texts not from the table over the 11 screens fell from 238 lines to 107; what is left there is the code-driven values, the lobbies and the other files of 10e-2b and 10e-3.
- Regression on the new build: `check_a11y` (axe: no findings), `check_keyboard_nav`, `check_dialogs`, `check_settings_io`, `check_motion_setting`, `check_ui_smoke` pass (single file); `verify.py --part fixtures` passes on both builds; `check_offline_site` passes on the multi-file build.
- Screenshots: `verify.py --part screens` fails in this sandbox on the known font gap (the golden shots are from another machine), so `screens.py` recorded the 10e-1 build and this build in the same sandbox and `compare_screens.py` compared them: 76 shots, 0 failing, worst 0.0002%.

### Not done, and things to know

- Not run on this build: `verify.py` solo and vs traces (no game code was touched), `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks, `check_perf_overlay`, `check_telemetry`. CI will run them.
- Still English after a language change: the `.tgl` values and every other value that code writes (10e-2b starts with `ui/settings.ts`), the best score on the mode cards, the Online lobby screen (its template is in `boot/18-screens.ts`, part 10e-3), and all other templates and messages listed in the 10e-1 section.
- The `common.*` keys join texts that look the same on different screens. If a language needs a different word on one of them, split the key then (a new key and a new `data-i18n`).
- The `title` tooltips are read by `showTip` at the moment a row is tapped, so a language change reaches them with no extra code. A name that `ui/a11y.ts` wrote itself is rewritten by its observer after a language change (the observer sees the new text); a name written by hand, or a `data-i18n-attr="aria-label:..."`, is refilled by `applyStatic`.
- No translator or native speaker has read any of the new English text; the new keys were generated from the existing words and were not reworded.

## Phase 10e-1 - string table: the rules, the runtime, the English table, the text of `index.html` (done)

Built in a chat of 26 Nov 2026 from the Phase 10d zip. Delivered as `TetriZZ_phase10e1.zip`. Node 26.13.1 (latest LTS, looked up live: the 26.x line is LTS and the newest 26.x on npm is 26.13.1; installed from the npm package `node` into a local prefix). No new dependency. Phase 10e is too big for one chat (about 550 texts in 22 source files), so it is split: 10e-1 is the foundation and `index.html`; 10e-2 and 10e-3 move the rest; 10e-4 is the language picker, Persian and right-to-left.

### What I found first

- `index.html` has about 106 distinct visible texts and 49 attribute texts (`aria-label`, `title`, `placeholder`); they became 137 keys. The rest of the text is built in TypeScript templates: `tests/harness/audit_i18n_text.py --files` counts 550 texts in 22 files (`ui/screens.ts` 277, `net/lan.ts` 71, `boot/18-screens.ts` 36, `net/online-lobby.ts` 32, `ui/install.ts` 22, `versus/lobby.ts` 20, `practice/board-library.ts` 17, `game/game.ts` 14, `replay/replay.ts` 13, `ui/settings.ts` 12, `practice/snapshot.ts` 9, then smaller ones). The count is a pointer: a hit can be a technical string, and a sentence built from pieces counts once per piece.
- Three elements of `index.html` are relabelled by code while the page runs: the lobby button ("VERSUS SETTINGS" in the markup, always "BACK TO LOBBY" once `syncVsButtons` ran), the Board Library presets button ("LOAD PRESETS" in the markup, "ADD PRESETS" after `boot/16-snapshot.ts`) and the sound button's tooltip ("Mute" or "Unmute"). A language change would have reset them, so they are fixed at the source (below). The pseudo-language round trip in `check_i18n.py` found them.

### What changed

- `core/i18n.ts` (new, pure): `formatMessage` (`{name}` escaped, `{!name}` as it is, `{n, plural, one {# line} other {# lines}}` by the language's `Intl.PluralRules`, `=0` exact matches, a mark with no value left as written), `escapeText`, `plainTemplate`, `placeholderNames`, `tagsOf`, `messageProblems` (tags only from `b i br span kbd`, no scripting, same placeholders and tags as the English source), `chooseLocale` (saved choice, then the browser's list, full tag before language, else English) and `pseudoMessage`.
- `i18n/index.ts` (new): `t`, `tPlain`, `formatNumber`, `availableLocales`, `setLocale`, `initLocale`, `onLocaleChange`, `applyStatic` and `useMessagesForTest`. English is bundled; other languages are the files of `i18n/locales/*.ts`, found by `import.meta.glob`, loaded when chosen, missing keys fall back to English. `i18n/boot.ts` is imported first by `main.ts` and fills the marked text before any other module runs. Storage key `tetris_lang` (in `STORAGE_KEYS`).
- `i18n/locales/en.ts` (new): the source table, 137 keys, `as const`, so a key is a type (`MessageKey`).
- `index.html`: every visible text and every `aria-label`, `title` and `placeholder` is now `data-i18n="key"` (content), `data-i18n-words="key"` (a label that wraps between words, as the old `<span class="w">` pairs did), `data-i18n-attr="aria-label:key;title:key"` and `data-i18n-args='{"n":1}'` (the numbered "Next piece n" names). The text itself is no longer in the file. Text that sat next to an icon (CONTINUE GAME, INSTALL APP, RESUME, PRACTICE SETTINGS, BACK TO GAME, the board viewer's mouse hint) is in an empty `<span data-i18n>` that the table fills. Left alone on purpose: the brand `TetriZZ`, `ROUND 1` and `BEST 0` (set by code, moved with `rounds.ts` and `game.ts`) and the three default texts of the confirm window (always overwritten when it opens).
- The three relabelled elements: the pause and result lobby buttons carry the key `menu.backToLobby` in the markup and `syncVsButtons` only shows or hides them; the presets button carries `library.addPresets` and `boot/16-snapshot.ts` no longer writes its text; the sound tooltip is set by `ui/mute-title.ts` (`syncMuteTitle`, also run again on every language change) from the three places that set it before (`game.ts`, `settings-io.ts`, `boot/35-replay.ts`), with the keys `a11y.mute` and `a11y.unmute`.
- `testing/harness-hook.ts`: `__h.i18n` (`pseudo`, `use`, `reset`, `set`, `available`, `locale`, `keys`).
- Tools: `tests/harness/dump_ui_html.py` (records the page's HTML on the 11 menu screens and compares two recordings, ignoring the table's marker attributes, the bare wrapper spans, attribute order and whitespace at element edges), `tests/harness/check_i18n.py` (new, in `ci.yml` after the accessibility check) and `tests/harness/audit_i18n_text.py` (the work list). `docs/TRANSLATING.md` (new) tells a translator and a programmer how it works; the README lists it.
- Tests: `tests/unit/i18n.test.ts` (23: the rules, plus every language file in the folder: tag, only English keys, safe and consistent messages) and `tests/unit/i18n-keys.test.ts` (4: a key used but missing from English fails, a key nothing uses fails, key shape, no empty message).

### Rules I chose (the owner can change them)

- The English text lives only in `en.ts`; the HTML holds keys, not a copy. Before the script runs the marked elements are empty (the page is nothing without its script anyway). The alternative (English kept in the HTML and checked against the table by a test) was rejected as two sources of truth.
- A key is `group.name`, the group naming the region (`menu`, `pause`, `over`, `library`, `view`, `queue`, `edit`, `hud`, `stat`, `touch`, `a11y`, ...). Words that look the same but mean different things get different keys (`queue.hold` is the label, `touch.hold` the touch button), so a language can translate them differently.
- Inline markup in a message is limited to `b i br span kbd`; the tests enforce it, so a language file can never carry a link or a script.
- Text that code changes while the page runs must go through `t` and be set again in an `onLocaleChange` listener (`ui/mute-title.ts` is the model). `docs/TRANSLATING.md` says so.
- Part 10e-2: `ui/screens.ts` (277), `ui/settings.ts`, `ui/settings-io.ts`, `ui/install.ts` + `boot/36-install.ts`, `practice/snapshot.ts` + `boot/16-snapshot.ts`, `practice/board-library.ts`, `practice/capture.ts`, `input/touch.ts`. Part 10e-3: `net/lan.ts`, `net/online-lobby.ts`, `net/public-rooms.ts`, `boot/18-screens.ts`, `boot/34-online-sync.ts`, `versus/lobby.ts`, `versus/rounds.ts`, `game/game.ts`, `replay/replay.ts`, `render/render.ts`, and every `toLocaleString`/`Intl` use (numbers should follow the language; they are fixed to the default now). Part 10e-4: the language picker row in Options (shown when there is more than one language), Persian, and right-to-left layout. Persian is a long job (a translation of every key plus mirrored layout on every screen), so it waits until the table is complete, as the 10a plan said.

### Checks

- Whole suite 801 passed, 34 skipped (774 before; 27 new). Typecheck clean; ESLint 0 errors, 78 warnings (as before; none in the new files); Prettier clean; both builds produced.
- `dump_ui_html.py`: the HTML of all 11 menu screens (default state, single-file build, real Chromium) is identical before and after, apart from the table's own marks. Two recordings of the old build are identical to each other, so the comparison is not noise. Screenshots: `screens.py` on the 10d build and the new build in the same sandbox, `compare_screens.py` over all 76 shots (4 layouts): 0 failing, worst difference 0.0002%.
- New `check_i18n.py` (single-file build): 136 text, 3 word and 47 attribute marks are filled in; in the `pseudo` language every one shows changed text; pseudo and back leaves every screen's HTML unchanged; a right-to-left language sets `dir` and `lang` and English sets them back; an unknown language is refused. With a throwaway second language file (`zz.ts`, removed again) it also passed: the file is found by name, loads, sets `lang` and `dir`, is stored, is the start language after a reload, and English can be chosen again with the page as it was. `[INFO]` lists the visible text still not from the table on each screen (238 lines over the 11 screens, repeats included).
- Regression on the new build: `check_a11y` (0 findings), `check_dialogs`, `check_keyboard_nav`, `check_settings_io`, `check_motion_setting`, `check_ui_smoke` pass; `check_offline_site` passes on the multi-file build. `check_perf_overlay` was started with a 90 s limit and cut off; it had no failure before the cut and was not rerun to the end.

### Not checked, and things to know

- Not run again on this build: `verify.py` fixtures, solo and vs traces, `check_update_flow`, `check_backend_pick`, `check_network_config`, the relay and server checks. Nothing in 10e-1 touches the engine, the network or the service worker, but they were not run here. CI will.
- The new CI step is unproven until CI runs.
- Only the text of `index.html` and the three relabelled elements are in the table. A language chosen now would change the pause, result, Board Library and main-menu buttons and the screen-reader names, and leave the templated screens (Options, controls, scores, lobbies, install dialog, toasts, confirm texts) in English. There is no language picker yet and no second language file; the language comes from `tetris_lang` or the browser's list, and with only English present it is always English.
- The pseudo-language check sees the default state of each screen. Text that only appears in other states (match banners, toasts, confirm texts, lobby lists) is counted by the audit, not by the check.
- With the throwaway language the multi-file build made no separate chunk for it (the bundler merged it into `index-*.js`), so every language file will ship in the main script. That is fine for a few languages; decide when the third arrives. A saved non-English language shows English for the moment its file takes to load; test that against the real first paint when Persian arrives.
- Numbers are still written the default way everywhere; `formatNumber` exists but nothing but tests uses it yet.
- No translator or native speaker has read anything; there is no second language yet.

## Phase 10d - accessibility: roles and names, announcements, focus return (done)

Built in a chat of 25 Nov 2026 from the Phase 10c zip. Delivered as `TetriZZ_phase10d.zip`. Node 26.13.1 (latest LTS, looked up live again: the newest 26.x on npm is 26.13.1; installed from the npm package `node` into a local prefix). New dev dependency `axe-core` 4.14.1 (the latest on npm, looked up live; it is used by the browser check only and never ships).

### What I found first

axe-core run on all 11 menu screens (real Chromium, single-file build) before any change. Per screen: the Options volume slider had no name (critical); two unlabelled `<aside>` landmarks; content outside any landmark (the dialogs counted as landmarks once they had a role, so this fell away with the roles); and on every screen `meta-viewport` and some `color-contrast`. Reading the code found what axe cannot see: the main overlays are `inert` while closed (`hideAllOverlays`), but the install dialog was only faded out, so it stayed readable and focusable; the toast was never announced; steppers read as "minus", "plus" and on/off buttons as "ON"; the menus blur a button right after it is handled, so no code could know what had opened a window. Later scans found more: no `h1` (and then a skipped heading level), canvases and piece-chooser buttons without names, and the unlabelled 3rd and 4th versus arenas.

### What changed

- `index.html`: every window and menu overlay has a dialog role and a name (`ovStart`, `ovPause`, `ovOnlinePause`, `ovOver`, `ovCapture`, `ovBoardView`, `ovSnap`, `pieceModal` are `dialog` with `aria-modal`; `cfModal` is an `alertdialog` named by its text; `installPop` is a `dialog` without `aria-modal`, named by its title and described by its text, and starts `inert`). The four `<aside>` landmarks, `#vsHud`, `#vsHud2` and `#botArena` have names. A hidden `<h1>`; the ten panel `<h3>` carry `aria-level="2"` so no CSS changed. The canvases have `role="img"` and names. `#goText` and `#dropZone` are `aria-hidden`. The replay seek bar has a name. Two hidden live regions (`#srPolite`, `#srAlert`) are in the markup from the start, because a region that appears together with its text is often not read.
- `core/a11y-names.ts` (new, pure): `cleanLabel`, `stepperName` ("Decrease DAS"), `cycleName` ("LABEL: VALUE"), `groupResetName`, `shouldReturnFocus` (five facts, all must hold) and `resultAnnouncement`. `tests/unit/a11y-names.test.ts`: 19 tests.
- `ui/a11y.ts` (new) and `boot/40-a11y.ts`: one `MutationObserver` over the menus and windows. It names the controls the templates leave unnamed (it writes `aria-label` and `data-a11y-name` only, never text, classes or `hidden`, so it cannot trigger itself and cannot change what is drawn; a name written by hand is never replaced), sets `aria-pressed` on the one-of-several buttons (`.ctrl-tab`, `.mp-type-btn`, `.mp-dev-btn`, `.replay-speed`), announces the pause menu, the result screen (title, score, best, lines, time) and the install offer, and gives the focus back to the control that opened a window (see the rules below).
- `ui/announce.ts` (new): `announce(message, urgent)`. The region is emptied and refilled 60 ms later, so the same sentence is read again. `ui/toast.ts` now announces its message and hides its drawn copy from readers.
- `ui/install.ts`: the install dialog is `inert` while closed. `practice/practice.ts`: piece-chooser buttons are named ("T piece"). `versus/lobby.ts`: the template of the extra arenas has the names, the heading levels and a region label. Names on the text fields of the rename, room-password and LAN-code boxes.
- `styles/29-a11y.css` (new): `.sr-only`.
- `tests/harness/check_a11y.py` (new, in `ci.yml` after the keyboard check; the regression job now also runs `setup-node` and `npm ci --ignore-scripts`, because the check injects axe-core from `node_modules` and that job had no Node packages).

### Rules I chose (the owner can change them)

- On/off and cycling buttons are named "LABEL: VALUE" (for example "GHOST PIECE: ON") and the name follows the value. A name without the visible text ("GHOST PIECE" with `aria-pressed`) fails WCAG 2.5.3 (Label in Name) and axe reported it, so I did not use that.
- Windows still do not take the focus when they open (the 10c-1 rule); the pause menu, the result screen and the install offer are announced instead. The confirm window already moves the focus to its OK button.
- Focus returns to the opener only for the confirm window, the piece chooser and the three Board Library windows, and only when the opener is still in the page, reachable, inside a menu or window (never a game control) and the focus is lost. The opener is the last click within 800 ms (the menus blur buttons after handling them), else the focused control. Reason for the menu condition: after a pause or a game a focused button would take the next Space or Enter.
- The main menu is not announced when it opens (it opens at every quit and would talk too often); in-game banners and action lines ("TETRIS", "B2B") are not announced.
- `meta-viewport` (pinch zoom is forbidden) is set aside in the check by name: the touch controls and swipes own the gestures. WCAG 1.4.4 asks for zoom; this is the owner's call. `color-contrast` is counted and printed as `[INFO]` but does not fail the check (15 reports over the 11 screens and the windows: the BACK buttons, small muted texts, the version label); changing it means changing the palette, which is also the owner's call.

### Checks

- Whole suite 774 passed, 34 skipped (755 before; 19 new). Typecheck clean; ESLint 0 errors, 78 warnings (as before; none in the new files); Prettier clean.
- New `check_a11y.py` (real Chromium, real time, single-file build, 85 checks): every window has a dialog role and a name and a closed one is unreadable and unreachable; axe-core reports nothing (apart from the two rules above) on the 11 menu screens, the confirm window, the pause menu, the result screen, the install offer, a 4-player versus match, the Board Library, the board viewer and the piece chooser; every stepper button has a name with context, group resets are named after their group, toggle names hold the visible text and follow a click, the volume slider is named; the toast is announced once, its drawn copy is hidden, and the same message is announced again; "Paused", the result line and the install offer are announced; closing the confirm window with Escape or with CANCEL puts the focus back on CLEAR.
- Regression on the new build: `verify.py` fixtures, solo traces and the 4-player bot match identical to the goldens on both builds (single-file and multi-file); `check_dialogs` 47, `check_keyboard_nav` 57, `check_settings_io` 56, `check_ui_smoke`, `check_update_flow` 15 of 15, `check_motion_setting` and `check_perf_overlay`, all passing.
- Screenshots: 28 of 76 differ, the same 28 shots with the same percentages as the untouched 10c build built in the same sandbox (one shot differed in the fourth decimal in one full run and not in two reruns: run-to-run noise).

### Not checked, and things to know

- No real screen reader (NVDA, VoiceOver, TalkBack) was used, and only Chromium was run. axe-core checks rules, not whether the result is pleasant to listen to; the announcement texts and the amount of talking are for a screen-reader user to judge.
- No new focus trap was written. The Tab handling of 10c-1 keeps Tab inside the open menu screen or window, and `aria-modal` tells a screen reader to ignore the rest; `check_a11y.py` does not test Tab itself.
- The install dialog has no `aria-modal` because it does not take the focus. The snapshot window (`ovSnap`) and the extra versus arenas are covered by axe (the arenas) or by the role and name check only; their names are not read one by one. The arena names assume that `k` in `mpArenaTemplate` is the 0-based station index ("Player 3" and "Player 4" for `k` 2 and 3).
- Still pointer-only (10c-2): painting cells in the board editor, the crop selection, the replay seek bar by keyboard cursor; the editable numbers in Options (`.val.editable`) are clicked to type into and are not focusable. The canvases are named but a blind player cannot play the game from them.
- The new `check_a11y.py` runs on the single-file build only (the `__h` hook), and its CI step (with `npm ci --ignore-scripts` in the regression job) is unproven until CI runs. `check_update_flow`, `check_backend_pick`, `check_network_config`, `check_offline_site`, `check_telemetry`, `check_hidden_tab`, `check_deploy`, `check_server_room` and `check_bot_*` were not all run (only `check_update_flow`, `check_motion_setting` and `check_perf_overlay` of those that could be touched).

## Phase 10c-1 - keyboard and gamepad reach every menu screen and window (done)

Built in a chat of 25 Nov 2026 from the Phase 10b zip. Delivered as `TetriZZ_phase10c.zip`. Node 26.13.1 (latest LTS: nodejs.org's release table lists 26 as LTS and the newest 26.x on npm is 26.13.1, both looked up live; the sandbox has Node 22, so 26.13.1 was installed from the npm package `node` into a local prefix, as in 10b).

### What I found first

An audit script (real Chromium, real key presses) listed which controls on each menu screen the arrow keys could not reach. Only Options had gaps: the preset-name field and the volume slider (`kbNavDir` only knew `button` elements). The windows that sit apart from the menu overlay had no arrow-key, d-pad or Escape handling at all (the install dialog, the piece chooser) or only Escape (the three Board Library screens, in capture-phase listeners in `boot/14` and `boot/16`).

### What changed

- `core/focus-geometry.ts` (new, pure, strict types): `pickNeighbour` chooses the control to move to from the boxes of all controls: a candidate must lie beyond the current control's edge in that direction (with 4 px of tolerance), and the nearest wins, with a control off to the side costing more than a farther one straight ahead (the gap between the boxes' edges, not the distance between centres: a wide toggle under a narrow "+" button is below it). `stepIndex` is the old next/previous with wrap-around; `nudgeValue` is one slider step (ten with Shift) kept on the step grid.
- `ui/focus-layers.ts` (new, `@ts-nocheck` like its neighbours): `activeLayer()` names the window on top (`pieceModal`, `installPop`, `ovSnap`, `ovBoardView`, `ovCapture`, in that order; the confirm window keeps its own keys and is above all of them). `navigate(root, dir)` moves the focus inside a window or a menu screen; Left and Right on a slider or a drop-down change its value instead. `navigateLinear` is Tab and Shift+Tab. `activateFocus` presses the focused control (a text field is entered instead). `layerBack` closes a window the way its own Escape does (the install dialog: a click on its backdrop, so it counts as "not now" for a day; the piece chooser: `handleBack`; the Board Library screens: an Escape key event that their own listeners answer). `layerKey` and `fieldKey` are the two entry points for the keyboard handler.
- `ui/menus.ts`: `kbNavDir` is now one call to `navigate` on the active screen, so every screen moves by direction (it was by direction only on the two mode-card screens and by next/previous elsewhere). `kbNav` and `modeCardsIn` in `game/game.ts` had no other callers and are deleted.
- `boot/27-keyboard.ts`: text fields and sliders go to `fieldKey` first (Up and Down leave them, Left and Right move a slider, Escape leaves a text field and a second Escape goes back); a window on top gets `layerKey` before the menu and game branches (and key repeat for held arrows); Tab in a menu moves inside the open screen.
- `input/gamepad.ts`: a window on top counts as "in the UI"; the d-pad and left stick move inside it, A presses the focused control, B closes it.
- `styles/28-focus.css` (new, imported last): a 2 px outline in the accent colour on `.kb-focus` (set by the arrow keys and the d-pad) and on `:focus-visible` (Tab; the browser shows it only for keyboard use).
- `tests/harness/check_keyboard_nav.py` (new, in `ci.yml` after the dialogs check) and `tests/unit/focus-geometry.test.ts` (14 tests, one per case that went wrong while I built it: the wide toggle, the field under the preset buttons, ties).

### Rules I chose (the owner can change them)

- Nothing takes the focus on its own when a window opens: the first arrow press lands on the default control (the primary button, else the first one that is not BACK). The install dialog opens a moment after a game ends, and an automatic focus would let a retry press land on INSTALL APP.
- Enter or Space presses only a control that the arrows have focused. With no focus mark in the install dialog, Enter keeps its old meaning (retry), which closes the dialog as "not now".
- Escape in a text field leaves the field; the next Escape goes back (on Options with changes it asks first, as before).

### Checks

- Whole suite 755 passed, 34 skipped (741 before; 14 new). Typecheck clean (the core package has `noUncheckedIndexedAccess`, which the first version of the geometry file broke; fixed). ESLint 0 errors, 78 warnings (as in 10b; none in the new files); Prettier clean.
- New `check_keyboard_nav.py` (real Chromium, real time, single-file build, 43 checks): every control on the 11 menu screens (main, single player, practice, multiplayer, versus setup, LAN, online lobby, Options, Controls, scores, replays) is reachable by arrow keys, by walking all four arrows from every control; the slider moves with Left, Right and Shift+Right and Up/Down leave it; the name field takes typing, Down leaves it, Escape leaves it and a second Escape goes back (here: asks about the changes); the install dialog, the capture screen, a saved board in the viewer, the piece chooser (opened from the hold slot in edit mode), the pause menu and the result screen show the focus mark after an arrow key and close or resume on Escape; the mark is an outline for arrow keys and for Tab, and Tab stays inside the open screen; with a fake gamepad the d-pad moves the mark, A presses, B goes back, the d-pad moves a slider, and B closes the install dialog and the capture screen.
- Regression: `verify.py` fixtures, solo traces and the 4-player bot match identical to the goldens (single-file build); `check_ui_smoke` 22, `check_dialogs` 47, `check_settings_io` 56, `check_motion_setting` 13, `check_perf_overlay` 9, all passing.
- Screenshots (`verify.py --part screens`): 28 of 76 differ, seven per variant, the same count as the 10b build in the same sandbox (I did not rebuild 10b to compare the percentages).

### Not checked, and things to know

- Not run: `check_update_flow`, `check_backend_pick`, `check_network_config`, `check_offline_site`, `check_telemetry`, `check_hidden_tab`, `check_deploy`, `check_server_room`, `check_bot_*` (this phase does not touch what they cover), Firefox and Safari (only Chromium), the phone viewport, a real gamepad (the check uses a fake one that sets `navigator.getGamepads`), and CI for the new step.
- The new check runs on the single-file build only, like the other UI checks: the `__h` test hook is not in the multi-file build, so `check_dialogs.py` fails there in the same way (`selectMode is not defined`).
- The snapshot window (`ovSnap`) shares all the code of the other two Board Library windows but is not driven by its own check.
- Still pointer-only (10c-2, the owner decides): painting cells in the board editor, the crop selection on the capture screen, the replay seek bar. They are not a matter of moving the focus; they need a keyboard cursor, so I left them.
- The toast and the dialogs still have no roles or live regions (10d).
- The arrows now move by direction on every screen. Where nothing lies in a direction, they fall back to the old next/previous order, so no control became unreachable; the first move after a click or a screen change lands on the default control.

## Phase 10b - shared toast and confirm, replay-list-full confirm, install dialog after a finished game (done)

Built in a chat of 24 Nov 2026 from the Phase 10a zip. Delivered as `TetriZZ_phase10b.zip`. Node 26.13.1 (latest LTS, looked up live; the sandbox has Node 22, so 26.13.1 was installed from the npm package `node` into a local prefix and put first on `PATH`) for every command.

### What changed

- `ui/toast.ts` (new): the one toast. It came out of `practice/board-library.ts`; the inline styles became a `.tz-toast` class (same values as before: I compared them with the old string) and the element keeps the id `tzToast`, which `check_update_flow.py` reads. Importers (`boot/16-snapshot.ts`, `boot/38-update.ts`, `practice/snapshot.ts`, `practice/board-library.ts`) take it from `ui/toast`.
- `ui/confirm.ts` (new, `@ts-nocheck` like its neighbours, with an exported `ConfirmOptions` type): `askConfirm`, `showGameAlert`, `closeCf`, `cfIsOpen`, `cfButtons`, `cfNav` moved out of `ui/settings.ts` unchanged. Twelve files import them from the new place. `confirmPending` stayed in `settings.ts` (it belongs to the bindings screen).
- `styles/27-dialogs.css` (new, imported last in `main.css`): the `.cf-*` rules moved here from `17-touch-controls.css`, plus `.tz-toast`.
- The four native `alert()` calls in `net/lan.ts` (no QR library, no camera, no QR code in an image, image not readable) now use `showGameAlert`, so no native dialog is left in the page.
- Replay list full: `replay/replay.ts` has `MAX_SAVED_REPLAYS` (12, was a bare number), `replayThatSaveWouldDrop()` and `saveReplayAsking(data, {onDone, onSkip, skipLabel})`. When 12 replays are saved, saving a 13th asks first and names the oldest (`The replay list is full (12 saved). Saving this one deletes the oldest: NAME.`); before this the oldest was dropped without a word. Both callers use it: the SAVE REPLAY button (CANCEL keeps all, the button stays SAVE) and opening a replay from a file (decline button reads WATCH ONLY and still plays it). If storage is full and a further replay has to go, a toast says so.
- Install dialog: the rules are in `core/install-prompt.ts` (new, pure, typed: `shouldOfferInstall`, `parseDismissedUntil`, `dismissedUntilAfter` and the three wait lengths, 1, 7 and 30 days, unchanged). `boot/36-install.ts` no longer opens it 1.2 s after load. It listens for `gameOver` and `vsMatchEnd` and, 2.6 s later (the result screen opens at 1.5 s), opens the dialog only if the result screen is the only overlay open, no confirm window is open, no text field has focus, the app is not installed, the player is not in an online or LAN room, spectating or in an auto-joined room, and the saved wait has passed. A new game or match (`startCountdown`, `vsStartMatch`) cancels a waiting offer and closes one that is open, saving the one-day "not now". Any finished game counts: solo, practice, local versus.
- The harness hook (`testing/harness-hook.ts`) has `__h.toast(message)` for the new check.
- `CHANGELOG.md` has the player-facing entry; `ci.yml` runs the new check after the settings check.

### The rule used for "a confirm on every destructive action" (the owner can change it)

Audited by reading every `storage.remove`, `splice` and delete/clear/reset/quit/leave/kick handler. Asked first (already, before 10b): deleting a board, REMOVE ALL boards, DISCARD board edits, clearing scores, deleting a replay, deleting a handling or touch preset, resetting Versus settings, the touch layout, a device's bindings, importing a settings file, quitting or restarting from a paused game, leaving a room, stopping a watch, kicking a player, RESET ALL in Practice. Added in 10b: saving into a full replay list. Not asked, on purpose: staged Options changes and the per-group RESET (shown at once, kept only by SAVE, undone by leaving and discarding); the small reset on one setting; the reset of one key-binding row (`rstrow`, saved at once but one row, re-bound in a second); CLEAR of a draft queue in the board editor (nothing is kept until saved); starting a new game while a CONTINUE session exists (CONTINUE is on the menu beside it, so it is a visible choice). Each of the last three is a one-line `askConfirm` if the owner wants it.

### Checks

- Whole suite 741 passed, 34 skipped (732 before; 9 new in `tests/unit/install-prompt.test.ts`). Typecheck clean; ESLint 0 errors, 78 warnings (as in 10a; `apps/web/src` alone has 74); Prettier clean on the files I touched; both builds produced.
- New `tests/harness/check_dialogs.py` (real Chromium, real time, single-file build, 47 checks, in `ci.yml`): no install dialog at load; none before the result screen has had its moment; offered over the result screen after a finished game; closing it saves about a day and a second game does not bring it back; a quick retry cancels the offer and saves nothing; a new game closes an open offer and saves a day; CLEAR on the scoreboard asks, CANCEL and Escape keep the scores, OK clears; deleting a replay asks, CANCEL keeps it, Enter on OK deletes it; MAIN MENU and RESTART from a paused game ask and CANCEL keeps the game paused, OK leaves; with 12 saved replays SAVE REPLAY asks and names the oldest, CANCEL keeps all twelve, SAVE drops only the oldest and adds the new one and the button shows SAVED; the toast shows, is fixed, never takes a click, a second message replaces the first, and it fades after about 3 s; no page or console error in any part. Run against the untouched 10a build it fails at its first install check, so it tests the change.
- Regression on the new code: `verify.py` fixtures, solo traces and the 4-player bot match identical to the goldens (single-file build); `check_ui_smoke` 22, `check_settings_io` 56, `check_motion_setting` 13 (single file); `check_update_flow` 15, `check_backend_pick` 25, `check_network_config` 7, `check_offline_site` 19, `check_relay_handshake` 6, `check_relay_room` 6, `check_relay_leave` 17, `check_relay_join_errors` 12 (multi-file build).
- Screenshots (`verify.py --part screens`): 28 of 76 differ, the same 28 as the untouched 10a build built in the same sandbox, with the same percentages (three shots differ by 0.0001 to 0.0002 points between the two builds, which is noise). I looked at the toast at 1280x720: same pill as before, centred above the bottom row.

### Not checked, and things to know

- Not run: `check_telemetry`, `check_hidden_tab`, `check_perf_overlay`, `check_front_door`, `check_deploy`, `check_server_room`, `check_bot_*` (this phase does not touch what they cover), Firefox and Safari (only Chromium), the phone viewport for the new check, and CI for the new step.
- The replay-from-file path with a full list is not driven by a browser check (it needs a file chooser and a replay file); it shares `saveReplayAsking` with the button, which is checked. The four LAN messages are not driven either (they need the LAN screens); they are a plain substitution of the call.
- (Done in 10c-1: the install dialog now takes the arrow keys, Escape and the gamepad.) The install dialog was pointer-only here. A keyboard player who presses retry while it is open closes it (counted as "not now"), so it cannot stay on top of a running game.
- The toast has no `aria-live` yet (10d).
- The offer needs the browser's `beforeinstallprompt` to arrive before it opens to show the one-tap INSTALL APP; otherwise it shows the manual steps, as before. After a game there is more time for the event than there was 1.2 s after load.
- `isLanMode` stays true after a LAN session until the player leaves it; if that flag were ever left set, the install offer would stay away. I did not find a path that leaves it set.

## Phase 10a - handling presets, section reset, settings file (done)

Built in a chat of 23 Nov 2026 from the Phase 9b zip, as the first part of Phase 10 in `docs/PLAN.md`. Delivered as `TetriZZ_phase10a.zip`. Node 26.13.1 (latest LTS, looked up live) for every command.

### What changed

- `core/handling-presets.ts` (new, pure, typed): the rules for presets. A preset is a name plus DAS, ARR and SDF; SDF is stored as the factor and `null` means instant (Infinity does not survive JSON, and a factor stays right if the option list changes). `normalizeHandling` clamps DAS to 50-300 and ARR to 0-100 and rejects an SDF the game does not offer. `parseUserPresets` drops anything invalid, built-in names, repeated names and entries past 12. Names are cleaned the way the touch layout presets are (capitals, digits, space, `_`, `-`, 14 characters). Built-ins (names reserved, no delete button): DEFAULT 150/30/x4 (the game's own `DEFAULTS`), RELAXED 190/60/x3, FAST 110/10/x6, INSTANT 90/0/instant. The last three are my choice of values and can be changed in `BUILTIN_HANDLING_PRESETS`.
- `core/settings-file.ts` (new, pure, typed): the file EXPORT writes and IMPORT reads: `{ app: "TetriZZ", kind: "settings", version: 1, exported, settings: { key: "raw saved string" } }`. `SETTINGS_FILE_KEYS` is an allowlist (7 groups, listed in `SETTINGS_GROUPS`): handling and presets, audio, effects and display (including the theme), motion, the online server pick, controls (`tetris_bindings`, mouse, mouse steer), touch controls (buttons, swipe, sensitivity, gestures, layout, layout presets). Not in it: boards, replays, scores, practice, session, the player key `tetris_pkey`, the player name, telemetry, schema, last room, mode, and `tetris_bindings_ver` (nothing writes it any more). `parseSettingsFile` never throws: it refuses a file over 256 KB, text that is not JSON, another app or kind, a bad version, a newer version, and a file with no allowed setting in it; inside a good file it drops keys outside the allowlist and values that are not text or are over 64 KB, and counts them.
- `ui/settings-io.ts` (new, `@ts-nocheck` like its neighbours): connects the two to the page. Preset chips (`.hp-list`, same look as the touch layout presets, the marked one has a border), SAVE CURRENT, DELETE with the confirm window, `resetGroup`, `exportSettings`, `importSettings` (the file input is made on first use; the confirm window names the file and the groups it replaces; after confirming it writes the allowed keys, then runs the same loaders the page runs at start: `loadSettings`, `loadBindings`, touch order and presets, handling presets, the theme, then redraws and takes a new Options snapshot so the import is not left as an unsaved change). `handleSettingsIoClick` is called from the click handler in `ui/screens.ts` with one line.
- `ui/screens.ts`: the Options markup has a RESET button in the title of Handling, Audio, Effects, Display and Motion, the preset block under SDF, and a "Settings file" group (EXPORT, IMPORT) at the end; the Enter key in the preset name saves.
- `ui/settings.ts`: `updateVolUI` is exported; `refreshOpts` ends by redrawing the preset chips, so the marked preset follows the steppers. `boot/35-replay.ts` loads the saved presets after `loadSettings`. `core/storage.ts` has the new key `tetris_handling_presets`. Two CSS files got the new classes (`hp-*` share the rules of `tp-*`; `.grp-reset`; `.hp-chip.active`).
- Behaviour on purpose: a preset and RESET are like every other Options change (shown at once, kept only by SAVE, undone by leaving and discarding); presets themselves are saved at once (like the touch layout presets); IMPORT writes at once, after asking, and only the keys the file has (a file with only handling leaves everything else alone); EXPORT writes what is saved, and says so when there are unsaved changes.

### Checked

- Whole suite 732 passed, 34 skipped (705 before; 27 new in `handling-presets.test.ts` and `settings-file.test.ts`; the first reads `SDF_OPTS` and `DEFAULTS` from the text of `config.ts` because importing it pulls in the page). Typecheck clean; ESLint 0 errors, 78 warnings as before (none in the new files); Prettier clean; both builds produced.
- New `tests/harness/check_settings_io.py` (real Chromium, real time, 56 checks, added to `ci.yml` after the UI smoke step): the four chips and no delete button on them; applying FAST changes DAS, ARR and SDF and stores nothing until SAVE; the marked preset follows the steppers; SAVE CURRENT cleans the name, stores the list, refuses a built-in name, names an empty one `SET 1`; DELETE asks first; a damaged saved list is ignored; RESET on Handling, Display and Audio; EXPORT file content and name (no key outside the allowlist, no player key, scores, replays or name); IMPORT asks first, CANCEL changes nothing, a good file is applied (values, volume, theme, marked preset), the player key, scores and mode are untouched, five kinds of bad file are refused with one OK button and change nothing, a file made by EXPORT loads into a fresh page, and a fresh page started from the resulting storage shows the values. No page errors.
- Regression: `verify.py` fixtures, solo traces and the 4-player bot match on the single-file build identical to the goldens; `check_ui_smoke` 22 passes; `check_backend_pick` 25 passes (multi-file build); `check_motion_setting` passes.
- Screenshots (`verify.py --part screens`, single-file build): 28 of 76 differ from the goldens here. The untouched Phase 9b build also has 24 that differ in this sandbox (the same ones, same percentages); the four more are `menu-options` (desktop and phone, dark and light: 8.2 % and 25 %), which is the new rows. I looked at the Options screen at 1280x720 and 390x844.

### Not checked, and things to know

- Not run: the other harness checks that the page code of this phase does not touch (`check_telemetry`, `check_hidden_tab`, `check_perf_overlay`, `check_front_door`, `check_deploy`, the relay and server checks), the multi-file build with the new check, and Safari and Firefox (only Chromium). CI has not run the new step.
- A browser reload right after a write can lose local storage on a busy machine (seen with four copies of the check running at once; the values were missing from storage, not from the page). `check_motion_setting.py`, written earlier, has one such check ("a reload restores both") that failed once for this reason in this chat and passed on three reruns. The new check does not reload; it starts a fresh page from the storage the old one ended with. If CI shows that motion check failing alone, rerun it before looking at the page.
- Ghost opacity is not in the Options snapshot (`snapOpts`) and never was, so leaving Options and discarding does not undo it, and RESET on Display changes it with the same limit. I tried adding it and reverted: `check_fixtures` compares the snapshot string with the v1.2.0 page's.
- The settings file includes the controls and the touch layout, so importing a friend's file replaces yours; the confirm window lists the groups. There is no choice of groups yet.

### Plan for the rest of Phase 10 (agreed with the owner, 23 Nov 2026)

- **10b (done, see "Phase 10b")** one shared toast and confirm in `ui/` (the toast lives in `practice/board-library.ts` now), a confirm on every destructive action, first-run onboarding (the install dialog after the first finished game instead of over the main menu).
- **10c-1 (done, see "Phase 10c-1")** keyboard and gamepad reach every menu screen and window, with a visible focus mark. **10c-2 (open, owner to decide)** the parts that are pointer-only by nature: painting cells in the board editor, the crop selection on the capture screen, the replay seek bar; each needs a keyboard design (a cursor), not just focus movement.
- **10d (done, see "Phase 10d")** accessibility: dialog roles and focus trap, labels, live regions for toasts (a quick count found 12 `aria-label`, no `aria-live`, one `role`, no `<label>` in `index.html`).
- **10e** string table: all UI text out of `index.html` and the templates into one table, English first, built so that another language is one added file (the owner wants contributors to be able to add languages); locale-aware numbers (they are fixed to en-US now). **Persian is wanted as the second language if it is not a long job; if it is, it is postponed after the table exists.** Persian is right to left, so it also needs layout work (mirrored rows, `dir`, fonts), which is the part to size before promising it.

## Phase 9b - update flow, persistent storage, iPhone install hint (done)

Built in a chat of 23 Nov 2026 from `docs/PLAN.md` section 10. Delivered as `TetriZZ_phase9b.zip`. Node 26.13.1 (latest LTS, looked up live) for every command.

### What changed

- `public/sw.js` (rewritten, same three build-filled declarations `VERSION`, `APP_SHELL`, `NEVER_CACHE`): `install` downloads every file of the build into `tetrizz-<version>-<id>` with `cache: "reload"` (so an HTTP cache of 10 minutes cannot hand it last build's files) and discards the whole cache if any file fails. No `skipWaiting` at install: the worker waits and takes over only on a `SKIP_WAITING` message. `activate` deletes every other `tetrizz-*` cache and claims. Every same-origin GET is answered from the worker's own cache only (never `caches.match` across builds), a miss goes to the network and nothing is stored at run time. A navigation to the scope root or `index.html` is answered from the cache first; any other navigation goes to the network.
- `vite.config.ts`: the cache name's id now hashes the file list, the contents of `index.html`, `manifest.json` and the icons, and the worker's own source (before it was the file list only, so a change to `index.html` alone would not have reached installed copies).
- `core/update-flow.ts` (new, pure, unit-tested; browser objects injected): phases idle, checking, downloading, ready, applying. `check(reason)` calls `registration.update()` on launch and on a version refusal always, and on foreground or reconnect at most once a minute. A finished download polls every second; after two calm polls it shows "Updating TetriZZ…", waits 0.9 s, re-checks that the page is still calm, posts `SKIP_WAITING`, and reloads on `controllerchange`. If the takeover does not come within 5 s it goes back to waiting. A tab that sees `controllerchange` it did not ask for (another tab applied the update) reloads at its next calm moment. The first worker taking control of a page that had none is not an update, but every later change of control is (a bug found by the browser check: the first version ignored them for the rest of that session). A tab that reloaded for an update in the last 30 s does not do it again (reload-loop guard, `sessionStorage` key `tetris_update_at`).
- `boot/38-update.ts` (new): registers `sw.js` with `updateViaCache: "none"` (moved from `36-install.ts`), defines "calm": `game.state` is `menu`, not editing, no online room or leave in progress, no automatic join, no key being bound, the only visible `.overlay` is `#ovStart`, no `.cf-modal` open, and no input, textarea, select or editable element has focus. It listens for `visibilitychange`, `online` and the new event `updateCheckWanted`, which `net/online-lobby.ts` emits when a room refuses the page by version (its message now says the page looks for a newer version and reloads by itself). The notice is the existing `toast`.
- `core/persistent-storage.ts` and `boot/39-persistent-storage.ts` (new): ten seconds after load, `navigator.storage.persist()` unless `persisted()` is already true; the attempt time is stored first (`tetris_persist_try`, added to `STORAGE_KEYS`) and a refusal is not retried for 14 days (a stored time in the future counts as old).
- `ui/install.ts`: the iPhone text now says Safari deletes a site's saved data (boards, scores, replays, the offline copy) after about a week without a visit and that a Home Screen app keeps it. The popup is unchanged on other systems, so the screenshot goldens do not change.
- `testing/harness-hook.ts`: `quitToMenu()` and `wantUpdateCheck()` (only present when the harness creates `window.__h`).
- Docs: `CHANGELOG.md`, `docs/DEPLOYMENT.md` (the update bullet is rewritten; new bullets on cache headers and persistent storage), `.github/workflows/ci.yml` (Node setup, `npm ci` and the new check in the `regression` job; not yet run on GitHub).

### Checked

- Typecheck clean; ESLint 0 errors, 78 warnings as before (none in the new files); Prettier clean; whole suite 705 passed, 34 skipped (PostgreSQL ones, no database here). New: `update-flow.test.ts` (19) and `persistent-storage.test.ts` (8). Four deliberate breaks of `update-flow.ts` (ignore the busy check, count the first install as an update, skip the re-check after the notice, drop the reload-loop guard) were each caught; the test for the bug above fails on the old logic.
- `check_update_flow.py` builds the site twice (the second as version 9.9.9, `--outDir` to temporary folders, root `package.json` restored afterwards), serves it with `Cache-Control: max-age=600` on everything, and runs 15 checks in real Chromium: (1) one tab, update found during a match: a waiting worker and a second cache appear, 13 s later the page is the same page and still playing, no notice, old cache kept; back at the menu it reloads into 9.9.9, the old cache is gone, the notice was shown, and the page plays offline; persistent storage was requested once and the time stored; (2) two tabs: the tab at the menu applies the update at launch, the busy tab keeps its match for 6 s and reloads only when it reaches its menu; (3) a deploy where one chunk answers 404 leaves no waiting worker, no extra cache and the old page running, and the next complete deploy is applied; no script error anywhere. `--previous <dist>` adds (4): a copy of the 9a build (whose worker takes over at install and fetches pages network first) opens the new deploy, ends up on the new worker with the old cache deleted, and plays offline (18 checks). Run against a build of the 9a zip.
- Regression with the new code: `verify.py` fixtures, solo traces and the 4-player bot match on both builds (identical to the goldens), `check_network_config`, `check_offline_site`, `check_relay_handshake`, `check_relay_room`, `check_relay_leave`, `check_relay_join_errors`, `check_backend_pick`, `check_ui_smoke` (single file) all pass. The informational screenshot comparison printed `phone-light/play-wide 7.1312% pixels differ` as its last line; the full list was not compared with the earlier baseline (the known font gap).
- Two early failures of the browser check were in the check itself, not in the page: a `wait_for_function` with an `async` predicate returns at once (its promise is truthy), and a wait that polls with requestAnimationFrame never runs in a background tab. The check now polls with its own loop (`wait_async`) and `polling=200`.

### Not checked

- `check_telemetry`, `check_hidden_tab`, `check_perf_overlay`, `check_front_door`, `check_deploy` and the server-side suites with PostgreSQL were not run; the page code they cover was not touched. Only Chromium was used: Safari and Firefox behaviour (storage prompt, worker timing) is untested. The new CI steps have not run on GitHub.
- A second tab that is mid-match when an update is applied keeps its old scripts; if it needs a lazy chunk (`mqtt`, `supabase-js`, `tetris-fumen`) before it reloads, the chunk's name is gone from the new cache and the load fails until the tab reloads at the menu.
- A player whose page predates this update flow (no `SKIP_WAITING` sender) is covered by check (4) only for the route "open the new deploy": the new page arrives over the network, registers the new worker and applies it itself.

## Phase 9a - offline-complete multi-file site (done)

Built in a chat of 22-23 Nov 2026 from the plan below. Delivered as `TetriZZ_phase9a.zip`.

### What changed

- `__BUNDLED_LIBS__` (true in the multi-file build, false with `--mode single`): declared in `vite-env.d.ts`, defined in `vite.config.ts`. Ternaries on it are folded at build time, so the single file contains neither library (its size went from 917,289 to about 916,000 bytes).
- `apps/web/src/net/vendor-libs.ts` (new, pure, unit-tested): `loadMqtt` and `loadSupabase` take their dependencies as an object. An existing global always wins (checked before and after the import, so the harness' fake `window.mqtt` / `window.supabase` still work); a failure is logged and swallowed; the bundled path sets `window.mqtt` / `window.supabase = { createClient }`. `mqttApi` unwraps the `default` export, because the bundled mqtt chunk exposes `connect` only there (found by the first browser run). `online-lobby.ts` calls them with the real `import("mqtt")` / `import("@supabase/supabase-js")`.
- `practice/fumen.ts`: `import("tetris-fumen")` in the bundled build, the CDN URL (`FUMEN_CDN_URL`, `@vite-ignore`) only in the single file.
- `apps/web/src/fonts/fonts.css` (new): seven `@font-face` rules (Chakra Petch 500/600/700, IBM Plex Mono 400/500/600, Rubik Mono One 400), latin subset woff2 from `@fontsource/*` 5.3.0, `font-display: swap`, `?no-inline` so Vite never turns a font into a data URL. The plugin `selfContainedPageHead` (multi-file only) swaps the Google links in `index.html` for this stylesheet and removes `cdn.jsdelivr.net`, `fonts.googleapis.com` and `fonts.gstatic.com` from `script-src`, `style-src` and `font-src` (it throws if a part is not found, so a change to `index.html` cannot silently undo it). `connectSources(config, { cdn: false })` drops the CDN from `connect-src` there; the default is unchanged.
- The supabase-js chunk is named `supabase-js-<hash>.js` (`chunkFileNames`), the others are `mqtt.esm-*.js` and `tetris-fumen-*.js`. Fonts and chunks are all in `dist/assets/`, so `precacheBuiltAssets` already lists them.
- `public/sw.js`: no `fonts.gstatic.com`, `cdn.jsdelivr.net` or `fonts.googleapis.com` rules; same-origin files are cache-first, everything else untouched.
- Pins (`apps/web/package.json`, exact): `mqtt` 5.16.1, `@supabase/supabase-js` 2.119.2, `tetris-fumen` 1.1.3, `@fontsource/chakra-petch`, `ibm-plex-mono`, `rubik-mono-one` 5.3.0. All re-checked with `npm view` on 22 Nov 2026 before installing. The single-file CDN pin in `core/network-config.ts` moved from 2.119.0 to 2.119.2.
- Docs: `CHANGELOG.md`, `docs/DEPLOYMENT.md` ("Libraries, fonts and offline use"; `scripts` in `config.json` has no effect on the multi-file build).

### Checked

- Typecheck, ESLint (0 errors, 78 warnings as before), Prettier clean; 678 tests pass, 34 skipped (12 new in `vendor-libs.test.ts`, one new in `network-config.test.ts`).
- Multi-file build: fixtures, solo and vs parts, relay handshake, room, leave and join-error checks, backend pick, all pass. Single-file build: fixtures, solo, vs and the UI smoke test pass.
- New `tests/harness/check_offline_site.py` (19 checks, in the `regression` job): no CDN or Google host in the page; nothing leaves the origin on load; no library chunk is requested before use; the seven font faces load from `/assets/`; the service worker caches every file in `dist/assets/` (compared with the directory, not with `sw.js`); the online lobby loads the real mqtt (`window.mqtt.connect` is a function) and a configured Supabase project the real `createClient`; fumen import, export and re-import give the same board; a solo game runs; after the server is shut down a reload still shows the page, loads the fonts, starts a game, round-trips a fumen and loads mqtt from the cache. Two deliberate breaks were caught (a CDN host back in the policy; a chunk missing from the precache).
- `check_network_config.py` rewritten for the bundled build (7 checks): nothing configured loads no chunk; a valid Supabase entry loads the supabase-js chunk and never the CDN; an invalid entry, a server entry and a `scripts` override load nothing.
- `check_relay_join_errors.py`: its "no library" scenario blocked the CDN, which the bundled build no longer uses; it now makes the mqtt chunk request fail (no service worker in that context, so the page's own route sees it).
- Glyph coverage of the latin subset was checked with fontTools against every non-ASCII character in the source: only symbols are missing (arrows, check mark, triangles, star, and so on). Google's latin subset lacked them too, so they fall back to system fonts exactly as before.

### Not checked

- The `regression` job on CI with the new step (the owner pushes the zip to the test repo, as before). `docker build` of the web image. Safari and Firefox (all browser runs are Chromium).
- A real connection with the bundled mqtt or supabase-js (no internet here): the page's policy has no `'unsafe-eval'` and both libraries loaded and exposed their API under it, but no broker was reached.
- Letters outside the latin subset (for example Polish or Vietnamese player names) now use a system font in the multi-file site; Google served them in extra subsets. Easy to add (`latin-ext`, `vietnamese` files from the same packages) if wanted.
- The first visit downloads about 0.25 MB more (the service worker precaches the chunks and fonts).
- The OFL-1.1 licence text of the fonts and the MIT notices of the bundled libraries are not shipped with the build. Decision for the owner: a small `THIRD-PARTY` notices file in `public/`.

## Phase 9a - plan and survey (kept for the record)

Started in the 8f CI chat (22 Nov 2026) from `TetriZZ_phase8f.zip`.

**Decisions (owner, 22 Nov 2026)**

- The single-file build keeps the Google Fonts link (and its CSP entries); fonts are self-hosted in the multi-file site only.
- `mqtt`, `@supabase/supabase-js` and `tetris-fumen` are bundled as lazy chunks in the multi-file site (no jsdelivr there). The single-file build keeps loading them from the CDN.
- The CI `regression` job stays one job for now.

**Versions checked live on 22 Nov 2026** (use these, exact pins in `apps/web/package.json`): `@fontsource/chakra-petch`, `@fontsource/ibm-plex-mono`, `@fontsource/rubik-mono-one` 5.3.0 (OFL-1.1); `tetris-fumen` 1.1.3 (latest, MIT, last published 2022); `mqtt` 5.16.1 (latest); `@supabase/supabase-js` 2.119.2 (latest; the CDN pin in `DEFAULT_SCRIPTS` is 2.119.0, bump both to 2.119.2 together). Re-check before installing. The Dockerfile's `deps-prod` installs `--workspace @tetrizz/server` only, so web dependencies do not enlarge the server image.

**What exists now (survey)**

- `apps/web/public/sw.js` is hand-written: cache-first for same-origin files, `fonts.gstatic.com` and `cdn.jsdelivr.net`, stale-while-revalidate for `fonts.googleapis.com`, `skipWaiting` + `clients.claim`, old caches deleted on activate. `precacheBuiltAssets` in `vite.config.ts` writes the list of everything in `dist/assets/` (non-recursive) into `APP_SHELL` and a build id into `VERSION`; `NEVER_CACHE` comes from the network config. Registered in `boot/36-install.ts` (not on `file:`).
- Fonts: `index.html` has the Google Fonts `<link>` (Chakra Petch 500/600/700, IBM Plex Mono 400/500/600, Rubik Mono One) and the CSP `style-src` / `font-src` entries for the two Google hosts. The only CSP is the `<meta>` tag in `index.html` (token `__CONNECT_SRC__` filled by `networkContentSecurityPolicy`); Caddy, `vercel.json` and `_headers` carry no CSP of their own.
- Libraries: `net/online-lobby.ts` (`ensureSupabaseLoaded`, `ensureMqttLoaded`) load UMD scripts from `netConfig.current.scripts.*` through `loadScriptWithSri` and then use `window.supabase` / `window.mqtt`; `practice/fumen.ts` does `import("https://cdn.jsdelivr.net/npm/tetris-fumen@1.1.3/+esm")`. `config.json` may override the two script URLs (CDN origin only). The QR libraries are inline in `index.html` (do not print lines 40 to 60 of it: they are very large).
- The harness fakes `window.mqtt` and `window.supabase` with init scripts (`FAKE_MQTT` in `check_relay_handshake.py`, `FAKE_SUPABASE` in `check_backend_pick.py`), and both loaders already return early when the global exists. Keep that "an existing global wins" rule in the bundled path, or all relay and backend-pick checks break. `check_network_config.py` records requests to `https://cdn.jsdelivr.net/`.

**Plan for 9a**

1. Add a build constant `__BUNDLED_LIBS__` (true in the multi-file build, false in single-file; declare it in `vite-env.d.ts`, define it in `vite.config.ts`). Bundled path: `if (window.mqtt) return; window.mqtt = await import("mqtt")` (same for Supabase, taking `createClient`), and `import("tetris-fumen")` in `fumen.ts`; the CDN path stays in the dead branch for the single-file build. Check by build size that the single-file build did not gain mqtt or Supabase code and that the multi-file build has them as separate chunks that load only when used.
2. Self-hosted fonts for the multi-file build only: a Vite plugin that emits the latin subset woff2 files (no woff fallback) of the three families into `dist/assets/`, writes the `@font-face` rules (`font-display: swap`), and removes the Google `<link>`s and CSP entries from `index.html` in that build. The latin subset covers the punctuation the UI uses (for example the ellipsis and the single angle quote); anything else falls back to system fonts as before.
3. CSP in the multi-file build: no `cdn.jsdelivr.net` in `script-src`, `font-src 'self'`, no Google hosts in `style-src`. Single-file keeps the current policy. `sw.js`: drop the jsdelivr, gstatic and googleapis rules for the multi-file site; every lazy chunk and font is in `dist/assets/` and so already in `APP_SHELL`.
4. Config: in a bundled build the `scripts` overrides of `config.json` have no effect; say so in `docs/DEPLOYMENT.md`.
5. Tests: unit test for the loaders' "global wins" and bundled paths; a Playwright check against the built `dist` that loads the real mqtt and Supabase chunks (`window.mqtt.connect` and `createClient` are functions) and fumen encode/decode, that no request leaves the origin, and the offline check from `PLAN.md` section 10: load online, wait for the worker, go offline, reload, start a game, open Practice and Online, fonts come from `/assets/`. Add it to the `regression` job. Update `check_network_config.py` (nothing from jsdelivr in the multi-file build, lazy chunks not requested until used).
6. Expect: multi-file harness screenshots change because the sandbox now has the real fonts (the screenshot step is informational and runs on the single-file build, which keeps the Google link, so goldens stay valid); run the fixtures, solo and vs parts on both builds as usual.
7. Docs: `CHANGELOG.md`, `docs/DEPLOYMENT.md`, this file. Deliver as `TetriZZ_phase9a.zip`.

**Phase 9b (after 9a, new chat):** update flow from `PLAN.md` section 10 (check on launch and on return to the foreground, download in the background, switch and reload at a safe moment, never mid-match, no confirmation toast, one-line updating notice), `navigator.storage.persist()`, and the install hint for iPhone.
