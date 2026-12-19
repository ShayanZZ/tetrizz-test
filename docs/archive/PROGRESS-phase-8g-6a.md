# TetriZZ progress log, archive: Phase 8g-6a (Kubernetes part 6a)

> Moved here word for word from `docs/PROGRESS.md` on 15 Dec 2026 so that the live file stays short. Find the section with `grep -n "^## Phase" docs/archive/PROGRESS-phase-8g-6a.md`, then read it with `sed -n`. Do not read the whole file.

## Phase 8g-6a - PostgreSQL by a CloudNativePG Cluster in the chart (done)

14 Dec 2026, from `TetriZZ_phase8g5.zip` (the owner said "continue"). The page and the server are unchanged. No Docker and no cluster in this sandbox. Versions looked up live on 14 Dec 2026: CloudNativePG 1.31.0 (10 Dec 2026; it supports PostgreSQL 19 and Kubernetes 1.37; 1.30.x is supported until 10 Mar 2027 and 1.31.x until about June 2027; 1.31 is the last minor with native Barman Cloud), Valkey 9.2.2 (9 Dec 2026; the Compose stack already pins it), PostgreSQL 19.0 (19 Nov 2026) and 18.7 (12 Nov 2026, the newest of 18), Node 26.15.0, Helm 4.3.3 (conda-forge), kubeconform 0.8.0, kube-linter 0.8.3, helm-docs 1.15.1 (GitHub's API was rate-limited, so the tags were read from the `releases/latest` redirect). The tools are not in the zip: a new chat installs them again (Node with `npm i node@26.15.0` into a tools folder; Helm from conda-forge; the others from GitHub releases).

### What changed

- **`database.cnpg`** (`values.yaml`, `values.schema.json`, `templates/postgres-cluster.yaml`): `enabled`, `instances` (3), `image` (`ghcr.io/cloudnative-pg/postgresql:18.7-system-trixie`), `imagePullPolicy`, `databaseName` (also the owner role), `storage.size` and `storageClass`, `resources` (memory request equal to limit), `parameters` (`postgresql.parameters`) and `antiAffinity` (`soft`, `hard`, `none`). The `Cluster` has no superuser Secret, `primaryUpdateMethod: switchover`, the chart's `topologySpread`, `nodeSelector`, `tolerations`, `priorityClassName` and `imagePullSecrets`. Its name is `<fullname>-postgres`, cut so that the operator's `-rw`, `-r`, `-ro` and instance number fit.
- **The server's address**: with `cnpg.enabled` the Deployment reads `DATABASE_URL` from `<cluster>-app`, key `uri` (helpers `tetrizz.database.secretName` and `secretKey`); the server pods wait in `CreateContainerConfigError` until the operator has made that Secret. `database.existingSecret` and `cnpg.enabled` together are refused by the template; the schema asks for one of them with `database.driver: postgres`.
- **`networkPolicy.egress.database.to`** defaults to the Cluster's pods (`cnpg.io/cluster: <name>`) when it is empty and `cnpg.enabled`; naming a destination still wins.
- **`ci/cnpg-values.yaml`**, and the vendored `tests/fixtures/k8s-schemas/postgresql.cnpg.io/cluster_v1.json` (the catalog's copy is older than 1.31: it has no `resourcesUpdateStrategy`; the chart uses older fields only).
- **Checks.** `check_chart.py`: for a rendered `Cluster` (server reads the operator's Secret, no superuser, image pinned, the same PostgreSQL major as `compose.postgres.yaml`, owner is the database, a size, memory request equal to limit, labelled as the database, spread selects its own pods, the server's policy reaches its pods); 6 new refusals (an existing Secret beside the Cluster, the database off, `:latest`, no instance, a size that is not a quantity, a database name that is not a name) and one acceptance; kubeconform reads the `Cluster` against the vendored schema and a broken one is refused. `tests/server/deploy-kubernetes.test.ts` has 6 new tests (the PostgreSQL major against Compose and CI, the Secret key and the URL schemes the server takes, pool times most pods below PostgreSQL's 100 connections, no superuser and a pinned image, no password value, the refusals).

### Decisions (mine; the owner can overrule them)

- **The chart makes the `Cluster`; it does not install the operator.** An operator and its CRDs are cluster-wide and have their own life cycle; the guide (8g-8) says to install it by the project's own instructions first. With no operator, `helm install` fails at the `Cluster` kind.
- **The default image is PostgreSQL 18, not 19.** The server is tested on 18 (Compose and CI), 19.0 is three weeks old and the first 19 update is not out. CloudNativePG 1.31 supports 19 and defaults new clusters to it; one value (`database.cnpg.image`) moves the chart there, after the server's PostgreSQL tests run on 19. A test keeps the chart on the major Compose and CI run.
- **The `-system-` image type**: it carries the Barman Cloud tools that 8g-6c needs for backups; the tag form `MM.mm-system-trixie` is the one the project documents.
- **Asynchronous replication by default, 3 instances.** The data is analytics and rooms are not in it; a failover loses at most the last moments of it. CloudNativePG 1.31's `postgresql.synchronous` is not exposed yet.
- **`antiAffinity: soft`**, as for the other pods: a small cluster still starts.
- **No chart-made NetworkPolicy for the database pods.** The operator needs its own paths to them (instance manager, replication); a deny-by-default there is the owner's to write with the operator's examples, and the chart's server policy only decides who the server may reach.

### Verified here

- `check_chart.py --require`: all pass (9 values files; kubeconform on Kubernetes 1.34.0 and 1.37.4: 99 resources valid; kube-linter no findings; README equal to helm-docs). Eight deliberate breaks of the chart, each failed the chart check (the wrong Secret key, a superuser Secret, a memory request below the limit, a policy that selects other pods, PostgreSQL 19 against Compose's 18, a spread selecting other pods, a database owned by another role, the Secret-and-Cluster refusal removed); the chart was restored after each. Four deliberate breaks, each failed the unit test (the major, the pool size, the superuser, the Secret key).
- `tests/server/deploy-kubernetes.test.ts`: 30 tests.

### Not done, and not tried

- **No cluster, no operator.** The `Cluster` was never applied; the operator's reading of every field, the `-app` Secret's `uri` key and its URL scheme (the server takes `postgres://` and `postgresql://`), the pods' labels, and whether `ghcr.io/cloudnative-pg/postgresql:18.7-system-trixie` exists (the registry is not reachable from the sandbox) are from the documentation, not seen. The kind job is 8g-8.
- No backups of the Cluster (8g-6c), no `ServiceMonitor` or `PodMonitor` (8g-7), no `postgresql.synchronous`, no separate WAL volume, no pooler.

### Seen

- **The 14 refusals that 8g-5 reported were never run.** In `check_chart.py` the loop over `REFUSED` came before `REFUSED.update(...)` that adds them, so only the first 15 ran, and the 8g-5 note counted the others as passing. The loop now runs after the update: 35 refusals run and all pass, so the schema and the template did refuse what they should; only the proof was missing.

### Notes for 8g-6b

- In-chart Valkey: decide how it is made. A hand-written StatefulSet is out by the plan. A single-pod Deployment with no storage (`--save "" --appendonly no`, `maxmemory` below the limit and `noeviction`, a password from a Secret put into `REDIS_URL` by `$(VAR)` in the env, probes with `valkey-cli`, a Service, a policy that lets only the server in) is the likely choice for small installs; the production way stays an external endpoint. Before it, find out what the server and the pods do when the store restarts empty (rooms and snapshots live in it; `/readyz` answers 503 while it is down) and say so in the values. The server takes one `REDIS_URL` only (no Sentinel).
- `networkPolicy.egress.backplane.to` can default to the in-chart pods as the database's does now. The check script's per-Deployment loop assumes `server` and `web`; a third Deployment needs its own entries there.
- Look up the Valkey image tag again (9.2.2 today; Docker Hub is not reachable from here, so the digest cannot be read).
