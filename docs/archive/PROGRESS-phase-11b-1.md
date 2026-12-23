# TetriZZ progress log archive: phase 11b-1

## Phase 11b-1 - comments of the shared packages and the server (done)

21 Dec 2026, from `TetriZZ_phase11a.zip` ("continue from progress file", then "Continue"). Phase 11b is about 1.6 MB of source, more than one chat can read, so it is split (my decision, the owner can overrule):

| Part  | Folders                                                                                          | Size   | Exports without TSDoc | State |
| ----- | ------------------------------------------------------------------------------------------------ | ------ | --------------------- | ----- |
| 11b-1 | `packages/*/src`, `apps/server/src`; phase and history wording everywhere                        | 390 kB | 0 (were about 175)    | done  |
| 11b-2 | `apps/web/src`: `boot`, `core`, `engine`, `game`, `render`, `input`, `bot`, `main.ts`, `testing` | 340 kB | 214                   | next  |
| 11b-3 | `apps/web/src`: `net`, `telemetry`                                                               | 320 kB | 161                   |       |
| 11b-4 | `apps/web/src`: `ui`, `versus`, `practice`, `replay`, `i18n` (likely two chats)                  | 650 kB | 348                   |       |

### What changed

- TSDoc on every export and a purpose comment on every file of the four folders of 11b-1. Existing comments there were checked by search for history, plan and future wording, **not** re-verified line by line against the code.
- Corrected: the `T_FRONT` note of `bitboard.ts` (bot coordinates have y **up**), the `backplane.ts` header (the Redis backplane exists), the `levels.ts` comment that covered two constants with one line.
- Phase numbers removed from the comments and docstrings of tests, the harness, `run.sh` and `harness-hook.ts`; history wording removed from six files of `apps/web/src` and from `connect-retry.ts`. One printed line of `check_i18n.py` lost its phase note.
- New `tests/unit/comments.test.ts`: no comment names a numbered phase; in the folders of its `documented` list every file is introduced and every export documented. **Add each web folder to that list when it is finished.**

### Checked here

- Node 26.15.1 (looked up live). Prettier, ESLint (0 errors, the same 77 warnings as before), type check.
- `build:all`: multi-file and single-file page **byte for byte identical** to the 11a build, so the browser harness was not run. Server bundle identical after stripping comments.
- `vitest run`: 1208 pass, 37 skipped (PostgreSQL); `cluster-redis.test.ts` and `server-cluster.test.ts` report no suite because neither Redis nor Valkey is installed here (CI runs them).
- The new test was broken three ways on purpose (phase number, missing file comment, missing TSDoc); all caught, files restored.

### Open question for the owner

TSDoc on all 723 remaining exports of the page is stricter than usual for application code: professional projects usually require it for shared packages and public APIs (done), and elsewhere only where name and type do not say enough. A lighter rule (a purpose comment on every file, TSDoc where it adds something) would take about one to two chats instead of three to four. **Until the owner chooses, the plan's rule (every export) stands.**
