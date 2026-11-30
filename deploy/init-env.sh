#!/usr/bin/env sh
# Create .env from .env.production.example with fresh random secrets.
# Refuses to overwrite an existing .env.
set -eu
cd "$(dirname "$0")/.."
[ -e .env ] && { echo ".env already exists, not overwriting" >&2; exit 1; }
rand() { openssl rand -hex 32; }
sed \
  -e "s/CHANGE_ME_DB_PASSWORD/$(rand)/" \
  -e "s/CHANGE_ME_SECRET_KEY/$(rand)/" \
  -e "s/CHANGE_ME_REFRESH_SECRET_KEY/$(rand)/" \
  .env.production.example > .env
chmod 600 .env
echo ".env created"
