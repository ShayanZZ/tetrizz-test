#!/usr/bin/env python3
"""Checks the Helm chart in deploy/helm/tetrizz.

Runs `helm lint --strict` and `helm template` for every file in the chart's ci/ folder, then looks at
what was rendered (the restricted Pod Security profile, probes, the stop budget, the labels that tie
the Service and the budget to the pods, no secret in the ConfigMap, no setting the server does not
know), makes sure the schema refuses what it must, validates every manifest with kubeconform against
the oldest and the newest Kubernetes the chart names, scans it with kube-linter, and checks that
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
REFUSED = {
    "no secrets at all (the defaults)": ([], "existingSecret"),
    "two pods on the memory backplane": (GOOD + ["backplane.type=memory"], "redis"),
    "redis without its Secret": (["database.existingSecret=d"], "existingSecret"),
    "postgres without its Secret": (["backplane.existingSecret=b"], "existingSecret"),
    "SQLite with several pods": (GOOD + ["database.driver=sqlite"], "driver"),
    "a setting the server does not know": (GOOD + ["server.config.NOT_A_SETTING=1"], "NOT_A_SETTING"),
    "a chart-managed setting in server.config": (GOOD + ["server.config.DATABASE_URL=postgres://x"], "DATABASE_URL"),
    "a secret setting in server.config": (GOOD + ["server.config.TELEGRAM_BOT_TOKEN=x"], "TELEGRAM_BOT_TOKEN"),
    "a setting out of range": (GOOD + ["server.config.MAX_ROOMS=0"], "MAX_ROOMS"),
    "TRUST_PROXY true": (GOOD + ["server.trustProxy=true"], "trustProxy"),
    "a digest that is not a digest": (GOOD + ["image.digest=sha256:abc"], "digest"),
    "a root file system that can be written": (GOOD + ["securityContext.readOnlyRootFilesystem=false"], "readOnlyRootFilesystem"),
    "running as root allowed": (GOOD + ["podSecurityContext.runAsNonRoot=false"], "runAsNonRoot"),
    "a stop budget that is too short": (GOOD + ["terminationGracePeriodSeconds=10"], "terminationGracePeriodSeconds"),
    "a typo at the top level": (GOOD + ["replicaCont=3"], "replicaCont"),
}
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
}
for label, sets in ok_sets.items():
    r = template(sets=sets)
    ok(f"accepted: {label}") if r.returncode == 0 else bad(f"refused {label}: {r.stderr.strip()[-300:]}")

print("what is rendered")
known = server_settings()
for name, objs in rendered.items():
    by_kind = {d["kind"]: d for d in objs}
    dep, svc, cm = by_kind["Deployment"], by_kind["Service"], by_kind["ConfigMap"]
    pod = dep["spec"]["template"]
    spec = pod["spec"]
    c = spec["containers"][0]
    problems: list[str] = []
    sc, psc = c["securityContext"], spec["securityContext"]
    if sc.get("allowPrivilegeEscalation") is not False or sc.get("readOnlyRootFilesystem") is not True or sc.get("capabilities", {}).get("drop") != ["ALL"]:
        problems.append("container security context is not the restricted profile")
    if psc.get("runAsNonRoot") is not True or not psc.get("runAsUser") or psc.get("seccompProfile", {}).get("type") != "RuntimeDefault":
        problems.append("pod security context is not the restricted profile")
    if spec.get("automountServiceAccountToken") is not False:
        problems.append("the pod mounts a service account token")
    if not c["resources"].get("requests") or not c["resources"].get("limits", {}).get("memory"):
        problems.append("requests or the memory limit are missing")
    if {p: c[p]["httpGet"]["path"] for p in ("startupProbe", "livenessProbe", "readinessProbe")} != {
        "startupProbe": "/healthz", "livenessProbe": "/healthz", "readinessProbe": "/readyz",
    }:
        problems.append("probes do not ask /healthz, /healthz and /readyz")
    if any(c[p]["httpGet"]["port"] != "http" for p in ("startupProbe", "livenessProbe", "readinessProbe")):
        problems.append("a probe does not use the named port")
    grace = spec["terminationGracePeriodSeconds"]
    wait = c["lifecycle"]["preStop"]["sleep"]["seconds"]
    shutdown = int(cm["data"].get("SHUTDOWN_GRACE_SECONDS", 5))
    if wait + shutdown + 5 > grace:
        problems.append(f"stop budget: {wait} + {shutdown} + 5 does not fit in {grace} s")
    replicas = dep["spec"]["replicas"]
    if replicas > 1 and dep["spec"]["strategy"]["rollingUpdate"]["maxUnavailable"] != 0:
        problems.append("an update may take pods away")
    if (replicas > 1) != ("PodDisruptionBudget" in by_kind):
        problems.append("the PodDisruptionBudget exists only with several pods")
    if "PodDisruptionBudget" in by_kind:
        if by_kind["PodDisruptionBudget"]["spec"]["selector"]["matchLabels"] != dep["spec"]["selector"]["matchLabels"]:
            problems.append("the budget selects other pods than the Deployment")
    if svc["spec"]["selector"] != dep["spec"]["selector"]["matchLabels"]:
        problems.append("the Service selects other pods than the Deployment")
    if not set(dep["spec"]["selector"]["matchLabels"].items()) <= set(pod["metadata"]["labels"].items()):
        problems.append("the pod labels do not carry the selector")
    if "checksum/config" not in pod["metadata"]["annotations"]:
        problems.append("a change of the ConfigMap would not restart the pods")
    leaked = SECRET_NAMES & set(cm["data"])
    if leaked:
        problems.append(f"secret settings in the ConfigMap: {sorted(leaked)}")
    for env in c["env"]:
        if env["name"] in SECRET_NAMES and "secretKeyRef" not in env.get("valueFrom", {}):
            problems.append(f"{env['name']} is not read from a Secret")
    unknown = sorted((set(cm["data"]) | {e["name"] for e in c["env"]}) - known - {"NODE_OPTIONS", "TZ"})
    if unknown:
        problems.append(f"settings the server does not read: {unknown}")
    if c["image"].endswith(":latest") or ":" not in c["image"].rsplit("/", 1)[-1] and "@" not in c["image"]:
        problems.append(f"image {c['image']!r} is not pinned")
    if any(not s.get("name") for s in spec.get("imagePullSecrets", [])):
        problems.append("an image pull secret without a name")
    ok(f"{name}: restricted, probed, stop budget {wait}+{shutdown}+5 within {grace} s, labels tie together, no secret in the ConfigMap") if not problems else [
        bad(f"{name}: {p}") for p in problems
    ]

first = next(iter(rendered.values()))
a = {d["kind"]: d for d in first}["Deployment"]["spec"]["template"]["metadata"]["annotations"]["checksum/config"]
b = {d["kind"]: d for d in docs(template([f"deploy/helm/tetrizz/ci/{ci_files[0]}"], ["server.config.MAX_ROOMS=7"]))}["Deployment"]["spec"]["template"]["metadata"]["annotations"]["checksum/config"]
ok("a changed setting changes the checksum annotation") if a != b else bad("a changed setting leaves the checksum annotation as it was")
big = {d["kind"]: d for d in docs(template([f"deploy/helm/tetrizz/ci/{ci_files[0]}"], ["server.config.DB_MAX_MB=1000000"]))}["ConfigMap"]["data"]
ok("a large number is written in full, not as 1e+06") if big["DB_MAX_MB"] == "1000000" else bad(f"DB_MAX_MB rendered as {big['DB_MAX_MB']!r}")

print("kubeconform")
with tempfile.TemporaryDirectory() as tmp:
    for name in ci_files:
        r = template([f"deploy/helm/tetrizz/ci/{name}"])
        (Path(tmp) / name.replace(".yaml", ".rendered.yaml")).write_text(r.stdout)
    if need("kubeconform"):
        for version in KUBERNETES_VERSIONS:
            r = run(["kubeconform", "-kubernetes-version", version, "-strict", "-summary", tmp])
            ok(f"Kubernetes {version}: {r.stdout.strip().splitlines()[-1]}") if r.returncode == 0 else bad(
                f"kubeconform {version}: {(r.stdout + r.stderr).strip()[-500:]}"
            )
    print("kube-linter")
    if need("kube-linter"):
        r = run(["kube-linter", "lint", tmp])
        ok("kube-linter: no findings") if r.returncode == 0 else bad(f"kube-linter: {(r.stdout + r.stderr).strip()[-800:]}")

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
