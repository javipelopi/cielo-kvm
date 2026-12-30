#!/usr/bin/env bash
# Test a disposable copy of the exact release APK on a new x86_64 AVD.
# Never install either of these debug-signed APKs on an attached personal device.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME}"
api="${1:-}"
case "$api" in
    34|36|--compile-only) ;;
    *) echo "Usage: bash tools/emulator.sh 34|36|--compile-only" >&2; exit 2 ;;
esac
bt="$ANDROID_HOME/build-tools/36.0.0"
platform="$ANDROID_HOME/platforms/android-36/android.jar"
apk="$PWD/build/Cielo-unsigned.apk"
test -s "$apk"
if [[ -n "${EXPECTED_APK_SHA256:-}" ]]; then
    echo "$EXPECTED_APK_SHA256  $apk" | sha256sum -c -
fi

tmp="$(mktemp -d)"
emulator_pid=""
cleanup() {
    status=$?
    trap - EXIT
    set +e
    if [[ -n "$emulator_pid" ]]; then
        if [[ "$status" != 0 ]]; then
            tail -80 "$tmp/emulator.log"
        fi
        if [[ "$status" != 0 ]] && kill -0 "$emulator_pid" 2>/dev/null; then
            timeout 10 adb shell dumpsys webviewupdate
            timeout 10 adb logcat -d -t 160 AndroidRuntime:E chromium:I ActivityTaskManager:W '*:S'
        fi
        if kill -0 "$emulator_pid" 2>/dev/null; then
            timeout 10 adb emu kill >/dev/null
            kill "$emulator_pid" 2>/dev/null
        fi
    fi
    rm -rf "$tmp"
    exit "$status"
}
trap cleanup EXIT
mkdir -p "$tmp/classes" "$tmp/dex"
"$bt/aapt2" link -o "$tmp/base.apk" --manifest tests/emulator/AndroidManifest.xml -I "$platform"
java -m jdk.compiler/com.sun.tools.javac.Main -encoding UTF-8 -proc:none -source 17 -target 17 \
    -Xlint:-options -cp "$platform" -d "$tmp/classes" tests/emulator/Smoke.java
"$bt/d8" --release --min-api 28 --lib "$platform" --output "$tmp/dex" "$tmp/classes"/dev/cielo/kvm/smoke/*.class
(cd "$tmp/dex" && zip -Xq "$tmp/base.apk" classes.dex)
"$bt/zipalign" -p 4 "$tmp/base.apk" "$tmp/instrumentation.apk"

# One ephemeral identity for the test process and the target. Never use
# credentials from the signing environment or modify the original artifact.
openssl rand -hex 32 > "$tmp/pass"
keytool -genkeypair -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 2 \
    -keystore "$tmp/ci.p12" -alias smoke -storepass:file "$tmp/pass" -dname 'CN=Cielo Emulator Only'
sign_copy() {
    "$bt/apksigner" sign --ks "$tmp/ci.p12" --ks-pass "file:$tmp/pass" \
        --v4-signing-enabled false --out "$2" "$1"
    "$bt/apksigner" verify "$2"
}
sign_copy "$apk" "$tmp/client.apk"
sign_copy "$tmp/instrumentation.apk" "$tmp/test.apk"
if [[ "$api" == --compile-only ]]; then
    "$bt/aapt" dump xmltree "$tmp/test.apk" AndroidManifest.xml
    exit
fi

export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
export ANDROID_AVD_HOME="$tmp/avd"
mkdir -p "$ANDROID_AVD_HOME"
test -r /dev/kvm && test -w /dev/kvm || { echo "Linux KVM acceleration is required" >&2; exit 1; }
name="cielo-api-$api"
image="system-images;android-$api;google_apis;x86_64"
for attempt in 1 2 3; do
    if sdkmanager --install emulator "$image"; then break; fi
    if [[ $attempt == 3 ]]; then exit 1; fi
    sleep 5
done
echo no | avdmanager create avd -n "$name" -k "$image" -d pixel_6
adb start-server
export ANDROID_SERIAL=emulator-5574
if adb devices | grep -q "^$ANDROID_SERIAL[[:space:]]"; then
    echo "Emulator port 5574 already in use" >&2
    exit 1
fi
# The hosted x86_64 API 36 image crashes in SwiftShader while the first
# WebView surfaces are created. Exercise the same APK using Mesa instead.
renderer=swiftshader
if [[ "$api" == 36 ]]; then renderer=lavapipe; fi
echo "Running Android API $api with $renderer"
emulator -avd "$name" -port 5574 -accel on -cores 2 -memory 2048 -no-window -no-snapshot \
    -no-audio -no-boot-anim -no-metrics -gpu "$renderer" -camera-front none -camera-back none \
    > "$tmp/emulator.log" 2>&1 &
emulator_pid=$!
deadline=$((SECONDS + 300))
while [[ "$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != 1 ]]; do
    kill -0 "$emulator_pid"
    if (( SECONDS >= deadline )); then echo "Emulator boot timed out" >&2; exit 1; fi
    sleep 3
done
[[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" == "$api" ]]
# The framework may signal boot completion while package services are still
# initializing. Wait for the package manager before installing the fixtures.
timeout 45 bash -c 'until adb shell pm path android 2>/dev/null | grep -q "^package:"; do sleep 2; done'
adb shell wm dismiss-keyguard
adb shell dumpsys webviewupdate
run_smoke() {
    timeout 220 adb shell am instrument -w -r -e phase "$1" dev.cielo.kvm.smoke/.Smoke |
        tr -d '\r' | tee "$tmp/results"
    grep -Fxq 'INSTRUMENTATION_RESULT: cielo=PASS' "$tmp/results"
    grep -Fxq 'INSTRUMENTATION_CODE: -1' "$tmp/results"
}
if [[ -n "${CIELO_UPGRADE_FROM:-}" ]]; then
    sign_copy "$CIELO_UPGRADE_FROM" "$tmp/previous.apk"
    timeout 75 adb install -t "$tmp/previous.apk"
    timeout 75 adb install -t "$tmp/test.apk"
    run_smoke seed
    timeout 75 adb install -r -t "$tmp/client.apk"
    run_smoke upgrade
else
    timeout 75 adb install -t "$tmp/client.apk"
    timeout 75 adb install -t "$tmp/test.apk"
    run_smoke clean
fi
