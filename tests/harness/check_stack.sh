#!/usr/bin/env bash
# Brings the VPS stack up for real, checks it, backs up, restores, and takes it down again.
# Needs Docker with the compose plugin and a free working copy: it refuses to run if .env, data/ or
# backups/ exist, and it leaves data/ and backups/ behind (files owned by the containers' users;
# remove them with sudo). Run by CI; also fine on a Linux machine.
#
#   tests/harness/check_stack.sh lite|postgres|monitoring|analytics|cluster
set -Eeuo pipefail
variant=${1:?usage: check_stack.sh lite|postgres|monitoring|analytics|cluster}
cd "$(dirname "$0")/../.."
for path in .env data backups; do
  [[ ! -e $path ]] || {
    echo "$path exists; this check needs a clean working copy" >&2
    exit 1
  }
done

case $variant in
  lite) files=compose.yaml ;;
  postgres) files=compose.yaml:deploy/compose/compose.postgres.yaml ;;
  monitoring) files=compose.yaml:deploy/compose/compose.monitoring.yaml ;;
  analytics) files=compose.yaml:deploy/compose/compose.postgres.yaml:deploy/compose/compose.monitoring.yaml:deploy/compose/compose.analytics.yaml ;;
  cluster) files=compose.yaml:deploy/compose/compose.postgres.yaml:deploy/compose/compose.cluster.yaml:deploy/compose/compose.monitoring.yaml:deploy/compose/compose.cluster.monitoring.yaml ;;
  *)
    echo "unknown variant: $variant" >&2
    exit 1
    ;;
esac
pw=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
cat >.env <<ENV
COMPOSE_FILE=$files
SITE_ADDRESS=:80
HTTP_PORT=18080
HTTPS_PORT=18443
GRAFANA_PORT=13000
POSTGRES_PASSWORD=$pw
GRAFANA_ADMIN_PASSWORD=$pw
ANALYTICS_DB_PASSWORD=$pw
VALKEY_PASSWORD=$pw
ALERT_HEARTBEAT_URL=http://heartbeat-sink:8080/ping
ENV
site=http://127.0.0.1:18080
fail() {
  echo "FAIL: $*" >&2
  exit 1
}
step() { printf '\n== %s\n' "$*"; }
cleanup() {
  status=$?
  if ((status != 0)); then
    echo "--- container state, health check output and the last log lines ---"
    docker compose ps --all || true
    for id in $(docker compose ps -q 2>/dev/null); do
      docker inspect -f '{{.Name}} health: {{json .State.Health}}' "$id" 2>/dev/null | cut -c1-700 || true
    done
    docker compose logs --tail=30 --no-log-prefix 2>&1 | cut -c1-300 || true
  fi
  docker rm -f heartbeat-sink cluster-player >/dev/null 2>&1 || true
  docker compose down -v --remove-orphans || true
  rm -f .env
  exit "$status"
}
trap cleanup EXIT

# check_body PATTERN MESSAGE CURL_ARGS...: fetches the whole answer first and looks in it afterwards.
# Never `curl | grep -q`: under pipefail that fails when grep stops reading early (curl exit 23, seen in
# CI on the page's index.html, which is bigger than a pipe buffer).
check_body() {
  local pattern=$1 message=$2 text
  shift 2
  text=$(curl -fsS "$@") || fail "$message (the request failed)"
  grep -qF -- "$pattern" <<<"$text" || fail "$message"
}
# count PATTERN TEXT: how many times the pattern occurs (0 is a fine answer).
count() { { grep -o -- "$1" <<<"$2" || true; } | wc -l; }
# inside URL: a GET made from inside a container that has wget (Prometheus's image), because
# the Loki image has no shell or wget to ask with.
inside() { docker compose exec -T prometheus wget -qO- "$1"; }

# shellcheck source=scripts/lib.sh
source scripts/lib.sh

step "build and start ($files)"
docker compose up -d --build
for service in $(docker compose config --services | grep -v '^init'); do
  wait_ready "$service" 300 || fail "$service did not become ready"
done

step "the front door"
check_body '"ok"' "/healthz" "$site/healthz"
check_body '"database":"ok"' "/readyz does not report the database as ok" "$site/readyz"
check_body '"url":"/"' "/config.json must point the page at its own address" "$site/config.json"
check_body '<title>' "the page is not served" "$site/"
[[ $(curl -s -o /dev/null -w '%{http_code}' "$site/metrics") == 404 ]] || fail "/metrics must not be reachable through Caddy"
[[ $(curl -s -o /dev/null -w '%{http_code}' -H 'Upgrade: websocket' -H 'Connection: Upgrade' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Origin: http://evil.example' "$site/ws") == 403 ]] ||
  fail "a socket from a foreign origin must be refused with 403"

step "scripts/healthcheck.sh"
bash scripts/healthcheck.sh

step "backup, then restore it"
bash scripts/backup.sh
file=$(find backups/daily -type f -name 'tetrizz-*' -print -quit)
[[ -s $file ]] || fail "no backup file"
bash scripts/restore.sh --yes "$file"
check_body '"database":"ok"' "the database is not ok after the restore" "$site/readyz"
bash scripts/healthcheck.sh

if [[ $variant == monitoring || $variant == analytics || $variant == cluster ]]; then
  step "Prometheus scrapes the server, the machine and the logging and alerting parts"
  targets=""
  for _ in $(seq 1 40); do
    targets=$(inside http://127.0.0.1:9090/api/v1/targets 2>/dev/null) || targets=""
    up=$(count '"health":"up"' "$targets")
    all=$(count '"health":"' "$targets")
    if ((all >= 6 && up == all)); then break; fi
    sleep 3
  done
  for job in tetrizz node prometheus loki alloy alertmanager; do
    grep -qF "\"job\":\"$job\"" <<<"$targets" || fail "no $job target: $targets"
  done
  ((up == all)) || fail "targets are not all up: $targets"
  grep -qF 'alertmanager:9093' <<<"$(inside http://127.0.0.1:9090/api/v1/alertmanagers)" || fail "Prometheus does not know Alertmanager"

  step "Loki is ready"
  for _ in $(seq 1 40); do
    [[ $(inside http://loki:3100/ready 2>/dev/null || true) == *ready* ]] && break
    sleep 3
  done
  [[ $(inside http://loki:3100/ready 2>/dev/null || true) == *ready* ]] || fail "Loki does not report ready"

  step "Grafana has the datasources and the three dashboards"
  g=http://127.0.0.1:13000
  auth="admin:$pw"
  check_body '"database"' "Grafana does not answer" -u "$auth" "$g/api/health"
  dashboards=3
  if [[ $variant == analytics ]]; then dashboards=5; fi
  [[ $(curl -fsS -u "$auth" "$g/api/search?type=dash-db" | grep -o '"uid":"tetrizz-' | wc -l) -eq $dashboards ]] || fail "the $dashboards dashboards are not provisioned"
  check_body '"status":"OK"' "Prometheus datasource" -u "$auth" "$g/api/datasources/uid/prometheus/health"
  check_body '"status":"OK"' "Loki datasource" -u "$auth" "$g/api/datasources/uid/loki/health"

  step "Alloy ships the logs to Loki"
  for _ in $(seq 1 40); do
    [[ $(inside http://loki:3100/loki/api/v1/label/service/values 2>/dev/null || true) == *'"server"'* ]] && break
    sleep 3
  done
  [[ $(inside http://loki:3100/loki/api/v1/label/service/values 2>/dev/null || true) == *'"server"'* ]] || fail "no logs of the server in Loki"

  step "Grafana's dashboards can query the server's metrics"
  q=$(curl -fsS -u "$auth" "$g/api/datasources/proxy/uid/prometheus/api/v1/query?query=tetrizz_db_up")
  grep -qF '"value"' <<<"$q" || fail "tetrizz_db_up has no value: $q"

  step "the Watchdog alert travels Prometheus -> Alertmanager -> the heartbeat address"
  # The first name of the list, taken after the command has finished: `| head -n 1` would end the pipe early (SIGPIPE under pipefail).
  net=$(docker network ls --filter label=com.docker.compose.project=tetrizz --format '{{.Name}}')
  net=${net%%$'\n'*}
  [[ -n $net ]] || fail "no compose network"
  # A sink that reads the whole request. (A busybox `nc -l` loop answered, closed and cut the body off
  # after the headers, so the check never saw the Watchdog even though Alertmanager logged success.)
  # Node is already in the server image that was just built, so nothing else is pulled.
  docker run -d --name heartbeat-sink --network "$net" --entrypoint node tetrizz-server:local -e '
    const http = require("http"), fs = require("fs");
    http.createServer((q, s) => {
      let b = "";
      q.on("data", (c) => { b += c; });
      q.on("end", () => { fs.appendFileSync("/tmp/hits", q.method + " " + q.url + "\n" + b + "\n"); s.end("ok"); });
    }).listen(8080);' >/dev/null
  hits=""
  for _ in $(seq 1 60); do
    hits=$(docker exec heartbeat-sink cat /tmp/hits 2>/dev/null || true)
    grep -qF 'Watchdog' <<<"$hits" && break
    sleep 3
  done
  grep -qF 'POST /ping' <<<"$hits" || fail "the heartbeat address got no POST (alerts do not reach Alertmanager's webhook): $hits"
  grep -qF 'Watchdog' <<<"$hits" || fail "the heartbeat request is not the Watchdog alert: $hits"
  failed=$(inside http://alertmanager:9093/metrics 2>/dev/null | grep -F 'alertmanager_notifications_failed_total{integration="webhook"' | awk '{n += $NF} END {print n + 0}' || true)
  echo "webhook deliveries failed so far: ${failed:-?} (the first tries fail while the sink starts)"
fi

if [[ $variant == analytics ]]; then
  step "Grafana reads PostgreSQL through the read-only role"
  check_body '"status":"OK"' "the TetriZZ DB datasource does not connect" -u "$auth" "$g/api/datasources/uid/tetrizz-db/health"
  query() { curl -sS -u "$auth" -H 'Content-Type: application/json' -d "$1" "$g/api/ds/query"; }
  write='{"queries":[{"refId":"A","datasource":{"uid":"tetrizz-db"},"rawQuery":true,"editorMode":"code","format":"table","rawSql":"DELETE FROM players"}],"from":"now-1h","to":"now"}'
  res=$(query "$write" || true)
  grep -qiE 'permission denied|read-only' <<<"$res" || fail "the dashboards' database role was not refused a DELETE: $res"
  # Every panel of both dashboards, run by Grafana itself (its macros, its role, its connection).
  python3 - "$g" "$auth" <<'PY' || fail "a business dashboard panel does not run"
import base64, glob, json, sys, urllib.request
base, auth = sys.argv[1], sys.argv[2]
head = {"Content-Type": "application/json", "Authorization": "Basic " + base64.b64encode(auth.encode()).decode()}
bad = ran = 0
for path in sorted(glob.glob("deploy/grafana/analytics/dashboards/*.json")):
    for panel in json.load(open(path))["panels"]:
        for t in panel["targets"]:
            sql = t["rawSql"].replace("${player:sqlstring}", "'nobody'")
            body = {"queries": [{**t, "rawSql": sql, "datasource": {"uid": "tetrizz-db"}}], "from": "now-30d", "to": "now"}
            req = urllib.request.Request(base + "/api/ds/query", json.dumps(body).encode(), head)
            try:
                res = json.load(urllib.request.urlopen(req))
            except urllib.error.HTTPError as e:
                res = json.load(e)
            err = res.get("results", {}).get(t["refId"], {}).get("error") or res.get("message")
            ran += 1
            if err:
                bad += 1
                print(f"FAIL {path} / {panel['title']}: {err}")
print(f"{ran} queries run through Grafana, {bad} failed")
sys.exit(1 if bad or ran == 0 else 0)
PY
fi

if [[ $variant == cluster ]]; then
  # prom_number QUERY (URL-encoded): the value of an instant query with one result, 0 without one.
  prom_number() {
    local res value
    res=$(inside "http://127.0.0.1:9090/api/v1/query?query=$1" 2>/dev/null || true)
    value=$(grep -o '"[0-9]*"\]' <<<"$res" | tr -cd '0-9' || true)
    printf '%s' "${value:-0}"
  }

  step "Prometheus scrapes each of the three servers"
  # count(up{job="tetrizz"} == 1)
  for _ in $(seq 1 30); do
    (($(prom_number 'count(up%7Bjob%3D%22tetrizz%22%7D%3D%3D1)') == 3)) && break
    sleep 3
  done
  (($(prom_number 'count(up%7Bjob%3D%22tetrizz%22%7D%3D%3D1)') == 3)) || fail "not three tetrizz targets up"

  # A player's view through Caddy (check_cluster.mjs), run in the server image for its "ws" package.
  step "players share a room across the servers"
  docker run -d --name cluster-player --network host \
    -v "$PWD/tests/harness/check_cluster.mjs:/app/check_cluster.mjs:ro" \
    --entrypoint node tetrizz-server:local /app/check_cluster.mjs "$site" 2 >/dev/null
  # await_line TEXT: until the player check has printed that line.
  await_line() {
    local out
    for _ in $(seq 1 120); do
      out=$(docker logs cluster-player 2>&1)
      grep -qxF -- "$1" <<<"$out" && return 0
      [[ $(docker inspect -f '{{.State.Running}}' cluster-player) == true ]] || break
      sleep 1
    done
    docker logs cluster-player >&2
    fail "the player check did not get to: $1"
  }
  # The server that runs the room is the one that says it holds one.
  room_owner() {
    local id
    for id in $(docker compose ps -q server); do
      if docker exec "$id" node -e 'fetch("http://127.0.0.1:8787/metrics").then(async (r) => process.exit(/^tetrizz_backplane_rooms_held 1$/m.test(await r.text()) ? 0 : 1))'; then
        printf '%s' "$id"
        return 0
      fi
    done
    return 1
  }
  await_line 'HOLDING 1'

  step "the connections were shared out"
  # count(tetrizz_connections_accepted_total > 0)
  for _ in $(seq 1 30); do
    (($(prom_number 'count(tetrizz_connections_accepted_total%3E0)') >= 2)) && break
    sleep 3
  done
  (($(prom_number 'count(tetrizz_connections_accepted_total%3E0)') >= 2)) || fail "all connections went to one server"

  step "the room survives the server that runs it being stopped"
  owner=$(room_owner) || fail "no server holds the room"
  docker stop "$owner" >/dev/null
  await_line 'HOLDING 2'
  docker start "$owner" >/dev/null
  wait_ready server 120 || fail "the stopped server did not come back"

  step "the room survives the server that runs it being killed"
  owner=$(room_owner) || fail "no server holds the room"
  docker kill "$owner" >/dev/null
  await_line 'DONE'
  docker logs cluster-player
  docker compose up -d server
  wait_ready server 120 || fail "the killed server did not come back"
fi

step "all good ($variant)"
