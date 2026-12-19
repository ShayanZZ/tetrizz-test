# TetriZZ progress log, archive: Phase 8g-6c-1 (Kubernetes part 6c-1)

> Moved here word for word from `docs/PROGRESS.md` on 16 Dec 2026 so that the live file stays short. Find the section with `grep -n "^## Phase" docs/archive/PROGRESS-phase-8g-6c1.md`, then read it with `sed -n 'START,+60p'`.

## Phase 8g-6c-1 - SQLite lite mode, the backup CronJob and the restore script (done)

15 Dec 2026, from `TetriZZ_phase8g6b.zip` (the owner said "continue"). The page and the server's source are unchanged; the snapshot tool in the server image, `apps/server/tools/sqlite-backup.mjs`, gained `--idle`. No Docker and no cluster in this sandbox. Versions looked up live on 15 Dec 2026: Node 26.15.0 (the latest of the 26 line on npm; LTS since 28 Oct 2026 by nodejs/Release `schedule.json`), Helm 4.3.3 (GitHub's latest tag; the conda-forge build, as `get.helm.sh` is not reachable), kubeconform 0.8.0, kube-linter 0.8.3, helm-docs 1.15.1, Valkey 9.2.2 (conda-forge `valkey-server`, only to run the tests that need a store: `TEST_VALKEY_BIN`). CloudNativePG 1.31.0 and plugin-barman-cloud 0.16.0 are the newest tags on GitHub (their tags only; their documents were not read).

### What changed

- **`database.driver: sqlite`** (`values.yaml`, `values.schema.json`, `templates/server-deployment.yaml`, `server-configmap.yaml`, `sqlite-pvc.yaml`, helpers): the server gets `SQLITE_PATH=/data/sqlite/tetrizz.db`, a `ReadWriteOnce` claim at `/data/sqlite` (`database.sqlite.storage`: `size` 1Gi, `storageClass`, `existingClaim`, `fsGroup` 1000 added to the pod security context unless you set one), and `strategy: Recreate`. No PodDisruptionBudget (the existing rule: one pod). The schema refuses `sqlite` with `replicaCount` over 1, the Redis backplane, the chart's Valkey, an autoscaled server and a CloudNativePG `Cluster`; the template has its own messages for the first three.
- **`database.sqlite.backup`** (`templates/sqlite-backup-cronjob.yaml`, `sqlite-tools-configmap.yaml`, `files/sqlite-backup.sh`, `files/sqlite-restore.sh`): a CronJob (daily 03:17, `Forbid`, `backoffLimit 0`, both deadlines, the restricted contexts, the server image) that must run on the node of the server pod (required pod affinity on the hostname), mounts the data claim and a second claim (`<fullname>-sqlite-backup`, 5Gi) and runs `sh /scripts/backup.sh`: a live snapshot (`VACUUM INTO`) straight onto the backup volume, gzip, `gzip -t`, the compressed copy read back and checked (integrity and tables), then moved into `daily/`; one copy a week into `weekly/` when none is under 7 days old; the newest 7 daily and 4 weekly kept; leftovers of a killed run cleared. A network policy denies everything for the backup pod. Both claims carry `helm.sh/resource-policy: keep`.
- **`restore.sh`** (in the same ConfigMap) and **`examples/sqlite-restore-pod.yaml`**: checks the backup first (gzip, integrity, tables), refuses while the database is open (`--idle`), moves the old database with its `-wal` and `-shm` into `before-restore-<time>/` and puts the checked copy in place. It deletes nothing.
- **`sqlite-backup.mjs --idle <file>`**: exit 0 only when it can take the exclusive lock without waiting. Tried with a real open connection: busy while one is open, free after it is closed, no stray `-wal` or `-shm`.
- **Checker** (`tests/harness/check_chart.py`): 7 new refusals, 2 new accepted sets (`ci/sqlite-values.yaml`, and without the backup), a lite-mode section (Recreate, one pod, no PDB or autoscaler, `SQLITE_PATH`, the claim and its mount, `fsGroup`, the scripts in the ConfigMap equal to `files/`, the safety steps present in both scripts, and every property of the CronJob listed above), the backup's network policy, and the restore pod example validated by kubeconform. Broken on purpose 8 ways (RollingUpdate, no hostname affinity, no `gzip -t`, no `--idle`, no `fsGroup`, a backup pod that may connect out, a claim that goes with the release, a wrong mount): all caught.
- **Tests** (`tests/server/sqlite-lite-mode.test.ts`, 14): the scripts run for real with `sh` against databases made by the server (`openRepository`): a live snapshot while the server writes, the copy read back holds the players, rotation, weekly rule, a damaged database or a wrong gzip stream (a fake `gzip`) keeps no copy, a restore moves the old database aside, onto an empty volume, refused while the database is open, refused for a truncated gzip, a non-database and a database without the tables, nothing changed on every refusal. Mutating the scripts (seven safety steps removed one at a time) was caught each time; one mutant (the snapshot step ignored) is equivalent, since the read-back check refuses an empty snapshot anyway. `deploy-kubernetes.test.ts`: `SQLITE_PATH` is now a setting the chart owns.
- **Docs:** `docs/DEPLOYMENT.md` (the Kubernetes paragraph and a new "The lite mode: SQLite on one pod" with the backup and the five restore steps), `NOTES.txt`, the chart README (helm-docs).

### Decisions (mine; the owner can overrule)

- `sqlite` with the Redis backplane is refused even with one pod: it gains nothing and would keep a Valkey for no reason. The lite mode is `memory` and one pod.
- The claims are kept when the release is uninstalled, because losing the game's data on `helm uninstall` is worse than a leftover claim. Price: a reinstall with the same release name stops at "exists and cannot be imported" until the claim is deleted or named with `existingClaim`.
- The restore is a one-off Pod made from an example, not a chart Job: a Job is immutable and its argument (the file name) changes each time. The `--idle` check is the guard against restoring under a running server, because a pod cannot ask the API.
- The snapshot goes to the backup volume, not the data volume, so a backup never takes space the database needs.
- The copies are in the same cluster and the chart does not copy them off-site (no image with a cloud client is chosen). The docs and the values say so.

### Not done, not tried

- Nothing ran on a cluster: the pod affinity to the server's node, `fsGroup` on a real volume, `timeZone` on the CronJob, `sh` and GNU `find -printf` in the real server image (the tests run them on Ubuntu; the image is `node:*-trixie-slim`, Debian, which has GNU findutils, but no Docker here to look), the restore pod. The kind job of 8g-8 is where these get run.
- No off-site copy; no restore test of a volume snapshot.
- The browser harness and `verify.py` were not run (the page is unchanged). Full unit suite: 85 files passed and 2 (`cluster-redis`, `server-cluster`) could not load without a Valkey binary; they and the two other store tests passed afterwards with Valkey 9.2.2. It was not one combined run. `check_chart.py` is Python and was not run through a formatter (Prettier does not cover it).

### Seen

- The Redis-dependent tests need `TEST_VALKEY_BIN` or `valkey-server` on `PATH`; without it they report "No test suite found", which looks like a failure of the file.
- Helm 4.3.3 re-creates a claim that is missing on `helm upgrade` (read in `pkg/kube/client.go`), which the lost-volume paragraph of the docs relies on.

### Notes for 8g-6c-2

- PostgreSQL backups through the operator: 1.31 is the last CloudNativePG minor with native Barman Cloud, so decide native or plugin-barman-cloud (0.16.0) after reading their documents live; `ScheduledBackup`, the object store and its credentials Secret, retention, `database.cnpg.backup.*` values, schema refusals (a backup with no destination), the checker and a values file. The `-system-` image already carries the Barman tools (8g-6a).
- The tested restore procedure for PostgreSQL: a new `Cluster` with `bootstrap.recovery`, written as an example manifest that kubeconform validates and as steps in the docs; say plainly that no cluster ran it.
- Ask the owner whether the SQLite backup should get an off-site hook (a values `offsite` with an image and a command, or leave it to volume snapshots).
- In 8g-8 the SQLite and backup text of `docs/DEPLOYMENT.md` moves into `docs/KUBERNETES.md`, and the kind job runs the CronJob (`kubectl create job --from=cronjob/...`) and the restore.
