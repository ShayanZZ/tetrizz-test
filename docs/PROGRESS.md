# TetriZZ refactor — progress log

> **Reading tip:** read this file whole (it is kept under 20 KB). Only the latest finished phase is in full; every older phase is in `docs/archive/` (see its README): look there only for a decision you need, with `grep`, never by printing a whole file. **At the end of a phase, move the previous phase's section into the archive and keep the Status block short** (the owner asked for this on 14 Dec 2026; a test fails above 60 KB).

## Music and menu sounds (29 Dec 2026, trial)

- `audio/`: `compose.ts` (most genres), `ambient.ts`, `rock.ts`, `synth.ts`, `music.ts` (player, Settings picker). MuseScore General samples, MIT.
- Next: owner feedback by ear; add the MIT notice to in-game credits; re-record goldens.

## Online lobby (29 Dec 2026)

- Names are no longer uppercased (lobby, relay, LAN, room server).
- The password row uses the `.reveal` collapse (not `.mp-rules`, which the lobby toggles itself).

## Licence and Continue button (29 Dec 2026)

- Licence: GPL-3.0-only (LICENSE, package.json, README, CONTRIBUTING). GPL does not cover hosted-only server changes; AGPL would.
- Main menu Continue button now has the card grid's width.

## README and launch check (29 Dec 2026)

- README rewritten (screenshots in `docs/images/`); Vercel and Cloudflare guide steps added.
- Open before launch: the repo has no Supabase table and RLS setup SQL.

## CI fix (29 Dec 2026, version still 1.0.0)

- GitHub `check` and Helm chart jobs failed: Prettier on three files, stale config checksums in the Kustomize base (`npm run kustomize:render`). Also fixed: missing doc comments in `drop-trail.ts`, `!important` budget (face-to-face rule no longer uses it; `botsOnly` touch rule must, `lobby.ts` sets `display` inline), replay text check now expects the saved button's `filter`.
- All 76 screenshot goldens re-recorded **from the current build** (an exception to the legacy-only rule: Angle Cut changed every screen). Only desktop-dark and phone-light were looked at.
- Before pushing: run `npm run format:check`, `npm run lint`, `npm test`, and the browser harness. Still to do: try on the S8+.

## Angle Cut fixes (26 Dec 2026, two rounds, version still 1.0.0)

- Only large layouts are cut (rounded cut points); small controls are plain rounded buttons. Ring polygon in `34-angle-cut.css` must match the shape.
- Top lines only in game (panels, touch and practice buttons), in the player's colour (`--pc`, `tintTouchBars`); thinner on small boards. Solo is `--accent-blue`. Selected state is a fill with no line.
- `ui/slide-select.ts`: the highlight slides within pick-one groups (add a group's class to `GROUPS`) and keyboard focus survives a rebuilt button.
- `body.booting` hides the game until `main.ts` finishes. Background pieces run between `body::before` and overlay content.
- Phone: two bots use the split view. The board light starts 2px under the canvas (it can be a fraction smaller than its box).
- New option BOARD FLASH (`tetris_boardflash`, 0 to 100, default 60); combo beat softened.

## Angle Cut look (24 Dec 2026)

- New `styles/34-angle-cut.css`: cut corners on menu buttons and panels, blue/red Single/Multi slabs with the original icons. Piece style and defaults unchanged.
- New `render/board-light.ts`: a light behind each board in the player's colour (`--acchi`) that pulses on clears (stronger for Tetris, spin, perfect clear, combo). Off at quality tier 2+; no scaling with Reduce Motion.
- Now on all screens; keyboard highlight follows the cut shape. The board light is the wrapper `::after` (moves with the board): one flash per clear, capped combo beat, nothing for no-line spins, dark for lost boards. Preset chips animate in Options.
- Cut now covers every button, chip, card and popup (`border-width: 0` keeps the focus ring even). Combo beats follow the clear flash; each light keeps its player's hue (only dark colours are lifted).
- Goldens and harness: done 29 Dec (see above).

## Status

- **24 Dec 2026:** the owner set the public version to **1.0.0** (was 1.2.0 internally); the first tag is `v1.0.0`. The menu logo has the new angled-cut lettering in the old blue; ZZ, launch animation and app icon are as before (the owner rejected a zoom intro and a larger Z).

Finished phases, by era (the detail of each is in `docs/archive/`, see its README):

| Phases              | What was done                                                                                     | Archive                                              |
| ------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 0 to 6e             | Safety net, monorepo and build, formatting, CSS and script split, shared rules, performance, bots | `PROGRESS-phases-1-7.md`                             |
| 7a to 7d-2          | Network settings out of the source, protocol package, Transport interfaces                        | `PROGRESS-phases-1-7.md`                             |
| 8a to 8f            | Own server, database layer, API, metrics, VPS stack, telemetry, dashboards, rooms                 | `PROGRESS-phases-8a-8f.md`                           |
| 9a to 10e-4g        | Offline site, update flow, presets, accessibility, string table, Persian                          | `PROGRESS-phases-9-10.md`                            |
| 8g-1 to 8g-4a       | Kubernetes: room directory, Valkey, failover, cluster Compose, images, chart skeleton             | `PROGRESS-phase-8g-1-to-4.md`                        |
| 8g-5                | Page workload, routes, network policies, autoscaling, TLS                                         | `PROGRESS-phase-8g-5.md`                             |
| 8g-6a, 8g-6b        | CloudNativePG Cluster; in-chart Valkey                                                            | `PROGRESS-phase-8g-6a.md`, `PROGRESS-phase-8g-6b.md` |
| 8g-6c-1             | SQLite lite mode, backup CronJob, restore script                                                  | `PROGRESS-phase-8g-6c1.md`                           |
| 8g-6c-2             | PostgreSQL backups and restore (Barman Cloud)                                                     | `PROGRESS-phase-8g-6c2.md`                           |
| 8g-7                | Monitoring in the chart                                                                           | `PROGRESS-phase-8g-7.md`                             |
| 8g-8a and two fixes | Kustomize, Argo CD, Flux, Garage; gravity increase, pause menu with a pad, option ranges          | `PROGRESS-phase-8g-8a.md`                            |
| 8g-8b and a fix     | Kind job in CI, chart publishing, the wait for the database at start                              | `PROGRESS-phase-8g-8b.md`                            |
| 8g-8c               | The Kubernetes guide, `docs/KUBERNETES.md`                                                        | `PROGRESS-phase-8g-8c.md`                            |
| 11a                 | Contributor documents                                                                             | `PROGRESS-phase-11a.md`                              |
| 11b-1               | Comments of the packages and the server                                                           | `PROGRESS-phase-11b-1.md`                            |
| 11b-2a              | Comments of the engine, bot, render and input                                                     | `PROGRESS-phase-11b-2a.md`                           |
| 11b-2b              | Comments of core, game, boot and testing                                                          | `PROGRESS-phase-11b-2b.md`                           |
| 11b-3               | Comments of net, telemetry, replay and i18n                                                       | `PROGRESS-phase-11b-3.md`                            |
| 11b-4a              | Comments of the practice folder                                                                   | `PROGRESS-phase-11b-4a.md`                           |
| 11b-4b              | Comments of the versus folder                                                                     | `PROGRESS-phase-11b-4b.md`                           |
| 11b-4c              | Comments of the ui folder                                                                         | `PROGRESS-phase-11b-4c.md`                           |
| 11c, 11d            | CSS tokens; `!important` cleanup                                                                  | `PROGRESS-phase-11c.md`, `PROGRESS-phase-11d.md`     |

The Status bullets of every phase, as they were, are in `PROGRESS-status-history.md`.

- **Phases 11c, 11d and 12 (final verification): done.** The plan is complete. Still open for the owner: the licence (the plan mentions GPL-3.0; not chosen), turning on private vulnerability reporting (Settings, Advanced Security) so the link in `SECURITY.md` works, the first release tag (must equal the version in `package.json`, 1.0.0), and the two items of 8g left on purpose (the Prometheus Operator part of the kind job, the GitOps examples from the OCI chart). Plan: `docs/PLAN.md` 8 and 13.1.
- Plan: `docs/PLAN.md` (unchanged; the corrections below supersede it where they differ).

## Phase 12 - full verification and delivery (done, 23 Dec 2026)

- Passed: typecheck, lint (0 errors, 77 warnings), format, build, unit and server tests (1296 passed, 37 skipped, with `redis-server` installed), `verify.py` fixtures, solo and 4-player traces (multi-file and single file), every other `regression-*` harness check, the 14 string-table parts and the front door (with Caddy). `npm audit`: 0 vulnerabilities before the lockfile update; not rerun after it.
- `package-lock.json` updated within the ranges; the built single file is byte-identical with the old and the new lockfile. `fa.ts` reformatted by the newer Prettier. Pinned client libraries and fonts were not changed.
- Sizes: `TetriZZ.html` 1,467,280 bytes; `apps/web/dist` about 2.2 MB on disk.
- Informational screenshot comparison: 30 of 76 differ here (same build as the uploaded zip). Options has new sections (seen). Gameplay shots show another piece order; the goldens come from the legacy page, which draws one more random number at load, but adding that draw back did not make them match, so the cause is **not established**. Re-record the goldens or find the cause before trusting that job.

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

- 2026-12-26: added Angle cut shape, Outline and Brick stud finishes (whole-group painting, drawsWhole) and a hard drop trail (render/drop-trail.ts).
