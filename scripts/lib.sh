# Shared by backup.sh, restore.sh and healthcheck.sh (sourced, not run).
# shellcheck shell=bash

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() {
  log "ERROR: $*" >&2
  exit 1
}

# setting NAME DEFAULT: the environment wins, then the last NAME=value line of .env, then DEFAULT.
setting() {
  local name=$1 default=$2 value=${!1-}
  if [[ -z $value && -f .env ]]; then
    value=$(grep -E "^${name}=" .env | tail -n 1 | cut -d= -f2- || true)
    value=${value%%[[:space:]]#*}
    value=${value%\"}
    value=${value#\"}
    value=${value%\'}
    value=${value#\'}
  fi
  printf '%s' "${value:-$default}"
}

# Which database the stack uses: postgres when deploy/compose/compose.postgres.yaml is part of it, otherwise sqlite.
# The list of services is read whole before it is searched. `docker compose config | grep -q` would
# not do: grep stops at the first match, docker then dies of SIGPIPE when it writes the next name, and
# under pipefail that failed pipeline said "sqlite" for a stack that had PostgreSQL (seen in CI). When
# the configuration cannot be read the answer is an error, never a guess: a backup of the wrong
# database is worse than no backup.
detect_driver() {
  local services
  services=$(docker compose config --services) || die "cannot read the compose configuration (docker compose config failed)"
  if grep -qx postgres <<<"$services"; then
    printf 'postgres'
  else
    printf 'sqlite'
  fi
}

# abs_dir PATH: PATH made absolute against the repository folder.
abs_path() {
  case $1 in
    /*) printf '%s' "$1" ;;
    *) printf '%s/%s' "$ROOT" "${1#./}" ;;
  esac
}

# wait_ready SERVICE [SECONDS]: until the service is healthy (or running, when it has no health check).
# A service with several containers (deploy/compose/compose.cluster.yaml) is ready when every one of them is.
# Used instead of `docker compose up --wait`, which does not cope well with one-shot services.
wait_ready() {
  local service=$1 limit=${2:-120} waited=0 lines
  while ((waited < limit)); do
    # One line per container, "state health"; health is empty without a health check.
    lines=$(docker compose ps --format '{{.State}} {{.Health}}' "$service" 2>/dev/null || true)
    if [[ -n $lines ]] && ! grep -qvE '^running ?(healthy)?$' <<<"$lines"; then return 0; fi
    sleep 2
    waited=$((waited + 2))
  done
  return 1
}
