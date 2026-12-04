#!/bin/bash
# Builds and signs the host app on this Mac and publishes it as a GitHub release tagged host-VERSIONCODE. The Skylight
# finds it at its next 15-minute check and installs it itself (android/src/household/skylight/board/HostUpdate.java).
# Raise android:versionCode (and versionName) in android/AndroidManifest.xml for each release, commit, push, then run.
# The signing key never leaves this Mac; only the signed APK is uploaded.
set -euo pipefail
cd "$(dirname "$0")/.."
code=$(sed -n 's/.*android:versionCode="\([0-9]*\)".*/\1/p' android/AndroidManifest.xml)
name=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' android/AndroidManifest.xml)
tag="host-$code"
if gh release view "$tag" >/dev/null 2>&1; then
  echo "$tag is already published. Raise android:versionCode in android/AndroidManifest.xml first." >&2; exit 1
fi
if [ -n "$(git status --porcelain -- android scripts/build-host.sh)" ]; then
  echo "Commit the host changes first, so the release matches a commit." >&2; exit 1
fi
git fetch -q origin main
if ! git merge-base --is-ancestor HEAD origin/main; then
  echo "Push this commit to main first." >&2; exit 1
fi

: "${JAVA_HOME:=/opt/homebrew/opt/openjdk@17}"
: "${ANDROID_SDK:=/opt/homebrew/share/android-commandlinetools}"
: "${ANDROID_JAR:=$ANDROID_SDK/platforms/android-33/android.jar}"
: "${ANDROID_BUILD_TOOLS:=$ANDROID_SDK/build-tools/35.0.0}"
: "${ANDROID_SIGNING_KEY:=$HOME/.config/lakeview-board-signing/key.pk8}"
: "${ANDROID_SIGNING_CERT:=$HOME/.config/lakeview-board-signing/cert.der}"
export JAVA_HOME ANDROID_JAR ANDROID_BUILD_TOOLS ANDROID_SIGNING_KEY ANDROID_SIGNING_CERT PATH="$JAVA_HOME/bin:$PATH"
export APK_OUTPUT="$PWD/lakeview-board-host.apk"
scripts/build-host.sh "$tag"

# A prerelease that is never "latest", so the web bundle's check (releases/latest) keeps finding board releases.
gh release create "$tag" "$APK_OUTPUT" --target "$(git rev-parse HEAD)" --title "Lakeview Board host $name" \
  --notes "Host app $name (version code $code). The Skylight installs it on its own at its next check." --prerelease --latest=false
echo "Published $tag. The Skylight installs it within about 15 minutes; the setup tool's status shows hostUpdate."
