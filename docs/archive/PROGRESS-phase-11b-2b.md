# TetriZZ refactor — phase 11b-2b

## Phase 11b-2b - comments of the page's core, game, boot and testing (done)

21 Dec 2026, from `TetriZZ_phase11b2a.zip` ("continue").

- TSDoc on the undocumented exports of `apps/web/src/{core,game}`, a purpose comment on the files of `core`, `game` and `boot` that had none, and on `main.ts`. `core`, `game`, `boot` and `testing` are in the `documented` list of `tests/unit/comments.test.ts`. `main.ts` is outside it (the list holds folders).
- The open question of 11b-2a is settled: the plan's rule stands (TSDoc on every export).
- Written from the code, mostly from declarations and the first lines of each body; longer functions were **not** verified line by line.
- **11b-3 (next):** the next part of the page's folders (`ui`, `versus`, `net`, `practice`, `replay`, `telemetry`, `i18n` are left, for 11b-3 and 11b-4).

### Checked here

- Node 26.15.1. Prettier, ESLint (0 errors, 77 warnings as before), type check.
- `vitest run`: 1208 pass, 37 skipped; the two Redis suites report no suite (not installed here).
- `build:all`: both pages byte for byte identical to the 11b-2a source, so the browser harness was not run.
