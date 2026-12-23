# TetriZZ refactor — phase 11b-2a

## Phase 11b-2a - comments of the page's engine, bot, render and input (done)

21 Dec 2026, from `TetriZZ_phase11b1.zip` ("continue"). 11b-2 was split in two to keep each step small.

- TSDoc on the 92 undocumented exports of `apps/web/src/{engine,bot,render,input}` and a purpose comment on the 8 files that had none. The four folders are in the `documented` list of `tests/unit/comments.test.ts`.
- The comments were written from the declarations and the start of each body, **not** verified line by line.
- **11b-2b (next):** `core` (79 exports), `game` (43), `boot` (25 files without a purpose comment), `main.ts`, `testing`.

### Checked here

- Node 26.15.1. Prettier, ESLint (0 errors, 77 warnings as before), type check.
- `vitest run`: 1208 pass, 37 skipped; the two Redis suites report no suite (not installed here).
- `build:all`: both pages byte for byte identical to the 11b-1 source, so the browser harness was not run.

### Open question for the owner

TSDoc on every export (the plan's rule, still in force), or a lighter rule: a purpose comment on every file and TSDoc only where name and type do not say enough.
