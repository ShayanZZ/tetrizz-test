#!/bin/sh
# TetriZZ SQLite backup. The chart's CronJob runs it inside the server image.
#
# It takes a consistent snapshot of the live database (tools/sqlite-backup.mjs: VACUUM INTO, one read
# transaction), compresses it, reads the compressed copy back and checks it, and only then puts it in
# place. The newest BACKUP_KEEP_DAILY copies are kept in daily/; one copy a week also goes to weekly/
# (the newest BACKUP_KEEP_WEEKLY are kept). The exit code is 0 only when the copy is sound. These are
# the checks of scripts/backup.sh in the Compose stack.
#
# Settings (environment): SQLITE_PATH, BACKUP_DIR, BACKUP_KEEP_DAILY, BACKUP_KEEP_WEEKLY, BACKUP_TOOL.
set -eu

SQLITE_PATH=${SQLITE_PATH:-/data/sqlite/tetrizz.db}
BACKUP_DIR=${BACKUP_DIR:-/backups}
KEEP_DAILY=${BACKUP_KEEP_DAILY:-7}
KEEP_WEEKLY=${BACKUP_KEEP_WEEKLY:-4}
TOOL=${BACKUP_TOOL:-/app/tools/sqlite-backup.mjs}
export SQLITE_PATH

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() {
  log "ERROR: $*" >&2
  exit 1
}

case $KEEP_DAILY in '' | *[!0-9]* | 0) die "BACKUP_KEEP_DAILY must be 1 or more" ;; esac
case $KEEP_WEEKLY in '' | *[!0-9]*) die "BACKUP_KEEP_WEEKLY must be 0 or more" ;; esac
[ -f "$SQLITE_PATH" ] || die "no database at $SQLITE_PATH"
[ -f "$TOOL" ] || die "the snapshot tool is missing: $TOOL"

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"

stamp=$(date -u +%Y%m%d-%H%M%S)
name="tetrizz-sqlite-$stamp.db.gz"
snap="$BACKUP_DIR/.partial-$stamp.db"
tmp="$BACKUP_DIR/.partial-$stamp.db.gz"
# What a run leaves behind when it stops half way: the snapshot, the compressed copy, and the
# side files SQLite may make when it opens a snapshot.
cleanup() { rm -f -- "$snap" "$snap-wal" "$snap-shm" "$snap-journal" "$tmp"; }
trap cleanup EXIT
trap 'exit 1' INT TERM
# Leftovers of an earlier run that was killed (a CronJob never runs two at once).
rm -f -- "$BACKUP_DIR"/.partial-*

log "backing up $SQLITE_PATH"
node "$TOOL" "$snap" || die "the snapshot failed"
gzip -c "$snap" >"$tmp" || die "compressing the snapshot failed"
gzip -t "$tmp" || die "the compressed copy is damaged"
# Read the compressed copy back: what is kept is what was checked.
rm -f -- "$snap"
gzip -dc "$tmp" >"$snap" || die "the compressed copy cannot be read back"
node "$TOOL" --check "$snap" || die "the copy read back is not a sound database"
rm -f -- "$snap" "$snap-wal" "$snap-shm"

mv -- "$tmp" "$BACKUP_DIR/daily/$name"
log "backup ok: daily/$name ($(wc -c <"$BACKUP_DIR/daily/$name") bytes)"

# A weekly copy when there is none from the last seven days.
if [ "$KEEP_WEEKLY" -gt 0 ] && [ -z "$(find "$BACKUP_DIR/weekly" -maxdepth 1 -type f -name 'tetrizz-*' -mtime -7 -print -quit)" ]; then
  cp -- "$BACKUP_DIR/daily/$name" "$BACKUP_DIR/weekly/$name"
  log "weekly copy: weekly/$name"
fi

# Keep the newest N of each.
prune() {
  dir=$1
  keep=$2
  find "$dir" -maxdepth 1 -type f -name 'tetrizz-*' -printf '%T@ %p\n' | sort -rn | cut -d' ' -f2- | {
    i=0
    while IFS= read -r file; do
      i=$((i + 1))
      if [ "$i" -gt "$keep" ]; then
        rm -f -- "$file"
        log "removed old copy: ${file#"$BACKUP_DIR"/}"
      fi
    done
  }
}
prune "$BACKUP_DIR/daily" "$KEEP_DAILY"
prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"
