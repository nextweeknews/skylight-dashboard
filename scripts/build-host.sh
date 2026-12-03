#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_JAR:?Path to the API 33 android.jar}"
: "${ANDROID_BUILD_TOOLS:?Path to the Android build-tools directory}"
: "${ANDROID_SIGNING_KEY:?Path to the private DER signing key}"
: "${ANDROID_SIGNING_CERT:?Path to the signing certificate}"
: "${APK_OUTPUT:?Absolute output APK path}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes" "$tmp/dex" "$tmp/assets"
scripts/bundle.sh "${1:-local}"
cp board.zip "$tmp/assets/"
javac -source 8 -target 8 -bootclasspath "$ANDROID_BUILD_TOOLS/core-lambda-stubs.jar:$ANDROID_JAR" -d "$tmp/classes" android/src/household/skylight/board/*.java
jar cf "$tmp/app.jar" -C "$tmp/classes" .
"$ANDROID_BUILD_TOOLS/d8" --release --lib "$ANDROID_JAR" --min-api 33 --output "$tmp/dex" "$tmp/app.jar"
"$ANDROID_BUILD_TOOLS/aapt2" link -o "$tmp/app.apk" --manifest android/AndroidManifest.xml -I "$ANDROID_JAR" -A "$tmp/assets"
(cd "$tmp/dex" && zip -q "$tmp/app.apk" classes.dex)
"$ANDROID_BUILD_TOOLS/zipalign" -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" sign --key "$ANDROID_SIGNING_KEY" --cert "$ANDROID_SIGNING_CERT" --v4-signing-enabled false --out "$APK_OUTPUT" "$tmp/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" verify "$APK_OUTPUT"
