#!/usr/bin/env bash
#
# Copy the nightly database snapshots somewhere that is not this machine.
#
# The app already writes a consistent snapshot every night into data/backups.
# Those are on the same disk as the database, so they protect against a bad
# restore or a mistaken delete — not against losing the server. This is the part
# that does.
#
#   ./scripts/backup-offsite.sh user@backup-host:/srv/estate-backups
#
# Add it to cron on the app server, a little after the app's own nightly run:
#   17 3 * * *  /srv/estate/scripts/backup-offsite.sh user@host:/srv/estate-backups >> /var/log/estate-backup.log 2>&1

set -euo pipefail

DEST="${1:-${BACKUP_DEST:-}}"
SRC="${BACKUP_SRC:-$(cd "$(dirname "$0")/.." && pwd)/data/backups}"

if [[ -z "$DEST" ]]; then
  echo "usage: $0 user@host:/path   (or set BACKUP_DEST)" >&2
  exit 2
fi

if [[ ! -d "$SRC" ]]; then
  echo "no snapshots at $SRC — has the app run a night yet?" >&2
  exit 1
fi

count=$(find "$SRC" -name '*.sqlite' -type f | wc -l | tr -d ' ')
if [[ "$count" -eq 0 ]]; then
  echo "no snapshots to copy in $SRC" >&2
  exit 1
fi

echo "$(date -Is)  copying $count snapshot(s) to $DEST"

# --delete is deliberately NOT used: pruning is the app's job, and a bug there
# must not be able to wipe the off-site copies too.
rsync -az --partial --info=stats1 "$SRC/" "$DEST/"

echo "$(date -Is)  done"

# Prove the newest copy is a readable database rather than a truncated file.
# A backup nobody has opened is a hope, not a backup.
newest=$(find "$SRC" -name '*.sqlite' -type f -printf '%T@ %p\n' | sort -rn | head -1 | cut -d' ' -f2-)
if command -v sqlite3 >/dev/null 2>&1; then
  if sqlite3 "$newest" 'PRAGMA integrity_check;' | grep -qx 'ok'; then
    echo "integrity check passed: $(basename "$newest")"
  else
    echo "INTEGRITY CHECK FAILED on $newest" >&2
    exit 1
  fi
else
  echo "note: sqlite3 not installed, skipping the integrity check"
fi
