#!/usr/bin/env bash
# Build an APK and verify its signature and alignment without Gradle.
# The first build downloads JARs from Maven Central and checks their SHA-256 digests.
# Requires JDK 17 or 21, zip, unzip, curl, OpenSSL, Android SDK Platform 36 and Build Tools 36.0.0.
# Build on macOS with ANDROID_HOME="$HOME/Library/Android/sdk" ./build.sh
# Verify an existing APK with ./build.sh verify /path/to/Cielo.apk
# For an external keystore, set CIELO_KEYSTORE, CIELO_ALIAS and CIELO_STORE_PASS.
# If the key has a separate password, also set CIELO_KEY_PASS.
set -euo pipefail
export LC_ALL=C TZ=UTC
caller="$PWD"
cd "$(dirname "$0")"
src="$PWD/app/src/main"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [[ -z "$sdk" ]]; then
    for path in "$HOME/Library/Android/sdk" "$HOME/Android/Sdk" /tmp/cielo-sdk; do
        if [[ -O "$path" && -f "$path/platforms/android-36/android.jar" ]]; then
            sdk="$path"
            break
        fi
    done
fi
bt="$sdk/build-tools/36.0.0"
android="$sdk/platforms/android-36/android.jar"
if [[ ! -x "$bt/aapt2" || ! -r "$android" ]]; then
    echo 'Set ANDROID_HOME to the SDK directory containing Android Platform 36 and Build Tools 36.0.0.' >&2
    exit 1
fi
if [[ -n "${JAVA_HOME:-}" ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
out="$PWD/build"
verify_apk() {
    "$bt/apksigner" verify --verbose --print-certs "$1"
    "$bt/zipalign" -c -p 4 "$1"
    "$bt/aapt" dump badging "$1" | grep -E '^(package:|sdkVersion:|targetSdkVersion:|launchable-activity:)'
    openssl dgst -sha256 "$1"
}
if [[ "${1:-}" == verify ]]; then
    cd "$caller"
    verify_apk "${2:-$out/Cielo.apk}"
    exit
elif [[ $# -gt 0 ]]; then
    echo 'Usage: ./build.sh [verify [file.apk]]' >&2
    exit 1
fi
# The Play-only temporary copy contains the compiled assets and no sources.
if [[ -d web ]]; then bash tools/compile.sh; fi
test -s "$src/assets/core.js" && test -s "$src/assets/app.js" || {
    echo 'Compile the shared client first.' >&2
    exit 1
}
mkdir -p "$out"
tmp="$(mktemp -d "$out/.tmp.XXXXXXXX")"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{gen,classes,dex}
# Keep dependencies outside the source tree and verify cached copies before use.
cache="${XDG_CACHE_HOME:-$HOME/.cache}/cielo-kvm"
mkdir -p "$cache"
deps=()
classpath="$android"
check_sha256() {
    [[ -f "$1" ]] && [[ "$(openssl dgst -sha256 -r < "$1" | cut -d' ' -f1)" == "$2" ]]
}
while read -r hash artifact; do
    filename="${artifact##*/}"
    jar="$cache/$filename"
    if ! check_sha256 "$jar" "$hash"; then
        # Shared CI addresses can hit Maven Central's rate limit. Verify the
        # same pinned digest regardless of which endpoint serves the file.
        curl -fsS --proto '=https' --connect-timeout 15 --max-time 90 \
            "https://maven-central.storage-download.googleapis.com/maven2/$artifact" -o "$tmp/$filename" ||
        curl -fsS --retry 2 --proto '=https' --connect-timeout 15 --max-time 90 \
            "https://repo.maven.apache.org/maven2/$artifact" -o "$tmp/$filename"
        if ! check_sha256 "$tmp/$filename" "$hash"; then
            echo "SHA-256 checksum mismatch for $filename." >&2
            exit 1
        fi
        mv -f "$tmp/$filename" "$jar"
    fi
    deps+=("$jar")
    classpath="$classpath:$jar"
done < tools/dependencies.lock
unzip -q "$cache/okhttp-4.12.0.jar" 'okhttp3/internal/publicsuffix/publicsuffixes.gz' 'okhttp3/internal/publicsuffix/NOTICE' -d "$tmp/dex"
cp -R THIRD_PARTY "$tmp/dex/"
inputs=()
if [[ -d "$src/res" ]]; then
    "$bt/aapt2" compile --dir "$src/res" -o "$tmp/resources.zip"
    inputs+=("$tmp/resources.zip")
fi
if [[ -d "$src/assets" ]]; then inputs+=(-A "$src/assets"); fi
"$bt/aapt2" link -o "$tmp/base.apk" --manifest "$src/AndroidManifest.xml" \
    --java "$tmp/gen" -I "$android" --auto-add-overlay "${inputs[@]}"
shopt -s nullglob
sources=()
while IFS= read -r -d '' path; do
    sources+=("$path")
done < <(find "$src/java" "$tmp/gen" -type f -name '*.java' -print0 | sort -z)
java -m jdk.compiler/com.sun.tools.javac.Main -encoding UTF-8 -g:source,lines \
    -source 17 -target 17 -Xlint:-options -proc:none -cp "$classpath" -d "$tmp/classes" "${sources[@]}"
(
    cd "$tmp/classes"
    find . -name '*.class' -print | sort > "$tmp/classes.txt"
    "$bt/d8" --release --min-api 28 --lib "$android" --output "$tmp/dex" @"$tmp/classes.txt" "${deps[@]}"
    cd "$tmp/dex"
    touch -t 200001010000.00 classes*.dex
    zip -Xq "$tmp/base.apk" classes*.dex
    find THIRD_PARTY okhttp3 -type f -exec touch -t 200001010000.00 {} +
    find THIRD_PARTY okhttp3 -type f -print | sort | zip -Xq "$tmp/base.apk" -@
)
"$bt/zipalign" -f -p 4 "$tmp/base.apk" "$tmp/aligned.apk"
if [[ "${CIELO_UNSIGNED:-}" == 1 ]]; then
    mv -f "$tmp/aligned.apk" "$out/Cielo-unsigned.apk"
    exit 0
fi
if [[ -n "${CIELO_KEYSTORE:-}" ]]; then
    : "${CIELO_ALIAS:?CIELO_ALIAS is required}" "${CIELO_STORE_PASS:?CIELO_STORE_PASS is required}"
    export CIELO_KEY_PASS="${CIELO_KEY_PASS:-$CIELO_STORE_PASS}"
else
    # Keep the private signing key outside the source tree.
    keydir="${XDG_CONFIG_HOME:-$HOME/.config}/cielo-kvm"
    CIELO_KEYSTORE="$keydir/local.p12"
    CIELO_ALIAS=cielo
    if [[ ! -e "$CIELO_KEYSTORE" ]]; then
        (
            umask 077
            mkdir -p "$keydir"
            if [[ ! -e "$keydir/password" ]]; then
                openssl rand -hex 32 > "$keydir/password"
            fi
            keytool -genkeypair -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10000 \
                -keystore "$CIELO_KEYSTORE" -alias "$CIELO_ALIAS" -storepass:file "$keydir/password" \
                -dname 'CN=Cielo KVM Local'
        )
    fi
    export CIELO_STORE_PASS="$(cat "$keydir/password")"
    export CIELO_KEY_PASS="$CIELO_STORE_PASS"
fi
"$bt/apksigner" sign --ks "$CIELO_KEYSTORE" --ks-key-alias "$CIELO_ALIAS" \
    --ks-pass env:CIELO_STORE_PASS --key-pass env:CIELO_KEY_PASS --alignment-preserved true --v1-signing-enabled false --v4-signing-enabled false \
    --out "$tmp/Cielo.apk" "$tmp/aligned.apk"
unset CIELO_STORE_PASS CIELO_KEY_PASS
verify_apk "$tmp/Cielo.apk"
mv -f "$tmp/Cielo.apk" "$out/Cielo.apk"
echo "Verified APK at $out/Cielo.apk"
