## Phase 11b-4a - comments of the page's practice folder (done)

22 Dec 2026, from `TetriZZ_phase11b3.zip` ("continue"). 11b-4 was split by folder.

- Doc comments on the 85 undocumented exports of `apps/web/src/practice` and a purpose comment on its 3 files without one. The folder is in the `documented` list of `tests/unit/comments.test.ts`.
- Written from names, declarations and the start of each body; longer functions were **not** verified line by line.
- **11b-4b (next):** `versus` (85 exports, 4 files without a purpose comment). **11b-4c:** `ui` (147 exports, 7 such files).

### Checked here

- Node 26.15.1 (newest of the 26 line on npm, looked up live). Prettier, ESLint (0 errors, 77 warnings as before), type check.
- `vitest run`: 1208 pass, 37 skipped; the two Redis suites fail to load (not installed here).
- `build:all`: both pages byte for byte identical to the 11b-3 source, so the browser harness was not run.
