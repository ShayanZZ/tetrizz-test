## Phase 11b-3 - comments of the page's net, telemetry, replay and i18n (done)

22 Dec 2026, from `TetriZZ_phase11b2b.zip` ("continue").

- TSDoc on the 192 undocumented exports of `apps/web/src/{net,telemetry,replay,i18n}` and a purpose comment on the 12 files that had none. The four folders are in the `documented` list of `tests/unit/comments.test.ts`.
- Written from names, declarations and the start of most bodies; longer functions were **not** verified line by line.
- `Dockerfile`: Node 26.15.0 to 26.15.1 (CVE-2026-143945, a critical fault in `JSON.parse` of the 26 line; the server parses what pages send). Whether the image tag exists is for the `deploy-stack` CI job to confirm.
- **11b-4 (next):** `ui`, `versus`, `practice` (317 exports, 14 files without a purpose comment). Split it if it is too much for one chat.

### Seen, not changed

- `loadScriptWithSri` (`net/relay.ts`) keeps a failed load in its cache, so the single-file build cannot load MQTT or Supabase after one failed try until the page is reloaded. The multi-file build does not go this way.

### Checked here

- Node 26.15.1. Prettier, ESLint (0 errors, 77 warnings as before), type check.
- `vitest run`: 1208 pass, 37 skipped; the two Redis suites report no suite (not installed here).
- `build:all`: both pages byte for byte identical to the 11b-2b source, so the browser harness was not run.
