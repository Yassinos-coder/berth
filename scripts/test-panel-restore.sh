#!/usr/bin/env bash
# Rebuilds a "new server" from a real panel backup, in throwaway containers.
#   BERTH_TEST_KEEP=/path/panel.berth.tar cargo test panel_backup_has -- --ignored   (in apps/berth-agent)
#   docker build -f apps/berth-server/Dockerfile -t berth-server-test .
#   bash scripts/test-panel-restore.sh /path/panel.berth.tar
set -euo pipefail
export MSYS_NO_PATHCONV=1
here="$(cd "$(dirname "$0")" && pwd)"
bundle="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
image="${BERTH_TEST_IMAGE:-berth-server-test}"
pg=berth-test-restore-pg
server=berth-test-restore-server

local_root="$(mktemp -d)"
root="$local_root"
# Git Bash on Windows: docker needs drive paths, tar needs the others.
if command -v cygpath >/dev/null; then
  root="$(cygpath -m "$local_root")"
  realpath() { cygpath -m "$1"; }
  export -f realpath
fi
cleanup() {
  docker rm -f "$pg" "$server" >/dev/null 2>&1 || true
  rm -rf "$local_root"
}
trap cleanup EXIT

mkdir -p "$root/scripts" "$root/panel-certs" "$root/kept"
cp "$here/panel-backup.sh" "$here/open-panel-backup.mjs" "$root/scripts/"
printf '%s\n' POSTGRES_USER=berth POSTGRES_PASSWORD=new-password POSTGRES_DB=berth \
  BERTH_LOCAL_BOOTSTRAP=fresh-token BERTH_MASTER_KEY=generated-by-the-installer >"$root/.env"
echo 'new ca' >"$root/panel-certs/ca.pem"
cat >"$root/docker-compose.prod.yml" <<YAML
name: berth-test-restore
services:
  server:
    image: $image
    container_name: $server
    entrypoint: ['sleep', '600']
    env_file: .env
YAML

docker compose -f "$root/docker-compose.prod.yml" --project-directory "$root" up -d server >/dev/null
docker run -d --name "$pg" -e POSTGRES_USER=berth -e POSTGRES_PASSWORD=new-password -e POSTGRES_DB=berth postgres:16-alpine >/dev/null
until docker exec "$pg" pg_isready -U berth -h 127.0.0.1 >/dev/null 2>&1; do sleep 1; done
# Stands for a table from a newer release than the backup: it must not survive the restore.
docker exec "$pg" psql -qU berth -d berth -c 'create table newer_than_the_backup(x int)'

BERTH_REPO_DIR="$root" BERTH_BACKUP_DIR="$local_root/kept" BERTH_ENV_DIR="$root/etc" \
  BERTH_PG_CONTAINER="$pg" BERTH_SERVER_CONTAINER="$server" BERTH_BACKUP_PASSWORD='correct horse battery' \
  bash "$root/scripts/panel-backup.sh" restore "$bundle" --with-config

expect() {
  [[ "$2" == "$3" ]] || { echo "FAILED $1: got '$2', wanted '$3'" >&2; exit 1; }
  echo "ok  $1"
}
query() { docker exec "$pg" psql -qAtU berth -d berth -c "$1"; }
running() { docker exec "$server" printenv "$1"; }

expect "the lost server's data is back" "$(query 'select name from "Server"')" lost-vps
expect "the local agent can enrol again" \
  "$(query "select \"bootstrapToken\" || ' ' || status || ' ' || coalesce(\"certSerial\", 'none') from \"Server\"")" \
  'fresh-token enrolling none'
expect "no table left over" "$(query "select to_regclass('newer_than_the_backup') is null")" t
expect "the old certificate authority is back" "$(cat "$root/panel-certs/ca.pem")" 'old ca'
expect "the panel runs with the old master key" "$(running BERTH_MASTER_KEY)" the-master-key
expect "and this server's database password" "$(running POSTGRES_PASSWORD)" new-password
expect "the replaced database was kept" "$(find "$local_root/kept" -name '*.tar.gz' | wc -l | tr -d ' ')" 1
