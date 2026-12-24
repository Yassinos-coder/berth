#!/usr/bin/env bash
# Berth panel backup and restore.
#   berth-backup                 write a backup now (the nightly timer runs this)
#   berth-backup list            show the backups on this server
#   berth-backup install-timer   set up the nightly backup (done by the installer)
#   berth-backup restore FILE    restore the database from a backup
#   berth-backup restore FILE --with-config   rebuild this server from a backup of another:
#                                its database, secrets and certificates
# FILE is a nightly .tar.gz, or an encrypted .berth.tar downloaded from the Backups page.
# A backup holds the panel database, .env (which contains BERTH_MASTER_KEY) and the
# CA certificates. Keep copies off this server: the key and the data are both here.
set -euo pipefail

ROOT="${BERTH_REPO_DIR:-/opt/berth}"
ENV_DIR="${BERTH_ENV_DIR:-/etc/berth}"
# What describes the server being restored onto, not the one that was lost.
HOST_KEYS="POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB DATABASE_URL BERTH_LOCAL_HOSTNAME BERTH_LOCAL_BOOTSTRAP BERTH_SETUP_KEY"
DEST="${BERTH_BACKUP_DIR:-/var/backups/berth}"
KEEP="${BERTH_BACKUP_KEEP:-14}"
PG_CONTAINER="${BERTH_PG_CONTAINER:-berth-postgres}"
SERVER_CONTAINER="${BERTH_SERVER_CONTAINER:-berth-server}"

log() { printf '[berth/backup] %s\n' "$*"; }
die() { printf '[berth/backup] %s\n' "$*" >&2; exit 1; }

env_value() {
  local key="$1" fallback="$2" value
  value="$(grep -E "^${key}=" "$ROOT/.env" 2>/dev/null | tail -n1 | cut -d= -f2- || true)"
  printf '%s' "${value:-$fallback}"
}

backup() {
  [[ -d "$ROOT" ]] || die "no Berth install found at $ROOT"
  docker inspect "$PG_CONTAINER" >/dev/null 2>&1 || die "the database container $PG_CONTAINER is not running"

  local user db stamp work out
  user="$(env_value POSTGRES_USER berth)"
  db="$(env_value POSTGRES_DB berth)"
  stamp="$(date +%Y%m%d-%H%M%S)"
  umask 077
  mkdir -p "$DEST"
  work="$(mktemp -d "$DEST/.work.XXXXXX")"
  trap "rm -rf '$work'" EXIT

  docker exec "$PG_CONTAINER" pg_dump -U "$user" -d "$db" --format=custom --no-owner >"$work/db.dump"
  [[ -s "$work/db.dump" ]] || die "the database dump is empty"
  docker exec -i "$PG_CONTAINER" pg_restore --list <"$work/db.dump" >/dev/null \
    || die "the database dump could not be read back"

  [[ -f "$ROOT/.env" ]] && cp "$ROOT/.env" "$work/env"
  [[ -d "$ROOT/panel-certs" ]] && cp -a "$ROOT/panel-certs" "$work/panel-certs"

  out="$DEST/berth-$stamp.tar.gz"
  tar -czf "$out.partial" -C "$work" .
  mv "$out.partial" "$out"
  chmod 0600 "$out"
  log "wrote $out ($(du -h "$out" | cut -f1))"

  prune
}

prune() {
  local old
  old="$(ls -1t "$DEST"/berth-*.tar.gz 2>/dev/null | tail -n +$((KEEP + 1)) || true)"
  [[ -z "$old" ]] && return 0
  printf '%s\n' "$old" | xargs rm -f
  log "removed backups older than the newest $KEEP"
}

list() {
  ls -1t "$DEST"/berth-*.tar.gz 2>/dev/null || log "no backups yet in $DEST"
}

env_line() { grep -E "^$2=" "$1" 2>/dev/null | tail -n1 || true; }

# merge_env BACKUP CURRENT: the backup's settings and secrets, keeping what belongs to this server.
# An address that was a bare IP belonged to the old server too; a domain moves with its DNS.
merge_env() {
  local backup="$1" current="$2" keys="$HOST_KEYS" key
  for key in BERTH_CORS_ORIGIN BERTH_PUBLIC_PANEL_URL; do
    if env_line "$backup" "$key" | grep -qE '://[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+(:|/|$)'; then
      keys="$keys $key"
    fi
  done

  local drop=""
  for key in $keys; do
    [[ -n "$(env_line "$current" "$key")" ]] && drop="${drop:+$drop|}$key"
  done
  if [[ -z "$drop" ]]; then
    cat "$backup"
    return 0
  fi
  grep -vE "^($drop)=" "$backup" || true
  grep -E "^($drop)=" "$current"
}

# Turns an encrypted download into the plain archive, using the panel's own image so that nothing
# has to be installed. The password goes through the environment, never the command line.
decrypt() {
  local file="$1" out="$2" image
  image="$(docker inspect -f '{{.Image}}' "$SERVER_CONTAINER" 2>/dev/null)" \
    || die "the panel is not installed here: run install.sh first"
  if [[ -z "${BERTH_BACKUP_PASSWORD:-}" ]]; then
    read -rsp 'Backup password: ' BERTH_BACKUP_PASSWORD </dev/tty
    printf '\n' >&2
  fi
  export BERTH_BACKUP_PASSWORD
  docker run --rm --network none -e BERTH_BACKUP_PASSWORD \
    -v "$(realpath "$file"):/backup.berth.tar:ro" \
    -v "$ROOT/scripts/open-panel-backup.mjs:/repo/apps/berth-server/open-panel-backup.mjs:ro" \
    --entrypoint node "$image" open-panel-backup.mjs /backup.berth.tar >"$out" \
    || die "the backup could not be decrypted"
  unset BERTH_BACKUP_PASSWORD
}

# The local agent trusted the certificate authority this install made; the restored one replaces it.
reenrol_local_agent() {
  local user="$1" db="$2" token
  token="$(env_value BERTH_LOCAL_BOOTSTRAP '')"
  [[ -n "$token" && "$token" =~ ^[A-Za-z0-9_-]+$ ]] || { log "no local bootstrap token: re-enrol this server from Servers"; return 0; }
  docker exec -i "$PG_CONTAINER" psql -q -v ON_ERROR_STOP=1 -U "$user" -d "$db" <<SQL
UPDATE "Server" SET "bootstrapToken" = '$token', "bootstrapExpires" = now() + interval '1 hour',
  "certSerial" = NULL, "pendingCertSerial" = NULL, status = 'enrolling' WHERE "isLocal";
SQL
}

restart_local_agent() {
  [[ -f "$ENV_DIR/agent.env" && -f "$ROOT/panel-certs/ca.pem" ]] || return 0
  local token
  token="$(env_value BERTH_LOCAL_BOOTSTRAP '')"
  install -m 0644 "$ROOT/panel-certs/ca.pem" "$ENV_DIR/ca.crt"
  rm -f "$ENV_DIR/agent.crt" "$ENV_DIR/agent.key"
  sed -i "s|^BERTH_BOOTSTRAP=.*|BERTH_BOOTSTRAP=$token|" "$ENV_DIR/agent.env"
  systemctl restart berth-agent
}

restore() {
  local file="${1:-}" with_config="${2:-}" user db work archive
  [[ -n "$file" && -f "$file" ]] || die "usage: berth-backup restore FILE [--with-config]"
  umask 077
  work="$(mktemp -d)"
  trap "rm -rf '$work'" EXIT
  archive="$file"
  if [[ "$file" == *.berth.tar ]]; then
    archive="$work/panel.tar.gz"
    decrypt "$file" "$archive"
  fi
  # Entries are `db.dump` from the panel and `./db.dump` from the nightly script.
  tar -tzf "$archive" | grep -qE '^(\./)?db\.dump$' || die "$file is not a backup of the Berth panel"
  mkdir "$work/content"
  tar -xzf "$archive" -C "$work/content"

  log "keeping a copy of the current database first"
  (backup) || die "could not save the current database, so nothing was changed"

  log "stopping the panel (deployed services keep running)"
  docker stop "$SERVER_CONTAINER" >/dev/null 2>&1 || true

  if [[ "$with_config" == "--with-config" ]]; then
    if [[ -f "$work/content/env" ]]; then
      merge_env "$work/content/env" "$ROOT/.env" >"$work/merged.env"
      install -m 0600 "$work/merged.env" "$ROOT/.env"
    fi
    if [[ -d "$work/content/panel-certs" ]]; then
      mkdir -p "$ROOT/panel-certs"
      cp -a "$work/content/panel-certs/." "$ROOT/panel-certs/"
    fi
    log "restored the secrets and certificates"
  fi

  user="$(env_value POSTGRES_USER berth)"
  db="$(env_value POSTGRES_DB berth)"
  log "restoring the database"
  # Into an empty one: tables newer than the backup would otherwise collide with the next migration.
  docker exec "$PG_CONTAINER" dropdb --force --if-exists -U "$user" --maintenance-db=template1 "$db"
  docker exec "$PG_CONTAINER" createdb -U "$user" --maintenance-db=template1 "$db"
  docker exec -i "$PG_CONTAINER" pg_restore -U "$user" -d "$db" --no-owner --exit-on-error <"$work/content/db.dump"

  [[ "$with_config" == "--with-config" ]] && reenrol_local_agent "$user" "$db"

  log "starting the panel"
  # `up`, not `start`: a changed .env only reaches a recreated container.
  docker compose -f "$ROOT/docker-compose.prod.yml" --project-directory "$ROOT" up -d server >/dev/null

  [[ "$with_config" == "--with-config" ]] && restart_local_agent
  log "done"
}

install_timer() {
  [[ "$(id -u)" -eq 0 ]] || die "run this as root"
  cat >/usr/local/bin/berth-backup <<WRAPPER
#!/usr/bin/env bash
exec env BERTH_REPO_DIR="${ROOT}" BERTH_BACKUP_DIR="${DEST}" bash "${ROOT}/scripts/panel-backup.sh" "\$@"
WRAPPER
  chmod 0755 /usr/local/bin/berth-backup

  command -v systemctl >/dev/null 2>&1 || { log "systemd not found, skipping the nightly timer. Run 'sudo berth-backup' from cron instead."; return 0; }

  cat >/etc/systemd/system/berth-backup.service <<UNIT
[Unit]
Description=Berth panel backup
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/berth-backup backup
Nice=10
UNIT
  cat >/etc/systemd/system/berth-backup.timer <<UNIT
[Unit]
Description=Nightly Berth panel backup

[Timer]
OnCalendar=*-*-* 03:30:00
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now berth-backup.timer >/dev/null
  log "nightly backups on, kept in $DEST (newest $KEEP). Run 'sudo berth-backup' any time."
}

# Sourced by the tests, which call the functions on their own.
[[ "${BASH_SOURCE[0]}" == "$0" ]] || return 0

case "${1:-backup}" in
  install-timer) install_timer ;;
  backup) backup ;;
  list) list ;;
  restore) shift; restore "$@" ;;
  *) die "unknown command: $1 (use backup, list, restore or install-timer)" ;;
esac
