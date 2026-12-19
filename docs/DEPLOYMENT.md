# Deploying TetriZZ

TetriZZ is a static site: `npm run build` writes it to `apps/web/dist/`. The repository holds no
server address and no key. Everything online play connects to comes from settings you give the
build, so the same public repository can be deployed by anyone to their own accounts.

## Where to host it

| Host                          | What you need                                          | Files in this repository that it uses                     |
| ----------------------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| GitHub Pages                  | A public repository (or a paid plan for a private one) | `.github/workflows/pages.yml`                             |
| Vercel                        | The repository imported into a Vercel project          | `vercel.json`                                             |
| Cloudflare Pages              | The repository connected to a Pages project            | `deploy/cloudflare/_headers` (optional)                   |
| Your own VPS (Docker Compose) | A machine with Docker, and a domain name for HTTPS     | `Dockerfile`, `compose*.yaml`, `deploy/`; see `DOCKER.md` |

The first three publish only the page; online play then uses the public relay, Supabase or a
server of your own (see "A static host plus your own server" below). The VPS stack serves the page
and the room server from one address and needs no build settings at all.

## What each setting does

All settings are optional. Set them as environment variables of the build (a hosting dashboard, or
a `.env.local` file on your machine).

| Variable               | Meaning                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `TETRIZZ_SUPABASE_URL` | Your Supabase project address, for example `https://abcdefgh.supabase.co`.                                                     |
| `TETRIZZ_SUPABASE_KEY` | That project's **publishable** key (also called the anon key). Never a secret or service-role key.                             |
| `TETRIZZ_SERVER_URL`   | Your own TetriZZ server, for a site hosted somewhere other than the server. Not needed when the server serves the page itself. |
| `TETRIZZ_MQTT_BROKERS` | Comma-separated `wss://` broker addresses replacing the three public ones, or `off` for none.                                  |

Supabase is used only when **both** its variables are set. With none of them set the game still
works: online rooms use the public MQTT relay, and LAN play needs no setup at all.

Which backend online play uses:

1. **Auto** (default): your own server if there is one, then Supabase if configured, then the
   public relay. Each is the fallback for the one before it.
2. A player can pick one backend (own server, Supabase or relay) to try first; the others stay as
   fallbacks. This works on a server build too, so the earlier methods are never taken away.

The pick is in Options, under Online, row SERVER: AUTO, then each backend that is configured and
can be used. It is hidden while there is only one backend (a build without Supabase). The lobby tries
the backends in that order for creating and for joining a room. The own server is `apps/server`
(`docs/SERVER.md`); a build that names no server skips it.

## Libraries, fonts and offline use

The multi-file site (`npm run build`) is made to run with no outside host:

- The three browser libraries (`mqtt`, `@supabase/supabase-js`, `tetris-fumen`) are part of the
  build as separate files in `assets/`. A page loads one only when it is used (an online room, a
  configured Supabase project, a fumen import), and none of them is asked from a CDN.
- The fonts (Chakra Petch, IBM Plex Mono, Rubik Mono One, latin subset, OFL-1.1 licence) are files in
  `assets/` too. The page's Content Security Policy lists no Google or CDN host, and `font-src` is
  the page's own origin.
- The service worker keeps every file of the build, so after the first visit the page starts, plays
  solo, opens Practice and reaches the online screen with no network. Online play itself still needs
  the network.
- Because the libraries are bundled, the `scripts` entry of `config.json` (a replacement address
  for a library) has no effect on this build. To use another library version, change the version
  in `apps/web/package.json` and rebuild.

The single-file build (`npm run build:single`) is for quick tests and keeps loading the Google Fonts
stylesheet and the three libraries from the internet, so it needs a connection for those.

## What is and is not private

The values are written into the built page, so **anyone who opens the deployed site can read
them** in the browser's developer tools. Keeping them out of the repository keeps them out of
search results, forks and the git history; it does not hide them from visitors, and nothing can.
A publishable key is designed for this. What protects your data is the Row Level Security policies
on your Supabase tables, so check that every table the game uses (`rooms` and `players`) has RLS
turned on with policies that allow only what the game needs. Never put a service-role or secret
key in any `TETRIZZ_` variable.

## Local development

Copy `.env.example` to `.env.local` and fill in what you need. `.env.local` is ignored by git.
`npm run dev`, `npm run build` and `npm run build:single` all read it.

## GitHub Pages

1. The repository must be public (GitHub Free) or on a plan that includes Pages for private ones.
2. Settings, Pages, Build and deployment, Source: **GitHub Actions**.
3. Optional: Settings, Secrets and variables, Actions, tab **Variables**: add the settings above
   (`TETRIZZ_SUPABASE_URL`, `TETRIZZ_SUPABASE_KEY`, `TETRIZZ_SERVER_URL`, `TETRIZZ_MQTT_BROKERS`).
   They are variables, not secrets: they are written into the page whatever you call them, and a
   variable that does not exist counts as not set.
4. Push to `main` (the site is published when CI is green), or Actions, Deploy to GitHub Pages, Run workflow. The site appears at
   `https://<user>.github.io/<repository>/`. A custom domain is set under Settings, Pages.

The workflow (`.github/workflows/pages.yml`) installs with `npm ci`, builds with the Node version in
`.nvmrc` and publishes `apps/web/dist`. Things to know:

- The page uses relative addresses, so the sub-path of a project site works. This was checked by
  serving the build under `/TetriZZ/` and opening it in Chromium: the service worker's scope was
  that folder and no request failed (the missing `config.json` is a 404 and is expected).
- Pages sends every file with `Cache-Control: max-age=600` and the headers cannot be changed. A
  new version can therefore take up to ten minutes to reach a browser that visited shortly before.
  Nothing else is affected; the security headers of the other hosts are not sent (the page's own
  Content Security Policy still applies).
- The site is published by the last job of `CI` (`deploy-pages` in `ci.yml`, which runs the steps
  of `pages.yml`), and only on a push to `main` after every check succeeded, so a broken commit is
  never published. Run workflow publishes the chosen branch without the checks; use it for a
  redeploy after a repository variable changed.

## Vercel

1. Import the GitHub repository. `vercel.json` in the repository root already holds the install
   command (`npm ci`), the build command (`npm run build`), the output directory (`apps/web/dist`),
   "no framework" and the response headers, so the screens that ask for them need no changes.
2. Settings, Environment Variables: add the settings above. Each one is scoped to Production,
   Preview and Development; a variable scoped only to Production is not set in preview deployments,
   which then fall back to the relay. Tick Preview too if previews should use Supabase.
3. Deploy. Variables only reach a build made after they were saved, so redeploy after any change.

Node: leave the project's Node.js Version alone. Vercel reads `engines.node` from `package.json`
(`>=22.13`) before the project setting and picks the newest major it offers that fits; its
documentation lists 26.x as the default, the same line `.nvmrc` pins. `.nvmrc` itself is not read
by Vercel.

## Cloudflare Pages

1. Workers & Pages, create a Pages project from the GitHub repository.
2. Build command `npm run build && cp deploy/cloudflare/_headers apps/web/dist/_headers`, build
   output directory `apps/web/dist`, root directory empty. The `cp` adds the same security headers
   and caching rules as the other hosts; plain `npm run build` also works and leaves the defaults.
3. Settings, Environment variables: add the settings above, separately for Production and
   Preview. Cloudflare's variables are read by the build, which is what is needed here.
4. Retry the deployment after changing a variable.

Node: Pages' build image defaults to Node 22.16.0 (Cloudflare's documentation) and reads the
version from `.nvmrc` or `.node-version` in the repository, or from a `NODE_VERSION` variable. This
repository's `.nvmrc` says 26, so no setting is needed. Build system v3 does **not** read
`engines` in `package.json` and does not accept names such as `lts/*`; give a number.

## A VPS with the Docker stack

`docs/DOCKER.md` is the guide. In short: one machine, `docker compose up -d`, a domain name in
`.env`, and Caddy serves the page, `/ws`, `/api/v1` and a `config.json` that points the page at its
own address, so nothing has to be built into the page and none of the `TETRIZZ_` variables apply.
Supabase or other relay brokers can be added to that `config.json` (see the comment in
`deploy/Caddyfile`).

## Kubernetes

The Helm chart in `deploy/helm/tetrizz` (its README lists every value) runs the room server as several pods behind one
Service and the page as a second Deployment, with an Ingress or Gateway API route, network policies and autoscaling as
options. The room server needs a Valkey or Redis server and, for the analytics, PostgreSQL. Each is either named by an
existing Secret or, for a small install, made by the chart: a CloudNativePG `Cluster` (`database.cnpg.enabled`; install
the operator first) and one Valkey pod (`backplane.valkey.enabled`, with the Secret of its password; one pod is one point
of failure, and the values say what a restart of it costs). The schema refuses an installation that would lose rooms
(several pods on the memory backplane). The images come from `docs/DOCKER.md` ("Published images"). The chart's
PostgreSQL can be backed up to an object store and restored, and the chart can make the monitoring objects for the
Prometheus Operator and Grafana (both below). The install guide follows in the next part of Phase 8g.

### The lite mode: SQLite on one pod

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
while the database is open, an empty volume), and the chart's rendering is checked by `tests/harness/check_chart.py`. A cluster
has not run them yet: that is the kind job of part 8g-8.

### Backing up PostgreSQL (CloudNativePG)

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
that appears on one store only is that store's incompatibility. **Nothing here was run against Garage** (no cluster and no
Docker in the sandbox that wrote this); the kind job planned for the end of Phase 8g backs up to a Garage and restores. Until
you have seen it yourself, take the first backup and then **restore it once into a test cluster** before you trust the store,
whichever it is.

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
in each instance pod has `backup.sidecar.resources`, **not measured on a cluster**: if it is killed for memory, WAL files
stay on the primary's volume until it fills, so watch for restarts of the sidecar in the first days.

### Restoring PostgreSQL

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

What is tested here and what is not: the chart's rendering, its refusals (a backup with no destination or keys, a restore that
writes where it reads, a time with no time zone, ...) and every field it writes against the CRD schemas of the plugin and the
operator (`tests/harness/check_chart.py`, `tests/server/cnpg-backup.test.ts`). The behaviour was read in the CloudNativePG 1.31
and Barman Cloud plugin 0.16.0 documents on 16 Dec 2026. **No cluster ran a backup or a restore**: the plugin's sidecar, the
first backup, a restore to a time and the owner's access after a restore are first run in a real cluster (part 8g-8 adds a kind
job for the chart; the object store there would be a local S3-compatible service).

### Monitoring on Kubernetes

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
cluster, so the metric names of kube-state-metrics, CloudNativePG and the plugin are those of their documentation and
sources, not of a live scrape. Part 8g-8 is where that changes.

## A static host plus your own server

A page on GitHub Pages, Vercel or Cloudflare Pages can use a room server on a VPS:

1. Run the stack from `docs/DOCKER.md` on the VPS with a domain of its own, for example
   `SITE_ADDRESS=play-api.example.org`. It also serves a copy of the page there, which you can ignore.
2. In its `server.env` allow the static site's origin: `ALLOWED_ORIGINS=https://play.example.org`
   (scheme and host, no path, no trailing slash). A socket from any other origin gets a 403.
3. Give the static site's build the server's address, without a path:
   `TETRIZZ_SERVER_URL=https://play-api.example.org`. The page adds `/ws` and uses `wss://`. It has
   to be a build setting because the page's Content Security Policy only lists hosts the build knew.
4. Redeploy the static site. Online rooms now try the server first and fall back to Supabase and
   the relay if it is unreachable.

## Moving a site that is already live

The live page currently has the Supabase address and key written into it. Before the first deploy
of the new code, set the two Supabase variables in the dashboard. If you forget, the new build
deploys fine but has no Supabase, so online rooms quietly use the relay.

If the key was ever committed to a repository that is now public, treat it as published: either
start the public repository from a fresh history (a new `git init` on this tree has no key in it),
or create a new publishable key for the project, put it in the variables and revoke the old one.
Nothing in this tree contains the old key any more, including `legacy/`.

### Updating a live site while the refactor continues

The current build can replace a live v1.2.0 site; later phases only add to it.

- **Deploy the multi-file build** (`apps/web/dist`, what `npm run build` makes and what Vercel and
  Cloudflare Pages publish). It is the same set of files as before (page, `sw.js`, `manifest.json`,
  icons) plus an `assets/` folder. Keep the single-file build (`apps/web/dist-single/TetriZZ.html`)
  for quick tests: it has no service worker, manifest or icons, so replacing a live site with it
  would remove offline play and the install button.
- **Online play keeps working only if the two Supabase variables are set for the build** (see
  above). Without them rooms use the public relay.
- **Players keep their data.** The page stays on the same address, so saved options, scores, boards
  and replays stay in the browser. The recorded profile check covers all stored keys.
- **Installed apps and open tabs update themselves, and never in the middle of a match.** On launch,
  when the tab comes back to the foreground (at most once a minute) and when the connection returns,
  the page asks the browser whether `sw.js` changed. A new version is downloaded in the background
  into its own cache while the running version keeps working; a download that fails (a file answers
  404, the connection drops) leaves the running version alone and is tried again at the next check.
  When the player is at the start menu, with no match, replay, editor or online room open, no dialog
  and nothing being typed, the page shows "Updating TetriZZ…", switches to the new version and
  reloads, about three seconds later. A second open tab that is busy waits for its own menu. A room
  that refuses the page because of its version also starts a check. Each build gets its own cache
  name, made from the file names and the contents of `index.html`, the manifest, the icons and
  `sw.js` itself, so any change to what is served counts as a new version. A player whose page
  is still the version from before this update flow existed gets the new one the next time the app
  is closed and opened.
- **Cache headers.** Browsers fetch `sw.js` without their HTTP cache, and the worker downloads the
  new files with `cache: "reload"`, so a host that answers with `max-age=600` (GitHub Pages) delays
  nothing. Do not add a header that tells a CDN to keep `sw.js` or `index.html` for hours.
- **Storage is requested as persistent.** Ten seconds after the page opens it calls
  `navigator.storage.persist()` once (again after 14 days if refused). Chrome decides from how the
  site is used, Firefox may ask the player, Safari grants it only to a page added to the Home Screen;
  the iPhone install hint says why that matters (Safari deletes the data of a site not visited for
  about a week).
- **Old and new versions can share a room.** Join and acknowledgement messages carry a protocol
  version; a message without one counts as version 1, which is what every earlier build speaks. Only
  a future protocol break will refuse to mix versions, and the player then sees a message asking
  them to reload.
- **Not covered by the automated checks:** a real Supabase project or public relay from a real
  host, the LAN screens, camera capture and gamepads. After deploying, create a room on one device
  and join it from another, and play one practice game on a phone.

## Settings in `config.json`

The server in `apps/server` (see `docs/SERVER.md`) serves the socket at `/ws`, the telemetry API and
the health endpoints; the page and a `config.json` beside it come from a static host (Caddy in the
VPS setup).
The page reads that file once when it starts and lays it over the build's settings, so one build
can run against any server and no rebuild is needed to point it elsewhere. Anything not in the file
keeps the build's value:

```json
{
  "server": { "url": "/" },
  "supabase": null,
  "mqttBrokers": ["wss://mqtt.example.org:8084/mqtt"]
}
```

- `server.url` is a full `http(s)` or `ws(s)` address, or a path on the page's own origin. The page
  adds the socket path `/ws` itself, so leave it out: `/` means the page's own address,
  `https://play.example.org` another host.
- `supabase`: `null` turns it off; an object needs `url` and `anonKey`, both valid.
- A part that is present but invalid is dropped whole, so a typo never leaves half an address.
- A server on another origin than the page must also be in `TETRIZZ_SERVER_URL` at build time,
  because the page's Content Security Policy only lists the hosts the build knew about. A server
  reached through the page's own host (a reverse proxy that forwards `/ws`) needs nothing extra. The
  server must also allow the page's origin (`ALLOWED_ORIGINS`), unless it is the same host.

`config.json` is never cached by the service worker. It is not read by the single-file build when
opened from disk (`file://`), which uses the build's settings only.
