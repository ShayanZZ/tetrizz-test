# JSON Schemas of custom resources, for kubeconform

`tests/harness/check_chart.py` validates what the Helm chart renders with `kubeconform`. The
Kubernetes kinds come from kubeconform's own schemas; the custom resources the chart can render
(and the examples in `deploy/helm/tetrizz/examples/`) need schemas of their own. They are kept here,
so that the check needs no network and every run reads the same files.

| File | Kind | Source |
| --- | --- | --- |
| `gateway.networking.k8s.io/httproute_v1.json`, `gateway_v1.json` | Gateway API `HTTPRoute`, `Gateway` | the Gateway API CRDs, from the [datreeio CRDs catalog](https://github.com/datreeio/CRDs-catalog) |
| `keda.sh/scaledobject_v1alpha1.json` | KEDA `ScaledObject` | the same catalog |
| `cert-manager.io/clusterissuer_v1.json` | cert-manager `ClusterIssuer` | the same catalog |
| `postgresql.cnpg.io/cluster_v1.json` | CloudNativePG `Cluster` | the same catalog (read on 14 Dec 2026; it has no `resourcesUpdateStrategy`, a field of 1.31, so it is older than the operator's newest release: the chart uses only fields that are older) |
| `postgresql.cnpg.io/scheduledbackup_v1.json` | CloudNativePG `ScheduledBackup` | the same catalog (read on 16 Dec 2026) |
| `barmancloud.cnpg.io/objectstore_v1.json` | Barman Cloud plugin `ObjectStore` | the same catalog (read on 16 Dec 2026; it has `instanceSidecarConfiguration.env` and `s3AddressingStyle`, so it is not older than the fields the chart uses) |
| `monitoring.coreos.com/servicemonitor_v1.json`, `podmonitor_v1.json`, `prometheusrule_v1.json` | Prometheus Operator `ServiceMonitor`, `PodMonitor`, `PrometheusRule` | the same catalog (read on 16 Dec 2026; they have `authorization`, `scrapeTimeout`, `relabelings` and `keep_firing_for`, the fields the chart uses) |
| `monitoring.coreos.com/alertmanagerconfig_v1alpha1.json` | Prometheus Operator `AlertmanagerConfig` | the same catalog (read on 16 Dec 2026; it has `telegramConfigs` and `discordConfigs`), for `examples/alertmanagerconfig.yaml` |
| `snapshot.storage.k8s.io/volumesnapshot_v1.json` | CSI `VolumeSnapshot` | the same catalog (read on 16 Dec 2026), for `examples/sqlite-backup-volumesnapshot.yaml` |

Downloaded from `raw.githubusercontent.com/datreeio/CRDs-catalog/main/<group>/<kind>_<version>.json` on
14 Dec 2026 (Gateway API 1.6.x, cert-manager 1.21, KEDA as of that date). To refresh one, download it
again from the same address and run `python3 tests/harness/check_chart.py --require`.

The folder is under `tests/fixtures`, which Prettier skips: the files are the catalog's, byte for byte.
