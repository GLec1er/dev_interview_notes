#!/usr/bin/env bash
# Nightly PostgreSQL backup: custom-format dump -> verify -> age encryption -> rotation -> offsite copy.
#
# Config (environment, e.g. in /etc/interviewbox/backup.env):
#   AGE_RECIPIENT      age public key (age1...). REQUIRED. Keep the private key OFF this host.
#   BACKUP_DIR         local dir for encrypted dumps (default: $HOME/backups)
#   KEEP_DAYS          local retention in days (default: 7)
#   MIN_DUMP_BYTES     sanity floor for dump size (default: 10240)
#   RCLONE_REMOTE      e.g. "s3backup:interviewbox-backups" (S3-compatible). Optional but strongly advised.
#   HEALTHCHECK_URL    healthchecks.io ping URL. Optional. "/start" and "/fail" are appended automatically.
set -Eeuo pipefail
umask 077

cd "$(dirname "$0")/.."
COMPOSE=(docker compose -f docker-compose.prod.yml)

AGE_RECIPIENT="${AGE_RECIPIENT:?AGE_RECIPIENT is required}"
DIR="${BACKUP_DIR:-$HOME/backups}"
KEEP_DAYS="${KEEP_DAYS:-7}"
MIN_DUMP_BYTES="${MIN_DUMP_BYTES:-10240}"
HC="${HEALTHCHECK_URL:-}"

ping_hc() { [ -n "$HC" ] && curl -fsS -m 10 --retry 3 -o /dev/null "$HC$1" || true; }

# .env is not shell-safe (values with spaces), so read only what is needed.
DB_USER=$(sed -n 's/^DB_USER=//p' .env)
DB_NAME=$(sed -n 's/^DB_NAME=//p' .env)
[ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || { echo "DB_USER/DB_NAME not found in .env" >&2; exit 1; }

STAMP=$(date +%Y%m%d-%H%M%S)
REMOTE_TMP="/tmp/backup-$STAMP.dump"
mkdir -p "$DIR"
LOCAL_TMP="$(mktemp "$DIR/.db-$STAMP.XXXXXX")"
OUT="$DIR/db-$STAMP.dump.age"

ENCRYPTED_OK=0

cleanup() {
  rc=$?
  rm -f "$LOCAL_TMP" 2>/dev/null || true
  "${COMPOSE[@]}" exec -T db rm -f "$REMOTE_TMP" >/dev/null 2>&1 || true
  if [ $rc -ne 0 ]; then
    # Keep a fully encrypted backup even if the offsite upload failed; drop only a partial file
    [ "$ENCRYPTED_OK" -eq 1 ] || rm -f "$OUT" 2>/dev/null || true
    echo "backup FAILED (exit $rc); rotation skipped" >&2
    ping_hc /fail
  fi
}
trap cleanup EXIT

ping_hc /start

# 1. dump inside the container into a file (no pipe, so a failed pg_dump cannot yield a "valid" empty gzip)
"${COMPOSE[@]}" exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc -f "$REMOTE_TMP"

# 2. verify inside the container: readable archive with a table of contents
"${COMPOSE[@]}" exec -T db pg_restore --list "$REMOTE_TMP" >/dev/null

# 3. copy out and check size
"${COMPOSE[@]}" cp "db:$REMOTE_TMP" "$LOCAL_TMP"
SIZE=$(wc -c < "$LOCAL_TMP" | tr -d ' ')
if [ "$SIZE" -lt "$MIN_DUMP_BYTES" ]; then
  echo "dump too small: $SIZE bytes (< $MIN_DUMP_BYTES)" >&2
  exit 1
fi

# 4. encrypt; plaintext never stays under its final name
age -r "$AGE_RECIPIENT" -o "$OUT" "$LOCAL_TMP"
[ -s "$OUT" ] || { echo "encrypted file is empty" >&2; exit 1; }
ENCRYPTED_OK=1

# 5. offsite copy BEFORE rotation, so a failed upload keeps old local copies
if [ -n "${RCLONE_REMOTE:-}" ]; then
  rclone copyto "$OUT" "$RCLONE_REMOTE/$(basename "$OUT")"
else
  echo "WARNING: RCLONE_REMOTE not set, backup is only on this host" >&2
fi

# 6. rotation only after everything succeeded
find "$DIR" -maxdepth 1 -name 'db-*.dump.age' -mtime "+$KEEP_DAYS" -delete

echo "$OUT ($SIZE bytes plain)"
ping_hc ""
