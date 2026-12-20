#!/bin/bash
# Builds the iPhone app from this checkout with App Store signing, and can send it to TestFlight.
# It uses Xcode only (no EAS): the Apple account that is signed in to Xcode makes the certificate and
# the profiles. It opens no window. See "TestFlight build with Xcode only" in apps/mobile/README.md.
#
#   CODEBOT_APPLE_TEAM_ID=<team id> scripts/mobile-testflight.sh            build the IPA only
#   CODEBOT_APPLE_TEAM_ID=<team id> scripts/mobile-testflight.sh --upload   build, then upload
#
# When the export or the upload fails, the archive stays in the output folder. Add --use-archive to
# export it again without a new build.
#
# Optional variables:
#   CODEBOT_IOS_BUILD_NUMBER    build number; the default is the UTC time (YYYYMMDDHHMM)
#   CODEBOT_TESTFLIGHT_OUT      folder for the IPA; the default is ~/Library/Caches/codebot-testflight
#   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH
#                               App Store Connect API key (.p8 file); with none, Xcode's account is used
set -euo pipefail

upload=0
use_archive=0
for arg in "$@"; do
  case "$arg" in
    --upload) upload=1 ;;
    --use-archive) use_archive=1 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

team="${CODEBOT_APPLE_TEAM_ID:?Set CODEBOT_APPLE_TEAM_ID to the Apple team that signs the app}"
build_number="${CODEBOT_IOS_BUILD_NUMBER:-$(date -u +%Y%m%d%H%M)}"
out="${CODEBOT_TESTFLIGHT_OUT:-$HOME/Library/Caches/codebot-testflight}"

root="$(cd "$(dirname "$0")/.." && pwd)"
mobile="$root/apps/mobile"
ios="$mobile/ios"
archive="$out/CodeBot.xcarchive"

export LANG=en_US.UTF-8
export EXPO_PUBLIC_APP_ENV=production
export CI=1
export EXPO_NO_TELEMETRY=1

auth=()
if [[ -n "${ASC_KEY_ID:-}" && -n "${ASC_ISSUER_ID:-}" && -n "${ASC_KEY_PATH:-}" ]]; then
  auth=(-authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID" -authenticationKeyPath "$ASC_KEY_PATH")
fi

mkdir -p "$out"
rm -rf "$out/export" "$out/upload"

if [[ "$use_archive" == 1 ]]; then
  [[ -d "$archive" ]] || { echo "No archive at $archive" >&2; exit 1; }
  build_number="$(/usr/libexec/PlistBuddy -c "Print :ApplicationProperties:CFBundleVersion" "$archive/Info.plist")"
else
rm -rf "$archive"
cd "$root"
bun install --frozen-lockfile

cd "$mobile"
bunx expo prebuild --platform ios --clean --no-install
(cd "$ios" && pod install)

# Expo writes a fixed build number into some Info.plist files; the other targets read the build setting.
for plist in "$ios"/*/Info.plist; do
  if /usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "$plist" >/dev/null 2>&1; then
    /usr/libexec/PlistBuddy -c "Set :CFBundleVersion $build_number" "$plist"
  fi
done

nice -n 15 xcodebuild archive \
  -workspace "$ios/CodeBot.xcworkspace" \
  -scheme CodeBot \
  -configuration Release \
  -destination "generic/platform=iOS" \
  -archivePath "$archive" \
  -derivedDataPath "$out/DerivedData" \
  -allowProvisioningUpdates \
  ${auth[@]+"${auth[@]}"} \
  DEVELOPMENT_TEAM="$team" \
  CURRENT_PROJECT_VERSION="$build_number" \
  -quiet
rm -rf "$out/DerivedData"
fi

export_options() {
  cat >"$out/$1.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$1</string>
  <key>teamID</key><string>$team</string>
  <key>signingStyle</key><string>automatic</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
  <key>uploadSymbols</key><true/>
</dict>
</plist>
PLIST
}

export_archive() {
  export_options "$1"
  nice -n 15 xcodebuild -exportArchive \
    -archivePath "$archive" \
    -exportOptionsPlist "$out/$1.plist" \
    -exportPath "$out/$1" \
    -allowProvisioningUpdates \
    ${auth[@]+"${auth[@]}"}
}

export_archive export
version="$(/usr/libexec/PlistBuddy -c "Print :ApplicationProperties:CFBundleShortVersionString" "$archive/Info.plist")"
ipa="$out/CodeBot-$version-$build_number.ipa"
mv "$out/export/"*.ipa "$ipa"
echo "IPA: $ipa (version $version, build $build_number)"

if [[ "$upload" == 1 ]]; then
  export_archive upload
  echo "Uploaded version $version, build $build_number. Apple processes it before it shows in TestFlight."
fi

rm -rf "$archive" "$out/DerivedData" "$out/export" "$out/upload" "$out/export.plist" "$out/upload.plist"
