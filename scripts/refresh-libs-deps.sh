#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

info() {
  echo "[refresh-libs-deps] $*"
}

die() {
  echo "[refresh-libs-deps] ERROR: $*" >&2
  exit 1
}

refresh_file_tarball_lock() {
  local workdir="$1"
  local dependency="$2"
  local spec="$3"

  info "Refreshing file dependency in ${workdir#$REPO_ROOT/} for $dependency"
  (cd "$workdir" && pnpm add "$dependency@$spec" --save-exact)
}

# Resolve currently pinned libs/ name; preserve it (no silent downgrade to 0.1.0).
CURRENT_SPEC="$(node -e "const p=require('$REPO_ROOT/apps/main/package.json');process.stdout.write((p.dependencies||{})['@nop-chaos/flux']||'')")"
PACKAGE_FILE="nop-chaos-flux-0.1.0.tgz"
if [[ "$CURRENT_SPEC" == file:* ]]; then
  PACKAGE_FILE="$(basename "${CURRENT_SPEC#file:}")"
fi
PACKAGE_FILE="${FLUX_TARBALL_NAME:-$PACKAGE_FILE}"

[[ -f "$REPO_ROOT/libs/$PACKAGE_FILE" ]] || die "missing libs/$PACKAGE_FILE"

refresh_file_tarball_lock "$REPO_ROOT/apps/main" "@nop-chaos/flux" "file:../../libs/$PACKAGE_FILE"

info "Done"
