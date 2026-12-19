#!/usr/bin/env python3
"""Checks the VPS stack's files (compose, Caddy, Prometheus, Loki, Alloy, shell scripts).

Each vendor's own validator is used where it is installed (docker compose, caddy, promtool,
loki, alloy, shellcheck) and skipped, with a note, where it is not. The structural checks on the
compose files always run. Exit code 0 when nothing that ran failed.

    python3 tests/harness/check_deploy.py [--tools DIR]

--tools adds DIR to the search path (the binaries do not have to be installed system-wide).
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
args = sys.argv[1:]
if args[:1] == ["--tools"] and len(args) > 1:
    os.environ["PATH"] = f"{args[1]}{os.pathsep}{os.environ['PATH']}"

failures: list[str] = []
skipped: list[str] = []


def ok(msg: str) -> None:
    print(f"  ok    {msg}")


def bad(msg: str) -> None:
    print(f"  FAIL  {msg}")
    failures.append(msg)


def which(*names: str) -> str | None:
    for n in names:
        if shutil.which(n):
            return n
    return None


def run(cmd: list[str], env: dict | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, env={**os.environ, **(env or {})})


def tool(label: str, binary: str | None, fn) -> None:
    if binary is None:
        skipped.append(label)
        print(f"  skip  {label} (not installed)")
        return
    fn(binary)


COMBOS = {
    "lite": ["compose.yaml"],
    "postgres": ["compose.yaml", "deploy/compose/compose.postgres.yaml"],
    "monitoring": ["compose.yaml", "deploy/compose/compose.monitoring.yaml"],
    "full": ["compose.yaml", "deploy/compose/compose.postgres.yaml", "deploy/compose/compose.monitoring.yaml"],
    "analytics": ["compose.yaml", "deploy/compose/compose.postgres.yaml", "deploy/compose/compose.monitoring.yaml", "deploy/compose/compose.analytics.yaml"],
    "cluster": ["compose.yaml", "deploy/compose/compose.postgres.yaml", "deploy/compose/compose.cluster.yaml"],
    "cluster-monitoring": ["compose.yaml", "deploy/compose/compose.postgres.yaml", "deploy/compose/compose.cluster.yaml", "deploy/compose/compose.monitoring.yaml", "deploy/compose/compose.cluster.monitoring.yaml"],
}
ENV = {"POSTGRES_PASSWORD": "abc123", "GRAFANA_ADMIN_PASSWORD": "pw", "ANALYTICS_DB_PASSWORD": "abc456", "VALKEY_PASSWORD": "abc789"}

print("compose files")
rendered: dict[str, dict] = {}
compose = ["docker", "compose"] if which("docker") and run(["docker", "compose", "version"]).returncode == 0 else (
    ["docker-compose"] if which("docker-compose") else None
)
if compose is None:
    skipped.append("docker compose config")
    print("  skip  docker compose config (not installed); parsing the YAML only")
for name, files in COMBOS.items():
    if compose:
        cmd = compose + [a for f in files for a in ("-f", f)] + ["config"]
        r = run(cmd, env={**ENV, "COMPOSE_FILE": ""})
        if r.returncode != 0:
            bad(f"{name}: {r.stderr.strip().splitlines()[-1] if r.stderr.strip() else 'config failed'}")
            continue
        rendered[name] = yaml.safe_load(r.stdout)
        ok(f"{name}: config renders")
    else:
        merged: dict = {"services": {}}
        for f in files:
            for k, v in (yaml.safe_load((ROOT / f).read_text()).get("services") or {}).items():
                merged["services"].setdefault(k, {}).update(v)
        rendered[name] = merged

for name, who in (("postgres", "POSTGRES_PASSWORD"), ("monitoring", "GRAFANA_ADMIN_PASSWORD"), ("analytics", "ANALYTICS_DB_PASSWORD"), ("cluster", "VALKEY_PASSWORD")):
    if compose:
        r = run(compose + [a for f in COMBOS[name] for a in ("-f", f)] + ["config", "-q"], env={"COMPOSE_FILE": "", **{k: v for k, v in ENV.items() if k != who}})
        if r.returncode != 0 and who in r.stderr:
            ok(f"{name}: refuses to start without {who}")
        else:
            bad(f"{name}: a missing {who} must stop the stack")

print("structure")
full = {
    **rendered.get("cluster-monitoring", {}).get("services", {}),
    **(rendered.get("analytics") or rendered.get("full", {})).get("services", {}),
}
for svc, spec in full.items():
    image = spec.get("image", "")
    local = image.endswith(":local")
    if not local and (":" not in image or image.endswith(":latest")):
        bad(f"{svc}: image {image!r} is not pinned to a version")
    for p in spec.get("ports", []) or []:
        if isinstance(p, dict):
            host_ip, target = p.get("host_ip", ""), p.get("target")
        else:
            # Without docker compose the ports are still strings such as "127.0.0.1:${PORT:-3000}:3000".
            text = str(p)
            host_ip = (re.match(r"(\d+\.\d+\.\d+\.\d+):", text) or [None, ""])[1]
            tail = re.search(r":(\d+)(?:/\w+)?$", text)
            target = int(tail.group(1)) if tail else None
        if svc == "caddy" and target in (80, 443):
            continue
        if host_ip == "127.0.0.1":
            continue
        bad(f"{svc}: publishes {p} to the world; only Caddy may, and Grafana on 127.0.0.1")
    if svc.startswith("init"):
        if spec.get("restart") != "no":
            bad(f"{svc}: a one-shot job must have restart: 'no'")
        continue
    if spec.get("restart") != "unless-stopped":
        bad(f"{svc}: restart policy is {spec.get('restart')!r}, expected unless-stopped")
    if not spec.get("mem_limit"):
        bad(f"{svc}: no memory limit")
    for v in spec.get("volumes", []) or []:
        src = v.get("source", "") if isinstance(v, dict) else str(v).split(":")[0]
        if isinstance(v, dict) and v.get("type") == "tmpfs":
            continue
        inside = str(src).startswith(str(ROOT)) or str(src).startswith(".")
        system = str(src) in ("/", "/var/run/docker.sock")
        if not inside and not system:
            bad(f"{svc}: volume {src!r} is not a folder of this project (nothing may live only in a container)")
    wants_check = svc in ("postgres", "prometheus", "grafana", "alertmanager")
    if wants_check and "healthcheck" not in spec:
        bad(f"{svc}: no health check")
    # The Loki image is distroless: nothing can run inside it to ask, so a health check there is
    # unhealthy for ever (seen in CI), and a service that waits for it never starts.
    if svc == "loki" and "healthcheck" in spec:
        bad("loki: has a health check, but its image has no shell, wget or curl (the container would stay unhealthy)")
    for dep, how in (spec.get("depends_on") or {}).items() if isinstance(spec.get("depends_on"), dict) else []:
        if dep == "loki" and (how or {}).get("condition") != "service_started":
            bad(f"{svc}: depends on loki with condition {(how or {}).get('condition')!r}; loki has no health check, use service_started")
if full and not failures:
    ok(f"{len(full)} services: pinned images, ports, restart, memory limits, bind mounts, health checks")

df = (ROOT / "Dockerfile").read_text()
if df.count("HEALTHCHECK") >= 2:
    ok("Dockerfile: health checks for the server and for Caddy")
else:
    bad("Dockerfile: the server and the web image need a HEALTHCHECK each")
for needle in ("USER node", "ARG NODE_VERSION=", "ARG CADDY_VERSION="):
    ok(f"Dockerfile has {needle}") if needle in df else bad(f"Dockerfile lacks {needle}")
nvmrc = (ROOT / ".nvmrc").read_text().strip().lstrip("v")
node = re.search(r"ARG NODE_VERSION=(\S+)", df)
if node and node.group(1).split(".")[0] == nvmrc.split(".")[0]:
    ok(f"Dockerfile Node {node.group(1)} is on the same major as .nvmrc ({nvmrc})")
else:
    bad(f"Dockerfile Node version {node and node.group(1)} does not match .nvmrc ({nvmrc})")

print("caddy")


def caddy(binary: str) -> None:
    for site in (":80", "play.example.org"):
        r = run([binary, "validate", "--config", "deploy/Caddyfile", "--adapter", "caddyfile"], env={"SITE_ADDRESS": site})
        ok(f"Caddyfile valid for SITE_ADDRESS={site}") if r.returncode == 0 else bad(f"Caddyfile ({site}): {r.stderr.strip()[-200:]}")
    r = run([binary, "fmt", "--diff", "deploy/Caddyfile"])
    ok("Caddyfile is formatted") if r.returncode == 0 else bad("Caddyfile is not formatted (caddy fmt --overwrite deploy/Caddyfile)")
    r = run([binary, "validate", "--config", "deploy/web/Caddyfile", "--adapter", "caddyfile"])
    ok("web Caddyfile (the page alone) is valid") if r.returncode == 0 else bad(f"web Caddyfile: {r.stderr.strip()[-200:]}")
    r = run([binary, "fmt", "--diff", "deploy/web/Caddyfile"])
    ok("web Caddyfile is formatted") if r.returncode == 0 else bad("web Caddyfile is not formatted (caddy fmt --overwrite deploy/web/Caddyfile)")


tool("caddy validate", which("caddy"), caddy)

print("prometheus")


def prom(binary: str) -> None:
    for what, cmd in (
        ("config", ["check", "config", "deploy/prometheus/prometheus.yml"]),
        ("rules", ["check", "rules", "deploy/prometheus/rules/tetrizz.yml"]),
        ("rule tests", ["test", "rules", "deploy/prometheus/tests/tetrizz.test.yml"]),
        ("cluster config", ["check", "config", "deploy/prometheus/prometheus.cluster.yml"]),
        ("cluster rules", ["check", "rules", "deploy/prometheus/rules-cluster/tetrizz-cluster.yml"]),
        ("cluster rule tests", ["test", "rules", "deploy/prometheus/tests/cluster.test.yml"]),
    ):
        r = run([binary, *cmd])
        ok(f"promtool {what}") if r.returncode == 0 else bad(f"promtool {what}: {(r.stdout + r.stderr).strip()[-300:]}")


tool("promtool", which("promtool"), prom)

print("alertmanager")
rules_doc = yaml.safe_load((ROOT / "deploy/prometheus/rules/tetrizz.yml").read_text())
alert_names = {r["alert"] for g in rules_doc["groups"] for r in g["rules"] if "alert" in r}
prom_doc = yaml.safe_load((ROOT / "deploy/prometheus/prometheus.yml").read_text())
routes_doc = yaml.safe_load((ROOT / "deploy/alertmanager/routes.yml").read_text())

targets = [t for am in prom_doc.get("alerting", {}).get("alertmanagers", []) for sc in am.get("static_configs", []) for t in sc.get("targets", [])]
ok("prometheus.yml sends alerts to alertmanager:9093") if targets == ["alertmanager:9093"] else bad(f"prometheus.yml alerting targets are {targets}, expected ['alertmanager:9093']")
scraped = {j["job_name"] for j in prom_doc["scrape_configs"]}
for job in ("loki", "alloy", "alertmanager"):
    ok(f"prometheus.yml scrapes {job}") if job in scraped else bad(f"prometheus.yml does not scrape {job} (MonitoringComponentDown watches it)")
ok("Watchdog and MonitoringComponentDown rules exist") if {"Watchdog", "MonitoringComponentDown"} <= alert_names else bad("rules lack Watchdog or MonitoringComponentDown")

# Every alert name an inhibit rule or a route mentions must be a rule that exists.
mentioned: set[str] = set()
for rule in routes_doc.get("inhibit_rules", []):
    for m in rule.get("source_matchers", []) + rule.get("target_matchers", []):
        for name in re.findall(r"Tetrizz\w+|Host\w+|Watchdog", re.sub(r"^alertname=~?", "", m)):
            mentioned.add(name)
        alt = re.search(r"Tetrizz\(([^)]*)\)", m)
        if alt:
            mentioned.update("Tetrizz" + part for part in alt.group(1).split("|"))
            mentioned.discard("Tetrizz")
mentioned.discard("Tetrizz")
unknown = sorted(mentioned - alert_names)
ok(f"every alert named in routes.yml exists as a rule ({len(mentioned)})") if not unknown else bad(f"routes.yml names alerts that have no rule: {unknown}")
route_names = [r.get("receiver") for r in routes_doc["route"].get("routes", [])]
ok("routes.yml sends Watchdog to the heartbeat receiver only") if route_names[:1] == ["heartbeat"] and "continue" not in routes_doc["route"]["routes"][0] else bad("the first route must send Watchdog to heartbeat without continue")

am_cmd = " ".join(str(c) for c in (rendered.get("monitoring", {}).get("services", {}).get("alertmanager", {}).get("command") or []))
ok("alertmanager runs without clustering (--cluster.listen-address=)") if "--cluster.listen-address=" in am_cmd else bad("alertmanager must run with --cluster.listen-address= (one instance; clustering needs a private address)")


def entrypoint_render(extra: dict[str, str]) -> tuple[subprocess.CompletedProcess, Path]:
    out = Path(tempfile.mkdtemp(prefix="am-"))
    env = {"PATH": os.environ["PATH"], "ALERTMANAGER_RENDER_ONLY": "1", "ALERTMANAGER_RUN_DIR": str(out),
           "ALERTMANAGER_SOURCE_DIR": str(ROOT / "deploy/alertmanager"), **extra}
    return subprocess.run(["sh", str(ROOT / "deploy/alertmanager/entrypoint.sh")], cwd=ROOT, capture_output=True, text=True, env=env), out


SETTINGS = {
    "no integrations": {},
    "telegram": {"ALERT_TELEGRAM_BOT_TOKEN": "123456:ABC-secret", "ALERT_TELEGRAM_CHAT_ID": "-1001234567890"},
    "everything": {"ALERT_TELEGRAM_BOT_TOKEN": "123456:ABC-secret", "ALERT_TELEGRAM_CHAT_ID": "987654321",
                   "ALERT_DISCORD_WEBHOOK_URL": "https://discord.com/api/webhooks/1/secret-webhook", "ALERT_HEARTBEAT_URL": "https://hc-ping.com/secret-uuid"},
}
rendered_dirs: dict[str, Path] = {}
for label, settings in SETTINGS.items():
    r, out = entrypoint_render(settings)
    if r.returncode != 0:
        bad(f"alertmanager entrypoint ({label}): {r.stderr.strip()}")
        continue
    text = (out / "alertmanager.yml").read_text()
    leaked = [v for v in settings.values() if v in text and v.lstrip("-").isdigit() is False]
    ok(f"alertmanager configuration renders ({label}); no secret in the YAML") if not leaked else bad(f"alertmanager configuration ({label}) contains a secret: {leaked}")
    rendered_dirs[label] = out


def amtool(binary: str) -> None:
    for label, out in rendered_dirs.items():
        r = run([binary, "check-config", str(out / "alertmanager.yml")])
        ok(f"amtool check-config ({label})") if r.returncode == 0 else bad(f"amtool ({label}): {(r.stdout + r.stderr).strip()[-300:]}")
    cfg = str(rendered_dirs["everything"] / "alertmanager.yml") if "everything" in rendered_dirs else None
    if cfg is None:
        return
    for labels, want in (
        (["alertname=Watchdog", "severity=none"], "heartbeat"),
        (["alertname=TetrizzServerDown", "severity=critical"], "owner"),
        (["alertname=HostDiskLow", "severity=warning"], "owner"),
        (["alertname=SomethingNew"], "owner"),
    ):
        r = run([binary, "config", "routes", "test", f"--config.file={cfg}", *labels])
        got = r.stdout.strip()
        ok(f"route {' '.join(labels)} -> {want}") if r.returncode == 0 and got == want else bad(f"route {' '.join(labels)} went to {got!r}, expected {want!r}")


tool("amtool", which("amtool"), amtool)

for label, settings, message in (
    ("a token without a chat id", {"ALERT_TELEGRAM_BOT_TOKEN": "x"}, "ALERT_TELEGRAM_CHAT_ID"),
    ("a chat id that is not a number", {"ALERT_TELEGRAM_BOT_TOKEN": "x", "ALERT_TELEGRAM_CHAT_ID": "me"}, "must be a number"),
    ("a Discord address without https", {"ALERT_DISCORD_WEBHOOK_URL": "http://x"}, "https://"),
):
    r, _ = entrypoint_render(settings)
    ok(f"alertmanager entrypoint refuses {label}") if r.returncode != 0 and message in r.stderr else bad(f"alertmanager entrypoint accepted {label}: {r.stderr.strip()}")

print("loki and alloy")


def loki(binary: str) -> None:
    with tempfile.TemporaryDirectory():
        r = run([binary, "-verify-config", "-config.expand-env=true", "-config.file=deploy/loki/loki.yml"], env={"LOKI_RETENTION": "168h"})
    ok("loki -verify-config") if r.returncode == 0 else bad(f"loki: {(r.stdout + r.stderr).strip()[-300:]}")


def alloy(binary: str) -> None:
    r = run([binary, "validate", "deploy/alloy/config.alloy"])
    ok("alloy validate") if r.returncode == 0 else bad(f"alloy: {(r.stdout + r.stderr).strip()[-300:]}")


tool("loki -verify-config", which("loki", "loki-linux-amd64"), loki)
tool("alloy validate", which("alloy", "alloy-linux-amd64"), alloy)

print("analytics (business dashboards)")
overlay = yaml.safe_load((ROOT / "deploy/compose/compose.analytics.yaml").read_text())["services"]["grafana"]
mounts = {m.split(":")[1]: m.split(":")[0] for m in overlay["volumes"]}
prov = ROOT / "deploy/grafana/provisioning"
for target, source in mounts.items():
    if target.startswith("/etc/grafana/provisioning/"):
        # Mounted over a placeholder: a mount point cannot be made inside the read-only provisioning folder.
        placeholder = prov / target.removeprefix("/etc/grafana/provisioning/")
        ok(f"{target}: placeholder exists") if placeholder.is_file() else bad(f"{target}: no placeholder file at {placeholder.relative_to(ROOT)}")
        ok(f"{source}: exists") if (ROOT / source).is_file() else bad(f"{source}: missing")
ds = yaml.safe_load((ROOT / "deploy/grafana/analytics/datasources.yml").read_text())["datasources"][0]
(ok if ds["uid"] == "tetrizz-db" and ds["secureJsonData"]["password"] == "$ANALYTICS_DB_PASSWORD" else bad)("datasource: uid tetrizz-db, password from the environment, none in the file")
provider = yaml.safe_load((ROOT / "deploy/grafana/analytics/dashboards.yml").read_text())["providers"][0]
(ok if provider["options"]["path"] in mounts else bad)("dashboard provider reads the folder the overlay mounts")
seen: dict[str, str] = {}
for f in sorted((ROOT / "deploy/grafana").glob("**/dashboards/*.json")):
    d = json.loads(f.read_text())
    if d["uid"] in seen:
        bad(f"dashboard uid {d['uid']} used twice")
    seen[d["uid"]] = f.name
ok(f"{len(seen)} dashboards, unique uids")

print("shell scripts")


def shellcheck(binary: str) -> None:
    scripts = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "scripts").glob("*.sh")) + ["tests/harness/check_stack.sh"]
    r = run([binary, "-x", "-s", "bash", *scripts])
    ok(f"shellcheck: {len(scripts)} scripts clean") if r.returncode == 0 else bad(f"shellcheck:\n{r.stdout}")
    r = run([binary, "-s", "sh", "deploy/alertmanager/entrypoint.sh", "deploy/postgres/init-analytics.sh"])
    ok("shellcheck: alertmanager entrypoint and analytics role script (POSIX sh) clean") if r.returncode == 0 else bad(f"shellcheck (POSIX sh scripts):\n{r.stdout}")


tool("shellcheck", which("shellcheck"), shellcheck)

print("static hosts")

package = json.loads((ROOT / "package.json").read_text())
vite_out = re.search(r'const outDir = single \? "dist-single" : "(\w+)"', (ROOT / "apps/web/vite.config.ts").read_text())

vercel = json.loads((ROOT / "vercel.json").read_text())
for key, script in (("buildCommand", "build"),):
    if vercel.get(key) == f"npm run {script}" and script in package["scripts"]:
        ok(f"vercel.json {key} runs the root script {script!r}")
    else:
        bad(f"vercel.json {key} {vercel.get(key)!r} must be 'npm run {script}', a script of the root package.json")
if vercel.get("outputDirectory") == f"apps/web/{vite_out and vite_out.group(1)}":
    ok(f"vercel.json outputDirectory is where Vite writes the page ({vercel['outputDirectory']})")
else:
    bad(f"vercel.json outputDirectory {vercel.get('outputDirectory')!r} is not Vite's output folder")
if vercel.get("installCommand") == "npm ci":
    ok("vercel.json installs with npm ci (the lock file decides the versions)")
else:
    bad("vercel.json installCommand must be npm ci")
vercel_rules = {r["source"]: {h["key"]: h["value"] for h in r["headers"]} for r in vercel.get("headers", [])}
for source, headers in vercel_rules.items():
    if "immutable" in headers.get("Cache-Control", "") and not source.startswith("/assets/"):
        bad(f"vercel.json: {source} is marked immutable; only the hashed files in /assets may be")

cf: dict[str, dict[str, str]] = {}
current = None
for line in (ROOT / "deploy/cloudflare/_headers").read_text().splitlines():
    if not line.strip() or line.lstrip().startswith("#"):
        continue
    if not line.startswith((" ", "\t")):
        current = line.strip()
        cf[current] = {}
    elif current is not None:
        name, _, value = line.strip().partition(":")
        cf[current][name.strip()] = value.strip()
    else:
        bad(f"deploy/cloudflare/_headers: header line before any path: {line!r}")
for source, headers in cf.items():
    if "immutable" in headers.get("Cache-Control", "") and not source.startswith("/assets/"):
        bad(f"_headers: {source} is marked immutable; only the hashed files in /assets may be")
if all(v for h in cf.values() for v in h.values()) and cf:
    ok(f"deploy/cloudflare/_headers: {len(cf)} path rules, every header has a value")
else:
    bad("deploy/cloudflare/_headers: empty file or a header without a value")

caddy_text = (ROOT / "deploy/Caddyfile").read_text()
caddy_headers = dict(re.findall(r"^\t\t(X-Content-Type-Options|X-Frame-Options|Referrer-Policy) (\S+)$", caddy_text, re.M))
if caddy_headers and all(vercel_rules.get("/(.*)", {}).get(k) == v for k, v in caddy_headers.items()) and all(
    cf.get("/*", {}).get(k) == v for k, v in caddy_headers.items()
):
    ok("Vercel and Cloudflare send the same security headers as the Caddyfile")
else:
    bad("the security headers of vercel.json, _headers and the Caddyfile differ")

pages = yaml.safe_load((ROOT / ".github/workflows/pages.yml").read_text())

# Every action in every workflow and composite action is pinned to a full commit (its version is in a
# comment), so a moved tag cannot change what CI runs. A local `./` path is the repository itself.
def used_actions(doc: dict) -> list[str]:
    jobs = (doc.get("jobs") or {}).values()
    steps = [s for j in jobs for s in (j.get("steps") or [])] + list((doc.get("runs") or {}).get("steps") or [])
    return [s["uses"] for s in steps if "uses" in s] + [j["uses"] for j in jobs if "uses" in j]

pinned_files = sorted((ROOT / ".github/workflows").glob("*.yml")) + sorted((ROOT / ".github/actions").glob("*/action.yml"))
uses_by_file = {f.relative_to(ROOT).as_posix(): [u for u in used_actions(yaml.safe_load(f.read_text())) if not u.startswith("./")] for f in pinned_files}
floating = [f"{name}: {u}" for name, uses in uses_by_file.items() for u in uses if not re.search(r"@[0-9a-f]{40}$", u)]
total = sum(len(uses) for uses in uses_by_file.values())
ok(f"{total} actions in {len(pinned_files)} workflow and action files, each pinned to a full commit") if not floating else bad(f"not pinned to a commit: {floating}")
# The release workflow publishes the images only for a version tag whose commit passed CI, and the
# images it names are the Dockerfile's targets and the repository the chart pulls from.
release = yaml.safe_load((ROOT / ".github/workflows/release.yml").read_text())
release_on = release.get("on") or release.get(True) or {}
if set(release_on) == {"push", "workflow_dispatch"} and set(release_on["push"]) == {"tags"}:
    ok("release.yml starts on a version tag (or by hand), never on a branch or a pull request")
else:
    bad(f"release.yml triggers are {sorted(release_on)}; expected a tag push and workflow_dispatch only")
images_job = release["jobs"]["images"]
build = next(step for step in images_job["steps"] if step.get("uses", "").startswith("docker/build-push-action"))
login = next(step for step in images_job["steps"] if step.get("uses", "").startswith("docker/login-action"))
dockerfile_targets = set(re.findall(r"^FROM .* AS (\w+)$", (ROOT / "Dockerfile").read_text(), re.M))
published = set(images_job["strategy"]["matrix"]["image"])
problems = []
if images_job.get("needs") != "verify":
    problems.append("the images do not wait for `verify` (tag equals version, CI green)")
if not published <= dockerfile_targets or published != {"server", "web"}:
    problems.append(f"publishes {sorted(published)}; the Dockerfile has {sorted(dockerfile_targets)}; expected server and web")
if build["with"].get("sbom") is not True or build["with"].get("provenance") != "mode=max":
    problems.append("the build lacks sbom: true or provenance: mode=max")
if build["with"].get("platforms") != "linux/amd64,linux/arm64":
    problems.append("the build is not for amd64 and arm64")
if "PUBLISH" not in str(build["with"].get("push")) or "PUBLISH" not in str(login.get("if")):
    problems.append("pushing and logging in are not tied to the real (tag) run")
if images_job["permissions"] != {"contents": "read", "packages": "write"} or release["permissions"] != {"contents": "read"}:
    problems.append("permissions are more than contents: read at the top and packages: write for the images")
chart_repo = yaml.safe_load((ROOT / "deploy/helm/tetrizz/values.yaml").read_text())["image"]["repository"]
if not chart_repo.endswith("/tetrizz-server"):
    problems.append(f"the chart pulls {chart_repo}, but the release publishes tetrizz-server")
ok("release.yml: server and web, amd64 and arm64, SBOM and provenance, after the tag and CI checks, least permissions") if not problems else [bad(f"release.yml: {p}") for p in problems]
# The chart goes out as an OCI artifact after the images, signed and attested, and only on a real tag run.
chart_job = release["jobs"].get("chart", {})
chart_steps = chart_job.get("steps", [])
chart_text = " ".join(str(step.get("run", "")) for step in chart_steps)
chart_problems = []
if set(chart_job.get("needs", [])) != {"verify", "images"}:
    chart_problems.append("the chart does not wait for `verify` and `images` (a chart must not name an image that was not published)")
if chart_job.get("permissions") != {"contents": "read", "packages": "write", "id-token": "write", "attestations": "write"}:
    chart_problems.append("the chart job's permissions are not exactly contents read, packages, id-token and attestations write")
if "helm package" not in chart_text or '--version "$VERSION" --app-version "$VERSION"' not in chart_text:
    chart_problems.append("the chart is not packaged with the release's version and appVersion")
if "helm lint --strict" not in chart_text:
    chart_problems.append("the packaged chart is not linted with --strict")
for needle, what in (("helm push", "pushed"), ("cosign sign", "signed")):
    steps_with = [step for step in chart_steps if needle in str(step.get("run", ""))]
    if len(steps_with) != 1 or "PUBLISH" not in str(steps_with[0].get("if")):
        chart_problems.append(f"the chart is not {what} in exactly one step that only the real (tag) run takes")
sign_step = next((str(step.get("run", "")) for step in chart_steps if "cosign sign" in str(step.get("run", ""))), "")
if "@${{ steps.push.outputs.digest }}" not in sign_step or ":${{" in sign_step:
    chart_problems.append("the chart is signed by tag, not by the digest that helm push printed")
attest = next((step for step in chart_steps if str(step.get("uses", "")).startswith("actions/attest-build-provenance")), None)
if not attest or "PUBLISH" not in str(attest.get("if")) or "digest" not in str(attest["with"].get("subject-digest")) or attest["with"].get("push-to-registry") is not True:
    chart_problems.append("the chart's build provenance is not attested for the pushed digest")
if not any(str(step.get("uses", "")).startswith("sigstore/cosign-installer") for step in chart_steps):
    chart_problems.append("cosign is not installed from the pinned action")
ok("release.yml chart job: after the images, packaged with the release's version, pushed, signed by digest and attested on a tag run only") if not chart_problems else [bad(f"release.yml chart: {p}") for p in chart_problems]
setup_node = next(step for step in pages["jobs"]["build"]["steps"] if step.get("uses", "").startswith("actions/setup-node"))
if setup_node["with"].get("node-version-file") == ".nvmrc":
    ok("pages.yml uses the Node version of .nvmrc")
else:
    bad("pages.yml must take its Node version from .nvmrc")
upload = next(step for step in pages["jobs"]["build"]["steps"] if step.get("uses", "").startswith("actions/upload-pages-artifact"))
if upload["with"]["path"] == vercel.get("outputDirectory"):
    ok(f"pages.yml publishes {upload['with']['path']}, the same folder Vercel does")
else:
    bad("pages.yml publishes a different folder than the build writes")
deploy_job = pages["jobs"]["deploy"]
if deploy_job["permissions"] == {"pages": "write", "id-token": "write"} and deploy_job["environment"]["name"] == "github-pages":
    ok("pages.yml deploy job: pages and id-token write, environment github-pages")
else:
    bad("pages.yml deploy job needs permissions pages: write and id-token: write and the github-pages environment")
# The site is published only after the whole CI is green: pages.yml has no trigger of its own that a
# push or pull request fires, and ci.yml calls it as its last job, from main only, behind `ci-result`.
page_triggers = set(pages.get("on") or pages.get(True) or {})
ci_workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text())
gate_job = ci_workflow["jobs"].get("deploy-pages", {})
if (
    page_triggers == {"workflow_call", "workflow_dispatch"}
    and gate_job.get("uses") == "./.github/workflows/pages.yml"
    and gate_job.get("needs") == "ci-result"
    and "github.ref == 'refs/heads/main'" in str(gate_job.get("if"))
    and gate_job.get("permissions") == {"contents": "read", "pages": "write", "id-token": "write"}
    and "deploy-pages" not in ci_workflow["jobs"]["ci-result"]["needs"]
):
    ok("pages.yml: published only by ci.yml, from main, after ci-result is green (and by hand)")
else:
    bad("pages.yml must be run only by ci.yml's deploy-pages job (needs ci-result, main only) or by hand")
passed = (ROOT / ".github/workflows/pages.yml").read_text()
names = re.findall(r"TETRIZZ_[A-Z_]+", (ROOT / ".env.example").read_text())
missing = [n for n in dict.fromkeys(names) if f"{n}: ${{{{ vars.{n} }}}}" not in passed]
if not missing:
    ok(f"pages.yml passes all {len(set(names))} TETRIZZ_ settings of .env.example to the build")
else:
    bad(f"pages.yml does not pass {missing} to the build")

print()
if skipped:
    print(f"skipped: {', '.join(skipped)}")
if failures:
    print(f"{len(failures)} problem(s)")
    sys.exit(1)
print("all checks that ran passed")
