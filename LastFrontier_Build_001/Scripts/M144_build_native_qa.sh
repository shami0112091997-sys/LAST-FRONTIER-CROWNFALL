#!/usr/bin/env bash
# Build a development APK from the isolated M143 source. No downloads, signing keys, installs or uploads.
set -euo pipefail
fail() { printf 'CROWNFALL_QA_BLOCKED=%s\n' "$1" >&2; exit 2; }
(( $# == 4 )) || fail 'USAGE_engine-root_M143-project-directory_SDK-root_new-output-directory'
engine="$(realpath -e -- "$1")" || fail ENGINE_ROOT_MISSING
project="$(realpath -e -- "$2")" || fail PROJECT_DIRECTORY_MISSING
sdk="$(realpath -e -- "$3")" || fail SDK_ROOT_MISSING
out="$(realpath -m -- "$4")"
case "$out/" in "$project/"*|"$engine/"*|"$sdk/"*) fail OUTPUT_NOT_ISOLATED ;; esac
[[ ! -e "$out" ]] || fail OUTPUT_MUST_BE_NEW
uat="$engine/Engine/Build/BatchFiles/RunUAT.sh"
[[ -x "$uat" && -s "$engine/Engine/Build/Build.version" ]] || fail UE_BUILD_TOOLS_MISSING
python3 - "$engine/Engine/Build/Build.version" <<'PY' || fail ENGINE_NOT_58
import json,sys
with open(sys.argv[1],encoding="utf-8-sig") as f:
    v=json.load(f)
if (v["MajorVersion"],v["MinorVersion"]) != (5,8):
    sys.exit(1)
PY
[[ -s "$engine/Engine/Content/Maps/Entry.umap" ]] || fail ENGINE_ENTRY_MAP_MISSING
[[ -d "$engine/Engine/Platforms/Android" || -d "$engine/Engine/Source/Runtime/Android" ]] || fail ENGINE_ANDROID_SUPPORT_MISSING
[[ -s "$sdk/platforms/android-36/android.jar" ]] || fail ANDROID_API_36_MISSING
ndk="$sdk/ndk/27.2.12479018"
[[ -x "$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/clang++" ]] || fail NDK_R27C_MISSING
build_tools="$sdk/build-tools/35.0.1"
[[ -x "$build_tools/aapt" && -x "$build_tools/apksigner" ]] || fail BUILD_TOOLS_35_0_1_MISSING
[[ -n "${JAVA_HOME:-}" && -x "$JAVA_HOME/bin/java" ]] || fail JDK_NOT_CONFIGURED
"$JAVA_HOME/bin/java" -version 2>&1 | grep -qE 'version "21([."-])' || fail JDK_21_REQUIRED
config="$project/Config/DefaultEngine.ini"
ini="$project/Config/DefaultGame.ini"
descriptor="$project/LastFrontier.uproject"
[[ -f "$config" && -f "$descriptor" && -f "$ini" ]] || fail PROJECT_FILES_MISSING
for setting in PackageName=com.crownfall.stronghold.nativeqa StoreVersion=1 bEnableBundle=False bPackageDataInsideApk=True GameDefaultMap=/Engine/Maps/Entry; do
  [[ "$(grep -Fxc "$setting" "$config" || true)" == 1 ]] || fail NOT_ISOLATED_NATIVE_QA_CONFIG
done
grep -Fxq '+MapsToCook=(FilePath="/Engine/Maps/Entry")' "$ini" || fail QA_COOK_MAP_NOT_CONFIGURED
if grep -q '/Game/Maps/TestMap' "$config" "$ini"; then fail HISTORICAL_MAP_REFERENCE_FOUND; fi
if find "$project/Content" -type f -iname '*.umap' -print -quit | grep -q .; then fail UNEXPECTED_PROJECT_MAP; fi
for stale in Binaries Intermediate Saved; do
  [[ ! -e "$project/$stale" && ! -L "$project/$stale" ]] || fail PROJECT_MUST_BE_FRESHLY_EXTRACTED
done
mkdir -- "$out"
export ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk" NDKROOT="$ndk" NDK_ROOT="$ndk"
echo "CROWNFALL_QA_UAT_STARTED"
(
  cd -- "$engine"
  "$uat" BuildCookRun -project="$descriptor" -noP4 -build -cook     -map=/Engine/Maps/Entry -stage -pak -package -archive -archivedirectory="$out/archive"     -platform=Android -cookflavor=ASTC -clientconfig=Development     -unattended -ddc=noshared -skipzenstore -utf8output
) 2>&1 | tee "$out/BuildCookRun.log"
[[ -d "$out/archive" ]] || fail APK_ARCHIVE_MISSING
mapfile -d '' -t apks < <(find "$out/archive" -type f -iname '*.apk' -print0)
(( ${#apks[@]} == 1 )) || fail EXPECTED_ONE_STANDALONE_APK
apk="${apks[0]}"
meta="$("$build_tools/aapt" dump badging "$apk")"
grep -qE "^package: name='com\.crownfall\.stronghold\.nativeqa' versionCode='1' " <<< "$meta" || fail PACKAGE_IDENTITY_MISMATCH
unzip -tq "$apk" > "$out/APKStructure.log"
"$build_tools/apksigner" verify "$apk"
sha256sum "$apk" > "$out/APK-SHA256.txt"
echo 'CROWNFALL_QA_APK_BUILT_AND_VERIFIED; ANDROID_DEVICE_LAUNCH_NOT_TESTED'
