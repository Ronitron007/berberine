#!/usr/bin/env bash
# Berberine macOS release pipeline
# Signs, notarizes, and uploads a production-ready DMG to Cloudflare R2.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

# Parse flags
UNSIGNED=0
SKIP_UPLOAD=0
for arg in "$@"; do
  case "$arg" in
    --unsigned)
      UNSIGNED=1
      ;;
    --skip-upload)
      SKIP_UPLOAD=1
      ;;
    *)
      echo "Unknown flag: $arg" >&2
      echo "Usage: $0 [--unsigned] [--skip-upload]" >&2
      exit 1
      ;;
  esac
done

# Read version from release.json
if [[ ! -f "deepwidgets/release.json" ]]; then
  echo "ERROR: deepwidgets/release.json not found" >&2
  exit 1
fi

VERSION=$(node -pe "require('./deepwidgets/release.json').version")
BUILD=$(node -pe "require('./deepwidgets/release.json').build")
FULL_VERSION="${VERSION}"

echo "Building Berberine ${FULL_VERSION} for macOS arm64"

# Ensure Python doesn't write __pycache__ in the bundle
export PYTHONDONTWRITEBYTECODE=1

# Build the unsigned app
echo "==> Building app bundle..."
corepack pnpm run build:artifacts
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
corepack pnpm --dir apps/desktop run package:mac:arm64:unsigned

# Locate the built app
APP_DIR="apps/desktop/out/mac-arm64-unsigned/Berberine.app"
if [[ ! -d "$APP_DIR" ]]; then
  # Try alternate location with deepWidgets name
  APP_DIR="apps/desktop/out/mac-arm64-unsigned/deepWidgets.app"
fi

if [[ ! -d "$APP_DIR" ]]; then
  echo "ERROR: Built app not found at expected location" >&2
  exit 1
fi

echo "Found app at: $APP_DIR"

# Skip signing and notarization if --unsigned
if [[ $UNSIGNED -eq 1 ]]; then
  echo "==> Skipping signing and notarization (--unsigned mode)"
  
  # Create unsigned DMG
  DMG_NAME="Berberine-${FULL_VERSION}-arm64-unsigned.dmg"
  DMG_PATH="apps/desktop/out/${DMG_NAME}"
  
  echo "==> Creating unsigned DMG..."
  # Use electron-builder to create DMG
  node -e "
    const builder = require('app-builder-lib');
    const { DmgTarget } = require('app-builder-lib/out/targets/dmg');
    (async () => {
      await builder.build({
        targets: builder.Platform.MAC.createTarget('dmg', builder.Arch.arm64),
        config: {
          appId: 'com.rohanmalik.berberine',
          productName: 'Berberine',
          directories: {
            output: 'apps/desktop/out',
            app: '${APP_DIR}'
          },
          mac: {
            target: { target: 'dmg', arch: 'arm64' }
          },
          dmg: {
            artifactName: '${DMG_NAME}'
          }
        }
      });
    })();
  "
  
  echo "Unsigned DMG created at: ${DMG_PATH}"
  echo "Unsigned build complete!"
  exit 0
fi

# Check required signing environment variables
if [[ -z "${APPLE_SIGNING_IDENTITY:-}" ]]; then
  echo "ERROR: APPLE_SIGNING_IDENTITY not set (e.g., 'Developer ID Application: Your Name (TEAMID)')" >&2
  exit 1
fi

if [[ -z "${APPLE_CONNECT_KEY_ID:-}" ]]; then
  echo "ERROR: APPLE_CONNECT_KEY_ID not set (App Store Connect API key ID)" >&2
  exit 1
fi

if [[ -z "${APPLE_CONNECT_ISSUER_ID:-}" ]]; then
  echo "ERROR: APPLE_CONNECT_ISSUER_ID not set (App Store Connect API issuer ID)" >&2
  exit 1
fi

if [[ -z "${APPLE_CONNECT_KEY_P8:-}" ]]; then
  echo "ERROR: APPLE_CONNECT_KEY_P8 not set (base64-encoded .p8 key content)" >&2
  exit 1
fi

if [[ -z "${APPLE_TEAM_ID:-}" ]]; then
  echo "ERROR: APPLE_TEAM_ID not set (10-character Team ID)" >&2
  exit 1
fi

# Create temporary .p8 file
P8_TEMP=$(mktemp)
trap "rm -f '$P8_TEMP'" EXIT
echo "$APPLE_CONNECT_KEY_P8" | base64 -d > "$P8_TEMP"
chmod 600 "$P8_TEMP"

echo "==> Signing nested binaries..."

# Sign all nested binaries with hardened runtime
# Find .node addons, .so/.dylib files, executables in Frameworks and MacOS
find "$APP_DIR" \( -name "*.node" -o -name "*.so" -o -name "*.dylib" \) -type f | while read -r binary; do
  echo "Signing: $binary"
  codesign --sign "$APPLE_SIGNING_IDENTITY" \
    --force \
    --timestamp \
    --options runtime \
    --entitlements "apps/desktop/scripts/macos-entitlements.plist" \
    "$binary"
done

# Sign Electron helpers
find "$APP_DIR/Contents/Frameworks" -type f -perm +111 | while read -r helper; do
  echo "Signing helper: $helper"
  codesign --sign "$APPLE_SIGNING_IDENTITY" \
    --force \
    --timestamp \
    --options runtime \
    --entitlements "apps/desktop/scripts/macos-entitlements.plist" \
    "$helper"
done

# Sign Python runtime if present
if [[ -d "$APP_DIR/Contents/Resources/python" ]]; then
  find "$APP_DIR/Contents/Resources/python" -type f -perm +111 | while read -r pybin; do
    echo "Signing Python binary: $pybin"
    codesign --sign "$APPLE_SIGNING_IDENTITY" \
      --force \
      --timestamp \
      --options runtime \
      --entitlements "apps/desktop/scripts/macos-entitlements.plist" \
      "$pybin"
  done
fi

echo "==> Signing main app bundle..."
codesign --sign "$APPLE_SIGNING_IDENTITY" \
  --force \
  --deep \
  --timestamp \
  --options runtime \
  --entitlements "apps/desktop/scripts/macos-entitlements.plist" \
  "$APP_DIR"

echo "==> Verifying app signature..."
codesign --verify --deep --strict --verbose=2 "$APP_DIR"

echo "==> Creating DMG..."
DMG_TEMP="${APP_DIR%/*}/Berberine-temp.dmg"
DMG_NAME="Berberine-${FULL_VERSION}-arm64.dmg"
DMG_PATH="apps/desktop/out/${DMG_NAME}"

# Create DMG using electron-builder
node -e "
  const builder = require('app-builder-lib');
  (async () => {
    await builder.build({
      targets: builder.Platform.MAC.createTarget('dmg', builder.Arch.arm64),
      config: {
        appId: 'com.rohanmalik.berberine',
        productName: 'Berberine',
        directories: {
          output: 'apps/desktop/out',
          app: '${APP_DIR}'
        },
        mac: {
          target: { target: 'dmg', arch: 'arm64' },
          identity: '${APPLE_SIGNING_IDENTITY}'
        },
        dmg: {
          artifactName: 'Berberine-temp.dmg',
          sign: false
        }
      }
    });
  })();
"

mv "${APP_DIR%/*}/Berberine-temp.dmg" "$DMG_TEMP"

echo "==> Signing DMG..."
codesign --sign "$APPLE_SIGNING_IDENTITY" \
  --force \
  --timestamp \
  "$DMG_TEMP"

echo "==> Notarizing app..."
ZIP_FOR_NOTARIZATION=$(mktemp -d)/Berberine.zip
ditto -c -k --keepParent "$APP_DIR" "$ZIP_FOR_NOTARIZATION"

xcrun notarytool submit "$ZIP_FOR_NOTARIZATION" \
  --key "$P8_TEMP" \
  --key-id "$APPLE_CONNECT_KEY_ID" \
  --issuer "$APPLE_CONNECT_ISSUER_ID" \
  --wait

echo "==> Stapling notarization to app..."
xcrun stapler staple "$APP_DIR"

echo "==> Notarizing DMG..."
xcrun notarytool submit "$DMG_TEMP" \
  --key "$P8_TEMP" \
  --key-id "$APPLE_CONNECT_KEY_ID" \
  --issuer "$APPLE_CONNECT_ISSUER_ID" \
  --wait

echo "==> Stapling notarization to DMG..."
xcrun stapler staple "$DMG_TEMP"
mv "$DMG_TEMP" "$DMG_PATH"

echo "==> Verifying final signatures..."
codesign --verify --deep --strict --verbose=2 "$APP_DIR"
codesign --verify --verbose=2 "$DMG_PATH"
spctl -a -vvv -t install "$DMG_PATH"

echo "==> Computing DMG hash and size..."
DMG_SHA512=$(shasum -a 512 "$DMG_PATH" | awk '{print $1}')
DMG_SIZE=$(stat -f%z "$DMG_PATH")

echo "SHA-512: $DMG_SHA512"
echo "Size: $DMG_SIZE bytes"

if [[ $SKIP_UPLOAD -eq 1 ]]; then
  echo "Skipping upload (--skip-upload mode)"
  echo "DMG ready at: $DMG_PATH"
  exit 0
fi

# Upload to R2
if [[ -z "${R2_ENDPOINT:-}" ]]; then
  echo "ERROR: R2_ENDPOINT not set (e.g., https://<account>.r2.cloudflarestorage.com)" >&2
  exit 1
fi

if [[ -z "${R2_ACCESS_KEY_ID:-}" ]]; then
  echo "ERROR: R2_ACCESS_KEY_ID not set" >&2
  exit 1
fi

if [[ -z "${R2_SECRET_ACCESS_KEY:-}" ]]; then
  echo "ERROR: R2_SECRET_ACCESS_KEY not set" >&2
  exit 1
fi

if [[ -z "${R2_BUCKET:-}" ]]; then
  echo "ERROR: R2_BUCKET not set" >&2
  exit 1
fi

R2_KEY="releases/mac/${FULL_VERSION}/Berberine-${FULL_VERSION}-arm64.dmg"
DL_URL="https://dl.berberine.app/${R2_KEY}"

echo "==> Uploading DMG to R2..."
# Use AWS CLI with R2 endpoint
aws s3 cp "$DMG_PATH" "s3://${R2_BUCKET}/${R2_KEY}" \
  --endpoint-url "$R2_ENDPOINT" \
  --no-progress

# Verify upload
echo "==> Verifying upload..."
UPLOADED_SIZE=$(aws s3api head-object \
  --bucket "$R2_BUCKET" \
  --key "$R2_KEY" \
  --endpoint-url "$R2_ENDPOINT" \
  --query 'ContentLength' \
  --output text)

if [[ "$UPLOADED_SIZE" != "$DMG_SIZE" ]]; then
  echo "ERROR: Upload verification failed (size mismatch)" >&2
  exit 1
fi

echo "Upload verified: $DL_URL"

# Generate electron-updater manifest (latest-mac.yml)
echo "==> Writing latest-mac.yml..."
RELEASED_AT=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")

cat > "apps/desktop/out/latest-mac.yml" <<EOF
version: ${FULL_VERSION}
files:
  - url: ${DL_URL}
    sha512: ${DMG_SHA512}
    size: ${DMG_SIZE}
path: Berberine-${FULL_VERSION}-arm64.dmg
sha512: ${DMG_SHA512}
releaseDate: ${RELEASED_AT}
EOF

# Upload latest-mac.yml
aws s3 cp "apps/desktop/out/latest-mac.yml" "s3://${R2_BUCKET}/releases/mac/latest-mac.yml" \
  --endpoint-url "$R2_ENDPOINT" \
  --content-type "text/yaml" \
  --no-progress

echo "Uploaded latest-mac.yml"

# Generate latest.json for the download service
echo "==> Writing latest.json..."
cat > "apps/desktop/out/latest.json" <<EOF
{
  "version": "${FULL_VERSION}",
  "url": "${DL_URL}",
  "sha512": "${DMG_SHA512}",
  "size": ${DMG_SIZE},
  "released_at": "${RELEASED_AT}"
}
EOF

# Upload latest.json
aws s3 cp "apps/desktop/out/latest.json" "s3://${R2_BUCKET}/releases/mac/latest.json" \
  --endpoint-url "$R2_ENDPOINT" \
  --content-type "application/json" \
  --no-progress

echo "Uploaded latest.json"

echo ""
echo "==================================================="
echo "✅ Release complete!"
echo "==================================================="
echo "Version:      ${FULL_VERSION}"
echo "DMG:          ${DMG_PATH}"
echo "Download URL: ${DL_URL}"
echo "SHA-512:      ${DMG_SHA512}"
echo "Size:         ${DMG_SIZE} bytes"
echo "==================================================="
