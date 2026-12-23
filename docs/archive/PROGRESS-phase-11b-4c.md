## Phase 11b-4c - comments of the page's ui folder (done, 11b complete)

22 Dec 2026, from `TetriZZ_phase11b4b.zip` ("continue").

- Doc comments on the 147 undocumented exports of `apps/web/src/ui` and a purpose comment on its 7 files without one. The folder is in the `documented` list of `tests/unit/comments.test.ts`. Every folder of `apps/web/src` with script is now on that list.
- Written from the code; the longest functions (`wireUI`, `swipeMove`, `openValueEditor`, `fitAllStats`, `paintFlatComponent`) were read only in part.
- Noticed, not changed (v1.2.0 does the same): `layoutSoon` keeps only the request due latest, so calls such as `layoutSoon(80); layoutSoon(350); layoutSoon(700)` run one layout, at 700 ms.
- **Next: 11c** (CSS tokens).

### Checked here

- Node 26.15.1. Prettier, ESLint (0 errors, 77 warnings as before), type check.
- `vitest run`: 1208 pass, 37 skipped; the two Redis suites fail to load (not installed here).
- `build:all`: both pages byte for byte identical to the 11b-4b source, so the browser harness was not run.
