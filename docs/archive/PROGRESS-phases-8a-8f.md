# TetriZZ progress log, archive: Phases 8a to 8f

> Moved here word for word from `docs/PROGRESS.md` on 14 Dec 2026 so that the live file stays short. Sections are newest first. Find one with `grep -n "^## Phase" docs/archive/PROGRESS-phases-8a-8f.md`, then read it with `sed -n`. Do not read the whole file.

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
