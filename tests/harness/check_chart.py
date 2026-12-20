#!/usr/bin/env python3
"""Checks the Helm chart in deploy/helm/tetrizz.

Runs `helm lint --strict` and `helm template` for every file in the chart's ci/ folder, then looks at
what was rendered (the restricted Pod Security profile, probes, the stop budget, the labels that tie
the Service and the budget to the pods, no secret in the ConfigMap, no setting the server does not
know), makes sure the schema refuses what it must, validates every manifest with kubeconform against
the oldest and the newest Kubernetes the chart names (custom resources against the schemas in
tests/fixtures/k8s-schemas), checks what the routes expose and what every network policy and
autoscaler selects, what the CloudNativePG Cluster is made of, renders and validates the examples, scans it with kube-linter, and checks that
the chart's README is what helm-docs makes of values.yaml.

    python3 tests/harness/check_chart.py [--tools DIR] [--require]

--tools adds DIR to the search path. Without --require a tool that is not installed is skipped with a
note; with it (CI) a missing tool is a failure. Exit code 0 when nothing that ran failed.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
CHART = ROOT / "deploy" / "helm" / "tetrizz"
args = sys.argv[1:]
REQUIRE = "--require" in args
if "--tools" in args:
    os.environ["PATH"] = f"{args[args.index('--tools') + 1]}{os.pathsep}{os.environ['PATH']}"

KUBERNETES_VERSIONS = ["1.34.0", "1.37.4"]  # the chart's kubeVersion minimum, and the newest looked up (13 Dec 2026)
SECRET_NAMES = {"DATABASE_URL", "REDIS_URL", "METRICS_TOKEN", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "DISCORD_WEBHOOK_URL"}

failures: list[str] = []


def ok(msg: str) -> None:
    print(f"  ok    {msg}")


def bad(msg: str) -> None:
    print(f"  FAIL  {msg}")
    failures.append(msg)


def need(name: str) -> bool:
    if shutil.which(name):
        return True
    if REQUIRE:
        bad(f"{name} is not installed")
    else:
        print(f"  skip  {name} (not installed)")
    return False


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)


def template(values_files: list[str] = (), sets: list[str] = ()) -> subprocess.CompletedProcess:
    cmd = ["helm", "template", "r", str(CHART), "--api-versions", "policy/v1"]
    for f in values_files:
        cmd += ["-f", f]
    for s in sets:
        cmd += ["--set", s]
    return run(cmd)


def docs(result: subprocess.CompletedProcess) -> list[dict]:
    return [d for d in yaml.safe_load_all(result.stdout) if d]


def server_settings() -> set[str]:
    text = (ROOT / "apps/server/src/config.ts").read_text()
    return set(re.findall(r'\b(?:read|int|bool|hourOrOff)\(\s*"([A-Z][A-Z0-9_]+)"', text))


if not need("helm"):
    print("\nchart: skipped" if not failures else "\nchart: FAILED")
    sys.exit(1 if failures else 0)

ci_files = sorted(p.name for p in (CHART / "ci").glob("*-values.yaml"))
rendered: dict[str, list[dict]] = {}

print("metadata")
chart = yaml.safe_load((CHART / "Chart.yaml").read_text())
root_version = json.loads((ROOT / "package.json").read_text())["version"]
ok(f"appVersion {chart['appVersion']} is the root version") if chart["appVersion"] == root_version else bad(
    f"Chart.yaml appVersion {chart['appVersion']} differs from package.json {root_version}"
)
ok(f"kubeVersion {chart['kubeVersion']}") if chart["kubeVersion"].startswith(">=" + KUBERNETES_VERSIONS[0].rsplit(".", 1)[0]) else bad(
    f"kubeVersion {chart['kubeVersion']} is not the minimum this check validates ({KUBERNETES_VERSIONS[0]})"
)

print("lint and render")
for name in ci_files:
    values = [f"deploy/helm/tetrizz/ci/{name}"]
    r = run(["helm", "lint", "--strict", str(CHART), "-f", values[0]])
    ok(f"helm lint --strict ({name})") if r.returncode == 0 else bad(f"helm lint ({name}): {(r.stdout + r.stderr).strip()[-400:]}")
    r = template(values)
    if r.returncode != 0:
        bad(f"helm template ({name}): {r.stderr.strip()[-400:]}")
        continue
    rendered[name] = docs(r)
    kinds = sorted(d["kind"] for d in rendered[name])
    ok(f"helm template ({name}): {', '.join(kinds)}")

print("the schema and the template refuse what they must")
GOOD = ["backplane.existingSecret=b", "database.existingSecret=d"]
CNPG = ["backplane.existingSecret=b", "database.cnpg.enabled=true"]
BACKUP = CNPG + ["database.cnpg.backup.enabled=true", "database.cnpg.backup.destinationPath=s3://bucket-1/play/", "database.cnpg.backup.credentials.existingSecret=keys"]
RESTORE = BACKUP + ["database.cnpg.recovery.enabled=true", "database.cnpg.backup.serverName=new-1"]
REFUSED = {
    "no secrets at all (the defaults)": ([], "existingSecret"),
    "two pods on the memory backplane": (GOOD + ["backplane.type=memory"], "redis"),
    "redis without its Secret": (["database.existingSecret=d"], "existingSecret"),
    "postgres without its Secret": (["backplane.existingSecret=b"], "existingSecret"),
    "a setting the server does not know": (GOOD + ["server.config.NOT_A_SETTING=1"], "NOT_A_SETTING"),
    "a chart-managed setting in server.config": (GOOD + ["server.config.DATABASE_URL=postgres://x"], "DATABASE_URL"),
    "a secret setting in server.config": (GOOD + ["server.config.TELEGRAM_BOT_TOKEN=x"], "TELEGRAM_BOT_TOKEN"),
    "a setting out of range": (GOOD + ["server.config.MAX_ROOMS=0"], "MAX_ROOMS"),
    "TRUST_PROXY true": (GOOD + ["server.trustProxy=true"], "trustProxy"),
    "a digest that is not a digest": (GOOD + ["image.digest=sha256:abc"], "digest"),
    "a root file system that can be written": (GOOD + ["securityContext.readOnlyRootFilesystem=false"], "readOnlyRootFilesystem"),
    "running as root allowed": (GOOD + ["podSecurityContext.runAsNonRoot=false"], "runAsNonRoot"),
    "a stop budget that is too short": (GOOD + ["terminationGracePeriodSeconds=10"], "terminationGracePeriodSeconds"),
    "a start-up window shorter than the wait for PostgreSQL": (GOOD + ["probes.startup.failureThreshold=10"], "probes.startup"),
    "a longer wait for PostgreSQL than the start-up window": (GOOD + ["server.config.DB_CONNECT_TIMEOUT_SECONDS=300"], "DB_CONNECT_TIMEOUT_SECONDS"),
    "a typo at the top level": (GOOD + ["replicaCont=3"], "replicaCont"),
}
REFUSED.update(
    {
        "an Ingress without hosts": (GOOD + ["ingress.enabled=true"], "hosts"),
        "a route without a Gateway to attach to": (GOOD + ["gateway.httpRoute.enabled=true", "gateway.httpRoute.hostnames[0]=a.example"], "parentRefs"),
        "a route without host names": (GOOD + ["gateway.httpRoute.enabled=true", "gateway.httpRoute.parentRefs[0].name=g"], "hostnames"),
        "a socket timeout that is not a duration": (GOOD + ["gateway.httpRoute.socketTimeouts.request=forever"], "request"),
        "a network policy that names nobody who may reach the pods": (GOOD + ["networkPolicy.enabled=true"], "ingressFrom"),
        "a network policy that does not say where PostgreSQL is": (
            GOOD + ["networkPolicy.enabled=true", "networkPolicy.ingressFrom[0].podSelector.matchLabels.a=b", "networkPolicy.egress.backplane.to[0].podSelector.matchLabels.a=b"],
            "egress.database.to",
        ),
        "a network policy that does not say where Valkey is": (
            GOOD + ["networkPolicy.enabled=true", "networkPolicy.ingressFrom[0].podSelector.matchLabels.a=b", "networkPolicy.egress.database.to[0].podSelector.matchLabels.a=b"],
            "egress.backplane.to",
        ),
        "an autoscaled server on the memory backplane": (
            ["replicaCount=1", "backplane.type=memory", "database.driver=off", "autoscaling.server.enabled=true"],
            "redis",
        ),
        "KEDA without a Prometheus address": (GOOD + ["autoscaling.server.enabled=true", "autoscaling.server.engine=keda"], "prometheusAddress"),
        "an autoscaler whose minimum is above its maximum": (
            GOOD + ["autoscaling.server.enabled=true", "autoscaling.server.minReplicas=9", "autoscaling.server.maxReplicas=3"],
            "minReplicas",
        ),
        "an autoscaler with no target": (
            GOOD + ["autoscaling.server.enabled=true", "autoscaling.server.targetCPUUtilizationPercentage=0"],
            "CPU or a memory target",
        ),
        "a page pod stop budget that is too short": (GOOD + ["web.preStopSeconds=30"], "web.terminationGracePeriodSeconds"),
        "a page pod root file system that can be written": (GOOD + ["web.securityContext.readOnlyRootFilesystem=false"], "readOnlyRootFilesystem"),
        "a page config without a server entry": (GOOD + ["web.config.server=null"], "server"),
        "a CloudNativePG Cluster and an existing Secret together": (GOOD + ["database.cnpg.enabled=true"], "database.existingSecret"),
        "a CloudNativePG Cluster with the database off": (["backplane.existingSecret=b", "database.cnpg.enabled=true", "database.driver=off"], "database.driver"),
        "a CloudNativePG image that is :latest": (CNPG + ["database.cnpg.image=ghcr.io/cloudnative-pg/postgresql:latest"], ":latest"),
        "a CloudNativePG Cluster with no instance": (CNPG + ["database.cnpg.instances=0"], "instances"),
        "a CloudNativePG volume size that is not a quantity": (CNPG + ["database.cnpg.storage.size=ten"], "size"),
        "a CloudNativePG database name that is not a name": (CNPG + ["database.cnpg.databaseName=Game-1"], "databaseName"),
    }
)
VALKEY = ["database.existingSecret=d", "backplane.valkey.enabled=true", "backplane.valkey.existingSecret=v"]
REFUSED.update(
    {
        "the Valkey without the Secret of its password": (["database.existingSecret=d", "backplane.valkey.enabled=true"], "existingSecret"),
        "the Valkey beside an address Secret": (VALKEY + ["backplane.existingSecret=b"], "existingSecret"),
        "the Valkey on the memory backplane": (VALKEY + ["backplane.type=memory"], "redis"),
        "the Valkey image on :latest": (VALKEY + ["backplane.valkey.image.tag=latest"], "tag"),
        "a Valkey with too little memory": (VALKEY + ["backplane.valkey.memoryMb=8"], "memoryMb"),
        "a Valkey setting that does not exist (persistence)": (VALKEY + ["backplane.valkey.persistence=true"], "persistence"),
        "a Valkey CPU limit that is not a quantity": (VALKEY + ["backplane.valkey.cpu.limit=lots"], "limit"),
        "a key prefix the server would refuse at start (a dot)": (GOOD + ["backplane.keyPrefix=a.b"], "keyPrefix"),
        "a key prefix longer than the server accepts": (GOOD + ["backplane.keyPrefix=" + "p" * 41], "keyPrefix"),
    }
)
SQLITE = ["replicaCount=1", "backplane.type=memory", "database.driver=sqlite"]
REFUSED.update(
    {
        "SQLite with several pods": (SQLITE + ["replicaCount=2"], "replicaCount"),
        "SQLite on the Redis backplane": (["replicaCount=1", "backplane.existingSecret=b", "database.driver=sqlite"], "backplane"),
        "SQLite with an autoscaled server": (SQLITE + ["autoscaling.server.enabled=true"], "autoscaling"),
        "SQLite beside a CloudNativePG Cluster": (SQLITE + ["database.cnpg.enabled=true"], "cnpg"),
        "a backup of a database the chart does not make": (GOOD + ["database.cnpg.backup.enabled=true", "database.cnpg.backup.destinationPath=s3://bucket-1/", "database.cnpg.backup.credentials.existingSecret=keys"], "enabled"),
        "a backup with no destination": (CNPG + ["database.cnpg.backup.enabled=true", "database.cnpg.backup.credentials.existingSecret=keys"], "destinationPath"),
        "a backup with a destination that is not an S3 bucket": (BACKUP + ["database.cnpg.backup.destinationPath=https://x.example/b/"], "destinationPath"),
        "a backup with no keys and no role": (CNPG + ["database.cnpg.backup.enabled=true", "database.cnpg.backup.destinationPath=s3://bucket-1/"], "existingSecret"),
        "a backup with keys and a role together": (BACKUP + ["database.cnpg.backup.credentials.inheritFromIAMRole=true"], "existingSecret"),
        "a backup with a destination and an ObjectStore of your own": (BACKUP + ["database.cnpg.backup.existingObjectStore=mine"], "destinationPath"),
        "a backup kept for ever (no retention)": (BACKUP + ["database.cnpg.backup.retentionPolicy="], "retentionPolicy"),
        "a retention in a unit the plugin does not know": (BACKUP + ["database.cnpg.backup.retentionPolicy=30days"], "retentionPolicy"),
        "a schedule with five fields (the operator wants six)": (BACKUP + ["database.cnpg.backup.schedule=17 3 * * *"], "schedule"),
        "a backup target that does not exist": (BACKUP + ["database.cnpg.backup.target=leader"], "target"),
        "a compression the plugin does not offer for base backups": (BACKUP + ["database.cnpg.backup.compression.data=xz"], "data"),
        "a server name that is a path": (BACKUP + ["database.cnpg.backup.serverName=a/b"], "serverName"),
        "a restore without a backup section": (CNPG + ["database.cnpg.recovery.enabled=true"], "enabled"),
        "a restore that would archive to the folder it reads": (BACKUP + ["database.cnpg.recovery.enabled=true"], "Expected empty archive"),
        "a restore that names the same folder twice": (BACKUP + ["database.cnpg.recovery.enabled=true", "database.cnpg.backup.serverName=old", "database.cnpg.recovery.serverName=old"], "Expected empty archive"),
        "a restore time with no time zone": (RESTORE + ["database.cnpg.recovery.targetTime=2026-12-10 10:00:00"], "targetTime"),
        "a restore from a backup id that is not one": (RESTORE + ["database.cnpg.recovery.backupID=yesterday"], "backupID"),
        "a SQLite volume size that is not a quantity": (SQLITE + ["database.sqlite.storage.size=big"], "size"),
        "a backup that keeps no daily copy": (SQLITE + ["database.sqlite.backup.keepDaily=0"], "keepDaily"),
        "a SQLite setting that does not exist": (SQLITE + ["database.sqlite.backup.target=s3"], "target"),
        "a ServiceMonitor with the metrics off": (GOOD + ["monitoring.serviceMonitor.enabled=true"], "metrics"),
        "a PrometheusRule with the metrics off": (GOOD + ["monitoring.prometheusRule.enabled=true"], "metrics"),
        "dashboards with the metrics off": (GOOD + ["monitoring.dashboards.enabled=true"], "metrics"),
        "a PodMonitor with no CloudNativePG Cluster": (GOOD + ["metrics.enabled=true", "monitoring.podMonitor.enabled=true"], "cnpg"),
        "a scrape interval that is not a duration": (GOOD + ["metrics.enabled=true", "monitoring.serviceMonitor.interval=fast"], "interval"),
        "a backup age of no hours": (GOOD + ["monitoring.prometheusRule.backupMaxAgeHours=0"], "backupMaxAgeHours"),
        "a monitoring namespace that is not a name": (GOOD + ["monitoring.namespace=Mon_1"], "namespace"),
        "a monitoring setting that does not exist": (GOOD + ["monitoring.serviceMonitor.port=http"], "port"),
    }
)
for label, (sets, needle) in REFUSED.items():
    r = template(sets=sets)
    if r.returncode == 0:
        bad(f"accepted: {label}")
    elif needle not in r.stderr:
        bad(f"refused {label}, but the message does not name {needle!r}: {r.stderr.strip()[-200:]}")
    else:
        ok(f"refused: {label}")
ok_sets = {
    "one pod, memory backplane, no database": ["replicaCount=1", "backplane.type=memory", "database.driver=off"],
    "no database with several pods": ["backplane.existingSecret=b", "database.driver=off"],
    "a short start-up window without PostgreSQL": ["replicaCount=1", "backplane.type=memory", "database.driver=off", "probes.startup.failureThreshold=10"],
    "a longer wait for PostgreSQL with a start-up window to match": GOOD + ["server.config.DB_CONNECT_TIMEOUT_SECONDS=300", "probes.startup.failureThreshold=160"],
    "no wait for PostgreSQL": GOOD + ["server.config.DB_CONNECT_TIMEOUT_SECONDS=0", "probes.startup.failureThreshold=15"],
    "no page in the cluster": GOOD + ["web.enabled=false"],
    "an Ingress with a host": GOOD + ["ingress.enabled=true", "ingress.hosts[0]=play.example.org"],
    "a CloudNativePG Cluster in place of the database Secret": CNPG,
    "a Valkey of this chart in place of the address Secret": VALKEY,
    "the lite mode: one pod, SQLite, a backup": SQLITE,
    "the lite mode without a backup": SQLITE + ["database.sqlite.backup.enabled=false"],
    "a PostgreSQL backup to an S3-compatible service": BACKUP,
    "a PostgreSQL backup to an ObjectStore of your own": CNPG + ["database.cnpg.backup.enabled=true", "database.cnpg.backup.existingObjectStore=mine"],
    "a PostgreSQL backup with a cloud role instead of keys": CNPG + ["database.cnpg.backup.enabled=true", "database.cnpg.backup.destinationPath=s3://bucket-1/", "database.cnpg.backup.credentials.inheritFromIAMRole=true"],
    "a restore into a new folder": RESTORE,
    "a restore to a backup id": RESTORE + ["database.cnpg.recovery.backupID=20261210T031700"],
    "a restore to a time in RFC 3339": RESTORE + ["database.cnpg.recovery.targetTime=2026-12-10T10:00:00Z"],
    "a ServiceMonitor and a PrometheusRule": GOOD + ["metrics.enabled=true", "monitoring.serviceMonitor.enabled=true", "monitoring.prometheusRule.enabled=true"],
    "dashboards in another namespace, with the business ones": GOOD + ["metrics.enabled=true", "monitoring.dashboards.enabled=true", "monitoring.dashboards.namespace=grafana", "monitoring.dashboards.analytics=true"],
    "a PodMonitor beside a CloudNativePG Cluster": CNPG + ["metrics.enabled=true", "monitoring.podMonitor.enabled=true"],
    "alerts for the pods only": GOOD + ["metrics.enabled=true", "monitoring.prometheusRule.enabled=true", "monitoring.prometheusRule.database=false"],
}
for label, sets in ok_sets.items():
    r = template(sets=sets)
    ok(f"accepted: {label}") if r.returncode == 0 else bad(f"refused {label}: {r.stderr.strip()[-300:]}")

print("what is rendered")
known = server_settings()


def part(d: dict) -> str:
    """`server` or `web`: what a resource's name ends in."""
    return d["metadata"]["name"].rsplit("-", 1)[-1]


def of(objs: list[dict], kind: str) -> dict[str, dict]:
    return {part(d): d for d in objs if d["kind"] == kind}


def restricted(pod_spec: dict, c: dict) -> list[str]:
    out: list[str] = []
    sc, psc = c["securityContext"], pod_spec["securityContext"]
    if sc.get("allowPrivilegeEscalation") is not False or sc.get("readOnlyRootFilesystem") is not True or sc.get("capabilities", {}).get("drop") != ["ALL"]:
        out.append("container security context is not the restricted profile")
    if psc.get("runAsNonRoot") is not True or not psc.get("runAsUser") or psc.get("seccompProfile", {}).get("type") != "RuntimeDefault":
        out.append("pod security context is not the restricted profile")
    if pod_spec.get("automountServiceAccountToken") is not False:
        out.append("the pod mounts a service account token")
    if not c["resources"].get("requests") or not c["resources"].get("limits", {}).get("memory"):
        out.append("requests or the memory limit are missing")
    return out


BARMAN = "barman-cloud.cloudnative-pg.io"


def cnpg_backup_problems(objs: list[dict], cluster: dict) -> list[str]:
    """What the backup and the restore of the Cluster are made of: who writes where, and that a restore cannot meet its own archive."""
    out: list[str] = []
    cs, cname = cluster["spec"], cluster["metadata"]["name"]
    stores = {d["metadata"]["name"]: d for d in objs if d["kind"] == "ObjectStore"}
    scheds = [d for d in objs if d["kind"] == "ScheduledBackup"]
    plugins = cs.get("plugins", [])
    boot = cs["bootstrap"]
    if "recovery" not in boot and cs.get("externalClusters"):
        out.append("the Cluster names an external cluster, but is not restored from it")
    if not plugins:
        if stores or scheds:
            out.append("an ObjectStore or a ScheduledBackup is made, but the Cluster does not archive to it")
        if "recovery" in boot:
            out.append("a restore with no backup section: the new Cluster would have no archive of its own")
        return out
    if len(plugins) != 1 or plugins[0].get("name") != BARMAN or plugins[0].get("isWALArchiver") is not True:
        out.append("the Cluster's plugins are not exactly the Barman Cloud plugin as the WAL archiver")
        return out
    params = plugins[0]["parameters"]
    store = params["barmanObjectName"]
    archive = params.get("serverName", cname)
    if stores and list(stores) != [store]:
        out.append(f"the Cluster archives to ObjectStore {store!r}, the chart makes {sorted(stores)}")
    if len(scheds) != 1:
        out.append(f"{len(scheds)} ScheduledBackups, not one")
    for sb in scheds:
        sp = sb["spec"]
        if sp["cluster"]["name"] != cname or sp["method"] != "plugin" or sp["pluginConfiguration"]["name"] != BARMAN:
            out.append("the ScheduledBackup is not a plugin backup of this Cluster")
        if len(sp["schedule"].split()) != 6:
            out.append("the schedule does not have the operator's six fields (the first is seconds)")
        if sp.get("backupOwnerReference") != "self":
            out.append("the Backup objects do not go with their ScheduledBackup")
        if sb["metadata"]["labels"].get("app.kubernetes.io/component") != "database":
            out.append("the ScheduledBackup is not labelled as the database")
    for st in stores.values():
        spec, conf = st["spec"], st["spec"]["configuration"]
        if not re.fullmatch(r"[1-9][0-9]*[dwm]", spec.get("retentionPolicy", "")):
            out.append("the ObjectStore has no retention policy the plugin reads: the bucket would grow for ever")
        if "serverName" in conf:
            out.append("the ObjectStore sets serverName: the plugin wants it empty there (the Cluster names the folder)")
        if not conf["destinationPath"].startswith("s3://"):
            out.append("the ObjectStore's destination is not an S3 bucket")
        cred = conf["s3Credentials"]
        if cred.get("inheritFromIAMRole") is True:
            if set(cred) != {"inheritFromIAMRole"}:
                out.append("the ObjectStore has keys and a cloud role together")
            if not cs.get("serviceAccountTemplate", {}).get("metadata", {}).get("annotations"):
                out.append("a cloud role is used, but nothing puts a role on the instances' service account")
        else:
            refs = [cred.get("accessKeyId"), cred.get("secretAccessKey")]
            if any(not r_ or not r_.get("name") or not r_.get("key") for r_ in refs):
                out.append("the ObjectStore's keys are not both read from a Secret")
        sidecar = spec["instanceSidecarConfiguration"]
        if not sidecar["resources"].get("requests") or not sidecar["resources"].get("limits", {}).get("memory"):
            out.append("the plugin's sidecar has no requests or no memory limit")
        for e in sidecar.get("env", []):
            if "value" in e and re.search(r"KEY|SECRET|TOKEN|PASSWORD", e["name"]):
                out.append(f"the sidecar's environment holds a secret in plain text: {e['name']}")
        if "endpointCA" in conf and not conf["endpointURL"].startswith("https://"):
            out.append("a CA bundle for an address that is not https")
        if st["metadata"]["labels"].get("app.kubernetes.io/component") != "database":
            out.append("the ObjectStore is not labelled as the database")
    if "recovery" in boot:
        ext = cs.get("externalClusters", [])
        if boot["recovery"].get("source") != "origin" or [e["name"] for e in ext] != ["origin"]:
            out.append("the restore does not read from exactly one external cluster, named as its source")
        else:
            op = ext[0]["plugin"]
            if op["name"] != BARMAN or op["parameters"]["barmanObjectName"] != store:
                out.append("the restore reads another ObjectStore than the Cluster archives to")
            source = op["parameters"]["serverName"]
            if source == archive:
                out.append(f"the restore reads folder {source!r} and archives to the same one: the operator stops with 'Expected empty archive'")
        if "initdb" in boot:
            out.append("both a restore and an empty database")
    return out


def max_pods(objs: list[dict], comp: str, dep: dict) -> int:
    for d in objs:
        if part(d) == comp and d["kind"] == "HorizontalPodAutoscaler":
            return d["spec"]["maxReplicas"]
        if part(d) == comp and d["kind"] == "ScaledObject":
            return d["spec"]["maxReplicaCount"]
    return dep["spec"]["replicas"]


def routed_paths(objs: list[dict]) -> list[tuple[str, str, str, int]]:
    """(path kind, path, service, port) of every Ingress path and HTTPRoute match, to see what is exposed."""
    out = []
    for d in objs:
        if d["kind"] == "Ingress":
            for r in d["spec"]["rules"]:
                for p in r["http"]["paths"]:
                    svc = p["backend"]["service"]
                    out.append((p["pathType"], p["path"], svc["name"], svc["port"]["number"]))
        if d["kind"] == "HTTPRoute":
            for r in d["spec"]["rules"]:
                for m in r["matches"]:
                    for b in r["backendRefs"]:
                        out.append((m["path"]["type"], m["path"]["value"], b["name"], b["port"]))
    return out


for name, objs in rendered.items():
    deps, svcs, cms, pdbs = of(objs, "Deployment"), of(objs, "Service"), of(objs, "ConfigMap"), of(objs, "PodDisruptionBudget")
    problems: list[str] = []
    notes: list[str] = []
    for comp, dep in deps.items():
        if comp == "valkey":
            continue  # checked below, with the server that points at it
        pod = dep["spec"]["template"]
        spec = pod["spec"]
        c = spec["containers"][0]
        svc, cm = svcs[comp], cms[comp]
        problems += [f"{comp}: {p}" for p in restricted(spec, c)]
        health = {"server": ("/healthz", "/healthz", "/readyz"), "web": ("/_health", "/_health", "/_health")}[comp]
        if tuple(c[p]["httpGet"]["path"] for p in ("startupProbe", "livenessProbe", "readinessProbe")) != health:
            problems.append(f"{comp}: probes do not ask {', '.join(health)}")
        if any(c[p]["httpGet"]["port"] != "http" for p in ("startupProbe", "livenessProbe", "readinessProbe")):
            problems.append(f"{comp}: a probe does not use the named port")
        grace = spec["terminationGracePeriodSeconds"]
        wait = c["lifecycle"]["preStop"]["sleep"]["seconds"]
        if comp == "server":
            shutdown = int(cm["data"].get("SHUTDOWN_GRACE_SECONDS", 5))
            if wait + shutdown + 5 > grace:
                problems.append(f"stop budget: {wait} + {shutdown} + 5 does not fit in {grace} s")
            notes.append(f"stop budget {wait}+{shutdown}+5 within {grace} s")
            if cm["data"].get("DB_DRIVER") == "postgres":
                window = c["startupProbe"]["periodSeconds"] * c["startupProbe"]["failureThreshold"]
                db_wait = int(cm["data"].get("DB_CONNECT_TIMEOUT_SECONDS", 120))
                if db_wait + 20 > window:
                    problems.append(f"start budget: {db_wait} + 20 does not fit in the {window} s the start-up probe allows")
                notes.append(f"start budget {db_wait}+20 within {window} s")
        else:
            if wait + 15 > grace:
                problems.append(f"web stop budget: {wait} + 15 does not fit in {grace} s")
            if c["image"].endswith(":latest") or ":" not in c["image"].rsplit("/", 1)[-1] and "@" not in c["image"]:
                problems.append(f"web image {c['image']!r} is not pinned")
            if json.loads(cm["data"]["config.json"]).get("server") is None:
                problems.append("web: config.json has no server entry")
            mounts = {m["mountPath"]: m for m in c["volumeMounts"]}
            if "/etc/tetrizz" not in mounts or mounts["/etc/tetrizz"].get("readOnly") is not True:
                problems.append("web: config.json is not mounted read-only at /etc/tetrizz")
            if c["ports"][0]["containerPort"] != 8080 or svc["spec"]["ports"][0]["targetPort"] != "http":
                problems.append("web: the port is not the one the image's Caddyfile listens on")
            notes.append(f"web stop budget {wait}+15 within {grace} s")
        autoscaled = any(d["kind"] in ("HorizontalPodAutoscaler", "ScaledObject") and part(d) == comp for d in objs)
        if autoscaled == ("replicas" in dep["spec"]):
            problems.append(f"{comp}: replicas must be left out exactly when an autoscaler owns the count")
        most = max_pods(objs, comp, dep)
        if most > 1 and dep["spec"]["strategy"]["rollingUpdate"]["maxUnavailable"] != 0:
            problems.append(f"{comp}: an update may take pods away")
        if (most > 1) != (comp in pdbs):
            problems.append(f"{comp}: the PodDisruptionBudget exists only with several pods")
        if comp in pdbs and pdbs[comp]["spec"]["selector"]["matchLabels"] != dep["spec"]["selector"]["matchLabels"]:
            problems.append(f"{comp}: the budget selects other pods than the Deployment")
        if svc["spec"]["selector"] != dep["spec"]["selector"]["matchLabels"]:
            problems.append(f"{comp}: the Service selects other pods than the Deployment")
        if not set(dep["spec"]["selector"]["matchLabels"].items()) <= set(pod["metadata"]["labels"].items()):
            problems.append(f"{comp}: the pod labels do not carry the selector")
        if "checksum/config" not in pod["metadata"]["annotations"]:
            problems.append(f"{comp}: a change of the ConfigMap would not restart the pods")
        leaked = SECRET_NAMES & set(cm["data"])
        if leaked:
            problems.append(f"{comp}: secret settings in the ConfigMap: {sorted(leaked)}")
        for env in c.get("env", []):
            own_address = env["name"] == "REDIS_URL" and re.fullmatch(r"redis://:\$\(VALKEY_PASSWORD\)@[a-z0-9.-]+:\d+", env.get("value", ""))
            if env["name"] in SECRET_NAMES and not own_address and "secretKeyRef" not in env.get("valueFrom", {}):
                problems.append(f"{env['name']} is not read from a Secret")
        if comp == "server":
            unknown = sorted((set(cm["data"]) | {e["name"] for e in c["env"]}) - known - {"NODE_OPTIONS", "TZ", "VALKEY_PASSWORD"})
            if unknown:
                problems.append(f"settings the server does not read: {unknown}")
            if most > 1 and "REDIS_URL" not in {e["name"] for e in c["env"]}:
                problems.append("several server pods without the Valkey or Redis address")
        if any(not s_.get("name") for s_ in spec.get("imagePullSecrets", [])):
            problems.append(f"{comp}: an image pull secret without a name")
    # the lite mode (SQLite): one pod on one file on a volume, and a backup that makes the checks of scripts/backup.sh
    srv = deps["server"]
    sqlite_on = cms["server"]["data"].get("DB_DRIVER") == "sqlite"
    pvc_objs = [d for d in objs if d["kind"] == "PersistentVolumeClaim"]
    crons = [d for d in objs if d["kind"] == "CronJob"]
    if not sqlite_on:
        if pvc_objs or crons or any(d["metadata"]["name"].endswith("-sqlite-tools") for d in objs):
            problems.append("a volume, a CronJob or the SQLite scripts without database.driver sqlite")
    else:
        notes.append("SQLite on one pod")
        s_spec = srv["spec"]["template"]["spec"]
        s_c = s_spec["containers"][0]
        s_env = {e["name"]: e for e in s_c["env"]}
        if srv["spec"]["strategy"] != {"type": "Recreate"}:
            problems.append("sqlite: the server is not updated by Recreate (two pods would have the file open)")
        if srv["spec"].get("replicas") != 1 or "server" in pdbs or any(d["kind"] in ("HorizontalPodAutoscaler", "ScaledObject") and part(d) == "server" for d in objs):
            problems.append("sqlite: the server must be one pod, with no autoscaler and no PodDisruptionBudget")
        if cms["server"]["data"].get("SQLITE_PATH") != "/data/sqlite/tetrizz.db" or cms["server"]["data"].get("BACKPLANE") != "memory":
            problems.append("sqlite: SQLITE_PATH or BACKPLANE is not what the lite mode needs")
        if "DATABASE_URL" in s_env or "REDIS_URL" in s_env:
            problems.append("sqlite: the server is given an address of PostgreSQL or Redis")
        if s_spec["securityContext"].get("fsGroup") is None:
            problems.append("sqlite: no fsGroup, so a non-root server may not be able to write the volume")
        s_mount = next((m for m in s_c["volumeMounts"] if m["mountPath"] == "/data/sqlite"), None)
        s_vol = next((v for v in s_spec["volumes"] if s_mount and v["name"] == s_mount["name"]), None)
        claim = (s_vol or {}).get("persistentVolumeClaim", {}).get("claimName")
        data_pvc = next((d for d in pvc_objs if d["metadata"]["name"] == claim), None)
        if not claim:
            problems.append("sqlite: the server has no volume at /data/sqlite")
        elif data_pvc is not None:
            if data_pvc["spec"]["accessModes"] != ["ReadWriteOnce"] or data_pvc["metadata"].get("annotations", {}).get("helm.sh/resource-policy") != "keep":
                problems.append("sqlite: the data claim is not ReadWriteOnce or would be deleted with the release")
        sn = [d for d in objs if d["kind"] == "NetworkPolicy" and part(d) == "server"]
        if sn and any(p_["port"] == 5432 for r_ in sn[0]["spec"]["egress"] for p_ in r_.get("ports", [])):
            problems.append("sqlite: the server's network policy allows PostgreSQL")
        tools = next((d for d in objs if d["kind"] == "ConfigMap" and d["metadata"]["name"].endswith("-sqlite-tools")), None)
        if tools is None:
            problems.append("sqlite: the ConfigMap with the backup and restore scripts is missing")
        else:
            for key, file in (("backup.sh", "sqlite-backup.sh"), ("restore.sh", "sqlite-restore.sh")):
                if tools["data"].get(key, "").rstrip() != (CHART / "files" / file).read_text().rstrip():
                    problems.append(f"sqlite: {key} in the ConfigMap is not files/{file}")
            bk, rs = tools["data"]["backup.sh"], tools["data"]["restore.sh"]
            for need_ in ('gzip -t "$tmp"', 'gzip -dc "$tmp"', '--check "$snap"', "set -eu", "prune "):
                if need_ not in bk:
                    problems.append(f"sqlite: backup.sh does not do {need_!r}")
            for need_ in ("--idle", "gzip -t", "--check", "before-restore"):
                if need_ not in rs:
                    problems.append(f"sqlite: restore.sh does not do {need_!r}")
        if len(crons) > 1:
            problems.append("sqlite: more than one backup CronJob")
        for cj in crons:
            notes.append("backup CronJob")
            cs = cj["spec"]
            jt = cs["jobTemplate"]["spec"]
            bspec = jt["template"]["spec"]
            bc = bspec["containers"][0]
            problems += [f"backup: {p_}" for p_ in restricted(bspec, bc)]
            if cs.get("concurrencyPolicy") != "Forbid" or jt.get("backoffLimit") != 0 or not jt.get("activeDeadlineSeconds") or not cs.get("startingDeadlineSeconds"):
                problems.append("backup: needs concurrencyPolicy Forbid, backoffLimit 0 and both deadlines")
            if len(cj["metadata"]["name"]) > 52:
                problems.append(f"backup: the CronJob name is over 52 characters ({len(cj['metadata']['name'])})")
            if bc["image"] != s_c["image"] or bc["command"] != ["sh", "/scripts/backup.sh"] or bspec["restartPolicy"] != "Never":
                problems.append("backup: not the server image run by sh /scripts/backup.sh with restartPolicy Never")
            aff = bspec.get("affinity", {}).get("podAffinity", {}).get("requiredDuringSchedulingIgnoredDuringExecution", [])
            if len(aff) != 1 or aff[0]["topologyKey"] != "kubernetes.io/hostname" or aff[0]["labelSelector"]["matchLabels"] != srv["spec"]["selector"]["matchLabels"]:
                problems.append("backup: does not have to run on the node of the server pod (a ReadWriteOnce volume is on one node)")
            mounts = {m["mountPath"]: m for m in bc["volumeMounts"]}
            vols = {v["name"]: v for v in bspec["volumes"]}
            bclaims = {path: vols[m["name"]].get("persistentVolumeClaim", {}).get("claimName") for path, m in mounts.items() if "persistentVolumeClaim" in vols[m["name"]]}
            if bclaims.get("/data/sqlite") != claim or not bclaims.get("/backups") or bclaims["/backups"] == claim:
                problems.append("backup: must mount the server's data claim and a claim of its own for the copies")
            if vols[mounts["/scripts"]["name"]].get("configMap", {}).get("name") != (tools or {}).get("metadata", {}).get("name") or mounts["/scripts"].get("readOnly") is not True:
                problems.append("backup: /scripts is not the read-only ConfigMap with the scripts")
            benv = {e["name"]: e.get("value") for e in bc["env"]}
            if benv.get("SQLITE_PATH") != cms["server"]["data"].get("SQLITE_PATH") or benv.get("BACKUP_DIR") != "/backups" or int(benv.get("BACKUP_KEEP_DAILY", 0)) < 1:
                problems.append("backup: SQLITE_PATH, BACKUP_DIR or BACKUP_KEEP_DAILY is wrong")
            if not any(m_["mountPath"] == "/tmp" for m_ in bc["volumeMounts"]):
                problems.append("backup: no /tmp to write to on a read-only root file system")
            bn = [d for d in objs if d["kind"] == "NetworkPolicy" and part(d) == "backup"]
            if any(d["kind"] == "NetworkPolicy" and part(d) == "server" for d in objs):
                if len(bn) != 1 or bn[0]["spec"]["ingress"] != [] or bn[0]["spec"]["egress"] != [] or sorted(bn[0]["spec"]["policyTypes"]) != ["Egress", "Ingress"]:
                    problems.append("backup: its network policy does not deny everything both ways")
                elif bn[0]["spec"]["podSelector"]["matchLabels"].items() > cj["spec"]["jobTemplate"]["spec"]["template"]["metadata"]["labels"].items():
                    problems.append("backup: its network policy selects other pods than the backup pods")
        if not crons and any(d["kind"] == "PersistentVolumeClaim" and part(d) == "backup" for d in objs):
            problems.append("sqlite: a backup volume with no backup CronJob")
    # the database the chart makes (CloudNativePG): the server reads the operator's Secret, and nothing is left open or unpinned
    clusters = [d for d in objs if d["kind"] == "Cluster"]
    server_c = deps["server"]["spec"]["template"]["spec"]["containers"][0]
    db_ref = next((e["valueFrom"]["secretKeyRef"] for e in server_c["env"] if e["name"] == "DATABASE_URL"), None)
    if len(clusters) > 1:
        problems.append("more than one CloudNativePG Cluster")
    if not clusters and db_ref and db_ref["key"] == "uri" and db_ref["name"].endswith("-postgres-app"):
        problems.append("the server reads the operator's Secret, but no Cluster makes it")
    for d in clusters:
        cs, cname = d["spec"], d["metadata"]["name"]
        if not db_ref or (db_ref["name"], db_ref["key"]) != (f"{cname}-app", "uri"):
            problems.append(f"the server does not read DATABASE_URL from the Secret the operator makes for {cname} ({cname}-app, key uri): {db_ref}")
        if cs.get("enableSuperuserAccess") is not False:
            problems.append("the Cluster makes a superuser Secret")
        image = cs["imageName"]
        if image.endswith(":latest") or (":" not in image.rsplit("/", 1)[-1] and "@" not in image):
            problems.append(f"the Cluster image {image!r} is not pinned")
        compose_major = re.search(r"image: postgres:(\d+)\.", (ROOT / "deploy/compose/compose.postgres.yaml").read_text())
        image_major = re.search(r":(\d+)\.", image)
        if image_major and compose_major and image_major.group(1) != compose_major.group(1):
            problems.append(f"the Cluster runs PostgreSQL {image_major.group(1)}, the Compose stack {compose_major.group(1)}: the server is tested on one major")
        boot = cs["bootstrap"]
        if list(boot) not in (["initdb"], ["recovery"]):
            problems.append(f"the Cluster bootstraps in more than one way: {sorted(boot)}")
        init = boot.get("initdb") or boot.get("recovery")
        if init["database"] != init["owner"]:
            problems.append("the database is owned by another role than its own")
        if not cs["storage"].get("size"):
            problems.append("the Cluster has no volume size")
        res = cs["resources"]
        if not res.get("requests", {}).get("memory") or res["requests"]["memory"] != res.get("limits", {}).get("memory"):
            problems.append("the Cluster's memory request is not its limit")
        if d["metadata"]["labels"].get("app.kubernetes.io/component") != "database":
            problems.append("the Cluster is not labelled as the database")
        for tsc in cs.get("topologySpreadConstraints", []):
            if tsc["labelSelector"]["matchLabels"] != {"cnpg.io/cluster": cname}:
                problems.append("a spread constraint of the Cluster selects other pods than its own")
        for np_ in (x for x in objs if x["kind"] == "NetworkPolicy" and x["metadata"]["name"].endswith("-server")):
            to = [t_ for r in np_["spec"]["egress"] if any(p_["port"] == 5432 for p_ in r["ports"]) for t_ in r["to"]]
            if {"podSelector": {"matchLabels": {"cnpg.io/cluster": cname}}} not in to:
                problems.append("the server's network policy does not reach the Cluster's pods")
        notes.append(f"CloudNativePG Cluster of {cs['instances']}")
        problems += cnpg_backup_problems(objs, d)
    # the Valkey the chart makes: one pod, nothing on disk, the password only from a Secret, the server pointed at it
    vk = deps.get("valkey")
    server_env = deps["server"]["spec"]["template"]["spec"]["containers"][0]["env"]
    if vk is None:
        if any(part(d) == "valkey" for d in objs):
            problems.append("Valkey objects without the Valkey Deployment")
    else:
        vspec = vk["spec"]["template"]["spec"]
        vc = vspec["containers"][0]
        script = "\n".join(vc["args"])
        problems += [f"valkey: {p_}" for p_ in restricted(vspec, vc)]
        if vk["spec"]["replicas"] != 1 or vk["spec"]["strategy"]["type"] != "Recreate":
            problems.append("the Valkey is not one pod that is replaced and never rolled (two stores at once would split the rooms)")
        if "valkey" in pdbs:
            problems.append("a PodDisruptionBudget on a single pod would block every node drain")
        if vk["metadata"]["labels"].get("app.kubernetes.io/component") != "valkey" or any(vspec_k not in vk["spec"]["template"]["metadata"]["labels"] for vspec_k in vk["spec"]["selector"]["matchLabels"]):
            problems.append("the Valkey pod labels do not carry its selector")
        image = vc["image"]
        compose_tag = re.search(r"image: valkey/valkey:(\S+)", (ROOT / "deploy/compose/compose.cluster.yaml").read_text())
        if "@sha256:" not in image and (":" not in image.rsplit("/", 1)[-1] or image.endswith(":latest")):
            problems.append(f"the Valkey image is not pinned: {image}")
        elif "@sha256:" not in image and compose_tag and not image.endswith(":" + compose_tag.group(1)):
            problems.append(f"the Valkey image {image} is not the release the Compose stack runs ({compose_tag.group(1)})")
        venv = {e["name"]: e for e in vc["env"]}
        refs = {k: venv.get(k, {}).get("valueFrom", {}).get("secretKeyRef") for k in ("VALKEY_PASSWORD", "REDISCLI_AUTH")}
        if None in refs.values() or refs["VALKEY_PASSWORD"] != refs["REDISCLI_AUTH"]:
            problems.append("the Valkey and its probes must read the password from one Secret")
        if "exec valkey-server -" not in script or "requirepass $VALKEY_PASSWORD" not in script or "--requirepass" in script:
            problems.append("the Valkey password must reach it on standard input, not on the command line")
        if 'save ""' not in script or "appendonly no" not in script:
            problems.append("the Valkey writes to disk")
        if any("emptyDir" not in v_ for v_ in vspec["volumes"]):
            problems.append("the Valkey has a volume that is not an emptyDir")
        maxmem = re.search(r"^\s*maxmemory (\d+)mb$", script, re.M)
        limit = re.fullmatch(r"(\d+)Mi", vc["resources"]["limits"]["memory"])
        if not maxmem or not limit or int(maxmem.group(1)) * 4 > int(limit.group(1)) * 3:
            problems.append("maxmemory is missing or above three quarters of the memory limit")
        if vc["resources"]["requests"]["memory"] != vc["resources"]["limits"]["memory"]:
            problems.append("the Valkey memory request must equal its limit")
        if "maxmemory-policy noeviction" not in script:
            problems.append("a full Valkey must refuse a write, never drop a room (noeviction)")
        if any("valkey-cli ping" not in " ".join(vc[probe]["exec"]["command"]) for probe in ("startupProbe", "livenessProbe", "readinessProbe")):
            problems.append("the Valkey probes do not ask valkey-cli ping")
        vsvc = svcs.get("valkey")
        if vsvc is None or vsvc["spec"]["selector"] != vk["spec"]["selector"]["matchLabels"]:
            problems.append("the Valkey Service selects other pods than the Valkey Deployment")
        elif vsvc["spec"]["ports"][0]["port"] != 6379 or vsvc["spec"]["ports"][0]["targetPort"] != vc["ports"][0]["name"] or vc["ports"][0]["containerPort"] != 6379:
            problems.append("the Valkey Service port does not lead to the container port 6379")
        else:
            names = [e["name"] for e in server_env]
            url = next((e for e in server_env if e["name"] == "REDIS_URL"), None)
            if url is None or url.get("value") != f"redis://:$(VALKEY_PASSWORD)@{vsvc['metadata']['name']}:6379":
                problems.append("the server's address is not the Valkey Service's")
            elif "VALKEY_PASSWORD" not in names or names.index("VALKEY_PASSWORD") > names.index("REDIS_URL"):
                problems.append("$(VALKEY_PASSWORD) is used before it is defined, so Kubernetes would leave it as text")
            if next((e["valueFrom"]["secretKeyRef"] for e in server_env if e["name"] == "VALKEY_PASSWORD"), None) != refs["VALKEY_PASSWORD"]:
                problems.append("the server and the Valkey read the password from different Secrets")
        nps = [d for d in objs if d["kind"] == "NetworkPolicy"]
        vnp = next((d for d in nps if part(d) == "valkey"), None)
        if nps and vnp is None:
            problems.append("network policies are on but the Valkey has none")
        if vnp is not None:
            ing = vnp["spec"]["ingress"]
            only_server = {"podSelector": {"matchLabels": deps["server"]["spec"]["selector"]["matchLabels"]}}
            if len(ing) != 1 or ing[0]["from"] != [only_server] or [(p_["protocol"], p_["port"]) for p_ in ing[0]["ports"]] != [("TCP", "valkey")]:
                problems.append("only the room servers may reach the Valkey, and only on its port")
            for np_ in (x for x in nps if part(x) == "server"):
                to = [t_ for r in np_["spec"]["egress"] if any(p_["port"] == 6379 for p_ in r["ports"]) for t_ in r["to"]]
                if {"podSelector": {"matchLabels": vk["spec"]["selector"]["matchLabels"]}} not in to:
                    problems.append("the server's network policy does not reach the Valkey pods")
        notes.append("Valkey: one pod, nothing on disk, noeviction")
    # what is exposed: only the room server's socket, API and health check, and the page; never /metrics or /readyz
    paths = routed_paths(objs)
    server_svc = svcs["server"]["metadata"]["name"]
    web_svc = svcs["web"]["metadata"]["name"] if "web" in svcs else None
    for kind_, path, svc_name, port in paths:
        if path.startswith(("/metrics", "/readyz")):
            problems.append(f"{path} is routed from outside")
        expect = {"/ws": server_svc, "/api/v1": server_svc, "/healthz": server_svc, "/": web_svc}.get(path)
        if path not in ("/ws", "/api/v1", "/healthz", "/"):
            problems.append(f"an unknown path is routed: {path}")
        elif svc_name != expect:
            problems.append(f"{path} goes to {svc_name}, not {expect}")
        by_name = svcs["server"] if svc_name == server_svc else svcs.get("web")
        if by_name is None or by_name["metadata"]["name"] != svc_name or port != by_name["spec"]["ports"][0]["port"]:
            problems.append(f"{path} goes to a Service or port that does not exist: {svc_name}:{port}")
        if path == "/healthz" and kind_ != "Exact":
            problems.append("/healthz is matched as a prefix, which would also open /healthz/...")
    if paths:
        have = {p for _, p, _, _ in paths}
        if not {"/ws", "/api/v1", "/healthz"} <= have:
            problems.append("a route misses /ws, /api/v1 or /healthz")
        if ("/" in have) != ("web" in deps):
            problems.append("the page is routed exactly when it runs in the cluster")
        notes.append(f"{len(paths)} routes, none to /metrics or /readyz")
    for d in objs:
        if d["kind"] == "HTTPRoute":
            sock = [r for r in d["spec"]["rules"] if any(m["path"]["value"] == "/ws" for m in r["matches"])]
            if len(sock) != 1 or len(sock[0]["matches"]) != 1:
                problems.append("the socket has a rule of its own, so that only it carries the long timeout")
            others = [r for r in d["spec"]["rules"] if r is not sock[0] and "timeouts" in r]
            if others:
                problems.append("a timeout on a rule that is not the socket's")
        if d["kind"] == "NetworkPolicy":
            comp = part(d)
            if comp == "backup":
                continue  # the SQLite backup pod has no Deployment; it is checked with the lite mode below
            dep = deps[comp]
            if d["spec"]["podSelector"]["matchLabels"] != dep["spec"]["selector"]["matchLabels"]:
                problems.append(f"the network policy of {comp} selects other pods than its Deployment")
            if sorted(d["spec"]["policyTypes"]) != ["Egress", "Ingress"]:
                problems.append(f"the network policy of {comp} does not deny by default both ways")
            if not d["spec"]["ingress"] or any(not r.get("from") for r in d["spec"]["ingress"]):
                problems.append(f"the network policy of {comp} lets everyone in")
            if comp in ("web", "valkey") and d["spec"]["egress"]:
                problems.append(f"the {comp} pods are allowed to connect out")
            if comp == "server":
                ports = {(p["protocol"], p["port"]) for r in d["spec"]["egress"] for p in r["ports"]}
                if ("UDP", 53) not in ports or ("TCP", 53) not in ports:
                    problems.append("the server's network policy does not allow DNS")
                if any(r.get("to") is None or r["to"] == [] for r in d["spec"]["egress"]):
                    problems.append("an egress rule that allows every destination")
                if any("ipBlock" in t and "except" not in t["ipBlock"] and t["ipBlock"]["cidr"] in ("0.0.0.0/0", "::/0") for r in d["spec"]["egress"] for t in r["to"]):
                    problems.append("an egress rule opens the whole internet including the private ranges and the metadata address")
            notes.append(f"{comp} network policy")
        if d["kind"] in ("HorizontalPodAutoscaler", "ScaledObject"):
            comp = part(d)
            target = (d["spec"]["scaleTargetRef"]).get("name")
            if target != deps[comp]["metadata"]["name"]:
                problems.append(f"the autoscaler of {comp} scales {target}")
            lo, hi = (d["spec"]["minReplicas"], d["spec"]["maxReplicas"]) if d["kind"] == "HorizontalPodAutoscaler" else (d["spec"]["minReplicaCount"], d["spec"]["maxReplicaCount"])
            if lo > hi or lo < 1:
                problems.append(f"the autoscaler of {comp} has a bad range {lo}..{hi}")
            if comp == "server" and lo < 2:
                problems.append("the server autoscaler may fall to one pod, which loses its rooms with it")
            behavior = d["spec"]["behavior"] if d["kind"] == "HorizontalPodAutoscaler" else d["spec"]["advanced"]["horizontalPodAutoscalerConfig"]["behavior"]
            if comp == "server" and (behavior["scaleDown"]["stabilizationWindowSeconds"] < 60 or behavior["scaleDown"]["policies"][0]["value"] > 1):
                problems.append("the server may lose pods fast: players reconnect with every stopped pod")
            if d["kind"] == "HorizontalPodAutoscaler":
                c = deps[comp]["spec"]["template"]["spec"]["containers"][0]
                for m in d["spec"]["metrics"]:
                    if m["type"] == "Resource" and m["resource"]["name"] not in c["resources"].get("requests", {}):
                        problems.append(f"the autoscaler of {comp} aims for a use of a resource that has no request")
            else:
                trig = d["spec"]["triggers"][0]["metadata"]
                if "tetrizz_connections" not in trig["query"] or int(trig["threshold"]) < 1:
                    problems.append("the KEDA query is not about the connections")
            notes.append(f"{comp} autoscaler {lo}..{hi}")
    summary = ", ".join(["restricted", "probed"] + notes + ["labels tie together", "no secret in the ConfigMap"])
    ok(f"{name}: {summary}") if not problems else [bad(f"{name}: {p}") for p in problems]

first = next(iter(rendered.values()))
a = of(first, "Deployment")["server"]["spec"]["template"]["metadata"]["annotations"]["checksum/config"]
b = of(docs(template([f"deploy/helm/tetrizz/ci/{ci_files[0]}"], ["server.config.MAX_ROOMS=7"])), "Deployment")["server"]["spec"]["template"]["metadata"]["annotations"]["checksum/config"]
ok("a changed setting changes the checksum annotation") if a != b else bad("a changed setting leaves the checksum annotation as it was")
big = of(docs(template([f"deploy/helm/tetrizz/ci/{ci_files[0]}"], ["server.config.DB_MAX_MB=1000000"])), "ConfigMap")["server"]["data"]
ok("a large number is written in full, not as 1e+06") if big["DB_MAX_MB"] == "1000000" else bad(f"DB_MAX_MB rendered as {big['DB_MAX_MB']!r}")

print("monitoring")
RELEASE_NS = "default"  # helm template's namespace when none is given
PROMTOOL_TESTS = {"monitoring-values.yaml": "chart-postgres.test.yml", "monitoring-sqlite-values.yaml": "chart-sqlite.test.yml"}


def monitoring_problems(objs: list[dict], job_override: str | None) -> list[str]:
    problems: list[str] = []
    svcs, deps = of(objs, "Service"), of(objs, "Deployment")
    server_svc = svcs["server"]["metadata"]["name"]
    server_env = {e["name"]: e for e in deps["server"]["spec"]["template"]["spec"]["containers"][0]["env"]}
    for sm in (d for d in objs if d["kind"] == "ServiceMonitor"):
        spec = sm["spec"]
        ep = spec["endpoints"][0]
        if any(svcs["server"]["metadata"]["labels"].get(k) != v for k, v in spec["selector"]["matchLabels"].items()):
            problems.append("the ServiceMonitor selects labels the server Service does not have")
        if ep["port"] not in [p_["name"] for p_ in svcs["server"]["spec"]["ports"]] or ep["path"] != "/metrics":
            problems.append("the ServiceMonitor does not scrape /metrics on a port of the server Service")
        tok = server_env.get("METRICS_TOKEN", {}).get("valueFrom", {}).get("secretKeyRef")
        auth = ep.get("authorization")
        if bool(tok) != bool(auth):
            problems.append("the ServiceMonitor's bearer token and the server's METRICS_TOKEN do not go together")
        elif tok and (auth.get("type") != "Bearer" or auth["credentials"] != {"name": tok["name"], "key": tok["key"]}):
            problems.append("the ServiceMonitor reads another Secret or key than the one the server compares the token with")
        if spec["namespaceSelector"]["matchNames"] != [RELEASE_NS]:
            problems.append("the ServiceMonitor looks for the Service in another namespace than the release's")
    cluster = next((d for d in objs if d["kind"] == "Cluster"), None)
    for pm in (d for d in objs if d["kind"] == "PodMonitor"):
        if cluster is None or pm["spec"]["selector"]["matchLabels"] != {"cnpg.io/cluster": cluster["metadata"]["name"]}:
            problems.append("the PodMonitor does not select the pods of the Cluster")
        if [e["port"] for e in pm["spec"]["podMetricsEndpoints"]] != ["metrics"]:
            problems.append("the PodMonitor does not scrape the instance manager's metrics port")
    for rule in (d for d in objs if d["kind"] == "PrometheusRule"):
        groups = {g["name"]: g for g in rule["spec"]["groups"]}
        alerts = [r_ for g in groups.values() for r_ in g["rules"]]
        names = [r_["alert"] for r_ in alerts]
        if len(set(names)) != len(names) or len(groups) != len(rule["spec"]["groups"]):
            problems.append("two alerts or two rule groups have the same name")
        for r_ in alerts:
            if r_["labels"].get("severity") not in ("warning", "critical") or not r_["annotations"].get("summary") or not r_["annotations"].get("description"):
                problems.append(f"{r_['alert']} has no severity, summary or description")
        exprs = "\n".join(r_["expr"] for r_ in alerts)
        if re.search(r"@[A-Z_]+@", json.dumps(rule["spec"])):
            problems.append("a placeholder of chart-rules.yml was not replaced")
        jobs = set(re.findall(r'(?<![_a-zA-Z])job="([^"]*)"', exprs))
        if jobs != {job_override or server_svc}:
            problems.append(f"the alerts read the job {sorted(jobs)}, not {job_override or server_svc}")
        if set(re.findall(r'(?<![_a-zA-Z])namespace="([^"]*)"', exprs)) - {RELEASE_NS}:
            problems.append("an alert reads another namespace than the release's")
        has_redis = "REDIS_URL" in server_env or "valkey" in deps
        has_cluster_group = "tetrizz-cluster" in groups
        if has_cluster_group != has_redis:
            problems.append("the cluster alerts are not exactly with a shared backplane")
        if ("tetrizz-postgres" in groups) != (cluster is not None) or ("tetrizz-postgres-backup" in groups) != any(d["kind"] == "ScheduledBackup" for d in objs):
            problems.append("the PostgreSQL alert groups are not exactly with the Cluster and its backup")
        cron = next((d for d in objs if d["kind"] == "CronJob"), None)
        if ("tetrizz-sqlite-backup" in groups) != (cron is not None):
            problems.append("the SQLite backup alerts are not exactly with the backup CronJob")
        if cron is not None and set(re.findall(r'cronjob="([^"]*)"', exprs)) != {cron["metadata"]["name"]}:
            problems.append("the SQLite backup alerts read another CronJob than the chart's")
        # the regular expressions must match the pods the chart really makes (Prometheus anchors them) and not others
        pods = {c: f"{deps[c]['metadata']['name']}-5d8f7c9b6d-x7k2p" for c in ("server", "web", "valkey") if c in deps}
        for rx in set(re.findall(r'pod=~"([^"]*)"', exprs)):
            hit = {c for c, n in pods.items() if re.fullmatch(rx, n)}
            if cluster is not None and re.fullmatch(rx, cluster["metadata"]["name"] + "-1"):
                hit.add("postgres")
            if hit not in ({"server", "web", "valkey"} & set(pods) , {"postgres"}):
                problems.append(f"the pod pattern {rx!r} matches {sorted(hit)}, which is not a set of pods one alert is about")
        for rx in set(re.findall(r'deployment=~"([^"]*)"', exprs)):
            if set(rx.split("|")) != {deps["server"]["metadata"]["name"], deps["web"]["metadata"]["name"]}:
                problems.append(f"the deployment pattern {rx!r} is not the server and the web Deployments")
        hpa = next((d for d in objs if d["kind"] == "HorizontalPodAutoscaler" and part(d) == "server"), None)
        keda = next((d for d in objs if d["kind"] == "ScaledObject" and part(d) == "server"), None)
        least = hpa["spec"]["minReplicas"] if hpa else keda["spec"]["minReplicaCount"] if keda else deps["server"]["spec"]["replicas"]
        m = re.search(r"count\(up\{[^}]*\} == 1\) < (\d+)", exprs)
        if not m or int(m.group(1)) != least:
            problems.append(f"TetrizzFewerServers counts against {m and m.group(1)}, the chart runs at least {least}")
    for cm in (d for d in objs if d["kind"] == "ConfigMap" and "-dashboards" in d["metadata"]["name"]):
        if cm["metadata"]["labels"].get("grafana_dashboard") != "1":
            problems.append("the dashboards' ConfigMap has no label for Grafana's sidecar")
        if sum(len(v) for v in cm["data"].values()) > 900_000:
            problems.append("the dashboards' ConfigMap comes near the 1 MiB limit")
        for fname, text in cm["data"].items():
            try:
                json.loads(text)
            except ValueError as e:
                problems.append(f"{fname} is not JSON after the replacement: {e}")
            if 'job=\\"tetrizz\\"' in text or 'job=\\"node\\"' in text:
                problems.append(f"{fname} still names the job of the Compose stack")
    return problems


for name, objs in rendered.items():
    if not any(d["kind"] in ("ServiceMonitor", "PodMonitor", "PrometheusRule") or (d["kind"] == "ConfigMap" and "-dashboards" in d["metadata"]["name"]) for d in objs):
        continue
    ci = yaml.safe_load((CHART / "ci" / name).read_text()) or {}
    found = monitoring_problems(objs, ci.get("monitoring", {}).get("prometheusRule", {}).get("job"))
    ok(f"monitoring objects ({name})") if not found else [bad(f"{name}: {p_}") for p_ in found]
    rules = next((d for d in objs if d["kind"] == "PrometheusRule"), None)
    if rules is None or not need("promtool"):
        continue
    with tempfile.TemporaryDirectory() as t_:
        (Path(t_) / "rules.yml").write_text(yaml.safe_dump({"groups": rules["spec"]["groups"]}))
        r = subprocess.run(["promtool", "check", "rules", "rules.yml"], cwd=t_, capture_output=True, text=True)
        ok(f"promtool check rules ({name})") if r.returncode == 0 else bad(f"promtool check rules ({name}): {(r.stdout + r.stderr).strip()[-600:]}")
        fixture = ROOT / "tests" / "fixtures" / "promtool" / PROMTOOL_TESTS.get(name, "")
        if fixture.is_file():
            shutil.copy(fixture, Path(t_) / "tests.yml")
            r = subprocess.run(["promtool", "test", "rules", "tests.yml"], cwd=t_, capture_output=True, text=True)
            ok(f"promtool test rules ({name}, {fixture.name})") if r.returncode == 0 else bad(f"promtool test rules ({name}): {(r.stdout + r.stderr).strip()[-1500:]}")
        else:
            bad(f"no promtool tests for {name}: add tests/fixtures/promtool/ and PROMTOOL_TESTS")

print("kubeconform")
SCHEMAS = "tests/fixtures/k8s-schemas/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json"
EXAMPLES = CHART / "examples"
example_values = sorted(EXAMPLES.glob("*-values.yaml"))
example_manifests = sorted(p for p in EXAMPLES.glob("*.yaml") if not p.name.endswith("-values.yaml"))


def kubeconform(version: str, target: str) -> subprocess.CompletedProcess:
    # a kind with no schema is an error, not a skip: nothing the chart renders goes unchecked
    return run(["kubeconform", "-kubernetes-version", version, "-strict", "-summary", "-schema-location", "default", "-schema-location", SCHEMAS, target])


with tempfile.TemporaryDirectory() as tmp:
    for name in ci_files:
        r = template([f"deploy/helm/tetrizz/ci/{name}"])
        (Path(tmp) / name.replace(".yaml", ".rendered.yaml")).write_text(r.stdout)
    if need("kubeconform"):
        for version in KUBERNETES_VERSIONS:
            r = kubeconform(version, tmp)
            ok(f"Kubernetes {version}: {r.stdout.strip().splitlines()[-1]}") if r.returncode == 0 else bad(
                f"kubeconform {version}: {(r.stdout + r.stderr).strip()[-500:]}"
            )
        # the custom resources are really read against their schemas: a broken one must fail
        with tempfile.TemporaryDirectory() as bad_dir:
            routed = next(v for v in rendered.values() if any(d["kind"] == "HTTPRoute" for d in v))
            route = next(d for d in routed if d["kind"] == "HTTPRoute")
            route["spec"]["rules"][0]["timeouts"] = {"request": "forever"}
            scaled = next(d for v in rendered.values() for d in v if d["kind"] == "ScaledObject")
            scaled["spec"]["triggers"][0]["metadata"] = "not an object"
            cluster = next(d for v in rendered.values() for d in v if d["kind"] == "Cluster")
            cluster["spec"]["instances"] = "three"
            store = next(d for v in rendered.values() for d in v if d["kind"] == "ObjectStore")
            store["spec"]["configuration"]["wal"] = {"compression": "rar"}
            backup = next(d for v in rendered.values() for d in v if d["kind"] == "ScheduledBackup")
            backup["spec"]["method"] = "tape"
            (Path(bad_dir) / "bad.yaml").write_text(yaml.safe_dump_all([route, scaled, cluster, store, backup]))
            r = kubeconform(KUBERNETES_VERSIONS[0], bad_dir)
            ok("a broken HTTPRoute, ScaledObject, Cluster, ObjectStore and ScheduledBackup are refused by their schemas") if r.returncode != 0 and r.stdout.count("invalid") >= 5 else bad(
                f"kubeconform accepted a broken HTTPRoute, ScaledObject, Cluster, ObjectStore or ScheduledBackup: {(r.stdout + r.stderr).strip()[-300:]}"
            )
        print("examples")
        for f in example_manifests:
            r = kubeconform(KUBERNETES_VERSIONS[-1], str(f.relative_to(ROOT)))
            ok(f"{f.name}: {r.stdout.strip().splitlines()[-1]}") if r.returncode == 0 else bad(f"{f.name}: {(r.stdout + r.stderr).strip()[-400:]}")
    for f in example_values:
        rel = str(f.relative_to(ROOT))
        # an example that makes its own database is not given an address Secret as well
        own_database = bool((((yaml.safe_load(f.read_text()) or {}).get("database") or {}).get("cnpg") or {}).get("enabled"))
        r = template([rel], ["backplane.existingSecret=b"] + ([] if own_database else ["database.existingSecret=d"]))
        if r.returncode != 0:
            bad(f"{f.name} does not render: {r.stderr.strip()[-300:]}")
            continue
        (Path(tmp) / f"example-{f.name}.rendered.yaml").write_text(r.stdout)
        ok(f"{f.name} renders: {', '.join(sorted({d['kind'] for d in docs(r)} - {'Pod'}))}")
        # an example that makes a database is read as a ci file is: the restore example is the only place a restore is rendered
        rendered_example = docs(r)
        for cl in (d for d in rendered_example if d["kind"] == "Cluster"):
            found = cnpg_backup_problems(rendered_example, cl)
            ok(f"{f.name}: backup and restore agree (folders, store, plugin)") if not found else [bad(f"{f.name}: {p_}") for p_ in found]
        if need("kubeconform"):
            r = kubeconform(KUBERNETES_VERSIONS[-1], str(Path(tmp) / f"example-{f.name}.rendered.yaml"))
            ok(f"{f.name} is valid: {r.stdout.strip().splitlines()[-1]}") if r.returncode == 0 else bad(f"{f.name}: {(r.stdout + r.stderr).strip()[-400:]}")
    print("kube-linter")
    if need("kube-linter"):
        r = run(["kube-linter", "lint", tmp])
        ok("kube-linter: no findings") if r.returncode == 0 else bad(f"kube-linter: {(r.stdout + r.stderr).strip()[-1200:]}")

print("kustomize")
KUSTOMIZE = ROOT / "deploy" / "kustomize"
if need("helm") and need("node"):
    r = run(["node", "scripts/render-kustomize.mjs", "--check"])
    ok("the base is what the chart renders from deploy/kustomize/values.yaml") if r.returncode == 0 else bad(
        f"the Kustomize base drifted from the chart: {(r.stdout + r.stderr).strip()[-400:]}"
    )
if need("kustomize"):
    base_build = run(["kustomize", "build", "deploy/kustomize/base"])
    ok("the base builds") if base_build.returncode == 0 else bad(f"the base does not build: {base_build.stderr.strip()[-300:]}")
    base_docs = [d for d in yaml.safe_load_all(base_build.stdout) if d]
    base_hosts = {d["spec"]["rules"][0]["host"] for d in base_docs if d["kind"] == "Ingress"}
    with tempfile.TemporaryDirectory() as ktmp:
        seen_hosts: dict[str, str] = {}
        for overlay in sorted((KUSTOMIZE / "overlays").iterdir()):
            name = overlay.name
            r = run(["kustomize", "build", str(overlay.relative_to(ROOT))])
            if r.returncode != 0:
                bad(f"overlay {name} does not build: {r.stderr.strip()[-300:]}")
                continue
            ds = [d for d in yaml.safe_load_all(r.stdout) if d]
            (Path(ktmp) / f"{name}.yaml").write_text(r.stdout)
            problems_ = []
            namespaces = [d for d in ds if d["kind"] == "Namespace"]
            if len(namespaces) != 1:
                problems_.append(f"{len(namespaces)} Namespace objects, expected one")
            else:
                ns = namespaces[0]
                if (ns["metadata"].get("labels") or {}).get("pod-security.kubernetes.io/enforce") != "restricted":
                    problems_.append("the Namespace does not enforce the restricted Pod Security profile")
                for d in ds:
                    if d["kind"] != "Namespace" and d["metadata"].get("namespace") != ns["metadata"]["name"]:
                        problems_.append(f"{d['kind']}/{d['metadata']['name']} is not in the overlay's namespace")
            for d in ds:
                if (d["metadata"].get("labels") or {}).get("app.kubernetes.io/environment") != name:
                    problems_.append(f"{d['kind']}/{d['metadata']['name']} lacks the environment label")
                if d["kind"] == "Secret":
                    problems_.append("a Secret is in the overlay: secrets are named by reference, never kept here")
            for d in ds:  # the environment label is for people: it must not enter a selector (immutable on a Deployment)
                sel = (d.get("spec") or {}).get("selector")
                matched = sel.get("matchLabels", sel) if isinstance(sel, dict) else {}
                if "app.kubernetes.io/environment" in matched:
                    problems_.append(f"{d['kind']}/{d['metadata']['name']} selects by the environment label")
            ing = [d for d in ds if d["kind"] == "Ingress"]
            if len(ing) != 1:
                problems_.append("expected one Ingress")
            else:
                host = ing[0]["spec"]["rules"][0]["host"]
                tls_hosts = [h for e in ing[0]["spec"].get("tls", []) for h in e["hosts"]]
                if tls_hosts != [host]:
                    problems_.append(f"the Ingress host {host} and its TLS hosts {tls_hosts} differ")
                if host in seen_hosts:
                    problems_.append(f"the host {host} is also used by {seen_hosts[host]}")
                seen_hosts[host] = name
            hpa = [d for d in ds if d["kind"] == "HorizontalPodAutoscaler"]
            server = next((d for d in ds if d["kind"] == "Deployment" and d["metadata"]["name"] == "tetrizz-server"), None)
            if server is None:
                problems_.append("no server Deployment")
            elif hpa:
                if "replicas" in server["spec"]:
                    problems_.append("the server Deployment sets replicas next to an autoscaler (the two would fight)")
                if hpa[0]["spec"]["minReplicas"] < 2:
                    problems_.append("the autoscaler may go below two server pods")
            elif server["spec"].get("replicas", 1) < 2:
                problems_.append("no autoscaler and fewer than two server pods: a pod that stops takes its rooms")
            for d in ds:
                if d["kind"] == "Deployment":
                    for c in d["spec"]["template"]["spec"]["containers"]:
                        if not c["image"].startswith("ghcr.io/") or c["image"].endswith(":latest") or ":" not in c["image"]:
                            problems_.append(f"{d['metadata']['name']}: image {c['image']} is not a pinned tag or digest")
            if problems_:
                [bad(f"overlay {name}: {x}") for x in problems_]
            else:
                ok(f"overlay {name} builds ({len(ds)} resources): namespace, labels, one Ingress host, replicas and images are right")
            if need("kubeconform"):
                for version in KUBERNETES_VERSIONS:
                    r = kubeconform(version, str(Path(ktmp) / f"{name}.yaml"))
                    if r.returncode != 0:
                        bad(f"overlay {name}, kubeconform {version}: {(r.stdout + r.stderr).strip()[-400:]}")
                        break
                else:
                    ok(f"overlay {name} is valid on Kubernetes {KUBERNETES_VERSIONS[0]} and {KUBERNETES_VERSIONS[-1]}")
        if base_hosts and not seen_hosts:
            bad("no overlay was built")
        # a patch that names something the base does not have must stop the build, not be skipped
        broken = Path(ktmp) / "broken"
        broken.mkdir()
        (broken / "kustomization.yaml").write_text(
            "apiVersion: kustomize.config.k8s.io/v1beta1\nkind: Kustomization\nresources:\n  - "
            + str(KUSTOMIZE / "base")
            + "\npatches:\n  - patch: |-\n      apiVersion: apps/v1\n      kind: Deployment\n      metadata:\n        name: tetrizz-sever\n      spec:\n        replicas: 5\n"
        )
        r = run(["kustomize", "build", str(broken)])
        ok("a patch for a name the base does not have stops the build") if r.returncode != 0 else bad(
            "kustomize built an overlay whose patch matches nothing"
        )
        if need("kube-linter"):
            r = run(["kube-linter", "lint", ktmp + "/dev.yaml", ktmp + "/staging.yaml", ktmp + "/production.yaml"])
            ok("kube-linter: no findings in the three overlays") if r.returncode == 0 else bad(
                f"kube-linter on the overlays: {(r.stdout + r.stderr).strip()[-1200:]}"
            )

print("gitops")
GITOPS = ROOT / "deploy" / "gitops"
gitops_files = sorted(GITOPS.glob("*/*.yaml"))
loaded = {f.relative_to(GITOPS).as_posix(): next(d for d in yaml.safe_load_all(f.read_text()) if d) for f in gitops_files}
overlay_namespaces = {}
for overlay in sorted((KUSTOMIZE / "overlays").iterdir()):
    ns_doc = next(d for d in yaml.safe_load_all((overlay / "namespace.yaml").read_text()) if d)
    overlay_namespaces[overlay.name] = ns_doc["metadata"]["name"]
problems_ = []
repo_urls = set()
for name, d in loaded.items():
    spec = d["spec"]
    if d["kind"] == "Application":
        repo_urls.add(spec["source"]["repoURL"])
        src = spec["source"]
        if not (ROOT / src["path"]).is_dir():
            problems_.append(f"{name}: path {src['path']} does not exist")
        if src["path"].startswith("deploy/kustomize/overlays/"):
            env = src["path"].rsplit("/", 1)[1]
            if spec["destination"]["namespace"] != overlay_namespaces.get(env):
                problems_.append(f"{name}: the destination namespace is not the one of the {env} overlay")
        if "production" in d["metadata"]["name"] or src["path"].endswith("production") or src["path"].endswith("helm/tetrizz"):
            if src["targetRevision"] in ("main", "HEAD", "master"):
                problems_.append(f"{name}: production follows a branch; it must follow a release tag")
    elif d["kind"] == "ApplicationSet":
        repo_urls.add(spec["template"]["spec"]["source"]["repoURL"])
        envs = {e["env"]: e for g in spec["generators"] for e in g["list"]["elements"]}
        if set(envs) != set(overlay_namespaces):
            problems_.append(f"{name}: the environments {sorted(envs)} are not the overlays {sorted(overlay_namespaces)}")
        for env, e in envs.items():
            if e["namespace"] != overlay_namespaces.get(env):
                problems_.append(f"{name}: the namespace of {env} is not the one of its overlay")
        if envs.get("production", {}).get("revision") in ("main", "HEAD", "master") or envs.get("production", {}).get("auto") != "false":
            problems_.append(f"{name}: production must follow a release tag and must not sync by itself")
        if not spec["template"]["spec"]["source"]["path"].startswith("deploy/kustomize/overlays/"):
            problems_.append(f"{name}: the template does not read the overlays")
    elif d["kind"] == "GitRepository":
        repo_urls.add(spec["url"])
        if "tag" not in spec["ref"]:
            problems_.append(f"{name}: production follows a branch; the ref must be a release tag")
    elif d["kind"] == "Kustomization":
        rel = spec["path"].lstrip("./")
        if not (ROOT / rel / "kustomization.yaml").is_file():
            problems_.append(f"{name}: path {spec['path']} is not a Kustomize directory")
        env = rel.rsplit("/", 1)[1]
        if any(h["namespace"] != overlay_namespaces.get(env) for h in spec.get("healthChecks", [])) or not spec.get("healthChecks") or not spec.get("wait"):
            problems_.append(f"{name}: it must wait and health-check the server in the overlay's namespace")
    elif d["kind"] == "HelmRelease":
        if not (CHART / "Chart.yaml").is_file() or spec["chart"]["spec"]["chart"] != "./deploy/helm/tetrizz":
            problems_.append(f"{name}: the chart path is not this repository's chart")
if len(repo_urls) != 1:
    problems_.append(f"the examples name {len(repo_urls)} repository addresses: {sorted(repo_urls)}")
argo_values = loaded["argocd/application-helm.yaml"]["spec"]["source"]["helm"]["valuesObject"]
flux_values = loaded["flux/helmrelease.yaml"]["spec"]["values"]
if argo_values != flux_values:
    problems_.append("the Argo CD and the Flux examples carry different chart values")
if problems_:
    [bad(f"gitops: {x}") for x in problems_]
else:
    ok(f"{len(loaded)} examples agree with the overlays, the chart and each other (paths, namespaces, release tags, one repository)")
if need("helm"):
    with tempfile.TemporaryDirectory() as gtmp:
        (Path(gtmp) / "values.yaml").write_text(yaml.safe_dump(argo_values))
        r = template([str(Path(gtmp) / "values.yaml")])
        ok("the chart values of the two Helm examples render") if r.returncode == 0 else bad(f"gitops: the chart values do not render: {r.stderr.strip()[-300:]}")
        r = run(["helm", "lint", "--strict", str(CHART), "-f", str(Path(gtmp) / "values.yaml")])
        ok("the chart values of the two Helm examples pass helm lint --strict") if r.returncode == 0 else bad(f"gitops: helm lint: {(r.stdout + r.stderr).strip()[-300:]}")
if need("kubeconform"):
    for version in KUBERNETES_VERSIONS:
        r = kubeconform(version, str(GITOPS))
        ok(f"every example is valid against its schema on Kubernetes {version}: {r.stdout.strip().splitlines()[-1]}") if r.returncode == 0 else bad(
            f"gitops kubeconform {version}: {(r.stdout + r.stderr).strip()[-500:]}"
        )

print("kind job values")
# The values of tests/kind (the `kubernetes` job of ci.yml) as run.sh gives them to Helm: both installations
# render, pass `helm lint --strict` and the schemas, and the restore writes where the first did not.
KIND = ROOT / "tests" / "kind"
kind_runs = {
    "first installation": ("tetrizz", "tetrizz", [KIND / "values.yaml"], ["image.tag=kind1", "web.image.tag=kind1"]),
    "restore": (
        "tetrizz-restore",
        "tetrizz-restore",
        [KIND / "values.yaml", KIND / "values-restore.yaml"],
        ["database.cnpg.recovery.serverName=tetrizz-postgres", "image.tag=kind1", "web.image.tag=kind1"],
    ),
}
if need("helm"):
    with tempfile.TemporaryDirectory() as ktmp:
        for label, (release, namespace, files, sets) in kind_runs.items():
            cmd = ["helm", "template", release, str(CHART), "--namespace", namespace, "--api-versions", "policy/v1"]
            for f in files:
                cmd += ["-f", str(f)]
            for x in sets:
                cmd += ["--set", x]
            r = run(cmd)
            if r.returncode != 0:
                bad(f"kind {label}: does not render: {r.stderr.strip()[-300:]}")
                continue
            ok(f"kind {label}: renders")
            lint = run(["helm", "lint", "--strict", str(CHART)] + [a for f in files for a in ("-f", str(f))] + [a for x in sets for a in ("--set", x)])
            ok(f"kind {label}: helm lint --strict") if lint.returncode == 0 else bad(f"kind {label}: helm lint: {(lint.stdout + lint.stderr).strip()[-300:]}")
            rendered = Path(ktmp) / f"{release}.yaml"
            rendered.write_text(r.stdout)
            objs = [d for d in yaml.safe_load_all(r.stdout) if d]
            cluster = {d["metadata"]["name"]: d for d in objs if d["kind"] == "Cluster"}
            if len(cluster) != 1:
                bad(f"kind {label}: expected one PostgreSQL Cluster, found {len(cluster)}")
            elif label == "first installation" and next(iter(cluster)) != "tetrizz-postgres":
                bad(f"kind {label}: the Cluster is called {next(iter(cluster))}; run.sh and the restore values expect tetrizz-postgres")
            elif label == "restore" and next(iter(cluster)) != "tetrizz-restore-postgres":
                bad(f"kind restore: the Cluster is called {next(iter(cluster))}; run.sh expects tetrizz-restore-postgres")
            elif label == "restore":
                cl = next(iter(cluster.values()))
                if "recovery" not in cl["spec"].get("bootstrap", {}):
                    bad("kind restore: the Cluster does not bootstrap by recovery")
                else:
                    ok("kind restore: the Cluster bootstraps by recovery from the folder of the first installation")
            if need("kubeconform"):
                for version in KUBERNETES_VERSIONS:
                    k = kubeconform(version, str(rendered))
                    ok(f"kind {label}: valid on Kubernetes {version}") if k.returncode == 0 else bad(f"kind {label} kubeconform {version}: {(k.stdout + k.stderr).strip()[-400:]}")
        # The restore must read a folder other than the one it writes: with the same name the chart refuses.
        same = run(
            ["helm", "template", "tetrizz", str(CHART), "-f", str(KIND / "values.yaml"), "-f", str(KIND / "values-restore.yaml"),
             "--set", "database.cnpg.recovery.serverName=restored", "--set", "image.tag=kind1"]
        )
        ok("kind restore: reading the folder it writes to is refused") if same.returncode != 0 else bad("kind restore: the chart accepted a restore that reads the folder it writes to")

print("README")
if need("helm-docs"):
    r = run(["helm-docs", "--chart-search-root", "deploy/helm", "--dry-run"])
    current = (CHART / "README.md").read_text() if (CHART / "README.md").exists() else ""
    ok("README.md is what helm-docs makes of values.yaml") if r.returncode == 0 and r.stdout.strip() == current.strip() else bad(
        "README.md is out of date (run: helm-docs --chart-search-root deploy/helm)"
    )

print()
print("chart: " + ("FAILED" if failures else "ok"))
sys.exit(1 if failures else 0)
