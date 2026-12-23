# TetriZZ progress, archived: Phase 11a

## Phase 11a - contributor documents (done)

21 Dec 2026, from `TetriZZ_phase8g8c.zip` (the owner said the build went successful and "continue from progress file", then "Continue"). Phase 11 of the plan is large, so I split it (my decision, the owner can overrule): 11a documents for contributors, 11b comments, 11c CSS tokens, 11d the `!important` cleanup. Nothing the page, the server or the chart does changed.

### What changed

- **`.github/CONTRIBUTING.md`**: the licence situation, how to report a bug or an idea, setting up (`npm ci`, `dev`, `build:all`), what a change has to pass (`format`, `lint`, `typecheck`, `test`, the browser harness for the page, the server and chart jobs), and the code rules in one list (comments say why, shared rules in `packages/core`, time and randomness through `core/clock.ts` and `core/random.ts`, storage migrations, `escapeHtml`, the string table, no work at load, CSS cascade order, no version-bump pull requests, pinned Actions). It links to the README for the layout and does not repeat it.
- **`.github/SECURITY.md`** (private reporting through GitHub, what is covered, a pointer to `docs/PRIVACY.md`), **`.github/PULL_REQUEST_TEMPLATE.md`**, **`.github/ISSUE_TEMPLATE/bug_report.yml`**, **`feature_request.yml`** and **`config.yml`** (blank issues off).
- **README**: the introduction said the repository "only adds a version label" and was out of date; it now says what the game and the server are. A closing section points to the two files and says the licence is a placeholder.
- **`LICENSE`**: still "all rights reserved", but it no longer says the repository is private.
- **`tests/unit/docs-links.test.ts`** (14 tests): every relative link of the README, `deploy/README.md`, the `.github` files and the guides in `docs/` (not the plan, this log or the archive) reaches an existing file; every `npm run` script named in the contributor guide exists; the README names the guide in `.github`.
- **Housekeeping**: Phase 8g-8b and the fix after it, then Phase 8g-8c, moved word for word to `docs/archive/PROGRESS-phase-8g-8b.md` and `PROGRESS-phase-8g-8c.md`, their Status bullets and the old Status table to `PROGRESS-status-history.md`, and the Status table was made terse; this file went from 45 KB to about 18 KB (the owner asked for a shorter handoff on 21 Dec 2026). `CHANGELOG.md` and the plan's row 11.

### Decisions (mine; the owner can overrule)

- **The community files are in `.github/`, not in the root.** GitHub finds them there, and the owner asked on 4a for a root with only what a tool needs. The README's list of root files stays true.
- **No `CODE_OF_CONDUCT.md`**: it needs a contact address to be more than a title, and the repository holds none. **No licence chosen**: it is a legal choice and the plan leaves it open; the contributor guide says pull requests are merged once a licence is in place.
- **No hard-coded repository address in the issue config**: a link to the test repository would have been wrong in the real one.

### Checked here

- Node 26.15.1 (the newest 26.x on npm, looked up live; 26 is the LTS line), `npm ci`. The two YAML issue forms parse. Prettier, ESLint, typecheck, the whole unit suite and both builds: see the end of this section.
- Three deliberate breaks of the new test (a link to a file that does not exist, an npm script that does not exist, the guide moved out of `.github`) were all caught; the files were restored from backups.

### Not done, not tried

- The issue forms were not rendered by GitHub (no way to try that here); they follow the documented schema (`name`, `description`, `body` with `textarea`, `dropdown` and `input`).
- The README's other sections were not rewritten; the comment pass (11b) is next.
