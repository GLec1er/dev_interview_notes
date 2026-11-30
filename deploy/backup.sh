#!/usr/bin/env sh
# Nightly PostgreSQL dump, keeps 7 days. Run from cron as the deploy user.
set -eu
cd "$(dirname "$0")/.."
. ./.env
DIR="${BACKUP_DIR:-$HOME/backups}"
mkdir -p "$DIR"
OUT="$DIR/db-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose -f docker-compose.prod.yml exec -T db pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "$OUT"
find "$DIR" -name 'db-*.sql.gz' -mtime +7 -delete
echo "$OUT"
