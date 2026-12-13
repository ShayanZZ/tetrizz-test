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
| backplane.existingSecret | string | `""` | Name of the Secret that holds the Valkey or Redis address (`redis://:password@host:6379`). Required with `redis`. |
| backplane.keyPrefix | string | `"tetrizz"` | `REDIS_KEY_PREFIX`: in front of every key and channel; all pods of one installation share it. |
| backplane.secretKey | string | `"REDIS_URL"` | Key in that Secret. |
| backplane.type | string | `"redis"` | `redis` for a Valkey or Redis server shared by the pods; `memory` is one process only. |
| database.driver | string | `"postgres"` | `postgres` keeps what the server remembers about play (the analytics); `off` keeps nothing. SQLite is one process's file and has no place with several pods. |
| database.existingSecret | string | `""` | Name of the Secret that holds the PostgreSQL address. Required with `postgres`. |
| database.poolMax | int | `5` | `DB_POOL_MAX`: connections one pod may hold. Several pods multiply it; keep the sum below the database's own limit. |
| database.schema | string | `""` | `DB_SCHEMA`: PostgreSQL schema to use; empty is the default of the database user. |
| database.secretKey | string | `"DATABASE_URL"` | Key in that Secret. |
| fullnameOverride | string | `""` | Replaces the whole resource name prefix. |
| image.digest | string | `""` | Digest (`sha256:...`). Wins over the tag; pin production by digest. |
| image.pullPolicy | string | `"IfNotPresent"` | Pull policy. |
| image.repository | string | `"ghcr.io/shayanzz/tetrizz-server"` | Image of the room server. Fork this to your own registry path. |
| image.tag | string | `""` | Tag; empty means the `appVersion` of this chart. |
| imagePullSecrets | list | `[]` | Secrets for pulling the image from a private registry. |
| metrics.enabled | bool | `false` | `METRICS=on`: the server answers `/metrics` on its own port. Never route it from the Ingress. |
| metrics.existingSecret | string | `""` | Secret with a bearer token for `/metrics`; empty means only requests that did not come through a proxy are answered (Prometheus scraping the pod directly). |
| metrics.secretKey | string | `"METRICS_TOKEN"` | Key in that Secret. |
| minReadySeconds | int | `5` | Seconds a new pod must be ready before the next one is replaced. |
| nameOverride | string | `""` | Replaces the chart name in resource names. |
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
| probes.startup.failureThreshold | int | `30` | Failed checks before the container is restarted: 2 s times this is the time to start. |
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

----------------------------------------------
Autogenerated from chart metadata using [helm-docs v1.15.1](https://github.com/norwoodj/helm-docs/releases/v1.15.1)
