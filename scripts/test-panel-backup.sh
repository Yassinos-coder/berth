#!/usr/bin/env bash
# Tests the parts of panel-backup.sh that need no server.  bash scripts/test-panel-backup.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=panel-backup.sh
source "$here/panel-backup.sh"

work="$(mktemp -d)"
trap "rm -rf '$work'" EXIT

printf '%s\n' POSTGRES_PASSWORD=old BERTH_MASTER_KEY=kept JWT_SECRET=kept \
  BERTH_CORS_ORIGIN=http://203.0.113.7:3000 BERTH_PUBLIC_PANEL_URL=wss://panel.example.com:4443 >"$work/backup"
printf '%s\n' POSTGRES_PASSWORD=new BERTH_MASTER_KEY=fresh BERTH_CORS_ORIGIN=http://198.51.100.9:3000 \
  BERTH_PUBLIC_PANEL_URL=wss://198.51.100.9:4443 >"$work/current"

got="$(merge_env "$work/backup" "$work/current" | sort)"
want="$(printf '%s\n' \
  BERTH_CORS_ORIGIN=http://198.51.100.9:3000 \
  BERTH_MASTER_KEY=kept \
  BERTH_PUBLIC_PANEL_URL=wss://panel.example.com:4443 \
  JWT_SECRET=kept \
  POSTGRES_PASSWORD=new)"

if [[ "$got" != "$want" ]]; then
  printf 'merge_env failed:\n%s\n' "$got" >&2
  exit 1
fi
echo "ok"
