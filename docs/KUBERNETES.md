# TetriZZ on Kubernetes

The Helm chart in `deploy/helm/tetrizz` runs the room server as several pods behind one Service and the page as a second
Deployment, with an Ingress or a Gateway API route, network policies, autoscaling, a PostgreSQL made by CloudNativePG, a Valkey
of its own, backups and monitoring as options. This guide is for the person who installs and runs it. The settings of the
server itself are in `docs/SERVER.md`; the other ways to run the game are `docs/DOCKER.md` (one machine, Docker Compose) and
`docs/DEPLOYMENT.md` (a static host). The chart's own README lists every value.

## What was tested

The `kubernetes` job of `.github/workflows/ci.yml` (`tests/kind/run.sh`) runs on every push. It makes a four-node
[kind](https://kind.sigs.k8s.io/) cluster, installs cert-manager, CloudNativePG, the Barman Cloud plugin, the Traefik ingress
controller and a Garage object store, installs this chart into a namespace that **enforces the restricted Pod Security
profile**, and checks, on the oldest Kubernetes the chart supports (1.34.11) and on a newer one (1.37.0):

- the three server pods start **without one restart**, on different nodes, and the page and `/healthz` answer through the ingress
  while `/metrics` and `/readyz` do not;
- `helm test` passes;
- a rolling update and a rollback, each with two players in a public room: not one of about 350 requests to the page and
  `/healthz` failed, the players were dropped two or three times (once per pod that was replaced) and were back within 0.1 s,
  holding the host role again;
- the pod that holds a room is killed with no grace period, and another pod takes the room;
- a base backup reaches the object store, and a **second installation made from that backup finds the row** that the first one
  held.

The last run is of 20 December 2026: both versions passed in about 7.5 minutes each. What the job does **not** do: the network
policies, the Gateway API routes, autoscaling and KEDA, the monitoring objects (there is no Prometheus Operator in the job), the
lite mode with SQLite, a PostgreSQL with replicas and a failover (it runs one instance), a restore to a point in time, a Garage
on its own machine behind a certificate, and any cloud load balancer, whose idle timeouts decide how long a WebSocket lives.
Where a section below says something was not run on a cluster, it is one of these.

## What you need

- Kubernetes 1.34 or newer (`kubeVersion` of the chart), `kubectl`, and Helm: the kind job and the chart's checks use Helm 4.3.3;
  Helm 3 has not been tried.
- An ingress controller, or a Gateway API implementation (v1.2 or newer for the `timeouts` field), for the public address. The
  chart sets no controller-specific annotation: the WebSocket timeouts of an Ingress are the controller's own
  (`deploy/helm/tetrizz/examples/ingress-tls-values.yaml` explains this at its top).
- For `database.cnpg.enabled`: the **CloudNativePG operator** (1.30 or newer) and, for backups, the Barman Cloud plugin and
  cert-manager. The chart installs none of them. See "Backing up PostgreSQL" below.
- For `monitoring.*`: the Prometheus Operator's CRDs and, for the dashboards, Grafana with its dashboard sidecar.
- Container images. The defaults are `ghcr.io/shayanzz/tetrizz-server` and `ghcr.io/shayanzz/tetrizz-web` (`docs/DOCKER.md`,
  "Published images"); change `image.repository` and `web.image.repository` for a copy of your own, and in production pin the
  images by digest (`image.digest`, as `ci/production-values.yaml` does).

## Choose a shape

| Shape      | Database                                     | Backplane                  | Pods                                | Start from                                                 |
| ---------- | -------------------------------------------- | -------------------------- | ----------------------------------- | ---------------------------------------------------------- |
| Lite       | SQLite on a volume                           | memory                     | one server pod, updated by Recreate | `ci/sqlite-values.yaml`, the section "The lite mode" below |
| Small      | CloudNativePG `Cluster` made by the chart    | the chart's own Valkey pod | three server pods                   | `tests/kind/values.yaml` (what the kind job installs)      |
| Production | PostgreSQL you run or buy, named by a Secret | Valkey or Redis you run    | three or more                       | `ci/production-values.yaml`                                |

The schema refuses a shape that would lose rooms (several pods on the memory backplane, SQLite with more than one pod, and so
on) with a message that names the values, before anything is created. One Valkey pod, the chart's own, is one point of failure:
while it is down `/readyz` answers 503 and the pods leave the Service, and the comments of `backplane.valkey` in `values.yaml` say what a
restart costs. Use a highly available store of your own when that matters.

## Install

The chart is not published yet: the release workflow pushes it only when a version tag is pushed, and that part has not run.
Until then install from a checkout of the repository (every command below is the same with the chart's address in its place).

```sh
kubectl create namespace tetrizz
kubectl label namespace tetrizz pod-security.kubernetes.io/enforce=restricted
# make the Secrets named in your values first (next section), then:
helm install tetrizz deploy/helm/tetrizz --namespace tetrizz -f my-values.yaml
helm test tetrizz --namespace tetrizz
kubectl get pods --namespace tetrizz
```

The restricted profile is optional, but the chart is built for it (non-root, a read-only root file system, every capability
dropped) and the kind job enforces it, so a pod that it refuses is a fault to report. A first `my-values.yaml` for the small
shape, with the host name changed to yours (the TLS example is `examples/ingress-tls-values.yaml`):

```yaml
replicaCount: 3
backplane:
  valkey:
    enabled: true
    existingSecret: tetrizz-valkey-auth
database:
  cnpg:
    enabled: true
    storage:
      size: 5Gi
ingress:
  enabled: true
  className: traefik
  hosts:
    - play.example.org
```

A page on another host than the server needs `server.allowedOrigins` (`docs/SERVER.md`); the page and `/ws` on one host need
nothing. Once the pods are `Running` and `Ready`, open the host name: the page loads, and online rooms use the server.

**After the first release tag** the chart is also an OCI artifact, signed with cosign (keyless, by the release workflow's
identity) and attested by GitHub. The tag must be the version in `package.json` (`v1.3.0`, say); the chart's version is the
tag's without the `v`. The release's job summary prints the commands with the digest filled in:

```sh
helm install tetrizz oci://ghcr.io/<owner>/charts/tetrizz --version 1.3.0 --namespace tetrizz -f my-values.yaml
cosign verify ghcr.io/<owner>/charts/tetrizz@sha256:<digest> \
  --certificate-identity-regexp 'https://github.com/<owner>/<repository>/.github/workflows/release.yml@.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Upgrade with `helm upgrade` (same arguments) and go back with `helm rollback tetrizz <revision> --namespace tetrizz`. Both are
what the kind job does with a player connected.

## The Secrets

The chart never holds a secret value. It names a Secret that already exists, and the server pods wait in
`CreateContainerConfigError` until it does. The names are yours; the keys are these:

| Value that names the Secret                       | Key (default)                                                   | When                                                                              |
| ------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `database.existingSecret`                         | `DATABASE_URL` (`database.secretKey`)                           | `postgres` without `database.cnpg.enabled`; with it the operator makes the Secret |
| `backplane.existingSecret`                        | `REDIS_URL` (`backplane.secretKey`)                             | `redis` without `backplane.valkey.enabled`                                        |
| `backplane.valkey.existingSecret`                 | `password` (`backplane.valkey.secretKey`)                       | the chart's own Valkey; letters and digits only, it goes into an address          |
| `metrics.existingSecret`                          | `METRICS_TOKEN` (`metrics.secretKey`)                           | optional bearer token for `/metrics`                                              |
| `notifier.existingSecret`                         | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL` | optional, each key optional                                                       |
| `database.cnpg.backup.credentials.existingSecret` | `ACCESS_KEY_ID`, `ACCESS_SECRET_KEY` and the region key         | backups to an object store (below)                                                |

For a first try, make them by hand:

```sh
kubectl create secret generic tetrizz-valkey-auth --namespace tetrizz \
  --from-literal=password="$(openssl rand -hex 24)"
```

A Secret that lives in a shell history or in a Git repository is not a secret. Two ways to keep them out of both:

**External Secrets Operator.** It reads the value from a store you already run (a cloud's secret manager, Vault, ...) and makes
the Secret in the namespace. The store and its credentials are yours; see the operator's documentation for yours. The
`ExternalSecret` for the Valkey password looks like this (the API version is `external-secrets.io/v1`, the one the project's
documentation shows on 20 December 2026):

```yaml
apiVersion: external-secrets.io/v1
kind: ExternalSecret
metadata:
  name: tetrizz-valkey-auth
  namespace: tetrizz
spec:
  refreshInterval: 1h
  secretStoreRef:
    kind: ClusterSecretStore
    name: my-store
  target:
    name: tetrizz-valkey-auth
  data:
    - secretKey: password
      remoteRef:
        key: tetrizz/valkey
        property: password
```

**Sealed Secrets.** `kubeseal` encrypts a Secret with the public key of the controller in your cluster, and the result
(`bitnami.com/v1alpha1`, kind `SealedSecret`) can be committed. The `SealedSecret` and the Secret it makes must have the same name
and namespace, and only that cluster can open it, so back up the controller's sealing key, or a lost cluster takes every sealed
value with it:

```sh
kubectl create secret generic tetrizz-valkey-auth --namespace tetrizz --dry-run=client \
  --from-literal=password="$(openssl rand -hex 24)" -o yaml | kubeseal --format yaml > tetrizz-valkey-auth.sealed.yaml
kubectl apply -f tetrizz-valkey-auth.sealed.yaml
```

Both tools are installed from their own pages (look up the release you want; none is pinned here). Whatever makes the Secret, a
container reads a value from it **when it starts**: after the value changes, run `kubectl rollout restart
deployment/tetrizz-server --namespace tetrizz` (a release called `tetrizz` makes a Deployment called `tetrizz-server`; another
release name makes `<release>-tetrizz-server`).

## Starting up: the wait for the database

PostgreSQL by CloudNativePG needs about a minute after the pods are created. The server therefore does not give up at the first
refused connection: it tries again, every 0.5 s doubling up to 5 s, for `DB_CONNECT_TIMEOUT_SECONDS` (default 120, 0 to 600; 0
gives up at once, as the first versions did) and logs each try as a warning (`the database does not answer yet; trying again`,
with the number of the try, the seconds waited and the reason; never the address). Only errors that mean "nobody answers yet" are
waited for: a wrong password or a database that does not exist stops at once with its own message.

The server does not listen while it waits, so the start-up probe has to outlast the wait. The chart's does: 90 failed checks two
seconds apart, 180 s, and it **refuses** values where `probes.startup.periodSeconds` times `failureThreshold` is shorter than the
wait plus 20 s. Raise both together if your database is slow to come up (`server.config.DB_CONNECT_TIMEOUT_SECONDS` and
`probes.startup.failureThreshold`). Without PostgreSQL (SQLite or no database) the server does not wait.

What you see on a fresh install: the server pods `Running` with `READY 0/1` for up to a minute, then `1/1`, and `RESTARTS 0` (the
kind job asserts that, on both versions; its pods were all `1/1` 50 s after they were created). If a pod stays `Running` but not `Ready`, read
its log (`kubectl logs <pod> --namespace tetrizz`): the retry warnings say what the database answers. If `RESTARTS` is above 0,
the wait ran out; `kubectl logs <pod> --previous` ends with `the database did not answer for N s (K attempts; last: ...)`.
That means a database that never came (a wrong host in `DATABASE_URL`, an operator that is not running), or one slower than the
wait.

## Updates and what the players see

A rolling update replaces the server pods one at a time. A pod that stops hands its rooms to another pod (`HANDOVER_ON_STOP`,
and the `preStop` wait of the chart), and the page takes its seat again when its socket closes, so a player in a room sees one
short reconnect per pod that is replaced, and the host keeps the host role. A pod that is killed instead of stopped (a node
that fails) loses its sockets at once; another pod adopts the room after the failure is noticed (`POD_TTL_SECONDS` and
`FAILOVER_SWEEP_SECONDS` in `docs/SERVER.md`). `podDisruptionBudget`, `topologySpread` and `antiAffinity` keep a node drain from
taking several pods at once. SQLite's lite mode is different: one pod, updated by Recreate, so every update drops everyone for
the time it takes the pod to start.

## The lite mode: SQLite on one pod

For a small install that needs neither Valkey nor PostgreSQL: `database.driver: sqlite`, `backplane.type: memory` and
`replicaCount: 1` (`deploy/helm/tetrizz/ci/sqlite-values.yaml` is the whole file). The server keeps its analytics in one SQLite
file on a volume (`database.sqlite.storage`; a local or block volume, not NFS). The price is one pod: the server is updated by
`Recreate` (two pods on one file would corrupt it), so an upgrade restarts it and the players reconnect, and a node that fails
takes the server with it until the pod starts elsewhere. The schema refuses `sqlite` with several pods, an autoscaler, the Redis
backplane or a CloudNativePG `Cluster`. The claims are kept when the release is uninstalled
(`helm.sh/resource-policy: keep`); delete them by hand when the data is no longer wanted.

**Backup.** A CronJob (`database.sqlite.backup`, daily at 03:17 by default) runs the server image on the node where the server
pod runs (a `ReadWriteOnce` volume is on one node only), takes a snapshot of the live database (`VACUUM INTO`, no downtime),
compresses it, reads the compressed copy back and checks it (integrity, the tables of the schema), and only then keeps it:
7 daily copies in `daily/` and 4 weekly ones in `weekly/` on a second volume. A failed check fails the Job and keeps no copy.
Look at the last runs with `kubectl get cronjob,job` and `kubectl logs job/<name>`; make one now with
`kubectl create job --from=cronjob/<release>-tetrizz-sqlite-backup backup-now`. **The copies are in the same cluster.** Copy the
backup volume off-site as well (a `VolumeSnapshot` of the backup volume, or your backup tool); the chart does not do that.

**Off-site copies.** The CronJob writes to a second volume of the same cluster, so a lost cluster takes the copies with the game.
The step that puts them elsewhere is a **snapshot of the backup volume, taken by your storage**: a CSI `VolumeSnapshot`, which a
cloud driver keeps outside the volume's own failure domain (a driver for a local disk does not: check yours). The chart has no hook
that runs a command of yours. Such a hook could not be tested here, and the day a restore needs it is the worst day to find that it
never worked; a snapshot is the storage layer's own, much used way. `examples/sqlite-backup-volumesnapshot.yaml` is one snapshot
(before an upgrade, say); take them on a schedule with whatever your cluster already uses (the cloud's snapshot policy, Velero,
SnapScheduler), because a second scheduler inside this chart would only be one more thing to keep working. To restore from a
snapshot, make a claim from it (`dataSource` of kind `VolumeSnapshot`), name it in `database.sqlite.backup.storage.existingClaim`,
and restore as below. If you would rather keep the copies in an object store, the CloudNativePG route (below) already does that for
PostgreSQL; the lite mode has no such option.

**Restore.** Try it once on a test install, before you need it.

1. Stop the server: `kubectl scale deployment/<server> --replicas=0`.
2. Edit `deploy/helm/tetrizz/examples/sqlite-restore-pod.yaml` (the names of your release, the image tag of the running server,
   the backup file: the Job's log names each copy, or list them with the `ls` command in the file's header) and apply it.
3. `kubectl logs pod/tetrizz-sqlite-restore`. The script checks the backup first and refuses if the database is still open. It does
   not delete the database that was in place: it moves it, with its side files, into `before-restore-<time>/` on the data volume.
4. `kubectl delete pod tetrizz-sqlite-restore`, then `kubectl scale deployment/<server> --replicas=1`, and wait for `/readyz`.
5. When the restored game is right, remove the old database: `kubectl exec deployment/<server> -- rm -r /data/sqlite/before-restore-<time>`.

On a lost volume: make the claims again (`helm upgrade` does when they are gone, or name your own with `existingClaim`), put the
last off-site copy on the backup volume, and restore from it the same way; an empty data volume needs no `before-restore`.
What is tested: the backup and restore scripts and the snapshot tool are run for real against databases the server made
(`tests/server/sqlite-lite-mode.test.ts`: a live snapshot, rotation, a damaged database or backup refused, a restore refused
while the database is open, an empty volume), and the chart's rendering is checked by `tests/harness/check_chart.py`. The kind job
installs the chart with PostgreSQL, so the lite mode (its volume, the backup CronJob and the restore pod) has **not run on a cluster
yet**.

## Backing up PostgreSQL (CloudNativePG)

`database.cnpg.backup` makes the `Cluster` keep two things in an S3-compatible bucket: every WAL file as soon as it is complete,
and a base backup on a schedule (daily at 03:17 by default, taken from a replica when there is one). Together they let a restore
stop at any moment inside the retention window (30 days by default), and the copies are outside the cluster, so they survive it.
It uses the Barman Cloud **plugin** of CloudNativePG: the operator's built-in Barman Cloud support is deprecated and 1.31 is the
last release that has it, so the chart does not use it.

**The object store.** Any S3-compatible service works. This guide starts with **Garage**, a small, maintained store that one
machine can run (`deploy/garage/`), and is the recommendation for the first real install. Why this one, as read on 17 Dec 2026:

- It is alive and funded: v2.6.0 came out on 25 November 2026 with an administration page paid for by NLnet, the 1.x line
  was retired on purpose, an official Helm chart exists, and GitLab's migration guide away from its bundled MinIO offers Garage as
  one option. It is developed by a French non-profit, Deuxfleurs, not by a company that sells a paid edition.
- It is small: one static program, no database to run beside it, and a single-node mode (`--single-node`) that makes the
  layout, a bucket and a key from environment variables on the first start.
- It does what Barman Cloud needs: `PutObject`, multipart upload, `ListObjectsV2`, `DeleteObjects`.

What it does not do, so that you know before you rely on it: **no object versioning and no Object Lock yet** (its
maintainers plan versioning for 2027), no server-side encryption, and one node holds one copy, so the machine's disk is the
only copy of your backups. Run it **on a machine that is not part of the cluster** (a small second VPS is enough) and back that
machine's volume up like any disk. Garage is AGPL-3.0; that matters only if you change its code and offer the changed program
to others, not for running it. The other maintained choices: **RustFS** (Apache 2.0; the plugin's documentation and
CloudNativePG's own tests now use it, but it reached 1.0 only in September 2026 and had several security fixes during its alpha
releases, so give it time before it holds the only copy), **SeaweedFS** (Apache 2.0, has versioning and Object Lock, more parts
to run), AIStor (MinIO's commercial product), Ceph RGW (made for a data centre, too much for this), or a cloud bucket.

`ci/cnpg-backup-values.yaml` is the setup for a self-hosted store like Garage: an endpoint behind its own certificate
authority, path-style addressing, the checksum switch below. The values do not change between stores except the endpoint,
`addressingStyle`, the CA and `checksumWhenRequired`. The plugin takes Amazon S3 as its reference implementation, so a problem
that appears on one store only is that store's incompatibility. **What ran:** the kind job (every CI run) backs up to a single-node Garage
inside the cluster, with `checksumWhenRequired: true`, and restores from it into a second installation; it passed on Kubernetes 1.34
and 1.37 on 19 and 20 December 2026, and the restored database had the row. **What did not:** a Garage on its own machine behind a
reverse proxy and a certificate, and any other store. Take your first backup and then **restore it once into a test cluster**
before you trust the store, whichever it is.

To run Garage on its own machine:

```sh
cd deploy/garage && cp env.example .env      # fill in .env with the commands it names
docker compose up -d
```

Garage does not speak HTTPS itself, and the S3 port carries your keys. The compose file binds it to the loopback address; put a
reverse proxy with a certificate in front of it. With Caddy on the same machine, this is all of it:

```
s3.backups.example.org {
	reverse_proxy 127.0.0.1:3900
}
```

(or keep the port on a private network such as WireGuard and use `endpointCA` for your own certificate authority). For a test,
or when a second cluster is the "other machine", Garage's own chart runs it inside Kubernetes: `helm repo add garage
https://garagehq.deuxfleurs.fr/_helm`, then `helm install --create-namespace --namespace garage garage garage/garage --set
garage.singleNode=true`. Inside the cluster it is not off-site.

Before the first install:

1. The operator (1.30 or newer; the chart's schemas are those of 1.31) and **cert-manager** run in the cluster, and the plugin is
   installed **in the operator's namespace** (usually `cnpg-system`), for example:

   ```sh
   kubectl apply -f https://github.com/cloudnative-pg/plugin-barman-cloud/releases/download/v0.16.0/manifest.yaml
   ```

   (or with the plugin's Helm chart; its installation page lists the checks). The chart installs neither the operator nor the
   plugin.

2. The bucket exists (nothing in the chart makes it; Garage's `GARAGE_DEFAULT_BUCKET` does) and you have a Secret with its keys:
   `kubectl create secret generic tetrizz-backup-s3 --from-literal=ACCESS_KEY_ID=... --from-literal=ACCESS_SECRET_KEY=... --from-literal=AWS_REGION=garage`
   (the region is the `s3_region` of `deploy/garage/garage.toml`; name its key with `credentials.regionKey: AWS_REGION`).
   On a cloud with roles (EKS, GKE) use `credentials.inheritFromIAMRole` and put the role on the instances' service account with
   `database.cnpg.serviceAccountAnnotations` instead.
3. Values (`deploy/helm/tetrizz/ci/cnpg-backup-values.yaml` is a whole file for Garage or another S3-compatible service of your
   own, `cnpg-backup-iam-values.yaml` one for Amazon S3 with a role): `backup.enabled`, `backup.destinationPath: s3://bucket/folder/`
   and `backup.credentials.existingSecret`. Some S3-compatible services need `addressingStyle: path` and
   `checksumWhenRequired: true` (uploads otherwise fail with an `x-amz-content-sha256` error). A service of another provider
   (Azure, Google Cloud) works through an `ObjectStore` you make yourself, named in `backup.existingObjectStore`.

The chart then makes an `ObjectStore` (where, with what keys, how long to keep), a `ScheduledBackup`, and the plugin entry of the
`Cluster`. `immediate: true` takes the first backup at once, so a wrong bucket or key shows in minutes: look at
`kubectl get backup,scheduledbackup`, `kubectl describe backup <name>` and `kubectl cnpg status <cluster>` (the WAL archiving
line) after the install. The plugin deletes what falls out of the retention window after the next backup; set no bucket
lifecycle rule that removes objects the plugin still needs (the plugin's object store page has a section on it). The chart makes
no network policy for the PostgreSQL pods: if your namespace denies egress, allow HTTPS to the object store. The plugin's sidecar
in each instance pod has `backup.sidecar.resources`, **measured only on the kind job's nearly empty database**: if it is killed for memory, WAL files
stay on the primary's volume until it fills, so watch for restarts of the sidecar in the first days.

## Restoring PostgreSQL

A restore makes a **new** `Cluster` from the copies in the bucket (disaster recovery, a copy for a test, or a point in time); it
does not change a database that runs. Try it once on a scratch namespace before you need it.

1. In the target cluster: the operator, cert-manager and the plugin as above, and the Secrets you need again. The operator does
   not back up Secrets: make `tetrizz-backup-s3` and the Valkey Secret yourself.
2. Find the folder to read. It is the `Cluster` name of the installation that wrote the copies (`<release>-tetrizz-postgres`,
   see `kubectl get cluster` there), or its `backup.serverName` if it had one. In the bucket each folder under
   `destinationPath` holds `base/` and `wals/`.
3. Copy `deploy/helm/tetrizz/examples/cnpg-restore-values.yaml` and set **two different folders**: `recovery.serverName` is the
   one to read, `backup.serverName` is the one the new `Cluster` writes to, which must have no copies yet. If they were the same,
   the operator would stop the new `Cluster` at `Setting up primary` with `Expected empty archive`; the chart refuses the values
   before that happens. Keep the same `backup.destinationPath`, credentials and `databaseName` as the old installation (the
   database and its owner are copied from the backup under their old names). `recovery.targetTime` (with a time zone, for example
   `2026-12-10 10:00:00+00`) stops at that moment; `recovery.backupID` starts from a given base backup; with neither it goes to
   the last archived WAL file.
4. `helm install` it. Watch `kubectl get cluster -w` and the pods: first a recovery pod that fetches the base backup and replays
   the WAL, then the instances. The operator makes the `<cluster>-app` Secret the server reads and, once the restore is done,
   makes the owner role match it.
5. Check the data (`kubectl cnpg psql <cluster> -- -d <databaseName> -c '\dt'` and a count on a table you know), `/readyz` of the
   server, and that `kubectl get backup` shows the first backup of the new folder.
6. Keep the `recovery` values in later `helm upgrade`s. The operator reads `bootstrap` when it first makes the `Cluster`; what it
   does if an upgrade drops them is not tried here. A trial in a scratch namespace leaves a folder in the bucket (the new
   `backup.serverName`): delete it by hand when you are done.

What is tested: the chart's rendering, its refusals (a backup with no destination or keys, a restore that
writes where it reads, a time with no time zone, ...) and every field it writes against the CRD schemas of the plugin and the
operator (`tests/harness/check_chart.py`, `tests/server/cnpg-backup.test.ts`), and, on a cluster, the kind job: the first backup
and a restore to the end of the archived WAL into a second installation, whose database held the row the first one wrote. What is
not: a restore to a time (`recovery.targetTime`) or from a chosen base backup (`recovery.backupID`), the owner's access after a
restore on a cluster that has been running for a while, and what an upgrade does when the `recovery` values are dropped. The
behaviour was read in the CloudNativePG 1.31 and Barman Cloud plugin 0.16.0 documents on 16 December 2026.

## Monitoring on Kubernetes

The chart can make the objects that connect the room server to a Prometheus Operator (kube-prometheus-stack, or the operator on
its own) and to Grafana. Each is **off** and all of them need `metrics.enabled`, because the server answers `/metrics` only then.
The chart does not look for the custom resource definitions: `helm template` and GitOps tools have no cluster to ask, so you
switch on what your cluster has. `deploy/helm/tetrizz/ci/monitoring-values.yaml` is a whole file with everything on.

| Value                               | Makes                                                                                                                                        | The cluster needs                                               |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `monitoring.serviceMonitor.enabled` | a ServiceMonitor for `/metrics` of every server pod (a bearer token from `metrics.existingSecret`, when you set one)                         | the Prometheus Operator's CRDs                                  |
| `monitoring.podMonitor.enabled`     | a PodMonitor for the PostgreSQL pods of the chart's `Cluster` (`database.cnpg.enabled`); the operator's own `enablePodMonitor` is deprecated | the same                                                        |
| `monitoring.prometheusRule.enabled` | one PrometheusRule with the alerts below                                                                                                     | the same, and kube-state-metrics for the pod and CronJob alerts |
| `monitoring.dashboards.enabled`     | a ConfigMap with the three operations dashboards (`analytics: true` adds the two business ones)                                              | Grafana with its dashboard sidecar                              |

Set `monitoring.labels` to what your Prometheus selects by (with kube-prometheus-stack, `release: <its release name>`) and
`monitoring.namespace` if it watches one namespace only. The Secret of the bearer token must then also exist in that namespace:
the operator reads a scrape credential from the namespace of the ServiceMonitor. With `networkPolicy.enabled`, add the
Prometheus pods to `networkPolicy.metricsFrom`, or the scrape is refused. The KEDA scaler's query (`autoscaling.server.keda`)
matches the series a ServiceMonitor produces (`service` and `namespace` labels).

**One source.** The alerts of `deploy/prometheus/rules/tetrizz.yml` (the server, and the shared backplane when there is one) and
the dashboards of `deploy/grafana` are the files the Docker stack loads. A chart can read only its own folder, so
`deploy/helm/tetrizz/files/monitoring/` holds byte-for-byte copies, which `node scripts/sync-chart-monitoring.mjs` refreshes and
`tests/server/chart-monitoring.test.ts` refuses to let drift. Only the `job` label differs: the Docker stack's series are `job="tetrizz"`;
a ServiceMonitor names the job after the Service, so the chart rewrites it when it renders (`monitoring.prometheusRule.job` for a
Prometheus that scrapes the server another way). The rules assume one release per namespace and Prometheus; two releases with the
same name in two namespaces would share a job.

**The alerts of the chart** are in `files/monitoring/chart-rules.yml`, each group made only when it applies:

| Group                     | Alerts                                                                                                                                                                             | Made when                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `tetrizz-pods`            | no server answers; fewer servers than the chart is set to run; pods not available; restarts; crash loop; killed for memory                                                         | `monitoring.prometheusRule.pods`                                                   |
| `tetrizz-postgres`        | PostgreSQL down; no metrics from the database pods                                                                                                                                 | `database.cnpg.enabled` and `monitoring.prometheusRule.database`                   |
| `tetrizz-postgres-backup` | last base backup too old; last backup failed; no backup metrics; WAL archiving failing; WAL files waiting to be archived (the primary's disk fills); the backup sidecar restarting | the same, and `database.cnpg.backup.enabled`                                       |
| `tetrizz-sqlite-backup`   | last SQLite backup too old; none has ever succeeded                                                                                                                                | `database.driver: sqlite`, its backup on, and `monitoring.prometheusRule.database` |

`backupMaxAgeHours` (36 by default, for a daily schedule) is the age at which a missing backup is an alert; set it to your longest
normal gap. There is no alert on rooms adopted by another pod: every rolling update hands rooms over, so it would fire on every
release; a pod that died is `TetrizzRoomsAbandoned`, in the shared backplane group. The PostgreSQL alerts read the PodMonitor's
series; without it, `TetrizzPostgresMetricsMissing` says so after 15 minutes. The backup metrics are the Barman Cloud plugin's
(`barman_cloud_cloudnative_pg_io_*`); the operator's older `cnpg_collector_*backup*` ones are deprecated and not used.

**Delivering the alerts** is the cluster's Alertmanager's job. `examples/alertmanagerconfig.yaml` routes them to Telegram and
Discord the way `deploy/alertmanager` does for the Docker stack (critical every hour, the rest every four); the server's own
notifier (`notifier.existingSecret`) keeps reporting what only the server sees from inside.

**The dashboards** read a Prometheus data source with the uid `prometheus` (kube-prometheus-stack's default), one panel of the
health dashboard reads a Loki one with the uid `loki`, its host panel reads the node exporter's job (`monitoring.dashboards.nodeJob`,
`node-exporter` by default), and the business dashboards read a PostgreSQL data source with the uid `tetrizz-db` that you make in
Grafana with a read-only role. The chart makes none of the data sources.

What is tested: the rendering and schemas of every object (`tests/harness/check_chart.py`, with kubeconform and the Prometheus
Operator's schemas), that every selector, port, token, job, namespace and pod pattern matches what the chart renders, and the
alerts themselves with `promtool test rules` on the rendered rules (`tests/fixtures/promtool`). What is not: none of it has run on a
cluster (the kind job installs no Prometheus Operator yet), so the metric names of kube-state-metrics, CloudNativePG and the
plugin are those of their documentation and sources, not of a live scrape.

## Kustomize and GitOps

If you want plain manifests instead of Helm, `deploy/kustomize` holds the chart rendered once, with a `dev`, a `staging` and a
`production` overlay (`deploy/kustomize/README.md`). `deploy/gitops` has Argo CD and Flux examples that read either those overlays
or the chart (`deploy/gitops/README.md`). Production follows a release tag in every example, never a branch. The Secrets are not
in Git in either: make them with External Secrets or Sealed Secrets (above). The examples read the chart from the Git path,
because a chart that has not been published cannot be their source; after the first release tag they can use
`oci://ghcr.io/<owner>/charts/tetrizz` with the tag's version, and that switch has not been made yet.

## When something is wrong

| What you see                                          | Why, and what to look at                                                                                                                                                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helm install` stops with a message that names values | The chart refuses a setup that would lose rooms or corrupt data (several pods on the memory backplane, SQLite with several pods, a restore that writes where it reads, a start-up window shorter than the database wait). |
| Server pods in `CreateContainerConfigError`           | A Secret named in the values does not exist (yet). `kubectl describe pod` names it. With `database.cnpg.enabled` the operator makes its Secret a little after the `Cluster`: is the operator running?                     |
| Server pods `Running`, `READY 0/1`                    | The server is waiting for PostgreSQL (see "Starting up"). Read `kubectl logs <pod>`.                                                                                                                                      |
| `RESTARTS` above 0 on a fresh install                 | The wait ran out. `kubectl logs <pod> --previous` ends with the reason; raise `DB_CONNECT_TIMEOUT_SECONDS` and the start-up window together, or fix the address.                                                          |
| A pod refused with `violates PodSecurity`             | The namespace enforces `restricted` and a pod asks for more. The chart's pods satisfy it (the kind job enforces it); the message names the pod. Operators and add-ons run in their own namespaces.                        |
| Players are dropped every minute or so                | An idle timeout of the ingress controller or the cloud load balancer. The chart sets no controller annotation; set the controller's WebSocket timeout (the Gateway API route has a `timeouts` field the chart fills in).  |
| `/metrics` answers 403 or nothing                     | It answers only requests that did not come through a proxy, or with the bearer token of `metrics.existingSecret`; it is never routed from the Ingress.                                                                    |
| A backup or a restore does not work                   | The sections "Backing up PostgreSQL" and "Restoring PostgreSQL" name the objects to look at (`kubectl get backup,scheduledbackup`, `kubectl cnpg status`).                                                                |

When you report a fault, send `kubectl get pods,events --namespace tetrizz`, `kubectl describe` of the pod that is wrong, and its
log (with `--previous` when it restarted). To try the whole thing on a machine that has Docker, `bash tests/kind/run.sh` runs
what the CI job runs (`KEEP_CLUSTER=1` keeps the cluster, and `tests/kind/run.sh diagnose` prints its state).
