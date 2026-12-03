#!/usr/bin/env bash
# Installs what the agent needs to build services from Git: Docker buildx and a
# pinned, checksum-verified Railpack. Safe to run repeatedly; run as root.
set -euo pipefail

# Releases must be at least 7 days old when pinned. Update the version and both
# checksums together, from the release's checksums.txt.
RAILPACK_VERSION="0.44.0"
RAILPACK_SHA256_X86_64="50b55b6762321c4eb2a2b8850ea0ffcb70b3250f1a2b15519b4901b17ce09411"
RAILPACK_SHA256_ARM64="8f0d88077cf903faeaa463db192221900609f5d7c89d9430d9c3a0800479d18f"
RAILPACK_BIN="/usr/local/bin/railpack"

log() {
  printf '[berth/builders] %s\n' "$*" >&2
}

fail() {
  printf '[berth/builders] ERROR: %s\n' "$*" >&2
  exit 1
}

ensure_buildx() {
  if docker buildx version >/dev/null 2>&1; then
    return 0
  fi

  log "installing Docker buildx"
  # The package is named differently by Docker's repository and by distros.
  local package
  for package in docker-buildx-plugin docker-buildx; do
    if command -v apt-get >/dev/null 2>&1; then
      apt-get install -y "$package" && break
    elif command -v dnf >/dev/null 2>&1; then
      dnf install -y "$package" && break
    else
      yum install -y "$package" && break
    fi
  done

  docker buildx version >/dev/null 2>&1 || fail "could not install Docker buildx; install it, then run this again"
}

install_railpack() {
  if [[ "$("$RAILPACK_BIN" --version 2>/dev/null)" == "railpack version ${RAILPACK_VERSION}" ]]; then
    log "Railpack ${RAILPACK_VERSION} already installed"
    return 0
  fi

  local arch sha
  case "$(uname -m)" in
    x86_64 | amd64) arch="x86_64" sha="$RAILPACK_SHA256_X86_64" ;;
    aarch64 | arm64) arch="arm64" sha="$RAILPACK_SHA256_ARM64" ;;
    *) fail "Railpack has no build for $(uname -m)" ;;
  esac

  local name="railpack-v${RAILPACK_VERSION}-${arch}-unknown-linux-musl.tar.gz"
  local url="https://github.com/railwayapp/railpack/releases/download/v${RAILPACK_VERSION}/${name}"
  local tmp
  tmp="$(mktemp -d)"

  log "installing Railpack ${RAILPACK_VERSION}"
  curl --proto '=https' --tlsv1.2 -fsSL --max-time 300 -o "$tmp/$name" "$url" \
    || { rm -rf "$tmp"; fail "could not download ${url}"; }
  printf '%s  %s\n' "$sha" "$tmp/$name" | sha256sum -c --status \
    || { rm -rf "$tmp"; fail "checksum mismatch for ${name}; nothing was installed"; }
  tar -xzf "$tmp/$name" -C "$tmp" railpack
  install -m 0755 "$tmp/railpack" "$RAILPACK_BIN"
  rm -rf "$tmp"
}

[[ "${EUID}" -eq 0 ]] || fail "run this script as root or with sudo"
command -v docker >/dev/null 2>&1 || fail "Docker is not installed"
ensure_buildx
install_railpack
