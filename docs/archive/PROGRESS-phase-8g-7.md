# Progress log: Phase 8g-7 (Kubernetes part 7)

Moved out of `docs/PROGRESS.md` on 18 Dec 2026 to keep the live file short.

## Phase 8g-7 - Monitoring in the chart (done)

16 Dec 2026, from `TetriZZ_phase8g6c2.zip` (the owner answered the two open questions and said "continue"). The page and the server's source are unchanged. No Docker and no cluster in this sandbox. Versions looked up live on 16 Dec 2026: Node 26.15.0 (LTS since 28 Oct 2026, nodejs/Release `schedule.json`), Helm 4.3.3 (conda-forge build), kubeconform 0.8.0, kube-linter 0.8.3, helm-docs 1.15.1, CloudNativePG 1.31.0, the Barman Cloud plugin 0.16.0, Prometheus Operator 0.96.0, **Prometheus 3.17.0** (`promtool`, newly installed here and in CI), kube-state-metrics (`main` docs). The owner's answers: the SQLite backup's off-site step is "the recommended one"; the real install's object store is **MinIO**.

### What changed

- **`monitoring` values** (`values.yaml`, `values.schema.json`; all off): `namespace`, `labels`, `serviceMonitor` (interval, scrapeTimeout, relabelings, metricRelabelings), `podMonitor` (interval, scrapeTimeout), `prometheusRule` (`job`, `pods`, `database`, `backupMaxAgeHours` 36, `walSegmentsWaiting` 10), `dashboards` (`namespace`, `labels` with the sidecar's `grafana_dashboard: "1"`, `annotations`, `nodeJob`, `analytics`). The schema refuses every monitoring object without `metrics.enabled`, and the PodMonitor without `database.cnpg.enabled`; the templates refuse again with a message.
- **Templates**: `monitoring-servicemonitor.yaml` (the `http` port of the server Service, `/metrics`, a Bearer `authorization` from `metrics.existingSecret`/`secretKey` when set), `monitoring-podmonitor.yaml` (pods of the chart's `Cluster` by `cnpg.io/cluster`, port `metrics`), `monitoring-prometheusrule.yaml`, `monitoring-dashboards.yaml`; helpers `tetrizz.server.minPods`, `tetrizz.monitoring.namespace`, `.job`, `.needMetrics`; `NOTES.txt` hints.
- **One source for the rules and dashboards**: `scripts/sync-chart-monitoring.mjs` (`npm run chart:sync`, `--check`) copies `deploy/prometheus/rules/tetrizz.yml` and `deploy/grafana/{dashboards,analytics/dashboards}` byte for byte into `deploy/helm/tetrizz/files/monitoring/`; the template renders groups `tetrizz-server` (always) and `tetrizz-cluster` (with a Redis-type backplane) after replacing `job="tetrizz"` by the job the series really have (the server Service's name, or `prometheusRule.job`); the dashboards get the same replacement and `job="node"` becomes `nodeJob`.
- **`files/monitoring/chart-rules.yml`** (placeholders `@NAME@`, filled by the template, so the file is plain YAML): groups `tetrizz-pods` (no server; fewer than the chart runs; deployment unavailable; restarts; crash loop; OOM kill), `tetrizz-postgres` (down; no metrics), `tetrizz-postgres-backup` (last backup too old; last backup failed; no backup metrics; WAL archiving failing; WAL backlog above `walSegmentsWaiting`, critical; plugin sidecar restarted, init container or not), `tetrizz-sqlite-backup` (too old; never succeeded, with kube-state-metrics' cronjob metrics).
- **Examples**: `examples/sqlite-backup-volumesnapshot.yaml` (the answer to the SQLite off-site question), `examples/alertmanagerconfig.yaml` (Telegram and Discord, critical hourly, the rest every four hours, as the Compose routes do). `ci/monitoring-values.yaml` (everything, PostgreSQL with backup, bearer token, another namespace) and `ci/monitoring-sqlite-values.yaml` (lite mode, a `job` override).
- **CRD fixtures** (`tests/fixtures/k8s-schemas`, README updated): ServiceMonitor, PodMonitor, PrometheusRule, AlertmanagerConfig (v1alpha1), VolumeSnapshot, from the datreeio catalog.
- **Checker** (`tests/harness/check_chart.py`): 8 refusals and 4 accepted cases; a "monitoring" section: ServiceMonitor selector/port/token against the Service and the server's env, PodMonitor against the `Cluster`, every alert has severity, summary and description, no placeholder left, one job and only the release's namespace in the expressions, the right groups for the rendering, pod patterns fullmatch the pods the chart makes (and nothing else), `TetrizzFewerServers` against the replica count, dashboards parse as JSON with no Compose job left; then `promtool check rules` and **`promtool test rules`** (`tests/fixtures/promtool/chart-postgres.test.yml`, `chart-sqlite.test.yml`: 29 alert checks over the rendered rules). Broken on purpose, both fail: a `for` changed, and the job not replaced.
- **Tests** (`tests/server/chart-monitoring.test.ts`, 4): the copies are current (`--check`), the borrowed metric names are exactly the list read in the docs, the placeholders match the template, no `tetrizz_*` metric in the chart's own rules.
- **CI**: the chart job fetches promtool 3.17.0 with a pinned SHA-256 (checked against the release's `sha256sums.txt`). **Docs**: `docs/DEPLOYMENT.md` ("Monitoring on Kubernetes", the MinIO-first "The object store" paragraph with its warning, "Off-site copies" for SQLite), the chart README (helm-docs), `NOTES.txt`.

### Decisions (mine; the owner can overrule)

- **SQLite off-site: no hook, a `VolumeSnapshot` of the backup volume taken by the storage layer** (the owner said "the recommended one"). A hook that runs the owner's command cannot be tested here, and a snapshot is the layer's own tool. Scheduling snapshots is left to what the cluster already has; the chart ships no scheduler.
- **MinIO first in the guide, with a warning**: the community edition is archived (see "Seen"). The values need no change; the guide names maintained choices and asks for a test restore on whichever store is used.
- **Explicit toggles, no `.Capabilities` check** (as for the operator and the plugin): `helm template` and GitOps tools have no cluster. The PodMonitor is the chart's own because the operator's `enablePodMonitor` is deprecated (CloudNativePG monitoring page).
- **Rules by copy plus a render-time job rewrite**, not a hand-written second set: a Helm chart cannot read outside its folder, so there are copies with a drift test. The rewrite is `job="tetrizz"` only; one release per namespace and Prometheus is assumed (documented).
- **No alert on rooms adopted**: every rolling update hands rooms over (the reason the Compose rules give); `TetrizzRoomsAbandoned` covers a pod that died. The deprecated `cnpg_collector_*backup*` metrics are not used; the plugin's `barman_cloud_cloudnative_pg_io_*` are.
- **The Alertmanager side is an example, not a template**: the cluster's Alertmanager and its selector label are the owner's; a validated example (kubeconform with the CRD schema, a wrong `chatID` type refused) is safer than a template that guesses them.
- Backup age 36 h and WAL backlog 10 files are guesses with a reason in the values; the sidecar-restart rule reads both the init-container and the container metric because the plugin adds the sidecar to `initContainers` (plugin 0.16.0 source) and whether it is restartable was not read.

### Not done, not tried

- **Nothing ran on a cluster.** The metric names of kube-state-metrics (pod, init container, deployment, cronjob), CloudNativePG (`cnpg_collector_up`, `cnpg_collector_pg_wal_archive_status{value="ready"}`, `cnpg_pg_stat_archiver_failed_count`) and the plugin come from their docs and sources, not from a live scrape. Whether the plugin exports its backup metrics before the first backup finishes is unknown (the "no backup metrics" alert waits one hour).
- No HPA-at-maximum alert (the kube-state-metrics page for the HPA was not read). No PostgreSQL dashboard (CloudNativePG ships its own). The Loki panel of the health dashboard shows nothing without a `loki` data source.
- The `deploy` job in CI still pins promtool 3.13.7. The Compose rules and their tests passed with 3.17.0 here; bump it after a CI run.
- `cluster-redis` and `server-cluster` (no Valkey binary) and the browser harness (the page is unchanged) were not run. Full unit suite: 87 files passed and 2 could not load; 1128 tests passed, 36 skipped. CI has not run any of this.

### Seen

- **MinIO's community edition is dead**: `github.com/minio/minio` says it was archived by the owner on 25 Apr 2026 (read-only) and "no longer maintained"; the community edition is source-only, the old binaries get no updates, and the alternatives it names are AIStor Free and AIStor Enterprise. The plugin's current object-store examples mention RustFS (seen in a search result, not read in full).
- `promtool test rules` with a sample interval longer than 5 minutes makes series stale between samples, so an alert with `for` never fires; use `interval: 1m` and long `0x2000` runs. `absent(selector{a="x"})` keeps the equality labels (`namespace`, `cronjob`); `absent(expr)` of a comparison has none.
- Helm's `replace` on `.Files.Get` is the way to fill a rules file: its Prometheus `{{ $value }}` texts would clash with Helm's own template syntax if the file were run through `tpl`.
- `api.github.com` is rate-limited here; `raw.githubusercontent.com` and the release redirect work.

### Asked of the owner

1. (Answered 17 Dec 2026: MinIO is out, the owner left the choice to Claude; Garage was picked in 8g-8a.) MinIO's community edition is archived. Do you keep MinIO (AIStor Free is the maintained route) or move to a maintained store (Garage, SeaweedFS, Ceph RGW, RustFS)? The chart works with any; 8g-8's kind job needs a local S3-compatible service and will not use the archived MinIO image unless you say so.

### Notes for 8g-8

- The kind job can install the Prometheus Operator CRDs and kube-state-metrics and apply the three monitoring objects, then look at `/api/v1/rules` and the targets: that is the first live check of every metric name above. Also: back up to a local S3-compatible service, restore, rolling update, rollback, kill a pod.
- `docs/KUBERNETES.md` takes over the SQLite, PostgreSQL backup, restore and monitoring text of `docs/DEPLOYMENT.md`; the object store paragraph (Garage first since 8g-8a) moves with it.
