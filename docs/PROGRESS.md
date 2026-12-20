# TetriZZ refactor — progress log

> **Reading tip:** this file is meant to be read whole (about 30 KB). Finished phases older than the last two are in `docs/archive/` (see its README); look there only for a decision you need, with `grep`, never by printing a whole file. **At the end of a phase, move the sections older than the previous phase into the archive and shorten this Status block** (the owner asked for this on 14 Dec 2026; a test fails above 60 KB).

## Status

Finished phases, by era (the detail of each is in `docs/archive/`, see its README):

| Phases                        | What was done                                                                                                                                                                                                              | Archive                                              |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 0 to 6e                       | Safety net and harness, monorepo and build pipeline, formatting, CSS and JavaScript split into modules, shared rules in `packages/core`, performance, bot pace, the hidden tab.                                            | `PROGRESS-phases-1-7.md`                             |
| 7a to 7d-2                    | Network settings out of the source, the protocol package, `Transport` and `RoomBackend` interfaces, the Supabase channel, the page using the own server.                                                                   | `PROGRESS-phases-1-7.md`                             |
| 8a to 8f                      | The own server (`apps/server`), the database layer (SQLite, PostgreSQL), `/api/v1`, `/metrics`, the janitor, the notifier, the VPS stack, telemetry, the dashboards, public and private rooms.                             | `PROGRESS-phases-8a-8f.md`                           |
| 9a to 10e-4g                  | Offline-complete site, update flow, presets, accessibility, the string table and the Persian translation.                                                                                                                  | `PROGRESS-phases-9-10.md`                            |
| 8g-1 to 8g-4a                 | Kubernetes: the room directory behind a backplane interface, Valkey or Redis, failover and hand-over, the cluster Compose stack, CI fixes, images, the chart skeleton and the root of the repository tidied.               | `PROGRESS-phase-8g-1-to-4.md`                        |
| 8g-5                          | The page workload, the Ingress and Gateway API routes, network policies, autoscaling and TLS examples in the chart, and their checks.                                                                                      | `PROGRESS-phase-8g-5.md`                             |
| 8g-6a, 8g-6b                  | PostgreSQL by a CloudNativePG `Cluster` the chart makes (and its network policy); an in-chart Valkey for small installs.                                                                                                   | `PROGRESS-phase-8g-6a.md`, `PROGRESS-phase-8g-6b.md` |
| 8g-6c-1                       | SQLite for the lite mode: one pod, a volume, a backup CronJob and a restore script, in the chart.                                                                                                                          | `PROGRESS-phase-8g-6c1.md`                           |
| 8g-6c-2                       | PostgreSQL backups and restore through the Barman Cloud plugin, in the chart.                                                                                                                                              |
| 8g-7                          | Monitoring in the chart: ServiceMonitor, PodMonitor, PrometheusRule, dashboards, pod and backup alerts.                                                                                                                    | `PROGRESS-phase-8g-7.md`                             |
| 8g-8a, and two fixes after it | Kustomize base and overlays, Argo CD and Flux examples, the backup store moved from MinIO to Garage; the gravity increase, the pause menu with a game controller, wider option ranges and the decimals of the value boxes. | `PROGRESS-phase-8g-8a.md`                            |

The Status bullets of every phase, as they were, are in `PROGRESS-status-history.md`.

- **Phase 8g-8c (the Kubernetes guide): done, delivered as `TetriZZ_phase8g8c.zip` with `TetriZZ.html` (the page, the server and the chart's templates are unchanged; only text, comments and tests).** `docs/KUBERNETES.md` is the new guide; the Kubernetes text of `docs/DEPLOYMENT.md` moved into it and was corrected from the kind runs; a new test checks the guide against the chart. **CI has not run on it.** See "Phase 8g-8c" below.
- **Phase 8g-8b and the fix after it (the kind job, chart publishing, the restarts on a fresh install): confirmed green on a cluster.** The run of `TetriZZ_phase8g8b_fixes3.zip` (20 Dec 2026, the logs the owner sent) was green in every job but the informational screenshot comparison: both kind legs (1.34.11 and 1.37.0) in 7.2 and 7.6 minutes, **every server pod at `RESTARTS 0` on both versions** (all `1/1` 50 s after creation), 342 to 356 requests during each update or rollback and none failed, the player dropped two or three times per change and back in 0.1 s, the kill step, the backup and the restore all passed; `check` ran 95 test files (the start-up test included); the `chart` job ran with helm-docs 1.16.1. The release workflow's `chart` job has **not run** (it needs a tag). Pull request 14 (Vite 8.4.4) is in the zips; close it if it is still open. The detail is in the two sections below.
- **Next: (1) the owner runs CI on this zip (`check` has the new guide test; nothing else changed); (2) by the plan, 8g is complete except two items left on purpose: the Prometheus Operator part of the kind job (a Prometheus that scrapes the pods, the first live check of the metric names) and the GitOps examples read from the OCI chart (only after the first release tag, which must equal the version in `package.json`, now 1.2.0); (3) the next phase of the plan is 11 (comments, docs, CONTRIBUTING, license placeholder, CSS tokens and the `!important` cleanup, screenshot-gated), then 12 (full verification and delivery).** Plan: `docs/PLAN.md` 8 and 13.1.
- Plan: `docs/PLAN.md` (unchanged; the corrections below supersede it where they differ).

## Phase 8g-8b - the kind job and chart publishing (kind job green at the first run)

19 Dec 2026, from `TetriZZ_phase8g8a_fixes2.zip` (the owner said "continue from progress file"). The page, the server and the chart (templates and values) are unchanged. No Docker and no cluster in the sandbox, so **neither the kind job nor the publishing ran**; what ran is listed under "Checked here".

Versions looked up live on 19 Dec 2026 (GitHub's latest release of each repository, then the release files themselves): kind 0.33.0 (node images 1.34.11, 1.35.8, 1.36.4, 1.37.0, by digest), CloudNativePG 1.31.0, Barman Cloud plugin 0.16.0, cert-manager 1.22.0 (published 17 Dec, two days old: **if the first run fails in cert-manager, fall back to 1.21.4**), Traefik chart 43.3.1 (17 Dec), Garage image v2.6.0 (the quick start on garagehq.deuxfleurs.fr still names it), cosign-installer 4.1.4, attest-build-provenance 4.2.2 (a thin wrapper of `actions/attest`), Helm 4.3.3, kubeconform 0.8.0, kube-linter 0.8.3, helm-docs 1.16.0, promtool 3.17.0, Kustomize 5.8.3, Node 26.15.0, Valkey 9.2.2. The GitHub API allows 60 requests an hour from here and ran out: the action commits came from `git ls-remote`, which has no such limit. Helm, Kustomize and Valkey came from conda-forge, the rest from GitHub releases.

### First run in the test repository (19 Dec 2026, run 50512834772) and the fix

- **Both kind legs passed** (1.34.11 and 1.37.0), each in about 7.5 minutes from start to finish (the two images build in about 40 s with Docker's cache cold; the script itself takes about 6.5 minutes). Read from the logs, not just the "all good": 320 to 336 requests to the page and `/healthz` during each update or rollback, **0 failed**; the rolling update dropped the player 3 times (once per pod, each back in 0.1 s) and the rollback 2 times; the three server pods sat on three nodes; `helm test` passed in both installations; after the kill another pod held the room (the player was dropped once on 1.37.0 and not at all on 1.34.11, which is why that is not asserted); the initial backup of the chart and the manual one both reached `completed`; **the restored database had the row. Garage with Barman Cloud works** (`checksumWhenRequired: true` as the plugin documents; no change was needed), and the restricted Pod Security profile was accepted for every pod. cert-manager 1.22.0 worked, so the 1.21.4 fallback was not needed. The job did not lengthen CI: `check` took 2.5 minutes, the kind legs 7.5 in parallel.
- **The run was red because of `check`**: `tests/server/backplane-redis.test.ts` "forgets a room whose owner stopped renewing it" (on Valkey) found the second of two rooms still listed. The test claims GHOST and then SPIRIT with the same 250 ms lifetime, waits until GHOST is gone and then expects an empty list; SPIRIT lives a few milliseconds longer (the gap between the two claims). A test race, not a server bug: with a 60 ms pause between the claims put in on purpose the old assertion fails with the very message of the log and the new one passes. The test now waits for both rooms. The `regression-*`, `deploy-files` and `deploy-stack` jobs did not run in that run (they wait for `check`), so **they are still unseen in the test repository**.
- **A finding in the chart (not fixed)**: on the first install the three server pods show `RESTARTS 3` (both versions). The server exits when it cannot open the database at start (`apps/server/src/index.ts`), PostgreSQL needs about a minute, so Kubernetes restarts the container until it is up. Harmless, but it looks like a fault, and the chart's own pod-restart alert may fire on a fresh install. Two ways to fix it: the server retries the database for a while before it gives up (my pick: it helps every deployment, with a setting for how long, default about 60 s, and still a clear exit when the database never comes), or an init container in the chart waits for the database. Not done: it changes the server, which this phase did not.

### Second run (19 Dec 2026, evening) and the fixes

- **The kind job failed on 1.37.0 at "the pod that holds the room is killed": "no server pod says it holds the room"** (1.34.11 passed). Cause, from the log and a test against a real server on Valkey: the room of an earlier step stays in its pod for the seat grace period (30 s) after the players left (the probe read 1, then still 1 right after the probe stopped), and a rollout hands rooms over to other pods. So after the rollback one pod held two rooms (the old one and the new KILL room) and `run.sh` looked for a pod that held exactly one. On 1.34.11 the two rooms happened to sit on different pods. A flaw of the test, not of the server or the chart. Fix: `rooms_held` (every pod and its count, pods that are being deleted skipped, `?` for a pod that did not answer), `wait_no_rooms` (the kill step waits until no pod holds a room, at most three minutes, then starts its own), and `room_owner` takes the pod that holds exactly one. The counts are printed when no owner is found. `deploy-kind.test.ts` pins the order (`wait_no_rooms` right before the KILL probe). The three-pod update and rollback behaved the same on both versions again: 342 to 352 requests, none failed, the player dropped three times (once per pod), back in 0.1 s.
- **The informational screenshot comparison is red** (72 of 76 shots, worst 26%): fonts and rendering of the runner against the owner's machine; it has always been informational and is not in `ci-result`.
- **Vite 8.3.6 to 8.4.4** (Dependabot's pull request 14: the root `package.json` and the lockfile; 8.4.4 is npm's `latest`, published 15 Dec; Node 20.19 or 22.12 and up, ours is 26). Taken into this zip so the next zip does not fight the pull request; close it after merging or ignoring it. Built here: the multi-file build and the single-file build work; the single file is 2.4 KB smaller (the bundler's helper code changed); unit suite 93 files and 1239 tests, Prettier, ESLint (0 errors) and typecheck pass. **Not run here: the browser harness (no browser)**; the `regression-*` jobs of the next CI run are that check.

### What changed

- **`tests/kind/run.sh`** (the driver; `bash -n` and ShellCheck clean). Creates a kind cluster with four nodes, installs cert-manager, CloudNativePG and the Barman Cloud plugin (each a release file checked against the SHA-256 in `versions.env`, applied server-side), Traefik from its chart (NodePort 30080, mapped to port 8080 of the machine) and a Garage (the Deployment in `garage.yaml`, the configuration of `deploy/garage`, keys made with `openssl` at run time, none in a file). It makes the namespace `tetrizz` with the **restricted Pod Security profile enforced**, installs the chart from `values.yaml` with the images it built and loaded (`tetrizz-server:kind1`, `tetrizz-web:kind1`, and the same content tagged `kind2` for the update), and asserts: `/healthz` and the page answer through the ingress while `/metrics` and `/readyz` do not; the server pods are on at least two nodes; `helm test`; a room is held by one pod; then, each with a player connected, a **rolling update** and a **rollback** (no request to the page or `/healthz` may fail, every 0.2 s; the player must have been dropped at least once and come back with the host role), the **kill of the pod that holds the room** (`--grace-period=0 --force`; another pod must say it holds the room within two minutes); then a **backup** (the one the chart asks for and a manual `Backup`, after a row is written and the WAL is switched), and a **second installation** (`tetrizz-restore`, `database.cnpg.recovery` from the first Cluster's folder, `serverName: restored`) in which the row must be found. On any failure it prints the state of the cluster (nodes, pods, events, descriptions, logs of the pods, the operator, the plugin and Garage); the cluster is deleted at the end unless `KEEP_CLUSTER=1`.
- **`tests/kind/rollout-probe.mjs`**: a host and a guest in a public room that stay there while pods are replaced or killed. It takes both seats again when a socket closes (as the page does), requires the host role back, treats a refusal as a failure, and on SIGTERM checks an event both ways and the public list and prints `DONE reconnects=N worst_gap_s=S`. `check_cluster.mjs` (Compose) expects one dropped connection per loss, which a rolling update of three pods does not give, hence a second script.
- **The `kubernetes` job of `ci.yml`**: a matrix of the oldest Kubernetes the chart names (1.34.11) and 1.37.0, `fail-fast: false`, 40 minutes, no `needs` (runs beside `check`), images built with Docker's cache (`type=gha`, scopes `kind-server`, `kind-web`), kind and kubectl fetched and verified (kubectl is the cluster's version; its checksum is the one Kubernetes publishes beside it), then `bash tests/kind/run.sh`. It is in `ci-result`.
- **The `chart` job of `release.yml`**: after `verify` and `images`; `helm lint --strict`, `helm package --version $VERSION --app-version $VERSION` (the chart's version is the release's version; `Chart.yaml` keeps its placeholder), and on a real tag run only: `helm push` to `oci://ghcr.io/<owner>/charts`, `cosign sign` by the digest `helm push` printed (keyless, by the workflow's identity), a build-provenance attestation of the same digest pushed to the registry, and a job summary with the install and `cosign verify` commands. A manual run packages and lints only.
- **Checks.** `tests/server/deploy-kind.test.ts` (18 tests: the files agree with each other, the chart, the guide, the Compose Garage and `ci.yml`; every download is pinned). `check_chart.py`: a section "kind job values" (both installations render, `helm lint --strict`, kubeconform on 1.34.0 and 1.37.4, the Cluster names run.sh expects, the restore bootstraps by recovery, a restore that reads the folder it writes is refused). `check_deploy.py`: the chart job (waits for the images, exact permissions, version and appVersion, one push step and one signing step that only a tag run takes, signed by digest, attested for the digest). README and plan row updated; changelog entry added.

### Decisions (mine; the owner can overrule)

- **Traefik as the ingress controller** for the job (the community Ingress NGINX is retired): any controller works with the chart's Ingress; Traefik installs from one chart and listens on a NodePort, which kind can map. The Gateway API routes are not exercised.
- **Restricted Pod Security enforced on the namespace.** The chart claims it, so the job tests the claim. It is also the likeliest place for a first red run (the CloudNativePG pods, the injected Barman sidecar, Valkey); the error is then "violates PodSecurity" in the events, and the fix is in the chart or a relaxed label on that one namespace.
- **No `needs: check`** on the job, so it does not lengthen CI; the price is runner time when `check` fails. It will probably be the longest job (operators, images, three installs): **its time is unknown until it runs**. If it is too slow: run it on `main` and tags only (then it must leave `ci-result`'s `needs` or be handled as skipped), or keep one Kubernetes version.
- **One PostgreSQL instance** and a single Garage in the job: the job tests this chart, not PostgreSQL failover.
- **Strict on failed requests during an update** (zero). That is the claim of the chart's `preStop` and rolling-update settings; if the first run shows a few, read the numbers before loosening anything.
- **The kill step asserts a takeover, not a dropped player**: whether the players' own sockets sit on the killed pod depends on where they connected; the probe's reconnect count is only reported there.
- **Chart version = release version**, signing keyless (no key to keep), no `.prov` file (Helm's own signing needs a key; cosign and the attestation cover it). The GitOps examples still read the Git path: a chart that is not published yet cannot be their source.

### Checked here

- Both value sets render with the real `helm template`, pass `helm lint --strict` and kubeconform (1.34.0 and 1.37.4); the whole `check_chart.py --require` and `check_deploy.py` pass; ShellCheck on every script; Prettier on the repository; typecheck; the whole unit suite: **93 files passed, 1239 tests passed, 36 skipped** (the two cluster files ran for the first time here, because a Valkey 9.2.2 binary came from conda-forge).
- **The probe was run against real servers**: two server processes on a Valkey, one killed with `kill -9` and a new one started in its place; the probe reconnected (`RECONNECTED 1 after 6.1 s`), kept the host role and finished with `DONE reconnects=1` and exit code 0. (A restart under the same pod id gave "not-found", which a real replacement pod, always with a new name, does not.)
- Fifteen deliberate breaks of the new files (a short checksum, a different host port, a different Garage port, the job missing from `ci-result`, a graceful kill, no default bucket, a Secret named differently, no required drop, a wrong oldest Kubernetes, metrics off, a restore that does not restore, a schema-invalid value, a chart that does not wait for the images, a chart signed by tag, an attestation on a dry run): **two were first missed** (the dropped-player comparison and the signing by digest, where a text in another step satisfied the check); both checks were tightened and the breaks are now all caught.

### Not done, not tried

- **First-run risks that did not happen**: the Pod Security profile, the Garage readiness probe, Garage with Barman Cloud, the Traefik values, the zero-failure rule and the `psql` call all worked. What the first run did show is the three restarts above.
- **The Prometheus Operator part** of the plan's kind job (CRDs, kube-state-metrics, `/api/v1/rules`, the first live check of the metric names) is not built: it needs a Prometheus that scrapes the pods, which is its own piece. Next after a green run.
- **GitOps examples from the OCI chart**: not switched (see decisions). After the first tag: `oci://ghcr.io/<owner>/charts/tetrizz`, version `1.3.0`.
- The network policies and the Gateway API route are not enabled in the job.
- Traefik is installed from its chart repository by version (no checksum); kubectl's checksum is fetched from `dl.k8s.io` at run time. Dependabot does not see `versions.env`.
- Not run: the browser harness and `deploy-stack` (see above), the release workflow's `chart` job (it needs a tag; the first tag will show whether `helm push`, cosign and the attestation work).

### Seen

- `pkill -f apps/server/dist` kills the shell that carries that text in its own command line; use pid files.
- Docker refuses `--add-host` together with `--network host`, which is why `run.sh` writes the host name into `/etc/hosts` (one `sudo` line; the runner allows it).
- The Garage image's entrypoint changed on its main branch in 2026: `garage.yaml` sets `command` to the whole `/garage server ...` so it does not matter.

### How to read a red run

Find the last line that starts with `==> ` before the failure: that is the step. The block that starts with `==================== state of the cluster` follows it. Send the whole log. To try it on a machine with Docker: `KIND_NODE_IMAGE=kindest/node:v1.34.11@sha256:44e222ee2132dab25ff87301682f89eb82c7880ea3a1bf543bfe9708fd08d67d bash tests/kind/run.sh` (`KEEP_CLUSTER=1` keeps the cluster; `tests/kind/run.sh diagnose` prints its state).

### Notes for 8g-8c

- `docs/KUBERNETES.md` takes over the SQLite, PostgreSQL backup, restore, monitoring and object-store text of `docs/DEPLOYMENT.md`, and holds the External Secrets and Sealed Secrets text the plan promised; link it from the README. It should say what the kind job proves (and that it proved it only once it has gone green), how to install the published chart and verify its signature (`cosign verify ...` as in the release summary). It should also explain the wait for the database: `DB_CONNECT_TIMEOUT_SECONDS` (120 s), the start-up probe window (180 s) that the chart ties to it, why a fresh install no longer shows restarts, and how to read a pod that is Running but not Ready.

## Fix after Phase 8g-8b - the restarts on a fresh install (done)

20 Dec 2026, from `TetriZZ_phase8g8b_fixes2.zip` (the owner said "continue from progress file", then "Continue"). The page is unchanged. No Docker and no cluster in the sandbox, so **the kind job did not run**; what ran is listed under "Checked here".

### What was wrong

On the first install the three server pods showed `RESTARTS 3` (the first kind run, both versions). The server exited when it could not open the database at start, PostgreSQL needs a while after the pods start, and Kubernetes restarted the container (10, 20, 40 s of back-off) until the database was there. Harmless, but it looks like a fault and the chart's pod-restart alert could fire on a fresh install. Of the two fixes the 8g-8b notes named, the server retry was taken (it helps every deployment, not only the chart).

### What changed

- **`apps/server/src/db/connect-retry.ts`** (new). `openWithRetry(open, { timeoutMs, ... })` runs the database open again after a wait of 0.5 s that doubles up to 5 s, until it works or `timeoutMs` has passed; then `DatabaseUnavailableError` ("the database did not answer for N s (K attempts; last: ...)"). **Only errors that mean "nobody answers yet" are waited for** (`isTransientConnectionError`): Node's ECONNREFUSED, ECONNRESET, ETIMEDOUT, EHOSTUNREACH, ENETUNREACH, ENOTFOUND, EAI_AGAIN, EPIPE; PostgreSQL's 57P01, 57P02, 57P03 (starting up), class 08 and 53300 (too many connections); `pg`'s own "Connection terminated ..." messages; an `AggregateError` only when every address failed that way. A wrong password (28P01), a missing database (3D000) and a failing migration stop at once with their own message. The whole `openRepository` is retried, because the pool connects only at the first query, inside the migration lock.
- **`DB_CONNECT_TIMEOUT_SECONDS`** (`config.ts`; default 120, 0 to 600, 0 = the old behaviour; `connectTimeoutMs` in the postgres settings). SQLite gets 0: a file is there or it is not. `app.ts` logs each try as a warning (`the database does not answer yet; trying again`, with attempt, seconds waited and the reason; the reason is the driver's message, never the URL).
- **The chart.** The server does not listen while it waits, so the start-up probe must outlast the wait: `probes.startup.failureThreshold` 30 to 90 (2 s each, 180 s). New helper `tetrizz.server.startSeconds` (the wait plus 20 s; 0 without PostgreSQL; it looks for the key with `hasKey`, because sprig's `default` would turn a 0 into 120) and a `fail` in `server-deployment.yaml` when `periodSeconds x failureThreshold` is shorter. `DB_CONNECT_TIMEOUT_SECONDS` is in the schema's `server.config` (range equal to the server's, which `deploy-kubernetes.test.ts` checks). README regenerated; Kustomize base rendered again.
- **`check_chart.py`**: two refusals (a window shorter than the wait, a longer wait than the window), three accepted cases (a short window without PostgreSQL, a longer wait with a window to match, no wait), and a "start budget" in the per-values-file lines.
- **The kind job** (`tests/kind/run.sh`): a step right after the CloudNativePG Cluster is Ready, "the server pods started without a restart", that sums the `restartCount` of the `server` container and fails above 0; `diagnose` now also prints `--previous` logs of a restarted container. `deploy-kind.test.ts` pins the step's place and that the kind values do not shorten the wait or the window.
- **CI**: helm-docs 1.16.0 to 1.16.1 (the README footer is the only difference; SHA-256 cb5c16ef... checked against the release's `checksums.txt`).
- **Docs**: `docs/SERVER.md` (a row and a paragraph in "The database layer"), `apps/server/.env.example`, `CHANGELOG.md`.

### Decisions (mine; the owner can overrule)

- **120 s, not the 60 s the 8g-8b notes guessed.** The first kind run implies the database came up between about 30 and 70 s after the pods started, on a runner with the PostgreSQL image already loaded; a real cluster that pulls the image cold needs longer. The window is the wait plus 60 s of room (180 s). A typo in the host name now costs two minutes before the clear exit, with a line for every try in the log.
- **Retry before listening, not in the background.** Listening first (answer `/healthz`, report `/readyz` not ready, open the database later) would let rooms start earlier, but `registerApi` needs the repository when it is built; that is a larger change. The start-up probe does the job.
- **A restart count of 0 is asserted strictly** on the first install. If the first run shows a restart, the log now has the logs from before it; read them before loosening anything.

### Checked here

- Node 26.15.1 (looked up live: the newest 26). Unit suite **94 files, 1340 tests passed, 36 skipped** (Valkey 9.2.2 from conda-forge, so the two cluster files ran). Prettier, ESLint (0 errors, 77 warnings as before), typecheck, ShellCheck 0.12.0 (`-x`) on `run.sh`. `check_chart.py --require` passes with Helm 4.3.3, Kustomize 5.8.3, kubeconform 0.8.0, kube-linter 0.8.3, promtool 3.17.0 and helm-docs 1.16.1 (all still the newest; the downloads match the checksums in `ci.yml`).
- **A real PostgreSQL 18.7** (the npm package `@embedded-postgres/linux-x64@18.7.0-beta.19`, which ships the server binaries; copied to `/tmp/pg` and run as `nobody` with `runuser`, because `initdb` refuses root). The built server (`apps/server/dist`) started against it **9 s before the database existed**: five warnings, then it listened and `/readyz` said `database: ok`. With no database and a 5 s limit it exited with code 1 and "the database did not answer for 5 s (5 attempts; last: connect ECONNREFUSED ...)"; with 0 it exited at the first refusal; with a wrong password it exited at once (0 s) with "password authentication failed". The contract tests (`db-contract`, `api`, `janitor`, `server-app`, `db-migrate`) pass against it, and so does the new `tests/server/db-wait-start.test.ts` (with `TEST_POSTGRES_URL` a relay in front of the database opens on the third wait, so the first tries are refused and the next gets through; without it three of four tests run).
- **Thirteen deliberate breaks, all caught**: five in the retry module and its wiring (not waiting for ECONNREFUSED, waiting for every error, no time limit, a delay that never grows, the wait not wired), two in the setting (default, range), the missing schema entry, the missing kind assertion and its misplacement, the missing chart check, the old 60 s window, a margin of 0.

### Not done, not tried

- **The kind job and CI.** Whether the restart count is really 0 on a cluster is not known. The risk is a slow database start beyond 120 s; the previous logs will say.
- The SQLite case of `db-wait-start.test.ts` would pass even if SQLite were retried (an unopenable file is not a "transient" error either way); it documents the rule, it does not pin it.
- Compose stacks need no change (they start the server after PostgreSQL is healthy); the Dockerfile's own `HEALTHCHECK` was not read for its start period.
- `docs/KUBERNETES.md` (8g-8c) is not started; it should say what `DB_CONNECT_TIMEOUT_SECONDS` and the start-up probe do together (see the notes below).

### Seen

- **Lesson (mutation checks):** removing the time limit from the retry makes the fake-clock test loop for ever (`await` on a sleep that resolves at once starves the event loop, so not even vitest's timeout fires). My first run was killed by the shell's `timeout` and left the mutation in the source. Back up every file first, run each check with a time limit, count a hang as caught, and restore from the backups.
- sprig's `default 120 0` is 120: use `hasKey` where 0 is a real value. (`SHUTDOWN_GRACE_SECONDS: 0` in `stopSeconds` has the same quirk and is only on the safe side: a larger budget is asked for.)
- The GitHub API ran out of its 60 requests an hour from here again; `git ls-remote --tags` has no such limit. Helm, Kustomize and Valkey came from conda-forge through micromamba (from `conda.anaconda.org`); the other tools from GitHub releases.
- A server that waits for its database prints nothing about it on stdout before it listens except the retry warnings: if a pod shows `Running` but not `Ready` for a while on a fresh install, read its log.

## Phase 8g-8c - the Kubernetes guide (done)

20 Dec 2026, from `TetriZZ_phase8g8b_fixes3.zip` (the owner said it ran green like the fixes2 one, sent the logs, and said "continue"). No Docker and no cluster in the sandbox; nothing the chart renders changed.

### What changed

- **`docs/KUBERNETES.md`** (new, about 40 KB). In order: what the kind job proves and what it does not (written from the logs of the green run); what a cluster needs; three shapes (lite, small, production) and the values file to start from; the install from a checkout, and after the first tag from the OCI chart with the `cosign verify` command of the release summary; the Secrets table (every key and when it is needed), making them by hand, with External Secrets (`external-secrets.io/v1`) and with Sealed Secrets (`bitnami.com/v1alpha1`; same name and namespace; back up the controller's key); the wait for the database (`DB_CONNECT_TIMEOUT_SECONDS` 120 s, the start-up window 180 s, the 20 s margin the chart refuses to go under, how to read a pod that is Running but not Ready or that restarted); what players see during an update; the moved sections (lite mode, PostgreSQL backup, restore, monitoring); Kustomize and GitOps; a table of faults.
- **The moved text was corrected, not just moved.** "Nothing was run against Garage" is now what the kind job did (backup to a single-node Garage and restore, both Kubernetes versions) and what it did not (a Garage on its own machine behind a certificate); the restore paragraph now says what is still untried (a restore to a time, a chosen base backup, what an upgrade does when `recovery` is dropped); the lite mode and the monitoring objects are still said **not to have run on a cluster**; the sidecar's resources are "measured only on the kind job's nearly empty database".
- **`docs/DEPLOYMENT.md`** keeps the static hosts and has a table row and a short pointer for Kubernetes. **Links** in the README (two places), `deploy/README.md`, and the chart's comments and files that named `docs/DEPLOYMENT.md` for Kubernetes content (`values.yaml` twice, `NOTES.txt`, three examples, `sqlite-restore.sh`, `chart-rules.yml`, `deploy/garage/compose.yaml`). The chart README needed no change (helm-docs 1.16.1 makes the same file). Three tests that read the guide (`cnpg-backup`, `deploy-garage`, `deploy-kind`) read the new file.
- **`tests/server/deploy-kubernetes-guide.test.ts`** (16 tests): every repository path and chart file the guide names exists; every chart value it names (and every key of its first values file) is in the schema; the Secret keys are the chart's; the wait's default and range are the server's and the window and margin are the chart's; the Kubernetes versions are the CI matrix's (two exactly); no phase talk left in the guide; the README, `deploy/README.md` and `docs/DEPLOYMENT.md` link to it; no chart file except one still names `docs/DEPLOYMENT.md`; every section a chart file quotes exists.
- `CHANGELOG.md` and `docs/PLAN.md` (row 8g-8c).

### Decisions (mine; the owner can overrule)

- **One guide per target**, like `docs/DOCKER.md`: `docs/DEPLOYMENT.md` was 39 KB of static hosts and Kubernetes together; it is 17 KB now.
- **External Secrets and Sealed Secrets are in the guide as text, not as example files in the chart**, with no version of either tool pinned (the guide says to look up the release you install). The API versions were read on the projects' own pages on 20 Dec 2026. Nothing here ran against a cluster with either tool.
- **The install is "from a checkout" until a tag exists**, and the guide says so; the OCI commands are the release summary's, not yet seen from a real release.
- **No section on uninstalling**: what `helm uninstall` leaves behind (the SQLite claims are kept on purpose) is said where it matters; the rest was not tested.

### Checked here

- Tools as pinned in `ci.yml` (checksums verified): helm-docs 1.16.1, kustomize 5.8.3, kubeconform 0.8.0, kube-linter 0.8.3, promtool 3.17.0, and Helm 4.3.3 from conda-forge. `check_chart.py --require` passes (it includes "README.md is what helm-docs makes of values.yaml"); Prettier on the whole repository; the new test and the three it touched; the whole suite, ESLint and typecheck (see the end of this section for the numbers).
- **Two of the first twelve breaks of the new test were missed** (a README link removed while a second mention stayed; a Kubernetes version changed in the node image's tag but not in the matrix, so the old number was still in the file): the checks now look for the exact link and read the matrix. After that all twelve and three more were caught; every file was restored from a backup.

### Not done, not tried

- The guide was not run: its commands (`kubectl label`, `helm install`, `kubeseal`, the `ExternalSecret`) are the tools' documented forms and the chart's names, checked against the chart, not typed into a cluster. The `ExternalSecret` was not validated against the operator's schema.
- The Prometheus Operator part of the kind job, the GitOps examples from the OCI chart, and the lite mode on a cluster are as before.
- I did not read the Helm 3 compatibility of the chart: the guide says Helm 4.3.3 is what is tried.

## Repo contents

- `apps/web/src/` — the page's script: `main.ts` imports every module (see Phase 4 and the README); `boot/` holds startup code in load order.
- `apps/web/src/styles/` — the page's CSS: `main.css` imports 25 numbered files in cascade order (see Phase 3).
- `legacy/` — the untouched v1.2.0 files (`TetriZZ.html`, `sw.js`, `manifest.json`, icons). Reference for every comparison.
- `packages/core/src/` — the shared rules (see Phase 5); `packages/bot/src/` — the bot evaluators, planners and worker request types (see Phase 6).
- `tests/harness/` — Python + Playwright harness (see "Running"); `tests/bench/` — planner timing (`npm run bench`).
- `tests/golden/` — recordings made from `legacy/TetriZZ.html`:
  - `solo/` four scripted sessions (endless, ultra, sprint, wide; up to 160 pieces, lines cleared, sprint finishes at 40 lines)
  - `vs/` 4-player match (1 idle user + 3 level-10 bots at 5 PPS, ~35 s of game time); `vs-4p-bots.json` is from the Phase 6d build, `vs-4p-bots.v1.2.0.json` from v1.2.0
  - `screens/` 76 screenshots = 19 shots x {desktop 1280x720, phone 390x844} x {dark, light}
  - `perf-baseline-legacy.json` real-time baseline (machine dependent)
  - `parity/core-parity.json` inputs and the answers the v1.2.0 page gave (2,749 cases: collision, spin, rotation and kicks, lock scores, attacks, level tables, seeded generator); replayed by `tests/unit/core-parity.test.ts`
- `tests/fixtures/legacy/` — `profile-full.json` (all 19 localStorage keys, custom options, a finished sprint score, two saved replays), `profile-full.expected.json`, `replays/*.tzzreplay` (gzip JSON, the export format), `replay-sizes.json`.

## Running

Needs python3, `playwright` (+ chromium), `numpy`, `pillow`. In the sandbox: Python Playwright 1.63.0, Chromium 153.

```
python3 tests/harness/verify.py <build.html | dist-dir> [--part solo|vs|screens|fixtures]   # exit 0 = all selected parts pass (also: npm run verify -- <build.html>)
python3 tests/harness/perf_baseline.py <build.html> out.json [thread|worker|both] [1,4]   # wall clock, CPU throttled
python3 tests/harness/check_server_room.py <dist-dir>                              # rooms on the own server against a Playwright-hosted fake (real time)
python3 tests/harness/check_bot_worker.py <build.html>                           # bots keep playing without, with silent or with broken workers
python3 tests/harness/check_perf_overlay.py <build.html>                         # debug overlay and adaptive quality (real time)
python3 tests/harness/check_motion_setting.py <build.html>                       # REDUCE MOTION and ADAPTIVE QUALITY rows (real time)
python3 tests/harness/check_settings_io.py <build.html>                          # handling presets, section RESET, settings file export and import (real time)
python3 tests/harness/check_dialogs.py <build.html>                              # confirm window, toast, replay-list-full confirm, install offer after a finished game (real time)
python3 tests/harness/check_bot_pps.py <build.html>                               # pieces per second bots reach against the PPS asked for (virtual clock)
python3 tests/harness/check_bot_lobby.py <build.html>                             # bot LEVEL / BOT PPS steppers in the lobby: typing, saving, clicking, holding (real time)
python3 tests/harness/check_hidden_tab.py <build.html> [--seconds 10] [--pps 10] [--bots 1]  # bot pace and game clock while the page is hidden, and after (real time)
python3 tests/harness/check_solo_lowfps.py <build.html> [1,4,8]                  # game time per wall second at CPU throttles (also run it on legacy/TetriZZ.html)
python3 tests/harness/record_bot_plans.py                                       # re-record tests/golden/parity/bot-plans.json from legacy (only on purpose)
python3 tests/harness/record_parity.py                                          # re-record tests/golden/parity from legacy/TetriZZ.html (only on purpose)
```

The multi-file build must be given as a directory (`apps/web/dist`): it is served over HTTP because ES modules do not load from `file://`. Full verify takes about 6 minutes on one CPU; the sandbox limits a command to 300 s, so run parts separately there.
Re-record goldens only from `legacy/TetriZZ.html` and only on purpose (exception: the 4-player match golden `vs-4p-bots.json` was re-recorded from the Phase 6d build when bot pacing changed; `vs-4p-bots.v1.2.0.json` is the old one) (`record_solo.py`, `record_vs.py`, `screens.py`, `make_fixtures.py`, then `check_fixtures.py --write`).

## Harness contract (the modular build must provide `window.__h`)

`startSolo(mode)`, `act(name, arg)` with move/rotate/hold/soft/drop, `snap()` (state, mode, score, lines, level, combo, maxCombo, b2b, pieces, hold, cur, px, rot, board hash), `board()`, `shapes()` (piece cell offsets per rotation), `startVs(cfg)`, `vsSnap()`, `async profileSummary()` (options snapshot, mode, scores/replays screen text, replay frame counts), and for the screenshots `showScreen(name)`, `openInstallPop()`, `togglePause()`, `gameOver()`. The modular build installs these from `src/testing/harness-hook.ts`, and only if the harness has already created `window.__h`. The v1.2.0 adapter is `tests/harness/legacy_adapter.js`; the build also needs the same element ids the harness clicks (`saveReplayBtn`, `installPop`, `ovStart` menu screens).

## Determinism recipe (all of it is needed)

- Playwright virtual clock (`page.clock`), started from a **datetime** (a plain number is read as seconds in the Python API), paused, advanced only by `run()`.
- Seeded `Math.random` (mulberry32) installed before the page loads.
- External requests (Google Fonts) answered instantly and empty.
- `tetris_ipop` = far-future ms timestamp (it is a "suppressed until" time; `'1'` does not hide the install popup).
- `tetris_bg=0` for traces: the floating background pieces draw from `Math.random` on real-time CSS-animation timing, which changes the piece sequence between runs. (Phase 5 added `setGameRng`/`setFxRng`, so a later harness can seed the gameplay source directly instead.)
- Screenshots: CSS animations/transitions disabled and `Element.animate` finished immediately from page start (the combo/B2B badges use the Web Animations API, which ignores the virtual clock); particle effects off.
- Use DOM `.click()` for buttons: Playwright's `click()` waits for animation frames and hangs while the virtual clock is paused.
- Screenshot comparison: a pixel differs when any channel differs by more than 4; a shot fails above 0.01% differing pixels. Measured noise between two identical runs: 0.0004%. One masked area: a badge on the phone practice screen (`noise_masks.json`).

## Baselines measured on the v1.2.0 build (sandbox, 1 CPU, software rendering)

- 4-player match, bots asked for 8 PPS, 15 s wall clock: CPU x1 -> median frame 33 ms, bots reach 5.2-5.6 PPS; CPU x4 -> median frame 100 ms (p95 183 ms), bots reach about 2.0-2.3 PPS. This reproduces the lag on the S8+.
- Replay sizes: solo sprint 32 s -> 7.9 KB gzip / 73 KB JSON; 2-player battle 43 s -> 13.9 KB gzip / 135 KB JSON (about 0.25-0.32 KB/s compressed).

## Known gaps in the safety net (be aware before trusting a green run)

- Traces call game functions directly (move/rotate/hold/drop); the keyboard, touch, gamepad and mouse input paths are not covered. Spins and perfect clears are not guaranteed to occur in the scripted sessions.
- Not captured: online lobby screen, LAN screens, board library/capture/board-view overlays, replay playback screens, practice-mode traces.
- Fixture check compares the options snapshot, replay frame counts and the scores/replays screen text; the scores text only shows the default (endless) tab, so the stored sprint score is not displayed in the check. Session resume (`tetris_session`) is not covered.
- Versus traces use virtual time and plan on the page thread (`tetris_botworker=0`), so bots never run out of their per-frame time budget and the worker path is not traced; bot speed under load and the worker path are covered only by `perf_baseline.py` and `check_bot_worker.py`.
- Screenshot goldens depend on this Chromium build and its fonts (Google Fonts are stubbed, so system fallback fonts are used). Re-record on a new Chromium version before comparing.
- `noise_masks.json` also covers the version label (menu-main and install-popup in all variants); update those rectangles if the label moves, and remember the label text changes with every release.
- Replay recording in versus matches is not deterministic across runs even in the Phase 3 build, so it can only be compared by structure (event kinds), not byte for byte.
- The sandbox's own Node is 22.23.4; use the Node 26 install described in the Phase 1 section.

## Working rules carried over from the plan

Small tool outputs, report at the end of each phase with a rough context estimate and a continue-or-new-chat recommendation, full files rather than patches when that costs no more.
