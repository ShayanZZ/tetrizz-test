<div align="center">

# TetriZZ

**A fast, competitive-style Tetris game for the browser: solo, bots, local and online versus.**

[![CI](https://github.com/shayanzz/tetrizz/actions/workflows/ci.yml/badge.svg)](https://github.com/shayanzz/tetrizz/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.0.0-2f4fa8)
[![Licence](https://img.shields.io/badge/licence-GPL--3.0-blue)](LICENSE)
![Node](https://img.shields.io/badge/node-26%20LTS-3c873a)

<img src="docs/images/versus.png" alt="A versus match between two boards" width="820">

</div>

## Features

- **Solo modes:** Endless, Ultra (2 minutes), Sprint (40 lines) and 4 Wide.
- **Practice:** custom board size and garbage, a board editor, undo and redo, and a library of saved boards with fumen import.
- **Versus:** play bots or friends on one device, over your local network, or online in rooms.
- **Replays:** save a game, load it and watch it again.
- **Your controls:** keyboard, mouse, touch, swipe and game controller, with adjustable DAS, ARR and SDF.
- **Installable and offline:** it installs as an app, and solo play works with no network after the first visit.
- **Two languages:** English and Persian, with a right-to-left layout.

<div align="center">
<img src="docs/images/menu.png" alt="The main menu" width="640">
</div>

## Quick start

You need [Node.js](https://nodejs.org/) 26 LTS (22.13 or newer works) and Git.

```bash
git clone https://github.com/shayanzz/tetrizz.git
cd tetrizz
npm ci
npm run dev
```

Open the address that Vite prints. No configuration is needed.

## Commands

| Command                            | What it does                                                          |
| ---------------------------------- | --------------------------------------------------------------------- |
| `npm run dev`                      | Development server                                                    |
| `npm run build`                    | Production site in `apps/web/dist/`                                   |
| `npm run build:single`             | One HTML file, `apps/web/dist-single/TetriZZ.html`, for quick testing |
| `npm run build:all`                | Both builds                                                           |
| `npm test`                         | Unit and server tests                                                 |
| `npm run lint`                     | ESLint                                                                |
| `npm run typecheck`                | TypeScript in every workspace                                         |
| `npm run format:check`             | Prettier                                                              |
| `npm run build -w @tetrizz/server` | Build the room server                                                 |
| `npm start -w @tetrizz/server`     | Run the built room server                                             |

The browser checks also need Python 3:

```bash
pip install -r tests/harness/requirements.txt
python -m playwright install chromium
```

## Online play

Online rooms work out of the box over public MQTT relays. You can also use your own backend. All settings are optional environment variables of the **build**:

| Variable               | Purpose                                                     |
| ---------------------- | ----------------------------------------------------------- |
| `TETRIZZ_SUPABASE_URL` | Your Supabase project address                               |
| `TETRIZZ_SUPABASE_KEY` | Its **publishable** key, never a secret or service-role key |
| `TETRIZZ_SERVER_URL`   | Your own TetriZZ room server                                |
| `TETRIZZ_MQTT_BROKERS` | Replacement relay addresses, or `off`                       |

These values are written into the built page, so visitors can read them. For local development, copy `.env.example` to `.env.local`.

## Deployment

| Target           | Guide                                             |
| ---------------- | ------------------------------------------------- |
| GitHub Pages     | [Deployment guide](docs/DEPLOYMENT.md)            |
| Vercel           | [Deployment guide](docs/DEPLOYMENT.md)            |
| Cloudflare Pages | [Deployment guide](docs/DEPLOYMENT.md)            |
| VPS with Docker  | [Docker guide](docs/DOCKER.md)                    |
| Kubernetes       | `docs/KUBERNETES.md` ([open](docs/KUBERNETES.md)) |

More: [room server](docs/SERVER.md) · [privacy notes for operators](docs/PRIVACY.md) · [adding a language](docs/TRANSLATING.md) · [changelog](CHANGELOG.md)

## Project layout

```
apps/web/            browser app (TypeScript, Vite); styles in src/styles/, numbered in cascade order
apps/server/         room server (Fastify and WebSocket)
packages/core/       pure game rules; imports nothing
packages/bot/        bot AI; imports only core
packages/protocol/   network messages and the transport interface
deploy/              Docker Compose, Helm, Kustomize and host configuration
scripts/             backup, restore and health checks
tests/               unit and server tests, browser harness, reference recordings
docs/                guides
legacy/              the original v1.2.0 files, kept as a reference
```

### Script modules

`apps/web/src/main.ts` imports each module once. The folders are `core/`, `engine/`, `render/`, `game/`, `input/`, `ui/`, `practice/`, `versus/`, `bot/`, `net/`, `replay/`, `boot/` and `testing/`.

- Mutable state lives in per-module state objects such as `game` and `configState`.
- Modules run nothing when loaded; startup code is in `boot/`, imported in numeric order. The one exception is the two bot modules, which build their functions at load.
- Game rules belong in `packages/core` as pure functions.
- Use `core/storage.ts` for browser storage, with a numbered migration when stored data changes.
- Pass player, file and network text through `escapeHtml` before it reaches `innerHTML`.
- Use `core/random.ts` and `core/clock.ts` instead of `Math.random()` and `Date.now()`, so tests can control them.

## Quality

Every push and pull request runs CI: formatting, lint, types, tests, builds, browser checks, and checks of the Docker and Kubernetes deployments. GitHub Pages is published only when the required checks pass. Vercel and Cloudflare Pages build on their own and do **not** wait for CI.

## Contributing and licence

Read [`.github/CONTRIBUTING.md`](.github/CONTRIBUTING.md) before opening a pull request, and report security problems as described in [`.github/SECURITY.md`](.github/SECURITY.md).

Copyright © 2026 Noel.

TetriZZ is free software under the [GNU General Public License v3.0](LICENSE). If you distribute it, or a project built on it, you must provide its source code under the same licence. Bundled libraries and fonts keep their own licences.
