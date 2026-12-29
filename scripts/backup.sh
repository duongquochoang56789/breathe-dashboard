#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APP_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

DEST="$BACKUP_DIR/workspace-$(date +%Y%m%d-%H%M%S).sqlite"
cd "$APP_DIR"
node server.mjs backup "$DEST"

find "$BACKUP_DIR" -name 'workspace-*.sqlite' -type f -mtime +"$RETENTION_DAYS" -delete
echo "Backup complete: $DEST"
