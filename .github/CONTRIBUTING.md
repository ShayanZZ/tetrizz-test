# Contributing to TetriZZ

Thank you for wanting to help. This page says how to set the project up, what a change has to
pass, and the rules that keep the code easy to read. The layout of the repository and of the page's
script modules is in the [README](../README.md); this page does not repeat it.

## Before you start

- **Licence.** The project has no open-source licence yet (see [LICENSE](../LICENSE)). The licence
  decides under which terms your code can be used and shared, so please open an issue and talk
  about a larger change first; pull requests are merged once a licence is in place.
- **Bugs and ideas.** Open an issue with one of the templates. For a bug, say what you did, what you
  expected and what happened, with the browser and device. For an idea, say what problem it solves.
- **Security problems** go through [SECURITY.md](SECURITY.md), not a public issue.

## Setting up

You need Node.js 26 (`.nvmrc` pins it; 22.13 or newer works). For the browser checks you also need
Python 3 and Chromium, see the README.

```
npm ci
npm run dev          # the page, with live reload
npm run build:all    # the multi-file site and the single file TetriZZ.html
```

## What a change has to pass

Run these before you open a pull request; CI runs the same and more on every pull request, and
`ci-result` is the one result to look at.

```
npm run format       # Prettier writes the files; CI only checks them
npm run lint
npm run typecheck
npm test
```

A change to the page's behaviour or looks also needs the browser harness
(`npm run verify -- apps/web/dist`, the parts and their requirements are in the README and in
`docs/PROGRESS.md`). The screenshot comparison depends on the Chromium build and its fonts, so it is
informational in CI: read a red result, do not just trust a green one.

A change to the server (`apps/server`) also needs the server tests and, when it touches the database,
a real PostgreSQL (`docs/SERVER.md`). A change to the Helm chart, the Compose files or the CI is
checked by the `chart`, `deploy-files`, `deploy-stack` and `kubernetes` jobs.

## How the code is written

- **Small, focused pull requests**, each with a description that says what changed and why, and a line
  in `CHANGELOG.md` under "Unreleased" when a player or an operator can notice the change.
- **Tests go with the change.** A fix starts as a test that fails. When you add a check to the
  harness, put it in a job of `ci.yml` and in the list at the top of
  `tests/harness/check_ci_coverage.py`; that script fails the run when a check is in no job.
- **Comments say why.** Every file starts with what it is for, exports carry TSDoc, and a note
  explains anything not obvious from the code. Comments describe the code as it is: they never
  mention an earlier version, a past fix or a conversation.
  `tests/unit/comments.test.ts` checks part of this.
- **Shared rules live in `packages/core`** as pure functions. Randomness and time go through
  `core/random.ts` and `core/clock.ts`, never `Math.random()`, `performance.now()` or `Date.now()`.
- **Browser storage goes through `core/storage.ts`.** A change to stored data needs a numbered
  migration there.
- **Text from players, files or the network** that reaches `innerHTML` goes through `escapeHtml`.
- **Every word a player reads is in the string table** (`apps/web/src/i18n/locales/`). To add a
  language, follow [docs/TRANSLATING.md](../docs/TRANSLATING.md).
- **Modules run nothing when loaded.** Start-up code lives in `apps/web/src/boot/`, in file-number
  order.
- **CSS keeps its cascade order.** The files in `apps/web/src/styles/` are imported in number order;
  keep it when you move or add a rule.

## Dependencies and CI

- Do not send version bumps of npm packages, pip packages or container images: they are updated by
  hand once per release cycle, from the latest stable versions. Fixes for a known vulnerability are
  welcome at any time.
- Every GitHub Action is pinned to a commit with its version in a comment, and
  `tests/harness/check_deploy.py` fails on one that is not.
- The repository holds no server address, key or password. Settings come from build environment
  variables ([docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md)).
