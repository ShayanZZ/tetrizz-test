# TetriZZ progress log, archive: Phases 1 to 7d-2

> Moved here word for word from `docs/PROGRESS.md` on 14 Dec 2026 so that the live file stays short. Sections are newest first. Find one with `grep -n "^## Phase" docs/archive/PROGRESS-phases-1-7.md`, then read it with `sed -n`. Do not read the whole file.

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
