#!/bin/bash
# Copy built frontend assets from nop-chaos-next to nop-entropy/nop-web-site
# - JS/CSS files > 3KB are gzip-compressed (original removed)
# - All other files are copied as-is

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SOURCE="$ROOT_DIR/apps/main/dist"
TARGET="$ROOT_DIR/../nop-entropy/nop-frontend-support/nop-web-site/src/main/resources/META-INF/resources/"
# Separate artifacts staged under apps/main/dist; NOT merged into nop-web-site.
DEBUGGER_SOURCE="$SOURCE/debugger"
DEBUGGER_TARGET="$ROOT_DIR/../nop-entropy/nop-frontend-support/nop-flux-debugger/src/main/resources/META-INF/resources/debugger"
TEST_SUPPORT_SOURCE="$SOURCE/test-support"
TEST_SUPPORT_TARGET="$ROOT_DIR/../nop-entropy/nop-frontend-support/nop-flux-test-support/src/main/resources/META-INF/resources/test-support"

if [ ! -d "$SOURCE" ]; then
    echo "Error: Source directory not found: $SOURCE"
    echo "Please run 'pnpm build' in apps/main first."
    exit 1
fi

# Guard: the deployable must be a production build. `pnpm test:e2e` builds
# apps/main/dist with --mode mock (VITE_ENABLE_MOCK=true: mock auth + static
# menu-config, no import map) — deploying that bundle breaks backend-connected
# shells (login/siteMap never reach the server; every dynamic page 404s).
# The production build is identifiable by the nop-shared import map injected
# by scripts/build-nop-shared.mjs.
if ! grep -q "nop-shared-import-map" "$SOURCE/index.html"; then
    echo "Error: $SOURCE/index.html lacks the nop-shared import map."
    echo "The dist is likely a mock/e2e build (vite build --mode mock)."
    echo "Run a clean production build first: env -u VITE_ENABLE_MOCK pnpm build"
    exit 1
fi

echo "Cleaning target: $TARGET"
rm -rf "$TARGET"

echo "Copying dist to target (excluding separate debugger/test-support artifacts)..."
mkdir -p "$TARGET"
rsync -a --delete --exclude 'debugger' --exclude 'test-support' "$SOURCE"/ "$TARGET"

echo "Gzipping JS/CSS files larger than 3KB..."
find "$TARGET" -type f \( -name "*.js" -o -name "*.css" \) -size +3k | while read -r file; do
    gzip -n -k -9 "$file"
    rm "$file"
done

echo "Removing pre-existing .gz files' originals (if any)..."
# For any .gz files that already existed, remove the uncompressed version
find "$TARGET" -type f -name "*.gz" | while read -r gz_file; do
    orig_file="${gz_file%.gz}"
    if [ -f "$orig_file" ]; then
        rm "$orig_file"
    fi
done

echo "Done. Files copied to $TARGET"

# Mandatory separate artifacts: must exist; packaged by scripts/pack-flux-extras.mjs.
if [ ! -d "$DEBUGGER_SOURCE" ]; then
    echo "Error: debugger artifact missing at $DEBUGGER_SOURCE"
    echo "Run: node scripts/pack-flux-extras.mjs (after pnpm build)"
    exit 1
fi
if [ ! -d "$TEST_SUPPORT_SOURCE" ]; then
    echo "Error: test-support artifact missing at $TEST_SUPPORT_SOURCE"
    echo "Run: node scripts/pack-flux-extras.mjs (after pnpm build)"
    exit 1
fi

mkdir -p "$(dirname "$DEBUGGER_TARGET")"
mkdir -p "$(dirname "$TEST_SUPPORT_TARGET")"
rm -rf "$DEBUGGER_TARGET" "$TEST_SUPPORT_TARGET"
mkdir -p "$DEBUGGER_TARGET" "$TEST_SUPPORT_TARGET"
rsync -a "$DEBUGGER_SOURCE"/ "$DEBUGGER_TARGET"
rsync -a "$TEST_SUPPORT_SOURCE"/ "$TEST_SUPPORT_TARGET"
echo "Copied debugger → $DEBUGGER_TARGET"
echo "Copied test-support → $TEST_SUPPORT_TARGET"
