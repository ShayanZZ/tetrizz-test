#!/usr/bin/env bash
# Builds the `web` image and runs it the way a cluster does: read-only root file system, every
# capability dropped, no way to gain one, and once as a user the image has never heard of (what
# OpenShift does). Asks it for the page, its headers and its probe address.
#
#   bash tests/harness/check_web_image.sh        (needs Docker; run from anywhere)
set -euo pipefail
cd "$(dirname "$0")/../.."

IMAGE=tetrizz-web:check
PORT=${WEB_IMAGE_PORT:-18080}
NAME=tetrizz-web-check
failed=0
ok() { echo "  ok    $*"; }
bad() { echo "  FAIL  $*"; failed=1; }
# expect "what" "wanted" "got"
expect() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1 (wanted '$2', got '$3')"; fi; }
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "build"
docker build --target web -t "$IMAGE" .
user=$(docker image inspect --format '{{.Config.User}}' "$IMAGE")
expect "the image's user is 65532:65532" "65532:65532" "$user"

run_as() {
  local label=$1 uid=$2
  cleanup
  echo "$label"
  docker run -d --name "$NAME" --read-only --cap-drop ALL --security-opt no-new-privileges \
    --user "$uid" -p "127.0.0.1:$PORT:8080" "$IMAGE" >/dev/null
  local up=""
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/_health" 2>/dev/null; then up=yes; break; fi
    sleep 1
  done
  if [ -z "$up" ]; then
    bad "$label: no answer on /_health"
    docker logs "$NAME" 2>&1 | tail -20
    return
  fi
  ok "$label: answers /_health"

  local who
  who=$(docker exec "$NAME" id -u)
  expect "$label: runs as user ${uid%%:*}" "${uid%%:*}" "$who"
  if docker exec "$NAME" sh -c 'touch /etc/caddy/x' 2>/dev/null; then bad "$label: the root file system can be written"; else ok "$label: the root file system is read-only"; fi
  if docker exec "$NAME" wget -q -O /dev/null http://127.0.0.1:8080/_health; then ok "$label: the HEALTHCHECK command works"; else bad "$label: the HEALTHCHECK command fails"; fi

  local headers page config metrics asset
  headers=$(curl -fsS -D - -o /dev/null "http://127.0.0.1:$PORT/")
  page=$(curl -fsS "http://127.0.0.1:$PORT/")
  case "$page" in *"<html"*|*"<!doctype"*|*"<!DOCTYPE"*) ok "$label: serves the page" ;; *) bad "$label: / is not the page" ;; esac
  for h in "x-content-type-options: nosniff" "x-frame-options: deny" "cache-control: no-cache"; do
    case "$(echo "$headers" | tr '[:upper:]' '[:lower:]')" in *"$h"*) ok "$label: header $h" ;; *) bad "$label: header $h is missing" ;; esac
  done
  config=$(curl -fsS "http://127.0.0.1:$PORT/config.json" | tr -d ' \n')
  expect "$label: /config.json points the page at its own address" '{"server":{"url":"/"}}' "$config"
  metrics=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/metrics")
  expect "$label: /metrics is refused" 404 "$metrics"
  asset=$(echo "$page" | grep -oE '/assets/[^"]+\.js' | head -n 1 || true)
  if [ -n "$asset" ]; then
    case "$(curl -fsS -D - -o /dev/null "http://127.0.0.1:$PORT$asset" | tr '[:upper:]' '[:lower:]')" in
      *"immutable"*) ok "$label: $asset is cached for ever" ;;
      *) bad "$label: $asset is not marked immutable" ;;
    esac
  else
    bad "$label: no script found in the page"
  fi
}

run_as "as the image's user" 65532:65532
run_as "as an unknown user" 1000540000:0

echo
if [ "$failed" = 0 ]; then echo "web image: ok"; else echo "web image: FAILED"; fi
exit "$failed"
