#!/bin/sh
# Puts a backup of the TetriZZ SQLite database back in place. Run it in a one-off pod that mounts the
# data volume and the backup volume, while the server is stopped (docs/DEPLOYMENT.md has the steps).
#
#   sh sqlite-restore.sh /backups/daily/tetrizz-sqlite-20261215-031700.db.gz
#
# The backup is checked first (gzip, integrity, tables). Then the database that is in place is not
# deleted: it is moved, with its side files, into before-restore-<time>/ next to it, and the checked
# copy takes its place. Nothing is changed when a check fails. Settings (environment): SQLITE_PATH,
# BACKUP_TOOL.
set -eu

SQLITE_PATH=${SQLITE_PATH:-/data/sqlite/tetrizz.db}
TOOL=${BACKUP_TOOL:-/app/tools/sqlite-backup.mjs}
export SQLITE_PATH

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() {
  log "ERROR: $*" >&2
  exit 1
}

backup=${1:-}
[ $# -eq 1 ] && [ -n "$backup" ] || die "usage: sh sqlite-restore.sh <backup file, tetrizz-sqlite-*.db.gz>"
[ -f "$backup" ] || die "$backup does not exist"
[ -f "$TOOL" ] || die "the check tool is missing: $TOOL"

dir=$(dirname "$SQLITE_PATH")
[ -d "$dir" ] && [ -w "$dir" ] || die "$dir is not a folder this pod can write (is the data volume mounted?)"

stamp=$(date -u +%Y%m%d-%H%M%S)
fresh="$dir/.restore-$stamp.db"
cleanup() { rm -f -- "$fresh" "$fresh-wal" "$fresh-shm" "$fresh-journal"; }
trap cleanup EXIT
trap 'exit 1' INT TERM

# Refuse when something still has the database open: the server must be stopped.
if [ -f "$SQLITE_PATH" ]; then
  node "$TOOL" --idle "$SQLITE_PATH" || die "the database in place is in use: stop the server first (scale it to 0 pods)"
fi

gzip -t "$backup" || die "$backup is damaged (gzip -t failed)"
gzip -dc "$backup" >"$fresh" || die "$backup cannot be decompressed"
node "$TOOL" --check "$fresh" || die "$backup is not a sound TetriZZ database"
rm -f -- "$fresh-wal" "$fresh-shm"

if [ -e "$SQLITE_PATH" ] || [ -e "$SQLITE_PATH-wal" ] || [ -e "$SQLITE_PATH-shm" ]; then
  old="$dir/before-restore-$stamp"
  mkdir "$old"
  for f in "$SQLITE_PATH" "$SQLITE_PATH-wal" "$SQLITE_PATH-shm"; do
    if [ -e "$f" ]; then mv -- "$f" "$old/"; fi
  done
  log "the database that was in place is in $old (delete it when you no longer need it)"
fi

mv -- "$fresh" "$SQLITE_PATH"
log "restored $backup to $SQLITE_PATH; start the server again"
