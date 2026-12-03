#!/usr/bin/env bash
# Production deploy: backup -> code at <sha> -> build -> migrations -> switch -> health check.
#
#   deploy/deploy.sh <40-char commit sha on origin/main>
#
# GitHub Actions runs it over SSH. The CI key in authorized_keys is pinned to this script:
#   command="/path/to/project/deploy/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA... github-deploy
# With a forced command the sha arrives in SSH_ORIGINAL_COMMAND.
#
# Safety:
#   - the old version keeps serving until migrations have succeeded;
#   - if build or migrations fail, the code goes back to the previous commit and nothing is switched;
#   - a fresh verified dump is taken before every deploy (rollback = restore that dump + previous commit);
#   - the database is never restored automatically.
#
# Config (environment or /etc/interviewbox/deploy.env, all optional):
#   DEPLOY_BACKUP_DIR   where pre-deploy dumps go (default: $HOME/backups/predeploy)
#   DEPLOY_KEEP         how many pre-deploy dumps to keep (default: 5)
#   DEPLOY_HEALTH_URL   public URL to check after the switch (default: FRONTEND_BASE_URL from .env + /health/ready)
set -Eeuo pipefail
umask 077

# `git reset` below rewrites this very file; run from a private copy so bash never reads a changed script.
if [ -z "${DEPLOY_REEXEC:-}" ]; then
  # PROJECT_DIR may be given explicitly for the very first run, when the server checkout has no deploy/ yet
  PROJECT_DIR="${PROJECT_DIR:-$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)}"
  COPY="$(mktemp /tmp/interviewbox-deploy.XXXXXX)"
  cp "$0" "$COPY"
  DEPLOY_REEXEC=1 PROJECT_DIR="$PROJECT_DIR" exec bash "$COPY" "$@"
fi
trap 'rm -f "$0"' EXIT

[ -f /etc/interviewbox/deploy.env ] && . /etc/interviewbox/deploy.env
cd "$PROJECT_DIR"
COMPOSE=(docker compose -f docker-compose.prod.yml)
BACKUP_DIR="${DEPLOY_BACKUP_DIR:-$HOME/backups/predeploy}"
KEEP="${DEPLOY_KEEP:-5}"

log() { printf '%s deploy: %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { log "FAILED: $*"; exit 1; }
trap 'log "FAILED: command on line $LINENO exited with $?"' ERR

# --- arguments: a full sha from argv or from the forced-command channel ---
SHA="${1:-${SSH_ORIGINAL_COMMAND:-}}"
SHA="${SHA//[[:space:]]/}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "expected a 40-char commit sha, got '${SHA:0:60}'"

# --- one deploy at a time ---
exec 9>/tmp/interviewbox-deploy.lock
flock -n 9 || die "another deploy is running"

# --- preflight: .env must exist and must not hold short or default secrets (values are never printed) ---
[ -f .env ] || die ".env not found in $PROJECT_DIR"
env_val() { sed -n "s/^$1=//p" .env | tail -1 | sed -e 's/^["'\'']//' -e 's/["'\'']$//'; }
SK="$(env_val SECRET_KEY)"; RK="$(env_val REFRESH_SECRET_KEY)"
[ "${#SK}" -ge 32 ] || die "SECRET_KEY in .env is shorter than 32 chars; the new version refuses to start"
[ "${#RK}" -ge 32 ] || die "REFRESH_SECRET_KEY in .env is shorter than 32 chars; the new version refuses to start"
[ "$SK" != "$RK" ] || die "SECRET_KEY and REFRESH_SECRET_KEY must differ"
unset SK RK
DB_USER="$(env_val DB_USER)"; DB_NAME="$(env_val DB_NAME)"
[ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || die "DB_USER/DB_NAME not found in .env"
HEALTH_URL="${DEPLOY_HEALTH_URL:-$(env_val FRONTEND_BASE_URL)/health/ready}"

# --- the sha must be on origin/main ---
git fetch --quiet origin
git cat-file -e "$SHA^{commit}" 2>/dev/null || die "commit $SHA not found after fetch"
git merge-base --is-ancestor "$SHA" origin/main || die "commit $SHA is not on origin/main"
PREV="$(git rev-parse HEAD)"
if [ "$PREV" = "$SHA" ] && [ -z "${DEPLOY_FORCE:-}" ]; then
  log "already at ${SHA:0:12}, nothing to do"
  exit 0
fi
# Never go back by accident: a late CI event or a manual run with an old sha must not overwrite a newer deploy.
# A deliberate code rollback is DEPLOY_ALLOW_OLDER=1 (and the database usually has to be restored too, see docs/deploy.md).
if [ "$PREV" != "$SHA" ] && git merge-base --is-ancestor "$SHA" "$PREV" && [ -z "${DEPLOY_ALLOW_OLDER:-}" ]; then
  log "${SHA:0:12} is older than the deployed ${PREV:0:12}, skipping (DEPLOY_ALLOW_OLDER=1 to roll back on purpose)"
  exit 0
fi
log "deploying ${SHA:0:12} (current ${PREV:0:12})"

# --- backup before anything changes ---
mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
DUMP="$BACKUP_DIR/predeploy-$STAMP-${PREV:0:12}.dump"
REMOTE_TMP="/tmp/predeploy-$STAMP.dump"
log "backup -> $DUMP"
"${COMPOSE[@]}" exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc -f "$REMOTE_TMP"
"${COMPOSE[@]}" exec -T db pg_restore --list "$REMOTE_TMP" >/dev/null
"${COMPOSE[@]}" cp "db:$REMOTE_TMP" "$DUMP"
"${COMPOSE[@]}" exec -T db rm -f "$REMOTE_TMP"
chmod 600 "$DUMP"  # docker cp keeps the container's permissions
[ "$(stat -c %s "$DUMP")" -gt 1024 ] || die "backup looks empty: $DUMP"
ls -1t "$BACKUP_DIR"/predeploy-*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f
ls -1t "$BACKUP_DIR"/build-*.log 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f || true  # no logs on the first run

# --- new code, build, migrations; on failure return to the previous commit ---
# Services are built one by one (a small VPS chokes on parallel yarn + poetry installs),
# each with one retry for flaky registry downloads. The full log goes to BUILD_LOG.
BUILD_LOG="$BACKUP_DIR/build-$STAMP.log"
build_images() {
  local svc try
  for svc in migrations web; do
    for try in 1 2; do
      if "${COMPOSE[@]}" --progress=plain build "$svc" >>"$BUILD_LOG" 2>&1; then continue 2; fi
      log "build of $svc failed (attempt $try), log: $BUILD_LOG"
    done
    tail -n 40 "$BUILD_LOG" | sed 's/^/    /'
    return 1
  done
}
rollback_code() {
  log "returning code to ${PREV:0:12}; the running containers were not switched"
  git reset --quiet --hard "$PREV"
  build_images || log "warning: rebuild of previous images failed; run '${COMPOSE[*]} build' by hand"
}
git reset --quiet --hard "$SHA"
log "build (log: $BUILD_LOG)"
if ! build_images; then rollback_code; die "build failed"; fi
log "migrations + content import (old version still serving)"
if ! "${COMPOSE[@]}" run --rm migrations; then rollback_code; die "migrations failed; database unchanged (migrations are transactional)"; fi

# --- switch ---
log "switch"
"${COMPOSE[@]}" up -d --remove-orphans

# --- health: api inside the network, then the public URL through Caddy ---
ok=""
for _ in $(seq 1 30); do
  if "${COMPOSE[@]}" exec -T api python -c "import urllib.request; urllib.request.urlopen('http://localhost:8888/health/ready', timeout=3)" >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
if [ -z "$ok" ]; then
  "${COMPOSE[@]}" ps
  "${COMPOSE[@]}" logs --tail 60 api || true
  die "api is not ready after the switch. Rollback: restore $DUMP and redeploy ${PREV:0:12} (see docs/deploy.md)"
fi
if [ -n "$HEALTH_URL" ] && [ "$HEALTH_URL" != "/health/ready" ]; then
  curl -fsS -m 10 --retry 10 --retry-delay 3 --retry-all-errors -o /dev/null "$HEALTH_URL" \
    || die "public $HEALTH_URL is not healthy. Rollback: restore $DUMP and redeploy ${PREV:0:12} (see docs/deploy.md)"
fi

docker image prune -f >/dev/null 2>&1 || true
log "OK: ${SHA:0:12} is live (previous ${PREV:0:12}, backup $DUMP)"
