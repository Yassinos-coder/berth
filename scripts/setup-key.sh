#!/usr/bin/env bash
# The setup key proves that whoever creates the first (owner) account can also
# read this server's files; without it anyone reaching the dashboard could claim
# a fresh panel.
#   setup-key.sh ensure <env-file>   add a key if the file has none
#   setup-key.sh show   <env-file>   print the key
set -euo pipefail

command="${1:-}"
env_file="${2:-/opt/berth/.env}"

read_key() { sed -n 's/^BERTH_SETUP_KEY=//p' "$env_file" | tail -n 1; }

case "$command" in
  ensure)
    [[ -f "$env_file" ]] || { echo "no such file: $env_file" >&2; exit 1; }
    [[ -n "$(read_key)" ]] && exit 0
    key="$(openssl rand -hex 8 | sed 's/..../&-/g; s/-$//')"
    # The leading newline keeps the entry separate if the file lacks a final one.
    printf '\nBERTH_SETUP_KEY=%s\n' "$key" >>"$env_file"
    ;;
  show) read_key ;;
  *) echo "usage: setup-key.sh ensure|show [env-file]" >&2; exit 2 ;;
esac
