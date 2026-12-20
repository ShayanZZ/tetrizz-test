# Progress log: Phase 8g-8a and the two fixes after it (Kubernetes part 8a)

Moved out of `docs/PROGRESS.md` on 20 Dec 2026 to keep the live file short, word for word. The sections are in the order they stood there: the second fix (19 Dec), the first fix (18 Dec), then Phase 8g-8a itself (17 Dec).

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
