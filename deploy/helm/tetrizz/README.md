# tetrizz

![Version: 0.1.0](https://img.shields.io/badge/Version-0.1.0-informational?style=flat-square) ![Type: application](https://img.shields.io/badge/Type-application-informational?style=flat-square) ![AppVersion: 1.2.0](https://img.shields.io/badge/AppVersion-1.2.0-informational?style=flat-square)

The TetriZZ room server, run as several pods behind one address.

## Requirements

Kubernetes: `>=1.34.0-0`

## Values

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| affinity | object | `{}` | Your own affinity; replaces the one made by `antiAffinity`. |
| antiAffinity | string | `"soft"` | `soft` prefers different nodes, `hard` requires them, `none` leaves it to the spread above. Ignored when `affinity` is set. |
| autoscaling.server.enabled | bool | `false` | Let the number of room-server pods follow the load. `replicaCount` is then ignored. Needs `backplane.type: redis` (more than one pod). |
| autoscaling.server.engine | string | `"hpa"` | `hpa` (a HorizontalPodAutoscaler on CPU and memory) or `keda` (a KEDA ScaledObject on the number of connections in Prometheus; KEDA must be installed). |
| autoscaling.server.keda.connectionsPerPod | int | `400` | Connections one pod should carry. The pods follow `sum(connections) / this`. |
| autoscaling.server.keda.cooldownSeconds | int | `300` | Seconds before scaling down to the minimum after the last reading above it. |
| autoscaling.server.keda.pollingInterval | int | `30` | Seconds between two readings. |
| autoscaling.server.keda.prometheusAddress | string | `""` | Address of the Prometheus that scrapes the server, as KEDA reaches it. Required with `keda`. |
| autoscaling.server.keda.query | string | `""` | Query that gives the connections of the whole installation; empty uses `sum(tetrizz_connections{namespace="<release namespace>",service="<server Service>"})`, which fits a ServiceMonitor. Write your own if your Prometheus labels differ. |
| autoscaling.server.maxReplicas | int | `8` | Most pods. |
| autoscaling.server.minReplicas | int | `2` | Fewest pods. |
| autoscaling.server.scaleDownPeriodSeconds | int | `120` | The period of the line above, in seconds. |
| autoscaling.server.scaleDownPods | int | `1` | Pods taken away at most once per period. |
| autoscaling.server.scaleDownStabilizationSeconds | int | `300` | Seconds the load must stay low before a pod is taken away. A stopping pod hands its rooms to the others and their players reconnect, so it is done slowly. |
| autoscaling.server.targetCPUUtilizationPercentage | int | `70` | CPU use (percent of the request) the autoscaler aims for; 0 leaves CPU out. `hpa` only. |
| autoscaling.server.targetMemoryUtilizationPercentage | int | `0` | Memory use (percent of the request) the autoscaler aims for; 0 leaves memory out. `hpa` only. |
| autoscaling.web.enabled | bool | `false` | Let the number of page pods follow the CPU use. `web.replicaCount` is then ignored. |
| autoscaling.web.maxReplicas | int | `6` | Most page pods. |
| autoscaling.web.minReplicas | int | `2` | Fewest page pods. |
| autoscaling.web.targetCPUUtilizationPercentage | int | `70` | CPU use (percent of the request) the autoscaler aims for. |
| backplane.existingSecret | string | `""` | Name of the Secret that holds the Valkey or Redis address (`redis://:password@host:6379`). Required with `redis`, unless `valkey.enabled` (then the chart makes the address itself and this must stay empty). |
| backplane.keyPrefix | string | `"tetrizz"` | `REDIS_KEY_PREFIX`: in front of every key and channel; all pods of one installation share it. |
| backplane.secretKey | string | `"REDIS_URL"` | Key in that Secret. |
| backplane.type | string | `"redis"` | `redis` for a Valkey or Redis server shared by the pods; `memory` is one process only. |
| backplane.valkey.cpu.limit | string | `"500m"` | CPU limit. |
| backplane.valkey.cpu.request | string | `"50m"` | CPU request. |
| backplane.valkey.enabled | bool | `false` | Run one Valkey pod from this chart and point the server at it. Needs `backplane.type: redis` and `valkey.existingSecret`; `backplane.existingSecret` must stay empty. One pod is one point of failure: while it is down `/readyz` answers 503 and every room server leaves the Service. When it comes back empty (a restart, a node drain, an update) the servers put the rooms they hold back by themselves, so players keep their rooms; what is lost is the hand-over snapshots of the moment, so a room whose pod died inside that window is gone. Use an external, highly available store when that matters. |
| backplane.valkey.existingSecret | string | `""` | Name of the Secret that holds the password (made by you, for example with `kubectl create secret generic <name> --from-literal=password=$(openssl rand -hex 24)`). Letters and digits only: it is put into the server's address `redis://:<password>@...`. |
| backplane.valkey.image.digest | string | `""` | Digest (`sha256:...`). Wins over the tag. |
| backplane.valkey.image.pullPolicy | string | `"IfNotPresent"` | Pull policy. |
| backplane.valkey.image.repository | string | `"docker.io/valkey/valkey"` | Valkey image; the same release the Compose stack runs (a test keeps them equal). |
| backplane.valkey.image.tag | string | `"9.2.2-alpine3.25"` | Tag; pin production by `digest`. |
| backplane.valkey.memoryMb | int | `128` | Memory of the pod in MiB (request and limit). `maxmemory` is three quarters of it with `noeviction`: a full store refuses a write and never drops a room without a word. Rooms are small; 128 MiB holds thousands. |
| backplane.valkey.secretKey | string | `"password"` | Key in that Secret. |
| backplane.valkey.terminationGracePeriodSeconds | int | `10` | Seconds Valkey has to stop. |
| database.cnpg.antiAffinity | string | `"soft"` | `soft`: instances prefer different nodes; `hard`: they must (needs as many nodes as instances); `none`: no rule. The chart's `topologySpread`, `nodeSelector`, `tolerations`, `priorityClassName` and `imagePullSecrets` apply to the instances too. |
| database.cnpg.backup.addressingStyle | string | `""` | `auto`, `path` (`endpoint/bucket/key`, which Garage and most self-hosted stores need) or `virtual` (`bucket.endpoint/key`); empty leaves it to the library. |
| database.cnpg.backup.checksumWhenRequired | bool | `false` | Set `AWS_REQUEST_CHECKSUM_CALCULATION` and `AWS_RESPONSE_CHECKSUM_VALIDATION` to `when_required` in the plugin's sidecar. Several S3-compatible services fail uploads with an `x-amz-content-sha256` error without it (plugin issue 393); Amazon S3 does not need it. |
| database.cnpg.backup.compression.data | string | `"gzip"` | Compression of base backups: `gzip`, `bzip2`, `lz4`, `snappy`, `zstd` or empty for none. |
| database.cnpg.backup.compression.wal | string | `"gzip"` | Compression of the archived WAL files: `gzip`, `bzip2`, `lz4`, `snappy`, `xz`, `zstd` or empty for none (the plugin's default is none). |
| database.cnpg.backup.credentials.accessKeyIdKey | string | `"ACCESS_KEY_ID"` | Key of the access key id. |
| database.cnpg.backup.credentials.existingSecret | string | `""` | Name of the Secret with the access keys. Required unless `inheritFromIAMRole`. |
| database.cnpg.backup.credentials.inheritFromIAMRole | bool | `false` | Use the role of the pod's service account instead of keys (IRSA, workload identity); put the role on the service account with `serviceAccountAnnotations`. Refused with `existingSecret`. |
| database.cnpg.backup.credentials.regionKey | string | `""` | Key of the region name in the same Secret; empty sends none. |
| database.cnpg.backup.credentials.secretAccessKeyKey | string | `"ACCESS_SECRET_KEY"` | Key of the secret access key. |
| database.cnpg.backup.destinationPath | string | `""` | Where the copies go, as `s3://<bucket>/<folder>/`. The bucket must exist: nothing makes it. One folder per installation; the plugin writes `<serverName>/base` and `<serverName>/wals` inside it. |
| database.cnpg.backup.enabled | bool | `false` | Archive WAL and take base backups. Needs `database.cnpg.enabled`. Without it the Cluster has no copy outside its own volumes. |
| database.cnpg.backup.endpointCA | object | `{"existingSecret":"","key":"ca.crt"}` | A CA bundle for a service with a private certificate. |
| database.cnpg.backup.endpointCA.existingSecret | string | `""` | Name of the Secret that holds it; empty means the public CAs. |
| database.cnpg.backup.endpointCA.key | string | `"ca.crt"` | Key in that Secret. |
| database.cnpg.backup.endpointURL | string | `""` | Address of an S3-compatible service (Garage, SeaweedFS, RustFS, Ceph, Hetzner, ...); empty is Amazon S3. |
| database.cnpg.backup.existingObjectStore | string | `""` | Name of an `ObjectStore` you made yourself (any provider the plugin supports: Azure, Google Cloud, ...), in the release namespace. Then none of `destinationPath`, `endpointURL`, `endpointCA`, `credentials`, `checksumWhenRequired`, `addressingStyle`, `compression`, `retentionPolicy` and `sidecar` is used (the `ObjectStore` holds them) and the chart makes no `ObjectStore`. |
| database.cnpg.backup.immediate | bool | `true` | Take the first backup as soon as the `ScheduledBackup` exists, so that a wrong bucket or key shows at once and not at the first night. |
| database.cnpg.backup.retentionPolicy | string | `"30d"` | How long a copy is kept: `30d`, `4w` or `3m`. A restore can reach any moment of this window; the plugin deletes the backups and WAL files that fall out of it after the next backup. Required (without one the bucket grows for ever); it is a rule of the `ObjectStore`, so it belongs to `existingObjectStore` when you use one. |
| database.cnpg.backup.schedule | string | `"0 17 3 * * *"` | When the base backup runs, in the operator's cron form with a first field of seconds (six fields): the default is 03:17:00 every day. The operator's time zone applies (usually UTC). |
| database.cnpg.backup.serverName | string | `""` | Directory name of this installation's copies in the bucket; empty is the Cluster's name. A new installation that restores from an old one must write under another name than the one it reads (see `recovery`), or the operator stops it with `Expected empty archive`. |
| database.cnpg.backup.sidecar.resources.limits.memory | string | `"512Mi"` |  |
| database.cnpg.backup.sidecar.resources.requests.cpu | string | `"50m"` |  |
| database.cnpg.backup.sidecar.resources.requests.memory | string | `"128Mi"` |  |
| database.cnpg.backup.target | string | `"prefer-standby"` | `prefer-standby` takes the backup from a replica when there is one (the primary is left alone), `primary` always from the primary. |
| database.cnpg.databaseName | string | `"tetrizz"` | Name of the database and of its owner role, made on first start. |
| database.cnpg.enabled | bool | `false` | Create a CloudNativePG `Cluster` for the game's PostgreSQL and read the server's address from the Secret the operator makes for it (`<fullname>-postgres-app`, key `uri`). The CloudNativePG operator and its CRDs must already run in the cluster: the chart does not install an operator. Replaces `database.existingSecret`; both together are refused. The server pods wait (`CreateContainerConfigError`) until the operator has made that Secret. |
| database.cnpg.image | string | `"ghcr.io/cloudnative-pg/postgresql:18.7-system-trixie"` | PostgreSQL image (`imageName`), pinned to a release. It is the major version the Compose stack and CI run (18); a newer major is one value away. A tag of `latest` is refused. |
| database.cnpg.imagePullPolicy | string | `"IfNotPresent"` | Pull policy of that image. |
| database.cnpg.instances | int | `3` | Instances of the `Cluster`: one primary and the rest streaming replicas. Three lose a node without the game noticing for more than a failover; one is a small install with no replica. |
| database.cnpg.parameters | object | `{}` | PostgreSQL settings (`postgresql.parameters` of the `Cluster`), as name: value, for example `shared_buffers: 128MB`. Settings the operator manages itself are refused by the operator. |
| database.cnpg.recovery.backupID | string | `""` | Start from this base backup (a Barman id such as `20261210T031700`); empty takes the newest backup before `targetTime`, or the newest of all. |
| database.cnpg.recovery.enabled | bool | `false` | Bootstrap the Cluster from the backup. Needs `backup.enabled`, and `databaseName` must be the name the backed-up database has (the application's database and role are copied, not renamed). |
| database.cnpg.recovery.serverName | string | `""` | Directory name to read the copies from: the `backup.serverName` (or the Cluster name) of the installation that wrote them. Empty is this Cluster's own name, which suits a reinstall under the same name, but then `backup.serverName` must be set to a different one. |
| database.cnpg.recovery.targetTime | string | `""` | Stop replaying at this time, `2026-12-10 10:00:00+00` (a time zone is required); empty recovers to the last archived WAL file. |
| database.cnpg.resources | object | `{"limits":{"memory":"512Mi"},"requests":{"cpu":"100m","memory":"512Mi"}}` | Resources of each PostgreSQL pod. The memory request equals the limit so that the pod is not the first to be evicted. |
| database.cnpg.serviceAccountAnnotations | object | `{}` | Annotations of the service account the operator makes for the instances. This is where a cloud role goes (`eks.amazonaws.com/role-arn`, `iam.gke.io/gcp-service-account`) when `backup.credentials.inheritFromIAMRole` is on. |
| database.cnpg.storage.size | string | `"10Gi"` | Size of the data volume of each instance. |
| database.cnpg.storage.storageClass | string | `""` | Storage class; empty is the cluster's default. |
| database.driver | string | `"postgres"` | `postgres` keeps what the server remembers about play (the analytics) in PostgreSQL; `sqlite` is the lite mode (one pod, one file on a volume, `backplane.type: memory`, see `database.sqlite`); `off` keeps nothing. |
| database.existingSecret | string | `""` | Name of the Secret that holds the PostgreSQL address. Required with `postgres`, unless `database.cnpg.enabled`. |
| database.poolMax | int | `5` | `DB_POOL_MAX`: connections one pod may hold. Several pods multiply it; keep the sum below the database's own limit. |
| database.schema | string | `""` | `DB_SCHEMA`: PostgreSQL schema to use; empty is the default of the database user. |
| database.secretKey | string | `"DATABASE_URL"` | Key in that Secret. |
| database.sqlite.backup.activeDeadlineSeconds | int | `900` | Seconds after which a running backup is stopped. |
| database.sqlite.backup.enabled | bool | `true` | Make the CronJob and the backup volume. |
| database.sqlite.backup.keepDaily | int | `7` | Daily copies kept (1 or more). |
| database.sqlite.backup.keepWeekly | int | `4` | Weekly copies kept (0 keeps none): one copy a week is also put in `weekly/`. |
| database.sqlite.backup.resources.limits.memory | string | `"256Mi"` |  |
| database.sqlite.backup.resources.requests.cpu | string | `"50m"` |  |
| database.sqlite.backup.resources.requests.memory | string | `"128Mi"` |  |
| database.sqlite.backup.schedule | string | `"17 3 * * *"` | Cron schedule. |
| database.sqlite.backup.startingDeadlineSeconds | int | `3600` | Seconds after its time during which a missed run may still start (a node was down). |
| database.sqlite.backup.storage.existingClaim | string | `""` | Name of a claim you made yourself. Empty makes one named `<fullname>-sqlite-backup`, which is kept when the release is uninstalled. |
| database.sqlite.backup.storage.size | string | `"5Gi"` | Size of the backup volume: room for `keepDaily` plus `keepWeekly` compressed copies. |
| database.sqlite.backup.storage.storageClass | string | `""` | Storage class; empty is the cluster's default. |
| database.sqlite.backup.timeZone | string | `""` | Time zone of the schedule (an IANA name such as `Europe/Berlin`); empty is the time zone of the cluster's controller (usually UTC). |
| database.sqlite.storage.existingClaim | string | `""` | Name of a claim you made yourself (to reuse a volume or to restore one). Empty makes one named `<fullname>-sqlite`. A claim the chart makes is kept when the release is uninstalled (`helm.sh/resource-policy: keep`), so that removing the release never removes the game's data. |
| database.sqlite.storage.fsGroup | int | `1000` | `fsGroup` of the pod, so that the non-root server can write the volume. Replaces nothing you set in `podSecurityContext`: a `fsGroup` there wins. |
| database.sqlite.storage.size | string | `"1Gi"` | Size of the volume that holds the database file (`/data/sqlite/tetrizz.db`). The janitor keeps the database small (retention); 1Gi is generous. |
| database.sqlite.storage.storageClass | string | `""` | Storage class; empty is the cluster's default. Use a local or block volume: SQLite's write-ahead log does not work on network file systems such as NFS. |
| fullnameOverride | string | `""` | Replaces the whole resource name prefix. |
| gateway.httpRoute.annotations | object | `{}` | Annotations of the route. |
| gateway.httpRoute.enabled | bool | `false` | Create a Gateway API `HTTPRoute` (`gateway.networking.k8s.io/v1`). The Gateway itself is the platform's; the chart never creates one. |
| gateway.httpRoute.hostnames | list | `[]` | Host names the page and the socket are served from. At least one when enabled. |
| gateway.httpRoute.parentRefs | list | `[]` | The Gateway (and listener) the route attaches to, as `parentRefs` are written. Required. |
| gateway.httpRoute.socketTimeouts | object | `{"request":"0s"}` | `timeouts` of the rule for `/ws`. `0s` switches the request timeout off for the socket, which is what a connection that lasts a whole match needs; the server pings every 20 s (`HEARTBEAT_SECONDS`) so a controller idle timeout above that is not reached. An empty map leaves the controller's default. |
| image.digest | string | `""` | Digest (`sha256:...`). Wins over the tag; pin production by digest. |
| image.pullPolicy | string | `"IfNotPresent"` | Pull policy. |
| image.repository | string | `"ghcr.io/shayanzz/tetrizz-server"` | Image of the room server. Fork this to your own registry path. |
| image.tag | string | `""` | Tag; empty means the `appVersion` of this chart. |
| imagePullSecrets | list | `[]` | Secrets for pulling the image from a private registry. |
| ingress | object | `{"annotations":{},"className":"","enabled":false,"hosts":[],"tls":[]}` | The Ingress (`networking.k8s.io/v1`). It sends `/ws`, `/api/v1` and `/healthz` to the room server and everything else to the page; `/metrics` and `/readyz` are never routed. Use this or `gateway.httpRoute`, whichever your cluster's controller implements. |
| ingress.annotations | object | `{}` | Annotations, for the controller's own settings such as a WebSocket timeout or a cert-manager issuer. The names are the controller's; the chart does not guess them. |
| ingress.className | string | `""` | `ingressClassName` (the controller that should serve it); empty uses the cluster's default. |
| ingress.enabled | bool | `false` | Create the Ingress. |
| ingress.hosts | list | `[]` | Host names the page and the socket are served from. At least one when enabled. The room server compares the `Host` header with the page's own address, so the controller must pass it on unchanged (the default). |
| ingress.tls | list | `[]` | TLS as the Ingress spec writes it: `[{ secretName: tetrizz-tls, hosts: [play.example.org] }]`. |
| metrics.enabled | bool | `false` | `METRICS=on`: the server answers `/metrics` on its own port. Never route it from the Ingress. |
| metrics.existingSecret | string | `""` | Secret with a bearer token for `/metrics`; empty means only requests that did not come through a proxy are answered (Prometheus scraping the pod directly). |
| metrics.secretKey | string | `"METRICS_TOKEN"` | Key in that Secret. |
| minReadySeconds | int | `5` | Seconds a new pod must be ready before the next one is replaced. |
| monitoring.dashboards.analytics | bool | `false` | Also the two business dashboards (`deploy/grafana/analytics`). They read a PostgreSQL data source with the uid `tetrizz-db` that you create in Grafana with a read-only role; the chart does not. |
| monitoring.dashboards.annotations | object | `{}` | Annotations of the ConfigMaps, for example `grafana_folder: TetriZZ` (a folder, with the sidecar's `folderAnnotation` set). |
| monitoring.dashboards.enabled | bool | `false` | Make a ConfigMap with the three operations dashboards (`deploy/grafana/dashboards`) for Grafana's dashboard sidecar. They read a Prometheus data source with the uid `prometheus` (kube-prometheus-stack's default) and one panel reads a Loki one with the uid `loki`. |
| monitoring.dashboards.labels | object | `{"grafana_dashboard":"1"}` | Labels the sidecar selects ConfigMaps by (`grafana_dashboard` is the sidecar's default). |
| monitoring.dashboards.namespace | string | `""` | Namespace of the dashboards' ConfigMaps. Empty is the release namespace; use the one the sidecar searches (or all of them) if it is another. |
| monitoring.dashboards.nodeJob | string | `"node-exporter"` | The `job` label of the node exporter in your Prometheus: the host panel of the health dashboard reads it. |
| monitoring.labels | object | `{}` | Labels added to those three objects: the ones your Prometheus selects them by. With kube-prometheus-stack that is `release: <name of its Helm release>`. |
| monitoring.namespace | string | `""` | Namespace for the ServiceMonitor, the PodMonitor and the PrometheusRule, when your Prometheus only looks in one. Empty is the release namespace. With another namespace, the Secret of `metrics.existingSecret` must also exist there under the same name (the operator reads a scrape credential from the namespace of the ServiceMonitor). |
| monitoring.podMonitor.enabled | bool | `false` | Make a PodMonitor for the PostgreSQL pods of the CloudNativePG `Cluster` this chart makes. The operator's own `enablePodMonitor` is deprecated, and the docs recommend a PodMonitor you own. Needs `database.cnpg.enabled`. |
| monitoring.podMonitor.interval | string | `"30s"` | Scrape interval. |
| monitoring.podMonitor.scrapeTimeout | string | `"10s"` | Scrape timeout; not above the interval. |
| monitoring.prometheusRule.backupMaxAgeHours | int | `36` | Hours without a successful backup before the alert fires. A daily schedule plus some slack; raise it to the longest gap your own schedule can have. |
| monitoring.prometheusRule.database | bool | `true` | Alerts on the PostgreSQL pods and their backups (with `database.cnpg.enabled`), and on the backup CronJob (with `database.driver: sqlite` and its backup). The PostgreSQL ones read the metrics of the PodMonitor above, or one of yours that selects the same pods. |
| monitoring.prometheusRule.enabled | bool | `false` | Make a PrometheusRule with the alerts of `deploy/prometheus/rules/tetrizz.yml` (the same file the Compose stack loads) and the Kubernetes alerts of this chart. |
| monitoring.prometheusRule.job | string | `""` | The `job` label of the room server's series. Empty is the name of the server Service, which is what a ServiceMonitor gives it; set it when your Prometheus scrapes the server another way. |
| monitoring.prometheusRule.pods | bool | `true` | Alerts on the pods (restarts, crash loops, memory kills, fewer servers than set). Most of them read kube-state-metrics; `TetrizzNoServer` and `TetrizzFewerServers` do not. |
| monitoring.prometheusRule.walSegmentsWaiting | int | `10` | WAL files waiting to be archived before the primary's disk is in danger. A healthy primary has a few for a moment. |
| monitoring.serviceMonitor.enabled | bool | `false` | Make a ServiceMonitor that scrapes `/metrics` of every room server pod. |
| monitoring.serviceMonitor.interval | string | `"15s"` | Scrape interval. |
| monitoring.serviceMonitor.metricRelabelings | list | `[]` | Prometheus metricRelabelings of the endpoint, as the operator writes them. |
| monitoring.serviceMonitor.relabelings | list | `[]` | Prometheus relabelings of the endpoint, as the operator writes them. |
| monitoring.serviceMonitor.scrapeTimeout | string | `"10s"` | Scrape timeout; not above the interval. |
| nameOverride | string | `""` | Replaces the chart name in resource names. |
| networkPolicy.egress.backplane.port | int | `6379` | Valkey or Redis port. |
| networkPolicy.egress.backplane.to | list | `[]` | Where Valkey or Redis is, as a `to` list. Required with `backplane.type: redis`. |
| networkPolicy.egress.database.port | int | `5432` | PostgreSQL port. |
| networkPolicy.egress.database.to | list | `[]` | Where PostgreSQL is, as a `to` list (a pod, a namespace or an address range). Required with `database.driver: postgres`. |
| networkPolicy.egress.dns.to | list | `[{"namespaceSelector":{"matchLabels":{"kubernetes.io/metadata.name":"kube-system"}},"podSelector":{"matchLabels":{"k8s-app":"kube-dns"}}}]` | Where DNS is: CoreDNS in `kube-system` by default. |
| networkPolicy.egress.https.to | list | `[{"ipBlock":{"cidr":"0.0.0.0/0","except":["10.0.0.0/8","172.16.0.0/12","192.168.0.0/16","169.254.0.0/16"]}}]` | Where the notifier (Telegram, Discord) may connect on port 443, only with `notifier.existingSecret`. The default is every public IPv4 address: the private ranges and the cloud metadata address are excluded. Empty forbids it. |
| networkPolicy.enabled | bool | `false` | Create NetworkPolicies: nothing reaches the pods except what is named here, and the page pods make no outgoing connection at all. Needs a network plugin that enforces them (one that does not ignores the policy). Recommended in production; off by default because a policy written for another cluster layout would block the game without a sign. |
| networkPolicy.ingressFrom | list | `[]` | Who may reach the pods, as the `from` of a NetworkPolicy rule: the namespace (and pods) of your Ingress controller or Gateway. Required when enabled. Example: `[{ namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: ingress } } }]`. |
| networkPolicy.metricsFrom | list | `[]` | Who may read `/metrics` (only with `metrics.enabled`): your Prometheus, as a `from` list. |
| nodeSelector | object | `{}` | Node selector. |
| notifier.existingSecret | string | `""` | Secret with any of the keys `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `DISCORD_WEBHOOK_URL` (each optional); empty means no messages to the owner. |
| podAnnotations | object | `{}` | Extra annotations of the pods. |
| podDisruptionBudget.enabled | bool | `true` | Create a PodDisruptionBudget (only with more than one pod). |
| podDisruptionBudget.maxUnavailable | int | `1` | Pods a drain or an upgrade of the nodes may take away at once. |
| podLabels | object | `{}` | Extra labels of the pods. |
| podSecurityContext | object | `{"runAsGroup":1000,"runAsNonRoot":true,"runAsUser":1000,"seccompProfile":{"type":"RuntimeDefault"}}` | Pod-level security. The server image runs as the `node` user, which is user 1000. |
| priorityClassName | string | `""` | Priority class of the pods. |
| probes.liveness.failureThreshold | int | `3` | Failed checks before a restart. |
| probes.liveness.periodSeconds | int | `10` | Seconds between liveness checks (`/healthz`, which answers while the process runs). |
| probes.liveness.timeoutSeconds | int | `3` | Seconds a check may take. |
| probes.readiness.failureThreshold | int | `2` | Failed checks before the pod leaves the Service. |
| probes.readiness.periodSeconds | int | `5` | Seconds between readiness checks (`/readyz`, which also looks at the backplane and the database). |
| probes.readiness.timeoutSeconds | int | `3` | Seconds a check may take. |
| probes.startup.failureThreshold | int | `90` | Failed checks before the container is restarted: `periodSeconds` times this is the time to start. With PostgreSQL the server waits for the database before it listens (`DB_CONNECT_TIMEOUT_SECONDS`, 120 unless set), so it must be at least that plus 20 s: 180 s by default. The chart refuses less. |
| probes.startup.periodSeconds | int | `2` | Seconds between start-up checks (`/healthz`). |
| probes.startup.timeoutSeconds | int | `3` | Seconds a check may take. |
| progressDeadlineSeconds | int | `300` | Seconds before an update that makes no progress is reported as failed. |
| replicaCount | int | `2` | Number of room-server pods. More than one needs `backplane.type: redis` (the pods share their rooms through it); the schema and the template both refuse the other combination. |
| resources | object | `{"limits":{"cpu":"1","memory":"256Mi"},"requests":{"cpu":"100m","memory":"192Mi"}}` | Requests and limits of the server container. Node runs on one core, so a limit of 1 CPU throttles only a pod that is already at its ceiling; the memory limit stays above `server.heapMb`. |
| revisionHistoryLimit | int | `3` | Old ReplicaSets kept for a rollback. |
| rollingUpdate.maxSurge | int | `1` | Pods above `replicaCount` during an update. |
| rollingUpdate.maxUnavailable | int | `0` | Pods that may be missing during an update; 0 keeps full capacity. |
| securityContext | object | `{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]},"readOnlyRootFilesystem":true}` | Container-level security (the restricted Pod Security profile). |
| server.allowedOrigins | list | `[]` | `ALLOWED_ORIGINS`: pages that may open a socket, other than the one served from the same host (for example `https://play.example.org`). |
| server.config | object | `{}` | Any other setting of `apps/server/.env.example` by its name (`MAX_ROOMS: 400`). The settings that have their own value in this chart (database, backplane, metrics, notifications, proxy, origins, host and port) are refused here, and so is a name the server does not know. |
| server.extraEnv | list | `[]` | Extra environment entries of the container, as Kubernetes writes them. |
| server.heapMb | int | `192` | Heap ceiling of the Node process in megabytes (`--max-old-space-size`); keep it about 25 % below the memory limit. |
| server.port | int | `8787` | Port the server listens on inside the pod. |
| server.preStopSeconds | int | `5` | Seconds the pod keeps serving after it is told to stop, so that the Service stops sending it new connections before the server starts to stop. Must stay below `terminationGracePeriodSeconds`. |
| server.trustProxy | string | `"1"` | `TRUST_PROXY`: how many reverse proxies stand in front of the server (the Ingress controller is one), so that limits count the visitor and not the proxy. Never `true`. |
| service.annotations | object | `{}` | Service annotations. |
| service.appProtocol | string | `""` | `appProtocol` of the Service port. `kubernetes.io/ws` tells a Gateway API implementation that supports it that the port carries WebSockets; empty leaves it out, which works everywhere. |
| service.port | int | `8787` | Service port. |
| service.type | string | `"ClusterIP"` | Service type. The Ingress or Gateway is the way in from outside; keep `ClusterIP`. |
| serviceAccount.annotations | object | `{}` | Annotations (for example a cloud workload identity). |
| serviceAccount.create | bool | `true` | Create a ServiceAccount. It never mounts a token: the server does not call the Kubernetes API. |
| serviceAccount.name | string | `""` | Name; empty means the name of the server resources. |
| terminationGracePeriodSeconds | int | `30` | Seconds Kubernetes waits for a pod to stop before it kills it. Must exceed `server.preStopSeconds` plus `SHUTDOWN_GRACE_SECONDS` (5 unless set) plus 5. |
| tolerations | list | `[]` | Tolerations. |
| topologySpread.enabled | bool | `true` | Spread the pods over the topology keys below. |
| topologySpread.maxSkew | int | `1` | Largest difference in pod count between two places. |
| topologySpread.topologyKeys | list | `["topology.kubernetes.io/zone","kubernetes.io/hostname"]` | Where to spread: over zones and over nodes. |
| topologySpread.whenUnsatisfiable | string | `"ScheduleAnyway"` | `ScheduleAnyway` keeps a small cluster working; `DoNotSchedule` keeps the pods apart at the cost of pending pods when there are too few nodes or zones. |
| web.affinity | object | `{}` | Your own affinity for the page pods; replaces the one made by `antiAffinity`. |
| web.config | object | `{"server":{"url":"/"}}` | Content of `/config.json`, which tells the page where its server is. `"/"` is the page's own address (the routes send `/ws` there); the page adds `/ws` itself, so it must not be written here. Brokers for Supabase or MQTT go in this object too (see `docs/DEPLOYMENT.md`). |
| web.enabled | bool | `true` | Serve the page from the cluster. Switch it off when the page comes from a static host and only the room server runs here (the routes then send only `/ws`, `/api/v1` and `/healthz`). |
| web.image.digest | string | `""` | Digest (`sha256:...`). Wins over the tag; pin production by digest. |
| web.image.pullPolicy | string | `"IfNotPresent"` | Pull policy. |
| web.image.repository | string | `"ghcr.io/shayanzz/tetrizz-web"` | Image of the page: Caddy serving the built page on an unprivileged port, nothing to write. |
| web.image.tag | string | `""` | Tag; empty means the `appVersion` of this chart. |
| web.podDisruptionBudget.enabled | bool | `true` | Create a PodDisruptionBudget (only with more than one page pod). |
| web.podDisruptionBudget.maxUnavailable | int | `1` | Pods a drain may take away at once. |
| web.podSecurityContext | object | `{"runAsGroup":65532,"runAsNonRoot":true,"runAsUser":65532,"seccompProfile":{"type":"RuntimeDefault"}}` | Pod-level security. The image runs as user 65532. |
| web.port | int | `8080` | Port the page listens on inside the pod (the image's Caddyfile says 8080). |
| web.preStopSeconds | int | `5` | Seconds the pod keeps serving after it is told to stop, so that the Service stops sending it requests first. |
| web.probes.liveness.failureThreshold | int | `3` | Failed checks before a restart. |
| web.probes.liveness.periodSeconds | int | `10` | Seconds between liveness checks. |
| web.probes.liveness.timeoutSeconds | int | `2` | Seconds a check may take. |
| web.probes.readiness.failureThreshold | int | `2` | Failed checks before the pod leaves the Service. |
| web.probes.readiness.periodSeconds | int | `5` | Seconds between readiness checks. |
| web.probes.readiness.timeoutSeconds | int | `2` | Seconds a check may take. |
| web.probes.startup.failureThreshold | int | `15` | Failed checks before the container is restarted. |
| web.probes.startup.periodSeconds | int | `2` | Seconds between start-up checks (`/_health`). |
| web.probes.startup.timeoutSeconds | int | `2` | Seconds a check may take. |
| web.replicaCount | int | `2` | Number of page pods. |
| web.resources | object | `{"limits":{"cpu":"500m","memory":"128Mi"},"requests":{"cpu":"25m","memory":"32Mi"}}` | Requests and limits of the page container. |
| web.securityContext | object | `{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]},"readOnlyRootFilesystem":true}` | Container-level security (the restricted Pod Security profile). Nothing is written, so the root file system stays read-only without a volume. |
| web.service.annotations | object | `{}` | Service annotations. |
| web.service.port | int | `80` | Service port. |
| web.terminationGracePeriodSeconds | int | `30` | Seconds Kubernetes waits for a page pod to stop. Must be at least `web.preStopSeconds` plus 15 (Caddy waits up to 10 s for open requests). |

----------------------------------------------
Autogenerated from chart metadata using [helm-docs v1.16.1](https://github.com/norwoodj/helm-docs/releases/v1.16.1)
