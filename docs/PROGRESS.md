# TetriZZ refactor — progress log

> **Reading tip:** this file is about 560 KB (more than 130,000 tokens). Never print all of it. Read the first ~70 lines (the Status block; cut long lines with `cut -c1-700`) and the section named in the last Status line (`grep -n "^## Phase" docs/PROGRESS.md | head`, then `sed -n` for that range).

## Status

- **Phase 0 (safety net): done.** v1.2.0 reference build, deterministic harness, goldens, fixtures and a performance baseline exist.
- **Phase 1 (monorepo scaffold, tooling, CI, single-file pipeline): done.** The unchanged v1.2.0 page builds as a multi-file site and as one file, and both pass the full harness. Details below.
- **Phase 2 (format, dead code, comments): done.** The page and `sw.js` are Prettier-formatted, confirmed dead code is deleted, and every comment is stripped with a parser. Both builds pass the full harness. Details below.
- **Phase 3 (CSS split): done.** The stylesheet lives in 25 ordered files under `apps/web/src/styles/`, nine unused classes are removed, and both builds pass the full harness. Details below.
- **Phase 4 (JavaScript into modules): done.** The script is 36 feature modules plus 23 ordered startup files, with state objects, a typed event bus, a storage layer, a logger, a security pass, TypeScript setup and a version label. Both builds pass the harness (screenshot masks added for the label). Details below.
- **Phase 5 (shared rules in `packages/core`, injectable RNG and clock, one bot board helper set): done.** One implementation of collision, kicks, spin, scoring, bag and level tables now serves the solo game, the versus stations and the bots, and it is checked against the v1.2.0 page on 2,749 recorded cases. Details below.
- **Phase 6 (performance): done.** Bot code lives in `packages/bot`, bots plan in a Web Worker pool, planning is 2.6x faster, long frames are simulated in capped steps, the board layer cache works, a hidden overlay shows frame and bot-think times, quality drops automatically when frames stay slow, and Options has a Motion group. The first phone and laptop runs came back good (see Phase 6d), so the two open items are decided: the default pool policy stays automatic and redundant redraws are not skipped. Details below.
- **Phase 6d (bot pace and lobby fixes, from the first phone test): done.** Bots now reach the PPS they are set to (8.8 became 9.94 at 10 PPS on 16 ms frames) because lateness is carried to the next piece; typed bot LEVEL and BOT PPS values are stored; holding + or - on those steppers repeats. Details below.
- **Phase 6e (hidden tab, from the second phone/laptop test): done.** While the tab was hidden bots played about 4 PPS and the game clock ran at 0.82x real time, so the PPS shown (a whole-match average) sank the longer the tab stayed hidden. Both are fixed; details below.
- **Phase 7 (network layer, protocol package, config out of source): done.** 7a (network settings out of the source), 7b (protocol package, version on connect), 7c-1 (the message layer behind a Transport interface), 7c-2a and 7c-2b (leaving, kicking, host change, ready, creating and joining behind a RoomBackend interface), 7c-3 (the Supabase channel module, the lobby trying backends in `backendOrder()` order, a backend pick in Options), 7d-1 (the own server's wire protocol, a reference model of its room rules, and the client socket, Transport and RoomBackend) and 7d-2 (the page uses the own server: server rooms in the lobby, the SERVER pick, reconnect after a dropped socket) are done. The own server itself does not exist yet; the page's side is tested against a fake server hosted by Playwright.
- **Phase 8a (the two open server rules, decided by the owner): done.** The host can change a server room's password after it is made, and a player whose connection drops keeps the seat (and the host role) for a grace period and takes it back by joining again. Both are in the protocol, the reference model and the page; the real server does not exist yet. Details below.
- **Phase 8b (the real own server, `apps/server`): done.** Fastify and `@fastify/websocket` run `createReferenceServer` (one copy of the room rules) on real sockets with scrypt passwords and real timers, plus an origin allowlist, per-address and per-connection limits, heartbeats, slow-reader protection, `/healthz`, `/readyz`, JSON logs without addresses and a clean SIGTERM stop. Settings are environment variables. The built page was played against the built server in Chromium. Details below and in `docs/SERVER.md`.
- **Phase 8c-1 (the database layer, `apps/server/src/db`): done.** One repository interface with SQLite (Node's built-in `node:sqlite`) and PostgreSQL (`pg`) behind it, running the same SQL; numbered `.sql` migrations per dialect with checksums; tables for players, devices, sessions, games, events, player history and daily rollups; idempotent writes, rollups, safe purging, delete-by-player. 75 new tests run against both databases. Nothing in the server uses it yet. Details below.
- **Phase 8c-2a (the database inside the server, `/api/v1`): done.** The server opens the database from settings (`DB_DRIVER` off by default), and `POST /api/v1/telemetry`, `PUT /api/v1/players/:id/telemetry` and `DELETE /api/v1/players/:id` work with CORS, limits, clock correction, dedupe, opt-out and delete. The telemetry wire format is in `packages/protocol/src/telemetry.ts`. 36 new tests. The page sends nothing yet. Details below.
- **Phase 8c-2b (`/metrics`, the janitor, the notifier): done.** `/metrics` (off by default; bearer token, or only requests that did not come through a proxy; everything else a plain 404), a janitor that rolls up, purges, compacts and enforces `DB_MAX_MB`, and a notifier (Telegram, Discord) with alert rules and a daily digest. 39 new tests (469 pass, 2 skipped as before); typecheck, ESLint (0 errors) and Prettier are clean; the server builds to one file. The page is untouched. Details below.
- **Phase 8c-3 (the VPS stack: Dockerfile, compose files, Caddy, monitoring, backups): done, with one open decision and CI still to prove it.** `Dockerfile` (server and web images), `compose.yaml` (Caddy + server + SQLite), `compose.postgres.yaml`, `compose.monitoring.yaml` (Prometheus, Grafana, Loki, Alloy, node exporter, three dashboards, alert rules), `scripts/backup.sh`, `restore.sh`, `healthcheck.sh`, `docs/DOCKER.md`. Validated here with the vendors' own tools and a live Caddy in front of the built server; `docker build` and `docker compose up` could not be run here and are covered by the new `deploy-stack` CI job. Details below.
- **Phase 8c-4a (a bug in the VPS front door, and the static-host guides): done.** Found while writing the guides: Caddy's `/config.json` said `"url":"/ws"`, the page adds `/ws` itself, so on the VPS stack it opened `/ws/ws` (not forwarded) and fell back to the public relay without any sign. Fixed (`"/"`), with a unit test and a real-Caddy browser check. `docs/DEPLOYMENT.md` now covers GitHub Pages, Vercel, Cloudflare Pages, the VPS stack and a static page with a server on a VPS; new `.github/workflows/pages.yml`, `vercel.json`, `deploy/cloudflare/_headers`. Details below.
- **Phase 8c-4b (the player-id fix, the description text): done.** Ids are derived from a secret key that the server checks (rooms and `/api/v1`); see "Player identity". Also the description text replacement.
- **Phase 8c-4c (the first CI run read and fixed, Alertmanager): done, CI still to prove it.** The CI run of the 8c-4b zip (test repo `ShayanZZ/tetrizz-test`, 19 Nov 2026) showed four faults: the harness' solo traces (the old random player id drew one `Math.random` number at start), the stack check's `curl | grep -q` under `pipefail` (lite and postgres), and Loki's image having no shell or wget (monitoring). All fixed and, where possible, reproduced here first. Alertmanager is in the monitoring stack, with Telegram, Discord and an outside heartbeat. See "Phase 8c-4c".
- **Phase 8c-4d (the second CI run of the stack read, one test fault fixed): done, and proved by CI.** The run of the 8c-4d zip (test repo `ShayanZZ/tetrizz-test`, 19 Nov 2026) was green in every job: `check` (545 tests), `deploy-files`, `deploy-stack` lite, postgres and monitoring (now through the Watchdog heartbeat to "all good"), and `regression` (its informational screenshot step still reports the known font gap). `pages.yml` built and deployed. See "Phase 8c-4d" and "Phase 8d-1".
- **Phase 8d-1 (the page's telemetry client, not wired into the page yet): done.** `apps/web/src/telemetry/`: a capped queue (IndexedDB, memory fallback), coarse device facts, and a client that batches, retries with backoff, tells the server the player's choices (off, erase) and keeps them until they arrive. 19 new tests, every deliberate break caught; the page does not import it yet, so nothing the player sees has changed. Also the `?` in the stack check's heartbeat line is fixed. See "Phase 8d-1".
- **Phase 8d-2a (one game per match on the server, the page's real dependencies): done; the page is still not wired.** A match of several humans is one game with one row per player: the server adds a later page's own row to the game that exists (same mode, start within 2 minutes, at most 16 rows), the client takes a shared game id, and `telemetry/address.ts`, `page.ts` and `index.ts` hold the address rules, the match id and the real `fetch`, `sendBeacon`, storage, crypto and listener setup. 607 tests, nine deliberate breaks all caught. Nothing the player sees has changed. See "Phase 8d-2a".
- **Phase 8d-2b (the page's hooks, the client still not started): done.** `telemetry/tracker.ts` (what a game reports) and `telemetry/errors.ts` (script errors without anything identifying) are pure and unit-tested; `boot/37-telemetry.ts` reads the page's state and feeds them: solo games, versus and online matches, personal bests, perf samples, script errors, install, update. **The client is deliberately not started yet**, so nothing is sent; it starts in 8d-2c together with the TELEMETRY switch and the first-run notice. Details below.
- **Phase 8d-2c (the client started, the notice, Options, `PRIVACY.md`, room events): done.** The client starts at boot only after the first-run notice is answered (or was seen, or telemetry is off); Options has a Privacy group (USAGE DATA switch, WHAT IS SENT, ERASE MY DATA); `room_create` and `room_join` are recorded; `PRIVACY.md` is written; and a real-server browser check (`tests/harness/check_telemetry.py`) passes. It found and fixed a real bug: a player who left an online match lost their game row. Details in "Phase 8d-2c". (The notice and the Options Privacy group of this phase were removed again in 8d-2d.)
- **Phase 8d-2d (the owner's decision: players see nothing about usage data): done.** The first-run notice, the Options Privacy group (USAGE DATA, WHAT IS SENT, ERASE MY DATA), `ui/privacy.ts`, `telemetry/consent.ts`, `telemetry/notice.ts`, the storage key `tetris_telemetry_notice` and the question of a link to `PRIVACY.md` are gone. The client starts at boot whenever the page has an identity and a server that takes telemetry; a browser storage value `tetris_telemetry=off` still stops everything. `PRIVACY.md` is now a reference for operators. `check_telemetry.py` rewritten and passing (also with a deliberate break caught). See "Phase 8d-2d".
- **Phase 8d-2d CI (21 Nov 2026): green.** The owner pushed the 8d-2d zip to the test repo and reported both runs green (`.../runs/44902630536`, `.../runs/44902630485`). Read in the 8e chat: 44902630536 is `pages.yml` (build 54 s, deploy 13 s, site at `https://shayanzz.github.io/tetrizz-test/`, only `pages.yml` ran, so Settings, Pages, Source is on GitHub Actions). 44902630485 (presumably `ci.yml`) could not be opened here (GitHub rate-limited the fetch); it rests on the owner's word.
- **Phase 8e CI (22 Nov 2026): green by the owner's report.** The 8e zip was pushed to the test repo (`.../runs/44935134023` and `.../runs/44935134101`). Read in the 8f chat: 44935134023 is `pages.yml` for commit e7e304f, green. 44935134101 could not be opened (GitHub rate-limited the fetch), so the new `analytics` variant of `deploy-stack` rests on the owner's word. The owner also saw the screenshot comparison lines in a log: 72 of 76 shots differ, worst 8.7550%. That is the step marked informational (`continue-on-error`), the known font gap between the runner and the sandbox (8d-2d recorded 72 of 76, worst 8.76%); nothing new.
- **Phase 8f (public and private rooms, the room list, room counts for the owner): done, delivered as `TetriZZ_phase8f.zip`.** Details in "Phase 8f".
- **Phase 8e (business dashboards on PostgreSQL, the read-only role): done, CI still to prove the Grafana side.** `compose.analytics.yaml` adds a one-shot job that makes a read-only role (`deploy/postgres/init-analytics.sh`), a Grafana datasource `TetriZZ DB` and two dashboards, **Players and games** and **Player** (27 queries). The queries run as the role against rows the real repository wrote, with hostile payloads, in `tests/server/deploy-analytics.test.ts`. Details in "Phase 8e".
- **Phase 8f CI (22 Nov 2026): green.** The 8f zip was pushed to the test repo. `.../runs/45034208865` is `ci.yml` (commit e50b33b): `check` 1 min, `regression` 9m 11s, `deploy-files` 1m 12s, run status Success, so every `deploy-stack` variant (lite, postgres, monitoring, `analytics`) passed. The one red annotation is step 16 of `regression`, the informational screenshot comparison (known font gap); the ten annotations under `check` are ESLint warnings (78 in all, 0 errors). `.../runs/45034208759` could not be opened (GitHub rate-limited the fetch); presumed `pages.yml`, green by the owner's word. The owner asked whether a 10 minute run is acceptable: yes, `regression` runs the whole browser harness in sequence on one runner (verify parts on both builds, relay and network checks, UI smoke, `HARNESS_SLOWDOWN=2`). Decided: leave it as one job for now; split it into parallel jobs (multi-file group, single-file group) once there are contributors.
- **Phase 9a (offline-complete multi-file site): done, delivered as `TetriZZ_phase9a.zip`; CI still to prove it.** `mqtt`, `@supabase/supabase-js` and `tetris-fumen` are lazy chunks and the three fonts are self-hosted in the multi-file build; its Content Security Policy names no outside host; the service worker has no third-party rules. The single-file build is unchanged (Google Fonts and CDN libraries) apart from the supabase-js pin 2.119.2. New browser check `check_offline_site.py` (19 checks). Details in "Phase 9a".
- **Phase 9b (update flow, persistent storage, iPhone install hint): done, delivered as `TetriZZ_phase9b.zip`; CI still to prove it.** A new version downloads in the background into its own cache (all files or none) and is applied, with a one-line notice and a reload, only when the start menu is the only thing showing, never mid-match. The page is served from the cache first, the page asks for persistent storage, and the iPhone install text says why to install. New browser check `check_update_flow.py` (15 checks, 18 with `--previous <older dist>`), 27 new unit tests. Details in "Phase 9b".
- **Phase 10a (handling presets, section reset, settings file): done, delivered as `TetriZZ_phase10a.zip`; CI still to prove it.** Details in "Phase 10a".
- **Phase 10b (one toast and confirm, the replay-list-full confirm, the install dialog after a finished game): done, delivered as `TetriZZ_phase10b.zip`; CI still to prove it.** Details in "Phase 10b".
- **Phase 10c-1 (keyboard and gamepad reach every menu screen and window, with a visible focus mark): done, delivered as `TetriZZ_phase10c.zip`; CI still to prove it.** Details in "Phase 10c-1".
- **Phase 10d (accessibility: dialog roles and names, control names, announcements, focus return, an axe-core check): done, delivered as `TetriZZ_phase10d.zip`; CI still to prove it.** Details in "Phase 10d".
- **Phase 10e-1 (string table: the rules, the runtime, the English table, all text of `index.html`): done, delivered as `TetriZZ_phase10e1.zip`; CI still to prove it.** The page is unchanged to the pixel. About 550 texts in 22 source files still have to move (parts 10e-2 and 10e-3); Persian is postponed (10e-4). Details in "Phase 10e-1".
- **Phase 10e-2a (the text of the nine menu templates of `ui/screens.ts` moved into the table): done, delivered as `TetriZZ_phase10e2a.zip`; CI still to prove it.** 184 new keys for 235 texts (labels, notes, tooltips, placeholders, mode cards); the English page is identical on all 11 menu screens. The values that code rewrites while the page runs (ON and OFF, the cycling choices, the best score on a mode card) and the other files are still to do. Details in "Phase 10e-2a".
- **Phase 10e-2b-1 (the text that `ui/settings.ts` writes while the page runs: toggles and steppers, score rows, mode cards, key-binding lists and the move-a-key confirm): done, delivered as `TetriZZ_phase10e2b1.zip`; CI still to prove it.** 55 new keys; the English page is identical on all 11 menu screens and all 76 screenshots; in the pseudo language every one of those values changes and comes back. Details in "Phase 10e-2b-1".
- **Phase 10e-2b-2a (the text of `ui/settings-io.ts`: preset chips and notes, the group-reset note, the settings-file notes and confirms; the group names and error texts of `core/settings-file.ts`; the confirm window's own CANCEL and OK): done, delivered as `TetriZZ_phase10e2b2a.zip`; CI still to prove it.** 35 new keys (411 in all); the English page is identical on all 11 menu screens and all 76 screenshots; in the pseudo language every one of those texts changes and comes back. The browser check found a real fault on its first run (a parameter named `t` hid the imported `t`). Details in "Phase 10e-2b-2a".
- **Phase 10e-2b-2b (the text of `ui/install.ts` + `boot/36-install.ts`, `practice/snapshot.ts` and its two save texts in `boot/16-snapshot.ts`, `input/touch.ts`): done, delivered as `TetriZZ_phase10e2b2b.zip`; CI still to prove it.** 38 new keys (449 in all); the English page is identical on all 11 menu screens and all 76 screenshots; in the pseudo language every one of those texts changes and comes back. Part 10e-2b-2 was split a third time: `practice/board-library.ts` and `practice/capture.ts` are the next part because the board presets need a decision first. Details in "Phase 10e-2b-2b".
- **Phase 10e-2b-2c (the text of `practice/board-library.ts`, the rest of `boot/16-snapshot.ts`, `boardBagText` and `practice/fumen.ts`; the 18 preset boards by id): done, delivered as `TetriZZ_phase10e2b2c.zip`; CI still to prove it.** 103 new keys (552 in all); the preset boards moved into the typed `practice/presets.ts` and are shown from the table; the English page is identical on all 11 menu screens, all 76 screenshots and a 38-step recording of the Board Library; in the pseudo language every one of those texts changes and comes back, and what is stored never depends on the language. Details in "Phase 10e-2b-2c".
- **Phase 10e-2b-2d (the text of `practice/capture.ts`: the capture window's notes, the preview's info line and the detector's notes, the note stored with a captured board): done, delivered as `TetriZZ_phase10e2b2d.zip`; CI still to prove it.** 20 new keys (572 in all); the English page is identical on all 11 menu screens, all 76 screenshots, the 38-step Board Library recording and a new 34-step recording of the capture window; in the pseudo language every one of those texts changes and comes back. Details in "Phase 10e-2b-2d".
- **Phase 10e-3a (the words of a running game: the names of a lock, the action line and chips, PERFECT CLEAR, the solo result screen, the two leave windows): done, delivered as `TetriZZ_phase10e3a.zip`; CI still to prove it.** 22 new keys (594 in all); the English page is identical on all 11 menu screens and in a new 27-step recording of the game's text; in the pseudo language every one of those texts changes and comes back. The audit tool listed only 14 texts in `game/game.ts`; the real list was in five files. Details in "Phase 10e-3a".
- **Phase 10e-3b (the words of a versus match: the ROUND banners and the HUD's ROUND label, ROUND WON/LOST, VICTORY/DEFEAT, the result screen's title, rows and stat boxes of all five versus modes): done, delivered as `TetriZZ_phase10e3b.zip`; CI still to prove it.** 21 new keys (615 in all); the English page is identical on all 11 menu screens and in a new 26-step recording of a versus match; in the pseudo language every one of those texts changes and comes back, and player names and numbers stay. The audit tool listed one text in `versus/rounds.ts`; the real list was about 60 (46 of them stat labels). Details in "Phase 10e-3b".
- **Phase 10e-3c (the words of the replay screens: the title of a saved replay, the cards and the empty note of the list, the rename, delete and list-full windows, the four file messages, the storage notice, the ROUND n choices and banner of a replay, the result screen's SAVE REPLAY / SAVED button): done, delivered as `TetriZZ_phase10e3c.zip`; CI still to prove it.** 24 new keys (639 in all); the English page is identical on all 11 menu screens and in a new 16-step recording of the replay screens; in the pseudo language every one of those texts changes and comes back, and typed names and numbers stay. The audit tool listed 13 texts in `replay/replay.ts`; the real list was about 30 across `replay.ts` and `ui/screens.ts`. Details in "Phase 10e-3c".
- **Phase 10e-3d (the words of the versus setup screen: the player cards, the bot rows, the five target strategies, the extra arenas of a four-player match; the labels a station's HUD writes above its score; the countdown's GO): done, delivered as `TetriZZ_phase10e3d.zip`; CI still to prove it.** 30 new keys (669 in all); the English page is identical on all 11 menu screens and in a new 19-step recording of the setup screen and a four-player match; in the pseudo language every one of those texts changes and comes back. The audit tool listed 20 texts in `versus/lobby.ts`; the real list also had the HUD labels that `ui/menus.ts` writes on every update and the countdown's `GO` in `game/game.ts`, which no audit or earlier part had caught. `mpLobbySummary` (the Versus mode card's summary line) was unreachable and is deleted. Details in "Phase 10e-3d".
- **Phase 10e-3e-1 (the words of the Online screen, except `net/online-lobby.ts`: the template of the screen, the password and visibility toggles and the note under them, the room list's rows and notes, the confirm windows of leave / stop watching / transfer host / kick, the COPIED and share texts, the LEFT and KICKED banners): done, delivered as `TetriZZ_phase10e3e1.zip`; CI still to prove it.** 53 new keys (722 in all); the English page is identical on all 11 menu screens; in the pseudo language every one of those texts changes, the toggles keep their state and English comes back exactly. Three places read a toggle's state from its text (`"ON"`, `"PUBLIC"`, `"PRIVATE"`); they read the `off` class now. `net/online-lobby.ts` (the rest of the Online words) is the next part, 10e-3e-2. Details in "Phase 10e-3e-1".
- **Phase 10e-3e-2 (the words of `net/online-lobby.ts`: the create / join / reconnect notes and windows, the password prompts, the room's player and spectator lists, the START MATCH refusals, the match-in-progress box, the WATCHING banner, and the five messages of a forced leave): done, delivered as `TetriZZ_phase10e3e2.zip`; CI still to prove it.** 66 new keys (789 in all by a line count of `en.ts`; the same count gives 723 for the 10e-3e-1 zip); the English page is identical on all 11 menu screens; a new browser check (`check_online_lobby_text.py`, 20 checks per language) drives two real pages through the fake server in English and in the pseudo language. Three small fixes came with it (a player name, a typed room code and the room password were put into markup without escaping; the room's lists did not redraw after a language change). Details in "Phase 10e-3e-2".
- **Phase 10e-3e-3 (the words of `net/lan.ts`: the whole LAN setup screen, the six help steps, the 22 status lines, the list of connected players, the camera prompt and the alerts, and the title it writes): done.** 72 new keys (`lan.*`, and `lanStatus.*` for the status lines), a typed label module `net/lan-labels.ts`, and a bug fixed on the way: the LAN lobby found the Online lobby's room code and password boxes by their English words, so in any other language they would have stayed visible in LAN mode. The audit says 50 texts in 5 files now (121 in 6 before). Details in "Phase 10e-3e-3".
- **Phase 10e-3e-4 (the numbers, times and dates the player reads: scores, counts, clock times, speeds, dates, file sizes and ping): done, delivered as `TetriZZ_phase10e3e4.zip`; CI still to prove it.** 4 new keys (`size.*`, `ping.ms`), a typed module `ui/format-text.ts`, three number helpers in the language runtime (`formatInt`, `formatFixed`, and the existing `formatNumber`), and no more `toLocaleString("en-US")` in the files that show numbers. The English page is identical on all 11 menu screens and in 12 new unit tests that compare every format with the old code over thousands of values; in a test language with its own digits every number on the scoreboard, the mode cards and the running HUD is written in those digits. The new unit test found a real difference on its first run: `Intl` rounds 9.95 to 10.0 where `toFixed` gave 9.9. Details in "Phase 10e-3e-4".

- **Phase 10e-3e-5a (the owner's decisions on numbers, applied: the time and size carry fixed, dates on the language's calendar, the stepper values and typed fields in the language's digits): done, delivered as `TetriZZ_phase10e3e5a.zip`; CI still to prove it.** The owner did not follow the open English time-rounding note and asked for whatever professional projects do for it and for the other open number decisions; see the section below. 1 new key (`edit.numberRange`; 866 key lines in `en.ts` by a line count, 865 in the 10e-3e-4 zip), `formatTrimmed`, `decimalMark`, `readNumberText` and `dateTexts` in the language runtime, `normalizeNumberText` and a `calendar` setting in `core/i18n.ts`. The English page is identical on all 11 menu screens; in the test language (Extended Arabic-Indic digits) every stepper value on Options, Practice and the versus setup is written in those digits, a number typed in either kind of digits is read back, and the note for a number out of range comes from the table. Details in "Phase 10e-3e-5a".

- **Phase 10e-3e-5b (the names of keys, mouse buttons and gamepad buttons; every dialog and note that `ui/screens.ts` still wrote itself; the mode on a public room's row): done, delivered as `TetriZZ_phase10e3e5b.zip`; CI still to prove it.** 49 new keys (915 key lines in `en.ts` by a line count, 866 in the 10e-3e-5a zip), two typed modules (`input/binding-names.ts`, `ui/screen-text.ts`), `core/glyphs.ts` (the `VS` mark, re-exported by `core/config.ts`). The audit tool now reads 0 (it was 50 texts in 5 files; 30 were the starting text of code-driven elements, 4 are not words, the rest were 13 dialog and note calls) and a new unit test fails when a dialog or note is given a literal again. The English page is identical on all 11 menu screens; a new browser check section (`dialog_text_values`, 66 checks) clicks every one of those dialogs and notes in English and in the test language. This closes 10e-3. Details in "Phase 10e-3e-5b".
- **Phase 10e-3e-5c (the two English wordings settled; Kubernetes added to the plan; where the project stands): done, delivered as `TetriZZ_phase10e3e5c.zip`; CI still to prove it.** The reset question now names the device as the Controls tabs do ("Reset keyboard bindings to defaults?", mouse, gamepad), and a public room playing the four-wide battle reads `4 WIDE` on its row, the name a saved replay's title gives that mode; two new tests pin both. `docs/PLAN.md` has a new Phase 8g (Kubernetes production deployment: the server made to run as several pods, then the chart; section 13.1). The English page is identical on all 11 menu screens. Details and the progress count below.
- **Phase 10e-4a (the language picker: a Language row at the top of Options, built only when the page has more than one language; a choice applies at once and is kept on the device): done, delivered as `TetriZZ_phase10e4a.zip` with `TetriZZ.html`; CI still to prove it.** One typed module (`ui/language-picker.ts`), one pure helper (`languageChoices` in `core/i18n.ts`), 5 new keys (920 key lines in `en.ts` by a line count, 915 in the 10e-3e-5b zip), a new browser check (`check_language_picker.py`, 39 checks, builds its own page with two throw-away languages). The English page is identical on all 11 menu screens, because with English alone the row is not built. A harness fault was found on the way (see "Phase 10e-4a", last section): a value the page stores is lost on a reload about one time in four in `lib.Game`. Details in "Phase 10e-4a".
- **Phase 10e-4b (right-to-left layout: the menus mirror, the game keeps its layout): done, delivered as `TetriZZ_phase10e4b.zip` with `TetriZZ.html`; CI still to prove it.** One new stylesheet (`styles/30-rtl.css`), 17 physical-side rules moved to logical properties in 10 files, the BACK arrow moved out of the string table into CSS (`common.back` is now `BACK`), one text the audit had missed (`(HOST ONLY)`, written in a CSS `content:`) moved into the table as `online.hostOnlyTag` (921 key lines in `en.ts` by a line count, 920 before), a new browser check (`check_rtl_layout.py`, 72 checks at a desktop size and 74 at a phone size) and a new unit test that fails when a stylesheet draws a word with `content:`. The English page is identical on 74 of 76 screenshots; the other two differ by 0.05% (a sub-pixel shift of a centred title). A real fault was found and fixed on the way: in a versus match the two arenas swapped sides in a right-to-left language. Details in "Phase 10e-4b".
- **Phase 10e-4c (the Persian font and the first part of the Persian table: 253 of the 921 keys): done, delivered as `TetriZZ_phase10e4c.zip` with `TetriZZ.html`; CI still to prove it.** Vazirmatn (variable, Arabic subset, 46 KB, OFL) draws Arabic-script letters under the names of the fonts the page already uses (`styles/31-arabic-script-font.css`, six faces), `locales/fa.ts` has the first 260 keys of `en.ts` (a11y through the versus mode cards, 7 same-in-every-language keys left out), a new browser check (`check_persian.py`, 52 checks) and a fix for a fault from 10e-4b that only real Persian showed (the two halves of a drop-down arrow were swapped in a right-to-left language). **`fa.ts` exists now, so Options shows the Language row in every build, in English too** (see "Phase 10e-4c"). Details in "Phase 10e-4c".
- **Phase 10e-4d (the second part of the Persian table: 242 translated keys, 495 of the 921 in all; versus rules, Practice, Local versus, the words code writes into toggles and cards, handling presets and the settings file, the install window, the practice position, the touch buttons, the first half of the Board Library): done, delivered as `TetriZZ_phase10e4d.zip` with `TetriZZ.html`; CI still to prove it.** `locales/fa.ts` has the first 512 keys of `en.ts` (17 same-in-every-language keys left out), `check_persian.py` grew to 75 checks (a comparison of every marked text and tooltip on the 11 menu screens with `fa.ts`, the code-written texts, the touch buttons on a phone). No code of the page changed. Details in "Phase 10e-4d".
- **Phase 10e-4e (the third part of the Persian table: 157 translated keys, 652 of the 921 in all; the rest of the Board Library and the fumen and capture messages, the names of a clear, the result screens, rounds, every statistic label, the replay list and its windows, the target strategies, the versus setup screen, the screen-reader names of a player's board): done, delivered as `TetriZZ_phase10e4e.zip` with `TetriZZ.html`; CI still to prove it.** `locales/fa.ts` has the first 674 keys of `en.ts` (22 same-in-every-language keys left out), `check_persian.py` grew to 80 checks (the versus setup screen and the replay list), and one real fault was fixed: the player count in a saved multiplayer replay's title was passed to the string table as text, so it was written 0-9 in every language (now a number, one new unit test). The English page is unchanged. Details in "Phase 10e-4e".
- **Phase 10e-4e-2 (the owner's test of 10e-4e: drop-down menus, the language note, the Persian undo and redo): done, delivered as `TetriZZ_phase10e4e2.zip` with `TetriZZ.html`; CI still to prove it.** Every setting with three or more choices is a drop-down menu with rounded corners and a fade; the Language row lost its description; Persian undo and redo read «بازگشت به عقب» and «انجام دوباره حرکت». The Persian table is unchanged in size. Details in "Phase 10e-4e-2".
- **Phase 10e-4e-3 (the owner's test of 10e-4e-2: the menu buttons overlapped the Z preview in Options): done, delivered as `TetriZZ_phase10e4e3.zip` with `TetriZZ.html`; CI still to prove it.** One shared width `--ddW` (94 to 120 px) for every drop-down button, the preview placed from it, the names of the three rows beside the preview wrap on a phone, 42 new checks in `check_dropdown.py`. No text, no table, no script changed. Details in "Phase 10e-4e-3".
- **Phase 10e-4f (the last part of the Persian table: 243 translated keys, 895 of the 921 in all; the Online screen and its lobby, the public room list, the LAN screens, file sizes, the question of every reset, delete, quit and restart window, the names of keys, mouse buttons and gamepad buttons): done, delivered as `TetriZZ_phase10e4f.zip` with `TetriZZ.html`; CI still to prove it.** `locales/fa.ts` has every key of `en.ts` now except the 26 that read the same in every language (22 before, 4 new: `ping.ms`, `keyName.escape`, `keyName.numpad`, `mouseName.numbered`). No code of the page changed: the table, one new unit test (`tests/unit/persian-complete.test.ts`), the browser check (`check_persian.py`, 116 checks, 80 before) and the docs. The English page is unchanged. Details in "Phase 10e-4f".
- **Phase 10e-4g (the word gap of Persian: the space between two words is a Vazirmatn space at every text size, measured on the page): done, delivered as `TetriZZ_phase10e4g.zip` with `TetriZZ.html`; CI still to prove it.** One new stylesheet (`styles/33-arabic-word-spacing.css`), one DOM module (`ui/arabic-space.ts`) and its boot line (`boot/41-arabic-space.ts`), three helpers and two constants in `core/i18n.ts`, one new unit test file (6 tests) and a new section in `check_persian.py` (15 checks; 131 in all on the served build, 129 on the single-file build). Only the Arabic-script languages are touched: the English page is identical on all 11 menu screens. The owner's open question (word-spacing for Persian) is settled the professional way: see "Phase 10e-4g".
- **Phase 8g-1 (Kubernetes, part 1: the room directory sits behind a backplane interface, `packages/protocol/src/backplane.ts`; one process behaves as before): done, delivered as `TetriZZ_phase8g1.zip` with `TetriZZ.html` (the page itself is unchanged).** Next is 8g-2, the Redis-compatible implementation. See "Phase 8g-1", the first section below the Status block.
- **Phase 8g-2a (the room model routes between server processes: frame bus, owner routing, evict and release; `createMemoryCluster`): done, delivered as `TetriZZ_phase8g2a.zip` with `TetriZZ.html` (the page itself is unchanged).** A page can be connected to any process; the process that runs its room is reached over a `FrameBus`. 18 new tests, among them a differential test (the same random play on one process and on three gives every player the same frames), and nine deliberate breaks that each fail a test. No Redis code yet. See "Phase 8g-2a", the first section below the Status block.
- **Phase 8g-2b (the Redis-compatible `Backplane` and `FrameBus`, the server's settings and wiring, tests against real Valkey and Redis): done, delivered as `TetriZZ_phase8g2b.zip` with `TetriZZ.html` (the page itself is unchanged); CI still to prove it.** `BACKPLANE=redis` with `REDIS_URL` makes several server processes share rooms; 75 new tests; see "Phase 8g-2b", the first section below the Status block.
- **Phase 8g-3a (failure handling in the room model: room snapshots, adoption of a stopped process's rooms, `sweep()`, split-brain handling; the in-process cluster can `kill` and `revive` a process): done, delivered as `TetriZZ_phase8g3a.zip` with `TetriZZ.html` (the page itself is unchanged).** No Redis code and no wiring yet: a deployed server behaves as in 8g-2b. 13 new tests, seven deliberate breaks each caught; see "Phase 8g-3a", the first section below the Status block.
- **Phase 8g-3b (the Redis implementation of `Failover`: heartbeat key per process, registry, index of each process's rooms, snapshot keys, one adopt script; the server's sweep timer, `FAILOVER_SWEEP_SECONDS` and `POD_TTL_SECONDS`, three metrics; tests against real Valkey and Redis and a crashed process): done, delivered as `TetriZZ_phase8g3b.zip` with `TetriZZ.html` (the page itself is unchanged); CI still to prove it.** A server process that crashes now has its rooms taken over by the others, within about 13 seconds with the defaults. 14 deliberate breaks each caught; see "Phase 8g-3b", the first section below the Status block.
- **Phase 8g-3c-1 (a stopping process hands its rooms to the others instead of releasing them): done, delivered as `TetriZZ_phase8g3c1.zip`; CI still to prove it.** `RedisBackplane.handOver()` (one last renewal, the heartbeat taken away, renewing stopped, the registry entry kept), `app.shutdown()` uses it with the new setting `HANDOVER_ON_STOP` (on by default; off releases the rooms as before). Details in "Phase 8g-3c-1".
- **Phase 8g-3c-2 (jobs that run on one process at a time: a lease in the store for the janitor, a claim per day for the owner's digest): done, delivered as `TetriZZ_phase8g3c2.zip` with `TetriZZ.html` (the page itself is unchanged); CI still to prove it.** `LeaseStore` in the protocol package (memory and Redis-compatible implementations, one contract run on both), `apps/server/src/lease.ts` (the holder's side), the janitor runs only on the lease holder and takes over at once, one digest from a cluster, four lease metrics, setting `LEASE_SECONDS`. 10 deliberate breaks each caught. Details in "Phase 8g-3c-2".
- **Phase 8g-3c-3 (cluster alerts; the janitor figures and the "maintenance stalled" rule made right for several processes; security patch releases of Node, Caddy, Prometheus, Alertmanager, Loki): done, delivered as `TetriZZ_phase8g3c3.zip` with `TetriZZ.html` (the page itself is unchanged); CI still to prove it.** Details in "Phase 8g-3c-3" below.
- **Phase 8g-3c-4 (`compose.cluster.yaml` with three servers and Valkey, its monitoring files and alerts, tests that start, stop and kill real server processes, a `cluster` variant of `deploy-stack`): done, delivered as `TetriZZ_phase8g3c4.zip` with `TetriZZ.html` (the page itself is unchanged); CI still to prove it.** Details in "Phase 8g-3c-4" below.
- **Phase 8g-3c-4a (the first CI run of 8g-3c-4 read and fixed): done, delivered as `TetriZZ_phase8g3c4a.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** The run (`ShayanZZ/tetrizz-test`, `.../runs/48762963685`, 11 Dec 2026) failed in `check` at Prettier: Valkey had been built inside the checkout. Two harness checks that were stale for several phases were fixed as well. Detail: "Phase 8g-3c-4a".
- **Phase 8g-3c-4b (the second CI run of 8g-3c-4 read and fixed): done, delivered as `TetriZZ_phase8g3c4b.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** The run (`.../runs/48872203050`, 12 Dec 2026): `check`, `deploy-files` and all five `deploy-stack` variants passed (`cluster` as containers for the first time); `regression` failed in `check_update_flow.py` (6 of 15), because the check's own test server answered 304 to the update check. Detail: "Phase 8g-3c-4b". **CI of 8g-3c-4b (12 Dec 2026): green** (`.../runs/48910212485`), but 32 minutes: `check` 3m 24s, then `regression` 28m 37s.
- **Phase 8g-3c-4c (the browser harness in parallel jobs, from the 32-minute run): done, delivered as `TetriZZ_phase8g3c4c.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** `regression` is nine jobs that run side by side (the string table in three shards), one informational screenshot job and a last job named `regression` that is the single result; a shared setup action caches Chromium; `check_ci_coverage.py` fails the run when a check or a part of a split check is in no job. This replaces the Phase 9 decision to keep one job until there are contributors. Detail: "Phase 8g-3c-4c". **First run of it (12 Dec 2026, `.../runs/48979459854`): 9 minutes 18 seconds instead of 32; every browser job green; the cluster stack job red** (see 8g-3c-4d).
- **Phase 8g-3c-4d (the cluster stack job of that run fixed, the CI hardened): done, delivered as `TetriZZ_phase8g3c4d.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** The red job was a latent race in `scripts/lib.sh` (`detect_driver`: `docker compose config | grep -q` under `pipefail` said "sqlite" for a PostgreSQL stack, so `backup.sh` looked for a SQLite file), not the split; fixed, with four tests that fail on the old code. CI: actions pinned by commit plus Dependabot, concurrency, time limits, ShellCheck, Valkey cached, the jobs rebalanced from measured times, and `ci-result` (replaces the summary job `regression`) now waits for the stack jobs too. Detail: "Phase 8g-3c-4d". **Its Dependabot file opened eight pull requests at once and the runs queued for 16 to 19 minutes, all eight red (cause not yet known): 8g-3c-4e.**
- **Phase 8g-3c-4e (Dependabot made quiet): done, delivered as `TetriZZ_phase8g3c4e.zip` with `TetriZZ.html` (only `.github/dependabot.yml` and the notes changed).** Whether the eight red runs are the pull requests' own fault or main's is open: it needs the log of the CI run of main after 8g-3c-4d and of one pull request run. Detail: "Phase 8g-3c-4e".
- **Phase 8g-3c-4g (the two Dependabot security updates applied in the zip): done, delivered as `TetriZZ_phase8g3c4g.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** The push of 8g-3c-4f was green in 9m9s (32 minutes before the split), one run per push; the security updates that were switched on opened two pull requests, `cross-spawn` and `minimatch`, both with a green CI. Detail: "Phase 8g-3c-4g".
- **Phase 8g-3c-4f (the red CI of 8g-3c-4e read and fixed, the Pages deploy gated by CI, Dependabot cut down to the Actions): done, delivered as `TetriZZ_phase8g3c4f.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** The log archive of run `.../runs/49003132048` (13 Dec 2026) shows one red job, `deploy-files`, after 20 seconds: a stale check. Detail: "Phase 8g-3c-4f".
- **Phase 8g-4 (image publishing, the page-only `web` image, the Helm chart skeleton, lint and schema checks in CI): done, delivered as `TetriZZ_phase8g4.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** The Dockerfile has three targets (`server`, `edge` = the old `web`, new `web` = the page alone, user 65532, port 8080, nothing to write); `.github/workflows/release.yml` publishes `server` and `web` for amd64 and arm64 with SBOM and provenance on a version tag; `deploy/helm/tetrizz` is the server Deployment, Service, ConfigMap, PodDisruptionBudget, ServiceAccount, `helm test`, a documented `values.yaml` and a `values.schema.json`; CI has the new jobs `Helm chart` and `Web image`. Detail: "Phase 8g-4" below.
- **Phase 8g-4a (the root of the repository tidied: the five Compose add-on files and the Compose `env.example` to `deploy/compose/`, `PRIVACY.md` to `docs/`, the benchmark config to `tests/bench/`; owner's question): done, delivered as `TetriZZ_phase8g4a.zip` with `TetriZZ.html` (the page and the server are unchanged); CI still to prove it.** The root went from 25 visible entries to 18. **A `.env` written for an earlier zip has to change its `COMPOSE_FILE` list** (see the changelog). Detail: "Phase 8g-4a" below.
- **Next: Phase 8g-5 (the `web` workload in the chart; Ingress and Gateway API routes with WebSocket timeouts; NetworkPolicy; TLS example; autoscaling).** Look the versions up first (ingress controllers still maintained, cert-manager, KEDA if used). Plan: `docs/PLAN.md` 13.1, and "Notes for 8g-5" in "Phase 8g-4".
- **Earlier plan for 8d-2:** wiring the client into the page: `telemetry/index.ts` (the page's real dependencies, see "Phase 8d-1"), the hooks that note games and sessions (see the list there), the TELEMETRY switch and ERASE MY DATA in Options, the first-run notice, `PRIVACY.md`, and a browser check against the fake and the real server. Push the zip to the test repo again afterwards. Then whatever `docs/PLAN.md` lists next (the room list endpoint, Grafana business dashboards on PostgreSQL, accounts later).
- Plan: `docs/PLAN.md` (unchanged; the corrections below supersede it where they differ).

## Phase 8g-4a - the root of the repository tidied (done)

13 Dec 2026, from `TetriZZ_phase8g4.zip`. The page and the server are unchanged. The owner asked whether it is professional to keep the Docker and Compose files, and other files, in the root, and to organize them if not. No Docker and no cluster in this sandbox.

### The answer, as decided

- **Stays in the root because a tool looks there:** `Dockerfile`, `compose.yaml` and `.dockerignore` (`docker build .` and `docker compose up` find them without options; the image build needs the whole repository as its context, because the lock file, `apps/` and `packages/` are all in it), `package.json`, `package-lock.json`, `tsconfig.base.json`, `eslint.config.js`, `vitest.config.ts`, `vercel.json` (Vercel reads it from the root), the dot-files, `.env.example` (the page's build settings, not the Compose ones), `README.md`, `LICENSE`, `CHANGELOG.md`. A root `Dockerfile` and `compose.yaml` is what most projects do; it is not the fault that was fixed.
- **The fault was the five add-on files next to them.** Six Compose files in the root made it hard to see which one is the entry point.
- `legacy/` stays: eight harness scripts, `.gitattributes`, the ESLint config and the docs name it, and it is a clear name for the frozen v1.2.0 reference.

### What changed

- `compose.postgres.yaml`, `compose.monitoring.yaml`, `compose.analytics.yaml`, `compose.cluster.yaml`, `compose.cluster.monitoring.yaml` and `deploy/env.example` are in `deploy/compose/` (same file names: editors recognise `compose.*.yaml` as Compose files, and a plain `postgres.yaml` would lose that). A stack is now `COMPOSE_FILE=compose.yaml:deploy/compose/compose.postgres.yaml:...`.
- Inside an add-on file nothing changed except a first-line note: its `./deploy/...` and `./data/...` paths are relative to the folder of `compose.yaml`, because Compose resolves every file of a stack against the first one. So `docker compose` has to be run from the repository root, as before.
- `PRIVACY.md` is `docs/PRIVACY.md` (`docs/SERVER.md` and `docs/PLAN.md` say so); `vitest.bench.config.ts` is `tests/bench/vitest.bench.config.ts` (`npm run bench` passes it with `--config`).
- Every live reference was rewritten with one rule (a bare add-on name becomes its path): `compose.yaml`, the add-on files' own comments, `deploy/prometheus/*.yml`, the rules file, `docs/DOCKER.md`, `docs/PLAN.md`, `scripts/lib.sh`, `.github/workflows/ci.yml`, `check_deploy.py`, `check_stack.sh`, `check_cluster.mjs` and three server tests. `docs/DOCKER.md` has a new intro that says where each file is. `CHANGELOG.md` and the older sections of this file keep the old names: they describe the zips of their day.
- New: `deploy/README.md` (what each folder of `deploy/` is), and the Layout section of `README.md` lists `deploy/`, `scripts/` and what stays in the root and why.

### Checked

- `check_deploy.py` with Docker Compose v5.8.1 (the latest release, read from the releases page, not from memory): all checks that ran passed. A direct `docker compose -f compose.yaml -f deploy/compose/compose.monitoring.yaml config` resolves every mount to the repository root (`.../deploy/prometheus`, `.../data/grafana`, and so on), not to `deploy/compose/`.
- `npx vitest run`: 1,069 passed, 36 skipped. Two files, `tests/server/cluster-redis.test.ts` and `tests/server/server-cluster.test.ts`, report "No test suite found" because they build their suites from the Valkey or Redis binaries on the machine and this sandbox has none; the untouched 8g-4 zip fails the same two files the same way, so it is not this change. CI runs them with Valkey.
- Prettier clean (one test file needed a re-wrap after its longer path), ESLint 0 errors (77 warnings, 78 before), typecheck clean, `bash -n` on `check_stack.sh` and `scripts/lib.sh`, `npm run build:all`, `vitest list` finds the bench with its new config.
- **Not run:** `docker compose up` (no Docker here). The `deploy-stack` jobs of CI start every variant (lite, postgres, monitoring, analytics, cluster) from the new paths; that run is the proof, and its first failure, if any, is most likely a path in a shell script this search missed.
- **Anyone who already runs the stack must edit `COMPOSE_FILE` in `.env`.** Nothing else of a running stack changes: the data folders, the service names and the image tags are the same.

### Notes for 8g-5

- Unchanged from the notes in "Phase 8g-4". New Compose or chart files go in `deploy/compose/` and `deploy/helm/tetrizz/`; nothing new belongs in the root.

## Phase 8g-4 - images, the chart skeleton and its checks (done)

13 Dec 2026, from `TetriZZ_phase8g3c4g.zip`. The page and the server are unchanged. No Docker and no cluster in this sandbox.

### What changed

- **Dockerfile: three targets.** `server` as before. The old `web` target is now `edge` (Caddy with TLS and the proxy; `compose.yaml` builds `--target edge` and tags it `tetrizz-edge:local`; nothing else about the VPS stack changed, and `deploy/Caddyfile` is byte for byte the old one). The new `web` target is the page alone: `deploy/web/Caddyfile` (plain HTTP on 8080, `admin off`, `auto_https off`, `/_health` for probes, `/config.json` read from `/etc/tetrizz/config.json`, `/metrics` refused, the same headers and cache rules as `deploy/Caddyfile`), `USER 65532:65532`, a HEALTHCHECK with `wget`.
- **`.github/workflows/release.yml`.** A version tag (or "Run workflow" for a dry run that does not push) builds `server` and `web` for `linux/amd64,linux/arm64` (QEMU), pushes them to `ghcr.io/<owner lower case>/tetrizz-<image>` with `X.Y.Z`, `X.Y`, `X` and `latest` (a pre-release gets only its own tag), `sbom: true` and `provenance: mode=max`, and writes each digest to the job summary. Job `verify` first: the tag must be `v` plus the version in `package.json`, and the commit must have a green check run named `CI result`. Least permissions (`contents: read` at the top, `packages: write` for the images only). All actions pinned by commit.
- **The chart `deploy/helm/tetrizz`** (chart 0.1.0, appVersion 1.2.0, `kubeVersion >=1.34.0-0`): Deployment (restricted profile: non-root user 1000, read-only root file system with a 16 Mi `emptyDir` on `/tmp`, all capabilities dropped, seccomp `RuntimeDefault`, no service account token; startup and liveness on `/healthz`, readiness on `/readyz`; `preStop` sleep action; `maxSurge 1`, `maxUnavailable 0`; zone and node spread with `matchLabelKeys: [pod-template-hash]`; soft pod anti-affinity), ConfigMap (all non-secret settings, with a checksum annotation on the pods), Service, PodDisruptionBudget (only with more than one pod; `unhealthyPodEvictionPolicy: AlwaysAllow`), ServiceAccount, `helm test` pod (asks `/readyz` through the Service), `NOTES.txt`. Secrets only by reference: `database.existingSecret` (+ `secretKey`, so a CloudNativePG `uri` key works), `backplane.existingSecret`, `metrics.existingSecret`, `notifier.existingSecret` (three optional keys). `values.yaml` is documented with helm-docs comments; `README.md` is generated by helm-docs 1.15.1 and kept out of Prettier. `ci/*-values.yaml`: default, production (everything changed), no-database, single-pod.
- **`values.schema.json`** (draft 07): no unknown key anywhere; `server.config` lists the 36 settings the server reads that have no value of their own, each with the server's own type and range (a unit test compares them with `apps/server/src/config.ts`); several pods need the `redis` backplane; `redis` and `postgres` need their Secret; the restricted profile cannot be switched off; digests must be `sha256:` plus 64 hex characters. The template adds what a schema cannot: a stop budget (`terminationGracePeriodSeconds` must be at least `server.preStopSeconds` + `SHUTDOWN_GRACE_SECONDS` + 5).
- **Checks.** `tests/harness/check_chart.py` (helm lint --strict and helm template for every `ci/` file, 15 refusals and 2 acceptances of the schema, the rendered structure, kubeconform 0.8.0 on Kubernetes 1.34.0 and 1.37.4, kube-linter 0.8.3, the README against helm-docs); `tests/server/deploy-kubernetes.test.ts` (14 tests: schema against the server's settings and ranges, the two Caddyfiles, the `web` stage); `tests/harness/check_web_image.sh` (builds `web`, runs it read-only as 65532 and as an unknown user, asks it for the page, headers, `/config.json`, `/metrics`, an asset, the HEALTHCHECK); `check_deploy.py` also validates `deploy/web/Caddyfile` and the release workflow. CI: job `Helm chart` and job `Web image`, both in `CI result`.

### Decisions (mine; the owner can overrule them)

- The plan said "the existing `web` image, changed to run non-root". It cannot be both: the VPS front door must bind 80 and 443 and do TLS, a Kubernetes page must not. So the VPS image is `edge` and `web` is the new one; the names in the plan (`web` workload, `web` image) now mean the page-only one.
- The chart's defaults are two pods with Valkey and PostgreSQL by reference, so a plain `helm install` fails with a clear message instead of running one pod that loses its rooms. One pod is `ci/single-pod-values.yaml` (memory backplane, no database), allowed on purpose for trying the chart.
- The plan said several pods "require PostgreSQL". The chart accepts `database.driver: "off"` with several pods (rooms only, no analytics), and refuses SQLite; SQLite comes back with its volume in 8g-6. Say if "off" should be refused with several pods too.
- `kubeVersion >=1.34`: the `sleep` lifecycle action is stable from 1.34 and 1.34 is still on managed clusters, although upstream supports only 1.35 to 1.37 (looked up 13 Dec 2026).
- CPU limit 1 (and a 100m request) by default: a limit makes kube-linter's default policy pass; Node runs on one core, so it throttles only a pod already at its ceiling. Spread uses `ScheduleAnyway` so that a small cluster still schedules; `DoNotSchedule` is one value away.
- The default image repository is `ghcr.io/shayanzz/tetrizz-server` (the owner of the test repository); change it in a fork. `latest` is moved only by a non-pre-release tag.
- arm64 builds run under QEMU. Native arm runners need a matrix of per-architecture builds and a manifest merge; not worth it for a build that runs once per release.

### Verified here

- Helm 4.3.3 (the conda-forge build, because `get.helm.sh` is not reachable from this sandbox; CI uses the vendor's), kubeconform 0.8.0, kube-linter 0.8.3, helm-docs 1.15.1, Caddy 2.11.9, ShellCheck 0.11.0. `check_chart.py --require`: all pass. Six deliberate breaks of the chart (token mounted, secret in the ConfigMap, Service selecting other pods, README drift, values change without README, budget selecting other pods) are each caught; five breaks for the unit test (schema range, header drift, a new server setting, root user, port) each fail it.
- Caddy 2.11.9 run as user 65532 on port 8080 with an unwritable data folder and an unwritable home: the page, `/_health`, `/config.json` (no-store), `/metrics` (404), `/sw.js` (no-cache), the icons (one day) and the security headers all answer as the VPS front door does. `deploy/Caddyfile` validates for `:80` and a host name and is formatted; `check_deploy.py`, `check_ci_coverage.py`, ESLint (0 errors, the same 77 warnings), type check, Prettier. `npm test`: 1069 tests pass and 36 are skipped; two files, `cluster-redis.test.ts` and `server-cluster.test.ts`, have no suite here because neither Valkey nor Redis is installed in this sandbox (their `describe` is made per installed store; CI builds both). Neither file nor what it tests was touched.

### Not done, and not tried

- Nothing was built in Docker: the `web` stage, `check_web_image.sh` and the release workflow are proved only by their first CI run and first tag. The `caddy` binary in the official image carries a file capability set with `+p` only (read from the vendor's Dockerfile, not tried here), which does not make a start with all capabilities dropped fail; if the `Web image` job shows `operation not permitted`, `setcap -r /usr/bin/caddy` in the `web` stage is the fix.
- No cluster: `helm install`, `helm test`, the `preStop` sleep action, the spread and the budget were not run. The kind job is 8g-8.
- chart-testing 3.15.0 and kind 0.33.0 were looked up (for 8g-8) and not used. The chart is not published (8g-8). The Kustomize overlays, Argo CD and Flux examples and `docs/KUBERNETES.md` are 8g-8.
- Secrets that change in place do not restart the pods (only the ConfigMap has a checksum); a reloader or `helm upgrade` is needed. To be said in the Kubernetes guide.

### Seen

- The page build prints one warning that was there before: `fa.ts` is imported both statically and dynamically in `i18n/index.ts`, so the dynamic import moves nothing into another chunk.

### To do by hand

- Push the zip. Expect a green CI with two new jobs, `Helm chart (lint, schema, policy)` and `Web image (non-root, read-only)`. Send the log of either if it is red.
- To publish: set the version in `package.json`, push to main, wait for green CI, then `git tag v1.2.0 && git push origin v1.2.0`. Make the two packages public in the GitHub package settings if they should be pulled without a secret. "Run workflow" on `Release` first is a dry run.

### Notes for 8g-5

- The `web` workload uses the image `ghcr.io/<owner>/tetrizz-web`: port 8080, probes on `/_health`, read-only root file system with nothing to mount, the same restricted profile as the server (user 65532), `config.json` from a ConfigMap mounted at `/etc/tetrizz` (the Caddyfile reads `/etc/tetrizz/config.json`).
- Ingress and Gateway routes: `/ws`, `/api/v1` and `/healthz` to the server Service; `/` to `web`; never `/metrics` or `/readyz`. The server's origin check compares the `Host` header with the page's origin, so the proxy must pass `Host` unchanged.
- HPA: the Deployment must leave out `replicas` when autoscaling is on (the template has no such condition yet), and the schema's rule for several pods must look at `autoscaling.minReplicas` too.
- The schema has `additionalProperties: false`, so every new value needs a schema entry; `check_chart.py` renders the `ci/` files, so each new feature needs one.

## Phase 8g-3c-4g - the two Dependabot security updates applied (done)

13 Dec 2026, from `TetriZZ_phase8g3c4f.zip` as pushed (the owner's message: it went green this time, and "if it needs an update then give it"). The page and the server are unchanged.

### What happened

- The push of 8g-3c-4f gave one CI run (`CI #25`, 9m9s, green) with the Pages deploy as its last job; there is no separate Pages run any more.
- The owner turned on Dependabot alerts, security updates and grouped security updates in the repository settings. Dependabot then opened pull request #12 (`cross-spawn` 7.0.6 to 7.1.2) and #13 (`minimatch`, with `eslint` and `typescript-eslint`), each with a green CI (21 of 21 checks). The rows named `Dependabot Updates ... for cross-spawn` and `... for minimatch` in the Actions list are GitHub's own runs, not workflows of the repository; the monthly check of the Actions ran once because `dependabot.yml` had changed and opened nothing. These runs do not start on a push: they follow the schedule, a new advisory, or a change of `dependabot.yml`.
- `npm audit` on the zip finds exactly these: `cross-spawn` 7.0.0 to 7.1.0 (three advisories, command injection on Windows, rated critical) and `minimatch` up to 11.0.7 (two advisories, moderate), plus `eslint` and `typescript-eslint` as the packages that carry `minimatch`. `npm ls --omit=dev` is empty: all of them are development tools and none is in the shipped game.

### What changed

- `package-lock.json` only, by `npm audit fix` after a registry lookup: `cross-spawn` 7.1.2 (the 8.0.0 major was not taken), `minimatch` 11.0.13, `eslint` 10.17.0, `typescript-eslint` 8.75.0. `package.json` is unchanged and `npm audit` reports 0 vulnerabilities (10 before).
- Checked here: `format:check`, lint (0 errors, the same 77 warnings as before), type check, `build:all` (the single file has the same size), the harness checks, and the unit tests with Postgres and Redis: 1199 of 1200 pass; the one failure is the check that both Valkey and Redis are installed, and only Redis is in this sandbox (CI builds Valkey).
- The pull requests were not merged on GitHub on purpose: the owner pushes whole zips, and a zip with the old lockfile would silently undo a merge. This zip carries the same fix, so Dependabot closes both pull requests once it is pushed.

### To do by hand

- Push the zip; expect one green CI run. Pull requests #12 and #13 should close by themselves (close them by hand if they are still open a day later).
- Not part of this step: the planned update of the other npm packages (Prettier 3.10 wraps one line of `fa.ts` differently; see 8g-3c-4f).

## Phase 8g-3c-4f - the red CI read and fixed, deploy gated by CI, Dependabot cut down (done)

13 Dec 2026, from `TetriZZ_phase8g3c4e.zip`, a screenshot of the Actions list and the log archive of run `.../runs/49003132048` (CI of the push of 8g-3c-4e). The page and the server are unchanged.

### What happened

- The log archive answers the question left open in 8g-3c-4e: main is red by its own fault, not by the pull requests'. Eleven of the twelve jobs of the roll-up are green (`check`, `ci-coverage`, `lint-shell`, all seven `regression-*` jobs, `deploy-stack` in all five variants); `ci-result` is red because of one job, `deploy-files`, which failed 20 seconds in: `tests/harness/check_deploy.py` said `pages.yml: not pinned to a version`. Its regular expression (`@v\d+(\.\d+)*$`) wanted a version tag. 8g-3c-4d had pinned every action to a full commit with the version in a comment, which is stricter, and the check was not changed with it. The screenshot comparison's error line is its own `continue-on-error`.
- The three Dependabot pull requests run the same tree, so the same stale check fails in them (inferred, their logs were not read): the compose and pip pull requests ran 9 to 10 minutes, all jobs, and were red at the end. The npm pull request (13 updates) was red after 1m55s for a second reason, reproduced locally with `npm update`: Prettier 3.9.10 to 3.10.2 wraps one long Persian line of `apps/web/src/i18n/locales/fa.ts` differently, so `format:check` fails in `check` and every job after it is skipped. Lint, type check and the build passed with all 13 updates.
- Also found: `Deploy to GitHub Pages` ran green on the same commit whose CI was red, because `pages.yml` started on its own on every push. A commit that failed CI was published.

### What changed

- `tests/harness/check_deploy.py`: the pin check covers every `uses:` of every workflow and of the composite action (27 actions in 3 files) and requires a full 40-character commit; `@v4` and `@main` fail. A second check fails when `pages.yml` can start from a push or pull request, or when `deploy-pages` in `ci.yml` loses `needs: ci-result`, the main-only condition or its permissions. Both were run against a broken copy and fail as they should.
- `.github/workflows/ci.yml` gets a last job `deploy-pages` (`needs: ci-result`, push to `main` only) that calls `pages.yml`; `.github/workflows/pages.yml` triggers on `workflow_call` and `workflow_dispatch` only, so a push gives one run with the deploy as its last box, and Run workflow still works by hand. Repository variables are read through the `vars` context, which GitHub documents for called workflows (the four `TETRIZZ_` settings are checked as before).
- `.github/dependabot.yml`: only the GitHub Actions remain, one pull request a month. Versions of npm packages, pip packages and images are updated by hand once per phase (latest stable looked up first), security updates come from the repository settings (Dependabot alerts and security updates). README, `docs/DEPLOYMENT.md` and the CHANGELOG say so.

### To do by hand

- Close pull requests #9, #10 and #11 (or comment `@dependabot close`); they were made under the old settings and #11 also needs a Prettier reformat that belongs in a planned update.
- Settings, Advanced Security: turn on Dependabot alerts and Dependabot security updates.
- Push the zip. Expected: one CI run per push, green, with `Deploy to GitHub Pages` as its last box; the first run after the change is the proof that the called workflow reads the repository variables (open the site and check that online rooms use Supabase if the two Supabase variables are set).
- Optional: Settings, Branches, require `CI result` on `main`.
- Planned update of npm packages (not part of 8g-3c-4f): `npm update`, then `prettier --write` on `fa.ts` (3 lines), then the full checks.

## Phase 8g-3c-4e - Dependabot made quiet (done)

12 Dec 2026, from `TetriZZ_phase8g3c4d.zip` and a screenshot of the Actions list. Only `.github/dependabot.yml`, `README.md`, `CHANGELOG.md` and this file changed.

### What happened

- Dependabot opened eight pull requests within minutes of the push (#1 to #8): node-exporter, Prometheus, Playwright, Alloy, numpy, Grafana, the npm minor-and-patch group (17 updates) and TypeScript 6.0.3 to 7.0.2. GitHub checks at once when `dependabot.yml` is added or changed (its documentation says so); 8g-3c-4d had said "within a week", which was wrong.
- Each pull request ran the whole CI: 19 jobs and about 44.5 runner minutes (measured from the log archive of run `.../runs/48979459854`; the layout before 8g-3c-4c used about 40, an estimate from the old job's 28m 37s plus `check` and the deploy jobs). A free account runs 20 jobs at once. Eight runs are about 356 runner minutes on 20 places, which is about 18 minutes, and the screenshot shows 16 to 19. By the same arithmetic the old layout would have queued about as long (about 16 minutes); the split costs about 10 percent more runner time, and the 9 minute result holds only while runs do not overlap.
- All eight runs are red. The screenshot cannot say why. Some may be right (a TypeScript major, a Playwright bump that changes the Chromium the goldens were recorded with, an image bump the stack check rejects). A node-exporter bump cannot touch the browser checks, so if that run is red in `check` or `regression-*`, main is red too. Nothing was assumed; the log of the CI run of main after 8g-3c-4d (the check of the cluster stack fix) and of pull request #1 are needed.

### What changed

`.github/dependabot.yml`: `open-pull-requests-limit: 1` per ecosystem, minor and patch updates in one group per ecosystem, a weekday for each ecosystem (Monday actions, Tuesday npm, Wednesday pip, Thursday Docker, Friday compose), `cooldown.default-days: 7`, and the major versions of npm, pip, Docker and compose ignored (the actions' majors still come, alone). Security updates are not limited by any of it. The option names were checked against GitHub's Dependabot options reference; the file was read back with PyYAML and Prettier. Dependabot itself was not run.

### To do by hand

- Close the eight open pull requests (they were made under the old settings). The new settings open grouped ones on their weekdays.
- Send the two logs named above.

## Phase 8g-3c-4d - the cluster stack job fixed, the CI hardened (done)

12 Dec 2026, from `TetriZZ_phase8g3c4c.zip` and the log archive of run `.../runs/48979459854`. The page and the server are unchanged. The owner also asked whether this is the way professional projects do it, and to do it that way where it is not.

### What the first parallel run showed

- Wall time 9m 18s (13:24:15 to 13:33:32), against 32 minutes. `check` 3m 16s; the browser jobs 2m 7s to 3m 49s, except `regression-relay` at 5m 52s, which decided the end of the run. All nine browser jobs were green and the screenshot job was informational as before.
- `check` by step: Redis and Valkey 67s (the Valkey build), `npm test` 81s, containers 15s, `npm ci` 8s, format 7s, lint 4s, typecheck 4s.
- Red: `deploy-stack (cluster)`. In its log the stack came up and every health check was `ok`, then `== backup, then restore it` printed `backing up SQLite`, `sqlite-backup: no database at /data/sqlite/tetrizz.db` and `ERROR: the snapshot failed`. A stack with PostgreSQL ran the SQLite branch of `backup.sh`.
- The summary job `regression` was green (all nine of its needs succeeded) while the run was red, because the stack jobs were not among its needs.

### Cause

`scripts/lib.sh` `detect_driver` was `docker compose config --services 2>/dev/null | grep -qx postgres` in scripts that run under `set -o pipefail`. `grep -q` stops at the first match; `docker` writes the service names one at a time, sorted, and `postgres` is followed by `prometheus`, `server` and `valkey` in the cluster stack, so docker dies of SIGPIPE on a later write and the pipeline fails whenever grep has already gone. The failed pipeline took the `else` branch: "sqlite". It depends on timing, which is why the earlier runs of the same stack passed. `check_stack.sh` already had a comment about the same mistake with `curl | grep -q` (exit 23).

How sure: the log shows the symptom and rules out a missing PostgreSQL service; the mechanism is reproduced here with a stand-in for docker that writes the names the way the real one does (the test fails on the old function with "sqlite", passes on the new one). It was not reproduced with real Docker. The standard error of that command was thrown away (`2>/dev/null`), so the log cannot say which of the two ways the pipeline failed.

### What changed

- `scripts/lib.sh`: the list is read into a variable first (`services=$(docker compose config --services)`) and searched afterwards; when `docker compose config` itself fails the script stops with `cannot read the compose configuration`, and docker's own message is no longer hidden. `restore.sh` uses the same function and gets the same fix.
- `tests/server/deploy-scripts.test.ts`: four tests of `detect_driver` run as `backup.sh` runs it (`pipefail`, `errexit`): postgres in the middle of the list, no postgres, a service named `postgres-exporter` is not postgres, an unreadable configuration is an error. The first and the last fail on the old function.
- `tests/harness/check_stack.sh`: the two `| head -n 1` (the first backup file, the compose network) rewritten without an early-exiting pipe (`find -print -quit`; the list taken whole and cut). ShellCheck is clean on all seven shell scripts.
- `ci.yml` and the action: every action pinned to a full commit with the version in a comment (looked up live with `git ls-remote`: checkout 7.0.1, setup-node 7.2.0, setup-python 7.1.0, upload-artifact 7.0.2, download-artifact 8.0.2, cache 6.1.0, upload-pages-artifact 5.0.0, deploy-pages 5.0.1); `concurrency` (a newer push to a pull request cancels the older run, runs on `main` finish); `timeout-minutes` on every job; a `lint-shell` job (ShellCheck, installed when the runner lacks it); Valkey built once and kept with `actions/cache` (one `VALKEY_VERSION` in the job's `env`, which `deploy-cluster.test.ts` now reads); `ci-result` replaces the summary job `regression` and needs every job but the screenshots, printing each job's result.
- `.github/dependabot.yml` (new): weekly updates for the actions (also the local action), npm, pip (the harness), the Dockerfile and the compose files.
- Rebalanced by the measured step times: the backend check moved from `regression-relay` to `regression-multi-file`, the update check (it needs Node) from `regression-relay` to `regression-single-file`. Expected, from the measured step times: the longest browser job about 3m 45s (the third string-table shard), the relay job about 3m 10s.
- `README.md`, `CHANGELOG.md`.

### Verified here

- The four new tests (13 in the file), `deploy-cluster.test.ts` (5), `check_ci_coverage.py` (26 checks), `npm run format:check`, `typecheck`, `lint` (0 errors, 77 warnings), actionlint 1.7.12 with ShellCheck, ShellCheck 0.11.0 on all seven scripts. The summary job's script run against three cases (all success, one failure, a skipped job): 0, 1, 1.
- Not run here: GitHub, Docker (the stack jobs), the Valkey cache path (the build and the copy to `$RUNNER_TEMP/valkey-server`; the first run is a miss and saves it, the second restores it), Dependabot.

### Read in the next CI run

- Expected wall time: `check` about 2m 30s on a cache hit (3m 16s minus about 45s; the first run builds and saves) plus the longest browser job about 3m 45s: roughly 6 to 7 minutes. An estimate.
- `deploy-stack (cluster)` green. If `backup.sh` still reports SQLite, docker's own error is now in the log.
- The job to require in a branch rule is `CI result` (a repository setting, not something the code can set). Until it is set, nothing stops a red run from being merged.
- Dependabot: it did not wait a week; it opened eight pull requests within minutes (see 8g-3c-4e). The sentence that was here was wrong.

### Not done, on purpose

- Pinning the runner image (`ubuntu-24.04` instead of `ubuntu-latest`): predictable, but someone must raise it by hand before the image is retired, and `ubuntu-latest` is 24.04 today.
- Running actionlint in CI: it would be one more tool downloaded in a job; used here once by hand.
- Keeping the failure screenshots and traces of the browser checks as run artifacts: the harness does not write them to a fixed folder yet.
- A retry of failed jobs: the one failure of this run was a bug; a retry would have hidden it.
- Fifteen `check_*` scripts of `tests/harness` that are in no job (listed in 8g-3c-4c) are still not in CI.

## Phase 8g-3c-4c - the browser harness in parallel jobs (done)

12 Dec 2026, from `TetriZZ_phase8g3c4b.zip`. The page and the server are unchanged.

### What the owner reported

- The CI run of 8g-3c-4b (`.../runs/48910212485`) was green and took 32 minutes: `check` 3m 24s, then `regression` 28m 37s (it waits for the builds of `check`); `deploy-files` (1m 48s) and the five `deploy-stack` jobs run beside `regression` and finish first. The last green run before Phases 9 and 10 (8f, 22 Nov) had a `regression` of 9 minutes.
- The owner asked for the speed-up (the three measures listed after the run) and then to continue from this file. The Phase 9 decision "keep one job until there are contributors" is replaced by this part.

### Where the time goes

Seconds in this sandbox (one CPU, the default waits), per check. They are weights for balancing, not runner times: the checks add up to about 34 minutes here and `regression` took 28.6 minutes on the runner with `HARNESS_SLOWDOWN=2`.

| Check                                                                                                                       |            Seconds |
| --------------------------------------------------------------------------------------------------------------------------- | -----------------: |
| `check_i18n.py`, all 14 parts (641 in all)                                                                                  |  5 to 100 per part |
| `verify.py` on one build: fixtures 3, solo 126, vs 50                                                                       |                179 |
| `verify.py --part screens` (informational)                                                                                  |                138 |
| `check_persian.py`: desktop 34, phone 41, the rest 147                                                                      |                222 |
| `check_keyboard_nav.py`, `check_a11y.py`, `check_rtl_layout.py`, `check_dialogs.py`                                         |    119, 82, 75, 68 |
| `check_update_flow.py`, `check_backend_pick.py`                                                                             |             65, 51 |
| the four relay checks                                                                                                       |      42, 9, 40, 34 |
| `check_language_picker.py`, `check_ui_smoke.py`, `check_offline_site.py`, `check_settings_io.py`, `check_network_config.py` | 29, 25, 25, 21, 19 |

The string table is 31 percent of the total (the earlier estimate of a third held).

### The jobs

Every job of `regression-*` needs `check`, downloads its `builds`, and runs with `HARNESS_SLOWDOWN=2`. Sandbox seconds of checks per job:

| Job                                                                                                   |    Seconds |
| ----------------------------------------------------------------------------------------------------- | ---------: |
| `regression-multi-file`: `verify.py` on `builds/dist`, network config, offline site                   |        223 |
| `regression-single-file`: `verify.py` on the single file, UI smoke, settings                          |        225 |
| `regression-relay` (Node): four relay checks, backend pick, update flow                               |        241 |
| `regression-ui` (Node): keyboard, accessibility, language picker                                      |        230 |
| `regression-layout`: right-to-left, Persian desktop and phone                                         |        150 |
| `regression-persian-table`: Persian `rest`, dialogs                                                   |        215 |
| `regression-i18n` (three shards of `PARTS`: 211, 210, 220)                                            | 210 to 220 |
| `regression-screens`: screenshot comparison, a step that cannot fail the job                          |        138 |
| `ci-coverage`: needs no build, runs while `check` does                                                |      a few |
| `regression`: fails unless every job above (and `check`) succeeded; a skipped job counts as a failure |       none |

`regression-screens` is not in the needs of `regression`: it is informational, as the step was. `regression` keeps the name of the old job, so a branch rule can require it alone.

### What changed

- `.github/workflows/ci.yml`: the one `regression` job became the jobs above. `check`, `deploy-files` and `deploy-stack` are untouched. Every new job has a `timeout-minutes`.
- `.github/actions/harness/action.yml` (new): download the builds, Python 3.12 with the pip cache, `pip install`, Chromium restored from `actions/cache@v6` (key: the runner and the hash of `tests/harness/requirements.txt`, which pins Playwright; on a hit only `playwright install-deps` runs, on a miss `install --with-deps`), and with `node: "true"` Node from `.nvmrc` and `npm ci`. Node is asked for only by the three checks that need it (`check_update_flow.py` builds the site, `check_language_picker.py` builds its own page, `check_a11y.py` reads `node_modules/axe-core`). `actions/cache` v6 (6.1.0) was looked up live.
- `tests/harness/check_i18n.py`: `--part <name>` (repeatable); the setup block of the old `main` is the part `table`, and the 13 other `*_values` functions are parts; with no option every part runs in the old order. A part name that does not exist or a bare `--part` is a usage error.
- `tests/harness/check_persian.py`: `--only rest` runs the sections that are not tied to a size; `--only desktop` and `--only phone` are as before. The three together are the 129 checks of a plain run (29, 33 and 67).
- `tests/harness/check_ci_coverage.py` (new, PyYAML): fails when a script a job runs is missing, a part of `check_i18n.py` is in no shard or in two, `check_persian.py` is not run once each for desktop, phone and rest, `verify.py` is not run for fixtures, solo and vs on both builds plus screens once, one of the 15 whole checks (the list at the top of the script) runs not exactly once, or a job runs a Node check without `node: "true"`.
- `README.md` (a Continuous integration section) and `CHANGELOG.md`.

### Verified here

- actionlint 1.7.12 (with shellcheck) finds nothing in `ci.yml` and `pages.yml`; the local action's input is checked by it.
- `check_ci_coverage.py` passes on the workflow (26 checks) and fails, naming the cause, for nine deliberate breaks of a copy: a part dropped from a shard, a part in two shards, an unknown part, the Persian `rest` step turned into a second `phone`, `node` turned off in `regression-ui`, a mistyped script name, the screenshot part dropped, `solo` dropped from the single-file loop, and the shard step without `--part`.
- Every part of `check_i18n.py` run alone: all pass (27, 32, 24, 32, 39, 61, 16, 15, 17, 19, 13, 20, 28 and 66 checks, 409 in all; the first six are the 215 checks the 10e-4e-2 notes mention). The shard step run from the workflow file with three parts: 65 of 65.
- Each check of the other groups, with the arguments the workflow gives (on `apps/web/dist` and `dist-single` instead of `builds/`): all pass, except the screenshot comparison, which fails here as before (the sandbox's fonts, known gap).
- Not run here: GitHub itself (the Playwright cache, the artifact download, the gate job's `join(needs.*.result)`), a whole group in one go, and `check` (unchanged).

### Read in the next CI run

- The wall time: `check` (3m 24s, unchanged) plus the slowest group. My estimate was 10 to 14 minutes in all; it is an estimate, not a measurement. The step times of the jobs now show where the rest of the time is.
- The first run has no browser cache, so every job downloads Chromium and tries to save it (the losers log a warning that the cache is reserved); the second run restores it.
- A run now starts 16 jobs at once after `check` (10 `regression-*`, `deploy-files`, five `deploy-stack`); a free account runs 20 at once, so two overlapping runs make some jobs wait.
- `check` is still the first 3.4 minutes of every run and no step time of it is known. If its log shows the Valkey build as a large part, caching the built binary is the next saving. `HARNESS_SLOWDOWN` stays 2: lower it only after the jobs have been green for several runs.
- Fifteen scripts in `tests/harness` that start with `check_` are in no job of `ci.yml`, before and after this part: `check_bot_lobby`, `check_bot_pps`, `check_bot_worker`, `check_cluster.mjs`, `check_dropdown`, `check_fixtures`, `check_hidden_tab`, `check_lan_text`, `check_motion_setting`, `check_online_lobby_text`, `check_perf_overlay`, `check_server_real`, `check_server_room`, `check_solo_lowfps` and `check_telemetry`. Earlier notes say some are run by hand; none was added or removed here.

## Phase 8g-3c-4b - the second CI run of 8g-3c-4 (done)

12 Dec 2026, from `TetriZZ_phase8g3c4a.zip`. The page and the server are unchanged.

### What the run showed

- `.../runs/48872203050`: `check` (85 files, 1280 tests), `deploy-files` and `deploy-stack` lite, postgres, monitoring, analytics and cluster passed. The cluster variant ran as containers for the first time: three servers and Valkey healthy, backup and restore, the monitoring checks.
- `regression` failed at `check_update_flow.py`, 6 of 15: no new version was found in any of the three situations. The check came with Phase 9b, after the 8f run, so this was its first run in CI. The steps before it, and the ones of Phase 8g-3c-4a's list, passed.

### Cause

- Chromium's update check for `sw.js` sends `If-Modified-Since` with the date of the old file. Python's `SimpleHTTPRequestHandler`, which the check serves the two builds with, answers 304 when the file's modified time, cut to the second, is not later than that date. The two builds end about a second apart in this sandbox and in the same second on the runner, so the new `sw.js` counted as unchanged. The page is not at fault: a real deploy changes the file's validator.
- Reproduced here by setting the second `sw.js` to the first one's second: the same nine failures as in CI, and 6 of 15. A request log of the test server (what the browser asked, what was answered) is what showed it.

### What changed

- `tests/harness/check_update_flow.py`: the test server drops `If-Modified-Since` and `If-None-Match` before it answers, so it always sends the file.

### Verified here (Node 26.13.1, npm 11.20.0 as on the runner)

- The check from a clean checkout and from a git clone as a user without root rights: 15 of 15 (both passed before the fix too, which is why the sandbox never showed it). With the second `sw.js` set to the first one's second: 6 of 15 before the fix, 15 of 15 after it.

## Phase 8g-3c-4a - the first CI run of 8g-3c-4 (done)

11 Dec 2026, from `TetriZZ_phase8g3c4.zip`. The page and the server are unchanged.

### What the run showed

- `check` failed at `npm run format:check`. The step that builds Valkey extracted and built `valkey-9.2.2/` in the checkout, so `prettier --check .` read about 500 of Valkey's files and one of its HTML files did not parse. Nothing after that step ran, and the jobs that need `check` (`regression`, `deploy-files`, `deploy-stack`) were skipped. The step had never run before: it came with 8g-2a.
- This was the first CI run since Phase 8f (22 Nov), so everything in between met CI for the first time. Running the skipped steps here found three more faults, all in checks and not in the page.

### What changed

- `.github/workflows/ci.yml`: Valkey is fetched and built in `$RUNNER_TEMP` (and `curl -f`), so that the format and lint steps never see it.
- `tests/harness/check_fixtures.py`: the saved texts are compared without the "‹ " of BACK. The stylesheet draws that arrow since Phase 10e-4, and `innerText` never holds what a stylesheet draws. This is not the sandbox's Chromium, as earlier notes here said: the check fails in any Chromium, and the `regression` job would have stopped at its first step.
- `tests/harness/dump_game_text.py` and `dump_lobby_text.py` (read by `check_i18n.py`): GHOST PIECE and TARGET STRATEGY are lists now, so the old clicks only opened the list. The "leave Options" window never appeared and the strategy never changed. They now pick an entry from the list. The strategy button exists on every setup screen; the one on screen is clicked, because a list cannot open from a hidden button.

### Verified here (Node 26.13.1, as the runner used; Valkey 9.2.2, Redis 7.0.15, PostgreSQL 18.7; Chromium and Playwright 1.63.0)

- The Prettier failure reproduced first. The new install step ran as written, with `RUNNER_TEMP` set.
- `check`: Prettier, ESLint (0 errors, 77 warnings), typecheck, 1280 tests in 85 files with `TEST_REQUIRE_STORE=1`, `REQUIRE_ANALYTICS_TESTS=1` and `TEST_POSTGRES_URL` (run as a user without root rights), both builds.
- `regression`, every step but the screenshot comparison: `verify.py` fixtures, solo and vs on both builds; the network, offline, update, relay and backend checks on the multi-file build; ui smoke, settings, dialogs, keyboard, a11y, language picker, right-to-left (148) and Persian (129) on the single-file build; `check_i18n.py` in its 14 parts (409 checks, because the whole run is longer than the sandbox's 5 minutes).
- `deploy-files`: `check_deploy.py` with Caddy 2.11.9, promtool 3.13.7, Loki 3.7.11, Alloy 1.21.2, amtool 0.35.1, Docker Compose 5.8.1 and ShellCheck 0.9.0, nothing skipped; `check_front_door.py` with the real Caddy.
- The Valkey start command of `compose.cluster.yaml` run for real: it starts, the health check answers, `noeviction` and no saving are set.
- Not run: `deploy-stack` (no Docker and no image registry here; the `cluster` variant has still never run as containers) and the screenshot comparison (informational in CI).

### Seen

- `npm audit`: 10 findings (9 moderate, 1 critical), all in the ESLint tooling (eslint, typescript-eslint, minimatch, cross-spawn). `npm audit --omit=dev` finds none. `npm audit fix` would change only `package-lock.json`; not done here, so that a CI fix stays a CI fix.
- `check_dropdown.py` and `check_motion_setting.py` are not run by CI (not run here either).

## Phase 8g-3c-4 - several servers with Compose, real-process tests (done)

11 Dec 2026, from `TetriZZ_phase8g3c3.zip`. The room server's code is unchanged but for a header comment.

### What changed

- `compose.cluster.yaml` (after the PostgreSQL file): `server` with 3 replicas and `BACKPLANE=redis`, a `valkey` service (`valkey/valkey:9.2.2-alpine3.25`, released 9 Dec; password read from stdin, nothing on disk, `noeviction`). Leaving PostgreSQL out is a Compose error.
- The Caddyfile is unchanged: `server` resolves to all three and Caddy resolves for each new connection.
- `compose.cluster.monitoring.yaml` puts `deploy/prometheus/prometheus.cluster.yml` (DNS discovery) over `prometheus.yml`; `rules-cluster/` adds `TetrizzFewerServers` and `TetrizzNoServer`, because a stopped container leaves DNS and `up == 0` cannot see it.
- `tests/server/cluster-process.test.ts` (and `helpers/server-process.ts`): the built server as three real processes with Valkey and Redis (PostgreSQL with `TEST_POSTGRES_URL`, else a shared SQLite file as a stand-in): concurrent first start, SIGTERM, SIGKILL with page-like rejoins, one job holder.
- `tests/harness/check_cluster.mjs` (a player's view) and the `cluster` variant of `check_stack.sh` and CI; `check_deploy.py` renders the two new combinations; `tests/server/deploy-cluster.test.ts`.
- `scripts/lib.sh` `wait_ready` looked at the first container of a service only; it now waits for all.
- CI builds Valkey 9.2.2 (was 9.2.1).

### Verified here (Node 26.15.0, Valkey 9.2.2, Redis 7.0.15, PostgreSQL 16)

- typecheck, ESLint (no errors), Prettier; 854 unit tests (68 files) and 425 server tests (17 files, 1 skipped) pass; both builds.
- The process tests pass with PostgreSQL and with SQLite. A killed owner: a rejoin gets no answer until the heartbeat expires (10 s default), then the socket is closed and the next join succeeds; never a refusal.
- `check_deploy.py` with Docker Compose 5.8.1, promtool 3.13.7 and PyYAML 6.0.3; shellcheck; the Valkey start command run for real.
- `check_cluster.mjs` against three processes behind Caddy 2.11.9 (fixed upstreams in place of Docker DNS): back 0.1 s after SIGTERM, 10 to 13 s after SIGKILL.

### Seen, and not explained

- The first local run of `check_cluster.mjs` failed once: an event the host sent just after the guest's `joined` did not reach the guest. Not reproduced in about 90 further runs (cold starts and CPU load included). No frames were kept from that run; the script now prints the receiver's inbox. If CI shows it, look first at whether the guest's copy of the room was wrongly adopted (host shown `away` in its roster).
- A process killed within milliseconds of making a room can leave it without a snapshot; that room is then not adopted.

### Not done

- No cluster container was started (no Docker here). The first CI run of `deploy-stack (cluster)` proves the images, Valkey under `read_only`, Docker DNS spreading connections and the Prometheus discovery.
- `compose up` replaces the three servers together; rolling updates come with the chart.
- The server accepts `BACKPLANE=redis` with SQLite; the compose file and (8g-4) the chart's schema keep that combination out.

## Phase 8g-3c-3 - cluster alerts (done)

10 Dec 2026, from `TetriZZ_phase8g3c2.zip`.

### What changed

- `deploy/prometheus/rules/tetrizz.yml`, new group `tetrizz-cluster`: `TetrizzBackplaneDown` (2 min, critical), `TetrizzNoJanitor` and `TetrizzTwoJanitors` (5 min), `TetrizzLeaseLost` (more than 3 in 30 min), `TetrizzRoomsAbandoned`. No rule for adopted rooms: every planned restart hands rooms over, so it would fire at each deploy.
- `TetrizzMaintenanceStalled` reads `max by (job, exported_job)`; `TetrizzConnectionsRefused` is `sum by (job, instance)`; `TetrizzServerDown` names the instance.
- Alertmanager: `TetrizzServerDown` inhibits only with `equal: [instance]` (before, one dead process would have muted the database and lag alerts of all the others); `TetrizzBackplaneDown` inhibits `TetrizzNoJanitor` and `TetrizzLeaseLost` (`equal: [job]`).
- **A bug of 8g-3c-2, not in its notes:** a process that lost the lease went on exporting its last database size, row counts, today figures and retention cut level, so alerts could fire (or stay) on numbers nobody refreshed and panels showed two values. `janitor.status()` now reports them only while `mayRun` holds. Run counts and last-success times stay.
- Dashboards: one number per cluster (`max(...)` for janitor figures, `sum(...)` for connections and rooms). With one server the values are the same as before.
- With `BACKPLANE=redis` the owner's messages carry the process id after `SERVER_NAME`; the digest says its "now" figures are those of this process.
- The crash test of 8g-3c-2 had a race (`lost: 1` is counted at the crashed process's next tick, up to a third of the lifetime after the new holder appears; the test waited 300 ms of a possible 500). It failed once in a full run here; it now waits for the count.
- Versions (looked up 10 Dec 2026): Node 26.13.1 to 26.15.0 in the `Dockerfile` (security release of 9 Dec, 17 CVEs; the official image tag exists), Caddy 2.11.7 to 2.11.9, Prometheus 3.13.5 to 3.13.7 (LTS line), Alertmanager 0.35.0 to 0.35.1, Loki 3.7.9 to 3.7.11; `ci.yml` and `docs/DOCKER.md` follow.

### Verified here (Node 26.15.0)

- 68 non-server test files, 854 tests; server tests 353 passed against Valkey 9.2.2 and Redis 7.0.15, 34 skipped (PostgreSQL ones, none installed). Typecheck, lint, Prettier clean.
- promtool 3.13.7: 23 rules, unit tests; six deliberate breaks of the new expressions were each caught. `check_deploy.py` with Caddy, promtool, amtool and Loki; `check_front_door.py` through Caddy 2.11.9.
- End to end, not part of the repo: two built servers, Valkey, Prometheus 3.13.7 and Alertmanager 0.35.1 with the repo's rules (`for:` cut to 6 s). Quiet when healthy; frozen store: two `BackplaneDown`, `NoJanitor` suppressed; recovery clears and leaves one holder and one database-size series; a second key prefix: `TwoJanitors`; a killed process: `ServerDown` only; the new inhibition mutes only the same instance. All 61 dashboard queries ran.

### Not done

- `TetrizzRoomsAbandoned` and `TetrizzLeaseLost` were only exercised by rule unit tests, not by a real stall.
- No panels for the cluster metrics themselves (holder, store up, adopted rooms).
- Docker not available: no image was built or started (`deploy-stack` in CI does that).
- Newer minor releases seen and left: Grafana 13.4.0 (pinned 13.3.1), Alloy 1.22.1 (1.21.2), node exporter 1.13.1 (1.12.1). PostgreSQL 18.7 and Valkey 9.2.2 are current.

### Notes for 8g-3c-4

- `deploy/prometheus/prometheus.yml` scrapes the one static target `server:8787`. A cluster compose file needs each process scraped by itself (`dns_sd_configs` on the service name), or the cluster rules see only one of them.
- Shared PostgreSQL (`DB_DRIVER=postgres`) and a Valkey with a password; leave `POD_ID` unset; the front door must send `/ws` and `/api` to any of the processes.
- Real SIGTERM and `kill -9` against child processes are still to do; the tests call `shutdown()` and `crash()`.

## Phase 8g-3c-2 - jobs that run on one process at a time (done)

Built in a chat of 10 Dec 2026 from the Phase 8g-3c-1 zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3c-2). Delivered as `TetriZZ_phase8g3c2.zip` with `TetriZZ.html` (rebuilt with `build:single`; no file of `apps/web` changed). Versions, all looked up live: Node 26.14.0 (the latest LTS; the npm registry has nothing newer, and the security release announced for 9 Dec 2026 was not out), installed from the npm `node` package into a local prefix; Redis 7.0.15 from apt; Valkey 9.2.2 built from source (the tags 9.2.3, 9.2.4 and 9.3.0 do not exist). No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts`.** `LeaseStore` with `acquire(name, holder, ttlMs)` (takes a free lease, extends the holder's own, refuses another holder's; resolves to whether the caller holds it afterwards) and `release(name, holder)` (only for the holder). `Backplane.leases?` is optional. `createMemoryLeaseStore(clock)` for tests. A claim that happens once (the digest of a day) is the same call that nobody renews.
- **`apps/server/src/backplane-redis.ts`.** `RedisBackplane.leases`: key `{prefix}:lease:<name>` holding the holder's id; one script takes or extends (`SET ... PX` when free, `PEXPIRE` for the holder, 0 for another), one script deletes only for the holder. Arguments are checked (name, holder, a lifetime of at least 1 ms, rounded up). A store that cannot answer makes both calls reject.
- **`apps/server/src/lease.ts` (new).** `createLease` keeps one named lease for this process: an attempt at once and then every third of the lifetime (never more often than every 250 ms), concurrent attempts share one question. `held()` is judged by the clock: true only while the last successful answer is inside its lifetime, counted from before the question was sent. A refusal ends holding at once, a store that cannot be asked changes nothing until the lifetime is over (then `onLose` runs at the next attempt). `stop()` gives the lease back (cut at 3 s) and never takes it after that.
- **`apps/server/src/janitor.ts`.** `mayRun` (the gate on both timed passes) and `takeOver()` (settle pass then live pass now; does nothing before the first scheduled run, because that run is the same thing, and nothing when the janitor is off). Ad-hoc `rollup(day)` (used by the digest) is not gated.
- **`apps/server/src/app.ts`, `config.ts`, `alerts.ts`, `metrics.ts`.** With a backplane that has `leases` and a database the app makes the `janitor` lease (holder: the process id) and starts it with the janitor; the janitor's `mayRun` is the lease's `held()`; acquiring calls `takeOver()`. `shutdown()` gives the lease back first thing (alongside the hand-over of rooms) so the next process does not wait for it to run out; the app exposes `janitorLease`. The digest: `claimDigest(day)` takes `digest:<day>` for 2 days under this process's id; the first process wins, the others set that day as done; a store that cannot be asked leaves the day open and the next check (every minute) asks again. Setting `LEASE_SECONDS` (15, from 3 to 300). Metrics `tetrizz_lease_held{lease}`, `tetrizz_lease_acquired_total`, `tetrizz_lease_lost_total`, `tetrizz_lease_failures_total` (no store commands at a scrape; they read local state).
- **`docs/SERVER.md`, `CHANGELOG.md`.** The setting and the paragraph "Jobs that run on one process at a time".

### Tests

- `tests/helpers/lease-contract.ts` (6 tests, run by the memory store in `tests/unit/lease.test.ts` and by Redis on Valkey and on Redis): first holder wins and keeps it, leases are independent, an unrenewed lease runs out, a renewal counts from the moment it is asked, release only for the holder, 20 simultaneous holders give exactly one winner.
- `tests/unit/lease.test.ts` (13 on `createLease`): acquire once and renew without telling again, refused while another holds it, loses it when the store says so, keeps holding through a dead store until its own lifetime is over and takes it again when the store returns, a slow answer does not stretch the lifetime, concurrent attempts are one question, stop gives it back and later calls do nothing, an attempt in flight does not win after a stop, a release that never answers is cut at 3 s, a failing release is reported, the timer, the 250 ms floor.
- `tests/server/backplane-redis.test.ts` (6 per store besides the contract): key, value and expiry, expiry moved by a renewal, release by another holder leaves it, two processes, invalid arguments write nothing, a fractional lifetime rounded up, leases do not touch rooms or the public list, a dead store rejects.
- `tests/server/janitor.test.ts` (4): nothing runs while another process holds the lease and runs when it may, `rollup` ignores the gate, `takeOver` only after the first run, not on a disabled janitor. `tests/server/alerts.test.ts` (1): the digest only where the claim is won, once per day, asked again after a store error. `tests/unit/server-config.test.ts` (1): `LEASE_SECONDS`.
- `tests/server/server-cluster.test.ts` (5 per store, real servers and sockets): one of three servers holds the lease and runs the jobs, the others run nothing, and when the holder stops the next takes it and runs both passes within seconds (timers of a minute, so only a take-over can do it); a crashed holder's lease passes on and a 5 ms sampler never sees two holders; `/metrics` shows who holds it; one digest from three servers and none from a fourth that looks later; no lease for a lone server or one without a database.
- Ten deliberate breaks, each failing at least one test (the file was restored after each): the janitor ignoring `mayRun` (4), the lease script giving the lease to anyone (14), release without a holder check (4), `held()` ignoring the clock (3), `stop()` not releasing (4), the lifetime counted from the answer (1), no digest claim in the app (2), the digest sent without winning the claim (1), no take-over on acquire (2), the claim not retried after a store error (1).

### Checked

- `tsc` clean in all workspaces, ESLint 0 errors (77 warnings, as before), Prettier clean. `vitest`: `tests/server` 15 files, 352 passed and 34 skipped (PostgreSQL) with `TEST_REQUIRE_STORE=1` on Valkey 9.2.2 and Redis 7.0.15 (313 before); the rest 68 files, 854 passed (834 before). The single-file page and the server bundle build; the page contains none of the new names.
- Not run: the browser checks (no file of `apps/web` changed), the CI jobs `deploy-stack`.

### Decisions (mine; the owner can overrule them)

- **One lease for the janitor, a claim per day for the digest.** A leader for everything would also move the digest, but a new leader would not know that the old one had sent it; the claim in the store does. Per-process conditions (a slow event loop, an error burst, a database error) are still reported by each process that sees them.
- **The figures that the janitor keeps (database size, counts, today) exist only on the holder.** The other processes export no series for them (the gauges are removed when there is nothing to say), so Prometheus sums or takes the maximum across processes. After a change of holder the new one fills them at its take-over.
- **A holder that is replaced loses its retention tightening.** The budget level lives in the janitor's memory; the new holder starts at level 0 and tightens again at its first settle pass if the database is still over budget (it purges once per step, as before).
- **Two holders for a moment are allowed**, because the passes are safe to repeat; the lease only avoids doing the work N times and sending N budget alerts.
- **Lifetime 15 s, renewed every 5 s.** A busy process that misses three renewals loses the jobs; that is cheap, unlike a room's owner.
- **A digest claimed by a process that then dies is lost for that day** (nothing re-sends it).

### Not done, and not tried

- **The Prometheus rule and the Grafana panel for "janitor stalled"** (see the Next line of the Status block): per-process, so wrong with a lease. Fix is `max by (exported_job)` in both; needs `promtool` to run the rule tests.
- A real SIGTERM to a real child process and a real `kill -9` (the tests call `shutdown()` and `crash()`): 8g-3c-4.
- PostgreSQL with two janitors overlapping (the tests use in-memory SQLite per process); the rollups are upserts and the passes are repeatable, but this was not run here.
- A lease against a slow store (rather than a dead one).

### Notes for 8g-3c-3

- Cluster alerts worth adding to `deploy/prometheus/rules/tetrizz.yml`: no process holds the janitor lease (`max(tetrizz_lease_held{lease="janitor"}) == 0` for a few minutes while the database is on), more than one holds it for long (`sum(...) > 1`), `rate(tetrizz_lease_lost_total[10m]) > 0` often (a store or a pod that stalls), `tetrizz_rooms_abandoned_total` and `tetrizz_rooms_adopted_total` rising, `tetrizz_backplane_up == 0`. Notifications carry no process name yet: add the pod id to the notifier's lines before alerts from several pods can be told apart.

## Phase 8g-3c-1 - a stopping process hands its rooms over (done)

Built in a chat of 9 Dec 2026 from the Phase 8g-3b zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3c, which was split in four: 3c-1 the hand-over, 3c-2 the lease, 3c-3 alerts, 3c-4 compose and kill tests). Delivered as `TetriZZ_phase8g3c1.zip` with `TetriZZ.html` unchanged (no file of `apps/web` changed).

### What changed

- **`apps/server/src/backplane-redis.ts`.** `RedisBackplane.handOver(): Promise<number>`. It runs one `renew()` (every room and snapshot gets a full `DIRECTORY_TTL_MS`, and a snapshot the store lost is put back), then sets `draining` and the new `handedOver`, clears the held maps (nothing is reported as lost afterwards), stops both timers, waits (at most 1 s) for commands in flight, and deletes the heartbeat key. Each wait on the store is cut at `HAND_OVER_WAIT_MS` (3 s), so a store that cannot answer does not hold up a stop. The rooms stay in the directory under this process's id, which is now a stopped process, so `deadPods` says so at once and both the sweep and a join adopt them. `heartbeat()` does nothing once handed over, and `close()` keeps the process in the `pods` registry after a hand-over (a release still removes it), because `orphans()` reads that registry; `tzForgetPod` forgets it once its index is empty.
- **`apps/server/src/config.ts`, `app.ts`.** Setting `HANDOVER_ON_STOP` (on by default). `shutdown()` calls `handOver()` before `endAttached()` and the closing of its own pages (the heartbeat must be gone before any page is told to reconnect, or the page's join would find a live owner), logs how many rooms were left, and otherwise calls `drain()` as before. `/readyz` already answered 503 while stopping.
- **`docs/SERVER.md`, `CHANGELOG.md`.** The setting, the paragraph "Stopping a process" and the notes on `POD_ID`.

### Tests

- `tests/server/backplane-redis.test.ts` (7 new, on Valkey and on Redis): the others adopt at once with the heartbeat gone and the rooms listed; no heartbeat and no renewal afterwards, a second call does nothing; a full lifetime for rooms and snapshots and a lost snapshot put back; the registry entry stays after `close`; a process with no room still goes; a dead store does not hold the stop up.
- `tests/server/server-cluster.test.ts` (3 new, 1 changed, real servers and real sockets): a host and a guest are told to reconnect, rejoin through two other servers with the host role and every seat back, with no sweep and no heartbeat wait (a 30 s heartbeat and a 60 s sweep); another server's own look finds the rooms of a stopped one (0.3 s look, 30 s heartbeat); a lone server's room lives through a restart. The old stop test now runs with `HANDOVER_ON_STOP=off`.
- `tests/unit/server-config.test.ts`: the setting.
- Five deliberate breaks, each failing at least two tests (the file was restored after each): the heartbeat guard removed, the registry entry always removed on close, the final renewal removed, the held maps not cleared, `shutdown()` back to `drain()`.

### Checked

- `tsc` clean in all workspaces, ESLint 0 errors, Prettier clean. `vitest`: `tests/server` 15 files, 313 passed with `TEST_REQUIRE_STORE=1` on Valkey 9.2.2 (built from source, as in 8g-2b) and Redis 7.0.15; the rest 67 files, 834 passed. The 34 skipped tests need a PostgreSQL server, which this machine does not have.
- Node 26.14.0 (the latest LTS, looked up on 10 Dec 2026; the December security release is not out yet).

### Decisions (mine; the owner can overrule them)

- **On by default.** With a shared store the whole point of a rolling update is that rooms survive; `HANDOVER_ON_STOP=off` returns to the earlier behaviour.
- **A fixed `POD_ID` can still lose rooms at a restart** that is faster than a sweep or has no other process: the startup look removes rooms left under its own id (8g-3b). A random id (the default; a Deployment's pod name) is not affected, since the new process has a new id.
- **No metric for rooms handed over:** the process that counts them is the one that stops. They show as `tetrizz_rooms_adopted_total` on the processes that take them, and in the log line "rooms left for the other processes".

### Not done, and not tried

- A `preStop` wait, so that the Service stops routing before the process stops, belongs to the chart (8g-4); `/readyz` answers 503 from the first moment of the stop.
- A real SIGTERM to a real child process (the tests call `shutdown()`): 8g-3c-4.
- A hand-over while the store is slow rather than dead was not tried.

### Notes for 8g-3c-2

- Which jobs must run once: the janitor (roll-ups, retention) and the evaluation of the owner's alerts (`alerts.ts`, which feeds the notifier), or the owner gets the same message from every pod. A lease is a key with `SET NX PX` renewed by its holder and taken by another process once it expires; it needs the store only when `BACKPLANE=redis`, and one process always holds it otherwise. A process that is stopping must release it.

## Phase 8g-3b - the Redis implementation of failover (done)

Built in a chat of 9 Dec 2026 from the Phase 8g-3a zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3b). Delivered as `TetriZZ_phase8g3b.zip` with the single-file page `TetriZZ.html` (unchanged; it contains none of the new code). Versions, all looked up live: Node 26.14.0, the latest LTS (released 2026-11-30; the security release announced for 9 Dec 2026 was not out), installed from the npm `node` package into a local prefix; Redis 7.0.15 from apt; Valkey 9.2.2 built from source (9.2 became generally available on 19 Nov 2026; the 9.2.3 tarball does not exist and 9.2.2 does; GitHub's API was rate-limited, so the tags could not be listed). No new dependency.

### What changed

- **`apps/server/src/backplane-redis.ts`.** `RedisBackplane.failover` implements `Failover`. Keys (all with the `{prefix}` hash tag): a heartbeat `pod:<id>` (expiry `podTtlMs`, default 10 s, renewed every `beatMs`, default 3 s, together with `SADD pods <id>`), the registry set `pods`, an index set `pod-rooms:<owner>` of each owner's room codes, a snapshot `snap:<code>` (expiry as the room key, renewed with it). The claim, update and release scripts keep the index and the snapshot with the room; new scripts: `tzSaveSnapshot` (only while the caller owns the room), `tzAdopt` (one script: the old owner's heartbeat must be gone, the room's owner must still be the old owner, a snapshot must exist; it rewrites the owner of the stored value, takes the room off the public set, moves the index entry and returns the snapshot and the new value; a stopped owner's room that has no snapshot is deleted) and `tzForgetPod` (removes a stopped process from the registry only while its heartbeat is missing and its index is empty). `deadPods` is one `EXISTS` per process; `orphans` reads the registry, finds the stopped processes, picks codes from their indexes at random (`SRANDMEMBER`), drops index entries of rooms that expired or were adopted, and forgets stopped processes with nothing left; `adoptRoom` runs the script, reads the snapshot back with `parseSnapshot` and registers the room as held. `onLost` handlers run (once per room, through `lose`) when `updateRoom`, `saveSnapshot` or a renewal finds another owner. New on the object: `heartbeat()` (sends the heartbeat now; when the heartbeat had lapsed and rooms are held it renews at once, which tells a paused process within one beat), `crash()` (every timer stops and both connections are cut, nothing is released: for tests and drills). `close()` takes the heartbeat and the registry entry away. The first heartbeat of a process removes the rooms that an earlier process left under the same id (see Decisions). Exports `parseSnapshot`, `ownerOfStored`, `POD_TTL_MS`, `POD_BEAT_MS`.
- **`apps/server/src/config.ts`, `app.ts`, `metrics.ts`.** Settings `FAILOVER_SWEEP_SECONDS` (3, from 1 to 60) and `POD_TTL_SECONDS` (10, from 3 to 300; the heartbeat is renewed at a third of it). With a failover backplane the app runs `rooms.sweep()` on a timer: never overlapping, skipped while the store is down or the server is stopping, stopped first thing at shutdown. Counters `tetrizz_rooms_adopted_total`, `tetrizz_rooms_abandoned_total`, `tetrizz_links_ended_total` (0 without a failover backplane).
- **`packages/protocol/src/backplane.ts` (the in-process cluster).** Made to behave as the contract says: `onLost` is told once, at the next `updateRoom` or `saveSnapshot` or at `revive`, and never about a room the process did not hold (the old code told `revive` nothing, because adoption removed the claim); a process that was never started counts as stopped; an adopted room is `present: false`.
- **Tests.** `tests/helpers/failover-contract.ts` (new, 9 tests, run by the in-process cluster in `tests/unit/failover.test.ts` and by Redis on Valkey and Redis): adoption exactly once and only from a stopped owner, unknown processes count as stopped, snapshot and directory entry survive an adoption and a second death, an adopted room is not listed, a snapshot from a non-owner is refused and its code freed, a released room is nobody's orphan, the orphan limit, 25 rooms each given to one of two simultaneous adopters, `onLost` once through an update, a snapshot or a release, and not for a room never held. `tests/server/backplane-redis.test.ts` (per store): heartbeat kept, run out for a crashed process, taken away by `close`; a stopped process is forgotten once its rooms are adopted and not while it has rooms or came back; the snapshot lives and dies with the room and a stale index entry is no orphan; everything lost by the store is put back (room, snapshot) without being taken for a loss; a paused process finds out at its next heartbeat; leftovers of an earlier process with the same id are removed; an unreadable or foreign snapshot is not run and its code freed; never adopts from itself; a store that cannot answer makes `deadPods`, `orphans` and `adoptRoom` fail instead of calling anyone stopped; two parser unit tests. `tests/server/cluster-redis.test.ts`: three real room models on real Redis, one crashed, adopted, both players rejoin through another process, events flow. `tests/server/server-cluster.test.ts`: three real servers, one crashed, the timer adopts by itself, the players rejoin, the metric reads 1 on the adopter and 0 on the other. `tests/unit/server-config.test.ts`: the two settings.

### Decisions (mine; the owner can overrule them)

- **Setting names follow the house style of seconds** (`FAILOVER_SWEEP_SECONDS`, not the `SWEEP_MS` of the 8g-3a notes), and the heartbeat expiry is a setting too (`POD_TTL_SECONDS`) because a busy or throttled pod needs it longer and the tests need it shorter. The beat is a third of it, at least 250 ms.
- **Dead means the heartbeat is gone**, as decided in 8g-3a. A command that fails or a pipeline answer that is an error is never read as "stopped": it throws, and `sweep()` reports it and ends nothing.
- **Orphans are picked at random** so that processes that look at the same moment tend to take different rooms; the script still decides.
- **The snapshot is kept in memory beside the listing** and rewritten at every renewal, so a store that lost everything gets rooms and snapshots back from their owners.
- **An id that is reused is not adopted from; its leftovers are removed.** A restarted process with a hand-set `POD_ID` keeps a live-looking heartbeat, so nobody would adopt its old rooms and they would block their codes for a minute. The first heartbeat removes the rooms under its own id that it does not hold and is not claiming. The default id is new at every start, so this matters only for a set `POD_ID`; two live processes with one id are a mistake (documented).
- **A paused process is found out as early as it can be:** `updateRoom`, `saveSnapshot`, a renewal or a heartbeat that finds its own heartbeat lapsed.
- **No cap on a snapshot's size:** a frame is at most 64 KB (`SERVER_MAX_FRAME_BYTES`), so settings are too.
- `tetrizz_pods_dead` was not added (a gauge would cost store commands at every scrape).

### Checked

- `tsc` clean in all five workspaces, ESLint 0 errors (77 warnings, 78 before), Prettier clean. `vitest`: `tests/unit` 67 files, 833 passed (825 before); `tests/server` and `packages`: 240 passed, 35 skipped as before (216 before; with Redis only). With `TEST_REQUIRE_STORE=1` on Valkey 9.2.2 and Redis 7.0.15 together, the three Redis files (`backplane-redis`, `cluster-redis`, `server-cluster`) pass 114 tests. Both web builds and the server bundle build; the single-file page contains none of the new names.
- Fourteen deliberate breaks, each applied to the file and each failing at least one test (the file was restored after each): adopt without the heartbeat check (1 failed), without the owner check (3), leaving the old index entry (1), not adding the new one (1), leaving the adopted room on the public list (1); no heartbeat timer (1); no `onLost` from an update (1); renewal without the snapshot (1); no leftover removal (1); snapshot saved by a non-owner (2); release that keeps the snapshot (2); `close` that keeps the heartbeat (1); orphans that offer stale index entries (1); the app without its sweep timer (1).
- Not run: the browser checks (no file of `apps/web` changed), `check_server_real.py` (Chromium is not installed here), the CI jobs `deploy-stack`.

### Not done, and not tried

- **The guard of `tzForgetPod`** (a stopped process that came back between the look and the removal is kept) is not covered by a test: it is a race of a few milliseconds. The script does the check inside one call.
- **Redis Cluster** was not tried (the keys carry the hash tag and the scripts declare their keys, as in 8g-2b).
- **A pod's heartbeat can lapse under a long stall** (more than `POD_TTL_SECONDS` without the event loop running). The process then loses its rooms to others and finds out; its players reconnect. This is the intended trade, and the setting is there to tune it.
- Drain that hands rooms over, one-process-at-a-time jobs, alerts, `compose.cluster.yaml`, tests with killed real processes: 8g-3c.

### Notes for 8g-3c

- `app.shutdown()` calls `backplane.drain()`, which releases the rooms (and now their snapshots and index entries). To hand rooms over instead: write the snapshots, take the heartbeat away, let the other processes adopt (`sweep`) or hand each room to a named process; the players' seats are already held by the adoption path, so the pages reconnect as after a crash. `close()` already takes the heartbeat away.
- Alerts worth adding: `tetrizz_rooms_abandoned_total` rising (a process is being taken for stopped: raise `POD_TTL_SECONDS`), `tetrizz_rooms_adopted_total` rising (processes die), `tetrizz_backplane_up` 0.
- A kill test with real processes: start two or three servers on one store, create rooms, `kill -9` one, wait `POD_TTL_SECONDS` plus a sweep, and check that players rejoin through another process. `crash()` is the in-process version.
- `POD_ID` for pods: the pod name of a Deployment is new at every start; a StatefulSet name is not, and then the leftover removal applies.

## Phase 8g-3a - failure handling in the room model (done)

Built in a chat of 8 Dec 2026 from the Phase 8g-2b zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3). It was split in three because the whole of 8g-3 (snapshots, adoption, drain, leases, metrics, alerts, `compose.cluster.yaml`, pod-kill tests) does not fit one chat: **8g-3a** is the room model and the in-process cluster (this part), **8g-3b** the Redis implementation and the server's wiring, **8g-3c** drain, leases, alerts, compose and real-process tests (`docs/PLAN.md` has the three rows). Delivered as `TetriZZ_phase8g3a.zip` with the single-file page `TetriZZ.html` (unchanged; it contains none of the new code). Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; the security release announced for 9 Dec 2026 was not out), installed from the npm `node` package into a local prefix. Redis 7.0.15 from apt; Valkey was not built this time (nothing here needs it yet). No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts`.** New `RoomSnapshot` (code, host, seed, rules, the stored password form, visibility, created time, the roster), `Orphan` and `Failover`: `saveSnapshot(code, owner, snapshot)` (only while `owner` is still the owner), `deadPods(ids)`, `orphans(limit)`, `adoptRoom(code, from)` (atomic; returns the snapshot, or null when `from` is not the owner or is not dead; a dead owner's room that has no snapshot is removed from the directory) and `onLost(handler)` (the directory shows another owner for a room this process still runs). `Backplane.failover` is optional and present only with a bus. The in-process cluster has `kill(podId)` (no heartbeat, messages to and from it dropped, rooms left in the directory), `revive(podId)` (resets, and `onLost` for every room that was adopted meanwhile) and `isAlive`.
- **`packages/protocol/src/server-room.ts`.** Every change the directory is told of also writes a snapshot (`syncListing`). `sweep()` (never rejects, returns `{ adopted, linksEnded, attachedEnded }`): pages of this process linked to a room of a stopped process are ended (they reconnect and join again), pages of a stopped process that this process ran are let go quietly (their seats are held), and up to 25 rooms of stopped owners are adopted. A join that finds the directory's owner stopped adopts the room itself and seats the page (one extra `deadPods` call per cross-process join; if another process adopted first it asks the directory once more). An adopted room has every seat held for a fresh grace period (the host's too), is listed as `present: false` until someone returns, and the directory is told. `abandonRoom` (from `onLost`): the room is dropped here, its pages are cut off (their front is told `drop`), the directory is not touched. `failoverStats()` (adopted, abandoned, linksEnded). `startHold` is the old hold timer, now shared by a lost connection and an adopted seat.
- **`tests/unit/failover.test.ts` (new, 13 tests).** A locked public room with a host on one process and a guest on another, rules changed and a seat marked ready; the host's process is killed; one process adopts and the other lets go of the guest; both seats are held, the room is not listed, the directory names the new owner; both players reconnect through a third process, take their seats, the password is the last one set, the rules and seed are kept and events flow across processes. A stranger is refused with the old password and let in with the new one. A join that arrives before any sweep adopts the room itself and nobody adopts it twice. The grace period frees the code. A stopped front: the owner holds the guest's seat. A join waiting for a stopped owner is ended by the sweep. A paused process that comes back loses its room (`onLost`) and the new owner's room is untouched; the same through its next change without the revive notice; a process nobody adopted from keeps its room. One process alone has nothing to sweep. The memory backplane's own failover contract: exactly one adoption, only from a stopped owner, a snapshot from a non-owner is refused (and the code is freed), the orphan limit.

### Decisions (mine; the owner can overrule them)

- **A process is dead when its heartbeat is gone, never because a message to it failed.** A slow process keeps its rooms; if it comes back after being adopted from, it finds out (`onLost`) and ends its copy. Seats and rules are never merged between two copies.
- **Adoption is by whoever looks first, atomically** (no election, no lease): the first sweep or the first join that meets the stopped owner. Spread of rooms over the survivors is by chance; a cap of 25 rooms per sweep keeps one process from taking everything at once.
- **Every adopted seat is held, the host's included.** Nobody is connected to an adopted room, so nobody is "present"; players take seats back by joining, as after a dropped connection. If nobody returns within the grace period the room ends as it would have after a restart.
- **The snapshot holds the stored password form (the hash), not the typed text.** The store must still be private and authenticated (the 8g-2a note about the bus holds for the snapshot too).
- **The sweep is driven from outside** (`rooms.sweep()`), not by a timer inside the model, so tests move time themselves and the server picks the interval (8g-3b).
- A snapshot is written on every change, one extra command per change; the room cap, limits and the janitor are still per process (8g-3c for the janitor).

### Checked

- `tsc` clean in all five workspaces, ESLint clean on the touched files, Prettier clean. `vitest`: 67 files in `tests/unit`, 825 passed (812 plus 13); `tests/server` and `packages`: 216 passed, 35 skipped (the PostgreSQL-only tests and the require-store check, as before). The existing cluster, backplane and stop tests pass unchanged. Both web builds and the server bundle build; the single-file page contains none of the new names.
- Seven deliberate breaks, each applied to a copy of the model and each failing at least one test: snapshot never written (6 failed), no `onLost` handler (2), links to a stopped owner kept (2), no adoption on join (1), adopted seats not marked away (1), adopted seats not held (1), pages of a stopped front kept (1). The file was restored byte for byte after each.
- Not run: the browser checks (no file of `apps/web` changed), `check_server_real.py` (Chromium is not installed here), the Redis-backed cluster tests against Valkey (only Redis 7.0.15 was available, and those tests were not changed).

### Not done, and not tried

- **No Redis code.** Nothing sets a `failover` on a real backplane, so a deployed server never adopts: 8g-3b.
- **A page that is connected to a stopped process notices only when its socket closes** (the page reconnects by itself, as for any dropped connection). Nothing makes the front ping owners; the sweep is what ends links.
- **Latency of a death is the heartbeat's expiry plus one sweep interval** in a real deployment (10 s and 3 s are the plan); in tests it is zero.
- **A room that its owner released while a sweep was reading it** (race between `orphans` and `adoptRoom`) is handled by `adoptRoom` returning null; not simulated with a slow backplane.
- Drain on SIGTERM, one-pod-at-a-time jobs, alerts, `compose.cluster.yaml` and tests with killed real processes: 8g-3c.

### Notes for 8g-3b

- Keys, all with the `{prefix}` hash tag: a heartbeat `pod:<id>` (PX about 10 s, renewed every 3 s), a registry set `pods`, an index set `pod-rooms:<id>`, a snapshot `snap:<code>` (PX as the room key, renewed with it). The claim and release scripts add and remove the index entry; the adopt script takes `from`'s heartbeat key as a declared key, checks the room's owner is `from` and the heartbeat is missing, rewrites the room value for the new owner (the value is `<owner>|<json>`; the JSON has `owner` too), moves the index entry and returns the snapshot. `orphans` reads the registry, finds the pods without a heartbeat and lists their index sets; the adopter removes a dead pod from the registry when its index is empty.
- `deadPods` is one `EXISTS` per pod (or a pipeline). A pod that is not in the registry counts as stopped.
- The renewal's `-1` result (another process owns the code) already exists: call the `onLost` handlers there.
- The contract in `failover.test.ts` ("the failover side of the memory backplane") is the model for a shared contract helper; the Redis version needs a hook that stops a pod's heartbeat without releasing its rooms (close the connection without `drain`, with a short expiry in the test).
- `apps/server`: a timer calling `rooms.sweep()` every `SWEEP_MS` (3 s, a setting), only with a failover backplane; metrics from `failoverStats()` (`tetrizz_rooms_adopted_total`, `tetrizz_rooms_abandoned_total`, `tetrizz_links_ended_total`) and `tetrizz_pods_dead` if cheap; document the new settings in `.env.example` and `docs/SERVER.md`.

## Phase 8g-2b - the Redis-compatible backplane (done)

Built in a chat of 8 Dec 2026 from the Phase 8g-2a zip. The owner said "continue and do what is recommended"; the recommended step was the "Next" line of the Status block, 8g-2b. Delivered as `TetriZZ_phase8g2b.zip` with the single-file page `TetriZZ.html` (the page is unchanged). Looked up live: Node 26.14.0 is still the newest 26.x on npm and 26 is LTS ("Lithium", since October 2026), and the Node security releases for 26.x, 24.x and 22.x are announced for 9 Dec 2026 (not out yet; `.nvmrc` says `26`, so the next install picks them up); `ioredis` 6.1.1 (2 Dec 2026; engines `>=20`; five dependencies); Valkey 9.2.1 is the newest tag (9.2.2 and 9.3.0 do not exist; GitHub's API was rate-limited here, so this is from the tag URLs and valkey.io's 19 Nov post); `redis` on npm is 6.4.0 and `iovalkey` 0.4.0 (not used). The newest Redis server was not looked up: the tests use Ubuntu's `redis-server` 7.0.15. Valkey 9.2.1 was built from source again (2 min 17 s on one core with `make -j2 BUILD_TLS=no MALLOC=libc`); a new chat must build or install it again (`TEST_VALKEY_BIN=<path>`).

### What changed

- **`apps/server/src/backplane-redis.ts` (new).** `createRedisBackplane({ url, podId, keyPrefix, ... })` returns the `Backplane` with a `FrameBus` plus `ready()`, `isUp()`, `onStatus()`, `held()`, `renew()`, `drain()`, `close()`, `idle()` and `activity()` (the last two let tests, and a graceful stop, know when everything sent has arrived). Directory: `{prefix}:room:<code>` = `<owner>|<json>` with `PX` 60 s, renewed every 20 s for held rooms (a missing key is put back; a code another process took meanwhile is reported once and dropped from the held set), and `{prefix}:public` (sorted set, score = created time). Four Lua scripts (claim, update/renew, release, drop-missing); all keys carry the hash tag `{prefix}`. The public list reads the set, `MGET`s the rooms, drops expired names, caches one second per process and coalesces readers; the process's own writes drop the cache at once. Bus: a command connection (`enableOfflineQueue: false`, `autoResendUnfulfilledCommands: false`, `maxRetriesPerRequest: 0`, 5 s command timeout) and a subscriber; one channel per process and one for broadcasts; a message is checked for its kind's required fields before it reaches the room model; a handler that throws is reported and does not stop the bus. Health: every 5 s `PING` plus a message to itself through the subscription; down on a closed connection, a failed publish or a missing echo; the reset handlers run once per gap, from a microtask, never inside a send; a send while down is dropped. RESP2 (`protocol: 2`). Errors are reported with the password cut out (`redactStoreError`); the address is never logged.
- **Settings (`config.ts`).** `BACKPLANE` (`memory` default, `redis`), `REDIS_URL` (`redis://` or `rediss://`, required with `redis`, **refused with `memory`** so a forgotten `BACKPLANE=redis` cannot silently run alone), `REDIS_KEY_PREFIX` (default `tetrizz`; letters, digits, `_`, `-`, because it is a hash tag), `POD_ID` (default host name + 6 random hex digits at every start). Listed in `apps/server/.env.example` and `docs/SERVER.md`.
- **Wiring (`app.ts`, `index.ts`, `metrics.ts`).** The server opens the backplane from its settings (or takes `deps.backplane`, for tests), passes it to `createReferenceServer` with an `onBackplaneError` that logs only the message, answers `/readyz` `503 {"status":"backplane-down"}` while it is down, and on shutdown first drains the directory, then calls the new `rooms.endAttached()`, then closes sockets, and closes the backplane last. New `ServerApp.backplane` and `links()`. Metrics: `tetrizz_backplane_up`, `tetrizz_backplane_rooms_held`, `tetrizz_room_links{kind}` (absent without a backplane). The startup log line names the kind, pod id and prefix.
- **`packages/protocol/src/server-room.ts`.** One addition: `ReferenceServer.endAttached()` sends `drop` to the front of every page this process runs for another process and closes them quietly, so a stopping process does not strand the pages of other processes (found by the first real-socket stop test: before it, the guest's page simply waited). Attached records now remember their front and link. Nothing else in the room model changed.
- **Tests.** New helpers `tests/helpers/store.ts` (starts Valkey and Redis on free ports; `TEST_VALKEY_BIN`, `TEST_REDIS_BIN`, else the PATH; `TEST_REQUIRE_STORE=1` turns a missing store into a failure), `backplane-contract.ts` (the contract, moved out of `backplane.test.ts` with the same four tests), `cluster-play.ts` (the pages and the random play, moved out of `cluster.test.ts` with the same 18 tests), `ws-client.ts` (the WebSocket client, moved out of `server-app.test.ts`, same 28 tests). New tests: `tests/server/backplane-redis.test.ts` (3 pure + 23 per store on two stores + 1 skipped unless `TEST_REQUIRE_STORE`), `cluster-redis.test.ts` (3 seeds + 1 on each store: the 350-step random play on one in-memory process against three processes over the real store, identical frames), `server-cluster.test.ts` (5 per store: three real servers, join across servers, one live connection per player, metrics, `/readyz` through a killed and restarted store, a stop), `tests/unit/cluster-stop.test.ts` (2), `tests/unit/server-config-backplane.test.ts` (6). 1,060 tests pass in all (812 in `tests/unit`, 248 in `tests/server` and the packages; 35 skipped: PostgreSQL-only and the require-store check); format check, lint (0 errors; the 77 warnings are in files this part did not touch) and typecheck are clean; the page and the server bundle build, and the built server was run as two real processes sharing the store (join across them, SIGTERM exits 0 and ends the other's page).
- **Deliberate breaks.** Six changes to the backplane, each making a test fail: plain `SET` instead of `SET NX` (4 failed), update without the owner check (3), release without it (2), no reset when the connection goes down (2), a broadcast that also reaches its sender (1), the list cache not dropped by an own claim (1).
- **Two faults the tests found in the new code.** (1) The clean-up script was declared with two keys, so with two or more expired rooms the extra keys were passed as arguments and the stale names stayed in the public set; it now takes the key count as its first argument. (2) The stranded pages above.

### Decisions (mine; the notes for 8g-2b gave the design)

- The Redis backplane lives in `apps/server`, not in `packages/protocol` (the protocol package stays free of the network and of `ioredis`).
- `POD_ID` is not shared state: a restarted process always gets a new default id, so a key or link under an old id can never be mistaken for the new process's.
- A room whose code another process took while the store was empty is dropped from the held set after one report; the room keeps running locally (split brain is 8g-3's to resolve).
- `TEST_REDIS_URL` (an external store) from the notes is not supported: the tests start their own servers, and the kill and restart tests need that.
- CI builds Valkey 9.2.1 from the tag (about a minute on a 4-core runner) and installs Redis from apt, without a cache action: I could not confirm the current major version of `actions/cache` from GitHub itself.

### Not done, and not tried

- **Not run: the CI change** (the workflow edit was not run anywhere), **the browser check `check_server_real.py`** (Chromium is not installed here and its download host is not reachable; the page is unchanged, and the single-process server is covered by `server-app.test.ts`), **a minimal access list for the store**, **a silent subscription** (a connection that stays open but delivers nothing; the echo check is written for it and not simulated), **that a cut-off command is not sent again** (`autoResendUnfulfilledCommands: false`), **two janitors on one PostgreSQL**, **Redis Cluster and Sentinel**.
- **Not covered yet (for 8g-3):** a process that dies is not noticed (front and owner keep each other's links until a frame finds nothing); rooms are not moved or snapshotted when their process stops; the janitor runs in every process; `MAX_ROOMS` is per process; the room list of other processes is up to a second old.

## Phase 8g-2a - the room model routes between processes (done)

Built in a chat of 8 Dec 2026 from the Phase 8g-1 zip. The owner said the Persian wording looked fine as far as checked (so that open item is closed until something turns up) and "continue"; the work is the first half of Phase 8g-2 (`docs/PLAN.md` 13.1). It was split because the Redis half needs its own live lookups, a real store to test against and the server's settings, and a new chat keeps both halves checkable. Delivered as `TetriZZ_phase8g2a.zip`, with the single-file page `TetriZZ.html` (unchanged). Node: looked up live (npm `node` lists 26.14.0 as latest (last changed 1 Dec 2026; the version 8g-1 used)), installed into a local prefix. No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts`.** New `BusMessage` (eight kinds) and `FrameBus` (`send(to, message)`, `broadcast(message)`, `onMessage`, `onReset`; delivery in order from one process to another, at most once). `Backplane.bus` is optional: a backplane that connects several processes has one, a single process has none and never routes. `createMemoryBackplane(podId, directory)` can share a directory; `createMemoryCluster()` makes several backplanes with a shared directory and a bus that delivers in order after the sender's call has returned, with `reset(podId)` (messages may have been lost), `pause()` / `resume()` (latency) and `inFlight()`.
- **`packages/protocol/src/server-room.ts`.** A join for a room this process does not run asks the directory (`findRoom`); a room of another process gets a link: the page's frames go to the owner as `frame`, the owner runs the page as a connection of its own (greeted already) and sends its frames back as `back`. The owner answers an `open` with `seated` (the page has a seat) or `left` (refused: the page has no seat, no link). `left` also follows a kick, a closed room or a `leave`; `drop` is the owner ending the connection (the front ends the page's too). A page that sends `leave` is free at once at the front (so a create or join right after it is not taken for one inside the old room). Creating always happens on the page's own process, which claims the code in the directory. New `ReferenceServer.links()` counts `{ remote, attached }` (both 0 without a bus).
- **One connection per player id, everywhere.** A `hello` broadcasts `evict`; every other process ends its connection with that id. Asking for another room broadcasts `release`; a process holding a seat for that player in another room gives it up (the local release rule of Phase 8a, made global).
- **Frames wait for the owner's answer.** After a join is passed on, the page's later frames queue (the mechanism of 8g-1) until `seated`, `left` or the end of the connection arrives, so a second `join` meets the outcome of the first as with one process. No answer in 10 seconds (`OWNER_ANSWER_MS`) ends the connection.
- **Lost messages.** `onReset` ends every connection that depended on the bus: the front tells each owner to close (it reaches it when the bus works again), the owner closes its linked connections quietly (seats are held, the grace period applies). A frame for a link the owner does not know is answered `drop`, so a front whose owner forgot its links finds out at the page's next frame and the page reconnects. Seats are never lost by a reset, only connections.

### Decisions (mine; the owner can overrule them)

- **Routing is in the room model, not in a layer around it.** The owner runs a linked page through the same `open` function as a real socket (`attach`-style preset: greeted, id known). One copy of the rules, and the differential test can compare a cluster with one process frame by frame.
- **The front parses every frame once and forwards the text unchanged.** The owner parses it again. Cost: one extra `JSON.parse` per frame; benefit: invalid frames end the connection at the front exactly as before, and nothing is re-serialised.
- **`evict` and `release` are broadcasts, not entries in the store.** No per-player registry with an expiry to keep correct; one small message per hello, per create and per join. At a few pods that is nothing.
- **The room password travels over the bus in clear** (the owner hashes and checks it, as the page sends it to a front in clear over TLS today). So the store must be on a private network and authenticated; the 8g-2b guide says so.
- **Per-address limits, the flood guard and the password budget stay per process** (decided now for 8g-2b to build on). Sharing them would put addresses, even hashed, into a store, against the rule that none is kept; the cost is that an abuser spread over N pods gets N times the budget. The room cap `MAX_ROOMS` is per process too. To be said plainly in the guide; the owner may overrule.

### What I checked

- `tests/unit/cluster.test.ts` (18 tests, new). Eleven cases: join, hear and be heard across processes; refused joins (password, wrong password, not found) pipelined while the bus is slow, in order, with no link left; leave then create in the same breath; kick of a linked page; the host leaving and the room handed on, then closed; a dropped linked page whose seat is held and taken back through a third process (and its hold timer gone); a second tab on another process replacing the first; a held seat released when the player asks for a room on another process; one code for one process and a public list from any process; lost messages (both directions); no bus at all. Seven more: the differential test (350 random steps: create, join with and without a password, leave, events, roles, host changes, kicks, settings, list, dropped connections, time; pages spread over three processes against the same pages on one; every page's frames equal, six seeds; the run must also really do things: more than 5 creates, 12 joins, 80 rosters, 10 events, 3 lists, 5 refusals and 5 closes) and a no-link-left check.
- Nine deliberate breaks, each applied to a copy and each failing at least one test: no `evict`; no `release`; frames not waiting for the answer (this one was MISSED at first, because the in-process cluster delivers everything in one burst; `pause()` / `resume()` and a pipelined test were added and it is caught now); no `left` after a refused open; no `drop` for an unknown link; `leave` not freeing the page; `onReset` ignored; a page's close not passed to the owner; no `left` after the seat is taken out.
- An early version of the test used join frames without `password`, which the parser refuses: every page was cut off and the differential test passed with two empty runs. Fixed, and the run is now required to do things (above).
- Two real faults of mine, found by the tests and fixed: (1) a second frame sent while a join was still being answered got a wrong `busy` (now the frames wait, `seated`); (2) after a reset the owner kept a linked connection for ever (the front dropped the link without telling it; now `close` is sent).
- Full gate: 76 test files, 985 passed, 34 skipped (967 before plus 18); no existing test was edited; Prettier clean; ESLint 0 errors; typecheck clean in all five workspaces; both web builds and the server bundle build. `check_server_real.py` (real pages in Chromium against the built single process server): all checks pass, A1 to J3.

### What I did not do

- No Redis code, no settings, no wiring in `apps/server`: that is 8g-2b. Nothing sets a backplane with a bus yet, so a deployed server behaves exactly as in 8g-1.
- Processes that die are not noticed. A front whose owner is gone keeps its links until the page sends a frame (and nothing answers); an owner whose front is gone keeps the linked connection. Both need a heartbeat per process and adoption of rooms: Phase 8g-3, as in the plan. In 8g-2b the directory entries get an expiry that the owner renews, so a dead process's codes are free after a minute.
- The real server was not run as several processes. 8g-2b does it (several `createServerApp` instances on real sockets with a real store).
- The browser checks other than `check_server_real.py` were not run: no file of `apps/web` changed.

### Notes for 8g-2b (the design is settled; client and store were looked up live)

- **Store and client, looked up live on 8 Dec 2026.** Valkey 9.2 was released 19 Nov 2026 (the tag 9.2.1 exists; 9.2.2 does not; Aiven still defaults new services to 9.1). Clients on npm: `ioredis` 6.1.1 (MIT, five small dependencies, from the Redis organisation, 6.1.0 on 23 Nov, RESP3 is the default since 6.0: pass `protocol: 2` for the widest compatibility), `redis` (node-redis) 6.4.0 (MIT, no dependencies, 6 MB unpacked), `iovalkey` 0.4.0, `@valkey/valkey-glide` 2.6.0 (native binary: it would not go into the single-file server bundle). The plan is `ioredis` (pure JavaScript, small, `defineCommand` for Lua) behind the `Backplane` interface, so changing client is one file; re-check versions when 8g-2b starts.
- **For tests here I built Valkey 9.2.1 from source** (`codeload.github.com/valkey-io/valkey/tar.gz/refs/tags/9.2.1`, 2.5 minutes with one core, `make BUILD_TLS=no MALLOC=libc`) and installed Ubuntu's `redis-server` 7.0.15 (apt) to prove both work; Ubuntu's `valkey-server` is 7.2.14. A new chat must build or install them again (nothing is kept between chats).
- **Directory in the store.** One key per room with an expiry (`PX`, 60 s, renewed by the owner every 20 s for the rooms it holds; the value is `<owner>|<json>`), a sorted set of the public rooms with someone connected (score = created time). Lua scripts for claim (`SET NX PX`, then `ZADD`), update and release (only when the stored owner is the caller), and a renewal script; all keys carry the hash tag `{tetrizz}` so the same scripts work on a cluster. The public list reads the sorted set, `MGET`s the rooms, drops (and `ZREM`s, inside a script that checks the key is still missing) the ones that expired; a one second cache per process with request coalescing keeps list polling from reaching the store.
- **Bus.** Two connections (commands, subscriber); one channel per process plus one for broadcasts; the envelope carries the sender's `podId`. A failed publish or a reconnect of the subscriber calls the reset handlers, once per gap and not from inside a send (a send while the bus is down is dropped, no loop). Commands do not queue while offline (`enableOfflineQueue: false`).
- **Settings:** `BACKPLANE` (`memory` default, or `redis`), `REDIS_URL` (may hold a password: never logged), `REDIS_KEY_PREFIX`, `POD_ID` (default: the host name plus a random suffix, so a restarted pod never reuses an old id; letters, digits, `.`, `_`, `-`). `/readyz` answers 503 while the backplane is down (the pod leaves the Service, its pages stay). `stop()` releases the pod's rooms from the directory.
- **Tests to write:** run `tests/unit/backplane.test.ts`'s contract against the Redis backplane on Valkey and on Redis (extract the contract into a helper and add one more entry; a test that finds no store binary or `TEST_REDIS_URL` skips); the bus over a real store (order, broadcast excluded from the sender, reset on a killed connection); the differential test of `cluster.test.ts` once more with real Redis backplanes behind three `createReferenceServer`s; several `createServerApp` instances on real sockets with `ws` clients; CI installs a store (`apt` valkey or redis) in the `check` job.

## Phase 8g-1 - the room directory behind a backplane interface (done)

Built in a chat of 7 Dec 2026 from the Phase 10e-4g zip. The owner asked where exactly to check the two open items of 10e-4g, then said "continue from progress file"; the first is answered under "Still for the owner" below, and the work was Phase 8g-1, the first part of `docs/PLAN.md` section 13.1. Delivered as `TetriZZ_phase8g1.zip`, with the single-file page `TetriZZ.html`. Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; the security release announced for 9 Dec 2026 was not out yet) and installed from the npm package `node`. No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts` (new).** The `Backplane` interface is what server processes would share: `claimRoom` (takes a room code for its owner; atomic), `updateRoom` and `releaseRoom` (only the owner's own listing is touched), `findRoom` and `publicRooms(limit)` (public rooms with someone connected, newest first, plus the total). Every method may return a promise (`MaybeAsync`). `createMemoryBackplane(podId)` keeps the directory in the process and answers at once. `RoomListing` holds what the directory knows of a room (code, owner, visibility, created time, locked or not, host name, player and spectator counts, mode, whether someone is connected); the password never reaches it. Exported from `@tetrizz/protocol`.
- **`server-room.ts`.** The room rules stay single-writer: the rooms themselves, the held seats and the connections are still in the process that owns them. A create claims its code through the backplane before the room exists, and a code another process holds is refused `exists`. The public list is answered from the backplane. The directory is told about a room after every roster push, after a settings change, and when a room is removed. New options `backplane` (default: the memory one) and `onBackplaneError`.
- **Frames wait behind a pending directory call.** While a create or a list waits for an asynchronous backplane, that connection's later frames are queued and handled in order afterwards; a connection with 64 frames queued is closed. A failed call answers the page `busy` and is reported through `onBackplaneError`; a page that leaves while its create waits does not keep the code. With the memory backplane nothing is ever pending, so one process answers inside the same call as before.
- **`tests/harness/check_server_real.py`, lines 275 and 276.** The check waited for a selector with the literal text `GUESTY_ID` instead of the guest's id, so group D could not pass whatever the server did (the check had not been run since player ids became derived values). It now uses the constant. I did not run it on the old code, so I cannot say it was failing before; it reads as a plain script mistake.

### Decisions (mine; the owner said nothing against the defaults of `docs/PLAN.md`)

- What is behind the interface in 8g-1 is the directory. The frame bus between processes, one live connection per player id across processes (today a second connection with the same id ends the first) and releasing a held seat across processes come in 8g-2 with their first user, so that the interface is not guessed twice.
- `findRoom` is in the interface and its contract tests, but the model does not call it yet; 8g-2's owner routing is its first user.
- The room cap (`maxRooms`) and the statistics stay per process; the plan already says metrics are summed by Prometheus.
- The Redis client library and the Valkey or Redis choice are looked up live when 8g-2 starts, because 8g-2 is the first part that needs them.

### What I checked

- `tests/unit/backplane.test.ts` (17 tests): one contract run against the memory backplane and against a wrapper that answers every call with a promise (so the 8g-2 implementation can reuse it as it is); the model with a held backplane (create waits, later frames stay in order, two creates of one code give one `created` and one `exists`, a page that left does not keep its code, failures answer `busy`, a failed update is only reported, the queue limit); and a 400-step random walk (create, join, leave, role changes, host changes, kicks, settings, drops, reconnects, the hold timer) that compares the list a page gets with the list the rooms themselves give after every step.
- Five deliberate breaks of the code (no sync after a settings change, none after a roster push, frames not queued, a gone page keeping its claim, no queue limit) each failed at least one test. The first attempt at the queue break did not apply (wrong line) and was redone.
- Full gate: 75 test files, 967 passed, 34 skipped; no existing test was edited; Prettier clean; ESLint 0 errors (the same 77 warnings as before); typecheck clean; the server bundle and both web builds build. The single-file page was rebuilt and contains none of the new code (searched for its names: no match).
- `check_server_real.py`: real pages in Chromium against the built server, 36 checks (A1 to J3), all pass.

### What I did not do

- The other browser checks (`check_*.py`), the screenshot comparison and CI were not run: no file of `apps/web` changed.
- Nothing yet sets a backplane in `apps/server/src/app.ts`: it still builds the memory one. The Redis-compatible implementation, the pod id from the environment and the routing are 8g-2.
- Nobody has read the Persian wording yet (below).

### Still for the owner

- **The quoting fault.** `apps/web/src/net/online-lobby.ts`, lines 1205 and 1211, inside `pe.innerHTML =` and `se.innerHTML =`: `font:700 11px/1 "Chakra Petch",sans-serif` sits inside a `style="..."` attribute, so the attribute ends after `font:700 11px/1 ` (read with a parser, not yet in a browser). The two headings then most likely lose their whole style (letter spacing, colour, upper case, margin, flex, and the small square before the text). It is in the v1.2.0 page too (`legacy/TetriZZ.html`, twice). On screen: Multi Player, Online, a room's lobby, the headings above the lists `onlinePlayerList` ("PLAYERS (n/4)") and `onlineSpecList` ("SPECTATORS (n)"). The fix is `\'Chakra Petch\'` inside the string; it changes the English page, so it is the owner's decision.
- **The Persian wording.** `apps/web/src/i18n/locales/fa.ts`, lines as in the 10e-4g zip: «رمز عبور» 714 to 762 (18 uses), «ورود» for joining 724 to 782 (13 uses), «رلهٔ پشتیبان» 779, the LAN steps 832 to 908 («پیشنهاد», «پاسخ»), key, mouse and gamepad names 933 to 954, clear names 608 to 613, «پایین‌ترین پشته» 681, «کیسهٔ تصادفی» 559, fumen messages 565 to 582, preset boards 479 to 507. My reasons for each choice are in the 10e-4c to 10e-4f sections of this file.
- Phase 10c-2 (the pointer-only parts) if the owner wants it.

### Notes for 8g-2

- Adoption needs one more directory call that is not in the interface yet: change the owner of a room from a dead pod to a living one, only if the owner is still the dead one (`adoptRoom(code, from, to)`), because `updateRoom` and `releaseRoom` refuse a writer that is not the owner.
- The model already asks the backplane only from `onCreate` and `onList`, through `viaBackplane`; owner routing for `onJoin` will use `findRoom` the same way.
- Contract tests: `backplane.test.ts` has the contract as a `describe.each` over a list of factories; the Redis implementation is one more entry.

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

## Phase 8f - public and private rooms (done)

Started from `TetriZZ_phase8e.zip`. The owner's decisions (22 Nov 2026, answering the open room list question): as admin he wants to see how many rooms exist, how many are public and how many private; the create dialog gets a public or private choice; the page shows how many public rooms are open and lists them so others can join. He asked why the list would show only rooms \"without a password\" and whether the admin should see passwords.

**Decisions made**

- Visibility is independent of the password. A public room may have a password: the list shows a lock and joining asks for it like any other room. (The earlier wording \"every room without a password\" was dropped.)
- Nobody sees a password, the owner included: the server keeps only the scrypt hash, in memory. The owner sees how many rooms have one (`tetrizz_rooms_locked`). A forgetful host uses CHANGE PASSWORD.
- Visibility is fixed at creation (the host cannot switch it later; not asked for). The host's lobby shows no PUBLIC label (not asked for).
- Only the own server lists rooms (Supabase and the relay have no list). The choice and the list appear only when the own server is among the backends; the choice only when it is the first one tried (so a fallback to another backend never silently makes an unlisted \"public\" room).

**What was built**

- Protocol (`packages/protocol/src/server.ts`): `create.visibility` (`public` or `private`, absent means private), `{ t: \"list\", rid }` answered by `{ t: \"rooms\", rid, rooms, total }`, `PublicRoomInfo` (code, host name, players, spectators, mode from the rules' `submode`, locked; nothing secret), `readPublicRooms()` (the page's filter for what a server sends), `SERVER_LIST_LIMIT` 50, `SERVER_LIST_COOLDOWN_MS` 1000.
- Model (`server-room.ts`): rooms carry `visibility` and `createdAt`; `publicRooms()` (newest first, only rooms with someone connected now), `roomStats()` (total, public, private, locked), a per-connection list cooldown answered with `refused` / `busy` (option `listCooldownMs`).
- Server app: `ServerStats` has `roomsPublic`, `roomsPrivate`, `roomsLocked`; `/metrics` has `tetrizz_rooms_by_visibility{visibility}` (both values always present) and `tetrizz_rooms_locked`. The Live dashboard has tiles Public rooms, Private rooms, Rooms with a password (the panels below moved down four rows) and the \"Connections and rooms\" series gained the split. The Players dashboard's rooms-per-day panel splits created rooms by visibility (`created public via server`).
- Page: `RoomBackend.list()` (own-server backend; `ServerSocket.request` accepts `list`), `net/public-rooms.ts` (row HTML with escaping, and the refresh watcher: asks at once when the screen opens, every 5 s, 15 s after a failure, never two asks at once), `boot/36-public-rooms.ts` (shows or hides the choice and the box by the settings in force, once a second; JOIN on a row calls the normal join flow; closes the socket opened for the list when the screen is left and the player is in no room), the ROOM VISIBILITY row and the Public Rooms box in the Online screen markup, styles `.pr-*` appended to `21-online-rooms.css`. The `roomEntered` event and the `room_create` telemetry payload carry `visibility` for rooms made on the server.
- Docs: `docs/SERVER.md` (section \"Public and private rooms\", metrics), `docs/DOCKER.md`, `CHANGELOG.md`.

**Checked**

- Whole suite with PostgreSQL 16: 46 files, 723 tests pass, 1 skipped (Docker-only). 29 new: `server-protocol.test.ts` (wire messages, `readPublicRooms`, the model's list rules: visibility, secrets, order, locked rooms, held seats, cooldown, limit, stats), `server-client.test.ts` (backend create and list, busy, unreachable), `public-rooms.test.ts` (rows, escaping, watcher), `server-app.test.ts` (real sockets and `/metrics`). Prettier clean, `tsc` clean, ESLint 0 errors (78 warnings, as before).
- `tests/harness/check_server_room.py`: new group J (14 checks: the choice and box appear with a server, PUBLIC is sent, a private room is not listed, the open list refreshes by itself, JOIN from a row, a locked room asks the password, an ended room leaves the list, the list connection is closed on leaving the screen, a silent server is reported). The fake server in that file now keeps visibility and answers `list`. All groups A to J pass. `check_backend_pick`, `check_relay_*`, `check_network_config`, `check_ui_smoke` and the fixtures comparison pass.
- Screenshots: 24 of 76 differ, worst 8.4473%, as before this step (the known font gap); no captured screen contains the new elements. Looked at the Online screen on desktop and phone widths.
- The players-dashboard series label was run in PostgreSQL on sample events.

**Not checked**

- Grafana and Docker did not run here; the three new Live tiles are checked only by the static dashboard tests (`deploy-monitoring.test.ts` checks the metric and label names against the real `/metrics`).
- `solo` and `vs` trace comparisons were not re-run (no game code touched).
- Nothing was run against a real VPS or from a second device.

## Phase 8e - business dashboards on PostgreSQL (done; Grafana itself not run here)

Started from `TetriZZ_phase8d2d.zip`. The owner's analytics wish (total games, per-player stats, tracked changes) needs SQL panels, which Grafana can only run against PostgreSQL (PLAN.md section 11).

**What exists**

- `compose.analytics.yaml` (fourth compose file, needs `compose.postgres.yaml` and `compose.monitoring.yaml`; `ANALYTICS_DB_PASSWORD` in `.env`, required). Service `init-analytics-db`: `postgres:18.7-alpine3.24` (already pinned for the database), user 70, read-only root, all capabilities dropped; waits for PostgreSQL and the server to be healthy (the server creates the tables) and runs `deploy/postgres/init-analytics.sh` at every `up`.
- `deploy/postgres/init-analytics.sh` (POSIX sh, psql): creates or updates role `grafana_ro` (`LOGIN`, no superuser, create db or create role, `CONNECTION LIMIT 5`, `default_transaction_read_only = on`, `statement_timeout = 30s`, `search_path` = the schema), grants `CONNECT`, `USAGE` and `SELECT` on all tables, and `ALTER DEFAULT PRIVILEGES` so tables a later migration creates are readable (it runs as the server's own login, so the defaults apply to the right owner). The password reaches psql through `\getenv` (not in the process arguments) and is quoted with `%L`. Role and schema names are restricted to letters, digits and `_`. Settings: `ANALYTICS_DB_USER` (default `grafana_ro`), `ANALYTICS_DB_SCHEMA` (default `public`, must match `DB_SCHEMA`).
- Grafana: `deploy/grafana/analytics/datasources.yml` (uid `tetrizz-db`, type `postgres` as in Grafana's provisioning docs, password `$ANALYTICS_DB_PASSWORD` from the environment, `postgresVersion: 1000`, five connections), `dashboards.yml` (provider for `/var/lib/grafana-dashboards-analytics`), and `dashboards/players.json` and `player.json`. **Mount trick:** Docker cannot create a mount point inside a read-only bind mount, so the base stack ships two empty placeholder files (`deploy/grafana/provisioning/datasources/analytics.yml`, `.../dashboards/analytics.yml`, each just `apiVersion: 1`) and the overlay mounts the real files over them (file over file needs no new mount point). `check_deploy.py` checks that every provisioning mount has its placeholder.
- Dashboards (generated by a throwaway script, not kept; the JSON is the source): **Players and games**, 6 stat tiles (players, games all time, active today, active 7 and 30 days, play hours) and 17 panels (games per day by mode and by device, active and new players, play time, sessions, games by mode, "do new players come back" (next day, within 7 days, each only over players old enough), app versions, devices, performance by device class, script errors, online rooms by backend). **Player**: a most-active table that links to the details (`var-player`), profile, games and hours per day, best by mode, personal-best scores over time, tracked changes (`player_history`), devices, recent games. The player variable is used as `${player:sqlstring}`, never `$player`.
- Time columns are `BIGINT` epoch milliseconds, so queries use `$__unixEpochFrom()::bigint * 1000` and never `$__timeFilter`.

**Found by running the SQL (not by reading it)**

- `$__unixEpochFrom() * 1000` and `30 * 86400000` overflow a 32-bit integer once Grafana substitutes a plain integer literal (8 of 27 panels failed with "integer out of range"). Fixed with `::bigint` casts.
- Event payloads come from players' browsers. A value that is not a number, or a number beyond `double precision` (`1e400`), makes a bare `::numeric`/`::float8` cast fail the whole panel. Every payload number goes through `CASE WHEN jsonb_typeof(..) = 'number' AND abs(..) < 1e9 THEN .. END`. The first test of this was not hostile (JavaScript's `1e400` is `Infinity`, which JSON turns into `null`); the test now inserts the huge number as raw SQL, and removing one guard makes it fail with "out of range for type double precision".
- The performance panel's "Samples" counted malformed events too; it counts only samples with a valid fps now.

**Checked**

- `tests/server/deploy-analytics.test.ts` (38 tests, 7 static and 31 live): static: unique panel ids, no overlapping grid places, only the `tetrizz-db` datasource, `time` column on time series, only the two epoch macros, no `$player`, no write statements. Live (needs `TEST_POSTGRES_URL` and `psql`; CI sets `REQUIRE_ANALYTICS_TESTS=1` so a missing one fails instead of skipping): the script runs twice, every panel query runs as the role against rows written through the repository (a player, device, session, game, events with garbage payloads, history, rollups), values are right (players, games, games by mode, the one valid performance sample, the error hash, profile, best by mode), the role gets `permission denied` for `DELETE`, `UPDATE`, `TRUNCATE`, `CREATE TABLE`, `DROP TABLE` even after its read-only flag is switched off, a table created later is readable, and a bad role name is refused.
- Also by hand on a seeded database (60 players, 754 sessions, 2,238 games, 4,249 events over 46 days, written through `repository`): every query returns plausible rows as the role.
- Whole suite with PostgreSQL 16 here: 45 files, 694 tests pass. Prettier clean, `tsc` clean, ESLint 0 errors (78 warnings, as before). `check_deploy.py` passes (new part "analytics": placeholders, the datasource has no password in the file, the provider path, unique dashboard uids; Docker Compose rendering of the fourth combination and the missing-password refusal run only where Docker exists, i.e. in CI).
- `tests/harness/check_stack.sh analytics` (new variant, also in the CI matrix): the monitoring checks, then Grafana's health check for the `tetrizz-db` datasource, a `DELETE` sent through Grafana must be refused, and every query of both dashboards is run through `/api/ds/query` by Grafana itself.

**Not checked (needs the CI run)**

- No Grafana and no Docker here (Grafana is not on conda-forge or any allowed source), so nothing loaded these files in Grafana. Unproven until CI: that Grafana 13.3.1 accepts `type: postgres` in provisioning (the docs of 12.4 show it; the datasource became a standalone plugin in 13.2 and is preinstalled), `postgresVersion: 1000`, the empty placeholder files, the file-over-file mounts, `$ANALYTICS_DB_PASSWORD` expansion, the panel layouts and options as rendered, and the data links. The macros were checked against Grafana's 13.3 docs (`$__unixEpochFrom()` exists) and expanded by hand here.
- The job's `psql` with PostgreSQL 18 (here: client 16 against server 16), and the alpine image's `sh`. `\getenv` needs psql 15 or newer.
- Panels run on a database with 60 players; nothing was measured at volume (the heavy ones are the return-rate and performance queries; both are bounded by the time range and the 180 and 30 day retention).

**Open decisions for the owner**

- _Room list endpoint_: decided and built in Phase 8f (see "Phase 8f").
- The Player dashboard is by anonymous id only (accounts do not exist). Opted-out players are left out of the counts but their row remains (id and times).

## Phase 8d-2d - players see nothing about usage data (done)

Started from `TetriZZ_phase8d2c.zip`. Decision (owner, 21 Nov 2026), answering the open question of 8d-2c (should the notice link to `PRIVACY.md`): nothing about usage data is to be shown at all, because these are not personal data that players need to know or accept. So there is no link, and no notice either.

**Removed**

- The first-run notice, its text (`telemetry/notice.ts`) and the consent flow that held the client back until it was answered (`telemetry/consent.ts`, with its 9 unit tests in `tests/unit/telemetry-consent.test.ts`, including the test that kept the notice and `PRIVACY.md` in step).
- `ui/privacy.ts` (the notice dialog, the information dialog, the switch, ERASE MY DATA), the Options Privacy group (three rows and their handlers in `ui/screens.ts`) and `syncPrivacyGroup` in `ui/settings.ts`.
- The storage key `tetris_telemetry_notice` (`STORAGE_KEYS`, `TELEMETRY_NOTICE_KEY`).

**What the page does now**

- `startPageTelemetry()` (no argument) waits for the network settings, returns `unavailable` when the page has no identity or no server address that takes telemetry, and otherwise starts the client at once. Nothing is shown. `pageTelemetry()` is still null until the client has started.
- Kept on purpose: `tetris_telemetry=off` in browser storage. The client honours it (notes nothing, sends nothing, not even a first message). The harness pages that configure a server rely on it. It has no screen.
- Kept on purpose: the client's `setEnabled` and `eraseMyData`, the server's opt-out and erase endpoints and their tests. Nothing in the page's screens calls them now; accounts and a profile page will need them. Dead code in the page's sense, but part of the tested client.
- `PRIVACY.md` is rewritten as a reference for operators (what is sent, what is not, the controls that exist, retention, a note that whether players must be told depends on where they are and on local rules, not legal advice, and where a notice would go if it is ever needed). The notice and the Options text are no longer promised anywhere. `docs/PLAN.md` is unchanged and still describes the opt-out switch and a link; this entry supersedes it.

**Checked**

- `npx vitest run`: 44 files, 629 tests passed, 2 skipped (638 before, minus the 9 consent tests). Typecheck clean, Prettier clean, ESLint 0 errors (78 warnings, all in existing code).
- `tests/harness/check_telemetry.py` rewritten, 20 checks pass against the real built server: no dialog and nothing about usage data on the menu or in Options (A3 to A5, B1, B2); the client starts at once and `app_start` and a solo game reach the database (A1, A2, C1, C2); a page with `tetris_telemetry=off` makes no telemetry request and the server never hears of it (D1 to D3); two pages in one online room send one `room_create` and one `room_join` and the match is one game with two rows (E1 to E7). Deliberate break: putting a `data-privgrp` row back in Options made B1 and B2 fail; restored.
- Harness on both builds: solo traces, the 4-player bot trace and the fixtures identical to the goldens. Screens (single file): 76 shots, 24 failing, worst 8.4473 %, the same as before (the known font gap; no Options shot among them). `check_network_config`, `check_backend_pick` and `check_server_room` pass on the multi-file build.

**Not checked**

- ERASE MY DATA and the opt-out switch no longer run in a browser (no screen). The client and API tests cover the calls; `check_telemetry.py` no longer proves them end to end.
- `check_telemetry.py` is still not in CI. `check_front_door` (needs Caddy) and `check_server_real` (fails at A1 in this sandbox) were not run.
- CI has not run this zip.

**Open items**

- Rooms made through the LAN screen and the relay screen's own flow are not counted as room events (unchanged from 8d-2c).
- The client now starts at boot as soon as the network settings are known, so a very fast player can be in a game before it starts; those first moments are simply not noted.
- Accounts do not exist yet; when they do, `PRIVACY.md` must say what is linked to them.

## Phase 8d-2c - the client started, the notice, Options, `PRIVACY.md`, room events (done)

Started from `TetriZZ_phase8d2b.zip`. The page now sends telemetry when it has a server that takes it and the player has not said no. **Superseded in 8d-2d:** the first-run notice, the Options Privacy group and everything about them in this section were removed on the owner's decision; the rest stands.

**What was built**

- `telemetry/consent.ts` (pure, `startWhenAllowed`): decides when the client may start. No identity or no server address: nothing starts and nothing is shown. The player switched telemetry off earlier, or has seen the notice: the client starts. Otherwise the notice is shown and the client starts only after the answer; a page closed with the notice open has sent nothing. TURN OFF switches telemetry off before the client starts (`setEnabled(false)`), and the client tells the server at start.
- `telemetry/notice.ts`: the notice text (title, seven lines). `PRIVACY.md` says the same in more detail; `tests/unit/telemetry-consent.test.ts` keeps the two from drifting (the notice's promises must appear in `PRIVACY.md`).
- `telemetry/index.ts`: `startPageTelemetry(showNotice)` (the page supplies the dialog so this folder never imports the UI). The client exists as soon as it is made but `pageTelemetry()` stays null until it has started, so nothing is noted before the player could say no.
- `ui/privacy.ts`: the first-run notice (OK keeps it on; TURN OFF, or Esc, switches it off), the information dialog, the switch, and ERASE MY DATA (asks first, then says whether the server was reached; if not, the request is kept and sent later).
- Options: a Privacy group with USAGE DATA ON/OFF, WHAT IS SENT and ERASE MY DATA, shown only when the page has a telemetry server (`syncPrivacyGroup` in `ui/settings.ts`; hidden again once the server answered 404). The switch applies at once; it does not wait for SAVE.
- Storage key `tetris_telemetry_notice` (in `STORAGE_KEYS`; `TELEMETRY_NOTICE_KEY` in `telemetry/client.ts`).
- Events: `roomEntered { how, backend }` on the bus, emitted by `noteRoomEntered` from the six create/join success points in `net/online-lobby.ts` (a reconnect to a room the player already had is not a join); `boot/37-telemetry.ts` records `room_create` / `room_join` with `{ backend }`. New before-event `leaveOnlineRoom`, emitted at the start of `leaveOnlineRoom` and `forcedLeave`.
- `PRIVACY.md` at the repo root: what is sent, what is not, the player's choices, retention (events 30 days, games and sessions 180 days, daily totals without any player id for ever, a player's own daily numbers and personal bests until erased), notes for operators.

**A bug found and fixed**

A player who left an online match through the menu lost their game row (the match had one row instead of two). `leaveOnlineRoom` clears the room's state (the remote stations, the online flag) before it calls `quitToMenu`, so the quit hook could not read the page's own numbers. `boot/37-telemetry.ts` now reads them on the new `leaveOnlineRoom` before-event, while the room is whole (`quitVersus`). Proved with `check_telemetry.py`: with the hook removed, F5 fails; with it, it passes.

**How it was checked**

- `tests/harness/check_telemetry.py` (new; real time, about 2 minutes): the built page against the real built server with a SQLite file. Build the page with `TETRIZZ_SERVER_URL=http://127.0.0.1:18795`, then `python3 tests/harness/check_telemetry.py <dist> [<server>/index.js]`. It proves: the notice is shown and nothing is sent before it is answered; OK starts the client and the first batch (with `app_start`) arrives; the switch opts out and back in at the server, and a game played while off sends nothing; a game played while on reaches the database; ERASE MY DATA removes every row of the player; TURN OFF at the first start reaches the server as an opt-out with no event and no game; and two pages in one online room send one `room_create` and one `room_join`, and the match is ONE game with one row per player (the match id path, `takeMatchId`, now ran with two real pages).
- Lesson for harness checks: waiting for the database must go through the browser connection (`page.wait_for_timeout`), not `time.sleep`; the pages' requests pass through Playwright route handlers that only run while the connection is pumped, so a plain sleep stalls them and the page aborts its request after 10 seconds.
- The harness pages that configure a server (`check_server_room`, `check_server_real`, `check_backend_pick`, `check_front_door`, `check_network_config`, and `open_page` in `check_relay_handshake`) now set `tetris_telemetry=off`, so the notice does not block them and they send nothing. Pages that configure no server never show the notice.
- `npx vitest run`: 45 files, 638 tests passed, 2 skipped. 9 new tests (consent flow, notice against `PRIVACY.md`). Typecheck clean, Prettier clean, ESLint 0 errors (78 warnings in existing code).
- Harness, single-file and multi-file builds: solo traces and the 4-player bot trace identical to the goldens, fixtures pass. The screenshot part fails on 24 of 76 shots, worst 8.4473 %, the same numbers as the untouched 8d-1 and 8d-2a builds in this sandbox (the known font gap); the new Privacy rows are hidden on pages without a server, so no shot changed.
- `check_server_room` and `check_backend_pick` pass on the multi-file build after the last change; `check_network_config` passes. `check_front_door` needs Caddy and was skipped. `check_server_real.py` was not run (it fails at A1 in this sandbox, where the page's socket never reaches its proxy); `check_telemetry.py` ran two pages in a room on the real server with direct sockets, without that proxy.

**Open items**

- (Resolved in 8d-2d: there is no notice and no link.)
- Rooms made through the LAN screen and the relay screen's own flow (both end in `lanEnterOnlineLobby`) are not counted as room events; only the six online-lobby success points are.
- The notice is shown at boot after the network settings are known; a very fast player could be in a game by then. Not handled.
- `check_telemetry.py` is not in CI (it needs a page build for port 18795 and the server build).
- Accounts do not exist yet; when they do, `PRIVACY.md` must say what is linked to them.

## Phase 8d-2b - the page's hooks (done; the client is not started yet)

Started from `TetriZZ_phase8d2a.zip`. The page now notes its games and errors, but `pageTelemetry()` is still null, so every call is a no-op and nothing is sent. Starting the client is the first thing 8d-2c does, together with the TELEMETRY switch and the first-run notice, so that no page can send anything before the player can say no.

**What was added**

- `apps/web/src/telemetry/tracker.ts`: `createGameTracker(sink, playerId, now)`. Pure: takes snapshots, writes `record`, `recordGame` and `recordHistory` calls. Solo and versus are separate (`soloStarted/soloEnded/soloQuit`, `versusStarted/versusEnded/versusQuit`, `open()`).
- `apps/web/src/telemetry/errors.ts`: `describeError` (name, a message of at most 120 characters with long tokens blanked, `file.js:line` without any path, a hash of the top three stack frames) and `createErrorReporter` (each distinct hash once, at most five per page load).
- `apps/web/src/boot/37-telemetry.ts` (imported last in `main.ts`): the only place that reads page state for telemetry. Hooks on the event bus: `startCountdown` (before: close an open solo game as quit; after: note the start), `gameOver` (before: remember the saved best; after: report), `vsStartMatch`, `vsMatchEnd`, and the new `quitToMenu`. Plus `error`, `unhandledrejection`, `appinstalled` and the service worker's `controllerchange` (only when the page was already controlled, so a first install does not count as an update).
- `quitToMenu` now emits a `quitToMenu` before-event (the event map has it). Nothing listens besides telemetry, so the game is unchanged.
- `onlineSessionState.onlineMatchStamp` (`{ ts, order }`): the host sets it where it builds `settings.st`, a guest sets it in `onNetStart` from `settings.st` and `order`. The telemetry hook takes it at match start and clears it; a stamp older than two minutes is ignored. It feeds `matchGameId` so every page of one online match reports the same game id (8d-2a).

**What is reported (the rules, so the dashboards can rely on them)**

- A game that ended, or was left through the menu after at least one piece, is one game with the player's own row. A game left with no piece played is not reported. A tab that is closed or reloaded mid-game is not reported (there is no safe moment to read it).
- Modes: `endless`, `sprint`, `ultra`, `practice` for solo; `vs-<submode>` for local versus and `online-<submode>` for online (for example `vs-battle`, `online-wide`).
- Results: sprint is `win` when the line target was reached and `loss` when the board topped out first; endless, ultra and practice end as `finished`; versus is `win` or `loss`; leaving through the menu is `quit`.
- Versus rows use the player's own station (board 1). A page with no human on board 1 reports nothing. `bots` counts bot stations that are not remote online players; `botLevel` is the first bot's level. PPS and APM use the player's own play time; the game's `durationMs` is the longest play time of any player.
- Events: `game_start` (mode), `perf_sample` once per finished solo game or match with at least 120 frames (mode, fps, median, p95 and max frame ms, bot think ms, quality tier), `js_error`, `install`, `update_applied`. History: `personal_best` (score, or time in ms for sprint) using the page's own rule for a record.
- Decided here, easy to change: no separate `game_end` or `match_result` event, because the game row is that data and also covers quits.

**Checks**

- 22 new unit tests (`tests/unit/telemetry-tracker.test.ts`); ten deliberate breaks (quit with no piece, dropped match id, sprint win, seat clamp, personal best, start stamp, long tokens kept, dedupe, error limit, path leak) each failed the tests and were restored. Whole suite: 629 passed, 2 skipped. Prettier, ESLint (0 errors) and `tsc` clean; both builds pass.
- Harness on the single-file build: solo traces, the 4-player bot trace and the fixtures are unchanged (`verify.py --part solo`, `vs`, `fixtures`: PASS).
- Live-state check in Chromium on a throwaway build whose sink also logged to `window.__tseen` (not kept): a solo endless game to game over gave a `finished` row, `personal_best`, `perf_sample` and `game_start`; a sprint left through the menu gave a `quit` row; a versus match against one bot gave a `loss` row with `bots: 1`, `botLevel: 7`, PPS and APM; no page errors.

**Not checked yet**

- The online match id path (`takeMatchId`, the two-minute age rule, the host and guest stamps) has not run with two pages in a room; `matchGameId` itself is covered by 8d-2a's tests.
- Nothing was sent to a server (the client is not started). The end-to-end check against the fake and the real server belongs to 8d-2c.
- Screens part of the harness not rerun (no UI changed).

**Next: Phase 8d-2c**

1. Start the client at boot (`startPageTelemetry()` in `boot/37-telemetry.ts`), only with the switch and notice below in place.
2. Options: a TELEMETRY switch (shown only when a server is configured) and ERASE MY DATA behind the page's `askConfirm`; the choice goes to the server through the client's existing consent call.
3. The first-run notice (what is sent, what is not, how to turn it off), shown once.
4. `PRIVACY.md` at the repo root and a link from the notice.
5. Room events (`room_create`, `room_join`): entry points are scattered in `net/online-lobby.ts`, `net/relay.ts` and the LAN module (the `onlineRoomId =` assignments), so decide whether to add one `roomEntered` event and emit it from the success points.
6. Browser check: the built page against the fake server and the real server (`check_server_real.py` pattern), including two pages in one online room to prove the shared game id and the one-game-two-rows result.

## Phase 8d-2a - one game per match, the page's real dependencies (done; not wired into the page yet)

### Decision (owner, 20 Nov 2026)

A match of four humans is one game with four rows, not four games. More accurate for the dashboards; it needed a small server write, "add my row to this game".

### Server

- `recordGame(game, rules?)` now returns `created`, `joined`, `duplicate` or `refused`. When the id exists, the rows of the report that the game does not have yet are added in the same transaction; the game's own fields stay as the first report had them (so a multiplayer game's device class and app version are the first reporter's).
- A report belongs to an existing game only if its mode is the same and its start is within 2 minutes (`GAME_JOIN_WINDOW_MS`, option `gameJoinWindowMs`), and the game keeps at most `TELEMETRY_MAX_GAME_PLAYERS` (16) rows. Otherwise `refused`: nothing is written and the ack counts one in `rejected`. The check is inside the transaction; two joins at the same instant can overshoot the limit by a row (not tried on PostgreSQL).
- The ack has an optional `joined` count (left out when none); `/api/v1` stats have `gamesJoined`; `/metrics` has `telemetry_items_total{kind="game",outcome="joined"}`.
- The sender-only rule is unchanged (its existing test still passes, and a new one tries to smuggle in a third player's row while joining). An opted-out player adds nothing. ERASE MY DATA already handled shared games: it removes that player's row and the game only when no row is left (new contract test).
- A row joined after its day was rolled up shows in that day's numbers only when the day is rolled up again (a test shows that a second `rollupDay` picks it up). Not checked: whether the janitor rolls recent days up more than once.

### Page

- `GameReport.id` is optional: a valid shared id is used, anything else gets the client's own fresh id.
- `telemetry/address.ts`: `telemetryBase(configured, origin)` (http(s) or ws(s) URL, or a path on the page's origin; null switches telemetry off) and `matchGameId({room, stamp, order})`, a hash of the room id, the host's start stamp and the player order, valid for the server's id format, null when a part is missing (then each page reports under its own id).
- `telemetry/page.ts`: `createPageTelemetry(env)` (fetch with credentials omitted, no cache, a 10 s abort and `Retry-After`; `sendBeacon` with the string body; IndexedDB store or the memory store; storage that never throws; ids and jitter from crypto bytes, never `Math.random`) and `watchPage` (`online`, `pagehide`, hidden `visibilitychange`). All browser objects come in through `PageEnv`.
- `telemetry/index.ts`: `startPageTelemetry()` builds the env from the real `navigator`, `screen`, `matchMedia`, `netConfig`, `clock` and the player key, waits for `networkConfigReady()` (the runtime `config.json` may name the server), then starts the client; `pageTelemetry()` returns it or null. The two storage keys `tetris_telemetry` and `tetris_telemetry_todo` are in `STORAGE_KEYS`.

### Checked

- `npx vitest run`: 43 files, 607 tests passed, 2 skipped (the PostgreSQL contract). New: 6 shared-game contract tests (both databases' contract, run on SQLite here), 5 API tests including two real page clients reporting one match to the real API (the "feed the client's batches to the real server" item of 8d-1 is done: each client's start event, an event, a game and a history line were sent through `createTelemetryClient` to the real API and its queue emptied; the server then held both players' events and one game with both rows, and one client's ERASE MY DATA left the other's row), 26 page tests.
- Typecheck clean in every workspace, Prettier clean, ESLint 0 errors (78 warnings, none in the files of this step), both builds.
- Nine deliberate breaks, each failing at least one test: later row never added, same-mode/time check removed, row limit ignored, own-row filter removed, cookies sent, request timeout never armed, line-up left out of the match id, `ws:` not turned into `http:`, hidden check dropped. Files restored after each.
- Harness on the single-file build: solo traces and the 4-player bot trace identical to the goldens, fixtures pass. The screenshot part fails on 24 of 76 shots, worst 8.4473 %, and the untouched 8d-1 build fails the same 24 shots in this sandbox (the percentages differ by 0.0002 %), so it is the known font gap, not this step. The page does not import the telemetry code yet, so its behaviour is unchanged.

### Not checked

- `telemetry/index.ts` and the beacon path have not run in a browser (nothing imports `index.ts`); `createIndexedDbStore` still ran against `fake-indexeddb` only.
- PostgreSQL: the contract tests for the new join rules were not run on it (no database here; CI runs them).
- The harness' `Math.random` and boot rules are not exercised until the page starts the client.

### Plan for 8d-2b (the page)

1. Start the client at boot (`startPageTelemetry` after the identity), only when a server is configured.
2. The match id for online matches: the host makes `settings.st = {order, seed, ts}` and sends it in `start`; a guest's `onNetStart` copies it into the lobby state, the host's own copy is not stored, so keep the stamp on both sides (a new field in the online session state), build the id with `matchGameId({room, stamp, order})`, and fall back to the client's own id when any part is missing. The seed alone is not unique (it is the same for every match of a room).
3. Hooks: `game_start` and `game_end` (`startCountdown`, `gameOver`; solo modes use `game.score`, `lines`, `pieces`, `playMs`), `match_result` (`vsMatchEnd`), the game record for every mode with the player's own row, online room events, `js_error` (hashed stack, rate limited), `perf_sample`, `install`, `update_applied`, `personal_best` history.
4. Options: a TELEMETRY switch (only when a server is configured), ERASE MY DATA with a confirmation, and the first-run notice.
5. `PRIVACY.md`, and a browser check against the fake and the real server. Push the zip to the test repo afterwards.

## Phase 8d-1 - the page's telemetry client (done; not wired into the page yet)

### What the CI run of the 8c-4d zip showed (logs read in this chat)

- Every job passed: `check` (39 files, 545 tests, lint 0 errors and 78 warnings, types, both builds), `deploy-files`, `deploy-stack` lite and postgres and monitoring (`all good (monitoring)`: the Watchdog reached the heartbeat address through Prometheus and Alertmanager), `regression` (the screenshot step is informational: 72 of 76 shots differ, worst 8.76 %, the known font gap).
- `pages.yml`: build and `deploy-pages` v5 succeeded, the site is at `https://shayanzz.github.io/tetrizz-test/`. Whether Settings, Pages, Source is already "GitHub Actions" cannot be read from these logs; see 8c-4d.
- One odd line: `webhook deliveries failed so far: ?`. The step only prints; it never fails on it. Cause: Alertmanager 0.35's metric carries a `reason` label (`alertmanager_notifications_failed_total{integration="webhook",reason=...}`), so the exact-match grep found nothing. Fixed in `tests/harness/check_stack.sh`: it matches the label prefix and sums the series (tried on sample metrics). The `AlertDeliveryFailing` rule already uses `sum by (integration)`, so it was never affected. Not run in Docker; the next CI run shows a number.

### What exists (`apps/web/src/telemetry/`, imported by nothing yet)

- `queue.ts`: `createQueue(store, limits, warn)`. Items are events, games and history lines, each with the id the page made up. Capped at 1,000 items and 1 MB; an item over 8 KB is refused. When full it drops performance samples first, then other events, then history, then games, oldest first inside each group. `take` hands out the oldest items within the per-kind limits and a byte cap. Items noted before `load()` finishes are held and added after it, so they cannot take a stored item's place. A failing store is reported once and the queue goes on in memory. `createMemoryStore` is the fallback.
- `idb-store.ts`: `createIndexedDbStore(indexedDB)`, one object store keyed by `seq`.
- `device.ts`: `collectDevice(env)` never throws. It sends only what the server's user agent parsing cannot say: device class (touch and screen size, so an iPad that claims to be a Mac is a tablet), screen bucket (short side first, rounded to 20), pixel density (quarters), cores (a bucket), memory, language, display mode (single file, installed app, browser) and, from Chromium's high-entropy values, system name and version (Windows 11 read from platform version 13 or more) and Android model. Page fields override the server's parse (`mergeDevice`), so `os` is sent only when the high-entropy values were read.
- `client.ts`: `createTelemetryClient(deps)`; every outside thing (identity, server address, store, key-value storage, HTTP, beacon, clock, random, timers, online state) is injected. Calls: `start`, `record(kind, payload)`, `recordGame`, `recordHistory`, `flush`, `flushOnHide`, `setEnabled`, `eraseMyData`, `online`, `status`.

### How it behaves (decided here, easy to change)

- Nothing is noted or sent without an identity, a server address, and telemetry on. A server that answers 404 (no `/api/v1`) switches telemetry off for the rest of the page load and empties the queue; a 403 `identity` does the same.
- Sending: 20 s after the first item (1 s when 50 or more are waiting; 3 s after start), on `online`, and on page hide through `sendBeacon` (the key is in the body, so no header is needed). Up to 5 batches per flush, within the server's limits (200 events, 20 games, 50 history lines, about 200 KB). The POST is `text/plain`, so a page on another origin needs no preflight; PUT and DELETE carry `Authorization: Bearer <key>` and do.
- A batch is forgotten only after a 200 answer (the server answers stored, duplicate, rejected and stale items alike, all of which the page can forget). Network error, 5xx or 429: the queue stays and the wait grows from 30 s up to 15 min (with jitter, and at least the `Retry-After` the server sent). 400, 413 or 415: the batch is halved until a single item is left, which is dropped, so one bad item cannot block the queue.
- Every batch carries the session (id, start, `endedAt` = now, version, display mode, device class); the device goes with the first batch until the server has answered it. Items noted offline carry `offline: true`, and so does the session if it began offline. A page hide sends the queue and the new session end once; items already handed to the beacon are not handed over again, and stay queued until a normal answer confirms them (the server dedupes by id).
- The player's choices: `setEnabled(false)` empties the queue, stops noting, and tells the server (`PUT .../telemetry {optOut:true}`); a failure is remembered in `tetris_telemetry_todo` and retried at the next flush, start or `online`. `eraseMyData()` empties the queue and sends `DELETE`; if telemetry is off it then sends the opt-out again (the delete removes the flag). If the server says the player is opted out (another browser with the same key), the page switches off too, unless a choice of its own is still waiting to be sent.
- Storage keys: `tetris_telemetry` (`off` when switched off; absent means on) and `tetris_telemetry_todo`. **Both must be added to `STORAGE_KEYS` in `core/storage.ts` when the client is wired in**, and the todo key should not go into a settings export (a pending erase must not travel to another device).
- No `Math.random` is read (random bytes come from `crypto`, which the page identity needs anyway), so the harness' seeded sequence is not disturbed. Telemetry is off wherever no server is configured, which includes every harness page that does not configure one.

### Checked

- 19 new tests (`telemetry-queue`, `telemetry-device`, `telemetry-client`; `fake-indexeddb` 6.2.8 is a new dev dependency, looked up live on 20 Nov 2026 as the latest; published 8 Nov): 564 pass in total, 2 skipped as before; format, lint (0 errors, 78 warnings as before), typecheck and both builds clean. The built page is unchanged because nothing imports the new files.
- The tests found one real fault before it shipped: two flush timers (the 20 s one from `app_start` and the 3 s one from start) kept the later one, so the first batch waited 20 s. The timer now keeps the earlier deadline.
- Eleven deliberate breaks, each caught: samples not dropped first, cap not enforced, items noted before load not held, confirmed items never removed, no backoff on server errors, opt-out ignored, erase not repeating the opt-out, beacon repeating items, opt-out without the key, a refusal not remembered, an invalid batch never shrinking.

### Not checked

- No real browser: `createIndexedDbStore` ran against `fake-indexeddb` only (a private window or blocked storage would reject and fall back to memory; that path is tested with a failing store, not in Chromium). `sendBeacon` and `getHighEntropyValues` were not run anywhere.
- Not run against the real server: the client's request shapes were read from `api.ts` and `telemetry.ts` and checked against `parseTelemetryDevice`, but no test sends a batch built by the client into `parseTelemetryBatch` or the real `/api/v1`. Done in 8d-2a.
- The rule for who reports a game (8c-2a) was open here; decided in 8d-2a: one game per match, each page reports its own row.

### Plan for 8d-2 (the page)

1. `telemetry/index.ts`: real dependencies (identity from `net/identity.ts`, the server address from `netConfig` with the same rules as `serverSocketUrl` but http(s), `createIndexedDbStore(indexedDB)` or the memory store, `fetch` with a timeout and `Retry-After`, `navigator.sendBeacon`, `crypto` ids, the `online` and `pagehide`/`visibilitychange` listeners, `device` from `collectDevice` with the real `navigator`, `screen`, `matchMedia`).
2. Hooks: `app_start` (done by `start`), `game_start` and `game_end` (the `startCountdown` and `gameOver` events; solo modes use `game.score`, `lines`, `pieces`, `playMs`), `match_result` (`vsMatchEnd`), online room events, `js_error` (hashed stack, rate limited), `perf_sample` (from the overlay's counters), `install` and `update_applied`, `personal_best` history.
3. Options: a TELEMETRY switch (shown only when a server is configured), ERASE MY DATA with a confirmation, and the first-run notice (with onboarding).
4. `PRIVACY.md`, `docs/SERVER.md` and `CHANGELOG.md`.

## Phase 8c-4d - the second CI run of the stack (done)

### What the CI run showed (the 8c-4c zip, pushed to `ShayanZZ/tetrizz-test`; logs read in this chat)

- Passed: `check` (39 files, 545 tests, PostgreSQL 18, lint, types, both builds), `deploy-files` (every validator, the real-Caddy front door), `deploy-stack` lite and postgres to "all good" (images, front door, `scripts/healthcheck.sh`, backup, stop, restore, healthy again).
- `regression`: fixtures, solo traces and the 4-player trace pass on both builds (the 8c-4c `boot_draws` fix works on a real runner), and the relay, config, backend-pick and UI smoke checks pass. The informational screenshot step (`continue-on-error`) reports 72 of 76 shots different, 0.1 to 8.8 % of the pixels. That is the known gap in "Known gaps": the goldens were recorded in the sandbox's Chromium with its fallback fonts, the runner has other fonts. It is not a page fault and it is not a failed job. If a green screenshot step is wanted, the goldens have to be re-recorded on the runner (not done; see "Left open").
- `deploy-stack` (monitoring) passed, for the first time on a runner: Alertmanager healthy (the `tmpfs` option, the `nobody` user, `wget` in the image), Loki ready, Grafana's datasources and three dashboards, Alloy logs in Loki, `tetrizz_db_up` through Grafana, backup and restore with the monitoring stack up. It failed at the last step, the Watchdog heartbeat: "the heartbeat request is not the Watchdog alert", with only `POST /ping` and the headers in the sink's file.
- Cause: Alertmanager's log shows the first five attempts failing (the sink container was not started yet, normal) and then "Notify success" (attempts=6, 200 OK). The sink was `printf <response> | nc -l -p 8080` in busybox: `nc` stops when its input ends, so it wrote the headers and left without reading the 1,036-byte JSON body, which is where `Watchdog` is. Nothing is wrong in the stack; the test could not see what arrived.
- Fix (`tests/harness/check_stack.sh`): the sink is a few lines of Node (`http.createServer`, appends method, path and body to `/tmp/hits`) run with `--entrypoint node` from the already built `tetrizz-server:local`, so no extra image is pulled. Tried here as the same JS with a 1 KB JSON POST (method, path and body all recorded); `node --check` on the exact text that goes into `-e`; `bash -n` on the script.
- Also seen, harmless: Loki's "empty ring" line from its rate store in single-binary mode, node-exporter's InfiniBand collector error on the runner, Alertmanager retrying while the sink was not up.

### GitHub Pages in the test repo

Two Pages runs happened for the push: the repository's own `pages.yml` (built the page, deployed) and GitHub's built-in "pages build and deployment" with Jekyll, which built the repository root (its output is the README). The second one runs because Settings, Pages, Source is still "Deploy from a branch". Both deployed to the same site, so which one is live depends on which finished last (here `pages.yml`, by 20 s). Set Source to **GitHub Actions** (already in `docs/DEPLOYMENT.md`); then only `pages.yml` runs.

### Left open

- The heartbeat step has still not passed in CI (fixed here, not run in Docker).
- Screenshot goldens on a runner (above). Options: leave as is (informational), or have the job upload the runner's shots as an artifact and re-record the goldens from them.
- Telegram and Discord delivery, and the heartbeat against a real checking service, need a real deployment.
- File modes: the zip has the scripts executable, but git on Windows stores them as 644. Nothing needs the bit: CI, `compose.monitoring.yaml` and `docs/DOCKER.md` all run them as `bash scripts/...` or `sh`. The `git update-index --chmod=+x` step in the 8c-4c "Next" line is not needed.

## Phase 8c-4c - the first CI run of the stack, and Alertmanager (done)

### What the CI run showed (the 8c-4b zip, pushed unchanged to the owner's test repo; logs read in this chat)

- `check` (535 tests with PostgreSQL 18, lint, types, both builds) and `deploy-files` (every vendor validator including Docker Compose, Caddy, promtool, Loki, Alloy, shellcheck, and the real-Caddy front door) passed.
- `regression` failed at its first step: `verify.py --part solo` said the traces of endless, ultra, sprint and wide differ. Reproduced here at once (the very first snapshot, `cur` 6 instead of 5). Cause: the v1.2.0 page drew one number from `Math.random` at start to make its random player id (`tetris_pid`); since 8c-4b the id comes from `crypto.getRandomValues`, so the harness' seeded sequence, and with it every piece bag, was shifted by one. The goldens are right. Fix: `tests/harness/lib.py` skips one number for new builds (`boot_draws`; none for a path under `legacy/`). Both parts pass again on the multi-file and single-file builds. Lesson: the 8c-4b chat did not run `verify.py`; it must be part of any change that touches boot.
- `deploy-stack` (lite, postgres): images built, containers healthy, `/healthz`, `/readyz` and `/config.json` passed, then "the page is not served": `curl: (23) Failure writing output to destination`. Cause: `curl ... | grep -qi '<title>'` under `set -o pipefail`; `grep -q` leaves at the first match and curl, still writing the rest of a page bigger than a pipe buffer, fails. Fix: `check_body` fetches first and looks afterwards, for every such check in `check_stack.sh`; `count` and `inside` helpers likewise.
- `deploy-stack` (monitoring): everything up to Loki started; Loki stayed "unhealthy" and `docker compose up` stopped with "dependency failed to start". Cause found in the upstream Dockerfile (`cmd/loki/Dockerfile` at v3.7.9): the Loki image is `gcr.io/distroless/static:nonroot`, with no shell, wget or curl, so `CMD-SHELL wget ... || curl ...` can never succeed (the check script's own `docker compose exec loki wget` could not either). Loki itself is fine: the same configuration run here as a binary is ready after about 20 s. Fix: no health check on Loki, Alloy and Grafana use `service_started`, Prometheus scrapes Loki (and Alloy and Alertmanager) and `MonitoringComponentDown` fires when one stops answering, the stack check asks Loki through the Prometheus container (a busybox image with wget), and `check_deploy.py` fails a compose file that gives Loki a health check or waits for it to be healthy.
- Docker, Compose and the images work in CI as a whole: both Dockerfile targets built, the init jobs ran, Caddy and the server reached healthy, Prometheus reached healthy.
- Diagnostics: when a stack check fails it now prints each container's health check output (`docker inspect`, last probes with exit codes) before the log tails; the first run showed only that Loki was unhealthy and not why.
- 78 lint warnings (76 before; two came with the identity code); no errors.

### Alertmanager (decided by the owner: Alertmanager, not Grafana-managed alerting)

- `prom/alertmanager:v0.35.0` in `compose.monitoring.yaml` (looked up live on 19 Nov 2026: the newest release; published 9 Nov, v0.34.0 of 16 Aug is the fallback; 0.36 and 0.35.1 do not exist yet). One instance, `--cluster.listen-address=` (clustering needs a private address and Alertmanager exits without one: seen when run here without network). Health check `wget` on `/-/healthy` (the image is busybox-based, like Prometheus' that passed). Published on `127.0.0.1:9093` only.
- Configuration is made at container start: `deploy/alertmanager/routes.yml` (static: grouping, routes, inhibition) plus receivers written by `deploy/alertmanager/entrypoint.sh` (POSIX sh, runs as the image's `nobody` user) from `ALERT_TELEGRAM_BOT_TOKEN` + `ALERT_TELEGRAM_CHAT_ID`, `ALERT_DISCORD_WEBHOOK_URL`, `ALERT_HEARTBEAT_URL` in `.env`. Secrets are written to files in a 1 MB `tmpfs` (`/run/alertmanager`, mode 0700) and referenced with `bot_token_file`, `webhook_url_file` and `url_file`, so the YAML holds none and nothing secret reaches disk. A wrong value stops the container with a message naming the setting.
- Routing: everything goes to receiver `owner` (Telegram and/or Discord); grouped by alert name, first message after 30 s, at most every 5 min while the group changes, repeated every 4 h (critical: every hour); resolved messages are sent. `Watchdog` (always firing, `vector(1)`) goes only to receiver `heartbeat` (a webhook POST once a minute, no resolved message). Inhibition: `HostDiskCritical` over `HostDiskLow`, `TetrizzDatabaseOverBudget` over `TetrizzDatabaseNearBudget`, `TetrizzServerDown` over the server's other alerts.
- Prometheus: `alerting` to `alertmanager:9093`; new scrape jobs `loki`, `alloy`, `alertmanager`; new rules `Watchdog`, `MonitoringComponentDown` (`up{job=~"loki|alloy|alertmanager"} == 0` for 5 min), `AlertDeliveryFailing` (more than 2 failed deliveries in 30 min); 18 rules with promtool tests for each new one.
- Decisions (easy to change): the heartbeat is the answer to "the whole VPS is down" (nothing on the machine can report that); Telegram and Discord are the two receivers because the room server's own notifier already uses them (email left out; a receiver is a few lines in `entrypoint.sh`); the `ALERT_*` settings are separate from the server's `TELEGRAM_*` so another bot or channel can be used; `.env` holds them (like the other secrets of the stack) instead of Docker secrets files, so there is one place to edit; no Grafana datasource for Alertmanager (its own page on `127.0.0.1:9093` and `amtool` show and silence alerts).
- `docs/DOCKER.md` has an "Alerts" section (settings, how messages are sent, silencing with `amtool`, creating the heartbeat check at healthchecks.io, Better Stack or Uptime Kuma).

### Checked here

- A real Alertmanager 0.35.0 binary with the rendered configuration and a local webhook: the Watchdog alert arrived at the heartbeat address as a POST at once, `TetrizzDatabaseErrors` was suppressed while `TetrizzServerDown` fired, an unrelated alert stayed active.
- `amtool check-config` on the configuration rendered for no integrations, Telegram only and everything; `amtool config routes test`: Watchdog goes to `heartbeat`, a critical alert, a warning and an unknown alert go to `owner`. All in `check_deploy.py` (CI fetches amtool 0.35.0).
- 10 new vitest tests for the entrypoint (secrets only in owner-only files and never in the YAML or the output, receivers, every refusal); a deliberate break (`umask 022`) was caught.
- promtool 3.13.5: config valid, 18 rules, all unit tests pass. shellcheck 0.11.0 clean on the scripts, `check_stack.sh` (now included) and the entrypoint (as `sh`). `check_deploy.py`: also checks the Loki rule above (a deliberate break was caught), that `prometheus.yml` has the alerting target and the three scrapes, and that every alert named in `routes.yml` exists as a rule.
- Full unit suite: 524 pass, 2 skipped (PostgreSQL contract tests without `TEST_POSTGRES_URL`; CI runs them); format, lint (0 errors) and typecheck clean. The browser regression sequence of the CI workflow ran in full here against both builds, with `HARNESS_SLOWDOWN=2`: all steps pass.

### Not checked

- Docker, again (none here): the new `alertmanager` service has not started in a container (the `tmpfs` option `uid=65534,gid=65534,mode=0700`, the `nobody` user writing `/alertmanager` and `/run/alertmanager`, `wget` in the image); the stack check's heartbeat sink is a `busybox:1.37.0` container running an `nc -l` loop, whose `nc` behaviour was not run here; the tag `prom/alertmanager:v0.35.0` was not pulled.
- Telegram and Discord delivery against the real services (the sandbox cannot reach them). The Telegram `parse_mode: HTML` default message was not read.
- Docker Compose rendering of the new service (only YAML parsing here; CI's `deploy-files` renders it).

## Phase 8c-4a - the front-door bug and the static-host guides (done)

### Bug found and fixed

- `serverSocketUrl` (page) adds the socket path `/ws` to the configured server address. Caddy's `/config.json` in the VPS stack said `{"server":{"url":"/ws"}}`, so the page opened `ws://host/ws/ws`; Caddy forwards only `/ws`, so the socket never reached the server and online play fell back to the relay without a message (the room code still appears). The 8c-3 checks passed because each part was right on its own: `check_stack.sh` even grepped for `"/ws"`, and the Caddy test used a raw WebSocket client at `/ws`. The same wrong value was in `docs/DEPLOYMENT.md` (the `config.json` example) and in `docs/DOCKER.md`.
- Fix: the value is `"/"` (the page's own address). Changed in `deploy/Caddyfile`, `tests/harness/check_stack.sh`, `tests/harness/check_network_config.py` (harmless there), `docs/DEPLOYMENT.md` (with a note that the page adds `/ws`) and `docs/DOCKER.md`.
- Seen failing before it was fixed: `tests/server/deploy-front-door.test.ts` reads the Caddyfile, merges the `config.json` it serves into the default settings, runs `serverSocketUrl` on it and requires the resulting path to be one Caddy forwards; it failed with `/ws/ws` and passes now. `tests/harness/check_front_door.py` runs real Caddy 2.11.7 on the Caddyfile, the built server and the built page, has Chromium make a room through it, and requires exactly one socket, at `ws://<site>/ws` (with the old value the socket was `/ws/ws`). `deploy-files` in CI runs it.

### Static hosts

- `.github/workflows/pages.yml`: checkout 7, setup-node 7 with `.nvmrc`, `npm ci`, `npm run build` with the four `TETRIZZ_` settings read from repository **variables**, `upload-pages-artifact` 5, `deploy-pages` 5 (versions looked up on 18 Nov 2026: both Pages actions are on v5, whose runtime is Node 24). `configure-pages` is not used (nothing in a Vite build needs it). Runs on push to `main` and by hand; it does not run the tests (documented).
- `vercel.json`: no framework, `npm ci`, `npm run build`, output `apps/web/dist`, the same three security headers as the Caddyfile, immutable caching for `/assets/*`. Vercel's documentation (18 Nov 2026) lists Node 26.x as the default and reads `engines.node` before the project setting; `.nvmrc` is not read.
- `deploy/cloudflare/_headers`: the same headers, copied next to the built page by the build command (`npm run build && cp deploy/cloudflare/_headers apps/web/dist/_headers`), so it is optional and the stray file does not end up in the other builds. Cloudflare Pages' build image (v3) defaults to Node 22.16.0 but reads `.nvmrc` (26 here); it does not read `engines` and does not accept `lts/*`.
- Sub-path: the built site was served under `/TetriZZ/` and opened in Chromium (a stand-in for a GitHub Pages project site): title and menu render, the service worker scope is `/TetriZZ/`, no request fails except the expected 404 for the missing `config.json`.
- `check_deploy.py` gained a "static hosts" part (always runs, needs only PyYAML): `vercel.json` build command and output folder match the root script and Vite's output, installs with `npm ci`; `_headers` parses and only `/assets` is immutable; the three files send the same security headers as the Caddyfile; `pages.yml` pins every action to a major version, takes Node from `.nvmrc`, publishes the same folder, has the permissions and environment GitHub Pages needs, and passes every `TETRIZZ_` setting listed in `.env.example`. Its no-Docker fallback for port strings with `${...}` was wrong (four false failures); fixed.

### Description text (done after the 8c-4a zip, in the 8c-4b chat)

- `apps/web/index.html` (`description` and `og:description`) and `apps/web/public/manifest.json` now say "a fast, competitive Tetris game" instead of "a modern guideline Tetris". The wording is a placeholder the owner can change; `legacy/manifest.json` and the legacy page were left as the v1.2.0 reference. Prettier clean, build output checked, 494 tests pass (2 skipped).

### Checked

- 494 unit and server tests pass (2 skipped as before; 2 new), `format:check` clean, ESLint 0 errors (76 warnings as before), typecheck clean, `check_network_config.py` passes, `check_deploy.py` passes with Caddy installed (Docker, promtool, Loki, Alloy and shellcheck not installed here, so those parts are skipped).

### Not checked

- The three host files have not run on the real hosts: the GitHub Pages workflow, Vercel's reading of `vercel.json` (including the header patterns) and Cloudflare's `_headers` (including whether its `Cache-Control` replaces the platform default for `/assets/*`). The first push to a real repository is their test.
- Docker was still not run here, so the CI result of `deploy-stack` is still the first real run of the images.
- GitHub Pages' ten-minute cache is the platform's documented default and was not measured.

## Phase 8c-3 - the VPS stack (done; Docker itself not run here)

### What exists

- `Dockerfile`: stages `manifests` > `deps-all` / `deps-prod` > `build-server` / `build-web`, and two targets. `server`: `node:26.13.1-trixie-slim`, production dependencies only (28 MB of `node_modules`), the bundled `dist`, `tools/`, runs as `node`, health check with `node -e fetch(...)` against `/healthz` (no curl in the image). `web`: `caddy:2.11.7-alpine` with `deploy/Caddyfile` and the built page in `/srv`, health check on Caddy's admin endpoint.
- `compose.yaml`: `init` (one-shot: makes `./data/...` and gives `data/sqlite` to the `node` user), `server` (read-only root, `/tmp` as a 16 MB tmpfs, all capabilities dropped, `no-new-privileges`, 256 MB, heap capped at 192 MB, SQLite in `./data/sqlite`, optional `server.env`), `caddy` (80, 443 tcp and udp; starts after the server is healthy). `compose.postgres.yaml`: `postgres:18.7-alpine3.24`, data in `./data/postgres` (mounted at `/var/lib/postgresql`, the PostgreSQL 18 layout), health check, the server switched to `DB_DRIVER=postgres` and waiting for it. `compose.monitoring.yaml`: `init-monitoring`, Prometheus v3.13.5 (the LTS line), Grafana 13.3.1, Loki 3.7.9, Alloy v1.21.2, node exporter v1.12.1; `METRICS=on` on the server; only Grafana publishes a port, on 127.0.0.1.
- `deploy/Caddyfile`: `/ws`, `/api/v1/*`, `/healthz`, `/readyz` to the server with the Host header kept; `/metrics` answered 404 by Caddy; `/config.json` answered by Caddy itself with the same-origin socket (so one page build runs anywhere); no-cache for the page, `sw.js` and manifest, immutable for `/assets`, a day for icons; no access log; security headers. `deploy/env.example` lists every setting of the stack.
- `deploy/prometheus` (scrape config, 15 alert rules in two groups, unit tests), `deploy/loki`, `deploy/alloy` (discovers the project's containers through the Docker socket, labels them `service`, replaces IPv4 addresses with `<ip>` before storing), `deploy/grafana` (provisioned datasources with fixed uids, a dashboard provider, three dashboards of 12, 17 and 16 panels).
- `apps/server/tools/sqlite-backup.mjs`: snapshot of the live database with `VACUUM INTO`, then an integrity check and a check that it is a TetriZZ database; also `--check FILE`.
- `scripts/backup.sh` (SQLite snapshot or `pg_dump -Fc`, verified, 7 daily and 4 weekly copies, optional `rclone copy` off-site, lock against overlap, exit code 2 for a failed upload only), `restore.sh` (checks the file first, asks for RESTORE, stops the server, keeps the old SQLite file or dumps the PostgreSQL database first, single-transaction restore, starts the server and waits until it is healthy), `healthcheck.sh` (containers, `/healthz` through Caddy, disk), `lib.sh`.
- Checks: `tests/server/deploy-scripts.test.ts` (9), `tests/server/deploy-monitoring.test.ts` (14), `tests/harness/check_deploy.py`, `tests/harness/check_stack.sh`, and two CI jobs (`deploy-files`, `deploy-stack` for lite, postgres and monitoring). `docs/DOCKER.md` explains the stack; `docs/SERVER.md`, `CHANGELOG.md`, `.gitignore` updated.

### Decisions made here (easy to change)

- **Versions** were looked up live on 17 Nov 2026: Node 26.13.1 is the current LTS (26.x became LTS in October; released 11 Nov), Caddy 2.11.7, PostgreSQL 18.7 (19 was still a release candidate on Docker Hub, so not used), Prometheus 3.13.5 (the LTS line; 3.15 is the newest but not LTS), Grafana 13.3.1, Loki 3.7.9, Alloy 1.21.2 (Promtail is not used), node exporter 1.12.1. The Docker Hub pages are cached snapshots from different days, so a newer patch release may exist; the release files of Caddy, promtool, Loki and Alloy at exactly those versions were downloaded and run here, the Docker tags were not pulled.
- **Debian slim, not Alpine, for the server image**: glibc, no surprises with `node:sqlite` or `pg`. Caddy and PostgreSQL use their Alpine images.
- **Bind mounts under `./data`, with one-shot `init` jobs**, because a bind mount Docker creates itself belongs to root and the services do not run as root. PostgreSQL needs none (its entrypoint takes its own folder).
- **`.env` for the stack, `server.env` for the server.** A server setting that is empty counts as unset (checked in `config.ts`), so nothing breaks when a variable is passed empty.
- **No `docker compose up --wait`**: it is not certain to accept one-shot services that exit 0, so the scripts poll health themselves (`wait_ready`).
- **The snapshot is made in the data folder, not `/tmp`**: the container's `/tmp` is a small tmpfs and counts against its memory.
- **Log shipping through the Docker socket** (Alloy). It is the one choice that works with the least code and it is also the one that trusts a container with the machine; documented in `docs/DOCKER.md`, with how to leave it out.
- **Prometheus renames the server's `job` label to `exported_job`** (its own `job` wins). Rules and dashboards use `exported_job`; a test checks that every label and label value they use exists in the real `/metrics`.
- **Off-site copies are `rclone copy`, never `sync`**: a wrong remote path then cannot delete anything.

### Checked

- Docker Compose 5.7.1 (`config`) renders lite, postgres, monitoring and all three together; a missing `POSTGRES_PASSWORD` or `GRAFANA_ADMIN_PASSWORD` stops it. A first version had a YAML error in the PostgreSQL file (a colon inside the error message); found and fixed that way.
- Caddy 2.11.7 validates the Caddyfile for `:80` and for a host name, and `caddy fmt` finds nothing to change. It ran in front of the built server and page: `/` and `/sw.js` no-cache, `/assets/*` immutable, icons a day, `/config.json` no-store, `/healthz` and `/readyz` through, `/metrics` 404 through Caddy (and refused directly when a forwarded-for header is present), a WebSocket from the site's own origin accepted, one from another origin 403. The first version had the cache rules wrong (assets and icons came back as no-cache because the catch-all header won); found by this run and fixed with a negative matcher.
- promtool 3.13.5: configuration valid, 15 rules found, unit tests pass (they first failed on a bad test series for the stalled-maintenance alert; fixed). Loki 3.7.9 `-verify-config` passes. Alloy 1.21.2 `validate` passes and fails with exit code 1 on a deliberately broken file.
- The Dockerfile's stages were replayed without Docker in a clean copy holding only the files it copies: production install, server build, page build, the runtime layout started and its health check command exits 0, the snapshot tool run as `backup.sh` runs it leaves nothing behind.
- shellcheck 0.11.0 is clean on all scripts. The nine script tests pass; breaking the scripts on purpose (no rotation, server never stopped, no check before the swap) made exactly the matching test fail each time. The monitoring tests catch a misspelt metric in a rule or a dashboard, and `check_deploy.py` catches an unpinned image or a published database port.

### Not done / open

- **`docker build` and `docker compose up` were not run** (no Docker daemon in the sandbox). The `deploy-stack` CI job does it for three variants; it has not run yet. Specifically unproven: the `wget`/`curl` health checks inside the Grafana, Loki and Prometheus images, Alloy reading the Docker socket and the `service` label, the node exporter mounts, PostgreSQL with all capabilities dropped but five, Caddy with only `NET_BIND_SERVICE`, Grafana 13 loading the dashboards (they are classic JSON, schema 39, written by a script; no Grafana was available to open them), and the memory ceilings (sums, not measured).
- **(Closed in 8c-4c: Alertmanager.)** Prometheus alerts were evaluated and shown but delivered nowhere. Options: Alertmanager (Telegram, Discord and email receivers; needs its secrets as files because it does not read the environment) or Grafana-managed alerting (contact points and rules provisioned from files). The server's own notifier covers what it can see from inside; "server down" and "disk full" are the gap. `scripts/healthcheck.sh` with an uptime ping covers "is it up" meanwhile. Decision for the owner.
- Grafana reading PostgreSQL directly for business dashboards (PLAN.md 11.3) needs a read-only database user and a provisioned datasource; not done. The dashboards use the server's `/metrics`, which already carries today's players, sessions, games by mode and errors.
- The room list endpoint, the deploy guides per host, and everything on the page's side of telemetry remain, as before.

## Phase 8c-2b - `/metrics`, the janitor and the notifier (done)

### What exists

- `apps/server/src/metrics.ts`: `createMetrics(sources, info)` builds one registry per server (the standard process and Node metrics under their usual names, plus `tetrizz_*`). The counters the server already keeps (`stats()`, `apiStats()`, the janitor's status, the notifier's counters) are read at scrape time, so no hot path changed; the only value recorded as it happens is `tetrizz_ping_seconds`, the heartbeat round trip (the server stamps each ping and measures the pong). `mayReadMetrics` is the one place that decides who may read; `registerMetricsRoute` answers refusals with the same 404 as an unknown route. The full list of metric names is in `docs/SERVER.md`.
- `apps/server/src/janitor.ts`: `createJanitor` with `runLive` (today every `JANITOR_LIVE_SECONDS`; the first pass after midnight also closes the previous day), `runSettle` (every `JANITOR_SETTLE_MINUTES`: roll up the last `JANITOR_LOOKBACK_DAYS` days, purge, compact, count rows, check the budget; the first settle after a start rolls up 14 days), `rollup(day)` (queued with the jobs), `effectiveRetention()`, `status()`. One job at a time; a job already waiting is not queued twice; a failure is counted, logged and reported and the next run tries again. `start()` waits 10 s after listening.
- `apps/server/src/notifier.ts`: delivery only. Telegram `sendMessage` and a Discord webhook (`allowed_mentions` empty), 8 s timeout, one retry on a network error, 429 or 5xx, messages in order, a cooldown per kind (30 min by default; a minute for start and digest; one per job for janitor failures), held-back messages counted in the next one, text cut to what each service takes, credentials in addresses removed, and only the channel and the status or error name logged (the bot token is part of Telegram's address).
- `apps/server/src/alerts.ts`: the rules: a start message, the daily digest (rolls up yesterday through the janitor first), database errors, janitor failures, 80 % and 100 % of the budget, event-loop delay (`monitorEventLoopDelay`, 99th percentile every 10 s, twice in a row), an error burst (`NOTIFY_ERROR_SPIKE` unexpected errors in the window; counted by Fastify's `onError` hook and by database errors).
- `config.ts`: `metrics`, `janitor` and `notify` groups and the new variables (`METRICS`, `METRICS_TOKEN`, `JANITOR*`, `SERVER_NAME`, `TELEGRAM_*`, `DISCORD_WEBHOOK_URL`, `NOTIFY_*`). A wrong value stops the start and the message names it without repeating a secret.
- `app.ts`: builds the notifier, janitor, metrics and alerts; `ServerApp` now exposes `janitor`, `alerts`, `notifier`, `metrics`; `ServerDeps` gains `fetch` and `sleep` for tests. Timers start in `listen()`, not in `createServerApp`. A stop now stops the alert timers, lets a running janitor job finish before the database is closed, and waits for messages in flight. The old limiter sweep timer was renamed `sweeper` (it was called `janitor`).
- `docs/SERVER.md`, `apps/server/.env.example` and `CHANGELOG.md` describe all of it.

### Decisions made here (easy to change)

- **`@prometheus-io/client` 0.16.1, not `prom-client`.** The previous note named prom-client 15.1.3 as the latest. Installing it printed a deprecation notice: the project was renamed and moved under the Prometheus organisation (0.16.0 on 24 Aug 2026, 0.16.1 on 27 Aug; the API is the same; Node ^22, ^24 or >=26). Looked up live on 16 Nov 2026. In 0.16.1 a gauge without labels exists at 0 from the start and `reset()` brings it back, so the metrics helper removes such a series first and sets it only when there is a value (no budget, no database or no run yet reads as absent, not 0). A test covers it.
- **`/metrics` is off by default** and, when on, answers a bearer token or a request without proxy headers. Not a separate port: a second listener would mean a second set of settings for little gain, and the compose files keep the address private anyway. A server on the internet with `METRICS=on` and `TRUST_PROXY` unset behind a proxy that does not send `X-Forwarded-For` would answer everyone; use a token there (the guide will say so).
- **Game numbers in `/metrics` come from the rollups**, refreshed by the janitor, never from a query per scrape. Modes beyond the twelve most played today are summed as `other`, because the page may send any short lowercase mode name and a metric label must not grow without limit.
- **Retention cuts halve every retention per step** (events 30, 15, 7, 3, 1; games and sessions 180, 90, 45 ...), at most six times, never below a day; lifted one step at a time under 70 %. On PostgreSQL the file does not shrink without `VACUUM FULL`, so a cut can stay in force there (documented; watch `tetrizz_retention_cut_level`).
- **Raw rows are only purged from days that were rolled up**, as before. A day outside the 14-day catch-up and 3-day lookback that was never rolled up keeps its raw rows (it costs disk, loses no data).
- **Digest timing without storing state:** a start after the digest hour does not repeat that day's digest, and a server that was down at the digest hour skips that day. Storing the last digest day in the database would fix that and needs a migration; not done.
- **The alert rules live in `alerts.ts`, delivery in `notifier.ts`**, so Alertmanager-style rules can later move to Grafana without touching the sender.

### Checked

- `tsc` for every workspace, ESLint (0 errors; the 76 warnings were there before), Prettier, `vitest` 469 passed and 2 skipped (the PostgreSQL contract tests when no `TEST_POSTGRES_URL` is set; as before).
- The built `dist/index.js` run as a real process with `DB_DRIVER=sqlite METRICS=on`: `/healthz` 200, `/metrics` shows `tetrizz_info`, `db_up 1`, the janitor's runs and the table row counts, a request with `X-Forwarded-For` gets 404, a bad `METRICS`/`TELEGRAM_*` value stops the start with a message that names each problem, and SIGTERM ends the process in about 50 ms, also after the janitor timers have started.
- Not run here: the browser harness (`npm run verify`, `check_server_real.py`): the page and the room model were not touched. Not run: Telegram and Discord against the real services (the sandbox cannot reach them; delivery is tested with a recording `fetch`), PostgreSQL (no server here; the janitor only uses repository methods the contract tests cover on both), and a real Prometheus scrape.

### Not done / open

- Reconnects (seats resumed) are not a metric: the reference model does not count them.
- The page still sends nothing; the player-id question is closed (see "Player identity" below).
- Each metric name and the digest text are untested against a real Grafana; the dashboards come in 8c-3.

## Phase 8c-2a - the database inside the server and `/api/v1` (done)

### What exists

- `packages/protocol/src/telemetry.ts` (no imports): the batch format (`TelemetryBatch`: `v`, `playerId`, `sentAt`, optional `device` and `session`, lists of `events`, `games`, `history`), `TelemetryAck`, the limits (256 KB body, 200 events, 20 games, 50 history lines, 2 KB per payload) and `parseTelemetryBatch`. A request that is not shaped right is an error; a single item that does not fit is left out and counted (`rejected`), so one bad event cannot make a page retry for ever. Ids are `[A-Za-z0-9_-]{8,64}`, kinds `[a-z][a-z0-9_]{0,39}`, times 2000 to 2100. The page will import the same parser.
- `apps/server/src/config.ts`: `database` (`off`, `sqlite` with a path, `postgres` with `DATABASE_URL`, optional `DB_SCHEMA`, `DB_POOL_MAX`), `retention` (events 30, games 180, sessions 180 days), `dbMaxMb`, `telemetry` limits. Read now; the retention and budget are acted on in 8c-2b.
- `apps/server/src/telemetry.ts`: `ingestBatch`, `correctTime`, `clockSkew`, `deviceFromUserAgent` (bowser 2.15.0, published 26 Oct 2026), `mergeDevice`. No HTTP in it.
- `apps/server/src/api.ts`: `registerApi(fastify, deps)` returns `{ stats, sweep }`. Everything is under the prefix `/api/v1` in one encapsulated plugin: origin check and CORS in an `onRequest` hook, `OPTIONS` preflight, a `text/plain` body parser (JSON text; what `sendBeacon` sends without a preflight), its own error and not-found handlers (plain `{ ok: false, error }`, no detail), a per-address request bucket (30 a minute, burst 10) and a per-address bucket for ids the server has not seen (60 an hour, burst 20). `ApiStats` has the counters `/metrics` will export.
- `apps/server/src/app.ts`: `createServerApp` opens the repository from the settings (or takes `deps.repository`, which the caller then closes), registers the API only when there is one, sweeps its limiters with the existing janitor timer, closes an own repository after `fastify.close()`, and exposes `repository`, `apiStats()`; `deps.clock` and `deps.onDbError` are new. `/readyz` adds `"database": "ok" | "down"` when there is a database and stays 200 (rooms do not need it); without a database it is unchanged.
- `apps/server/src/index.ts`: a failed start prints only the error's message (a database address holds a password); the start line says the driver and, for SQLite, the path.
- `db/sqlite.ts` now gets `DatabaseSync` with `process.getBuiltinModule("node:sqlite")` inside `openSqlite`, so `node:sqlite` (which prints an experimental warning on Node 22) is loaded only when SQLite is chosen. Verified: the built server with `DB_DRIVER=off` prints no warning.

### Decisions made here (easy to change)

- **`DB_DRIVER` defaults to `off`.** Rooms-only servers keep working exactly as before and create no files; the compose files of 8c-3 will set `sqlite`. PLAN.md names only `sqlite|postgres`.
- **Only the sender's own row of a game is stored.** Rows for other ids are rejected, so nobody can write results under another player's id. Consequence: a match of four humans is four games if every page reports it (each with its own game id), or one game with one row if they share a game id (the first report wins, the others are duplicates). The rollups count game rows. Pick the page's rule when the page side is built; if one shared game with all human rows is wanted, the repository needs a "add my row to this game" write.
- **Time correction.** `moved = at + (receivedAt - sentAt)`, never later than the arrival time; older than the retention is `stale` and dropped (events, games), sessions and history use a 400-day limit. An item that arrives more than 5 minutes after it happened, or that the page marks, is stored as `offline`.
- **An opted-out player is not followed:** their batches are answered `optedOut` before anything is written (no `last_seen` update, no device). The opt-out `PUT` creates the player row if it is missing (the flag lives on it); that row holds the id and two times only. After a `DELETE` the opt-out flag is gone with the row, so a page that erases itself must send the opt-out again if telemetry is off.
- **No zod, no `@fastify/cors`:** the parser is a page of plain code in the protocol package and CORS is five headers (`@fastify/cors` 11.4.3 was published three days before this work).
- **`/metrics` and the ingest share no code yet;** `ApiStats` is the seam.
- Dedupe of a retried item works by id alone; the corrected time of a retry differs from the first by the network delay, which no row depends on.

### First CI run (the 8c-4a zip pushed to a test repo; read in the 8c-4b chat)

- `check` and `deploy-files` passed. `deploy-files` includes the front door with real Caddy, the built server and the built page: the page opened its socket at `/ws`, a room was made, no page errors.
- `deploy-stack` (lite, postgres, monitoring) failed within a second: `tests/harness/check_stack.sh: Permission denied`. The executable bit is lost when a zip is unpacked or committed from Windows. Fixed by calling it through `bash` (workflow, the script's own calls to `scripts/*.sh`, the cron lines in `docs/DOCKER.md`). **On the owner's machine also run** `git update-index --chmod=+x scripts/*.sh tests/harness/check_stack.sh` after `git add`, so a checkout on the VPS keeps them executable.
- `regression` failed at `check_relay_room.py`: "guest lists the host" after a fixed 2.5 s wait, then a click on a button that was not there yet. The same check passes here, so it was timing on a slower runner. Fixed: that check now polls for what it expects (`wait_until` in `lib.py`, up to 20 s) and prints what the guest saw on failure, and every fixed wait in the relay checks is multiplied by `HARNESS_SLOWDOWN` (2 in the `regression` job). Steps after it (leave, join errors, backend pick, UI smoke, single-file checks) did not run; the leave check passes here at a slowdown of 2.
- Pages workflow: `build` passed, `deploy` failed with 404 "Ensure GitHub Pages has been enabled": not a code fault. In the repo: Settings, Pages, Source: GitHub Actions. Not needed for the test repo.

### Player identity (the open security point of 8c-2a, closed in the 8c-4b chat)

The point: a player id was both the identifier and the only key, and ids are public (every roster lists them). A `hello` with another player's id replaced that player's connection, `join` took a held seat back without a password, so any member of a room could take another member's seat, the host's included; and anyone who knew an id could `DELETE` that player's data or switch their telemetry off.

Decided by the owner ("production level, no breach"): fixed before the page ships telemetry. The design differs from the first idea (a key hash remembered per id), because that needs a table, can be pre-empted (someone who learns an id from a public relay room could bind it to their own key first and lock the real player out) and needs a migration. Instead the id is derived from the key, so an id can only be presented by whoever holds its key and the server remembers nothing:

- `packages/protocol/src/identity.ts`: `isPlayerKey`, `playerIdFromKey` (first 32 hex of SHA-256 of `tetrizz-player-id-v1:` + key), `keyMatchesId`, and a plain synchronous SHA-256 (the page needs the id at boot; checked against Node's `crypto` for every length around the block borders).
- `hello` gains `key`; the room model refuses a hello whose key does not derive to its id with `refused`/`identity` and ends the connection (new `ServerRefusal` value). A hello with no key parses and is refused the same way, so old pages are told why.
- `/api/v1`: `parseTelemetryBatch` returns the batch's `key` beside the batch (never inside it); `POST /telemetry` checks it (403 `identity`, 400 when missing), `PUT`/`DELETE` check `Authorization: Bearer <key>`; CORS now allows the `Authorization` header; `ApiStats.identityRefused` and `tetrizz_api_refused_total{reason="identity"}`. The key is never stored or logged (test).
- Page: `net/identity.ts` makes the key (`crypto.getRandomValues`, 32 bytes) at boot and keeps it in the tab's and the browser's storage as `tetris_pkey`; `myPlayerId` is derived from it for every backend (relay, Supabase, LAN and server), so the id format is now 32 hex characters; the old random `tetris_pid` is removed. The key reaches only `server-socket.ts` (a `key()` dependency read at each connection) and is never in a room message. If the server answers `identity` the socket reports `"identity"`, the room backend answers `failed` (not "unreachable", so it does not slip silently to another backend) and the page logs a warning. If there is no cryptographic randomness the page still plays on the relay and LAN with a throwaway id and the own server refuses it.
- `boot/34-online-sync.ts` no longer adopts the id of the last room (it was always this tab's own id; now it cannot differ from the key's).
- **For the page's telemetry client (next):** send `key` in every batch, `Authorization: Bearer <key>` on `PUT`/`DELETE`; take the key from `playerKey()` in `net/identity.ts`. **Keep `tetris_pkey` out of the settings export and out of any bug report** (the export does not exist yet; `STORAGE_KEYS` lists the key for the typed storage layer only).
- Two tabs of one browser share one key and so one id, as they shared the old id; a page that needs its own player (the browser checks do) sets `sessionStorage.tetris_pkey` before it starts (`tests/harness/lib.py`: `player_key`, `player_id`).
- Not covered: a key taken out of the browser; rooms on the relay, Supabase and the LAN, where nothing checks ids; plain `ws://` and `http://`, where the key is readable on the wire.

Checked: 514 unit and server tests pass (2 skipped; 20 new: SHA-256, derivation, page identity, model refusals, takeover attempt, real-server refusal, API 403/400, key never stored, client `identity` result, metric). Browser checks that ran here and pass: `check_server_room.py` (the fake server now verifies each hello's key; new A2b), `check_relay_handshake.py`, `check_relay_join_errors.py`, `check_relay_leave.py`, `check_relay_room.py`, `check_backend_pick.py`. **Not run:** `check_server_real.py` and `check_front_door.py`: in this sandbox `check_server_real.py` fails at A1 on the untouched 8c-4a zip too (the page's socket never reaches the proxy), and Caddy is not installed; run both on a machine that has them.

### Checks

- 36 new tests, 430 pass (394 before), 2 skipped (PostgreSQL contract). `tests/unit/server-telemetry.test.ts` (18): the parser (shape, limits, bad items counted, payload size, device fields, sessions, games, ids), clock correction (page behind, page ahead, never future, too old, retry), device description (the S8+ user agent reads as mobile Android 8.0, Chrome 126, Blink), the database settings and that a wrong address is never echoed. `tests/server/api.test.ts` (18, real server on a real port, raw HTTP, in-memory SQLite, fixed clock): everything stored and readable back, the same batch twice, a phone two hours behind, offline and stale events, only the sender's game row, `text/plain` bodies, 400/413/415/404, opt-out and opt-in, deletion (and the same answer twice), origin and CORS and preflight, the single-file origin, both limiters, a database failure (503, error reported, server up), `/readyz` with the database down, no database, and a server that opens and closes its own database.
- Twelve deliberate breaks, each caught by the tests meant for it: clock skew ignored, opt-out ignored, other players' rows kept, stale events kept, offline lag ignored, origin check off, request limit off, delete doing nothing, text/plain parser gone, new-player limit off, database error not reported, CORS header missing.
- Typecheck, Prettier and lint (0 errors, 76 warnings as before) pass. `npm run build -w @tetrizz/server` gives one 86 KB `dist/index.js`; `bowser`, `pg` and Fastify stay external, `node:sqlite` is read at run time. The built server ran on Node 22.23.4 with `DB_DRIVER=off` (`/api/v1` is 404, no warning, `/readyz` unchanged) and with SQLite in a file (a batch stored, `/readyz` says `database: ok`, a clean SIGTERM, no client address in the log).

### Not checked

- PostgreSQL with the ingest path: the API tests use SQLite only (the repository's own contract tests cover both); the ingest does about eight small writes per batch, none of them in one transaction (each repository call is its own), which is fine for idempotent items but was not measured under load.
- No Caddy in front (`TRUST_PROXY`, the Host header and `X-Forwarded-For` for the limiters), no real browser (CORS preflight from another origin was checked with raw requests only), no real phone.
- Volume: nothing measured beyond a few rows. `touchPlayer` is called twice and `recordDevice` once per batch, even when nothing changed.
- Node 26: the sandbox has Node 22; the lockfile was extended by `bowser` only.

## Phase 8c-1 - the database layer (done)

The first part of Phase 8c: the code that stores things, built and tested on its own. It lives in `apps/server/src/db/` and nothing in the server imports it yet (as with 7d-1, the shipped behaviour is unchanged). `apps/server/package.json` gains `pg` 8.23.1 and `@types/pg` 8.23.1.

### What exists

- `types.ts`: the `Repository` interface and every input and output type. Times are epoch milliseconds, a day is a UTC `YYYY-MM-DD`, flags are 0/1 in both databases so both take the same parameters.
- `repository.ts`: every query, written once in SQL that both databases accept (`?` placeholders, `ON CONFLICT`, `CAST`). `executor.ts` is the small driver interface (read, write, transaction, migration lock); `sqlite.ts` and `postgres.ts` implement it. The PostgreSQL driver rewrites `?` to `$1, $2, ...` and returns 64-bit integers as numbers.
- `migrate.ts` and `migrations/{sqlite,postgres}/0001_init.sql`: numbered migrations bundled into the server at build time (`import.meta.glob` with `?raw`), recorded in `schema_migrations` with a sha256 checksum. The runner refuses to start when the database holds a migration this build does not know (made by a newer server) or when an applied migration was edited. Each migration runs in one transaction. PostgreSQL migrates under an advisory lock, so two servers starting together migrate once.
- `index.ts`: `openRepository({ driver: "sqlite", path } | { driver: "postgres", url, schema?, poolMax?, onError? })` connects, migrates and returns the repository. `pg` is loaded with a dynamic import only for the PostgreSQL driver.
- Tables: `players`, `player_devices` (one row per coarse device description, keyed by a hash of it), `sessions`, `games`, `game_players` (humans only; bots are a count on the game), `events` (raw), `player_history` (append-only), `daily_stats` (long form: day, metric, dim, value; for example `games` / `mode:sprint`), `player_daily`, `rollup_days` (which days have been rolled up), `schema_migrations`.
- Repository behaviour: `touchPlayer` moves `first_seen` back and `last_seen` forward only; `recordDevice`, `startSession`, `recordGame`, `insertEvents` and `addHistory` are idempotent by an id the page makes up (a game and its players are stored in one transaction; a refused part undoes the whole game; `insertEvents` returns how many were new); `endSession` keeps the latest end; `rollupDay(day)` recomputes one UTC day (`games`, `play_ms`, `sessions`, `players_active`, `players_new`, `errors`, games by mode and by device class, and per player: games, play time, lines, best score) and can run again at any time; `purge` deletes events, games and sessions older than a cutoff in batches, but only from days that `rollup_days` says were rolled up; `deletePlayer` removes everything about one player (a game that no other human played is deleted too; anonymous rollups stay); `counts`, `sizeBytes`, `compact` (SQLite: incremental vacuum and a WAL checkpoint; PostgreSQL: nothing) and `ping` are for the metrics and the janitor.
- SQLite setup: a new file gets `auto_vacuum = INCREMENTAL` before the first table, then WAL, `synchronous = NORMAL`, `busy_timeout = 5000`, foreign keys on. One connection; statements and transactions are queued one after another, and every transaction starts with `BEGIN IMMEDIATE`. Tables are `STRICT`.

### Versions (looked up live on 16 Nov 2026)

- `pg` 8.23.1 and `@types/pg` 8.23.1 (npm, published 30 Sep and 4 Oct). `prom-client` 15.1.3 for 8c-2.
- SQLite driver: Node's `node:sqlite` (SQLite 3.54.1 inside Node 26.13.1). The alternative, `better-sqlite3` 13.2.0, was published on 14 Nov 2026 (two days before) and needs a prebuilt native binary per Node version; the repository does not depend on the choice, because the driver is behind `Executor`. Node's documentation I read (the 25.8 and 27 pages) marks `node:sqlite` "Stability: 1.2 - Release candidate"; I did not read the Node 26 page itself. On Node 22 it prints an `ExperimentalWarning` at start.
- PostgreSQL: the current major is 18 (18.7 released 12 Nov 2026, a security release that closes 52 vulnerabilities); 19 had its second release candidate on the same day with general availability planned for 19 Nov. CI uses the image `postgres:18`.

### Decisions made here (easy to change)

- **No table partitions for `events` (PLAN.md section 11 asks for them in PostgreSQL).** A unique key on a partitioned table must contain the partition column, and a page that retries an upload must not create a second copy of an event; the client's retry cannot be relied on to carry the same timestamp once the server clamps clock skew. So `events` is one table with `id` as primary key and an index on `occurred_at`, and retention is a batched delete. If deleting becomes too slow at some volume, partitioning can be added with a new migration.
- **No `rooms` / `room_players` tables.** Rooms stay in memory (PLAN.md calls them ephemeral). Nothing needs them in the database yet.
- **No foreign key from `events.session_id` or `games.session_id` to `sessions`.** Offline uploads can arrive before the event that starts the session.
- **`purge` only deletes from rolled-up days.** `rollup_days` is written by `rollupDay`. The janitor (8c-2) must roll up each day, and roll it up again when late offline events arrive, before retention reaches it; a day that was never rolled up is never purged, so a broken janitor costs disk and not data.
- **The device fingerprint includes the browser version**, so a browser update adds a device row (and shows when a player's browser changed). It leaves out the app version, which sessions already carry.
- **Query time never comes from a clock inside the repository**; callers pass times, and `openRepository` takes an optional `now` (used for `rolled_at` and `applied_at`).

### Found while building

- SQLite deadlock: the first version of the SQLite migration lock queued itself behind the very statements it was protecting; every test timed out. The lock is a plain call there (one connection; each migration is its own `BEGIN IMMEDIATE` transaction).
- PostgreSQL race: two servers starting at the same time on a fresh schema both ran `CREATE SCHEMA IF NOT EXISTS` and one failed with a duplicate key error in `pg_namespace`. Schema creation now takes the same advisory lock. A test starts two servers together.
- A hand-written test teardown closed a repository twice; the test file now closes only what it opened.

### Checks

- `tests/server/db-contract.test.ts` (19 tests per database, run on SQLite in memory, SQLite in a file and, when `TEST_POSTGRES_URL` is set, PostgreSQL, each test in its own schema, plus two PostgreSQL-only tests): schema and version, reopening, `touchPlayer`, opt-out, devices, sessions, games (including that a refused part undoes the whole game), events (dedupe, payload round trip, offline flag, new-only count), history, rollups of a fixture with known answers (three games, three players, two days), rolling up again, late data, a bad day, purge only from rolled-up days, purge keeping newer rows, purge in batches of 2, delete by player, counts and size, 60 concurrent writes, two servers starting together, a schema name that tries to break out of its quotes.
- `tests/unit/db-migrate.test.ts` (16 tests): migration parsing and ordering, statement splitting, apply and re-apply, upgrade, edited migration refused, newer database refused, a failing migration undone, the two dialects having the same versions, tables and columns, the SQLite pragmas, transactions queued and rolled back, placeholder numbering, day helpers.
- Eight deliberate breaks, each caught by exactly the tests meant for it: purge ignoring `rollup_days`, events without the duplicate check, `recordGame` without its transaction, `last_seen` allowed to move back, a rollup that keeps the old day's rows, `deletePlayer` removing games other players played, SQLite statements not queued, migration checksums not checked.
- Full suite: 415 tests pass with PostgreSQL (340 before + 75 new); without `TEST_POSTGRES_URL` 394 pass and 2 are skipped. Typecheck, Prettier and lint (0 errors, 76 warnings as before) pass.
- The server was built with a temporary entry that opens both databases: the SQL files are inside the bundle, `pg` and `node:sqlite` stay external, and it ran on Node 26.13.1 and on Node 22.23.4 against SQLite and PostgreSQL. The temporary files were removed; the shipped `dist/index.js` is unchanged because nothing imports the database yet.
- CI: the `check` job has a `postgres:18` service and `TEST_POSTGRES_URL`, so the contract tests run on PostgreSQL there.

### Not checked

- PostgreSQL ran as 16.15 (Ubuntu's package) in the sandbox, not 18. CI has not run (no GitHub here) and there is no Docker in the sandbox, so I did not check that the `postgres:18` image tag exists; the first push is the real test of both.
- No load or volume test: nothing measured beyond a few thousand rows. SQLite is synchronous, so a long write blocks the event loop for its duration (batches are small, but it is not measured under real traffic). `counts()` uses `COUNT(*)`, which is slow on a very large `events` table in PostgreSQL; `/metrics` should cache it or the janitor should keep it.
- Not built yet: SQLite backup (`VACUUM INTO` is the plan), the size budget (`DB_MAX_MB`), the janitor, settings in `config.ts`, anything that calls the repository.
- Dashboards: no query was written for Grafana, and the indexes are only the ones the repository's own queries need.
- Postgres connection loss while running is only passed to `onError`; reconnection behaviour of the pool was not tested.

### Notes for 8c-2

- `openRepository` options map directly to settings: `DB_DRIVER=sqlite|postgres`, `SQLITE_PATH`, `DATABASE_URL`, optionally a schema name and pool size.
- `rollupDay` for yesterday after midnight UTC, plus today every few minutes for the live numbers, plus the last few days again for late offline uploads; then `purge`; then `compact` (SQLite).
- Ingest should clamp `occurredAt` using the upload's `sentAt` and keep the id the page made, so a retry stores nothing new; `receivedAt` is the server's clock.
- `telemetryOptOut` is stored, but the repository does not act on it; the API decides what to drop.

## Phase 8b - the real own server (done)

`apps/server` is a Node program that runs the room rules of `packages/protocol` on real WebSockets. `docs/SERVER.md` is the operator's page; this section is what was decided and checked.

### What exists

- `src/app.ts`: Fastify 5 plus `@fastify/websocket`. `GET /healthz`, `GET /readyz` (503 while stopping) and the socket at `SERVER_SOCKET_PATH`. Each connection is handed to `createReferenceServer().connect(send, onClosed)`; incoming text goes to `link.receive`, a closed socket to `link.close`. The model is given the real `later` (unref'd timers), `graceMs`, `maxRooms` and scrypt `passwords`. No room rule is written in the server.
- `src/origin.ts`: the origin allowlist, checked before the upgrade (plain HTTP 403): listed origins, the page's own host (Origin host = Host header), `null` (the single-file build from disk) and a missing header only when switched on.
- `src/limits.ts`: token buckets, a connection gate (total, per address, per minute) and a flood guard. IPv6 addresses are limited by their /64. Addresses are map keys only; nothing writes them, and request logging is off (`LogController`).
- `src/passwords.ts`: `scrypt$N$r$p$salt$hash`, N 16384, r 8, p 1 (27 ms measured here), `timingSafeEqual`, parameters read from the stored value and range-checked.
- `src/config.ts`: environment variables, validated; every wrong value is listed and stops the start. `TRUST_PROXY` takes a count or addresses, never `true`.
- `src/index.ts`: starts, logs one line of settings, stops on SIGTERM/SIGINT (close code 1001 to every page, exit 0).
- Build: `vite build` (SSR) to one file, `apps/server/dist/index.js`; `@tetrizz/protocol` is bundled, Fastify and the WebSocket plugin stay external. Dependencies: `fastify` 5.12.8, `@fastify/websocket` 11.3.7 (brings `ws` 8.23.0), `@types/ws` 8.18.2 (dev). Looked up live on 15 Nov 2026; Node 26.13.1 is the current LTS build (26.13.0 LTS since 28 Oct).

### Decisions made here (easy to change)

- No `zod`: the protocol package already has the message parsers, and the settings are a few numbers.
- The password budget lives in the app, not the model: a create, join or settings message carrying a password costs one token of the address's budget (burst 20, 60 a minute). Out of tokens, create and join get `refused busy`. The model is unchanged. Reason: scrypt is synchronous.
- Close codes: 1000 for what the model ends, 1001 stopping, 1003 binary, 1008 flooding, 1009 frame too big (ws), 1013 capacity.
- The server does not serve the page; `docs/DEPLOYMENT.md` now says the page and `config.json` come from a static host.
- `ws` 8.23.0 was published on 12 Nov, together with new patch releases of the 7, 6 and 5 lines, three days before this work. I found advisories fixed in 8.20.1 and 8.21.0 (memory and denial of service) but nothing about 8.23.0, so I did not read what it fixes. The lockfile resolves to it.

### Found while building

- The flood counter counted every message still in the receive buffer after the server had decided to close (196 for one connection). Fixed with a `closing` flag; the test checks it is 1.
- `apps/web/vite.config.ts`: the service-worker precache step and the single-file rename read a fixed `dist`, so `vite build --outDir` failed. Both follow the resolved output directory now. Default builds are byte-identical (multi-file file list and hashes, and `TetriZZ.html`).

### Checks

- Typecheck, Prettier and lint (0 errors, 76 warnings as before) pass. 340 unit tests (291 before): 25 new pure tests (settings, origin, scrypt, limiters) and 24 in `tests/server/server-app.test.ts`, which runs the server on a real port with `ws` clients: rooms and relay, passwords never sent out, host change and removal of the password, host leaves, kick, seat hold with real timers (away, same seat back, host back as host, expiry hands the room on), origin (refused 403, allowed, null, missing), per-address and total caps, connects per minute, bad version, bad JSON, 64 KB frame, binary frame, flood, ordinary play not dropped, password budget, heartbeat, hello timeout, slow reader, shutdown. Seven deliberate breaks of `app.ts` (origin check, password budget, heartbeat cut, slow-reader cut, hello cut, gate release, shutdown code) were each caught by exactly the test meant for it.
- New `tests/harness/check_server_real.py <dist> [server index.js]` (36 checks, about 2.5 min, real time): the page is built with `TETRIZZ_SERVER_URL=http://127.0.0.1:18790` (the usage is in the file), the built server runs with a 3 s hold and the static site as its only allowed origin, and a TCP proxy sits between them. The proxy reads the player id from each page's `hello` frame, so it can cut or refuse one player's connections. Groups: A create, join, READY, START MATCH and three seconds of match; B password room; C host leaves; D kick; E a page from another origin gets 403 and still makes a room on the relay; F a guest cut in the lobby gets the same seat back; G password change and removal; H a cut host returns as host, and after the real hold timer the guest is host and the host returns as a guest; I the server unreachable past the hold, the failure panel, RETRY; J clean SIGTERM, no request lines or addresses in the log, statistics (one refused origin, no heartbeat or flood cut, no dropped messages). All pass. Two things in the check were my own mistakes and are fixed: the first proxy cut everyone (both seats expired and the room closed, which is correct), and a stale server from a crashed run answered on the port (the script now refuses to start if the port answers and always stops its server).

### Not checked

- No reverse proxy (Caddy) in front, so `TRUST_PROXY` and the Host header with a proxy are untested; no TLS; no real phone or second machine.
- Not run in the browser against the real server: a role swap on a server, the host leaving or the socket dropping during a match, the lobby's fallback when the server answers `exists` or `busy`, the single-file build from `file://` with `ALLOW_FILE_ORIGIN`.
- The slow-reader test relies on the operating system's socket buffers filling; it passed every run here (Linux loopback).
- The regression harness (solo, versus, screenshots) was not re-run: no page code changed and the default builds are byte-identical.
- Load: nothing measured beyond a few clients. The limits' defaults are reasoned from the page's own send rates (a state message every 100 ms at most, a ping and heartbeat every 3 s), not from a load test.
- Two tabs of one browser with the same player id: the model replaces the older connection (close 1000), and a page that was replaced reconnects and replaces the other; not seen in a browser.

### Notes for Phase 8c

- Rooms, players and counters are memory-only. The counters in `stats()` (accepted, refused by reason, messages in and dropped, closes by reason) are what `/metrics` can export.
- `ServerDeps.now` and `passwords` are the injection points for tests; `later` and `rooms` are internal.
- The list in `docs/SERVER.md` ("Not here yet") is what remains of PLAN.md sections 11 to 13.

## Phase 8a - password change and seat hold for the own server (done)

The two decisions left open after 7d-2 were taken by the owner: both are wanted. They are server rules, so they went into the protocol and the reference model first, then the page.

### Rules (the reference model in `packages/protocol/src/server-room.ts` is the written form)

- **Password change.** The host's `settings` message may carry `password`. Absent means unchanged, an empty string removes the password, anything else (up to 16 characters) replaces it. Only the host's message counts. The password never travels inside `settings` (the part players are told): they see only the rules, and the page's own `pwdH` display flag. A player who already has a seat in the room (also a held one) is never asked for the password again; everyone else is checked against the new one. `createReferenceServer({ passwords })` is the hook for how the password is stored: plain text in the model, a salted scrypt hash in the real server (not built yet).
- **Seat hold.** When a connection ends (socket closed, or replaced by a new connection with the same player id) while it has a seat, the seat is kept for `graceMs` (default `SERVER_SEAT_GRACE_MS`, 30 s; 0 removes it at once as before). The seat keeps its role, ready flag, join time and, for the host, the host role. The roster marks it `state.away = true` (the server owns that flag: a page cannot set or clear it). `ev` messages for a held seat are dropped, not stored. The player takes the seat back by sending `join` for the same room with the same player id (no password asked); the reply says `isHost` as it stands. The hold ends (the seat is removed, the roster pushed, the host role passes on if it was the host's) when the grace period runs out, when the player leaves on purpose, when the host kicks the seat, or when the same player id creates or joins another room. A held seat is never chosen as the next host; if the host's seat ends and nobody present can take over, the room is closed.
- `welcome` carries `grace` (seconds) so that the page knows how long to keep trying. `SERVER_SEAT_GRACE_MS` is also exported.

### Page changes

- `RoomBackend.setPassword?` (optional, only the own server has it); the server backend sends `settings` with the `password`. `changeOnlinePwd` uses it in server mode; CHANGE PASSWORD is shown to the host of a server room again. `roomPwdH()` (next to `pwdHashOf`) keeps the `pwdH` flag in the host's rule pushes after a reconnect, when the plain password is no longer known to the page.
- `ServerSocket.graceMs()` returns what the last `welcome` said (default 30 s).
- `keepRejoiningServerRoom(room)` (`net/online-lobby.ts`): while the page is reconnecting to a server room it tries `join` again at 1, 2, then every 3 seconds, for the server's grace period plus 5 s, and then shows RECONNECT FAILED with RETRY. It does not try Supabase or the relay (a server room exists only on the server, and a code collision elsewhere would put the player in a stranger's room). The 12 s watchdog is not used for it. A refusal that is final (not found, password needed, version) is shown as before. It is used by the socket's close handler (`boot/35-replay.ts`), by `attemptRejoin` for a saved last room of mode `server` (page reload within the grace period gets the seat back, the player id is kept in tab and local storage), and by RETRY (`retryReconnect`, which before had nothing to retry with after an in-session drop).
- Lobby: a seat with `away` gets the orange pulsing "Reconnecting…" dot that the existing presence code already used (`conn: "lost"`), and an away player counts as not ready when the host presses START MATCH.

### Checks

- Typecheck, Prettier, lint (0 errors, 76 warnings as before) and both builds pass. 291 unit tests (273 before): `server-protocol.test.ts` grows by 18 (password change: set, change, remove, kept when the rules change, host only, never shown to players, held seats not asked, storage hooks; seat hold: away flag, take back with role/ready/join time, expiry, host role held and handed on at expiry, returning host is host again, away seats never take the room over, room closed when nobody present remains, half-open connection replaced, password change while away, `away` not settable by a page, kick of a held seat, leaving for another room, spectators held; message parsing). A deliberate break of the hold, of the password change and of the held-seat password skip each made tests fail.
- `tests/harness/check_server_room.py` is now 49 checks (about 110 s): the Python `FakeServer` follows the new rules (hold, `away`, password change, `grace` in `welcome`, `expire_held()` to end a hold on demand, `down` to leave `hello` unanswered). New groups: **G** (CHANGE PASSWORD visible to the host only, the new password goes beside the rules and not inside them, the guest sees the dots and never the password, new player asked, wrong refused, new accepted, removal shows NONE and lets anyone in), **H** (a dropped host shows as reconnecting and stays host, returns to the same seat as host; after expiry the guest is host and the late player comes back as a new non-host seat), **I** (server unreachable: still RECONNECTING after 14 s, the seat is back once it answers; past grace plus margin the failure panel shows and RETRY gets the seat back). A deliberate break (button hidden again, watchdog not cleared) made G1 and I1 fail.

### Not checked

- No real server and no real WebSocket: as in 7d-2 the fake in Python stands in, and it is a copy of the model's rules that can drift. Hold timers in the fake are ended by the check, not by a clock; the model's timers run in unit tests with a fake clock.
- Not run in a browser: a drop in the middle of a match (the page's existing heartbeat code pauses the dropped player's board after 15 s and marks the player gone after 90 s; the seat hold of 30 s is shorter than 90 s, so a player who returns after the hold ends is a new seat, and what the rest of the match does then is the old behaviour); a returning spectator's view; a host who rejoins while a match is running; two tabs with the same player id.
- The page learns the grace period from `welcome`; before the first connection it uses the default.
- Heartbeats, rate limits, the origin allowlist and the `file://` origin: still Phase 8b (as listed in 7d-1).

### Left for Phase 8b

- The real server (`apps/server`) should run `createReferenceServer` itself (sockets, scrypt through `passwords`, real timers through `later`) rather than a second copy of the rules, so that the model and the server cannot drift; then heartbeats (ping, drop silent sockets), limits, the origin allowlist, logging, `/healthz`, and the rest of PLAN.md section 11.
- Tell the server's operator about `graceMs` (an environment variable).

## Phase 7d-2 - the page uses the own server (done)

The page can now create and join rooms on the own server. Nothing changes for a build with no server address: the server is tried only when `TETRIZZ_SERVER_URL` or a `config.json` names one.

### What changed

- `net/transport.ts`: `serverSocket()` builds the page's one `ServerSocket` on first use (browser `WebSocket`, `serverSocketUrl(netConfig.current.server.url, location.origin)` read at connect time, `APP_VERSION`); the server Transport is the fourth adapter; `NetMode` gains `"server"`; `transportKindFor`, `activeTransport` and `transportOfKind` know it (`AdapterKind` is the new type for the four kinds). `net/room-backend.ts` builds the fourth backend the same way.
- `net/backend-choice.ts`: `ROOM_KIND.server = "server"` and `RoomKind` gains `"server"`. The Options pick and the order under AUTO follow: with a server configured, AUTO tries it first, then Supabase, then the relay; a pick of one backend puts it first.
- `online-lobby.ts`: `enterCreatedServerRoom` and `enterJoinedServerRoom` (the latter sends `rejoin-req` when the page is reconnecting); `createOnlineRoom` and `joinRoomOn` take the `server` kind (the typed password goes to the server like the relay); `applyServerRoster` (new) takes the server's roster as the truth for seats, host and ready flags, and applies a change of host the page has not heard about; `toggleReady` already saved through the backend, `resetOnlineReady` and `swapRole` save the page's seat state (`saveMyState`) for the server; `updateOnlinePlayerList` just redraws; `applyHostXferLocal` leaves `MQ` and `relayPushRoster` alone for the server; the CHANGE PWD button is hidden in server rooms (see decisions).
- `relay.ts` `onNetRoster`: in server mode the roster is applied on the host's page too (the relay's host ignores incoming rosters).
- `net-handlers.ts`: the server kind has its own table, the relay's plus `lobby-ok` and `game-active` ending a reconnect (the server has no message of its own for coming back, so a reconnecting page is let in by the host's `lobby-ok` or anyone's `game-active`, as over Supabase).
- `online-session.ts`: the in-game connection watch shows RECONNECTING... when the server socket is not open. `boot/34-online-sync.ts`: the host's rule changes go out as `settings` in server mode. `boot/35-replay.ts`: when the socket ends while the player is in a server room (and is not leaving), the reconnect panel is shown and the page joins again through the normal join path, as a new seat (the model removes a dropped player's seat at once).
- Fix in the 7d-1 code: `createServerTransport().close()` stopped listening to the socket for good. The socket is one object reused for every room, so after leaving a room the page would never have heard the next one. The listener now lives as long as the page.
- No change was needed in `online-sync.ts` (its check is for Supabase only) or in the sweep in `boot/30-online-session.ts` (relay only; a dead server socket is handled by the close handler above). The saved last room stores `mode: "server"`, and the existing auto-rejoin path joins it again through `joinOnlineRoom`.

### Checks

- Typecheck, Prettier and both builds pass; lint 0 errors, 76 warnings (as before). 273 unit tests (272 before; the backend-pick tests changed because the server is no longer skipped: AUTO with a server is `server, supabase, relay`, the picker offers `auto, server, supabase, mqtt`, and a pick of `server` with none configured is ignored).
- New `tests/harness/check_server_room.py <dist>` (26 checks, about 40 s, real time): the build is served with a `config.json` naming a server on its own origin, and `FakeServer` (Python, following `server.ts` and the model) answers the page's socket through `route_web_socket`. A: create, join, READY (state frame and the host's list), START MATCH, both pages send match state; B: password room (create carries the password, join without it gets the prompt, a wrong one is refused, the right one gets in); C: the host leaves and the guest becomes host; D: the host kicks the guest; E: no server answering means the room is made on the relay; F: the connection is dropped in the lobby, the reconnect panel shows and the page joins again. Each page has its own browser context (pages of one context share `localStorage`, and a page that starts with a saved room tries to rejoin it).
- Regression harness on the new build, multi-file: fixtures, solo traces (endless, ultra, sprint, wide) and the 4-player match trace identical, 76 screenshots (worst 0.0004%); single file: 4-player match trace identical and `check_ui_smoke.py` passes. `check_backend_pick.py`, `check_relay_room.py`, `check_relay_join_errors.py`, `check_relay_handshake.py`, `check_relay_leave.py` and `check_network_config.py` pass on the multi-file build.

### Not checked

- No real server and no real WebSocket in a browser: the fake answers through Playwright. `FakeServer` is a copy of the model's rules in Python and can drift from it.
- Not run in a browser: a role swap (PLAYER/SPECTATOR) on a server, the host leaving or a socket dropping during a match, the lobby's fallback when the server answers `exists` or `busy` on create, and the single-file build from `file://` (its origin is `null`, so a server address that is only a path, like `/`, cannot work there; a full URL can).
- The sandbox has Node 22 while `.nvmrc` says 26; dependencies came from the lockfile, no version was picked.
- Playwright for Python 1.63.0: a page that closes a mocked socket without a code makes `WebSocketRoute` raise `KeyError: 'code'`, and `ws.close()` inside the route handler never returns. The check patches the first and avoids the second (the unreachable-server case uses no mock: the page's socket meets the static file server, which cannot upgrade it).

### Decisions for Phase 8 (taken in Phase 8a: both wanted, see above)

- Changing the room password after it is created: the protocol has no message for it (the server keeps the password given in `create`), so the CHANGE PWD button is hidden in server rooms. To allow it, add an optional `password` to the client's `settings` message, handle it in the model and the server, and show the button again.
- Reconnecting a dropped page: unchanged from 7d-1 (the seat goes at once, the page joins again as a new seat). A grace period that holds the seat and the host role for a few seconds is a server rule and needs a line in the model.
- Heartbeats, rate limits, the origin allowlist and the `file://` origin: as listed in 7d-1.

## Phase 7d-1 - own-server wire protocol, reference room model, client adapter (done)

The own server does not exist yet (Phase 8), so this step fixes what it will say and builds the page's side against a model of it. Nothing in the app imports the new client modules, so the shipped game is unchanged; the only edit to existing app code is that `createOnlineRoom` passes the typed password on the create request (the relay and Supabase ignore it).

### The protocol (`packages/protocol/src/server.ts`, the source of truth)

- One WebSocket at `<server address>/ws` (`SERVER_SOCKET_PATH`), one JSON object per text frame with a `t` field. Frames over 64 KB (`SERVER_MAX_FRAME_BYTES`) are invalid. The page speaks first.
- Page to server: `hello` (protocol version, app version, player id, the key it derives from, name), `create` and `join` (each with a request id `rid`; `create` carries the room's rules and the typed password, `join` the typed password), `ev` (a game event for everyone else), `settings` (the host's rules, kept for players who arrive later), `state` (this seat's `role`, `ready`, `joined`), `host` (hand the room to a player), `kick`, `leave`.
- Server to page: `welcome` (or `refused` with reason `version`, then the connection is closed), `created`, `joined` (room, host, whether the caller is host, seed, the room's rules), `refused` (`not-found`, `password`, `wrong-password`, `version`, `exists`, `full`, `busy`, `invalid`), `ev` (with the sender's id), `roster` (host and seats, host first, then by arrival), `host` (new host), `kicked`, `closed`.
- `parseClientMessage` and `parseServerMessage` return a typed message or null; they check only the fields the receiver relies on, never inside an event's payload. Limits are constants (name 16, room code 12, password 16).
- The version helpers (`PROTOCOL_VERSION`, `checkPeerVersion` and the rest) moved from `index.ts` to `version.ts` so that the new files can import them without a cycle; the package exports are unchanged. `TransportKind` gained `"server"` (it uses the relay's event list). `CreateRoomRequest` gained an optional `password`.

### The reference model (`packages/protocol/src/server-room.ts`)

`createReferenceServer({ now, newSeed, maxRooms })` returns `connect(send, onClosed)`, `roomCount()` and `seatsOf(code)`. It is the written-down behaviour the real server must show and the test double for the client: the first frame must be a valid `hello` of a compatible version; a second connection with the same player id replaces the first; room codes are upper-cased; `create` refuses an existing code (`exists`), a page already in a room (`busy`) and a full server (`busy`); `join` checks the password on the server (`password` when none was typed, `wrong-password` when it did not match; a returning seat skips the check); the first four seats are players and later arrivals spectators; `ev` goes to everyone but the sender, and from a page in no room it goes nowhere; `settings` only from the host, kept (with the room's seed) for later joiners and forwarded as the `settings` event; `state` merges into the seat and cannot give a spectator a seat at a full table; `host` and `kick` only from the host and only to a seated player other than themselves; when the host leaves or drops, the first seated non-spectator takes over (`host` then `roster`), and when only spectators remain the room is closed (`closed`) and deleted, as it is when it empties. Every change pushes a `roster`. The model compares passwords as plain text; the real server stores a salted hash (scrypt, per PLAN.md section 11).

### The client side (`apps/web/src/net/`)

- `server-socket.ts`: `createServerSocket({ url, createSocket, later, appVersion, warn })` with `connect(identity)` (settles `ok`, `version` or `unreachable`; 5 s to be welcomed), `request(create|join)` (answers matched by `rid`, 8 s timeout, a `lost` result instead of a rejection), `send`, `onMessage`, `onClose` (only for a connection that was established), `isOpen`, `close`. `serverSocketUrl(configured, origin)` turns an http(s), ws(s) or same-origin path address into the socket address.
- `transports/server-transport.ts`: kind `server`. `send` writes `ev`, except the host's `settings`, which go as `settings`. Incoming `ev` becomes the same event name; the server's own messages become the events the relay's host would have sent: `roster` (`{ players, host }`), `host` -> `host-xfer` (`{ newHost, from: "" }`), `kicked` -> `kick` (`{ target: <my id> }`), `closed` -> `closed`.
- `backends/server-room.ts`: kind `server`. `create` and `join` connect, send the request and map the answer: `joined` -> `ok`; `not-found`, `password`, `wrong-password` (-> `password` with `wrongPassword`), `version` as themselves; any other refusal -> `failed`; no connection -> `unreachable` for join and `failed` for create; a server of another protocol -> `version` on join. `leave` sends `left` when announcing, then `leave`, then closes the transport 150 ms later (`SERVER_LEAVE_DELAY_MS`); `drop` closes it; `setHost`, `saveMyState` and `kick` send their messages.

### Checks

- 41 new unit tests (272 in total): `tests/unit/server-protocol.test.ts` (24: message parsing, and every rule of the reference model above) and `tests/unit/server-client.test.ts` (17: the socket address, the socket against the model, version refusal, no-answer timeouts, close handling, the transport's event mapping, the backend end to end with two pages: create, join, every refusal, leave, drop, host change, kick, saved state, no server, newer protocol).
- Typecheck, Prettier and both builds pass; lint 0 errors, 76 warnings (as before).
- Regression harness: multi-file build: fixtures, solo traces (endless, ultra, sprint, wide), 4-player match trace and 76 screenshots (worst 0.0004%) pass; single file: 4-player match trace passes. `check_backend_pick.py`, `check_relay_room.py`, `check_relay_join_errors.py`, `check_relay_handshake.py`, `check_relay_leave.py` and `check_network_config.py` pass on the multi-file build (they take the `dist` directory), `check_ui_smoke.py` on the single file.

### Not checked

- No real WebSocket: the socket is tested against the model through a fake with the same callbacks (frames and close arrive in order, on a microtask). A browser check against a Playwright-hosted server comes with 7d-2, and the real server in Phase 8.
- The page cannot reach any of this yet, so lobby behaviour, reconnects and the SERVER pick are untested by design.

### Decisions to make or confirm in 7d-2 and Phase 8

- Reconnecting a dropped page: the model removes a dropped player's seat at once. The page's existing auto-rejoin (`beginReconnectUI`, `joinOnlineRoom`) would join again as a new seat. If a short grace period for a returning player is wanted, it is a server rule (hold the seat and the host role for a few seconds) and needs a line in the model.
- Heartbeats: the browser answers WebSocket ping frames itself, so the page sends no keep-alive; the server should ping and drop silent sockets.
- Rate limits, origin allowlist and the `file://` origin of the single-file build are Phase 8.

### Left for 7d-2 (done in 7d-2)

- Build the socket (browser `WebSocket`, `serverSocketUrl(netConfig.current.server.url, location.origin)`, `appVersion` from `core/version`), transport and backend lazily, as the others are; `transportKindFor` and `transportOfKind` learn `"server"`, and `dispatchNetMessage` gives the server kind the relay table (it already falls through to it).
- `netMode` gets a value for the server (`"server"`) and these places need to know it: `enterCreatedServerRoom` and `enterJoinedServerRoom` in `online-lobby.ts` (like the relay's, plus the roster); `onNetRoster` and `onNetSettings` ignore the host's own page (relay) but the server also sends the host its roster; `toggleReady` and `swapRole` (they use `saveMyState` and, for the relay, `swap-req` and `relayPushRoster`); `updateOnlinePlayerList`; `applyHostXferLocal` (touches `MQ`); `onNetKick`/`forcedLeave`; the in-game connection watch in `boot/34-online-sync.ts` and the sweep in `boot/30-online-session.ts` (both read `MQ` or the Supabase channel); the saved last room (`tetris_lastroom`, `mode`) and its resume path; `online-sync.ts` line 185.
- `socket.onClose` while in a room: show the reconnect panel the other backends use.
- Then `ROOM_KIND.server = "server"`, `RoomKind` gains `"server"`, `tryJoin` passes the typed password for the server like the relay, and the reconnect panel text for a fallback is checked.
- A browser check (`check_server_room.py`): two pages and a fake server hosted with `page.route_web_socket` (or the reference model run in the page), create, join, ready, start, host leaves, kick, wrong password, server unreachable falls back to the next backend. Chromium and Playwright 1.63.0 are in the sandbox under `/opt/pw-browsers` (`PLAYWRIGHT_BROWSERS_PATH`).

## Phase 7c-3 - Supabase channel module, backend order in the lobby, backend pick in Options (done)

### What changed

- `net/backends/supabase-channel.ts` (new): the three `postgres_changes` handlers and the "ask for a rejoin once subscribed" loop that sat in `setupOnlineChannel`. `createRoomChannelHandlers(deps)` takes the session object, the match state and plain functions (clock, timers, send, leave, refresh and so on) as arguments, like the transports and room backends; `listenToRoomRows(channel, roomId, handlers)` registers the seats (every change), the room update and the room delete, in that order, before the broadcast listeners and `subscribe`. The handler bodies were moved as they were; the only changes are names and the constants (8 s after joining, 800 ms, 10 s, 20 s, 700 ms/1.5 s/8 tries, 2.5 s) that were written inline.
- `online-lobby.ts`: `setupOnlineChannel` went from about 190 lines to about 40 (remove the old channel, build the handlers, attach the broadcast listeners, subscribe). `createOnlineRoom` and `joinOnlineRoom` loop over `roomBackendKinds(netConfig.current, configState.onlineBackend)` instead of trying Supabase and then the relay by hand. Each attempt still makes its own room code and seed. A refusal that says the room exists (`password`, `version`) ends the loop; any other refusal goes on to the next backend, and the last one is shown (`showJoinRefusal`, the old `joinViaRelay` switch, now shared). The Supabase password prompt and the "trying the fallback relay" reconnect panel behave as before.
- `net/backend-choice.ts` (new, pure): `ROOM_KIND` maps `server`, `supabase`, `mqtt` to `null`, `supabase`, `relay`; `roomBackendKinds`, `runnableBackends`, `backendChoices` (empty unless two or more backends can run), `nextBackendChoice`, `effectiveBackendChoice`, `parseBackendChoice`.
- Options: a new group "Online" with a SERVER row (AUTO, then each usable backend, then AUTO again) that appears only when `backendChoices` is not empty, so a build without Supabase shows nothing new. The pick is `configState.onlineBackend`, stored as `tetris_online_backend` (storage allow-list), part of the options snapshot (SAVE/CANCEL like the other options), re-checked when `config.json` has been read. The legacy-options snapshot in the harness hook leaves it out, as it does for `motion` and `adaptive`.

### Differences from the old code (small)

- With the pick on MQTT (or a relay listed first), a room the relay cannot find is also asked of Supabase. Before, the relay was always last.
- If Supabase is the only backend and its client did not load, joining says "Could not reach any server" instead of "Room not found".
- With no usable backend (MQTT brokers turned off and no Supabase) CREATE and JOIN say "Online play is not available here."
- The relay's own library-missing note for a join that ends there is unchanged ("Room not found").

### Checks

- 37 new unit tests (231 in total): `backend-choice.test.ts` (order, pick first with fallbacks, relay left out when no broker, own server skipped, picker hidden/shown, cycling, parsing) and `supabase-channel.test.ts` (kick rules, other players leaving and host takeover, own ready echo for 2.5 s, rejoin and game-active messages, host change and the 800 ms round restart, the host's rules copied without seed/players/password fields, match start only when fresh, room delete, the rejoin request loop, listener order and filters).
- `tests/harness/check_backend_pick.py` (new, in CI): a real page with a small in-memory Supabase client and the fake broker. Options pick hidden/shown, cycle, SAVE stores it, reload shows it; AUTO creates the room row on Supabase and publishes nothing on the relay; the channel listens to seats, room update and room delete; a new seat, a ready flag, a change of host and a deleted room show on the page; the MQTT pick creates the room on the relay with no Supabase row; a failing Supabase insert falls back to the relay; joining an open room, a protected room (wrong then right password) and an unknown room (asked on Supabase, then the relay, ends as not found). It fails when the room-delete handler is broken.
- `check_relay_room.py`, `check_relay_handshake.py`, `check_relay_leave.py`, `check_relay_join_errors.py`, `check_network_config.py` pass; `check_ui_smoke.py` passes on the single file.
- Regression harness, multi-file and single-file builds: fixtures, solo traces, 4-player match trace and 76 screenshots (worst 0.0004%) pass. Typecheck, lint (0 errors, 76 warnings as before) and Prettier pass.

### Not checked

- A real Supabase project (the fake client stands in; the queries are the ones `supabase-room.ts` already made). Hand checklist, two devices with Supabase configured: create and join on AUTO, a protected room, host change by closing the host's tab, a kick, a room expiring; then set the pick to MQTT in Options and confirm the room is made on the relay.
- LAN create and join (unchanged, no WebRTC peers here) and the relay against a real broker.

## Phase 7c-2b - RoomBackend interface for creating and joining (done)

### What changed

- `packages/protocol/src/room.ts`: `RoomBackend` gained `create(request)` and `join(request)`. Both return a promise of a result and never throw. `CreateRoomResult` is `ok` (room, host) or a reason (`unavailable`, `failed`, `manual`). `JoinRoomResult` is `ok` with `JoinedRoom` (room, host, whether this player is host, seed, the room's rules as the host published them) or a reason: `not-found`, `password` (with `pwdH` where the backend can tell, and `wrongPassword` when a typed password was refused), `version`, `unreachable`, `unavailable`, `failed`, `manual`. The in-memory room implements both (password, unknown room) and has `peer()` for a peer that is in no room yet.
- `net/backends/supabase-room.ts`: `create` writes the room row and the host's seat; `join` reads the room row (`not-found`, or `password` when the room has a hash and the caller has not checked it), seats the player (keeps the role and `joined` of a returning player, otherwise player up to `ROOM_PLAYER_LIMIT` = 4, then spectator), and returns the room's rules. The Supabase client interface gained `insert`, `upsert` and a typed `select`; the backend takes a `warn` dependency.
- `net/backends/relay-room.ts`: `create` starts hosting (`relayStartHost`) and answers; `join` is `relayJoin` in `relay.ts`, which now returns a promise. It is settled by the host's `ack` (ok, with the host's rules), a refusal (`password`, `version`, `failed`), the 9 second wait running out (`not-found`), every broker failing (`unreachable`), the MQTT library missing (`unavailable`) or an exception while starting (`failed`). `MQ.joinWaiter` holds the waiting call; a newer join replaces it.
- `net/backends/lan-room.ts`: `create` and `join` answer `manual`. A LAN room is made by hand in the LAN panel (QR codes), so `lanCreateRoom`/`lanJoinRoom` are unchanged and the lobby does not call the backend for LAN.
- `net/online-lobby.ts`: `createOnlineRoom` and `joinOnlineRoom` call `backendOfKind("supabase" | "relay")` and apply the result (session state, `setupOnlineChannel` for Supabase, `showOnlineLobbyUI`); `joinViaRelay` shows each refusal (the notes, the password prompt that asks again and says "Wrong password!", the version alert, the reconnect panel). New helpers `newRoomDraft`, `roomRequestBase`, `askRoomPassword`. `net/room-backend.ts` gained `backendOfKind`.
- `net/relay.ts` no longer imports any screen or note helper for creating or joining (`olNote`, `olBusy`, `askConfirm`, `showGameAlert`, `showReconnectPanel` and the rest are gone from it). `relayCreateRoom` became `relayStartHost(roomId)`; `mqHostStart(roomId)` takes the room id instead of reading it from session state after its first `await`, so the order in which the lobby records the room does not matter. `copyRoomRules` (new, `versus/lobby.ts`) replaces the three copies of the loop that copies a room's rules (Supabase join, relay `ack`, host resume).

### Differences from the old code (small, on purpose)

- Supabase join records the seed, host, rules and mode only after the seat is written. Before, they were applied first, so a failed seat write left them half-applied before the fallback to the relay.
- When the MQTT library cannot be loaded, JOIN ROOM no longer stays on "JOINING ROOM…" (the old code showed a note and left the button busy).
- A second `ack` for the same join is ignored. Before it applied the host's rules again and started a second ping timer.
- An exception while the relay join starts now ends in the "Could not join room" alert instead of an unhandled rejection with no message.
- The Supabase `players upsert failed` and `join error` console warnings now come through the logger (`log.warn`, scope `net/backends/supabase-room.join`).

### Checks

- 13 new unit tests (194 in total): the memory room through its backend (rules and seed returned, unknown room, password then checked); relay create/join wiring; LAN answers `manual`; Supabase against the in-memory client (rows written, refused and thrown writes, no client, player and spectator seats, a returning player keeps role and `joined`, host recognised, password asked for and then checked, unknown room, failed seat write, failed read).
- `tests/harness/check_relay_join_errors.py` (new, in CI): two real pages and the fake broker. Unknown room (note after the wait, button usable), protected room (prompt, wrong password asks again and says so, right password seats the guest), no broker reachable, library missing. On the 7c-2a build the same check passes everything except "library missing: button usable again", which is the fix above.
- `check_relay_room.py`, `check_relay_handshake.py`, `check_relay_leave.py`, `check_network_config.py` pass on this build; `check_ui_smoke.py` passes on the single file (it takes the `.html`, not the directory).
- Regression harness: multi-file build: fixtures, 4-player match trace, solo traces and 76 screenshots (worst 0.0002%) pass; single file: fixtures, match trace and 76 screenshots (worst 0.0004%) pass. Typecheck, lint (0 errors, 76 warnings as before) and Prettier pass.

### Not checked

- Supabase create and join were not run against a Supabase project (none here): they are covered by the unit tests with an in-memory client, typecheck and the code move. Hand checklist, two devices: create, join (second device lands in the lobby with the host's rules and seed), a protected room (prompt, wrong password, right password), a fifth player becomes a spectator, a room code that does not exist falls back to the relay and says "Room not found", reload a tab in a match (auto reconnect goes through `joinOnlineRoom`).
- LAN create and join (unchanged code, no WebRTC peers here).
- Relay against a real broker (only the fake broker ran).

### Left for 7c-3

- `setupOnlineChannel` and the Supabase `postgres_changes` handlers, the backend picker, and room creation/joining for the own-server adapter (7d). `JoinedRoom` and the request types are what the own server will fill.

## Phase 7c-2a - RoomBackend interface for leaving, kicking, host change and ready (done)

7c-2 was split: this part moves everything a room does after it exists; creating and joining (7c-2b) are the larger and more UI-bound half and follow.

### What changed

- `packages/protocol/src/room.ts` (imports only `transport.ts`): `RoomBackend` (`kind`, `transport`, `leave`, `drop`, `setHost`, `saveMyState`, `kick`), the request types, `RoomPlayer`, `nextHostCandidate` (first seated player who is not a spectator and not the leaver) and `createMemoryRoom(hub)`, a room on the in-memory hub that follows the relay's rules (host admits and announces the roster; `left`, `ready`, `kick`, `host-xfer` and `closed` events carry the rest). `leave` may return nothing instead of a promise so that the relay and LAN paths still finish in the same tick, as before.
- `apps/web/src/net/backends/`: `relay-room.ts`, `lan-room.ts`, `supabase-room.ts`. Each takes what it needs as arguments (like the transports) and holds the code that used to sit in `leaveOnlineRoom`, `forcedLeave`, `transferHostTo`, `toggleReady` and the kick button handler: relay (goodbye, `host-transfer` on the broker or `closed`, teardown 150 ms later; kick = roster, dead list, push, drop connection), LAN (`bye` on the open uplink, teardown), Supabase (`left` broadcast, delete own seat, hand the room to the earliest live player or delete an empty room, release the channel; host and state rows). `net/room-backend.ts` builds them on first use; `activeBackend()` picks by `netMode` exactly as `activeTransport()` does.
- `leaveOnlineRoom`, `forcedLeave`, `transferHostTo`, `toggleReady` and the kick handler now call `activeBackend()`. The teardown functions (`relayTeardown`, `mqTeardown`, `lanTeardownAll`) are no longer called from the lobby; they run through `transport.close()`. `onlineFresh` uses the exported `rowIsFresh`.
- `supabase-transport.ts`: `close()` now means "stop sending now, remove the channel 400 ms later", which is what both leave paths did inline (its dependencies changed from `close` to `detach` and `remove`).

### Differences from the old code (small, on purpose)

- Supabase `leave` reads "am I host" when leaving starts; the old code read it again after its awaited database calls. It only differs if a host change arrives within those calls.
- A kick over a LAN no longer sends a delete for a seat that does not exist to the Supabase `players` table (the old code fell into its Supabase branch whenever `netMode` was not `p2p`, so it did that when a Supabase client was loaded). The kicked guest still leaves when it hears `kick`.
- Debug log scopes of the moved code changed to the new file names.

### Checks

- 35 new unit tests (181 in total; `tests/unit/room.test.ts`, `room-backends.test.ts`, one changed in `transport-adapters.test.ts`): `nextHostCandidate`; the memory room (seating order, ready flag, guest leaves, host leaves and hands over, only spectators left closes the room, kick, a guest's kick ignored); the three backends against fakes (relay order of calls and the 150 ms delay, LAN bye only on an open channel, Supabase against a small in-memory client: earliest live player becomes host, stale seats ignored, spectator fallback, empty room deleted, database failure logged and transport still closed, no room or client does nothing); the Supabase transport's delayed close.
- `tests/harness/check_relay_leave.py` (new, in CI): two real pages and the fake broker. Guest leaves (`left` published, host list drops it, host stays host), host leaves with a guest (`left` and `host-transfer` to the guest published, the guest becomes host), host leaves alone (`closed`, no hand-over), host kicks (`kick` published, host list drops the guest, the guest sees the alert and is out). It gives the same results on the 7c-1 build and on this one.
- Regression harness, multi-file build: fixtures, solo traces, 4-player match trace and 76 screenshots (worst 0.0004%) pass. `check_network_config.py`, `check_relay_handshake.py`, `check_relay_room.py`, `check_relay_leave.py` and `check_ui_smoke.py` pass. Typecheck, lint (0 errors) and Prettier pass.

### Not checked

- The LAN and Supabase leave, kick, host-change and ready paths were not run (no WebRTC peers, no Supabase project here); they are covered by the unit tests with fakes, typecheck and the code move. Hand checklist: Supabase two devices (guest leaves, host leaves with a guest and the guest becomes host, host leaves alone and the room row goes, kick, ready shows on the other device, close the tab of a guest); LAN host and guest (guest leaves, kick).

### Left for 7c-2b

- Create and join are still per backend and mixed with lobby UI (`createOnlineRoom`/`joinOnlineRoom` and `setupOnlineChannel` for Supabase, `relayCreateRoom`/`relayJoin`/`relayResumeRoom` and the `mq*` functions, `lanCreateRoom`/`lanJoinRoom`). They need a result type (room id, host id, role, or a refusal reason) so that the lobby shows the notes and the backend does not touch the page, and a memory-room `create`/`join` that matches it.

## Phase 7c-1 - Transport interface for messages (done)

Phase 7c was planned as one step; the message half is finished and checked, the room half (creating, joining, leaving) is 7c-2.

### What changed

- `packages/protocol/src/transport.ts` (imports nothing): `Transport` (`kind`, `isOpen`, `send`, `onMessage`, `close`), `TransportAdapter` (adds `receive`, which a backend's connection code calls when something arrives), `TransportKind` (`lan`, `relay`, `supabase`, `memory`), `createMessageBus`, `createMemoryHub` (a room inside one JavaScript context: sends reach every other open peer in order, never the sender, payloads copied through JSON like a wire, a send made during a delivery is queued behind it), and the lists `SUPABASE_EVENTS` (19) and `RELAY_EVENTS` (22) with `eventsFor(kind)`. `NET_EVENTS` gained `closed` (the host sends it when it closes a room; it was handled but missing from the list), so it has 23 names.
- `apps/web/src/net/transports/`: `lan-transport.ts`, `relay-transport.ts`, `supabase-transport.ts`. Each is a small factory that takes what it needs as arguments (the open channels, the MQTT send functions, the realtime channel), so it is unit-tested without the app. They carry exactly the send logic of the old `netSend` branches (LAN: one JSON line to every open channel and the uplink; relay: direct connections, then the broker topic; Supabase: broadcast on the channel, dropping `hb`/`ping`/`pong` while the channel is not joined). The Supabase adapter's `attach(channel)` adds the broadcast listeners (call before `subscribe`).
- `net/transport.ts` builds the three adapters on first use and owns `netSend` (moved out of `lan.ts`; the eight importing files changed their import), `activeTransport()` (picks by `netMode`: `lan`, `p2p` = relay, anything else = Supabase, as before), `supabaseTransport()` and `receiveEnvelope(mode, d)` (LAN and relay connection code hand incoming messages to it).
- `net/dispatch.ts` (pure): `dispatchTo(table, event, payload)` runs the handler only for the table's own entries; a name such as `constructor` or a non-string is ignored.
- `net/net-handlers.ts`: the two handler tables. They replace `relayDispatch` (`relay.ts`, used for relay and LAN) and the 19 `.on("broadcast")` listeners in `setupOnlineChannel`. Handlers that were written twice (`unleft`, `rejoin-req`, `match-over`, `game-active`) are now one function each.
- Differences between the backends are kept and now visible in `net-handlers.ts`: over Supabase `attack` and `state` also mark a lobby player's room as having a live match; `lobby-ok` exists only there; `game-active` ends an automatic reconnect only there (a parameter); `roster`, `settings`, `host-resume` and `closed` exist only on the relay and LAN.
- `online-session.ts`: four state fields got types (`sb`, `onlineChannel`, `onlineLocalOrder`, `onlineLiveOrder`). `onNetLobbyOk`, `rejoinSucceeded`, `onNetRoster`, `onNetSettings` are exported.

### Checks

- 29 new unit tests (`tests/unit/transport.test.ts`, `transport-adapters.test.ts`): bus and memory hub (order with re-entrant sends, payload copies, closed peers, unserializable payloads dropped), the event lists, each adapter against fake channels (open channels only, failing channel does not stop the others, keep-alive dropping, listeners registered in order and delivering the payload), and the dispatcher (unknown names, `__proto__`, arrays). 146 unit tests pass; typecheck and Prettier pass; lint 0 errors, 76 warnings (as before).
- `tests/harness/check_relay_room.py` (new, in CI): two real pages and the fake broker: create, join, both lists show both players, the guest's READY shows on the host, START puts both pages into an online match, both publish `state`, event names `constructor`/`__proto__`/`toString` sent into the pages do nothing and no page error is raised. It passes on this build and on the Phase 7b build, and fails when the `ready` handler or the `start` handler is taken out of the table (checked), so it does see dispatch breakage.
- Regression harness, multi-file and single-file builds: fixtures, solo traces, 4-player match trace and 76 screenshots (worst 0.0004%) pass. `check_relay_handshake.py`, `check_network_config.py` and `check_ui_smoke.py` pass.

### Not checked

- The LAN and Supabase paths were not run (no WebRTC peers, no Supabase project here): they are covered by the adapter unit tests, typecheck and the code move only. Hand checklist: LAN host and guest join, start, play, leave; Supabase two devices create, join, ready, start, kick, leave; Supabase automatic reconnect by reloading a tab in a match (the `game-active` path changed shape).
- The relay's MQTT code ran only against the fake broker.

### Left for 7c-2

- Room lifecycle is still per backend (`createOnlineRoom`/`joinOnlineRoom`/`setupOnlineChannel` rows and `postgres_changes`, `relayCreateRoom`/`mq*`, `lanCreateRoom`/`lanJoinRoom`). 7c-2 puts create, join, leave, roster, kick, ready and host transfer behind one interface so the memory hub can run a full room in a test, and `leaveOnlineRoom` and the teardown paths call `transport.close()` instead of the three teardown functions (nothing calls `close()` yet). (7c-2a did leave, kick, ready and host change and `close()` is called now; create and join are 7c-2b.)
- Open choice from 7a: bundle supabase-js and mqtt from npm as lazy chunks, or keep the pinned CDN loads (current).

## Phase 7b - protocol package and version on connect (done)

### What changed

- `packages/protocol/src/index.ts` (imports nothing): `PROTOCOL_VERSION` (1), `PROTOCOL_MIN_VERSION` (1), `peerVersion` and `checkPeerVersion` (a missing or malformed version counts as 1, the version of every build before this field), the 22 event names (`NET_EVENTS`), the payloads whose shape is fixed, and a type for each message on the relay topics (`join`, `ack`, `deny`, `ev`, `ping`, `presence`, `host-left`, `host-transfer`, `host-resume`, `bye`) and for the LAN `hello`. `attack` and `state` payloads are still untyped (they are large and `net/` is still `@ts-nocheck`; 7c types them).
- `net/relay.ts`: `join`, both `ack` messages and `net/lan.ts` `hello` carry `v: 1`. The host denies a join that announces a newer version (`reason: "version"`), a guest that gets an `ack` from a newer host gives up, and both show "runs a different version of TetriZZ, reload the page". The deny handling became one function (`mqJoinRefused`) used by both. The LAN host closes the channel of a guest that announces a newer version (there is no deny message on LAN).
- `apps/web` depends on `@tetrizz/protocol`.
- Rule written in the package: the version rises only for a change older builds cannot read; builds with different versions then do not share a room.

### Checks

- 4 new unit tests (`tests/unit/protocol.test.ts`): 117 unit tests pass; typecheck, lint (0 errors) and Prettier pass.
- `tests/harness/check_relay_handshake.py` (new, in CI): two real pages in one browser, a small stand-in for `window.mqtt` that passes publishes between pages. Passes: a guest without a version is seated; a guest with version 1 is seated; a guest announcing version 99 is not seated and sees the alert; a guest refuses a host that answers with version 99; a host without versions seats a current guest. On the build from before 7b the first two pass and the other three fail, so the check does see the change.
- `tests/harness/check_ui_smoke.py` (new, in CI): real keyboard events (move, rotate, hold, hard drop, soft drop, pause), real touch taps on the phone buttons, practice START and BOARD LIBRARY, replay playback from the fixture profile, no page or console errors. It gives the same results on `legacy/TetriZZ.html` and on the new single file (same piece positions and counts).
- Regression harness on the build with 7b: see the Phase 7b report in the chat (fixtures, solo, 4-player match, 76 screenshots, network config).

### Not checked

- The fake broker proves the relay messages and the new check, not a real broker or Supabase. The Supabase backend has no handshake yet; 7c puts one behind the Transport interface.
- LAN version refusal (needs two WebRTC peers).
- Old tabs: a tab running v1.2.0 and one running this build in the same room is covered only through the stand-ins above.

## Phase 7a - network settings out of the source (done)

Started because the repository is going public: the Supabase address and key were written into `online-session.ts`, the Content Security Policy in `index.html`, the service worker and `legacy/`.

### Decisions (from the owner)

- Online backend order: Supabase first; when it is not configured, the public MQTT relay. When the game runs on the owner's VPS, the own server comes first, and the earlier methods (Supabase, relay) stay selectable there too. `backendOrder()` in `core/network-config.ts` implements this (auto: server, Supabase, relay; a pick goes first, the rest stay as fallbacks). The picker in the options screen is not built yet; it comes with 7c.
- Settings come from build environment variables, plus an optional `config.json` next to the page that is read at startup (as PLAN.md said), so one build can run against any server.

### What changed

- `core/network-config.ts` (pure, shared by the build and the app): types, validation, `networkConfigFromEnv`, `mergeNetworkConfig`, `backendOrder`, `connectSources` (Content Security Policy) and `neverCacheHosts` (service worker). An invalid part is dropped whole, never half-kept.
- Build variables `TETRIZZ_SUPABASE_URL`, `TETRIZZ_SUPABASE_KEY`, `TETRIZZ_SERVER_URL`, `TETRIZZ_MQTT_BROKERS` (read by Vite `loadEnv` from the repository root, `.env.local` or the host's variables). Supabase is used only with both of its variables. They are embedded as `__NETWORK_CONFIG__`; `index.html` has the token `__CONNECT_SRC__` that the build replaces, and `sw.js` has `NEVER_CACHE = []` that the build fills. The wildcard `wss://*.supabase.co` is gone: only the configured project's host is allowed.
- `net/net-config.ts`: holds the settings in use; `networkConfigReady()` reads `./config.json` once (http and https pages only, 2.5 s limit, `no-store`) and merges it over the build's settings. `config.json` is excluded from the service worker's cache.
- `initSupabase` waits for that, returns when Supabase is not configured, and only then downloads supabase-js; an unconfigured site no longer loads it. The relay reads its broker list from the settings.
- CDN libraries pinned to exact versions, looked up live on 12 Nov 2026: supabase-js 2.119.0 (file `dist/umd/supabase.js`; the package has no `.min.js`, the old URL relied on jsDelivr minifying on the fly) and mqtt 5.16.1 (`dist/mqtt.min.js`). Both files were confirmed inside the published packages. No integrity hashes yet: jsDelivr could alter the bytes it serves, which cannot be checked from the sandbox.
- `legacy/TetriZZ.html` and `legacy/sw.js`: address and key replaced by `REDACTED` and removed from the policy; the page then takes the same "Supabase not configured" path the harness already sees. Nothing else in `legacy/` changed.
- `.env.example`, `.gitignore` (`.env.*`, local `config.json`), `docs/DEPLOYMENT.md` (settings, what is and is not private, Vercel, Cloudflare Pages, moving a live site, a site served by the own server), README section, CHANGELOG entry.

### Checks

- 26 new unit tests (`tests/unit/network-config.test.ts`); all 113 unit tests pass; typecheck, lint (0 errors, no new warnings) and Prettier pass.
- With no variables set, neither build contains `supabase.co` or a key; with a dummy project set the policy, the service worker list and the bundle carry it; with only the address set Supabase stays off.
- `tests/harness/check_network_config.py` (new, also in CI) in a real browser: nothing configured downloads no library; a valid `config.json` asks for the pinned supabase-js; an invalid one does not; a server-only entry downloads nothing; a changed `config.json` is picked up under the service worker. A single-file build with Supabase baked in asks for the pinned library from `file://` and its policy allows the project.
- Harness: fixtures, solo traces, 4-player match trace and 76 screenshots (worst 0.0003% single file, 0.0004% multi-file) pass.

### Not checked (needs a real host or network)

- Deploying on Vercel and on Cloudflare Pages with the variables, and a Supabase room between two devices, from the real CDN. Check on one host: set the two Supabase variables, deploy, create a room from a phone and join it from a laptop; then remove the variables, redeploy and confirm rooms still work through the relay.
- That the Supabase tables have Row Level Security policies; the repository does not contain them.
- Whether a Node 26 build image exists on either host; the guide asks for 22.13 or newer.

### Left for later in Phase 7

- 7b protocol package (typed messages, `PROTOCOL_VERSION` on connect); 7c Transport interface and the backend picker; 7d own-server adapter. Open choice for 7c: bundle supabase-js and mqtt from npm as lazy chunks (tight policy, works offline once cached, larger single file) or keep the pinned CDN loads.

## Phase 6e - bots and clock while the tab is hidden (done)

Reported after a match with bots at 10 PPS: switching to another browser for a while and coming back, the PPS in the score panel was lower, and the longer the tab had been hidden the lower it was. The bots really were slower while hidden; the panel only looked worse afterwards because PPS is pieces divided by the whole match time (`pieces / timeMs`), so a slow stretch lowers it and it recovers only slowly once the bots are back at full pace.

### What was wrong (all three existed in v1.2.0 or came from Phase 6, none from Phase 6d)

- **One plan per tick.** A hidden page is driven by `startHiddenLoop` (`ui/screens.ts`): a worker timer posts every 100 ms and the page ticks on every third message, so about every 300 ms. Bots plan in workers, and a worker's answer can only be handled between two ticks, so a bot got at most about one plan, and therefore one piece, per tick: about 4 PPS whatever the setting (measured 3.8 to 4.0 for a setting of 10; one bot and three bots alike).
- **Game clock at 0.82x.** A tick covers about 300 ms but one frame was capped at 250 ms (`MAX_FRAME_MS`), so hidden game time ran at 250/300 of real time (measured 0.82). In v1.2.0 the cap was 50 ms, so it ran far slower still. A solo game lost 3 s in 20 s hidden. Ultra countdown, gravity, garbage timers and every bot deadline ran slow with it.
- **Coarse steps.** A 300 ms tick was simulated as 6 steps of 50 ms; a bot does one stage per step (pull, plan, move, drop), so long steps also limit how fast it can play.

### Fix

- `ui/screens.ts`: while `document.hidden`, a tick may cover up to `MAX_HIDDEN_FRAME_MS` = 1000 ms (a late timer is caught up) and is simulated in steps of `HIDDEN_STEP_MS` = 1000/60 ms, the size of a 60 Hz frame. Visible frames are untouched (50 ms steps, 250 ms cap).
- `bot/planning.ts`: `botPlanningOffloaded()` is false while hidden, so new plans (current and speculative) are made on the page thread by the same generators. Plans in flight when the tab is hidden finish on their worker and are picked up on the next tick; after the tab is shown again new plans go to workers as before.
- `bot/bot-control.ts`: while hidden, a bot may plan on every step instead of the first step of a frame, and a plan runs to the end in one go (`mayThinkThisStep`, `thinkBudgetFor`) because nothing is being drawn. Planning time is not added to the frame metrics while hidden (`recordPageThinkTime`), so the debug overlay does not show a spike when the tab comes back.
- Which move a bot plays is unchanged (same planners, same inputs).

### Measured (`tests/harness/check_hidden_tab.py`, real time, sandbox, the page is told it is hidden)

| Build (3 bots asked for 10 PPS, 20 s per phase) | visible                                   | hidden                        | visible again | solo clock after 20 s hidden |
| ----------------------------------------------- | ----------------------------------------- | ----------------------------- | ------------- | ---------------------------- |
| Phase 6d                                        | 9.25 PPS                                  | 3.82 to 3.88 PPS, clock 0.82x | 9.22 to 9.47  | 17 s                         |
| Phase 6e                                        | 8.7 to 9.1 PPS (sandbox noise, see below) | 9.78 to 9.83 PPS, clock 1.00x | 9.38 to 9.68  | 20 s                         |

One bot at 10 PPS: hidden 4.00 PPS at 0.82x before, 9.86 PPS at 0.99x after. The panel after the same hidden stretch showed 6.95 (one bot, 6d) against 9.60 (6e). The visible figures of both builds overlap from run to run in this one-core, software-rendered sandbox (6d 8.98 to 9.37, 6e 8.71 to 9.13 in repeated 12 s runs); the code that runs while visible did not change, and the virtual-clock check `check_bot_pps.py` is the reference for it.

### Not covered

- A real hidden tab. The check overrides `document.hidden` and sends `visibilitychange`, which is what starts the page's own background loop; it does not test what a given browser does to a hidden tab's timers (Chrome may slow or freeze a tab that has been hidden for minutes). The 1000 ms cap and the catch-up are there for a late timer, but a frozen tab cannot play. Test by hand: bots at 10 PPS, leave the tab hidden for a minute, come back, and watch PPS keep climbing instead of falling.
- Online and LAN play while hidden: the background loop still sends state once a second as before; the faster game clock was not tested against remote players.

## Phase 6d - bot pace and lobby fixes (done)

Triggered by the first real-device test (Galaxy S8+ with one bot, laptop with three level-10 bots at 10 PPS, no lag, bots reached about 9.3 PPS, debug overlay on the laptop: 60 fps, median 16.7 ms, p95 18.6 ms, frame work 2.0 ms, page think 0.0 ms, 1,161 plans all by workers with a 10 ms round trip, 3 workers, tier 0).

### Bots reached about 93 % of the PPS they were set to

- **Cause.** A bot drops its piece on the first frame at or after the piece's deadline, and `resetBotTiming` measured the next deadline from that (late) drop. Every drop is up to one frame late, so a 100 ms budget became 7 frames x 16 ms = 112 ms on the harness clock (measured 8.81 PPS, predicted 8.93) and 6 or 7 frames of 16.7 ms on a 60 Hz screen (about 9.3 PPS in the phone and laptop test). At 30 fps the same rule gives 7.5 PPS for a setting of 10. It is not the bot engine and not the workers.
- **Fix.** `packages/bot/src/pacing.ts`: `paceCarry(now, deadline)` is how late a drop was (never negative, at most `MAX_PACE_CARRY_MS` = 60 ms) and `paceDeadline(now, budget, carry)` subtracts it from the next piece's deadline. `botLockPiece` stores the carry on the bot (`paceCarry`), `resetBotTiming` uses it once and also stores the piece's `budgetMs`. Deadlines now sit on a fixed schedule, so the long-run rate equals the setting at any frame rate. The cap stops one long stall (a late plan after garbage, a spin that lingers) from being repaid as a burst of fast drops.
- **Not changed.** Which move a bot plays (the planners, evaluators, skill and hold logic are untouched). The time a bot spends on its rotations and moves (`per` now reads `budgetMs`, which equals the old `deadline - pieceStart`). Spin pieces still wait `SPIN_SHOW_MS`, and a piece that lands before its deadline still locks on the lock delay.
- **Measured** (`tests/harness/check_bot_pps.py`, endless submode, 16 ms frames, game seconds 4 to 20): asked 3 / 5 / 8 / 10 PPS, before 3.00 / 4.81 / 7.69 / 8.81, after 3.00 / 5.00 / 8.00 / 9.94; three bots at 10 PPS 9.94 each; one bot at 10 PPS in battle mode 8.56 before and 10.00 after. The remaining 0.06 at 10 PPS comes from spins and the carry cap.
- **Tests.** `tests/unit/bot-pacing.test.ts` (23 cases): the rule keeps 3 / 5 / 8 / 10 / 11 PPS within 1 % on 16 ms frames, jittered 60 Hz, 30 fps and uneven 7 to 50 ms frames; without the carry 10 PPS stays under 9.1.
- **Golden.** Bot timing changed on purpose, so the 4-player match trace was re-recorded from this build: `tests/golden/vs/vs-4p-bots.json` is new, the old one is kept as `vs-4p-bots.v1.2.0.json` (every earlier phase matched it exactly). Sanity check of the new trace: no page errors, all stations alive after 35 s, bots at 4.94 PPS for a setting of 5 (old 4.74), 78 to 98 lines per bot (old 75 to 89). Solo traces, fixtures and all 76 screenshots are unchanged.

### Lobby: typed bot values were not saved, and LEVEL / BOT PPS did not repeat when held

Both existed in v1.2.0. The bot steppers have `data-bot-step`, which is neither a versus rule (`data-v`), a practice rule (`data-t`) nor an option (`data-s`), so shared code skipped them.

- **Typing a value** (`openValueEditor`, `ui/controls.ts`): it had no bot branch, so the typed number was shown but applied to nothing, the editor started from 0, and its refresh redrew the options screen instead of the lobby. It now reads and writes the bot's `diff` or `pps`, refreshes the lobby and treats `pps` as a decimal (it parsed 6.5 as 6).
- **Holding + or -** (`activateStepButton`, `practice/snapshot.ts`, and the click handler in `ui/screens.ts`): bot buttons never reached the hold-repeat path, and a full redraw of the bot block after each step would have removed the held button after one repeat. `adjustBotStep` and `setBotStepValue` (`versus/lobby.ts`) change the stored value and rewrite only the number on screen, so the button stays and repeats like the other steppers. The bot branch in the click handler is gone; bot buttons use the shared press path (mouse acts on press, touch after 120 ms, click after a press is ignored). Keyboard activation of these buttons now works too (it did nothing before).
- **Check.** `tests/harness/check_bot_lobby.py` (real time): typed values are stored and survive leaving the lobby and a reload, an out-of-range number is refused, one click moves one step, holding + and - repeats, LEVEL stops at 10. It fails 10 of 11 on the v1.2.0 page and passes 11 of 11 on this build.

### Decisions on the two open Phase 6 items

- **Default worker pool policy: stays automatic** (`hardwareConcurrency - 1`, 1 to 3). On the laptop every plan ran in a worker (1,161 plans, 10 ms trip), the page spent 0.0 ms per frame on thinking and the game held 60 fps; the phone ran one bot without lag where v1.2.0 lagged. The phone's overlay numbers were not captured, so the effect of workers alone on the S8+ is not separated from the other Phase 6 changes (faster planner, working layer cache, stepped frames). To separate it, run the same match with `tetris_botworker` set to 0.
- **Skipping redundant redraws: not done.** Frame work is 2.0 ms on the laptop. Reopen only if an S8+ overlay shows frame work or p95 frame time near the 16.7 ms limit.

### Verified in 6d

- Unit tests 87 passed (64 + 23); lint 0 errors (76 warnings, as before); typecheck clean; both builds produced.
- Fixtures PASS, solo traces identical, screenshots 76 shots 0 failing worst 0.0004% on both builds; 4-player trace PASS against the new golden on both builds; `check_bot_pps.py`, `check_bot_worker.py`, `check_perf_overlay.py`, `check_motion_setting.py` and `check_bot_lobby.py` PASS.

## Phase 6 - performance (done)

### What changed

- **`packages/bot`** now holds the bot code that used to sit in `apps/web/src/bot/`: `bitboard.ts`, `ten-wide.ts` (10-wide evaluator), `four-wide.ts` (4-wide evaluator), `planner.ts` (the two planners and `rotSteps`), `mode-mod.ts` (`MODE_MOD`, re-exported by `ui/brand.ts`), `service.ts` (request and answer types, `handlePlanRequest`) and `context.ts`. It imports only `@tetrizz/core`.
- **`botContext`** (`context.ts`) replaces every read of `configState.COLS/ROWS`, `versusLobbyState.vs.submode` and `gameRandom()` inside the evaluators. The page copies the current values into it at the start of each `botStep`; a worker sets them from each request. Boards, queue, hold, skill and chain state travel as plain data in a `PlanConfig`.
- **The two think generators were merged** into `prepareThinkRequest()` in `bot-control.ts`; `botThinkWideGen` is gone. The dead `stream` and `streamPtr` fields were dropped from the planning data (no planner reads them).
- **Worker pool** (`apps/web/src/bot/planning.ts`, `worker-entry.ts`). Pool size: `navigator.hardwareConcurrency - 1`, at least 1 and at most 3. A request is a handle with either a `result` (worker) or a `gen` (stepped on the page with the old time budget). Falls back to the page thread when `Worker` is missing or throws, a worker errors, or a request waits over 3 s (then workers stay off for the session). The worker is bundled as an inlined classic script (`worker.format: "iife"`, `?worker&inline`), so it also starts from `file://` in the single-file build.
- **`tetris_botworker`** (new storage key): `0` plans on the page thread, `1`-`4` sets the pool size, anything else is automatic. The harness sets `0` by default (`tests/harness/lib.py`) because a worker answers in real time and the virtual clock cannot control it.
- **Faster board helpers**: `drop` starts just above the stack instead of above the board, `isValid` and `drop` use flat cell tables, `columnHeight` uses `Math.clz32`. Same answers, planning about 2.6x faster.
- **Stepped frames** (`tzTickBody` in `ui/screens.ts`): a frame longer than 50 ms is simulated as equal steps of at most 50 ms, up to 250 ms of game time per drawn frame (before: one step, capped at 50 ms, so the game ran slow below 20 fps). Frames of 50 ms or less are simulated exactly as before. In stepped frames `vsFrame(dt, present)` refreshes the gauges and scoreboard on the last step only, and bots on the page thread think on the first step only (`botControlState.thinkSlice`).
- Lint: the four unconverted files in `packages/bot` share the relaxed rule block with the web modules.

### Findings (behaviour kept exactly)

- The 4-wide evaluator's height mask is fixed at 23 rows (it was computed once at load from the 10-wide board), so a stack taller than 23 rows on the 26-row wide board is mis-measured. v1.2.0 does the same; the constant `(1 << 23) - 1` in `four-wide.ts` keeps it.

### How it was verified

- `tests/unit/bot-parity.test.ts` replays 320 generated boards (200 ten-wide across four sub-modes, 120 four-wide, stacks up to 26 rows) recorded from the original page by `tests/harness/record_bot_plans.py`; every plan matches. Changing the wide mask makes it fail.
- `tests/unit/bot-bitboard.test.ts` compares the fast `drop`, `isValid` and `columnHeight` with the original implementations on random boards in four board sizes and both evaluator variants.
- In-thread bots: the 4-player match trace is identical to the golden after the move, after merging the think generators and after the speedup; solo traces, fixtures and all 76 screenshots pass on the final build.
- `tests/harness/check_bot_worker.py` plays a real-time match in five conditions (workers answer, no `Worker`, workers never answer, workers fail to start, pool switched off); every bot keeps placing pieces and the page raises no errors in all five.
- Unit tests: 55 passed at the end of phase 6a (64 since 6b). `npm run bench` prints milliseconds per plan: 4.6 (10-wide, all levels), 7.8 (10-wide, level 10), 1.3 (4-wide) on the sandbox CPU.

### What changed in the second half (phase 6b)

- **The board layer cache works now.** `drawFieldTo` (`input/touch.ts`) keeps the settled blocks of each board on an offscreen canvas and only redraws it when the board, size, shape, style, theme or device pixel ratio changes. In v1.2.0 and every phase until now the cache was never stored (`Lmap.set(c)` had no value), so every frame of every board created a new canvas and redrew all blocks: 1,120 canvases in 10 s of a 4-player match, 10 now (counted by patching `document.createElement`). The cache key also includes `getCellEpoch()` (new in `render/render.ts`, bumped by `invalidateCellCache()`), so any change that clears the cell sprites also redraws the layers. `net/online-sync.ts` read the cache's hash through a side door; it now always computes `boardHash()`, which is what it effectively did before.
- **Metrics** (`core/metrics.ts`): a 120-frame ring buffer of frame gaps, frame work and page-thread bot think time, plus counts and the smoothed round trip of worker plans. `frame()` records every frame; hooks in `bot-control.ts` and `planning.ts` feed the bot numbers.
- **Debug overlay** (`ui/perf-overlay.ts`, `styles/26-debug-overlay.css`): hidden by default. Tapping or clicking the version label five times within two seconds shows or hides it (stored in `tetris_debug`, restored on load). It shows fps, median/p95/max frame time, frame work, bot think time per frame, plan counts, pool size and waiting plans, the quality tier, state and pixel ratio.
- **Adaptive quality** (`createAdaptiveController` in `core/metrics.ts`, `adaptiveStep` in `ui/screens.ts`): once a second while a game is `playing`, the median frame time of the last 120 frames decides the tier. Three slow checks in a row (median over 26 ms, and at least 60 frames recorded) raise it, twelve fast ones (under 20 ms) lower it; the frame window is cleared after each change. Tier 1 halves clear particles and stops new background floaters; tier 2 removes clear particles and the board bounce. Tier 0 changes nothing (the particle scale is multiplied by exactly 1). `tetris_adaptive=0` turns it off. There is no Options row for it.
- **Tests:** 9 new unit tests (`tests/unit/metrics.test.ts`, 64 in all) and `tests/harness/check_perf_overlay.py` (overlay toggle and persistence; a throttled match raises the tier, an unthrottled solo game and `tetris_adaptive=0` do not).
- Harness after the changes: fixtures, solo traces, 4-player match trace and 76 screenshots (worst 0.0004%) pass on the multi-file and single-file builds, and `check_bot_worker.py` passes.

### Measured (sandbox: 1 core, software rendering; 4 players, bots asked for 8 PPS, 15 s)

| Build                     | CPU throttle | Median frame | Bot PPS           | Game time per real second |
| ------------------------- | ------------ | ------------ | ----------------- | ------------------------- |
| v1.2.0 baseline           | x1 / x4      | 33 / 100 ms  | 5.2-5.6 / 2.0-2.3 | not measured              |
| Phase 5, planning on page | x1 / x4      | 33 / 83 ms   | 5.9-6.0 / 2.3-2.5 | 0.87 / 0.43               |
| Phase 6, planning on page | x1 / x4      | 17 / 100 ms  | 6.9-7.1 / 2.3-2.7 | 0.94 / 0.96               |
| Phase 6, workers          | x1 / x4      | 17 / 100 ms  | 6.8-6.9 / 4.7-4.9 | 0.95 / 0.96               |

Phase 6b: the sandbox became noisy. Interleaved runs of the Phase 6 build and the 6b build on the same machine, same minute, gave x1 median frames of 33 / 33 / 33 / 17 ms and bot PPS of 5.3-6.5 (6) against 6.3-6.6 (6b), and at x4 2.1-2.9 against 2.3-2.8 PPS, which is within the noise; a first 6b-only run (3.6-3.9 PPS at x4) was a lucky one and should not be quoted. The canvas count above is the reliable evidence. The real gain has to be measured on the phone with the overlay.

The sandbox has one core, so workers cannot run in parallel with the page here; the x4 gain comes from the throttle slowing only the page thread. Whether workers beat the page thread on a real phone (Galaxy S8+) is not measured. `tetris_botworker=0` turns them off if they do not.

### What changed in the third part (phase 6c)

- **REDUCE MOTION** (Options, new group "Motion" at the end of the list so the screenshots did not move): auto follows the system setting, on and off override it. Stored in `tetris_motion` (`auto`/`on`/`off`; anything else reads as auto). `REDUCED_MOTION` (a constant read once at load) became `isReducedMotion()` in `core/config.ts`, which reads `configState.motion` and the live media query; it is used in the same five places (clear particles and bounce in `engine/engine.ts` and `versus/stations.ts`, floating pieces in `ui/settings.ts`, the logo animation in `ui/brand.ts`). Turning it on also removes the floating pieces already on screen.
- **ADAPTIVE QUALITY** (same group): on/off, stored in `tetris_adaptive` (was read-only before). The flag is now `perfState.adaptive` (it was a private variable in `ui/screens.ts`); `adaptiveStep` resets the tier to 0 when it is off, so reverting a change on cancel cannot leave a stale tier.
- Both rows follow the existing Options rules: they apply live, SAVE writes them, BACK discards them (`snapOpts`/`restoreOpts` carry them at the end of the snapshot). The test hook `profileSummary()` strips them from the options snapshot (`legacyOptsSnapshot` in `testing/harness-hook.ts`) so the v1.2.0 fixture comparison stays valid; there is no RESET ALL on the Options screen, so nothing to add there.
- `STORAGE_KEYS` gained `tetris_adaptive` and `tetris_motion`.
- New checks: `tests/harness/check_motion_setting.py` (the buttons cycle, SAVE stores, a reload restores, floaters follow the setting and the system preference in all four combinations) and `tests/harness/check_solo_lowfps.py` (game time against wall time in an ultra game at CPU x1/x4/x8, or any list; run it on `legacy/TetriZZ.html` to see the old behaviour).

### Verified in 6c

- Unit tests 64 passed; lint 0 errors (76 warnings, as before); typecheck clean; both builds produced.
- Fixtures PASS (multi-file); screenshots 76 shots, 0 failing, worst 0.0004% (multi-file); solo and 4-player match traces PASS (single file); `check_perf_overlay.py`, `check_bot_worker.py` (all five conditions) and `check_motion_setting.py` PASS.
- `check_solo_lowfps.py`, new build / v1.2.0 (sandbox, 1 core): CPU x1, x4: 1.00 game s per wall s at 60 fps; x8 (46 fps) 1.00; x20: **1.00 at 15.4 fps** against 0.50 at 10.4 fps; x40: **0.97 at 7.2 fps** against 0.13 at 4.1 fps. The new build also draws more frames at the same throttle (layer cache). The countdown shows whole seconds, so ratios are good to about 0.07.

### Still open after Phase 6

- Both phone-dependent items are decided in Phase 6d. Optional, not started: disabling `backdrop-filter` on weak devices (plan item 5), a menu row for the worker setting if an A/B on the phone is wanted, and telemetry by device class (waits for the server in Phase 8).

### Notes for Phase 7 and later

- `bot-control.ts`, `planning.ts` and `worker-entry.ts` are the only bot files left in `apps/web/src/bot/`; `bot-control.ts` still reads game state and keeps `// @ts-nocheck`.
- The match trace does not cover the worker path (it is real time). `check_bot_worker.py` and `perf_baseline.py` are the checks for it; `check_perf_overlay.py` covers the overlay and adaptive quality (real time, run it by hand).

## Phase 5 - shared rules in `packages/core` (done)

### What changed

- **`packages/core` now holds the rules.** Pure functions with the board size passed in (`Dims`), no DOM, no imports: piece and kick tables, `collideOn`, `findFullRows`, `pcAfterClear`, `spliceRows`, `tryRotateOn` (returns where the piece would go and which kick passed, changes nothing), `detectSpinOn`, `calcLockScore`, `calcAttack` and `COMBO_ATK`, the level and gravity tables (`speedFor`, timed-mode tables, fixed sprint and battle gravity), and the random helpers (`Rng`, `systemRng`, `mulberry32`, `shuffleInPlace`, `newBag`, `fillBagStream`, `randomHole`, `randomInt`) plus `Clock` and `ManualClock`. `engine/pieces.ts` moved here and is deleted.
- **Three copies of rotation became one.** The solo game (`render/render.ts`), the versus stations (`versus/stations.ts`) and the bot (`bot/bot-control.ts`) each had their own copy of the kick loop; all three now call `tryRotateOn` and only apply the result (sounds, spin effects and `lastRotate` stay in the callers). Spin detection was already shared by solo and stations through `detectSpinOn`; it now lives in core. `calcAttack` and `calcLockScore` left `versus/garbage.ts`, `COMBO_ATK` left `versus/lobby.ts`, and the 7-bag loop of `ensureStream` is `fillBagStream`.
- **`engine/engine.ts` is the adapter between the live board size and the pure rules.** It keeps the old signatures (`collideOn(bd, cells, x, y)`, `findFullRows(bd)`, `spliceRows`, `pcAfterClear`, `detectSpinOn(bd, p)`, `emptyRow()`) and passes `dims`, a live view of `configState.COLS` and `ROWS` (in `core/config.ts`), to core. Callers did not change.
- **Injectable randomness and time (plan item I6).** `core/random.ts` has two sources: `gameRandom` for anything that decides play (bags, garbage holes and targets, bot choices, practice shuffles, online seeds) and `fxRandom` for looks and ids (particles, floating background, noise buffers, room codes). `core/clock.ts` has `clock.now()` and `clock.wall()`. Both default to `Math.random`, `performance.now()` and `Date.now()` read at call time, so the harness's seeded `Math.random` and virtual clock work unchanged. `setGameRng`, `setFxRng` and `setClock` replace them (tests, and later the worker and server). Every `Math.random()` (about 50) and every `performance.now()`/`Date.now()` call in `apps/web/src` goes through them, except the logger's timestamp. `mulberry32` moved from `net/online-lobby.ts` to core.
- **Bot evaluators share one helper set.** `bot/bitboard.ts` holds what the 10-wide and 4-wide evaluators had twice: board encoding, piece cells, validity, column height, drop, drop-from, spin classification, T-slot score and the move simulation. `createBotOps({ occRows, dropTop, guarded, heightMask })` builds the variant-specific ones (the two copies differed in the row limit of the occupancy test, how far above the board a drop starts, a step guard on drops, and a row mask for heights). `bot-10wide.ts` and `bot-4wide.ts` keep thin aliases (`cc2Board`, `wBoard`, `wSim`, ...) so `bot-control.ts` is unchanged.
- **Not merged, on purpose.** `cc2FindMoves`/`wFindMoves`, `cc2Place`/`wPlace` and the two `Eval` functions differ in behaviour (de-duplication keys, bounds, weights), not only in names; merging them would need flags and a fresh proof for every difference. The solo game was not rebuilt on the station model: both now call the same rule functions, which removes the duplication without merging the two state models.
- **Dependency.** `apps/web` lists `@tetrizz/core` as a workspace dependency (the lockfile gains only that link). No other package or version changed.

### Findings (behaviour kept exactly)

- **Half turns never kick.** The half-turn kick table `K180` is a plain list but is looked up by a string key like `"0>2"`, so the lookup always misses and a half turn only tries the unkicked position. This was true in v1.2.0 and is kept (documented in `rotation.ts`, covered by a test). Real 180 kicks would be a gameplay change for a later phase.
- **`calcAttack` with a combo of -1 and a cleared line returns `NaN`** in v1.2.0 and in core. It cannot happen in play (a clear always makes the combo at least 0), so it is left alone; the parity cases only use reachable inputs.

### How it was verified

- Final candidate, multi-file build served over HTTP: fixtures PASS, 4-player bot match trace identical, solo traces identical (endless, ultra, sprint, wide), screenshots 76 shots, 0 failing, worst 0.0004%. Single-file build: the same four parts, the same results. The bot match trace passed after the RNG, clock, rotation and scoring changes and again after the bot-helper merge; it failed once in between (see below).
- **Parity with v1.2.0.** `tests/harness/record_parity.py` runs the original page's own functions on 2,749 generated inputs (boards from 4 to 12 columns and 9 to 40 rows, with garbage, wells, holes and near-perfect-clear stacks) and stores inputs and answers in `tests/golden/parity/core-parity.json` (0.7 MB). `tests/unit/core-parity.test.ts` replays them on `packages/core`: 200 collision and row cases with 2,400 probes, 700 spin cases, 700 rotation cases (more than 100 of them move the piece), 600 lock scores, 500 attacks, the level and gravity tables and nine seeded generator streams. All agree.
- **Bot helper merge.** The first merged version made the bot match trace differ. The cause was a variable renamed to shadow the function it called inside the shared T-slot code (`const spin = spin(...)`), which throws when it runs; the harness caught it. Before fixing it, the original helpers (taken from the Phase 4 zip) were compared with the shared ones in a throwaway test on 400 random boards per variant, covering board encoding, column heights with masks, drop, drop-from, spin, occupancy and the T-slot score for every piece, rotation and column; all agree after the fix. That test is not kept (it needs the old sources); the bot match trace is the lasting check, and it passes.
- A scan of every module with its `@ts-nocheck` header removed shows no undefined names (the only hits are the browser libraries loaded separately: `qrcode`, `jsQR`, `BarcodeDetector`, `mqtt` and the `tetris-fumen` URL). It caught two missing imports (`KJ` in two files) before the build was run.
- `format:check`, `lint` (0 errors, 76 warnings, all pre-existing kinds), `typecheck`, `test` (45) and both builds pass.
- Not covered by any recording, as before: LAN and relay play, the online lobby, replay playback, input paths other than direct calls. Phase 5 touched online seeds (`mulberry32`, `gameRandom`) and the garbage target choice in `boot/34-online-sync.ts`, so test an online match and a LAN match by hand before trusting this build there.

### Notes for Phase 6 and later

- (Resolved in Phase 6.) `packages/bot` was empty. Moving the evaluators there needed the board size passed in instead of read from `configState` (`bot/bitboard.ts` and the bot files read it in about 60 places); do that together with the Web Worker in Phase 6. `bot/bot-control.ts` also reads game state, so only the evaluators and `bitboard.ts` can move first.
- `calcLockLabel` (text and colours for the lock banner) stays in `versus/garbage.ts` because it is presentation. The piece colours stay in the shared piece table since many drawing sites read them.
- The harness still sets `tetris_bg=0` for traces. With the separate sources it could instead seed `gameRandom` directly (`setGameRng`) and leave the background on; not changed here to keep the goldens comparable.
- New files in this repo have no `// @ts-nocheck` except `bot/bitboard.ts` (it reads `configState`, which is still unchecked) and the web adapters follow their neighbours. Converting those is part of the later TypeScript clean-up.
- `docs/PLAN.md` is unchanged.

## Phase 4 - JavaScript into modules (done)

### What changed in `apps/web`

- **Modules.** The 24,865-line inline script was cut by a parser-based codemod (acorn-compatible parser plus scope analysis, run from a scratch folder and not committed) into 36 feature modules in `engine/`, `render/`, `game/`, `input/`, `ui/`, `practice/`, `versus/`, `bot/`, `net/`, `replay/` and `core/config.ts`, plus 23 startup files in `boot/`. `index.html` now loads `src/main.ts`, which only imports. Module boundaries follow the script's own sections and some names are provisional: for example the game state variables live in `game/state.ts` and the moves/rotation helpers in `render/render.ts`. Moving functions between modules is safe at any time; the structure is not final until Phase 11.
- **Why the build order cannot go wrong.** Feature modules contain only function declarations and constants whose initialisers read nothing from other modules. Four statements that did read another module's value while loading (`menuView` with `ctrlDev` and `openOverlayEl`, `KEYNAME`, `PADBTN`, `W_MASK_VAL`) were moved to the startup files. Everything that ran while the old script loaded (about 185 statements: event wiring, DOM lookups, the first `selectMode`) is in `boot/NN-*.ts` in its original relative order, and `main.ts` imports all feature modules before the startup files in numeric order. A simulation of ES module evaluation over the generated import graph found no feature module that reads another one's value while loading. **Keep this rule when adding code:** no top-level code in a feature module that calls other modules; put it in a `boot/` file.
- **State objects.** All 263 top-level `let`/`var` names, plus the constants that are assigned while loading (DOM element references and the four statements above), became properties of 29 state objects, one per module that owns state (`configState`, `versusLobbyState`, `onlineSyncState`, ... and `game` for the board, queue, score and `state`). 4,965 references were rewritten with scope analysis, so shadowed locals are untouched. The old script allowed any function to reassign these variables; imported bindings cannot be reassigned, which is why they are properties.
- **typeof guards.** 56 `typeof fn === "function"` guards and 18 on constants are removed (always true once imported). 160 guards on state variables became `x !== undefined` (identical truth value). Feature detection of browser APIs and libraries (`qrcode`, `jsQR`, `Path2D`, `ResizeObserver`, streams) is untouched. Some `x !== undefined && x` chains remain; simplify them when the owning file is converted to checked TypeScript.
- **Event bus.** `core/events.ts` replaces the `tz*` hook/intercept functions with typed registries: `onEvent`/`emitEvent` (notifications, `EventMap`), `onBefore`/`emitBefore` (run before the action, `BeforeEventMap`) and `intercept`/`isIntercepted` (a handler returns true to veto, `InterceptMap`). Handler order and veto semantics are unchanged; a throwing handler is logged at debug level and skipped, as before it was ignored. `tzLog` and `DEBUG_TZ` are gone. Other `tz*` names (`tzRepaint`, `tzToast`, `tzLevelForLines`, `tzGravMsForLevel`, `tzTickBody`) are ordinary functions that kept the prefix; rename them with their modules.
- **`p2p*` to `relay*`.** `p2pCreateRoom`, `p2pJoin`, `p2pResumeRoom`, `p2pSend`, `p2pDispatch`, `p2pTeardown`, `p2pPushRoster`, `p2pSettings`, `p2pPlayerName`, `p2pDestroyConnFor` are now `relay*`, and the `P2P` object is `RELAY`. The string `"p2p"` stays: it is the stored room mode in `tetris_lastroom` and may be compared with values from older saves.
- **Storage layer.** `core/storage.ts` wraps `localStorage` and `sessionStorage` as `storage.get/set/remove` and `tabStorage.get/set`; it passes exceptions through exactly as the raw API did. It lists the 38 known keys (`StorageKey`), keeps the schema version in `tetris_schema` and runs ordered migrations (`MIGRATIONS`, `runStorageMigrations`). Migration 1 is the old training-to-practice rename that used to run on every load; it now runs once per profile. To change stored data later, append a numbered migration and never edit a shipped one. Two new keys exist: `tetris_schema` (written) and `tetris_loglevel` (read only).
- **Logger.** `core/logger.ts` (`log.debug/info/warn/error`, `swallow(scope)`, a 200-entry ring buffer, level from `tetris_loglevel`, default `warn`). All 131 empty `catch` blocks now call `log.debug("<module>.<function>", error)`, 4 empty promise catches use `swallow`, and 5 stray `console.log` calls in the LAN and relay code became `log.debug`. Nothing is printed by default.
- **Security pass.** Every `innerHTML` assignment that interpolates data (41 of 56) was reviewed. The existing `esc` helper (escapes `& < > " '`) moved to `core/escape.ts` as `escapeHtml` and is used wherever it was used before. Three paths reached `innerHTML` without escaping and now use it: the player label in the versus scoreboard (`st.label`, built from network player names), player ids placed in `data-hostxfer`, `data-kick` and `data-pingid` attributes in the online lobby, and the replay list (title, date and id of replays that can come from imported files). Not changed: values that are numbers, constants or built only from game state. Open point for Phase 6/8: `querySelector('[data-pingid="' + id + '"]')` still builds a selector from a network id (a malformed id throws instead of matching).
- **TypeScript.** `core/events.ts`, `logger.ts`, `storage.ts`, `escape.ts` and `version.ts` are strict TypeScript with unit tests (`tests/unit/`, 22 tests in 5 files). The other modules start with `// @ts-nocheck` and are converted one by one; the matching ESLint block in `eslint.config.js` lists the rules relaxed for them (75 warnings, 0 errors). Checking them once without the pragma showed four unused locals, which are deleted. `npm run typecheck` passes.
- **Version label.** `core/version.ts` reads `__APP_VERSION__`, defined by Vite from the root `package.json` (currently 1.2.0), and `main.ts` writes `v1.2.0` into a footer line of the main menu.
- **Service worker (build step).** With the script in its own file the first offline visit would have had a page but no code, so `vite.config.ts` now writes the hashed `assets/*` into `dist/sw.js`'s `APP_SHELL` and gives each build its own cache name (`<version>-<hash>`). This also fixes the CSS gap noted in Phase 3 for the multi-file build. The Phase 9 replacement of the worker still stands.
- **Harness.** `window.__h` is now created by the page itself: `testing/harness-hook.ts` replaces it only when the harness has already installed one, so normal pages expose nothing. The contract gained `showScreen(name)`, `openInstallPop()`, `togglePause()` and `gameOver()` (the screenshot script used to call those as globals). `verify.py` accepts a directory and serves it on a loopback port (ES modules do not load from `file://`), `lib.py` allows `http://127.0.0.1:`, and CI passes `builds/dist`. `noise_masks.json` masks the version label (menu-main and the install popup, which shows the menu behind it) in all four variants.
- Nothing was added to `package.json`; versions are as recorded in Phase 1.

### How it was verified

- Final candidate, multi-file build served over HTTP: fixtures PASS, 4-player bot match trace identical, solo traces identical (endless, ultra, sprint, wide), screenshots 76 shots, 0 failing, worst 0.0004% (with the label masks). Single-file build: screenshots 76 shots, 0 failing, worst 0.0004%; fixtures PASS, bot match trace identical, solo traces identical.
- Before the version label existed, the single-file build passed all 76 screenshots, and the Phase 3 build served over HTTP passed 76 as well, so serving over HTTP does not change the pictures.
- A solo session ended and saved as a replay in the new build is byte-identical to the Phase 3 build's (random ids normalised). A versus replay cannot be compared this way because two runs of the Phase 3 build already differ from each other; both builds record the same event kinds (`a`, `fx`, `s`) in similar numbers.
- `format:check`, `lint` (0 errors), `typecheck`, `test` (22) and both builds pass.

### Notes for Phase 5 and later

- Not covered by any recording: LAN and relay play, the online lobby, replay playback screens, input paths other than direct calls, and the new storage migration on a real old profile (the unit tests cover it). The module move changes how those parts are wired, so test them by hand before trusting a green harness.
- Known dead code kept on purpose: an `else if` in `net/lan.ts` (line 446) that can never run; fix it in the phase that touches LAN.
- The legacy modules are large (`net/online-lobby.ts` 2,393 lines, `replay/replay.ts` 1,398, `ui/screens.ts` 1,378); they are the first candidates when files are converted to checked TypeScript or split further.
- `docs/PLAN.md` is unchanged.

## Phase 3 - CSS split (done)

### What changed in `apps/web`

- The `<style>` block is gone from `index.html`; the page now has one `<link rel="stylesheet" href="./src/styles/main.css" />` at the same position (after the vendored libraries, before `</head>`). `main.css` holds 25 `@import` lines. The page went from 33,271 to 26,227 lines.
- The CSS is cut into 25 **contiguous** chunks of the Phase 2 stylesheet, so the cascade order is unchanged (no rule moved, no rule reordered). The numeric file prefix is the cascade order. Some chunks are not pure (for example later overrides of overlay rules sit inside `11-main-menu`, and `20-responsive-versus` carries `body.vsplay` rules for several screens) because rules were not moved; reordering and regrouping by feature is left to Phase 11, where the screenshots gate it.

| File                       | Lines | Mostly                                                                         |
| -------------------------- | ----: | ------------------------------------------------------------------------------ |
| `01-properties.css`        |   125 | `@property` registrations for the theme colours                                |
| `02-themes.css`            |   113 | `:root` colour themes (dark and light variables)                               |
| `03-base.css`              |    55 | reset, `html`, `body`                                                          |
| `04-background.css`        |    28 | floating background pieces                                                     |
| `05-header.css`            |   135 | header, logo tiles, header buttons, sound and pause buttons                    |
| `06-playfield.css`         |   203 | main grid, side panels, canvas, hold and next, ping, versus play layout basics |
| `07-feedback.css`          |   202 | action text, combo and B2B chips, score                                        |
| `08-multiboard.css`        |    73 | duo, mini and trio stat blocks, stage                                          |
| `09-board-banners.css`     |   258 | board wrapper, banners, countdown, game-over text, restart hold                |
| `10-overlays.css`          |   254 | overlay, start, pause, game-over and online-pause screens                      |
| `11-main-menu.css`         |   466 | main menu (`mm`) and later overlay variants                                    |
| `12-menu-screens.css`      |   140 | menu screens and menu buttons                                                  |
| `13-game-stats.css`        |    72 | final score and game stats                                                     |
| `14-versus-results.css`    |   139 | versus final results and the sticky screen bar                                 |
| `15-mode-screens.css`      |   228 | back and save buttons, mode grid and mode cards                                |
| `16-settings-controls.css` |   394 | settings groups, steppers, sliders, key bindings                               |
| `17-touch-controls.css`    |   258 | touch layout editor and touch buttons                                          |
| `18-practice.css`          |   214 | practice mode layout and tools                                                 |
| `19-multiplayer-hud.css`   |   527 | versus HUD, gauges, multiplayer banners                                        |
| `20-responsive-versus.css` |  1255 | versus layout overrides and the large media-query block                        |
| `21-online-rooms.css`      |   124 | online lobby, room, copy, kick and swap                                        |
| `22-responsive-online.css` |   315 | online and wide-board layout media queries                                     |
| `23-replay.css`            |   358 | replay screen and controls                                                     |
| `24-install-popup.css`     |   135 | install popup, drop zone                                                       |
| `25-board-library.css`     |   836 | board capture, fumen, board library, new board                                 |

- Nine unused classes removed, each checked as a whole word in the markup and the script (the markup lives inside the script's template strings), plus a search for names built by concatenation (`"x-" + y`, template holes) that found nothing matching: `m-sub` (one selector dropped from a list), `mm-desc`, `mm-dl`, `mc-vsbot`, `vs-pips`, `ghosty`, `trpick`, `trpick-btn`, and `mp2` (five `.mode-grid.mp2` rules and the `@media` that held only those). 15 rules, 1 selector and 1 empty `@media` in total; 924 top-level nodes remain (934 before). The stylesheet has 1,382 rule and at-rule entries (1,398 before).
- **Kept on purpose:** `.mode-grid:not(.mp2)` (three rules in `15-mode-screens`). No element ever has `mp2`, so the negation is always true and these rules apply to every mode grid. Deleting them would change the game; dropping the `:not()` would lower the selector's specificity and could change the cascade. Replace it in Phase 11 together with the other specificity work.
- Not classes, so not removed, listed for Phase 11: custom properties that are set but never read (`--cyan`, `--accLo`, `--purple`, `--glowA`, `--glowB`, `--vig`; the last three also have an `@property` registration). All 20 `@keyframes` and all 61 ids used in the CSS are in use.
- `apps/web/vite.config.ts` has a new small plugin, `stripStylesheetCrossorigin`, for the multi-file build only: Vite adds `crossorigin` to the stylesheet link, and Chromium then refuses to load the CSS when the page is opened from disk (`file://`), leaving it unstyled (tested). The single-file build inlines the CSS and is unaffected.
- `README.md` (layout note on the cascade order) and `CHANGELOG.md` are updated. `package.json`, `package-lock.json` and every dependency are unchanged.

### Build output

- Multi-file `dist/`: `index.html` 1,110 KB (gzip 259 KB) plus `assets/index-<hash>.css` 161 KB (gzip 25 KB, unminified on purpose: `cssMinify` is still off). Single file `dist-single/TetriZZ.html` 1,271 KB (gzip 284 KB), 43 KB smaller than the Phase 2 page because the style block lost its 6-space indentation.

### How it was verified

- Source: the Phase 2 CSS and the concatenation of the 25 files (in `main.css` order), both parsed with postcss and flattened to ordered rule entries (selector, declarations, `!important`, at-rule context), differ in exactly the 15 rules, 1 selector and 1 empty `@media` above and nothing else. The same flattened entries from the built CSS of the multi-file build and from the `<style>` block of the single-file build are identical to the source files, entry by entry in the same order (1,382 each). In the browser both builds expose 924 top-level rules.
- Full harness on `apps/web/dist-single/TetriZZ.html` and on `apps/web/dist/index.html` (loaded from disk): fixtures PASS, solo traces identical (endless, ultra, sprint, wide), 4-player bot match identical, screenshots 76 shots, 0 failing, worst 0.0004%. `format:check`, `lint`, `typecheck`, `test` and both builds pass.
- The one-off scripts (postcss from `node_modules`, in a scratch folder, not committed) are not in the repo; the list above is the record.
- The screenshots do not cover the online lobby, the board library, capture and board-view screens, replay playback or the install-popup buttons, so the removed rules for `mode-grid.mp2`, `trpick*` and `ipop-btn.ghosty` rest on the usage search, not on a picture.

### Notes for Phase 4 and later (both resolved in Phase 4)

- The multi-file build now has a separate hashed CSS file that `sw.js` does not precache (it precaches `index.html`, the manifest and the icons; other same-origin files are cached on their second load). Opening the multi-file build offline after only one visit therefore loses the styles until Phase 9 replaces the service worker with a precache of all hashed files. The single-file build is not affected and no deployment is live.
- In Phase 4 the script becomes an ES module, which browsers refuse to load from `file://`: the harness then has to serve `dist/` over HTTP (its request filter currently lets only `file:`, `data:` and `blob:` URLs through, so it needs one more allowed origin) and CI has to start a static server. The single-file build keeps working from disk.

## Phase 2 - format, dead code, comments (done)

### What changed in `apps/web`

- `index.html` and `public/sw.js` are formatted with the repo's Prettier config and no longer listed in `.prettierignore`; `.gitattributes` no longer marks them `-text`, so they are LF like the rest of the repo. The page went from 8,633 to 33,271 lines (main script 24,867 lines, CSS 7,046 lines) and from 934 KB to 1,314 KB (gzip 261 KB -> 285 KB). The size is whitespace; Phase 4 builds the JavaScript through Vite, which minifies it.
- The two vendored libraries (qrcode-generator 1.4.4, jsQR 1.4.0) stay byte-identical (apart from LF line endings), still minified, with their jsDelivr banner and source-map comment. Each `<script>` has a `<!-- prettier-ignore -->` line above it. These are the only comments left in the page; they disappear in Phase 4 when the libraries come from npm.
- Dead code removed (38 edits, checked name by name; every name occurred only at its declaration anywhere in the page, and the script has no `window[...]`, `eval` or `new Function` lookups):
  - unused functions: `invalidatePanelUnit`, `pieceBottom`, `writePracticeGrid`, `capDetectBoard`, `currentPracticeGrid`, `snapCell`, `bzBrush`, `mqSendRelay`, `loadScript`, `rpLockBurst`, plus `capClassify` and `capGridRows`, which only `capDetectBoard` used;
  - the first copy of `bvOpen`, `bvClose`, `bvDraw`, `bvCellAt`, `bvPointerDown`, `bvPointerMove` (the later top-level declaration of the same name always wins);
  - unused `_myReadyToggleAt`; variables that were only ever assigned constants (or `performance.now()`), removed with every assignment: `bvStroke` (3 assignments), `vsRoundEndAt` (8), `isLanHost` (4); the local `_rejoinSettings` (result of the side-effect-free `p2pSettings()`, never read).
- Comments removed: 142 in the script (123 block, 19 line), 78 in the CSS, 9 in `sw.js`; the page had no HTML comments. A multi-line block comment is replaced by a newline, a single-line one by a space, so automatic semicolon insertion and token boundaries cannot change. New comments come in Phase 11.
- Not touched on purpose: five unused local variables (`difficult`, `offsetY`, `frame`, `h`, `_lk`; TypeScript's `noUnusedLocals` flags them in Phase 4), CSS classes that no markup uses (Phase 3), the `p2p*` names (Phase 4), the `sw.js` precache bug (Phase 9).
- `apps/web/index.html` is no longer byte-comparable to `legacy/TetriZZ.html`; the harness is the comparison from here on.

### How it was verified

- Syntax trees (acorn) of the script and `sw.js` before and after Prettier are identical, after ignoring only what Prettier changes without changing meaning: quotes on object keys (`{"a":1}` -> `{a:1}`), stray `;` statements, and redundant parentheses in `a && (b && c)`. The same trees show exactly the intended removals between the Phase 1 script and the dead-code result.
- CSS: 5,089 rules/declarations/at-rules before and after are the same in the same order (only number spelling, optional spaces around `*` and `/` inside `calc()`, and single vs double quotes in font names differ). Markup: 900 DOM nodes with all attributes identical.
- Full harness on `apps/web/dist/index.html` (identical to `dist-single/TetriZZ.html`): fixtures PASS, solo traces identical (endless, ultra, sprint, wide), 4-player bot match identical, screenshots 76 shots, 0 failing, worst 0.0004%. `format:check`, `lint`, `typecheck`, `test` and both builds pass; dependencies and `package-lock.json` did not change.
- The one-off scripts (acorn, postcss and parse5 from a scratch folder, not added to the repo) are not committed; the list above is the record. Prettier's first pass left one member chain in the online code unformatted, so the committed page is the second-pass result and `format:check` passes on it.

## Phase 1 - scaffold and build pipeline (done)

### What exists

- npm-workspaces monorepo: `apps/web` (Vite app), `apps/server` (placeholder), `packages/core`, `packages/bot`, `packages/protocol` (placeholders; protocol exports `PROTOCOL_VERSION = 1`). The root `package.json` is the only version source (still 1.2.0; the version label and 1.3.0 come with Phase 4 and the M1 release).
- `apps/web/index.html` is the v1.2.0 page **unchanged** (CSS and JS still inline). Its script is a classic global script, so it cannot become a module before Phase 4. `apps/web/public/` holds `sw.js`, `manifest.json` and the icons, unchanged.
- Builds: `npm run build` -> `apps/web/dist/` (page, sw.js, manifest, icons). `npm run build:single` -> `apps/web/dist-single/TetriZZ.html` (vite-plugin-singlefile, no sw/manifest/icons). `npm run build:all` runs both.
- Build output vs `legacy/TetriZZ.html`: identical except that Vite rewrites the inline CSS block with LF instead of CRLF (1,391 carriage returns fewer; nothing else). The multi-file page and the single file are byte-identical to each other. `cssMinify` is off so the CSS is not otherwise touched.
- Tooling: ESLint (flat config) with dependency-direction rules (core and protocol import no workspace package and no `node:*`; bot imports only core; the two apps never import each other; a negative test confirmed the rules fire), Prettier, strict TypeScript per workspace, Vitest (`tests/unit`, `packages/*/src`), `.editorconfig`, `.gitattributes` (legacy files and the page are marked `-text` so line endings stay as they are), `.nvmrc` = 26, LICENSE placeholder (UNLICENSED), CHANGELOG, README.
- Prettier does not touch `manifest.json`, `docs/PLAN.md`, `legacy/`, `tests/harness`, goldens or fixtures (the page and `sw.js` were formatted in Phase 2).
- CI (`.github/workflows/ci.yml`): `check` job (format, lint, typecheck, unit tests, both builds, artifact upload) and `regression` job (fixtures, solo and vs against both builds; screenshots run as informational only because they depend on the Chromium build and fonts). Not run yet: there is no GitHub in the sandbox. The YAML parses; first push is the real test.
- `tests/harness/requirements.txt` pins the Python side to the versions that recorded the goldens (Playwright 1.63.0, numpy 2.5.4, pillow 13.0.0).

### Verification

- Reference `legacy/TetriZZ.html` unpacked from the Phase 0 zip: fixtures, solo, vs, screens all PASS (screenshots: 76 shots, worst 0.0004%). This is the first run of all four parts from the unpacked zip.
- Multi-file `apps/web/dist/index.html`: fixtures, solo, vs, screens all PASS (76 shots, 0 failing, worst 0.0004%).
- Single file `apps/web/dist-single/TetriZZ.html`: fixtures, solo, vs PASS (screens not run separately; the file is byte-identical to the multi-file page, which passed).
- Clean-room check: copy without node_modules or dist, `npm ci`, both builds, lint, typecheck and tests all succeed, and the build matches byte for byte.
- Run harness parts one at a time in the sandbox (about 4 min for solo, 1.5 min vs, 2.5 min screens); launch long runs detached (`setsid nohup ... &`) or the process dies when the command returns.

### Versions (live-checked 8 Nov 2026)

Node 26.13.0 (Active LTS since 28 Oct 2026; the sandbox's own Node is 22.23.4, so Node 26 was installed with `npm i node@26` into a tools folder and put first on PATH), Vite 8.3.6, vite-plugin-singlefile 2.3.4, Vitest 5.1.0, ESLint 10.14.0, @eslint/js 10.0.1, typescript-eslint 8.72.1, Prettier 3.9.10, TypeScript 6.0.3 (latest is 7.0.2, but typescript-eslint requires `>=4.8.4 <6.1.0`), globals 17.14.0, eslint-config-prettier 10.1.8, @types/node 26.6.6. GitHub Actions: checkout v7.0.1, setup-node v7.1.0, setup-python v7.1.0, upload-artifact v7.0.2, download-artifact v8.0.2 (used by major tag). Not added yet, look up again when needed: vite-plugin-pwa (Phase 9), @playwright/test (first npm e2e test), and everything under Server, Database and Client libs in the plan.

### Notes for later phases

- `git` is not initialised in the zip; run `git init` on your side (`.gitattributes` and `.gitignore` are ready).
- `base: "./"` keeps all URLs relative so one build works from any sub-path.
- GitHub Actions workflows are pinned by major tag, not commit hash; pin hashes before the repo goes public if desired.

## Repo contents

- `apps/web/src/` — the page's script: `main.ts` imports every module (see Phase 4 and the README); `boot/` holds startup code in load order.
- `apps/web/src/styles/` — the page's CSS: `main.css` imports 25 numbered files in cascade order (see Phase 3).
- `legacy/` — the untouched v1.2.0 files (`TetriZZ.html`, `sw.js`, `manifest.json`, icons). Reference for every comparison.
- `packages/core/src/` — the shared rules (see Phase 5); `packages/bot/src/` — the bot evaluators, planners and worker request types (see Phase 6).
- `tests/harness/` — Python + Playwright harness (see "Running"); `tests/bench/` — planner timing (`npm run bench`).
- `tests/golden/` — recordings made from `legacy/TetriZZ.html`:
  - `solo/` four scripted sessions (endless, ultra, sprint, wide; up to 160 pieces, lines cleared, sprint finishes at 40 lines)
  - `vs/` 4-player match (1 idle user + 3 level-10 bots at 5 PPS, ~35 s of game time); `vs-4p-bots.json` is from the Phase 6d build, `vs-4p-bots.v1.2.0.json` from v1.2.0
  - `screens/` 76 screenshots = 19 shots x {desktop 1280x720, phone 390x844} x {dark, light}
  - `perf-baseline-legacy.json` real-time baseline (machine dependent)
  - `parity/core-parity.json` inputs and the answers the v1.2.0 page gave (2,749 cases: collision, spin, rotation and kicks, lock scores, attacks, level tables, seeded generator); replayed by `tests/unit/core-parity.test.ts`
- `tests/fixtures/legacy/` — `profile-full.json` (all 19 localStorage keys, custom options, a finished sprint score, two saved replays), `profile-full.expected.json`, `replays/*.tzzreplay` (gzip JSON, the export format), `replay-sizes.json`.

## Running

Needs python3, `playwright` (+ chromium), `numpy`, `pillow`. In the sandbox: Python Playwright 1.63.0, Chromium 153.

```
python3 tests/harness/verify.py <build.html | dist-dir> [--part solo|vs|screens|fixtures]   # exit 0 = all selected parts pass (also: npm run verify -- <build.html>)
python3 tests/harness/perf_baseline.py <build.html> out.json [thread|worker|both] [1,4]   # wall clock, CPU throttled
python3 tests/harness/check_server_room.py <dist-dir>                              # rooms on the own server against a Playwright-hosted fake (real time)
python3 tests/harness/check_bot_worker.py <build.html>                           # bots keep playing without, with silent or with broken workers
python3 tests/harness/check_perf_overlay.py <build.html>                         # debug overlay and adaptive quality (real time)
python3 tests/harness/check_motion_setting.py <build.html>                       # REDUCE MOTION and ADAPTIVE QUALITY rows (real time)
python3 tests/harness/check_settings_io.py <build.html>                          # handling presets, section RESET, settings file export and import (real time)
python3 tests/harness/check_dialogs.py <build.html>                              # confirm window, toast, replay-list-full confirm, install offer after a finished game (real time)
python3 tests/harness/check_bot_pps.py <build.html>                               # pieces per second bots reach against the PPS asked for (virtual clock)
python3 tests/harness/check_bot_lobby.py <build.html>                             # bot LEVEL / BOT PPS steppers in the lobby: typing, saving, clicking, holding (real time)
python3 tests/harness/check_hidden_tab.py <build.html> [--seconds 10] [--pps 10] [--bots 1]  # bot pace and game clock while the page is hidden, and after (real time)
python3 tests/harness/check_solo_lowfps.py <build.html> [1,4,8]                  # game time per wall second at CPU throttles (also run it on legacy/TetriZZ.html)
python3 tests/harness/record_bot_plans.py                                       # re-record tests/golden/parity/bot-plans.json from legacy (only on purpose)
python3 tests/harness/record_parity.py                                          # re-record tests/golden/parity from legacy/TetriZZ.html (only on purpose)
```

The multi-file build must be given as a directory (`apps/web/dist`): it is served over HTTP because ES modules do not load from `file://`. Full verify takes about 6 minutes on one CPU; the sandbox limits a command to 300 s, so run parts separately there.
Re-record goldens only from `legacy/TetriZZ.html` and only on purpose (exception: the 4-player match golden `vs-4p-bots.json` was re-recorded from the Phase 6d build when bot pacing changed; `vs-4p-bots.v1.2.0.json` is the old one) (`record_solo.py`, `record_vs.py`, `screens.py`, `make_fixtures.py`, then `check_fixtures.py --write`).

## Harness contract (the modular build must provide `window.__h`)

`startSolo(mode)`, `act(name, arg)` with move/rotate/hold/soft/drop, `snap()` (state, mode, score, lines, level, combo, maxCombo, b2b, pieces, hold, cur, px, rot, board hash), `board()`, `shapes()` (piece cell offsets per rotation), `startVs(cfg)`, `vsSnap()`, `async profileSummary()` (options snapshot, mode, scores/replays screen text, replay frame counts), and for the screenshots `showScreen(name)`, `openInstallPop()`, `togglePause()`, `gameOver()`. The modular build installs these from `src/testing/harness-hook.ts`, and only if the harness has already created `window.__h`. The v1.2.0 adapter is `tests/harness/legacy_adapter.js`; the build also needs the same element ids the harness clicks (`saveReplayBtn`, `installPop`, `ovStart` menu screens).

## Determinism recipe (all of it is needed)

- Playwright virtual clock (`page.clock`), started from a **datetime** (a plain number is read as seconds in the Python API), paused, advanced only by `run()`.
- Seeded `Math.random` (mulberry32) installed before the page loads.
- External requests (Google Fonts) answered instantly and empty.
- `tetris_ipop` = far-future ms timestamp (it is a "suppressed until" time; `'1'` does not hide the install popup).
- `tetris_bg=0` for traces: the floating background pieces draw from `Math.random` on real-time CSS-animation timing, which changes the piece sequence between runs. (Phase 5 added `setGameRng`/`setFxRng`, so a later harness can seed the gameplay source directly instead.)
- Screenshots: CSS animations/transitions disabled and `Element.animate` finished immediately from page start (the combo/B2B badges use the Web Animations API, which ignores the virtual clock); particle effects off.
- Use DOM `.click()` for buttons: Playwright's `click()` waits for animation frames and hangs while the virtual clock is paused.
- Screenshot comparison: a pixel differs when any channel differs by more than 4; a shot fails above 0.01% differing pixels. Measured noise between two identical runs: 0.0004%. One masked area: a badge on the phone practice screen (`noise_masks.json`).

## Baselines measured on the v1.2.0 build (sandbox, 1 CPU, software rendering)

- 4-player match, bots asked for 8 PPS, 15 s wall clock: CPU x1 -> median frame 33 ms, bots reach 5.2-5.6 PPS; CPU x4 -> median frame 100 ms (p95 183 ms), bots reach about 2.0-2.3 PPS. This reproduces the lag on the S8+.
- Replay sizes: solo sprint 32 s -> 7.9 KB gzip / 73 KB JSON; 2-player battle 43 s -> 13.9 KB gzip / 135 KB JSON (about 0.25-0.32 KB/s compressed).

## Known gaps in the safety net (be aware before trusting a green run)

- Traces call game functions directly (move/rotate/hold/drop); the keyboard, touch, gamepad and mouse input paths are not covered. Spins and perfect clears are not guaranteed to occur in the scripted sessions.
- Not captured: online lobby screen, LAN screens, board library/capture/board-view overlays, replay playback screens, practice-mode traces.
- Fixture check compares the options snapshot, replay frame counts and the scores/replays screen text; the scores text only shows the default (endless) tab, so the stored sprint score is not displayed in the check. Session resume (`tetris_session`) is not covered.
- Versus traces use virtual time and plan on the page thread (`tetris_botworker=0`), so bots never run out of their per-frame time budget and the worker path is not traced; bot speed under load and the worker path are covered only by `perf_baseline.py` and `check_bot_worker.py`.
- Screenshot goldens depend on this Chromium build and its fonts (Google Fonts are stubbed, so system fallback fonts are used). Re-record on a new Chromium version before comparing.
- `noise_masks.json` also covers the version label (menu-main and install-popup in all variants); update those rectangles if the label moves, and remember the label text changes with every release.
- Replay recording in versus matches is not deterministic across runs even in the Phase 3 build, so it can only be compared by structure (event kinds), not byte for byte.
- The sandbox's own Node is 22.23.4; use the Node 26 install described in the Phase 1 section.

## Working rules carried over from the plan

Small tool outputs, report at the end of each phase with a rough context estimate and a continue-or-new-chat recommendation, full files rather than patches when that costs no more.
