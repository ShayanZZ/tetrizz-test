#!/usr/bin/env bash
# The Helm chart on a real cluster (kind): install, a rolling update, a rollback and a killed pod with a
# player connected, then a backup to an S3-compatible store and a restore into a second installation.
# The job `kubernetes` of .github/workflows/ci.yml runs it; it also runs on a machine with Docker:
#
#   KIND_NODE_IMAGE=kindest/node:v1.34.11@sha256:... tests/kind/run.sh
#
# It needs on PATH: docker, kind (KIND_VERSION in versions.env), kubectl (a version near the node image),
# helm 4, node, curl, openssl, envsubst, sudo (one line into /etc/hosts). It builds the two images from the
# Dockerfile unless tetrizz-server:kind1 and tetrizz-web:kind1 already exist (CI builds them with a cache).
# Set KEEP_CLUSTER=1 to leave the cluster standing, and run `tests/kind/run.sh diagnose` to print the
# state of a cluster that is standing. Exit code 0 = everything passed.
#
# What is asserted:
#   1. the chart installs with the restricted Pod Security profile enforced on its namespace;
#   2. the page and the server answer through the ingress, /metrics and /readyz are not exposed;
#   3. the server pods are spread over several nodes, and `helm test` passes;
#   4. two players share a room that is held by one pod, and the room is listed by any pod;
#   5. a rolling update (new image) with a player connected: no failed request, the room and the host
#      role are kept, the player was dropped at least once and came back;
#   6. the same for a rollback;
#   7. killing the pod that holds the room: the room is taken over and the players come back;
#   8. a backup of PostgreSQL reaches the object store, and a second installation made from it by the
#      chart's `database.cnpg.recovery` has the data.
set -Eeuo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
KIND_DIR=tests/kind
# shellcheck source=tests/kind/versions.env
source "$KIND_DIR/versions.env"

CLUSTER=${KIND_CLUSTER_NAME:-tetrizz}
HOST=tetrizz.kind.test
SITE=http://$HOST:8080
RELEASE=tetrizz
NS=tetrizz
RESTORE_RELEASE=tetrizz-restore
RESTORE_NS=tetrizz-restore
TAG_A=kind1
TAG_B=kind2
WORK=$(mktemp -d)
export KUBECONFIG=$WORK/kubeconfig
ACCESS_KEY="GK$(openssl rand -hex 16)"
SECRET_KEY=$(openssl rand -hex 32)
MONITOR_PID=

step() { printf '\n==> %s\n' "$*"; }
fail() {
  printf 'FAIL: %s\n' "$*" >&2
  exit 1
}

# retry N COMMAND...: for the few things that race a controller that has only just started.
retry() {
  local n=$1 i
  shift
  for ((i = 1; i <= n; i++)); do
    "$@" && return 0
    echo "  attempt $i of $n failed: $*" >&2
    sleep 10
  done
  return 1
}

# fetch_pinned URL SHA256 FILE
fetch_pinned() {
  curl -fsSL --retry 3 -o "$3" "$1"
  echo "$2  $3" | sha256sum -c - >/dev/null || fail "the checksum of $1 is not the one in versions.env"
}

diagnose() {
  echo
  echo "==================== state of the cluster ===================="
  kubectl get nodes -o wide || true
  kubectl get pods -A -o wide || true
  kubectl get events -A --sort-by=.lastTimestamp | tail -60 || true
  kubectl get clusters.postgresql.cnpg.io,backups.postgresql.cnpg.io,scheduledbackups.postgresql.cnpg.io,objectstores.barmancloud.cnpg.io -A || true
  local ns pod previous
  for ns in "$NS" "$RESTORE_NS"; do
    kubectl -n "$ns" describe pods 2>/dev/null | tail -150 || true
    for pod in $(kubectl -n "$ns" get pods -o name 2>/dev/null); do
      echo "---------- logs of $ns/$pod"
      kubectl -n "$ns" logs "$pod" --all-containers --tail=60 2>&1 || true
      # A container that was restarted: why the earlier run ended is in these, not in the logs above.
      previous=$(kubectl -n "$ns" logs "$pod" --previous --all-containers --tail=30 2>/dev/null || true)
      [[ -z $previous ]] || printf -- '---------- logs of %s/%s before its last restart\n%s\n' "$ns" "$pod" "$previous"
    done
  done
  for pod in $(kubectl -n cnpg-system get pods -o name 2>/dev/null); do
    echo "---------- logs of cnpg-system/$pod"
    kubectl -n cnpg-system logs "$pod" --all-containers --tail=80 2>&1 || true
  done
  echo "---------- logs of garage"
  kubectl -n garage logs deploy/garage --tail=60 2>&1 || true
  docker logs probe 2>&1 | tail -40 || true
}

cleanup() {
  local status=$?
  [[ -n $MONITOR_PID ]] && kill "$MONITOR_PID" 2>/dev/null || true
  if ((status != 0)); then diagnose; fi
  docker rm -f probe >/dev/null 2>&1 || true
  if [[ ${KEEP_CLUSTER:-} != 1 ]]; then kind delete cluster --name "$CLUSTER" >/dev/null 2>&1 || true; fi
  exit "$status"
}

if [[ ${1:-} == diagnose ]]; then
  kind export kubeconfig --name "$CLUSTER" --kubeconfig "$KUBECONFIG"
  diagnose
  exit 0
fi
trap cleanup EXIT

site_curl() { curl -sS --max-time 5 "$@"; }

# ---------------------------------------------------------------------------------------------------
step "the machine"
grep -q "$HOST" /etc/hosts || echo "127.0.0.1 $HOST" | sudo -n tee -a /etc/hosts >/dev/null ||
  fail "add '127.0.0.1 $HOST' to /etc/hosts"
: "${KIND_NODE_IMAGE:?set KIND_NODE_IMAGE, for example kindest/node:v1.34.11@sha256:...}"

step "images"
for target in server web; do
  docker image inspect "tetrizz-$target:$TAG_A" >/dev/null 2>&1 || docker build --target "$target" -t "tetrizz-$target:$TAG_A" .
  # The update test needs a new tag; the content may be the same, the pods are replaced all the same.
  docker tag "tetrizz-$target:$TAG_A" "tetrizz-$target:$TAG_B"
done

step "kind $KIND_VERSION, node image $KIND_NODE_IMAGE"
kind delete cluster --name "$CLUSTER" >/dev/null 2>&1 || true
kind create cluster --name "$CLUSTER" --image "$KIND_NODE_IMAGE" --config "$KIND_DIR/kind-config.yaml" --wait 180s
kubectl get nodes
for target in server web; do
  kind load docker-image --name "$CLUSTER" "tetrizz-$target:$TAG_A" "tetrizz-$target:$TAG_B"
done

# ---------------------------------------------------------------------------------------------------
step "cert-manager $CERT_MANAGER_VERSION"
fetch_pinned "https://github.com/cert-manager/cert-manager/releases/download/v$CERT_MANAGER_VERSION/cert-manager.yaml" \
  "$CERT_MANAGER_SHA256" "$WORK/cert-manager.yaml"
kubectl apply --server-side -f "$WORK/cert-manager.yaml" >/dev/null
for d in cert-manager cert-manager-cainjector cert-manager-webhook; do
  kubectl -n cert-manager rollout status "deploy/$d" --timeout=300s
done

step "CloudNativePG $CNPG_VERSION"
fetch_pinned "https://github.com/cloudnative-pg/cloudnative-pg/releases/download/v$CNPG_VERSION/cnpg-$CNPG_VERSION.yaml" \
  "$CNPG_SHA256" "$WORK/cnpg.yaml"
kubectl apply --server-side -f "$WORK/cnpg.yaml" >/dev/null
kubectl -n cnpg-system rollout status deploy/cnpg-controller-manager --timeout=300s

step "Barman Cloud plugin $BARMAN_PLUGIN_VERSION"
fetch_pinned "https://github.com/cloudnative-pg/plugin-barman-cloud/releases/download/v$BARMAN_PLUGIN_VERSION/manifest.yaml" \
  "$BARMAN_PLUGIN_SHA256" "$WORK/barman.yaml"
kubectl apply --server-side -f "$WORK/barman.yaml" >/dev/null
kubectl -n cnpg-system rollout status deploy/barman-cloud --timeout=300s

step "Traefik chart $TRAEFIK_CHART_VERSION"
helm repo add traefik https://traefik.github.io/charts --force-update >/dev/null
helm upgrade --install traefik traefik/traefik --version "$TRAEFIK_CHART_VERSION" --namespace traefik --create-namespace \
  --set service.spec.type=NodePort --set ports.web.nodePort=30080 --set deployment.replicas=1 --wait --timeout 5m

step "Garage ($GARAGE_IMAGE) as the object store"
kubectl create namespace garage >/dev/null
kubectl -n garage create configmap garage-config --from-file=garage.toml=deploy/garage/garage.toml >/dev/null
kubectl -n garage create secret generic garage-env \
  --from-literal=GARAGE_RPC_SECRET="$(openssl rand -hex 32)" \
  --from-literal=GARAGE_ADMIN_TOKEN="$(openssl rand -base64 32)" \
  --from-literal=GARAGE_DEFAULT_BUCKET=tetrizz-backups \
  --from-literal=GARAGE_DEFAULT_ACCESS_KEY="$ACCESS_KEY" \
  --from-literal=GARAGE_DEFAULT_SECRET_KEY="$SECRET_KEY" >/dev/null
# shellcheck disable=SC2016  # envsubst wants the literal ${GARAGE_IMAGE}
GARAGE_IMAGE=$GARAGE_IMAGE envsubst '${GARAGE_IMAGE}' <"$KIND_DIR/garage.yaml" | kubectl apply -f - >/dev/null
kubectl -n garage rollout status deploy/garage --timeout=180s

# ---------------------------------------------------------------------------------------------------
# prepare_namespace NAMESPACE: the namespace with the restricted profile enforced and the Secrets the values name.
prepare_namespace() {
  kubectl create namespace "$1" >/dev/null
  kubectl label namespace "$1" pod-security.kubernetes.io/enforce=restricted pod-security.kubernetes.io/enforce-version=latest >/dev/null
  kubectl -n "$1" create secret generic tetrizz-backup-s3 \
    --from-literal=ACCESS_KEY_ID="$ACCESS_KEY" --from-literal=ACCESS_SECRET_KEY="$SECRET_KEY" --from-literal=AWS_REGION=garage >/dev/null
  kubectl -n "$1" create secret generic tetrizz-valkey-auth --from-literal=password="$(openssl rand -hex 16)" >/dev/null
}

# install TAG: the chart as tests/kind/values.yaml has it, with this image tag.
install() {
  helm upgrade --install "$RELEASE" deploy/helm/tetrizz --namespace "$NS" -f "$KIND_DIR/values.yaml" \
    --set "image.tag=$1" --set "web.image.tag=$1" --wait --timeout 10m
}

server_pods() { kubectl -n "$NS" get pods -l "app.kubernetes.io/instance=$RELEASE,app.kubernetes.io/component=server" -o name; }

# rooms_held: "POD COUNT" for every server pod that is not being deleted, COUNT being the number of rooms
# the pod holds (its metrics say so, the same signal the Compose stack's check uses), "?" when it did not answer.
rooms_held() {
  local pod count
  for pod in $(kubectl -n "$NS" get pods -l "app.kubernetes.io/instance=$RELEASE,app.kubernetes.io/component=server" \
    -o go-template='{{range .items}}{{if not .metadata.deletionTimestamp}}{{.metadata.name}}{{"\n"}}{{end}}{{end}}'); do
    count=$(timeout 30 kubectl -n "$NS" exec "$pod" -c server -- node -e 'fetch("http://127.0.0.1:8787/metrics").then(async (r) => console.log(/^tetrizz_backplane_rooms_held (\d+)$/m.exec(await r.text())?.[1] ?? "?"))' 2>/dev/null) || count="?"
    echo "$pod $count"
  done
}

# room_owner: the pod that holds exactly one room (call it when the room of the step is the only one).
room_owner() {
  local pod
  pod=$(rooms_held | awk '$2 == 1 { print $1; exit }')
  [[ -n $pod ]] || return 1
  printf 'pod/%s' "$pod"
}

# wait_no_rooms: the rooms of the earlier steps stay in their pods for the seat grace period (30 s) after the
# players left, and a rollout hands them over to other pods, so one pod can hold two. Wait until no pod holds
# any, so that the room of the next step is the only one.
wait_no_rooms() {
  local i held
  for i in $(seq 1 60); do
    held=$(rooms_held)
    if ! grep -qE ' ([1-9][0-9]*|\?)$' <<<"$held"; then
      echo "  no pod holds a room (after $((i * 3 - 3)) s)"
      return 0
    fi
    sleep 3
  done
  echo "$held" >&2
  fail "rooms of the earlier steps are still held after three minutes"
}

step "install the chart ($NS, restricted profile enforced)"
prepare_namespace "$NS"
retry 3 install "$TAG_A"
kubectl -n "$NS" get pods -o wide
kubectl -n "$NS" wait "clusters.postgresql.cnpg.io/$RELEASE-postgres" --for=condition=Ready --timeout=300s

step "the server pods started without a restart"
# PostgreSQL is not up when the server pods start. The server waits for it (DB_CONNECT_TIMEOUT_SECONDS) instead of
# exiting, and the start-up probe allows for the wait, so no container may have been restarted. (Before Phase 8g-8c
# every pod showed RESTARTS 3 here.)
restarts=$(kubectl -n "$NS" get pods -l "app.kubernetes.io/instance=$RELEASE,app.kubernetes.io/component=server" \
  -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.status.containerStatuses[?(@.name=="server")].restartCount}{"\n"}{end}')
printf '%s\n' "$restarts" | sed 's/^/  /'
total=$(awk '{ n += $2 } END { print n + 0 }' <<<"$restarts")
[[ -n $restarts ]] || fail "no server pod to count restarts of"
((total == 0)) || fail "the server containers were restarted $total times while PostgreSQL started: the wait for the database did not cover it (the logs before the last restart are printed below)"

step "the page and the server through the ingress"
body=$(retry 6 site_curl -f "$SITE/healthz") || fail "/healthz does not answer through the ingress"
[[ $body == *'"status":"ok"'* ]] || fail "/healthz did not reach the server: $body"
page=$(site_curl -f "$SITE/")
grep -qi tetrizz <<<"$page" || fail "the page is not served at /"
metrics=$(site_curl "$SITE/metrics" || true)
if grep -q '^tetrizz_' <<<"$metrics"; then fail "/metrics is exposed through the ingress"; fi
readyz=$(site_curl "$SITE/readyz" || true)
if grep -q '"status"' <<<"$readyz"; then fail "/readyz is exposed through the ingress"; fi
echo "  /healthz and / answer, /metrics and /readyz are not exposed"

step "the server pods are spread over nodes, and helm test"
nodes=$(kubectl -n "$NS" get pods -l "app.kubernetes.io/instance=$RELEASE,app.kubernetes.io/component=server" -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort -u | wc -l)
echo "  the server runs on $nodes nodes"
((nodes >= 2)) || fail "the three server pods are on one node"
helm test "$RELEASE" --namespace "$NS" --timeout 3m

# ---------------------------------------------------------------------------------------------------
# probe_start ROOM / probe_stop: the player of tests/kind/rollout-probe.mjs, in the server image.
probe_start() {
  docker rm -f probe >/dev/null 2>&1 || true
  docker run -d --name probe --network host -e CLUSTER_ROOM="$1" \
    -v "$PWD/$KIND_DIR/rollout-probe.mjs:/app/rollout-probe.mjs:ro" \
    --entrypoint node "tetrizz-server:$TAG_A" /app/rollout-probe.mjs "$SITE" >/dev/null
  local i
  for i in $(seq 1 60); do
    grep -qx READY <<<"$(docker logs probe 2>&1)" && return 0
    [[ $(docker inspect -f '{{.State.Running}}' probe) == true ]] || break
    sleep 1
  done
  docker logs probe >&2
  fail "the players did not get into room $1"
}

# probe_stop MIN_RECONNECTS: asks the probe to finish and checks what it says.
probe_stop() {
  docker stop -t 150 probe >/dev/null
  local code out line reconnects
  code=$(docker inspect -f '{{.State.ExitCode}}' probe)
  out=$(docker logs probe 2>&1)
  while IFS= read -r line; do printf '  | %s\n' "$line"; done <<<"$out"
  [[ $code == 0 ]] || fail "the players' check failed (exit code $code)"
  reconnects=$(sed -n 's/^DONE reconnects=\([0-9]*\) .*/\1/p' <<<"$out")
  [[ -n $reconnects ]] || fail "the players' check did not say DONE"
  ((reconnects >= $1)) || fail "the players were dropped $reconnects times; at least $1 was expected, so the test did not exercise what it should"
}

# monitor_start / monitor_stop: the page and /healthz asked every 0.2 s; none may fail.
monitor_start() {
  : >"$WORK/monitor.log"
  (
    while :; do
      for path in /healthz /; do
        echo "$path $(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$SITE$path" || true)" >>"$WORK/monitor.log"
      done
      sleep 0.2
    done
  ) &
  MONITOR_PID=$!
}
monitor_stop() {
  kill "$MONITOR_PID" 2>/dev/null || true
  wait "$MONITOR_PID" 2>/dev/null || true
  MONITOR_PID=
  local total failed
  total=$(wc -l <"$WORK/monitor.log")
  failed=$(grep -vc ' 200$' "$WORK/monitor.log" || true)
  echo "  $total requests to the page and /healthz during the change, $failed failed"
  ((total >= 20)) || fail "only $total requests were made during the change"
  if ((failed > 0)); then
    grep -v ' 200$' "$WORK/monitor.log" | sort | uniq -c >&2
    fail "$failed requests failed during the change"
  fi
}

step "two players share a room, held by one pod"
probe_start SHARED
owner=$(room_owner) || { rooms_held >&2; fail "no server pod says it holds the room"; }
echo "  the room is held by $owner"
probe_stop 0

# The revision of the installation that works (an install that had to be retried has more than one).
first_revision=$(helm list --namespace "$NS" --filter "^$RELEASE\$" -o json | python3 -c 'import json, sys; print(json.load(sys.stdin)[0]["revision"])')

step "rolling update to $TAG_B with a player connected"
probe_start ROLLOUT
monitor_start
install "$TAG_B"
sleep 15
monitor_stop
probe_stop 1
helm history "$RELEASE" --namespace "$NS"

step "rollback to $TAG_A with a player connected"
probe_start ROLLBACK
monitor_start
helm rollback "$RELEASE" "$first_revision" --namespace "$NS" --wait --timeout 10m
sleep 15
monitor_stop
probe_stop 1

step "the pod that holds the room is killed"
wait_no_rooms
probe_start KILL
owner=$(room_owner) || { rooms_held >&2; fail "no server pod says it holds the room"; }
echo "  killing $owner"
kubectl -n "$NS" delete "$owner" --grace-period=0 --force --wait=false
# Another pod says it holds the room within two minutes: the room was taken over, not lost. (Whether the
# players' own connections were dropped depends on which pods they were on, so that is only reported.)
new_owner=
for _ in $(seq 1 60); do
  new_owner=$(room_owner || true)
  [[ -n $new_owner && $new_owner != "$owner" ]] && break
  new_owner=
  sleep 2
done
[[ -n $new_owner ]] || fail "no other pod took over the room of $owner"
echo "  the room is now held by $new_owner"
sleep 5
probe_stop 0
kubectl -n "$NS" rollout status "deploy/$RELEASE-server" --timeout=300s

# ---------------------------------------------------------------------------------------------------
primary_of() { kubectl -n "$1" get pods -l "cnpg.io/cluster=$2,cnpg.io/instanceRole=primary" -o jsonpath='{.items[0].metadata.name}'; }
psql_in() { kubectl -n "$1" exec "$(primary_of "$1" "$2")" -c postgres -- psql -U postgres -d tetrizz -tAc "$3"; }

step "a backup reaches the object store"
# The first backup is the one the chart asks for (`immediate`): it must exist and complete.
for _ in $(seq 1 30); do
  [[ -n $(kubectl -n "$NS" get backups.postgresql.cnpg.io -o name) ]] && break
  sleep 5
done
kubectl -n "$NS" wait --for=jsonpath='{.status.phase}'=completed backups.postgresql.cnpg.io --all --timeout=300s
psql_in "$NS" "$RELEASE-postgres" "create table kind_marker (v text); insert into kind_marker values ('before the backup');" >/dev/null
cat <<EOF | kubectl apply -f -
apiVersion: postgresql.cnpg.io/v1
kind: Backup
metadata:
  name: kind-manual
  namespace: $NS
spec:
  method: plugin
  cluster:
    name: $RELEASE-postgres
  pluginConfiguration:
    name: barman-cloud.cloudnative-pg.io
EOF
kubectl -n "$NS" wait --for=jsonpath='{.status.phase}'=completed backups.postgresql.cnpg.io/kind-manual --timeout=300s
# The restore reads the WAL files too: make sure the last one is archived.
psql_in "$NS" "$RELEASE-postgres" "select pg_switch_wal();" >/dev/null
sleep 20
kubectl -n "$NS" get backups.postgresql.cnpg.io

step "a second installation is made from the backup ($RESTORE_NS)"
prepare_namespace "$RESTORE_NS"
helm upgrade --install "$RESTORE_RELEASE" deploy/helm/tetrizz --namespace "$RESTORE_NS" \
  -f "$KIND_DIR/values.yaml" -f "$KIND_DIR/values-restore.yaml" \
  --set "database.cnpg.recovery.serverName=$RELEASE-postgres" \
  --set "image.tag=$TAG_A" --set "web.image.tag=$TAG_A" --wait --timeout 15m
kubectl -n "$RESTORE_NS" wait "clusters.postgresql.cnpg.io/$RESTORE_RELEASE-postgres" --for=condition=Ready --timeout=300s
marker=$(psql_in "$RESTORE_NS" "$RESTORE_RELEASE-postgres" "select v from kind_marker;")
[[ $marker == "before the backup" ]] || fail "the restored database does not have the row: '$marker'"
echo "  the restored database has the row that was written before the backup"
helm test "$RESTORE_RELEASE" --namespace "$RESTORE_NS" --timeout 3m

step "all good (Kubernetes $KIND_NODE_IMAGE)"
