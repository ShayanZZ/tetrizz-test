# TetriZZ refactor — progress log

> **Reading tip:** this file is meant to be read whole (about 30 KB). Finished phases older than the last two are in `docs/archive/` (see its README); look there only for a decision you need, with `grep`, never by printing a whole file. **At the end of a phase, move the sections older than the previous phase into the archive and shorten this Status block** (the owner asked for this on 14 Dec 2026; a test fails above 60 KB).

## Status

Finished phases, by era (the detail of each is in `docs/archive/`, see its README):

| Phases        | What was done                                                                                                                                                                                                | Archive                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| 0 to 6e       | Safety net and harness, monorepo and build pipeline, formatting, CSS and JavaScript split into modules, shared rules in `packages/core`, performance, bot pace, the hidden tab.                              | `PROGRESS-phases-1-7.md`                             |
| 7a to 7d-2    | Network settings out of the source, the protocol package, `Transport` and `RoomBackend` interfaces, the Supabase channel, the page using the own server.                                                     | `PROGRESS-phases-1-7.md`                             |
| 8a to 8f      | The own server (`apps/server`), the database layer (SQLite, PostgreSQL), `/api/v1`, `/metrics`, the janitor, the notifier, the VPS stack, telemetry, the dashboards, public and private rooms.               | `PROGRESS-phases-8a-8f.md`                           |
| 9a to 10e-4g  | Offline-complete site, update flow, presets, accessibility, the string table and the Persian translation.                                                                                                    | `PROGRESS-phases-9-10.md`                            |
| 8g-1 to 8g-4a | Kubernetes: the room directory behind a backplane interface, Valkey or Redis, failover and hand-over, the cluster Compose stack, CI fixes, images, the chart skeleton and the root of the repository tidied. | `PROGRESS-phase-8g-1-to-4.md`                        |
| 8g-5          | The page workload, the Ingress and Gateway API routes, network policies, autoscaling and TLS examples in the chart, and their checks.                                                                        | `PROGRESS-phase-8g-5.md`                             |
| 8g-6a, 8g-6b  | PostgreSQL by a CloudNativePG `Cluster` the chart makes (and its network policy); an in-chart Valkey for small installs.                                                                                     | `PROGRESS-phase-8g-6a.md`, `PROGRESS-phase-8g-6b.md` |
| 8g-6c-1       | SQLite for the lite mode: one pod, a volume, a backup CronJob and a restore script, in the chart.                                                                                                            | `PROGRESS-phase-8g-6c1.md`                           |
| 8g-6c-2       | PostgreSQL backups and restore through the Barman Cloud plugin, in the chart.                                                                                                                                |
| 8g-7          | Monitoring in the chart: ServiceMonitor, PodMonitor, PrometheusRule, dashboards, pod and backup alerts.                                                                                                      | `PROGRESS-phase-8g-7.md`                             |

The Status bullets of every phase, as they were, are in `PROGRESS-status-history.md`.

- **Phase 8g-8a (Kustomize base and overlays, Argo CD and Flux examples, and the backup store moved from MinIO to Garage): done, delivered as `TetriZZ_phase8g8a.zip` with `TetriZZ.html` (the page and the server are unchanged; the chart's values did not change, only their comments and the example files).** `deploy/kustomize` (the base rendered from the chart by `scripts/render-kustomize.mjs`, three overlays), `deploy/gitops` (six examples), `deploy/garage` (a Compose stack), the chart check extended, CI given Kustomize and helm-docs 1.16.0. Nothing ran on a cluster or against Garage. See "Phase 8g-8a".
- **Fixes after Phase 8g-8a (owner report of 18 Dec 2026: gravity increase, game controller in the pause menu, wider option ranges): done, delivered as `TetriZZ_phase8g8a_fixes.zip` with `TetriZZ.html` (the server and the chart are unchanged).** See "Fixes after Phase 8g-8a" below. Not yet run by the owner on a real controller.
- **Second fix (owner report of 19 Dec 2026: typing 0.000001 into the gravity increase): done, delivered as `TetriZZ_phase8g8a_fixes2.zip` with `TetriZZ.html` (the server and the chart are unchanged).** The value box showed 0 for a value it had accepted, and the message said nothing about decimals. See "Second fix after Phase 8g-8a" below. Not yet looked at by the owner on a phone.
- **Phase 8g-8b (the kind job and chart publishing): the kind job passed on Kubernetes 1.34.11 and 1.37.0 at its first run (run 50512834772), then failed once on 1.37.0 in the pod-kill step (a flaw of the test, fixed, see "Second run"); delivered as `TetriZZ_phase8g8b_fixes2.zip` with `TetriZZ.html`.** Run 2 (19 Dec 2026, evening) was green in everything else: `check` (after the test race of the first fix), all five `deploy-stack` legs, `deploy-files`, every `regression-*` job, `chart`, `web-image`, ShellCheck; only the informational screenshot comparison is red, as always (72 of 76 shots differ from the owner's machine's baseline). Vite is bumped to 8.4.4 (Dependabot's pull request 14, taken into the zip: see below). The release workflow's `chart` job has **not run** (it needs a tag).
- **Next: (1) the owner runs CI on this zip (the kill step with the new waiting, the regression jobs on Vite 8.4.4) and closes pull request 14; (2) the server restarts three times on a fresh install while PostgreSQL starts (see "First run"): decide and fix; (3) 8g-8c (`docs/KUBERNETES.md`, links, changelog); (4) the Prometheus Operator part of the kind job and the GitOps examples from the OCI chart, after the first tag.** Plan: `docs/PLAN.md` 13.1.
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

- `docs/KUBERNETES.md` takes over the SQLite, PostgreSQL backup, restore, monitoring and object-store text of `docs/DEPLOYMENT.md`, and holds the External Secrets and Sealed Secrets text the plan promised; link it from the README. It should say what the kind job proves (and that it proved it only once it has gone green), how to install the published chart and verify its signature (`cosign verify ...` as in the release summary).

## Second fix after Phase 8g-8a (owner report, 19 Dec 2026) (done)

### What was wrong

The gravity increase accepted 0.000001 but its box showed 4 decimals, so it read "0" (0.00005 read 0.0001). "Enter a number between 0 and 1" said nothing about decimals. Plain gravity has a floor of 0.0001, so 0.000001 is refused there. Whole-number boxes also cut decimals silently ("10.5" became 10) and read "12abc" as 12.

### What changed

- **Decimals per option**: `DIGITS` in `apps/web/src/core/limits.ts` (gravity 4, gravity increase 6, garbage increase 6, garbage multiplier 4, both margins 3 in seconds, bot PPS 2). The markup carries it as `data-digits`; the lobby display (`refreshVsBody`), `vsAdjust` and the value editor (`ui/controls.ts`) read it. A float stepper with no `data-digits` keeps 4, a whole-number one 0.
- **Hint under the box** (`.val-hint`, a fixed bubble kept next to the field, `styles/16-settings-controls.css`): "Allowed: 0 to 1, up to 6 decimals" or "Allowed: whole numbers from 1 to 99", shown as soon as the box opens, red after a refused Enter, gone when the box closes. It replaces the old note at the bottom of the screen (`edit.numberRange` is removed). Leaving a refused value by clicking away (not Escape) shows the toast "Not saved. Allowed: ...". New strings `edit.rangeDecimal`, `edit.rangeWhole`, `edit.notSaved` in English and Persian (`docs/TRANSLATING.md` updated).
- **Strict reading**: only digits and one decimal mark count; a value with more decimals than the option keeps is refused, not rounded. Exponent form (1e-6) is refused.
- **Tests**: `tests/harness/check_option_ranges.py` now has 252 checks (72 new: hint text, hint on screen, tiny value shown in full, refusal, toast; phone and desktop). `check_i18n.py` typed-number checks were out of date since the DAS range widening (they typed 999 and expected 50 to 300); fixed. Three deliberate breaks (display back to 4 decimals, no decimal check, no toast) were each caught.

### Decisions (mine; the owner can overrule)

- 6 decimals for the two increases (0.000001 per second is 0.0036 after an hour); the other options keep the decimals their steps need.
- A refused value is not rounded for the player; the hint says what is allowed.

### Seen

- The hint covers the row below while a box is open (it does not take clicks). While a 9-character value is typed on a 390 px screen, that row's reset button is pushed a little past the edge; this was already so.
- Checks run on this build: vitest 1137 passed, 36 skipped, the same two suites without a Valkey binary cannot load; `check_option_ranges`, `check_i18n --part stepper`, `--part number_text`, `check_persian` (129), `check_rtl_layout` (148), `check_dropdown` (108), `check_a11y`, `check_keyboard_nav`, `check_bot_lobby`, `check_settings_io` pass; typecheck, Prettier pass, ESLint 0 errors.
- Not run: `verify.py` (the screens part already failed 30 of 76 shots in this sandbox on the untouched 8g-8a build) and CI.

## Fixes after Phase 8g-8a (owner report, 18 Dec 2026) (done)

### What changed

- **Gravity increase.** The formula used `vs.gInc` (the garbage increase) where it needed `vs.gravInc`, in `versus/rounds.ts` and in the online catch-up `_gmsAt` of `net/online-lobby.ts`; the original v1.2.0 page has the same slip. With gravity increase 0 the gravity still rose after the gravity margin. The formula is now one pure function pair, `versusGravityG` and `versusGravityMs` in `packages/core/src/levels.ts`, called through `vsGravityG` and `vsGravMsAt` in `versus/garbage.ts`. Test: `tests/unit/versus-gravity.test.ts`.
- **Game controller in the pause menu** (`input/gamepad.ts`). Found with `tests/harness/check_versus_pause_pad.py` (21 checks, passing): menus read only the first pad, so player 2 on the second pad could not move in the pause menu; and the button history was as old as the last time menus ran, so the Start that paused the match counted as a new press and the menu closed at once. Now every pad has its own history and repeat timer, every pad steers menus, only the first pad plays solo, the history starts again when the poll switches between match and menu (`setPollMode`), menus are read every 33 ms instead of 100 ms (short taps were missed), and the repeat uses the time since the last poll instead of the frame time (it was about six times too slow). The rebinding screen listens on every pad.
- **Wider ranges.** One table, `apps/web/src/core/limits.ts`, read by the stepper markup, the typed value check, `clampPractice`, the saved settings, the imported presets (`HANDLING_LIMITS`) and `clampVs`. DAS 0 to 1000, ARR 0 to 500, board motion 0 to 200, clear effects 0 to 120, practice level 0 to 99, auto-garbage interval 1 to 3600 s and lines 0 to 40, rounds 1 to 99, gravity 0.0001 to 20 G, gravity increase 0 to 1, gravity margin 0 to 3600 s, garbage multiplier 0 to 100, garbage margin 0 to 3600 s, garbage increase 0 to 1. The `clampVs` fallbacks now come from `VS_DEFAULTS` (the garbage margin fell back to 10800 instead of 180000). The gravity floor of 25 ms (1.67 G) under a stepper that went to 2 G is gone: gravity is held at the top of the range.
- **Value boxes.** `.step b` keeps its usual minimum width and grows for long numbers (it was fixed at 46 to 68 px and cut them off); the typing field sizes itself to what is typed (`--vl`). The rules screen shows 4 decimals (3 for margins in seconds) so 0.0001 does not read "0". Test: `tests/harness/check_option_ranges.py` (158 checks, phone and desktop, passing).

### Decisions (mine; the owner can overrule)

- Not widened: board width and height (shared by the board library, capture and the new-board dialog), bot level and bot PPS (tied to the bot tables), the percent options that are opacities (grid, ghost, messiness) and swipe sensitivity. Clear effects stop at 120 because `render.ts` caps the strength at 2x.
- The harness check `check_versus_pause_pad.py` needs no real controller: it replaces `navigator.getGamepads`.

### Not done, not tried

- Not tried on a real controller or two real controllers; only the fake pads of the check.
- The step sizes of the buttons did not change, so crossing a wide range by the buttons is slow; typing is the way (hold repeat exists).

### Seen

- `verify.py --part screens` fails 30 of 76 shots on the untouched phase 8g-8a build in this sandbox too (checked by building the original zip); my build fails exactly the same shots (differences of 0.0002 % in two). Solo, vs and fixtures parts pass. `tests/server/cluster-redis.test.ts` and `server-cluster.test.ts` report "No test suite found" in the sandbox on both builds. vitest: 1137 passed, 36 skipped. `check_keyboard_nav` and `check_dropdown` (108 of 108) pass.

### Ideas the owner may want (not built)

- Multiplayer rules: maximum gravity, a garbage cap, the number of next pieces, hold on or off, lock resets, countdown length, per-player handicap, a match time limit.

## Phase 8g-8a - Kustomize, GitOps examples, and Garage instead of MinIO (done)

17 Dec 2026, from `TetriZZ_phase8g7.zip`. The owner had learned that MinIO's GitHub project is archived and asked for a replacement from the alternatives listed in 8g-7 that has a good community and will not be abandoned, but is not enterprise-size; they did not know which fits and left the choice to Claude. Then "continue from the progress file". The page and the server are unchanged; the chart's values did not change. No Docker and no cluster in the sandbox.

Tools, each looked up live on 17 Dec 2026: Node 26.15.0 (LTS since 28 Oct 2026; npm's `latest` tag of `node` now points to a 27 alpha, so the 26 line is picked by version), Helm 4.3.3, kubeconform 0.8.0, kube-linter 0.8.3, **helm-docs 1.16.0** (was 1.15.1; only the footer line of the README differs), promtool 3.17.0, **Kustomize 5.8.3**, kind 0.33.0 (not used yet), Argo CD 3.6.7, Flux 2.10.2. Install recipe is in the archive (6c-1); Kustomize is `kustomize_v5.8.3_linux_amd64.tar.gz` from the `kustomize/v5.8.3` release; both new CI checksums were compared with the releases' published `checksums.txt`.

### What changed

- **Object store: Garage.** `docs/DEPLOYMENT.md` "The object store" is rewritten (Garage first, why, what it lacks, RustFS, SeaweedFS and the others, a Caddy snippet, the in-cluster option, the Secret now holds `AWS_REGION=garage`). New `deploy/garage/` (`compose.yaml` with `dxflrs/garage:v2.6.0` and `--single-node --default-bucket`, `garage.toml`, `env.example`); `ci/cnpg-backup-values.yaml`, `ci/monitoring-values.yaml`, `values.yaml` comments and the generated README no longer say MinIO. New test `tests/server/deploy-garage.test.ts` (6 tests; broken six ways on purpose, all caught).
- **Kustomize.** `deploy/kustomize/values.yaml` (two pods and an autoscaler, an Ingress, PostgreSQL and Valkey by Secrets) is rendered by `scripts/render-kustomize.mjs` (`npm run kustomize:render`, `--check` for drift) into `deploy/kustomize/base/` (11 files, one per resource, generated, excluded from Prettier). Overlays `dev`, `staging`, `production`: a Namespace enforcing the restricted Pod Security profile, an environment label (not in any selector), the Ingress host (rules and TLS), dev with no autoscaler and `replicas: 2` and `LOG_LEVEL=debug`, staging 2 to 4 pods, production 3 to 12 pods and a larger CPU request, images by tag.
- **GitOps.** `deploy/gitops/argocd/` (`application-production.yaml`, `application-helm.yaml`, `applicationset.yaml`) and `deploy/gitops/flux/` (`gitrepository.yaml`, `kustomization-production.yaml`, `helmrelease.yaml`), with a README. Schemas added to `tests/fixtures/k8s-schemas` (Argo CD `Application` and `ApplicationSet`, Flux `GitRepository`, `Kustomization`, `HelmRelease`, from the datreeio catalog on 17 Dec 2026; the ApplicationSet one is 2 MB).
- **Checks.** `tests/harness/check_chart.py` has two new sections. "kustomize": the base is what the chart renders; the base and each overlay build; one Namespace per overlay with the restricted label; every namespaced object in it; the environment label on all and in no selector; no Secret; one Ingress with equal rule and TLS host, different in each overlay; autoscaler and Deployment replicas do not both exist, never below two server pods; images pinned (a registry tag that is not `latest`); kubeconform on the oldest and the newest Kubernetes; a patch for a missing name stops the build; kube-linter on the three. "gitops": paths exist, namespaces equal the overlays', production follows a tag (never a branch) and the ApplicationSet never syncs it by itself, one repository address, the two Helm examples carry the same values and those render and pass `helm lint --strict`, every file valid against its schema on both Kubernetes versions. Both sections were broken on purpose (7 and 9 ways), every break was caught. CI: the `chart` job installs Kustomize and Node (`.nvmrc`) and uses helm-docs 1.16.0.
- Changelog: entries for 8g-7 (it had none) and 8g-8a. `docs/PLAN.md` row 8g-8 split into 8g-8a, 8g-8b, 8g-8c. `docs/PROGRESS.md`: 8g-6c-2 moved to `docs/archive/PROGRESS-phase-8g-6c2.md`.

### Decisions (mine; the owner can overrule)

- **Garage, not RustFS or SeaweedFS.** Read on 17 Dec 2026: Garage 2.6.0 came out on 25 Nov 2026 (web admin paid by NLnet, 1.x retired, official Helm chart, `--single-node --default-bucket` since 2.3), is made by a non-profit (Deuxfleurs), runs in a few tens of MB, and GitLab's migration guide off its bundled MinIO offers it. Its gaps: no object versioning and no Object Lock yet (planned for 2027), no server-side encryption; one node is one copy. **RustFS** is the one CloudNativePG itself uses now (the plugin docs name it, and the charts repository replaced MinIO by it in its tests), but it reached 1.0 in Sept 2026 and had several CVEs during alpha, and it holds the only copy of the backups; it is the documented second choice and the fallback if Garage fails the kind job. **SeaweedFS** has versioning and Object Lock but more parts; it is the pick if those are needed. Ceph RGW and AIStor are out (size, licence). The decision rests on what was read, not on a run: nothing here has backed up to Garage.
- Garage runs **on its own machine** (Compose), not in the cluster by default: a store inside the cluster is not off-site. Its Helm chart is mentioned for tests.
- The base is **committed, rendered output** (as the plan said), so a drift check needs Helm: it is in the chart job, not in `vitest` (the unit job has no Helm).
- The overlays hold **no Secret**; a Namespace per overlay carries the Pod Security label. No NetworkPolicy, monitoring or CloudNativePG in the base (use the chart).
- Examples read the chart **from the Git path**, not an OCI registry, because publishing comes in 8g-8b; switch then.
- Production images are **tags**, with a comment on pinning by digest: no digest exists before the release workflow runs.
- The repository address in the examples, `https://github.com/shayanzz/tetrizz.git`, is a guess from the image owner; the owner must replace it.

### Not done, not tried

- Nothing ran on a cluster, with Docker, or against Garage. **Garage with Barman Cloud is unproven**: no document read says it works or fails; the plugin's docs name RustFS. `checksumWhenRequired: true` is the plugin's documented workaround for stores that reject the new checksum default. The kind job is the first test.
- `deploy/garage/compose.yaml` was never started. The command `/garage server --single-node --default-bucket` is the one in the 2.6.0 release post; a commit on Garage's main branch (Feb 2026) changed the image's entrypoint (breaking), so **re-read the quick start before moving past 2.6.0**. Garage 3.0.0 is a beta. Key format: `GK` plus 32 hex (quick start); the post's test key was shorter.
- With no versioning, whoever holds the key (the cluster holds one, to apply the retention) can delete every backup. Backing the Garage volume up is the guide's only answer.
- CI not run; the browser checks not run (page unchanged). Unit suite: 88 files passed, 2 could not load (`cluster-redis`, `server-cluster`: no Valkey binary), 1134 passed, 36 skipped. The `deploy` CI job still pins promtool 3.13.7 (the chart job has 3.17.0).

### Seen

- `git.deuxfleurs.fr` refuses fetches (Anubis); the Garage site `garagehq.deuxfleurs.fr` works. Docker Hub is not reachable, so no Garage image tag was confirmed beyond the release post and third-party pins.
- `helm template` writes no namespace into the resources; Kustomize's `namespace:` adds it, which is why the base needs no `--namespace`.
- Strict kubeconform rejects a mistyped field in all four custom kinds (Application, ApplicationSet, Kustomization, HelmRelease, GitRepository), so the schemas are strict enough to be a check.
- **Lesson**: my first "break it on purpose" loop was a shell loop whose `sed` quoting failed, so nothing was mutated and every run "passed". Do mutation checks in Python and print what was caught.

### Asked of the owner (answered 17 Dec 2026, second message)

I first asked the owner to choose between Garage, RustFS and SeaweedFS; the owner answered that they had already left the choice to Claude because they do not know which fits. **The decision is Garage and is final: do not ask it again, and in general decide the technical choices and say why.** Swapping the store stays a one-line change in the kind job (one image variable) if the Garage test fails.

- **Repository.** The owner made a separate **test repository** for this whole modularizing process, because the main repository is live; when the process has completed successfully, the main repository is replaced with it. The address was not given. The six GitOps examples keep the placeholder `https://github.com/shayanzz/tetrizz.git`; the checker needs them to name one address, so replace it in all six at once (`grep -rl 'github.com/shayanzz/tetrizz.git' deploy | xargs sed -i 's#https://github.com/shayanzz/tetrizz.git#<address>#g'`), in the test repository now and again when the main repository takes over. Do not block on it.
- **Release tag.** Decided by the plan and the workflow, not by the owner: `v` plus the version in the root `package.json` (the `Release` workflow refuses a tag that differs), and the plan says never to reset to 1.0.0 (M1 = 1.3.0, `docs/PLAN.md` section 10). So the tag is `vX.Y.Z` and the first release of the modular version is `v1.3.0` once `package.json` says 1.3.0. The `v1.2.0` in the examples is a placeholder, changed together with the chart's `appVersion` and the image tags at that release.

### Notes for 8g-8b

- Kind job: kind 0.33.0 (look up again), the CloudNativePG operator and the Barman Cloud plugin (versions in the 8g-6c-2 archive), cert-manager if the plugin needs it, Valkey, and a Garage Pod from `dxflrs/garage:v2.6.0` with the `GARAGE_DEFAULT_*` variables (one variable for the image, so RustFS is a one-line swap). Install the chart, check `/healthz` through the Ingress controller (the community Ingress NGINX is retired: look up what to use), do a rolling update and a rollback with a WebSocket client connected, kill a pod, then **take a backup and restore it into a second cluster**: this proves or breaks Garage with Barman Cloud. Install the Prometheus Operator CRDs and kube-state-metrics and look at `/api/v1/rules` (first live check of the metric names).
- Chart publishing: push the chart as an OCI artifact to GHCR from `release.yml` (look up `helm push`, signing with cosign, and the provenance of 4.x), then change the GitOps examples to read the OCI chart.
- 8g-8c: `docs/KUBERNETES.md` takes over the SQLite, PostgreSQL backup, restore, monitoring and object-store text of `docs/DEPLOYMENT.md`, and holds the External Secrets and Sealed Secrets text the plan promised; link it from the README.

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
