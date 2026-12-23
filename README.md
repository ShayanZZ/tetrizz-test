# TetriZZ

A Tetris game for the browser, in the style of the competitive online games: solo modes (Endless,
Ultra, Sprint, 4-Wide), Practice with a library of saved boards, bots, local and online versus with
rooms, replays, handling presets, keyboard, touch and game controller input, and English and Persian.
It installs as an app and plays offline after the first load.

Online rooms run on Supabase or MQTT, or on the project's own room server (`apps/server`), which
you can host on a small VPS with Docker Compose or on Kubernetes. `docs/DEPLOYMENT.md` lists every
way to publish the page and the server.

## Requirements

- Node.js 26 (LTS); `.nvmrc` pins it, anything from 22.13 upward works.
- For the regression harness: Python 3, `pip install -r tests/harness/requirements.txt`, then
  `python -m playwright install chromium`.

## Commands

| Command                                                               | What it does                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------- |
| `npm install`                                                         | Installs every workspace.                                     |
| `npm run dev`                                                         | Starts the Vite dev server for the web app.                   |
| `npm run build`                                                       | Multi-file site in `apps/web/dist/`.                          |
| `npm run build:single`                                                | One self-contained file, `apps/web/dist-single/TetriZZ.html`. |
| `npm run build:all`                                                   | Both builds.                                                  |
| `npm test`                                                            | Unit tests (Vitest).                                          |
| `npm run lint`                                                        | ESLint, including the package dependency-direction rules.     |
| `npm run typecheck`                                                   | TypeScript in every workspace.                                |
| `npm run build -w @tetrizz/server`                                    | The server as one file, `apps/server/dist/index.js`.          |
| `npm start -w @tetrizz/server`                                        | Runs the built server (settings in `docs/SERVER.md`).         |
| `npm run format`                                                      | Prettier.                                                     |
| `npm run verify -- <build.html> [--part solo\|vs\|screens\|fixtures]` | Compares a build with the v1.2.0 recordings.                  |

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request (a newer push to a
pull request cancels the older run; runs on `main` always finish). `check` formats, lints,
type-checks, tests and builds; the browser harness then runs as parallel `regression-*` jobs, each
on the builds that `check` made; `lint-shell` runs ShellCheck on every shell script; `deploy-files`
and `deploy-stack` check the VPS stack and start it for real; `chart` checks the Helm chart and
`kubernetes` installs it on a kind cluster (two Kubernetes versions) and updates, rolls back, kills a
pod, backs up and restores. `ci-result` is the one result of all
of them (everything but the informational screenshot comparison): require that job in a branch rule
(Settings, Branches). `tests/harness/check_ci_coverage.py` fails the run when a check, or one part
of a split check, is in no job, so when you add a check put it in a job of `ci.yml` and in the list
at the top of that script.

Two checks can run in parts, which is how CI splits them:
`python tests/harness/check_i18n.py <TetriZZ.html> --part table --part runtime` (the parts are the
keys of `PARTS` at the end of the file) and
`python tests/harness/check_persian.py <TetriZZ.html> --only desktop|phone|rest`.

Every GitHub Action is pinned to a commit, with its version in a comment, so a moved tag cannot change
what CI runs; `tests/harness/check_deploy.py` fails on one that is not. On a push to `main` the last
job of `ci.yml`, `deploy-pages`, publishes the site, and only after `ci-result` is green, so a commit
that failed CI is never put on GitHub Pages (`pages.yml` holds its steps and can also be run by hand).

Dependencies are updated in three ways. Security updates come from GitHub: turn on Dependabot alerts
and Dependabot security updates (Settings, Advanced Security), and a pull request opens as soon as a
vulnerable package, action or image has a fix. Versions of npm packages, pip packages and container
images are updated by hand once per phase, looking up the latest stable versions first (Node: the
latest LTS), because each bot pull request would run the whole CI and a formatter or image bump is a
change to review. Only the GitHub Actions, which are pinned to a commit and so never move on their own,
get a monthly pull request from Dependabot (`.github/dependabot.yml`). The Node release in `.nvmrc`
and `VALKEY_VERSION` in `ci.yml` are bumped by hand too.

## Deploying

The repository holds no server address or key. Online play takes its settings from build
environment variables; `docs/DEPLOYMENT.md` explains them and how to set up GitHub Pages, Vercel,
Cloudflare Pages and a server of your own (`docs/DOCKER.md` is the VPS guide, `docs/KUBERNETES.md` the Kubernetes one).

## Layout

```
apps/web/         browser app (Vite); CSS in src/styles/, numbered in cascade order;
                  script in src/ (see below)
apps/server/      the own server (Fastify + WebSocket around the room model in packages/protocol); see docs/SERVER.md
packages/core/    pure game logic; imports nothing
packages/bot/     bot AI; imports only core
packages/protocol/ network message types, PROTOCOL_VERSION, the Transport interface and an in-memory transport
deploy/           everything that runs or ships the app (see deploy/README.md): compose/ (the Docker Compose
                  add-on files and env.example), helm/ (the Kubernetes chart), the Caddy, Prometheus, Grafana,
                  Loki, Alloy, Alertmanager, PostgreSQL and Cloudflare files
scripts/          backup, restore and health-check scripts of the VPS stack
legacy/           the untouched v1.2.0 files, used as the reference
tests/            unit tests, regression harness, recordings, fixtures, benchmarks
docs/             PLAN.md (the refactor plan), PROGRESS.md (status log; finished phases in archive/), DEPLOYMENT.md, DOCKER.md, KUBERNETES.md, SERVER.md,
                  PRIVACY.md (for operators), TRANSLATING.md (adding a language)
```

The root holds only what a tool looks for there: `package.json`, `package-lock.json`,
`tsconfig.base.json`, `eslint.config.js`, `vitest.config.ts`, the dot-files (`.editorconfig`,
`.prettierrc.json`, `.nvmrc`, `.gitignore`, `.dockerignore`, `.env.example`, `.github/`), `vercel.json`
(Vercel reads it from the root), `Dockerfile` and `compose.yaml` (`docker build .` and `docker compose up`
find them without options, and the image build needs the whole repository as its context), and
`README.md`, `LICENSE` and `CHANGELOG.md`. Everything else is in a folder.

The root `package.json` is the single source of the app version.

The stylesheets in `apps/web/src/styles/` are imported by `main.css` in file-number order. Later
files override earlier ones where selectors have equal specificity, so keep the order when moving
or adding rules.

## Script modules

`apps/web/src/main.ts` imports every module once and nothing else. Folders: `core/` (config, event
bus, logger, storage, escape helper, version), `engine/`, `render/`, `game/`, `input/`, `ui/`,
`practice/`, `versus/`, `bot/`, `net/`, `replay/`, `boot/` and `testing/`.

- Mutable state lives in per-module state objects (`game`, `configState`, `versusLobbyState`, ...).
  Other modules read and write properties on them; imported bindings cannot be reassigned.
- Modules define functions and constants and run nothing when loaded. Everything that used to run
  while the page loaded is in `boot/NN-*.ts`, and `main.ts` imports those files in numeric order.
  Keep that order when adding startup code.
- `core/events.ts`, `core/logger.ts`, `core/storage.ts`, `core/escape.ts` and `core/version.ts` are
  fully type-checked. The other modules carry a `@ts-nocheck` header and are converted file by file.
- Browser storage goes through `core/storage.ts`; a change to stored data needs a numbered migration
  there. Text from players, imported files or the network that reaches `innerHTML` must go through
  `escapeHtml`.
- Game rules live in `packages/core` as pure functions that take the board size (`Dims`) as an
  argument. `engine/engine.ts` adapts them to the live board size (`dims` in `core/config.ts`), so
  the solo game, the versus stations and the bots all use one implementation. Change a rule in
  core, and `tests/unit/core-parity.test.ts` shows whether it still agrees with v1.2.0.
- Randomness and time go through `core/random.ts` (`gameRandom` for play, `fxRandom` for looks and
  ids) and `core/clock.ts` (`clock.now()`, `clock.wall()`); do not call `Math.random()`,
  `performance.now()` or `Date.now()` directly. Tests replace them with `setGameRng`, `setFxRng`
  and `setClock`.
- One exception to "modules run nothing when loaded": `bot/bot-10wide.ts` and `bot/bot-4wide.ts` call
  `createBotOps(...)` once at load. It only builds functions and reads no state, and the function it
  calls is hoisted, so load order cannot break it.
- `testing/harness-hook.ts` exposes internals for the regression harness only when the harness has
  created `window.__h`.
- ES modules do not load from `file://`: open `dist/` through a web server. The harness serves it
  itself when given the directory. `dist-single/TetriZZ.html` still opens from disk.

## Contributing and licence

`.github/CONTRIBUTING.md` says how to set up, what a change has to pass and the code rules; security
problems go through `.github/SECURITY.md`. The project has no open-source licence yet: `LICENSE` is a
placeholder until one is chosen, so pull requests are merged once it is in place.
