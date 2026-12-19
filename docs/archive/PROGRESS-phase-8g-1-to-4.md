# TetriZZ progress log, archive: Phases 8g-1 to 8g-4a (Kubernetes parts 1 to 4a)

> Moved here word for word from `docs/PROGRESS.md` on 14 Dec 2026 so that the live file stays short. Sections are newest first. Find one with `grep -n "^## Phase" docs/archive/PROGRESS-phase-8g-1-to-4.md`, then read it with `sed -n`. Do not read the whole file.

## Phase 8g-4a - the root of the repository tidied (done)

13 Dec 2026, from `TetriZZ_phase8g4.zip`. The page and the server are unchanged. The owner asked whether it is professional to keep the Docker and Compose files, and other files, in the root, and to organize them if not. No Docker and no cluster in this sandbox.

### The answer, as decided

- **Stays in the root because a tool looks there:** `Dockerfile`, `compose.yaml` and `.dockerignore` (`docker build .` and `docker compose up` find them without options; the image build needs the whole repository as its context, because the lock file, `apps/` and `packages/` are all in it), `package.json`, `package-lock.json`, `tsconfig.base.json`, `eslint.config.js`, `vitest.config.ts`, `vercel.json` (Vercel reads it from the root), the dot-files, `.env.example` (the page's build settings, not the Compose ones), `README.md`, `LICENSE`, `CHANGELOG.md`. A root `Dockerfile` and `compose.yaml` is what most projects do; it is not the fault that was fixed.
- **The fault was the five add-on files next to them.** Six Compose files in the root made it hard to see which one is the entry point.
- `legacy/` stays: eight harness scripts, `.gitattributes`, the ESLint config and the docs name it, and it is a clear name for the frozen v1.2.0 reference.

### What changed

- `compose.postgres.yaml`, `compose.monitoring.yaml`, `compose.analytics.yaml`, `compose.cluster.yaml`, `compose.cluster.monitoring.yaml` and `deploy/env.example` are in `deploy/compose/` (same file names: editors recognise `compose.*.yaml` as Compose files, and a plain `postgres.yaml` would lose that). A stack is now `COMPOSE_FILE=compose.yaml:deploy/compose/compose.postgres.yaml:...`.
- Inside an add-on file nothing changed except a first-line note: its `./deploy/...` and `./data/...` paths are relative to the folder of `compose.yaml`, because Compose resolves every file of a stack against the first one. So `docker compose` has to be run from the repository root, as before.
- `PRIVACY.md` is `docs/PRIVACY.md` (`docs/SERVER.md` and `docs/PLAN.md` say so); `vitest.bench.config.ts` is `tests/bench/vitest.bench.config.ts` (`npm run bench` passes it with `--config`).
- Every live reference was rewritten with one rule (a bare add-on name becomes its path): `compose.yaml`, the add-on files' own comments, `deploy/prometheus/*.yml`, the rules file, `docs/DOCKER.md`, `docs/PLAN.md`, `scripts/lib.sh`, `.github/workflows/ci.yml`, `check_deploy.py`, `check_stack.sh`, `check_cluster.mjs` and three server tests. `docs/DOCKER.md` has a new intro that says where each file is. `CHANGELOG.md` and the older sections of this file keep the old names: they describe the zips of their day.
- New: `deploy/README.md` (what each folder of `deploy/` is), and the Layout section of `README.md` lists `deploy/`, `scripts/` and what stays in the root and why.

### Checked

- `check_deploy.py` with Docker Compose v5.8.1 (the latest release, read from the releases page, not from memory): all checks that ran passed. A direct `docker compose -f compose.yaml -f deploy/compose/compose.monitoring.yaml config` resolves every mount to the repository root (`.../deploy/prometheus`, `.../data/grafana`, and so on), not to `deploy/compose/`.
- `npx vitest run`: 1,069 passed, 36 skipped. Two files, `tests/server/cluster-redis.test.ts` and `tests/server/server-cluster.test.ts`, report "No test suite found" because they build their suites from the Valkey or Redis binaries on the machine and this sandbox has none; the untouched 8g-4 zip fails the same two files the same way, so it is not this change. CI runs them with Valkey.
- Prettier clean (one test file needed a re-wrap after its longer path), ESLint 0 errors (77 warnings, 78 before), typecheck clean, `bash -n` on `check_stack.sh` and `scripts/lib.sh`, `npm run build:all`, `vitest list` finds the bench with its new config.
- **Not run:** `docker compose up` (no Docker here). The `deploy-stack` jobs of CI start every variant (lite, postgres, monitoring, analytics, cluster) from the new paths; that run is the proof, and its first failure, if any, is most likely a path in a shell script this search missed.
- **Anyone who already runs the stack must edit `COMPOSE_FILE` in `.env`.** Nothing else of a running stack changes: the data folders, the service names and the image tags are the same.

### Notes for 8g-5

- Unchanged from the notes in "Phase 8g-4". New Compose or chart files go in `deploy/compose/` and `deploy/helm/tetrizz/`; nothing new belongs in the root.

## Phase 8g-4 - images, the chart skeleton and its checks (done)

13 Dec 2026, from `TetriZZ_phase8g3c4g.zip`. The page and the server are unchanged. No Docker and no cluster in this sandbox.

### What changed

- **Dockerfile: three targets.** `server` as before. The old `web` target is now `edge` (Caddy with TLS and the proxy; `compose.yaml` builds `--target edge` and tags it `tetrizz-edge:local`; nothing else about the VPS stack changed, and `deploy/Caddyfile` is byte for byte the old one). The new `web` target is the page alone: `deploy/web/Caddyfile` (plain HTTP on 8080, `admin off`, `auto_https off`, `/_health` for probes, `/config.json` read from `/etc/tetrizz/config.json`, `/metrics` refused, the same headers and cache rules as `deploy/Caddyfile`), `USER 65532:65532`, a HEALTHCHECK with `wget`.
- **`.github/workflows/release.yml`.** A version tag (or "Run workflow" for a dry run that does not push) builds `server` and `web` for `linux/amd64,linux/arm64` (QEMU), pushes them to `ghcr.io/<owner lower case>/tetrizz-<image>` with `X.Y.Z`, `X.Y`, `X` and `latest` (a pre-release gets only its own tag), `sbom: true` and `provenance: mode=max`, and writes each digest to the job summary. Job `verify` first: the tag must be `v` plus the version in `package.json`, and the commit must have a green check run named `CI result`. Least permissions (`contents: read` at the top, `packages: write` for the images only). All actions pinned by commit.
- **The chart `deploy/helm/tetrizz`** (chart 0.1.0, appVersion 1.2.0, `kubeVersion >=1.34.0-0`): Deployment (restricted profile: non-root user 1000, read-only root file system with a 16 Mi `emptyDir` on `/tmp`, all capabilities dropped, seccomp `RuntimeDefault`, no service account token; startup and liveness on `/healthz`, readiness on `/readyz`; `preStop` sleep action; `maxSurge 1`, `maxUnavailable 0`; zone and node spread with `matchLabelKeys: [pod-template-hash]`; soft pod anti-affinity), ConfigMap (all non-secret settings, with a checksum annotation on the pods), Service, PodDisruptionBudget (only with more than one pod; `unhealthyPodEvictionPolicy: AlwaysAllow`), ServiceAccount, `helm test` pod (asks `/readyz` through the Service), `NOTES.txt`. Secrets only by reference: `database.existingSecret` (+ `secretKey`, so a CloudNativePG `uri` key works), `backplane.existingSecret`, `metrics.existingSecret`, `notifier.existingSecret` (three optional keys). `values.yaml` is documented with helm-docs comments; `README.md` is generated by helm-docs 1.15.1 and kept out of Prettier. `ci/*-values.yaml`: default, production (everything changed), no-database, single-pod.
- **`values.schema.json`** (draft 07): no unknown key anywhere; `server.config` lists the 36 settings the server reads that have no value of their own, each with the server's own type and range (a unit test compares them with `apps/server/src/config.ts`); several pods need the `redis` backplane; `redis` and `postgres` need their Secret; the restricted profile cannot be switched off; digests must be `sha256:` plus 64 hex characters. The template adds what a schema cannot: a stop budget (`terminationGracePeriodSeconds` must be at least `server.preStopSeconds` + `SHUTDOWN_GRACE_SECONDS` + 5).
- **Checks.** `tests/harness/check_chart.py` (helm lint --strict and helm template for every `ci/` file, 15 refusals and 2 acceptances of the schema, the rendered structure, kubeconform 0.8.0 on Kubernetes 1.34.0 and 1.37.4, kube-linter 0.8.3, the README against helm-docs); `tests/server/deploy-kubernetes.test.ts` (14 tests: schema against the server's settings and ranges, the two Caddyfiles, the `web` stage); `tests/harness/check_web_image.sh` (builds `web`, runs it read-only as 65532 and as an unknown user, asks it for the page, headers, `/config.json`, `/metrics`, an asset, the HEALTHCHECK); `check_deploy.py` also validates `deploy/web/Caddyfile` and the release workflow. CI: job `Helm chart` and job `Web image`, both in `CI result`.

### Decisions (mine; the owner can overrule them)

- The plan said "the existing `web` image, changed to run non-root". It cannot be both: the VPS front door must bind 80 and 443 and do TLS, a Kubernetes page must not. So the VPS image is `edge` and `web` is the new one; the names in the plan (`web` workload, `web` image) now mean the page-only one.
- The chart's defaults are two pods with Valkey and PostgreSQL by reference, so a plain `helm install` fails with a clear message instead of running one pod that loses its rooms. One pod is `ci/single-pod-values.yaml` (memory backplane, no database), allowed on purpose for trying the chart.
- The plan said several pods "require PostgreSQL". The chart accepts `database.driver: "off"` with several pods (rooms only, no analytics), and refuses SQLite; SQLite comes back with its volume in 8g-6. Say if "off" should be refused with several pods too.
- `kubeVersion >=1.34`: the `sleep` lifecycle action is stable from 1.34 and 1.34 is still on managed clusters, although upstream supports only 1.35 to 1.37 (looked up 13 Dec 2026).
- CPU limit 1 (and a 100m request) by default: a limit makes kube-linter's default policy pass; Node runs on one core, so it throttles only a pod already at its ceiling. Spread uses `ScheduleAnyway` so that a small cluster still schedules; `DoNotSchedule` is one value away.
- The default image repository is `ghcr.io/shayanzz/tetrizz-server` (the owner of the test repository); change it in a fork. `latest` is moved only by a non-pre-release tag.
- arm64 builds run under QEMU. Native arm runners need a matrix of per-architecture builds and a manifest merge; not worth it for a build that runs once per release.

### Verified here

- Helm 4.3.3 (the conda-forge build, because `get.helm.sh` is not reachable from this sandbox; CI uses the vendor's), kubeconform 0.8.0, kube-linter 0.8.3, helm-docs 1.15.1, Caddy 2.11.9, ShellCheck 0.11.0. `check_chart.py --require`: all pass. Six deliberate breaks of the chart (token mounted, secret in the ConfigMap, Service selecting other pods, README drift, values change without README, budget selecting other pods) are each caught; five breaks for the unit test (schema range, header drift, a new server setting, root user, port) each fail it.
- Caddy 2.11.9 run as user 65532 on port 8080 with an unwritable data folder and an unwritable home: the page, `/_health`, `/config.json` (no-store), `/metrics` (404), `/sw.js` (no-cache), the icons (one day) and the security headers all answer as the VPS front door does. `deploy/Caddyfile` validates for `:80` and a host name and is formatted; `check_deploy.py`, `check_ci_coverage.py`, ESLint (0 errors, the same 77 warnings), type check, Prettier. `npm test`: 1069 tests pass and 36 are skipped; two files, `cluster-redis.test.ts` and `server-cluster.test.ts`, have no suite here because neither Valkey nor Redis is installed in this sandbox (their `describe` is made per installed store; CI builds both). Neither file nor what it tests was touched.

### Not done, and not tried

- Nothing was built in Docker: the `web` stage, `check_web_image.sh` and the release workflow are proved only by their first CI run and first tag. The `caddy` binary in the official image carries a file capability set with `+p` only (read from the vendor's Dockerfile, not tried here), which does not make a start with all capabilities dropped fail; if the `Web image` job shows `operation not permitted`, `setcap -r /usr/bin/caddy` in the `web` stage is the fix.
- No cluster: `helm install`, `helm test`, the `preStop` sleep action, the spread and the budget were not run. The kind job is 8g-8.
- chart-testing 3.15.0 and kind 0.33.0 were looked up (for 8g-8) and not used. The chart is not published (8g-8). The Kustomize overlays, Argo CD and Flux examples and `docs/KUBERNETES.md` are 8g-8.
- Secrets that change in place do not restart the pods (only the ConfigMap has a checksum); a reloader or `helm upgrade` is needed. To be said in the Kubernetes guide.

### Seen

- The page build prints one warning that was there before: `fa.ts` is imported both statically and dynamically in `i18n/index.ts`, so the dynamic import moves nothing into another chunk.

### To do by hand

- Push the zip. Expect a green CI with two new jobs, `Helm chart (lint, schema, policy)` and `Web image (non-root, read-only)`. Send the log of either if it is red.
- To publish: set the version in `package.json`, push to main, wait for green CI, then `git tag v1.2.0 && git push origin v1.2.0`. Make the two packages public in the GitHub package settings if they should be pulled without a secret. "Run workflow" on `Release` first is a dry run.

### Notes for 8g-5

- The `web` workload uses the image `ghcr.io/<owner>/tetrizz-web`: port 8080, probes on `/_health`, read-only root file system with nothing to mount, the same restricted profile as the server (user 65532), `config.json` from a ConfigMap mounted at `/etc/tetrizz` (the Caddyfile reads `/etc/tetrizz/config.json`).
- Ingress and Gateway routes: `/ws`, `/api/v1` and `/healthz` to the server Service; `/` to `web`; never `/metrics` or `/readyz`. The server's origin check compares the `Host` header with the page's origin, so the proxy must pass `Host` unchanged.
- HPA: the Deployment must leave out `replicas` when autoscaling is on (the template has no such condition yet), and the schema's rule for several pods must look at `autoscaling.minReplicas` too.
- The schema has `additionalProperties: false`, so every new value needs a schema entry; `check_chart.py` renders the `ci/` files, so each new feature needs one.

## Phase 8g-3c-4g - the two Dependabot security updates applied (done)

13 Dec 2026, from `TetriZZ_phase8g3c4f.zip` as pushed (the owner's message: it went green this time, and "if it needs an update then give it"). The page and the server are unchanged.

### What happened

- The push of 8g-3c-4f gave one CI run (`CI #25`, 9m9s, green) with the Pages deploy as its last job; there is no separate Pages run any more.
- The owner turned on Dependabot alerts, security updates and grouped security updates in the repository settings. Dependabot then opened pull request #12 (`cross-spawn` 7.0.6 to 7.1.2) and #13 (`minimatch`, with `eslint` and `typescript-eslint`), each with a green CI (21 of 21 checks). The rows named `Dependabot Updates ... for cross-spawn` and `... for minimatch` in the Actions list are GitHub's own runs, not workflows of the repository; the monthly check of the Actions ran once because `dependabot.yml` had changed and opened nothing. These runs do not start on a push: they follow the schedule, a new advisory, or a change of `dependabot.yml`.
- `npm audit` on the zip finds exactly these: `cross-spawn` 7.0.0 to 7.1.0 (three advisories, command injection on Windows, rated critical) and `minimatch` up to 11.0.7 (two advisories, moderate), plus `eslint` and `typescript-eslint` as the packages that carry `minimatch`. `npm ls --omit=dev` is empty: all of them are development tools and none is in the shipped game.

### What changed

- `package-lock.json` only, by `npm audit fix` after a registry lookup: `cross-spawn` 7.1.2 (the 8.0.0 major was not taken), `minimatch` 11.0.13, `eslint` 10.17.0, `typescript-eslint` 8.75.0. `package.json` is unchanged and `npm audit` reports 0 vulnerabilities (10 before).
- Checked here: `format:check`, lint (0 errors, the same 77 warnings as before), type check, `build:all` (the single file has the same size), the harness checks, and the unit tests with Postgres and Redis: 1199 of 1200 pass; the one failure is the check that both Valkey and Redis are installed, and only Redis is in this sandbox (CI builds Valkey).
- The pull requests were not merged on GitHub on purpose: the owner pushes whole zips, and a zip with the old lockfile would silently undo a merge. This zip carries the same fix, so Dependabot closes both pull requests once it is pushed.

### To do by hand

- Push the zip; expect one green CI run. Pull requests #12 and #13 should close by themselves (close them by hand if they are still open a day later).
- Not part of this step: the planned update of the other npm packages (Prettier 3.10 wraps one line of `fa.ts` differently; see 8g-3c-4f).

## Phase 8g-3c-4f - the red CI read and fixed, deploy gated by CI, Dependabot cut down (done)

13 Dec 2026, from `TetriZZ_phase8g3c4e.zip`, a screenshot of the Actions list and the log archive of run `.../runs/49003132048` (CI of the push of 8g-3c-4e). The page and the server are unchanged.

### What happened

- The log archive answers the question left open in 8g-3c-4e: main is red by its own fault, not by the pull requests'. Eleven of the twelve jobs of the roll-up are green (`check`, `ci-coverage`, `lint-shell`, all seven `regression-*` jobs, `deploy-stack` in all five variants); `ci-result` is red because of one job, `deploy-files`, which failed 20 seconds in: `tests/harness/check_deploy.py` said `pages.yml: not pinned to a version`. Its regular expression (`@v\d+(\.\d+)*$`) wanted a version tag. 8g-3c-4d had pinned every action to a full commit with the version in a comment, which is stricter, and the check was not changed with it. The screenshot comparison's error line is its own `continue-on-error`.
- The three Dependabot pull requests run the same tree, so the same stale check fails in them (inferred, their logs were not read): the compose and pip pull requests ran 9 to 10 minutes, all jobs, and were red at the end. The npm pull request (13 updates) was red after 1m55s for a second reason, reproduced locally with `npm update`: Prettier 3.9.10 to 3.10.2 wraps one long Persian line of `apps/web/src/i18n/locales/fa.ts` differently, so `format:check` fails in `check` and every job after it is skipped. Lint, type check and the build passed with all 13 updates.
- Also found: `Deploy to GitHub Pages` ran green on the same commit whose CI was red, because `pages.yml` started on its own on every push. A commit that failed CI was published.

### What changed

- `tests/harness/check_deploy.py`: the pin check covers every `uses:` of every workflow and of the composite action (27 actions in 3 files) and requires a full 40-character commit; `@v4` and `@main` fail. A second check fails when `pages.yml` can start from a push or pull request, or when `deploy-pages` in `ci.yml` loses `needs: ci-result`, the main-only condition or its permissions. Both were run against a broken copy and fail as they should.
- `.github/workflows/ci.yml` gets a last job `deploy-pages` (`needs: ci-result`, push to `main` only) that calls `pages.yml`; `.github/workflows/pages.yml` triggers on `workflow_call` and `workflow_dispatch` only, so a push gives one run with the deploy as its last box, and Run workflow still works by hand. Repository variables are read through the `vars` context, which GitHub documents for called workflows (the four `TETRIZZ_` settings are checked as before).
- `.github/dependabot.yml`: only the GitHub Actions remain, one pull request a month. Versions of npm packages, pip packages and images are updated by hand once per phase (latest stable looked up first), security updates come from the repository settings (Dependabot alerts and security updates). README, `docs/DEPLOYMENT.md` and the CHANGELOG say so.

### To do by hand

- Close pull requests #9, #10 and #11 (or comment `@dependabot close`); they were made under the old settings and #11 also needs a Prettier reformat that belongs in a planned update.
- Settings, Advanced Security: turn on Dependabot alerts and Dependabot security updates.
- Push the zip. Expected: one CI run per push, green, with `Deploy to GitHub Pages` as its last box; the first run after the change is the proof that the called workflow reads the repository variables (open the site and check that online rooms use Supabase if the two Supabase variables are set).
- Optional: Settings, Branches, require `CI result` on `main`.
- Planned update of npm packages (not part of 8g-3c-4f): `npm update`, then `prettier --write` on `fa.ts` (3 lines), then the full checks.

## Phase 8g-3c-4e - Dependabot made quiet (done)

12 Dec 2026, from `TetriZZ_phase8g3c4d.zip` and a screenshot of the Actions list. Only `.github/dependabot.yml`, `README.md`, `CHANGELOG.md` and this file changed.

### What happened

- Dependabot opened eight pull requests within minutes of the push (#1 to #8): node-exporter, Prometheus, Playwright, Alloy, numpy, Grafana, the npm minor-and-patch group (17 updates) and TypeScript 6.0.3 to 7.0.2. GitHub checks at once when `dependabot.yml` is added or changed (its documentation says so); 8g-3c-4d had said "within a week", which was wrong.
- Each pull request ran the whole CI: 19 jobs and about 44.5 runner minutes (measured from the log archive of run `.../runs/48979459854`; the layout before 8g-3c-4c used about 40, an estimate from the old job's 28m 37s plus `check` and the deploy jobs). A free account runs 20 jobs at once. Eight runs are about 356 runner minutes on 20 places, which is about 18 minutes, and the screenshot shows 16 to 19. By the same arithmetic the old layout would have queued about as long (about 16 minutes); the split costs about 10 percent more runner time, and the 9 minute result holds only while runs do not overlap.
- All eight runs are red. The screenshot cannot say why. Some may be right (a TypeScript major, a Playwright bump that changes the Chromium the goldens were recorded with, an image bump the stack check rejects). A node-exporter bump cannot touch the browser checks, so if that run is red in `check` or `regression-*`, main is red too. Nothing was assumed; the log of the CI run of main after 8g-3c-4d (the check of the cluster stack fix) and of pull request #1 are needed.

### What changed

`.github/dependabot.yml`: `open-pull-requests-limit: 1` per ecosystem, minor and patch updates in one group per ecosystem, a weekday for each ecosystem (Monday actions, Tuesday npm, Wednesday pip, Thursday Docker, Friday compose), `cooldown.default-days: 7`, and the major versions of npm, pip, Docker and compose ignored (the actions' majors still come, alone). Security updates are not limited by any of it. The option names were checked against GitHub's Dependabot options reference; the file was read back with PyYAML and Prettier. Dependabot itself was not run.

### To do by hand

- Close the eight open pull requests (they were made under the old settings). The new settings open grouped ones on their weekdays.
- Send the two logs named above.

## Phase 8g-3c-4d - the cluster stack job fixed, the CI hardened (done)

12 Dec 2026, from `TetriZZ_phase8g3c4c.zip` and the log archive of run `.../runs/48979459854`. The page and the server are unchanged. The owner also asked whether this is the way professional projects do it, and to do it that way where it is not.

### What the first parallel run showed

- Wall time 9m 18s (13:24:15 to 13:33:32), against 32 minutes. `check` 3m 16s; the browser jobs 2m 7s to 3m 49s, except `regression-relay` at 5m 52s, which decided the end of the run. All nine browser jobs were green and the screenshot job was informational as before.
- `check` by step: Redis and Valkey 67s (the Valkey build), `npm test` 81s, containers 15s, `npm ci` 8s, format 7s, lint 4s, typecheck 4s.
- Red: `deploy-stack (cluster)`. In its log the stack came up and every health check was `ok`, then `== backup, then restore it` printed `backing up SQLite`, `sqlite-backup: no database at /data/sqlite/tetrizz.db` and `ERROR: the snapshot failed`. A stack with PostgreSQL ran the SQLite branch of `backup.sh`.
- The summary job `regression` was green (all nine of its needs succeeded) while the run was red, because the stack jobs were not among its needs.

### Cause

`scripts/lib.sh` `detect_driver` was `docker compose config --services 2>/dev/null | grep -qx postgres` in scripts that run under `set -o pipefail`. `grep -q` stops at the first match; `docker` writes the service names one at a time, sorted, and `postgres` is followed by `prometheus`, `server` and `valkey` in the cluster stack, so docker dies of SIGPIPE on a later write and the pipeline fails whenever grep has already gone. The failed pipeline took the `else` branch: "sqlite". It depends on timing, which is why the earlier runs of the same stack passed. `check_stack.sh` already had a comment about the same mistake with `curl | grep -q` (exit 23).

How sure: the log shows the symptom and rules out a missing PostgreSQL service; the mechanism is reproduced here with a stand-in for docker that writes the names the way the real one does (the test fails on the old function with "sqlite", passes on the new one). It was not reproduced with real Docker. The standard error of that command was thrown away (`2>/dev/null`), so the log cannot say which of the two ways the pipeline failed.

### What changed

- `scripts/lib.sh`: the list is read into a variable first (`services=$(docker compose config --services)`) and searched afterwards; when `docker compose config` itself fails the script stops with `cannot read the compose configuration`, and docker's own message is no longer hidden. `restore.sh` uses the same function and gets the same fix.
- `tests/server/deploy-scripts.test.ts`: four tests of `detect_driver` run as `backup.sh` runs it (`pipefail`, `errexit`): postgres in the middle of the list, no postgres, a service named `postgres-exporter` is not postgres, an unreadable configuration is an error. The first and the last fail on the old function.
- `tests/harness/check_stack.sh`: the two `| head -n 1` (the first backup file, the compose network) rewritten without an early-exiting pipe (`find -print -quit`; the list taken whole and cut). ShellCheck is clean on all seven shell scripts.
- `ci.yml` and the action: every action pinned to a full commit with the version in a comment (looked up live with `git ls-remote`: checkout 7.0.1, setup-node 7.2.0, setup-python 7.1.0, upload-artifact 7.0.2, download-artifact 8.0.2, cache 6.1.0, upload-pages-artifact 5.0.0, deploy-pages 5.0.1); `concurrency` (a newer push to a pull request cancels the older run, runs on `main` finish); `timeout-minutes` on every job; a `lint-shell` job (ShellCheck, installed when the runner lacks it); Valkey built once and kept with `actions/cache` (one `VALKEY_VERSION` in the job's `env`, which `deploy-cluster.test.ts` now reads); `ci-result` replaces the summary job `regression` and needs every job but the screenshots, printing each job's result.
- `.github/dependabot.yml` (new): weekly updates for the actions (also the local action), npm, pip (the harness), the Dockerfile and the compose files.
- Rebalanced by the measured step times: the backend check moved from `regression-relay` to `regression-multi-file`, the update check (it needs Node) from `regression-relay` to `regression-single-file`. Expected, from the measured step times: the longest browser job about 3m 45s (the third string-table shard), the relay job about 3m 10s.
- `README.md`, `CHANGELOG.md`.

### Verified here

- The four new tests (13 in the file), `deploy-cluster.test.ts` (5), `check_ci_coverage.py` (26 checks), `npm run format:check`, `typecheck`, `lint` (0 errors, 77 warnings), actionlint 1.7.12 with ShellCheck, ShellCheck 0.11.0 on all seven scripts. The summary job's script run against three cases (all success, one failure, a skipped job): 0, 1, 1.
- Not run here: GitHub, Docker (the stack jobs), the Valkey cache path (the build and the copy to `$RUNNER_TEMP/valkey-server`; the first run is a miss and saves it, the second restores it), Dependabot.

### Read in the next CI run

- Expected wall time: `check` about 2m 30s on a cache hit (3m 16s minus about 45s; the first run builds and saves) plus the longest browser job about 3m 45s: roughly 6 to 7 minutes. An estimate.
- `deploy-stack (cluster)` green. If `backup.sh` still reports SQLite, docker's own error is now in the log.
- The job to require in a branch rule is `CI result` (a repository setting, not something the code can set). Until it is set, nothing stops a red run from being merged.
- Dependabot: it did not wait a week; it opened eight pull requests within minutes (see 8g-3c-4e). The sentence that was here was wrong.

### Not done, on purpose

- Pinning the runner image (`ubuntu-24.04` instead of `ubuntu-latest`): predictable, but someone must raise it by hand before the image is retired, and `ubuntu-latest` is 24.04 today.
- Running actionlint in CI: it would be one more tool downloaded in a job; used here once by hand.
- Keeping the failure screenshots and traces of the browser checks as run artifacts: the harness does not write them to a fixed folder yet.
- A retry of failed jobs: the one failure of this run was a bug; a retry would have hidden it.
- Fifteen `check_*` scripts of `tests/harness` that are in no job (listed in 8g-3c-4c) are still not in CI.

## Phase 8g-3c-4c - the browser harness in parallel jobs (done)

12 Dec 2026, from `TetriZZ_phase8g3c4b.zip`. The page and the server are unchanged.

### What the owner reported

- The CI run of 8g-3c-4b (`.../runs/48910212485`) was green and took 32 minutes: `check` 3m 24s, then `regression` 28m 37s (it waits for the builds of `check`); `deploy-files` (1m 48s) and the five `deploy-stack` jobs run beside `regression` and finish first. The last green run before Phases 9 and 10 (8f, 22 Nov) had a `regression` of 9 minutes.
- The owner asked for the speed-up (the three measures listed after the run) and then to continue from this file. The Phase 9 decision "keep one job until there are contributors" is replaced by this part.

### Where the time goes

Seconds in this sandbox (one CPU, the default waits), per check. They are weights for balancing, not runner times: the checks add up to about 34 minutes here and `regression` took 28.6 minutes on the runner with `HARNESS_SLOWDOWN=2`.

| Check                                                                                                                       |            Seconds |
| --------------------------------------------------------------------------------------------------------------------------- | -----------------: |
| `check_i18n.py`, all 14 parts (641 in all)                                                                                  |  5 to 100 per part |
| `verify.py` on one build: fixtures 3, solo 126, vs 50                                                                       |                179 |
| `verify.py --part screens` (informational)                                                                                  |                138 |
| `check_persian.py`: desktop 34, phone 41, the rest 147                                                                      |                222 |
| `check_keyboard_nav.py`, `check_a11y.py`, `check_rtl_layout.py`, `check_dialogs.py`                                         |    119, 82, 75, 68 |
| `check_update_flow.py`, `check_backend_pick.py`                                                                             |             65, 51 |
| the four relay checks                                                                                                       |      42, 9, 40, 34 |
| `check_language_picker.py`, `check_ui_smoke.py`, `check_offline_site.py`, `check_settings_io.py`, `check_network_config.py` | 29, 25, 25, 21, 19 |

The string table is 31 percent of the total (the earlier estimate of a third held).

### The jobs

Every job of `regression-*` needs `check`, downloads its `builds`, and runs with `HARNESS_SLOWDOWN=2`. Sandbox seconds of checks per job:

| Job                                                                                                   |    Seconds |
| ----------------------------------------------------------------------------------------------------- | ---------: |
| `regression-multi-file`: `verify.py` on `builds/dist`, network config, offline site                   |        223 |
| `regression-single-file`: `verify.py` on the single file, UI smoke, settings                          |        225 |
| `regression-relay` (Node): four relay checks, backend pick, update flow                               |        241 |
| `regression-ui` (Node): keyboard, accessibility, language picker                                      |        230 |
| `regression-layout`: right-to-left, Persian desktop and phone                                         |        150 |
| `regression-persian-table`: Persian `rest`, dialogs                                                   |        215 |
| `regression-i18n` (three shards of `PARTS`: 211, 210, 220)                                            | 210 to 220 |
| `regression-screens`: screenshot comparison, a step that cannot fail the job                          |        138 |
| `ci-coverage`: needs no build, runs while `check` does                                                |      a few |
| `regression`: fails unless every job above (and `check`) succeeded; a skipped job counts as a failure |       none |

`regression-screens` is not in the needs of `regression`: it is informational, as the step was. `regression` keeps the name of the old job, so a branch rule can require it alone.

### What changed

- `.github/workflows/ci.yml`: the one `regression` job became the jobs above. `check`, `deploy-files` and `deploy-stack` are untouched. Every new job has a `timeout-minutes`.
- `.github/actions/harness/action.yml` (new): download the builds, Python 3.12 with the pip cache, `pip install`, Chromium restored from `actions/cache@v6` (key: the runner and the hash of `tests/harness/requirements.txt`, which pins Playwright; on a hit only `playwright install-deps` runs, on a miss `install --with-deps`), and with `node: "true"` Node from `.nvmrc` and `npm ci`. Node is asked for only by the three checks that need it (`check_update_flow.py` builds the site, `check_language_picker.py` builds its own page, `check_a11y.py` reads `node_modules/axe-core`). `actions/cache` v6 (6.1.0) was looked up live.
- `tests/harness/check_i18n.py`: `--part <name>` (repeatable); the setup block of the old `main` is the part `table`, and the 13 other `*_values` functions are parts; with no option every part runs in the old order. A part name that does not exist or a bare `--part` is a usage error.
- `tests/harness/check_persian.py`: `--only rest` runs the sections that are not tied to a size; `--only desktop` and `--only phone` are as before. The three together are the 129 checks of a plain run (29, 33 and 67).
- `tests/harness/check_ci_coverage.py` (new, PyYAML): fails when a script a job runs is missing, a part of `check_i18n.py` is in no shard or in two, `check_persian.py` is not run once each for desktop, phone and rest, `verify.py` is not run for fixtures, solo and vs on both builds plus screens once, one of the 15 whole checks (the list at the top of the script) runs not exactly once, or a job runs a Node check without `node: "true"`.
- `README.md` (a Continuous integration section) and `CHANGELOG.md`.

### Verified here

- actionlint 1.7.12 (with shellcheck) finds nothing in `ci.yml` and `pages.yml`; the local action's input is checked by it.
- `check_ci_coverage.py` passes on the workflow (26 checks) and fails, naming the cause, for nine deliberate breaks of a copy: a part dropped from a shard, a part in two shards, an unknown part, the Persian `rest` step turned into a second `phone`, `node` turned off in `regression-ui`, a mistyped script name, the screenshot part dropped, `solo` dropped from the single-file loop, and the shard step without `--part`.
- Every part of `check_i18n.py` run alone: all pass (27, 32, 24, 32, 39, 61, 16, 15, 17, 19, 13, 20, 28 and 66 checks, 409 in all; the first six are the 215 checks the 10e-4e-2 notes mention). The shard step run from the workflow file with three parts: 65 of 65.
- Each check of the other groups, with the arguments the workflow gives (on `apps/web/dist` and `dist-single` instead of `builds/`): all pass, except the screenshot comparison, which fails here as before (the sandbox's fonts, known gap).
- Not run here: GitHub itself (the Playwright cache, the artifact download, the gate job's `join(needs.*.result)`), a whole group in one go, and `check` (unchanged).

### Read in the next CI run

- The wall time: `check` (3m 24s, unchanged) plus the slowest group. My estimate was 10 to 14 minutes in all; it is an estimate, not a measurement. The step times of the jobs now show where the rest of the time is.
- The first run has no browser cache, so every job downloads Chromium and tries to save it (the losers log a warning that the cache is reserved); the second run restores it.
- A run now starts 16 jobs at once after `check` (10 `regression-*`, `deploy-files`, five `deploy-stack`); a free account runs 20 at once, so two overlapping runs make some jobs wait.
- `check` is still the first 3.4 minutes of every run and no step time of it is known. If its log shows the Valkey build as a large part, caching the built binary is the next saving. `HARNESS_SLOWDOWN` stays 2: lower it only after the jobs have been green for several runs.
- Fifteen scripts in `tests/harness` that start with `check_` are in no job of `ci.yml`, before and after this part: `check_bot_lobby`, `check_bot_pps`, `check_bot_worker`, `check_cluster.mjs`, `check_dropdown`, `check_fixtures`, `check_hidden_tab`, `check_lan_text`, `check_motion_setting`, `check_online_lobby_text`, `check_perf_overlay`, `check_server_real`, `check_server_room`, `check_solo_lowfps` and `check_telemetry`. Earlier notes say some are run by hand; none was added or removed here.

## Phase 8g-3c-4b - the second CI run of 8g-3c-4 (done)

12 Dec 2026, from `TetriZZ_phase8g3c4a.zip`. The page and the server are unchanged.

### What the run showed

- `.../runs/48872203050`: `check` (85 files, 1280 tests), `deploy-files` and `deploy-stack` lite, postgres, monitoring, analytics and cluster passed. The cluster variant ran as containers for the first time: three servers and Valkey healthy, backup and restore, the monitoring checks.
- `regression` failed at `check_update_flow.py`, 6 of 15: no new version was found in any of the three situations. The check came with Phase 9b, after the 8f run, so this was its first run in CI. The steps before it, and the ones of Phase 8g-3c-4a's list, passed.

### Cause

- Chromium's update check for `sw.js` sends `If-Modified-Since` with the date of the old file. Python's `SimpleHTTPRequestHandler`, which the check serves the two builds with, answers 304 when the file's modified time, cut to the second, is not later than that date. The two builds end about a second apart in this sandbox and in the same second on the runner, so the new `sw.js` counted as unchanged. The page is not at fault: a real deploy changes the file's validator.
- Reproduced here by setting the second `sw.js` to the first one's second: the same nine failures as in CI, and 6 of 15. A request log of the test server (what the browser asked, what was answered) is what showed it.

### What changed

- `tests/harness/check_update_flow.py`: the test server drops `If-Modified-Since` and `If-None-Match` before it answers, so it always sends the file.

### Verified here (Node 26.13.1, npm 11.20.0 as on the runner)

- The check from a clean checkout and from a git clone as a user without root rights: 15 of 15 (both passed before the fix too, which is why the sandbox never showed it). With the second `sw.js` set to the first one's second: 6 of 15 before the fix, 15 of 15 after it.

## Phase 8g-3c-4a - the first CI run of 8g-3c-4 (done)

11 Dec 2026, from `TetriZZ_phase8g3c4.zip`. The page and the server are unchanged.

### What the run showed

- `check` failed at `npm run format:check`. The step that builds Valkey extracted and built `valkey-9.2.2/` in the checkout, so `prettier --check .` read about 500 of Valkey's files and one of its HTML files did not parse. Nothing after that step ran, and the jobs that need `check` (`regression`, `deploy-files`, `deploy-stack`) were skipped. The step had never run before: it came with 8g-2a.
- This was the first CI run since Phase 8f (22 Nov), so everything in between met CI for the first time. Running the skipped steps here found three more faults, all in checks and not in the page.

### What changed

- `.github/workflows/ci.yml`: Valkey is fetched and built in `$RUNNER_TEMP` (and `curl -f`), so that the format and lint steps never see it.
- `tests/harness/check_fixtures.py`: the saved texts are compared without the "‹ " of BACK. The stylesheet draws that arrow since Phase 10e-4, and `innerText` never holds what a stylesheet draws. This is not the sandbox's Chromium, as earlier notes here said: the check fails in any Chromium, and the `regression` job would have stopped at its first step.
- `tests/harness/dump_game_text.py` and `dump_lobby_text.py` (read by `check_i18n.py`): GHOST PIECE and TARGET STRATEGY are lists now, so the old clicks only opened the list. The "leave Options" window never appeared and the strategy never changed. They now pick an entry from the list. The strategy button exists on every setup screen; the one on screen is clicked, because a list cannot open from a hidden button.

### Verified here (Node 26.13.1, as the runner used; Valkey 9.2.2, Redis 7.0.15, PostgreSQL 18.7; Chromium and Playwright 1.63.0)

- The Prettier failure reproduced first. The new install step ran as written, with `RUNNER_TEMP` set.
- `check`: Prettier, ESLint (0 errors, 77 warnings), typecheck, 1280 tests in 85 files with `TEST_REQUIRE_STORE=1`, `REQUIRE_ANALYTICS_TESTS=1` and `TEST_POSTGRES_URL` (run as a user without root rights), both builds.
- `regression`, every step but the screenshot comparison: `verify.py` fixtures, solo and vs on both builds; the network, offline, update, relay and backend checks on the multi-file build; ui smoke, settings, dialogs, keyboard, a11y, language picker, right-to-left (148) and Persian (129) on the single-file build; `check_i18n.py` in its 14 parts (409 checks, because the whole run is longer than the sandbox's 5 minutes).
- `deploy-files`: `check_deploy.py` with Caddy 2.11.9, promtool 3.13.7, Loki 3.7.11, Alloy 1.21.2, amtool 0.35.1, Docker Compose 5.8.1 and ShellCheck 0.9.0, nothing skipped; `check_front_door.py` with the real Caddy.
- The Valkey start command of `compose.cluster.yaml` run for real: it starts, the health check answers, `noeviction` and no saving are set.
- Not run: `deploy-stack` (no Docker and no image registry here; the `cluster` variant has still never run as containers) and the screenshot comparison (informational in CI).

### Seen

- `npm audit`: 10 findings (9 moderate, 1 critical), all in the ESLint tooling (eslint, typescript-eslint, minimatch, cross-spawn). `npm audit --omit=dev` finds none. `npm audit fix` would change only `package-lock.json`; not done here, so that a CI fix stays a CI fix.
- `check_dropdown.py` and `check_motion_setting.py` are not run by CI (not run here either).

## Phase 8g-3c-4 - several servers with Compose, real-process tests (done)

11 Dec 2026, from `TetriZZ_phase8g3c3.zip`. The room server's code is unchanged but for a header comment.

### What changed

- `compose.cluster.yaml` (after the PostgreSQL file): `server` with 3 replicas and `BACKPLANE=redis`, a `valkey` service (`valkey/valkey:9.2.2-alpine3.25`, released 9 Dec; password read from stdin, nothing on disk, `noeviction`). Leaving PostgreSQL out is a Compose error.
- The Caddyfile is unchanged: `server` resolves to all three and Caddy resolves for each new connection.
- `compose.cluster.monitoring.yaml` puts `deploy/prometheus/prometheus.cluster.yml` (DNS discovery) over `prometheus.yml`; `rules-cluster/` adds `TetrizzFewerServers` and `TetrizzNoServer`, because a stopped container leaves DNS and `up == 0` cannot see it.
- `tests/server/cluster-process.test.ts` (and `helpers/server-process.ts`): the built server as three real processes with Valkey and Redis (PostgreSQL with `TEST_POSTGRES_URL`, else a shared SQLite file as a stand-in): concurrent first start, SIGTERM, SIGKILL with page-like rejoins, one job holder.
- `tests/harness/check_cluster.mjs` (a player's view) and the `cluster` variant of `check_stack.sh` and CI; `check_deploy.py` renders the two new combinations; `tests/server/deploy-cluster.test.ts`.
- `scripts/lib.sh` `wait_ready` looked at the first container of a service only; it now waits for all.
- CI builds Valkey 9.2.2 (was 9.2.1).

### Verified here (Node 26.15.0, Valkey 9.2.2, Redis 7.0.15, PostgreSQL 16)

- typecheck, ESLint (no errors), Prettier; 854 unit tests (68 files) and 425 server tests (17 files, 1 skipped) pass; both builds.
- The process tests pass with PostgreSQL and with SQLite. A killed owner: a rejoin gets no answer until the heartbeat expires (10 s default), then the socket is closed and the next join succeeds; never a refusal.
- `check_deploy.py` with Docker Compose 5.8.1, promtool 3.13.7 and PyYAML 6.0.3; shellcheck; the Valkey start command run for real.
- `check_cluster.mjs` against three processes behind Caddy 2.11.9 (fixed upstreams in place of Docker DNS): back 0.1 s after SIGTERM, 10 to 13 s after SIGKILL.

### Seen, and not explained

- The first local run of `check_cluster.mjs` failed once: an event the host sent just after the guest's `joined` did not reach the guest. Not reproduced in about 90 further runs (cold starts and CPU load included). No frames were kept from that run; the script now prints the receiver's inbox. If CI shows it, look first at whether the guest's copy of the room was wrongly adopted (host shown `away` in its roster).
- A process killed within milliseconds of making a room can leave it without a snapshot; that room is then not adopted.

### Not done

- No cluster container was started (no Docker here). The first CI run of `deploy-stack (cluster)` proves the images, Valkey under `read_only`, Docker DNS spreading connections and the Prometheus discovery.
- `compose up` replaces the three servers together; rolling updates come with the chart.
- The server accepts `BACKPLANE=redis` with SQLite; the compose file and (8g-4) the chart's schema keep that combination out.

## Phase 8g-3c-3 - cluster alerts (done)

10 Dec 2026, from `TetriZZ_phase8g3c2.zip`.

### What changed

- `deploy/prometheus/rules/tetrizz.yml`, new group `tetrizz-cluster`: `TetrizzBackplaneDown` (2 min, critical), `TetrizzNoJanitor` and `TetrizzTwoJanitors` (5 min), `TetrizzLeaseLost` (more than 3 in 30 min), `TetrizzRoomsAbandoned`. No rule for adopted rooms: every planned restart hands rooms over, so it would fire at each deploy.
- `TetrizzMaintenanceStalled` reads `max by (job, exported_job)`; `TetrizzConnectionsRefused` is `sum by (job, instance)`; `TetrizzServerDown` names the instance.
- Alertmanager: `TetrizzServerDown` inhibits only with `equal: [instance]` (before, one dead process would have muted the database and lag alerts of all the others); `TetrizzBackplaneDown` inhibits `TetrizzNoJanitor` and `TetrizzLeaseLost` (`equal: [job]`).
- **A bug of 8g-3c-2, not in its notes:** a process that lost the lease went on exporting its last database size, row counts, today figures and retention cut level, so alerts could fire (or stay) on numbers nobody refreshed and panels showed two values. `janitor.status()` now reports them only while `mayRun` holds. Run counts and last-success times stay.
- Dashboards: one number per cluster (`max(...)` for janitor figures, `sum(...)` for connections and rooms). With one server the values are the same as before.
- With `BACKPLANE=redis` the owner's messages carry the process id after `SERVER_NAME`; the digest says its "now" figures are those of this process.
- The crash test of 8g-3c-2 had a race (`lost: 1` is counted at the crashed process's next tick, up to a third of the lifetime after the new holder appears; the test waited 300 ms of a possible 500). It failed once in a full run here; it now waits for the count.
- Versions (looked up 10 Dec 2026): Node 26.13.1 to 26.15.0 in the `Dockerfile` (security release of 9 Dec, 17 CVEs; the official image tag exists), Caddy 2.11.7 to 2.11.9, Prometheus 3.13.5 to 3.13.7 (LTS line), Alertmanager 0.35.0 to 0.35.1, Loki 3.7.9 to 3.7.11; `ci.yml` and `docs/DOCKER.md` follow.

### Verified here (Node 26.15.0)

- 68 non-server test files, 854 tests; server tests 353 passed against Valkey 9.2.2 and Redis 7.0.15, 34 skipped (PostgreSQL ones, none installed). Typecheck, lint, Prettier clean.
- promtool 3.13.7: 23 rules, unit tests; six deliberate breaks of the new expressions were each caught. `check_deploy.py` with Caddy, promtool, amtool and Loki; `check_front_door.py` through Caddy 2.11.9.
- End to end, not part of the repo: two built servers, Valkey, Prometheus 3.13.7 and Alertmanager 0.35.1 with the repo's rules (`for:` cut to 6 s). Quiet when healthy; frozen store: two `BackplaneDown`, `NoJanitor` suppressed; recovery clears and leaves one holder and one database-size series; a second key prefix: `TwoJanitors`; a killed process: `ServerDown` only; the new inhibition mutes only the same instance. All 61 dashboard queries ran.

### Not done

- `TetrizzRoomsAbandoned` and `TetrizzLeaseLost` were only exercised by rule unit tests, not by a real stall.
- No panels for the cluster metrics themselves (holder, store up, adopted rooms).
- Docker not available: no image was built or started (`deploy-stack` in CI does that).
- Newer minor releases seen and left: Grafana 13.4.0 (pinned 13.3.1), Alloy 1.22.1 (1.21.2), node exporter 1.13.1 (1.12.1). PostgreSQL 18.7 and Valkey 9.2.2 are current.

### Notes for 8g-3c-4

- `deploy/prometheus/prometheus.yml` scrapes the one static target `server:8787`. A cluster compose file needs each process scraped by itself (`dns_sd_configs` on the service name), or the cluster rules see only one of them.
- Shared PostgreSQL (`DB_DRIVER=postgres`) and a Valkey with a password; leave `POD_ID` unset; the front door must send `/ws` and `/api` to any of the processes.
- Real SIGTERM and `kill -9` against child processes are still to do; the tests call `shutdown()` and `crash()`.

## Phase 8g-3c-2 - jobs that run on one process at a time (done)

Built in a chat of 10 Dec 2026 from the Phase 8g-3c-1 zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3c-2). Delivered as `TetriZZ_phase8g3c2.zip` with `TetriZZ.html` (rebuilt with `build:single`; no file of `apps/web` changed). Versions, all looked up live: Node 26.14.0 (the latest LTS; the npm registry has nothing newer, and the security release announced for 9 Dec 2026 was not out), installed from the npm `node` package into a local prefix; Redis 7.0.15 from apt; Valkey 9.2.2 built from source (the tags 9.2.3, 9.2.4 and 9.3.0 do not exist). No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts`.** `LeaseStore` with `acquire(name, holder, ttlMs)` (takes a free lease, extends the holder's own, refuses another holder's; resolves to whether the caller holds it afterwards) and `release(name, holder)` (only for the holder). `Backplane.leases?` is optional. `createMemoryLeaseStore(clock)` for tests. A claim that happens once (the digest of a day) is the same call that nobody renews.
- **`apps/server/src/backplane-redis.ts`.** `RedisBackplane.leases`: key `{prefix}:lease:<name>` holding the holder's id; one script takes or extends (`SET ... PX` when free, `PEXPIRE` for the holder, 0 for another), one script deletes only for the holder. Arguments are checked (name, holder, a lifetime of at least 1 ms, rounded up). A store that cannot answer makes both calls reject.
- **`apps/server/src/lease.ts` (new).** `createLease` keeps one named lease for this process: an attempt at once and then every third of the lifetime (never more often than every 250 ms), concurrent attempts share one question. `held()` is judged by the clock: true only while the last successful answer is inside its lifetime, counted from before the question was sent. A refusal ends holding at once, a store that cannot be asked changes nothing until the lifetime is over (then `onLose` runs at the next attempt). `stop()` gives the lease back (cut at 3 s) and never takes it after that.
- **`apps/server/src/janitor.ts`.** `mayRun` (the gate on both timed passes) and `takeOver()` (settle pass then live pass now; does nothing before the first scheduled run, because that run is the same thing, and nothing when the janitor is off). Ad-hoc `rollup(day)` (used by the digest) is not gated.
- **`apps/server/src/app.ts`, `config.ts`, `alerts.ts`, `metrics.ts`.** With a backplane that has `leases` and a database the app makes the `janitor` lease (holder: the process id) and starts it with the janitor; the janitor's `mayRun` is the lease's `held()`; acquiring calls `takeOver()`. `shutdown()` gives the lease back first thing (alongside the hand-over of rooms) so the next process does not wait for it to run out; the app exposes `janitorLease`. The digest: `claimDigest(day)` takes `digest:<day>` for 2 days under this process's id; the first process wins, the others set that day as done; a store that cannot be asked leaves the day open and the next check (every minute) asks again. Setting `LEASE_SECONDS` (15, from 3 to 300). Metrics `tetrizz_lease_held{lease}`, `tetrizz_lease_acquired_total`, `tetrizz_lease_lost_total`, `tetrizz_lease_failures_total` (no store commands at a scrape; they read local state).
- **`docs/SERVER.md`, `CHANGELOG.md`.** The setting and the paragraph "Jobs that run on one process at a time".

### Tests

- `tests/helpers/lease-contract.ts` (6 tests, run by the memory store in `tests/unit/lease.test.ts` and by Redis on Valkey and on Redis): first holder wins and keeps it, leases are independent, an unrenewed lease runs out, a renewal counts from the moment it is asked, release only for the holder, 20 simultaneous holders give exactly one winner.
- `tests/unit/lease.test.ts` (13 on `createLease`): acquire once and renew without telling again, refused while another holds it, loses it when the store says so, keeps holding through a dead store until its own lifetime is over and takes it again when the store returns, a slow answer does not stretch the lifetime, concurrent attempts are one question, stop gives it back and later calls do nothing, an attempt in flight does not win after a stop, a release that never answers is cut at 3 s, a failing release is reported, the timer, the 250 ms floor.
- `tests/server/backplane-redis.test.ts` (6 per store besides the contract): key, value and expiry, expiry moved by a renewal, release by another holder leaves it, two processes, invalid arguments write nothing, a fractional lifetime rounded up, leases do not touch rooms or the public list, a dead store rejects.
- `tests/server/janitor.test.ts` (4): nothing runs while another process holds the lease and runs when it may, `rollup` ignores the gate, `takeOver` only after the first run, not on a disabled janitor. `tests/server/alerts.test.ts` (1): the digest only where the claim is won, once per day, asked again after a store error. `tests/unit/server-config.test.ts` (1): `LEASE_SECONDS`.
- `tests/server/server-cluster.test.ts` (5 per store, real servers and sockets): one of three servers holds the lease and runs the jobs, the others run nothing, and when the holder stops the next takes it and runs both passes within seconds (timers of a minute, so only a take-over can do it); a crashed holder's lease passes on and a 5 ms sampler never sees two holders; `/metrics` shows who holds it; one digest from three servers and none from a fourth that looks later; no lease for a lone server or one without a database.
- Ten deliberate breaks, each failing at least one test (the file was restored after each): the janitor ignoring `mayRun` (4), the lease script giving the lease to anyone (14), release without a holder check (4), `held()` ignoring the clock (3), `stop()` not releasing (4), the lifetime counted from the answer (1), no digest claim in the app (2), the digest sent without winning the claim (1), no take-over on acquire (2), the claim not retried after a store error (1).

### Checked

- `tsc` clean in all workspaces, ESLint 0 errors (77 warnings, as before), Prettier clean. `vitest`: `tests/server` 15 files, 352 passed and 34 skipped (PostgreSQL) with `TEST_REQUIRE_STORE=1` on Valkey 9.2.2 and Redis 7.0.15 (313 before); the rest 68 files, 854 passed (834 before). The single-file page and the server bundle build; the page contains none of the new names.
- Not run: the browser checks (no file of `apps/web` changed), the CI jobs `deploy-stack`.

### Decisions (mine; the owner can overrule them)

- **One lease for the janitor, a claim per day for the digest.** A leader for everything would also move the digest, but a new leader would not know that the old one had sent it; the claim in the store does. Per-process conditions (a slow event loop, an error burst, a database error) are still reported by each process that sees them.
- **The figures that the janitor keeps (database size, counts, today) exist only on the holder.** The other processes export no series for them (the gauges are removed when there is nothing to say), so Prometheus sums or takes the maximum across processes. After a change of holder the new one fills them at its take-over.
- **A holder that is replaced loses its retention tightening.** The budget level lives in the janitor's memory; the new holder starts at level 0 and tightens again at its first settle pass if the database is still over budget (it purges once per step, as before).
- **Two holders for a moment are allowed**, because the passes are safe to repeat; the lease only avoids doing the work N times and sending N budget alerts.
- **Lifetime 15 s, renewed every 5 s.** A busy process that misses three renewals loses the jobs; that is cheap, unlike a room's owner.
- **A digest claimed by a process that then dies is lost for that day** (nothing re-sends it).

### Not done, and not tried

- **The Prometheus rule and the Grafana panel for "janitor stalled"** (see the Next line of the Status block): per-process, so wrong with a lease. Fix is `max by (exported_job)` in both; needs `promtool` to run the rule tests.
- A real SIGTERM to a real child process and a real `kill -9` (the tests call `shutdown()` and `crash()`): 8g-3c-4.
- PostgreSQL with two janitors overlapping (the tests use in-memory SQLite per process); the rollups are upserts and the passes are repeatable, but this was not run here.
- A lease against a slow store (rather than a dead one).

### Notes for 8g-3c-3

- Cluster alerts worth adding to `deploy/prometheus/rules/tetrizz.yml`: no process holds the janitor lease (`max(tetrizz_lease_held{lease="janitor"}) == 0` for a few minutes while the database is on), more than one holds it for long (`sum(...) > 1`), `rate(tetrizz_lease_lost_total[10m]) > 0` often (a store or a pod that stalls), `tetrizz_rooms_abandoned_total` and `tetrizz_rooms_adopted_total` rising, `tetrizz_backplane_up == 0`. Notifications carry no process name yet: add the pod id to the notifier's lines before alerts from several pods can be told apart.

## Phase 8g-3c-1 - a stopping process hands its rooms over (done)

Built in a chat of 9 Dec 2026 from the Phase 8g-3b zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3c, which was split in four: 3c-1 the hand-over, 3c-2 the lease, 3c-3 alerts, 3c-4 compose and kill tests). Delivered as `TetriZZ_phase8g3c1.zip` with `TetriZZ.html` unchanged (no file of `apps/web` changed).

### What changed

- **`apps/server/src/backplane-redis.ts`.** `RedisBackplane.handOver(): Promise<number>`. It runs one `renew()` (every room and snapshot gets a full `DIRECTORY_TTL_MS`, and a snapshot the store lost is put back), then sets `draining` and the new `handedOver`, clears the held maps (nothing is reported as lost afterwards), stops both timers, waits (at most 1 s) for commands in flight, and deletes the heartbeat key. Each wait on the store is cut at `HAND_OVER_WAIT_MS` (3 s), so a store that cannot answer does not hold up a stop. The rooms stay in the directory under this process's id, which is now a stopped process, so `deadPods` says so at once and both the sweep and a join adopt them. `heartbeat()` does nothing once handed over, and `close()` keeps the process in the `pods` registry after a hand-over (a release still removes it), because `orphans()` reads that registry; `tzForgetPod` forgets it once its index is empty.
- **`apps/server/src/config.ts`, `app.ts`.** Setting `HANDOVER_ON_STOP` (on by default). `shutdown()` calls `handOver()` before `endAttached()` and the closing of its own pages (the heartbeat must be gone before any page is told to reconnect, or the page's join would find a live owner), logs how many rooms were left, and otherwise calls `drain()` as before. `/readyz` already answered 503 while stopping.
- **`docs/SERVER.md`, `CHANGELOG.md`.** The setting, the paragraph "Stopping a process" and the notes on `POD_ID`.

### Tests

- `tests/server/backplane-redis.test.ts` (7 new, on Valkey and on Redis): the others adopt at once with the heartbeat gone and the rooms listed; no heartbeat and no renewal afterwards, a second call does nothing; a full lifetime for rooms and snapshots and a lost snapshot put back; the registry entry stays after `close`; a process with no room still goes; a dead store does not hold the stop up.
- `tests/server/server-cluster.test.ts` (3 new, 1 changed, real servers and real sockets): a host and a guest are told to reconnect, rejoin through two other servers with the host role and every seat back, with no sweep and no heartbeat wait (a 30 s heartbeat and a 60 s sweep); another server's own look finds the rooms of a stopped one (0.3 s look, 30 s heartbeat); a lone server's room lives through a restart. The old stop test now runs with `HANDOVER_ON_STOP=off`.
- `tests/unit/server-config.test.ts`: the setting.
- Five deliberate breaks, each failing at least two tests (the file was restored after each): the heartbeat guard removed, the registry entry always removed on close, the final renewal removed, the held maps not cleared, `shutdown()` back to `drain()`.

### Checked

- `tsc` clean in all workspaces, ESLint 0 errors, Prettier clean. `vitest`: `tests/server` 15 files, 313 passed with `TEST_REQUIRE_STORE=1` on Valkey 9.2.2 (built from source, as in 8g-2b) and Redis 7.0.15; the rest 67 files, 834 passed. The 34 skipped tests need a PostgreSQL server, which this machine does not have.
- Node 26.14.0 (the latest LTS, looked up on 10 Dec 2026; the December security release is not out yet).

### Decisions (mine; the owner can overrule them)

- **On by default.** With a shared store the whole point of a rolling update is that rooms survive; `HANDOVER_ON_STOP=off` returns to the earlier behaviour.
- **A fixed `POD_ID` can still lose rooms at a restart** that is faster than a sweep or has no other process: the startup look removes rooms left under its own id (8g-3b). A random id (the default; a Deployment's pod name) is not affected, since the new process has a new id.
- **No metric for rooms handed over:** the process that counts them is the one that stops. They show as `tetrizz_rooms_adopted_total` on the processes that take them, and in the log line "rooms left for the other processes".

### Not done, and not tried

- A `preStop` wait, so that the Service stops routing before the process stops, belongs to the chart (8g-4); `/readyz` answers 503 from the first moment of the stop.
- A real SIGTERM to a real child process (the tests call `shutdown()`): 8g-3c-4.
- A hand-over while the store is slow rather than dead was not tried.

### Notes for 8g-3c-2

- Which jobs must run once: the janitor (roll-ups, retention) and the evaluation of the owner's alerts (`alerts.ts`, which feeds the notifier), or the owner gets the same message from every pod. A lease is a key with `SET NX PX` renewed by its holder and taken by another process once it expires; it needs the store only when `BACKPLANE=redis`, and one process always holds it otherwise. A process that is stopping must release it.

## Phase 8g-3b - the Redis implementation of failover (done)

Built in a chat of 9 Dec 2026 from the Phase 8g-3a zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3b). Delivered as `TetriZZ_phase8g3b.zip` with the single-file page `TetriZZ.html` (unchanged; it contains none of the new code). Versions, all looked up live: Node 26.14.0, the latest LTS (released 2026-11-30; the security release announced for 9 Dec 2026 was not out), installed from the npm `node` package into a local prefix; Redis 7.0.15 from apt; Valkey 9.2.2 built from source (9.2 became generally available on 19 Nov 2026; the 9.2.3 tarball does not exist and 9.2.2 does; GitHub's API was rate-limited, so the tags could not be listed). No new dependency.

### What changed

- **`apps/server/src/backplane-redis.ts`.** `RedisBackplane.failover` implements `Failover`. Keys (all with the `{prefix}` hash tag): a heartbeat `pod:<id>` (expiry `podTtlMs`, default 10 s, renewed every `beatMs`, default 3 s, together with `SADD pods <id>`), the registry set `pods`, an index set `pod-rooms:<owner>` of each owner's room codes, a snapshot `snap:<code>` (expiry as the room key, renewed with it). The claim, update and release scripts keep the index and the snapshot with the room; new scripts: `tzSaveSnapshot` (only while the caller owns the room), `tzAdopt` (one script: the old owner's heartbeat must be gone, the room's owner must still be the old owner, a snapshot must exist; it rewrites the owner of the stored value, takes the room off the public set, moves the index entry and returns the snapshot and the new value; a stopped owner's room that has no snapshot is deleted) and `tzForgetPod` (removes a stopped process from the registry only while its heartbeat is missing and its index is empty). `deadPods` is one `EXISTS` per process; `orphans` reads the registry, finds the stopped processes, picks codes from their indexes at random (`SRANDMEMBER`), drops index entries of rooms that expired or were adopted, and forgets stopped processes with nothing left; `adoptRoom` runs the script, reads the snapshot back with `parseSnapshot` and registers the room as held. `onLost` handlers run (once per room, through `lose`) when `updateRoom`, `saveSnapshot` or a renewal finds another owner. New on the object: `heartbeat()` (sends the heartbeat now; when the heartbeat had lapsed and rooms are held it renews at once, which tells a paused process within one beat), `crash()` (every timer stops and both connections are cut, nothing is released: for tests and drills). `close()` takes the heartbeat and the registry entry away. The first heartbeat of a process removes the rooms that an earlier process left under the same id (see Decisions). Exports `parseSnapshot`, `ownerOfStored`, `POD_TTL_MS`, `POD_BEAT_MS`.
- **`apps/server/src/config.ts`, `app.ts`, `metrics.ts`.** Settings `FAILOVER_SWEEP_SECONDS` (3, from 1 to 60) and `POD_TTL_SECONDS` (10, from 3 to 300; the heartbeat is renewed at a third of it). With a failover backplane the app runs `rooms.sweep()` on a timer: never overlapping, skipped while the store is down or the server is stopping, stopped first thing at shutdown. Counters `tetrizz_rooms_adopted_total`, `tetrizz_rooms_abandoned_total`, `tetrizz_links_ended_total` (0 without a failover backplane).
- **`packages/protocol/src/backplane.ts` (the in-process cluster).** Made to behave as the contract says: `onLost` is told once, at the next `updateRoom` or `saveSnapshot` or at `revive`, and never about a room the process did not hold (the old code told `revive` nothing, because adoption removed the claim); a process that was never started counts as stopped; an adopted room is `present: false`.
- **Tests.** `tests/helpers/failover-contract.ts` (new, 9 tests, run by the in-process cluster in `tests/unit/failover.test.ts` and by Redis on Valkey and Redis): adoption exactly once and only from a stopped owner, unknown processes count as stopped, snapshot and directory entry survive an adoption and a second death, an adopted room is not listed, a snapshot from a non-owner is refused and its code freed, a released room is nobody's orphan, the orphan limit, 25 rooms each given to one of two simultaneous adopters, `onLost` once through an update, a snapshot or a release, and not for a room never held. `tests/server/backplane-redis.test.ts` (per store): heartbeat kept, run out for a crashed process, taken away by `close`; a stopped process is forgotten once its rooms are adopted and not while it has rooms or came back; the snapshot lives and dies with the room and a stale index entry is no orphan; everything lost by the store is put back (room, snapshot) without being taken for a loss; a paused process finds out at its next heartbeat; leftovers of an earlier process with the same id are removed; an unreadable or foreign snapshot is not run and its code freed; never adopts from itself; a store that cannot answer makes `deadPods`, `orphans` and `adoptRoom` fail instead of calling anyone stopped; two parser unit tests. `tests/server/cluster-redis.test.ts`: three real room models on real Redis, one crashed, adopted, both players rejoin through another process, events flow. `tests/server/server-cluster.test.ts`: three real servers, one crashed, the timer adopts by itself, the players rejoin, the metric reads 1 on the adopter and 0 on the other. `tests/unit/server-config.test.ts`: the two settings.

### Decisions (mine; the owner can overrule them)

- **Setting names follow the house style of seconds** (`FAILOVER_SWEEP_SECONDS`, not the `SWEEP_MS` of the 8g-3a notes), and the heartbeat expiry is a setting too (`POD_TTL_SECONDS`) because a busy or throttled pod needs it longer and the tests need it shorter. The beat is a third of it, at least 250 ms.
- **Dead means the heartbeat is gone**, as decided in 8g-3a. A command that fails or a pipeline answer that is an error is never read as "stopped": it throws, and `sweep()` reports it and ends nothing.
- **Orphans are picked at random** so that processes that look at the same moment tend to take different rooms; the script still decides.
- **The snapshot is kept in memory beside the listing** and rewritten at every renewal, so a store that lost everything gets rooms and snapshots back from their owners.
- **An id that is reused is not adopted from; its leftovers are removed.** A restarted process with a hand-set `POD_ID` keeps a live-looking heartbeat, so nobody would adopt its old rooms and they would block their codes for a minute. The first heartbeat removes the rooms under its own id that it does not hold and is not claiming. The default id is new at every start, so this matters only for a set `POD_ID`; two live processes with one id are a mistake (documented).
- **A paused process is found out as early as it can be:** `updateRoom`, `saveSnapshot`, a renewal or a heartbeat that finds its own heartbeat lapsed.
- **No cap on a snapshot's size:** a frame is at most 64 KB (`SERVER_MAX_FRAME_BYTES`), so settings are too.
- `tetrizz_pods_dead` was not added (a gauge would cost store commands at every scrape).

### Checked

- `tsc` clean in all five workspaces, ESLint 0 errors (77 warnings, 78 before), Prettier clean. `vitest`: `tests/unit` 67 files, 833 passed (825 before); `tests/server` and `packages`: 240 passed, 35 skipped as before (216 before; with Redis only). With `TEST_REQUIRE_STORE=1` on Valkey 9.2.2 and Redis 7.0.15 together, the three Redis files (`backplane-redis`, `cluster-redis`, `server-cluster`) pass 114 tests. Both web builds and the server bundle build; the single-file page contains none of the new names.
- Fourteen deliberate breaks, each applied to the file and each failing at least one test (the file was restored after each): adopt without the heartbeat check (1 failed), without the owner check (3), leaving the old index entry (1), not adding the new one (1), leaving the adopted room on the public list (1); no heartbeat timer (1); no `onLost` from an update (1); renewal without the snapshot (1); no leftover removal (1); snapshot saved by a non-owner (2); release that keeps the snapshot (2); `close` that keeps the heartbeat (1); orphans that offer stale index entries (1); the app without its sweep timer (1).
- Not run: the browser checks (no file of `apps/web` changed), `check_server_real.py` (Chromium is not installed here), the CI jobs `deploy-stack`.

### Not done, and not tried

- **The guard of `tzForgetPod`** (a stopped process that came back between the look and the removal is kept) is not covered by a test: it is a race of a few milliseconds. The script does the check inside one call.
- **Redis Cluster** was not tried (the keys carry the hash tag and the scripts declare their keys, as in 8g-2b).
- **A pod's heartbeat can lapse under a long stall** (more than `POD_TTL_SECONDS` without the event loop running). The process then loses its rooms to others and finds out; its players reconnect. This is the intended trade, and the setting is there to tune it.
- Drain that hands rooms over, one-process-at-a-time jobs, alerts, `compose.cluster.yaml`, tests with killed real processes: 8g-3c.

### Notes for 8g-3c

- `app.shutdown()` calls `backplane.drain()`, which releases the rooms (and now their snapshots and index entries). To hand rooms over instead: write the snapshots, take the heartbeat away, let the other processes adopt (`sweep`) or hand each room to a named process; the players' seats are already held by the adoption path, so the pages reconnect as after a crash. `close()` already takes the heartbeat away.
- Alerts worth adding: `tetrizz_rooms_abandoned_total` rising (a process is being taken for stopped: raise `POD_TTL_SECONDS`), `tetrizz_rooms_adopted_total` rising (processes die), `tetrizz_backplane_up` 0.
- A kill test with real processes: start two or three servers on one store, create rooms, `kill -9` one, wait `POD_TTL_SECONDS` plus a sweep, and check that players rejoin through another process. `crash()` is the in-process version.
- `POD_ID` for pods: the pod name of a Deployment is new at every start; a StatefulSet name is not, and then the leftover removal applies.

## Phase 8g-3a - failure handling in the room model (done)

Built in a chat of 8 Dec 2026 from the Phase 8g-2b zip (the owner said "continue"; the recommended step was the "Next" line, 8g-3). It was split in three because the whole of 8g-3 (snapshots, adoption, drain, leases, metrics, alerts, `compose.cluster.yaml`, pod-kill tests) does not fit one chat: **8g-3a** is the room model and the in-process cluster (this part), **8g-3b** the Redis implementation and the server's wiring, **8g-3c** drain, leases, alerts, compose and real-process tests (`docs/PLAN.md` has the three rows). Delivered as `TetriZZ_phase8g3a.zip` with the single-file page `TetriZZ.html` (unchanged; it contains none of the new code). Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; the security release announced for 9 Dec 2026 was not out), installed from the npm `node` package into a local prefix. Redis 7.0.15 from apt; Valkey was not built this time (nothing here needs it yet). No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts`.** New `RoomSnapshot` (code, host, seed, rules, the stored password form, visibility, created time, the roster), `Orphan` and `Failover`: `saveSnapshot(code, owner, snapshot)` (only while `owner` is still the owner), `deadPods(ids)`, `orphans(limit)`, `adoptRoom(code, from)` (atomic; returns the snapshot, or null when `from` is not the owner or is not dead; a dead owner's room that has no snapshot is removed from the directory) and `onLost(handler)` (the directory shows another owner for a room this process still runs). `Backplane.failover` is optional and present only with a bus. The in-process cluster has `kill(podId)` (no heartbeat, messages to and from it dropped, rooms left in the directory), `revive(podId)` (resets, and `onLost` for every room that was adopted meanwhile) and `isAlive`.
- **`packages/protocol/src/server-room.ts`.** Every change the directory is told of also writes a snapshot (`syncListing`). `sweep()` (never rejects, returns `{ adopted, linksEnded, attachedEnded }`): pages of this process linked to a room of a stopped process are ended (they reconnect and join again), pages of a stopped process that this process ran are let go quietly (their seats are held), and up to 25 rooms of stopped owners are adopted. A join that finds the directory's owner stopped adopts the room itself and seats the page (one extra `deadPods` call per cross-process join; if another process adopted first it asks the directory once more). An adopted room has every seat held for a fresh grace period (the host's too), is listed as `present: false` until someone returns, and the directory is told. `abandonRoom` (from `onLost`): the room is dropped here, its pages are cut off (their front is told `drop`), the directory is not touched. `failoverStats()` (adopted, abandoned, linksEnded). `startHold` is the old hold timer, now shared by a lost connection and an adopted seat.
- **`tests/unit/failover.test.ts` (new, 13 tests).** A locked public room with a host on one process and a guest on another, rules changed and a seat marked ready; the host's process is killed; one process adopts and the other lets go of the guest; both seats are held, the room is not listed, the directory names the new owner; both players reconnect through a third process, take their seats, the password is the last one set, the rules and seed are kept and events flow across processes. A stranger is refused with the old password and let in with the new one. A join that arrives before any sweep adopts the room itself and nobody adopts it twice. The grace period frees the code. A stopped front: the owner holds the guest's seat. A join waiting for a stopped owner is ended by the sweep. A paused process that comes back loses its room (`onLost`) and the new owner's room is untouched; the same through its next change without the revive notice; a process nobody adopted from keeps its room. One process alone has nothing to sweep. The memory backplane's own failover contract: exactly one adoption, only from a stopped owner, a snapshot from a non-owner is refused (and the code is freed), the orphan limit.

### Decisions (mine; the owner can overrule them)

- **A process is dead when its heartbeat is gone, never because a message to it failed.** A slow process keeps its rooms; if it comes back after being adopted from, it finds out (`onLost`) and ends its copy. Seats and rules are never merged between two copies.
- **Adoption is by whoever looks first, atomically** (no election, no lease): the first sweep or the first join that meets the stopped owner. Spread of rooms over the survivors is by chance; a cap of 25 rooms per sweep keeps one process from taking everything at once.
- **Every adopted seat is held, the host's included.** Nobody is connected to an adopted room, so nobody is "present"; players take seats back by joining, as after a dropped connection. If nobody returns within the grace period the room ends as it would have after a restart.
- **The snapshot holds the stored password form (the hash), not the typed text.** The store must still be private and authenticated (the 8g-2a note about the bus holds for the snapshot too).
- **The sweep is driven from outside** (`rooms.sweep()`), not by a timer inside the model, so tests move time themselves and the server picks the interval (8g-3b).
- A snapshot is written on every change, one extra command per change; the room cap, limits and the janitor are still per process (8g-3c for the janitor).

### Checked

- `tsc` clean in all five workspaces, ESLint clean on the touched files, Prettier clean. `vitest`: 67 files in `tests/unit`, 825 passed (812 plus 13); `tests/server` and `packages`: 216 passed, 35 skipped (the PostgreSQL-only tests and the require-store check, as before). The existing cluster, backplane and stop tests pass unchanged. Both web builds and the server bundle build; the single-file page contains none of the new names.
- Seven deliberate breaks, each applied to a copy of the model and each failing at least one test: snapshot never written (6 failed), no `onLost` handler (2), links to a stopped owner kept (2), no adoption on join (1), adopted seats not marked away (1), adopted seats not held (1), pages of a stopped front kept (1). The file was restored byte for byte after each.
- Not run: the browser checks (no file of `apps/web` changed), `check_server_real.py` (Chromium is not installed here), the Redis-backed cluster tests against Valkey (only Redis 7.0.15 was available, and those tests were not changed).

### Not done, and not tried

- **No Redis code.** Nothing sets a `failover` on a real backplane, so a deployed server never adopts: 8g-3b.
- **A page that is connected to a stopped process notices only when its socket closes** (the page reconnects by itself, as for any dropped connection). Nothing makes the front ping owners; the sweep is what ends links.
- **Latency of a death is the heartbeat's expiry plus one sweep interval** in a real deployment (10 s and 3 s are the plan); in tests it is zero.
- **A room that its owner released while a sweep was reading it** (race between `orphans` and `adoptRoom`) is handled by `adoptRoom` returning null; not simulated with a slow backplane.
- Drain on SIGTERM, one-pod-at-a-time jobs, alerts, `compose.cluster.yaml` and tests with killed real processes: 8g-3c.

### Notes for 8g-3b

- Keys, all with the `{prefix}` hash tag: a heartbeat `pod:<id>` (PX about 10 s, renewed every 3 s), a registry set `pods`, an index set `pod-rooms:<id>`, a snapshot `snap:<code>` (PX as the room key, renewed with it). The claim and release scripts add and remove the index entry; the adopt script takes `from`'s heartbeat key as a declared key, checks the room's owner is `from` and the heartbeat is missing, rewrites the room value for the new owner (the value is `<owner>|<json>`; the JSON has `owner` too), moves the index entry and returns the snapshot. `orphans` reads the registry, finds the pods without a heartbeat and lists their index sets; the adopter removes a dead pod from the registry when its index is empty.
- `deadPods` is one `EXISTS` per pod (or a pipeline). A pod that is not in the registry counts as stopped.
- The renewal's `-1` result (another process owns the code) already exists: call the `onLost` handlers there.
- The contract in `failover.test.ts` ("the failover side of the memory backplane") is the model for a shared contract helper; the Redis version needs a hook that stops a pod's heartbeat without releasing its rooms (close the connection without `drain`, with a short expiry in the test).
- `apps/server`: a timer calling `rooms.sweep()` every `SWEEP_MS` (3 s, a setting), only with a failover backplane; metrics from `failoverStats()` (`tetrizz_rooms_adopted_total`, `tetrizz_rooms_abandoned_total`, `tetrizz_links_ended_total`) and `tetrizz_pods_dead` if cheap; document the new settings in `.env.example` and `docs/SERVER.md`.

## Phase 8g-2b - the Redis-compatible backplane (done)

Built in a chat of 8 Dec 2026 from the Phase 8g-2a zip. The owner said "continue and do what is recommended"; the recommended step was the "Next" line of the Status block, 8g-2b. Delivered as `TetriZZ_phase8g2b.zip` with the single-file page `TetriZZ.html` (the page is unchanged). Looked up live: Node 26.14.0 is still the newest 26.x on npm and 26 is LTS ("Lithium", since October 2026), and the Node security releases for 26.x, 24.x and 22.x are announced for 9 Dec 2026 (not out yet; `.nvmrc` says `26`, so the next install picks them up); `ioredis` 6.1.1 (2 Dec 2026; engines `>=20`; five dependencies); Valkey 9.2.1 is the newest tag (9.2.2 and 9.3.0 do not exist; GitHub's API was rate-limited here, so this is from the tag URLs and valkey.io's 19 Nov post); `redis` on npm is 6.4.0 and `iovalkey` 0.4.0 (not used). The newest Redis server was not looked up: the tests use Ubuntu's `redis-server` 7.0.15. Valkey 9.2.1 was built from source again (2 min 17 s on one core with `make -j2 BUILD_TLS=no MALLOC=libc`); a new chat must build or install it again (`TEST_VALKEY_BIN=<path>`).

### What changed

- **`apps/server/src/backplane-redis.ts` (new).** `createRedisBackplane({ url, podId, keyPrefix, ... })` returns the `Backplane` with a `FrameBus` plus `ready()`, `isUp()`, `onStatus()`, `held()`, `renew()`, `drain()`, `close()`, `idle()` and `activity()` (the last two let tests, and a graceful stop, know when everything sent has arrived). Directory: `{prefix}:room:<code>` = `<owner>|<json>` with `PX` 60 s, renewed every 20 s for held rooms (a missing key is put back; a code another process took meanwhile is reported once and dropped from the held set), and `{prefix}:public` (sorted set, score = created time). Four Lua scripts (claim, update/renew, release, drop-missing); all keys carry the hash tag `{prefix}`. The public list reads the set, `MGET`s the rooms, drops expired names, caches one second per process and coalesces readers; the process's own writes drop the cache at once. Bus: a command connection (`enableOfflineQueue: false`, `autoResendUnfulfilledCommands: false`, `maxRetriesPerRequest: 0`, 5 s command timeout) and a subscriber; one channel per process and one for broadcasts; a message is checked for its kind's required fields before it reaches the room model; a handler that throws is reported and does not stop the bus. Health: every 5 s `PING` plus a message to itself through the subscription; down on a closed connection, a failed publish or a missing echo; the reset handlers run once per gap, from a microtask, never inside a send; a send while down is dropped. RESP2 (`protocol: 2`). Errors are reported with the password cut out (`redactStoreError`); the address is never logged.
- **Settings (`config.ts`).** `BACKPLANE` (`memory` default, `redis`), `REDIS_URL` (`redis://` or `rediss://`, required with `redis`, **refused with `memory`** so a forgotten `BACKPLANE=redis` cannot silently run alone), `REDIS_KEY_PREFIX` (default `tetrizz`; letters, digits, `_`, `-`, because it is a hash tag), `POD_ID` (default host name + 6 random hex digits at every start). Listed in `apps/server/.env.example` and `docs/SERVER.md`.
- **Wiring (`app.ts`, `index.ts`, `metrics.ts`).** The server opens the backplane from its settings (or takes `deps.backplane`, for tests), passes it to `createReferenceServer` with an `onBackplaneError` that logs only the message, answers `/readyz` `503 {"status":"backplane-down"}` while it is down, and on shutdown first drains the directory, then calls the new `rooms.endAttached()`, then closes sockets, and closes the backplane last. New `ServerApp.backplane` and `links()`. Metrics: `tetrizz_backplane_up`, `tetrizz_backplane_rooms_held`, `tetrizz_room_links{kind}` (absent without a backplane). The startup log line names the kind, pod id and prefix.
- **`packages/protocol/src/server-room.ts`.** One addition: `ReferenceServer.endAttached()` sends `drop` to the front of every page this process runs for another process and closes them quietly, so a stopping process does not strand the pages of other processes (found by the first real-socket stop test: before it, the guest's page simply waited). Attached records now remember their front and link. Nothing else in the room model changed.
- **Tests.** New helpers `tests/helpers/store.ts` (starts Valkey and Redis on free ports; `TEST_VALKEY_BIN`, `TEST_REDIS_BIN`, else the PATH; `TEST_REQUIRE_STORE=1` turns a missing store into a failure), `backplane-contract.ts` (the contract, moved out of `backplane.test.ts` with the same four tests), `cluster-play.ts` (the pages and the random play, moved out of `cluster.test.ts` with the same 18 tests), `ws-client.ts` (the WebSocket client, moved out of `server-app.test.ts`, same 28 tests). New tests: `tests/server/backplane-redis.test.ts` (3 pure + 23 per store on two stores + 1 skipped unless `TEST_REQUIRE_STORE`), `cluster-redis.test.ts` (3 seeds + 1 on each store: the 350-step random play on one in-memory process against three processes over the real store, identical frames), `server-cluster.test.ts` (5 per store: three real servers, join across servers, one live connection per player, metrics, `/readyz` through a killed and restarted store, a stop), `tests/unit/cluster-stop.test.ts` (2), `tests/unit/server-config-backplane.test.ts` (6). 1,060 tests pass in all (812 in `tests/unit`, 248 in `tests/server` and the packages; 35 skipped: PostgreSQL-only and the require-store check); format check, lint (0 errors; the 77 warnings are in files this part did not touch) and typecheck are clean; the page and the server bundle build, and the built server was run as two real processes sharing the store (join across them, SIGTERM exits 0 and ends the other's page).
- **Deliberate breaks.** Six changes to the backplane, each making a test fail: plain `SET` instead of `SET NX` (4 failed), update without the owner check (3), release without it (2), no reset when the connection goes down (2), a broadcast that also reaches its sender (1), the list cache not dropped by an own claim (1).
- **Two faults the tests found in the new code.** (1) The clean-up script was declared with two keys, so with two or more expired rooms the extra keys were passed as arguments and the stale names stayed in the public set; it now takes the key count as its first argument. (2) The stranded pages above.

### Decisions (mine; the notes for 8g-2b gave the design)

- The Redis backplane lives in `apps/server`, not in `packages/protocol` (the protocol package stays free of the network and of `ioredis`).
- `POD_ID` is not shared state: a restarted process always gets a new default id, so a key or link under an old id can never be mistaken for the new process's.
- A room whose code another process took while the store was empty is dropped from the held set after one report; the room keeps running locally (split brain is 8g-3's to resolve).
- `TEST_REDIS_URL` (an external store) from the notes is not supported: the tests start their own servers, and the kill and restart tests need that.
- CI builds Valkey 9.2.1 from the tag (about a minute on a 4-core runner) and installs Redis from apt, without a cache action: I could not confirm the current major version of `actions/cache` from GitHub itself.

### Not done, and not tried

- **Not run: the CI change** (the workflow edit was not run anywhere), **the browser check `check_server_real.py`** (Chromium is not installed here and its download host is not reachable; the page is unchanged, and the single-process server is covered by `server-app.test.ts`), **a minimal access list for the store**, **a silent subscription** (a connection that stays open but delivers nothing; the echo check is written for it and not simulated), **that a cut-off command is not sent again** (`autoResendUnfulfilledCommands: false`), **two janitors on one PostgreSQL**, **Redis Cluster and Sentinel**.
- **Not covered yet (for 8g-3):** a process that dies is not noticed (front and owner keep each other's links until a frame finds nothing); rooms are not moved or snapshotted when their process stops; the janitor runs in every process; `MAX_ROOMS` is per process; the room list of other processes is up to a second old.

## Phase 8g-2a - the room model routes between processes (done)

Built in a chat of 8 Dec 2026 from the Phase 8g-1 zip. The owner said the Persian wording looked fine as far as checked (so that open item is closed until something turns up) and "continue"; the work is the first half of Phase 8g-2 (`docs/PLAN.md` 13.1). It was split because the Redis half needs its own live lookups, a real store to test against and the server's settings, and a new chat keeps both halves checkable. Delivered as `TetriZZ_phase8g2a.zip`, with the single-file page `TetriZZ.html` (unchanged). Node: looked up live (npm `node` lists 26.14.0 as latest (last changed 1 Dec 2026; the version 8g-1 used)), installed into a local prefix. No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts`.** New `BusMessage` (eight kinds) and `FrameBus` (`send(to, message)`, `broadcast(message)`, `onMessage`, `onReset`; delivery in order from one process to another, at most once). `Backplane.bus` is optional: a backplane that connects several processes has one, a single process has none and never routes. `createMemoryBackplane(podId, directory)` can share a directory; `createMemoryCluster()` makes several backplanes with a shared directory and a bus that delivers in order after the sender's call has returned, with `reset(podId)` (messages may have been lost), `pause()` / `resume()` (latency) and `inFlight()`.
- **`packages/protocol/src/server-room.ts`.** A join for a room this process does not run asks the directory (`findRoom`); a room of another process gets a link: the page's frames go to the owner as `frame`, the owner runs the page as a connection of its own (greeted already) and sends its frames back as `back`. The owner answers an `open` with `seated` (the page has a seat) or `left` (refused: the page has no seat, no link). `left` also follows a kick, a closed room or a `leave`; `drop` is the owner ending the connection (the front ends the page's too). A page that sends `leave` is free at once at the front (so a create or join right after it is not taken for one inside the old room). Creating always happens on the page's own process, which claims the code in the directory. New `ReferenceServer.links()` counts `{ remote, attached }` (both 0 without a bus).
- **One connection per player id, everywhere.** A `hello` broadcasts `evict`; every other process ends its connection with that id. Asking for another room broadcasts `release`; a process holding a seat for that player in another room gives it up (the local release rule of Phase 8a, made global).
- **Frames wait for the owner's answer.** After a join is passed on, the page's later frames queue (the mechanism of 8g-1) until `seated`, `left` or the end of the connection arrives, so a second `join` meets the outcome of the first as with one process. No answer in 10 seconds (`OWNER_ANSWER_MS`) ends the connection.
- **Lost messages.** `onReset` ends every connection that depended on the bus: the front tells each owner to close (it reaches it when the bus works again), the owner closes its linked connections quietly (seats are held, the grace period applies). A frame for a link the owner does not know is answered `drop`, so a front whose owner forgot its links finds out at the page's next frame and the page reconnects. Seats are never lost by a reset, only connections.

### Decisions (mine; the owner can overrule them)

- **Routing is in the room model, not in a layer around it.** The owner runs a linked page through the same `open` function as a real socket (`attach`-style preset: greeted, id known). One copy of the rules, and the differential test can compare a cluster with one process frame by frame.
- **The front parses every frame once and forwards the text unchanged.** The owner parses it again. Cost: one extra `JSON.parse` per frame; benefit: invalid frames end the connection at the front exactly as before, and nothing is re-serialised.
- **`evict` and `release` are broadcasts, not entries in the store.** No per-player registry with an expiry to keep correct; one small message per hello, per create and per join. At a few pods that is nothing.
- **The room password travels over the bus in clear** (the owner hashes and checks it, as the page sends it to a front in clear over TLS today). So the store must be on a private network and authenticated; the 8g-2b guide says so.
- **Per-address limits, the flood guard and the password budget stay per process** (decided now for 8g-2b to build on). Sharing them would put addresses, even hashed, into a store, against the rule that none is kept; the cost is that an abuser spread over N pods gets N times the budget. The room cap `MAX_ROOMS` is per process too. To be said plainly in the guide; the owner may overrule.

### What I checked

- `tests/unit/cluster.test.ts` (18 tests, new). Eleven cases: join, hear and be heard across processes; refused joins (password, wrong password, not found) pipelined while the bus is slow, in order, with no link left; leave then create in the same breath; kick of a linked page; the host leaving and the room handed on, then closed; a dropped linked page whose seat is held and taken back through a third process (and its hold timer gone); a second tab on another process replacing the first; a held seat released when the player asks for a room on another process; one code for one process and a public list from any process; lost messages (both directions); no bus at all. Seven more: the differential test (350 random steps: create, join with and without a password, leave, events, roles, host changes, kicks, settings, list, dropped connections, time; pages spread over three processes against the same pages on one; every page's frames equal, six seeds; the run must also really do things: more than 5 creates, 12 joins, 80 rosters, 10 events, 3 lists, 5 refusals and 5 closes) and a no-link-left check.
- Nine deliberate breaks, each applied to a copy and each failing at least one test: no `evict`; no `release`; frames not waiting for the answer (this one was MISSED at first, because the in-process cluster delivers everything in one burst; `pause()` / `resume()` and a pipelined test were added and it is caught now); no `left` after a refused open; no `drop` for an unknown link; `leave` not freeing the page; `onReset` ignored; a page's close not passed to the owner; no `left` after the seat is taken out.
- An early version of the test used join frames without `password`, which the parser refuses: every page was cut off and the differential test passed with two empty runs. Fixed, and the run is now required to do things (above).
- Two real faults of mine, found by the tests and fixed: (1) a second frame sent while a join was still being answered got a wrong `busy` (now the frames wait, `seated`); (2) after a reset the owner kept a linked connection for ever (the front dropped the link without telling it; now `close` is sent).
- Full gate: 76 test files, 985 passed, 34 skipped (967 before plus 18); no existing test was edited; Prettier clean; ESLint 0 errors; typecheck clean in all five workspaces; both web builds and the server bundle build. `check_server_real.py` (real pages in Chromium against the built single process server): all checks pass, A1 to J3.

### What I did not do

- No Redis code, no settings, no wiring in `apps/server`: that is 8g-2b. Nothing sets a backplane with a bus yet, so a deployed server behaves exactly as in 8g-1.
- Processes that die are not noticed. A front whose owner is gone keeps its links until the page sends a frame (and nothing answers); an owner whose front is gone keeps the linked connection. Both need a heartbeat per process and adoption of rooms: Phase 8g-3, as in the plan. In 8g-2b the directory entries get an expiry that the owner renews, so a dead process's codes are free after a minute.
- The real server was not run as several processes. 8g-2b does it (several `createServerApp` instances on real sockets with a real store).
- The browser checks other than `check_server_real.py` were not run: no file of `apps/web` changed.

### Notes for 8g-2b (the design is settled; client and store were looked up live)

- **Store and client, looked up live on 8 Dec 2026.** Valkey 9.2 was released 19 Nov 2026 (the tag 9.2.1 exists; 9.2.2 does not; Aiven still defaults new services to 9.1). Clients on npm: `ioredis` 6.1.1 (MIT, five small dependencies, from the Redis organisation, 6.1.0 on 23 Nov, RESP3 is the default since 6.0: pass `protocol: 2` for the widest compatibility), `redis` (node-redis) 6.4.0 (MIT, no dependencies, 6 MB unpacked), `iovalkey` 0.4.0, `@valkey/valkey-glide` 2.6.0 (native binary: it would not go into the single-file server bundle). The plan is `ioredis` (pure JavaScript, small, `defineCommand` for Lua) behind the `Backplane` interface, so changing client is one file; re-check versions when 8g-2b starts.
- **For tests here I built Valkey 9.2.1 from source** (`codeload.github.com/valkey-io/valkey/tar.gz/refs/tags/9.2.1`, 2.5 minutes with one core, `make BUILD_TLS=no MALLOC=libc`) and installed Ubuntu's `redis-server` 7.0.15 (apt) to prove both work; Ubuntu's `valkey-server` is 7.2.14. A new chat must build or install them again (nothing is kept between chats).
- **Directory in the store.** One key per room with an expiry (`PX`, 60 s, renewed by the owner every 20 s for the rooms it holds; the value is `<owner>|<json>`), a sorted set of the public rooms with someone connected (score = created time). Lua scripts for claim (`SET NX PX`, then `ZADD`), update and release (only when the stored owner is the caller), and a renewal script; all keys carry the hash tag `{tetrizz}` so the same scripts work on a cluster. The public list reads the sorted set, `MGET`s the rooms, drops (and `ZREM`s, inside a script that checks the key is still missing) the ones that expired; a one second cache per process with request coalescing keeps list polling from reaching the store.
- **Bus.** Two connections (commands, subscriber); one channel per process plus one for broadcasts; the envelope carries the sender's `podId`. A failed publish or a reconnect of the subscriber calls the reset handlers, once per gap and not from inside a send (a send while the bus is down is dropped, no loop). Commands do not queue while offline (`enableOfflineQueue: false`).
- **Settings:** `BACKPLANE` (`memory` default, or `redis`), `REDIS_URL` (may hold a password: never logged), `REDIS_KEY_PREFIX`, `POD_ID` (default: the host name plus a random suffix, so a restarted pod never reuses an old id; letters, digits, `.`, `_`, `-`). `/readyz` answers 503 while the backplane is down (the pod leaves the Service, its pages stay). `stop()` releases the pod's rooms from the directory.
- **Tests to write:** run `tests/unit/backplane.test.ts`'s contract against the Redis backplane on Valkey and on Redis (extract the contract into a helper and add one more entry; a test that finds no store binary or `TEST_REDIS_URL` skips); the bus over a real store (order, broadcast excluded from the sender, reset on a killed connection); the differential test of `cluster.test.ts` once more with real Redis backplanes behind three `createReferenceServer`s; several `createServerApp` instances on real sockets with `ws` clients; CI installs a store (`apt` valkey or redis) in the `check` job.

## Phase 8g-1 - the room directory behind a backplane interface (done)

Built in a chat of 7 Dec 2026 from the Phase 10e-4g zip. The owner asked where exactly to check the two open items of 10e-4g, then said "continue from progress file"; the first is answered under "Still for the owner" below, and the work was Phase 8g-1, the first part of `docs/PLAN.md` section 13.1. Delivered as `TetriZZ_phase8g1.zip`, with the single-file page `TetriZZ.html`. Node: looked up live (nodejs.org lists 26.14.0, released 2026-11-30, as the latest LTS; the security release announced for 9 Dec 2026 was not out yet) and installed from the npm package `node`. No new dependency.

### What changed

- **`packages/protocol/src/backplane.ts` (new).** The `Backplane` interface is what server processes would share: `claimRoom` (takes a room code for its owner; atomic), `updateRoom` and `releaseRoom` (only the owner's own listing is touched), `findRoom` and `publicRooms(limit)` (public rooms with someone connected, newest first, plus the total). Every method may return a promise (`MaybeAsync`). `createMemoryBackplane(podId)` keeps the directory in the process and answers at once. `RoomListing` holds what the directory knows of a room (code, owner, visibility, created time, locked or not, host name, player and spectator counts, mode, whether someone is connected); the password never reaches it. Exported from `@tetrizz/protocol`.
- **`server-room.ts`.** The room rules stay single-writer: the rooms themselves, the held seats and the connections are still in the process that owns them. A create claims its code through the backplane before the room exists, and a code another process holds is refused `exists`. The public list is answered from the backplane. The directory is told about a room after every roster push, after a settings change, and when a room is removed. New options `backplane` (default: the memory one) and `onBackplaneError`.
- **Frames wait behind a pending directory call.** While a create or a list waits for an asynchronous backplane, that connection's later frames are queued and handled in order afterwards; a connection with 64 frames queued is closed. A failed call answers the page `busy` and is reported through `onBackplaneError`; a page that leaves while its create waits does not keep the code. With the memory backplane nothing is ever pending, so one process answers inside the same call as before.
- **`tests/harness/check_server_real.py`, lines 275 and 276.** The check waited for a selector with the literal text `GUESTY_ID` instead of the guest's id, so group D could not pass whatever the server did (the check had not been run since player ids became derived values). It now uses the constant. I did not run it on the old code, so I cannot say it was failing before; it reads as a plain script mistake.

### Decisions (mine; the owner said nothing against the defaults of `docs/PLAN.md`)

- What is behind the interface in 8g-1 is the directory. The frame bus between processes, one live connection per player id across processes (today a second connection with the same id ends the first) and releasing a held seat across processes come in 8g-2 with their first user, so that the interface is not guessed twice.
- `findRoom` is in the interface and its contract tests, but the model does not call it yet; 8g-2's owner routing is its first user.
- The room cap (`maxRooms`) and the statistics stay per process; the plan already says metrics are summed by Prometheus.
- The Redis client library and the Valkey or Redis choice are looked up live when 8g-2 starts, because 8g-2 is the first part that needs them.

### What I checked

- `tests/unit/backplane.test.ts` (17 tests): one contract run against the memory backplane and against a wrapper that answers every call with a promise (so the 8g-2 implementation can reuse it as it is); the model with a held backplane (create waits, later frames stay in order, two creates of one code give one `created` and one `exists`, a page that left does not keep its code, failures answer `busy`, a failed update is only reported, the queue limit); and a 400-step random walk (create, join, leave, role changes, host changes, kicks, settings, drops, reconnects, the hold timer) that compares the list a page gets with the list the rooms themselves give after every step.
- Five deliberate breaks of the code (no sync after a settings change, none after a roster push, frames not queued, a gone page keeping its claim, no queue limit) each failed at least one test. The first attempt at the queue break did not apply (wrong line) and was redone.
- Full gate: 75 test files, 967 passed, 34 skipped; no existing test was edited; Prettier clean; ESLint 0 errors (the same 77 warnings as before); typecheck clean; the server bundle and both web builds build. The single-file page was rebuilt and contains none of the new code (searched for its names: no match).
- `check_server_real.py`: real pages in Chromium against the built server, 36 checks (A1 to J3), all pass.

### What I did not do

- The other browser checks (`check_*.py`), the screenshot comparison and CI were not run: no file of `apps/web` changed.
- Nothing yet sets a backplane in `apps/server/src/app.ts`: it still builds the memory one. The Redis-compatible implementation, the pod id from the environment and the routing are 8g-2.
- Nobody has read the Persian wording yet (below).

### Still for the owner

- **The quoting fault.** `apps/web/src/net/online-lobby.ts`, lines 1205 and 1211, inside `pe.innerHTML =` and `se.innerHTML =`: `font:700 11px/1 "Chakra Petch",sans-serif` sits inside a `style="..."` attribute, so the attribute ends after `font:700 11px/1 ` (read with a parser, not yet in a browser). The two headings then most likely lose their whole style (letter spacing, colour, upper case, margin, flex, and the small square before the text). It is in the v1.2.0 page too (`legacy/TetriZZ.html`, twice). On screen: Multi Player, Online, a room's lobby, the headings above the lists `onlinePlayerList` ("PLAYERS (n/4)") and `onlineSpecList` ("SPECTATORS (n)"). The fix is `\'Chakra Petch\'` inside the string; it changes the English page, so it is the owner's decision.
- **The Persian wording.** `apps/web/src/i18n/locales/fa.ts`, lines as in the 10e-4g zip: «رمز عبور» 714 to 762 (18 uses), «ورود» for joining 724 to 782 (13 uses), «رلهٔ پشتیبان» 779, the LAN steps 832 to 908 («پیشنهاد», «پاسخ»), key, mouse and gamepad names 933 to 954, clear names 608 to 613, «پایین‌ترین پشته» 681, «کیسهٔ تصادفی» 559, fumen messages 565 to 582, preset boards 479 to 507. My reasons for each choice are in the 10e-4c to 10e-4f sections of this file.
- Phase 10c-2 (the pointer-only parts) if the owner wants it.

### Notes for 8g-2

- Adoption needs one more directory call that is not in the interface yet: change the owner of a room from a dead pod to a living one, only if the owner is still the dead one (`adoptRoom(code, from, to)`), because `updateRoom` and `releaseRoom` refuse a writer that is not the owner.
- The model already asks the backplane only from `onCreate` and `onList`, through `viaBackplane`; owner routing for `onJoin` will use `findRoom` the same way.
- Contract tests: `backplane.test.ts` has the contract as a `describe.each` over a list of factories; the Redis implementation is one more entry.
