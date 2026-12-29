#!/usr/bin/env bash
# Sign only the unsigned APK from the build job, on a fresh release runner.
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Missing Android SDK}" "${RUNNER_TEMP:?Missing runner temporary directory}"
: "${CIELO_ANDROID_KEYSTORE_B64:?Missing CIELO_ANDROID_KEYSTORE_B64}"
: "${CIELO_ANDROID_STORE_PASSWORD:?Missing CIELO_ANDROID_STORE_PASSWORD}"
: "${EXPECTED_APK_SHA256:?Missing unsigned APK hash}"
# Only keytool and apksigner need the password. Keep it out of arguments and logs.
export -n CIELO_ANDROID_STORE_PASSWORD CIELO_ANDROID_KEYSTORE_B64
bt="$ANDROID_HOME/build-tools/36.0.0"
version="$(cat release/version.txt)"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "$EXPECTED_APK_SHA256" =~ ^[a-f0-9]{64}$ ]]
apk=build/Cielo-unsigned.apk
out="build/Cielo-KVM-$version-Android.apk"
printf '%s  %s\n' "$EXPECTED_APK_SHA256" "$apk" | sha256sum --check -
test "$version" = "$(jq -er .version mac/package.json)"
info="$("$bt/aapt" dump badging "$apk")"
[[ "$info" == "package: name='dev.cielo.kvm.client' "* ]]
[[ "${info%%$'\n'*}" == *" versionName='$version' "* ]]
meta="release/android/$version"
if [[ -d "$meta" ]]; then
    sha256sum --check "$meta/unsigned.sha256"
fi
work="$(mktemp -d "$RUNNER_TEMP/cielo-sign.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
printf '%s' "$CIELO_ANDROID_KEYSTORE_B64" | base64 --decode > "$work/release.p12"
unset CIELO_ANDROID_KEYSTORE_B64
# Stop before signing if an unrelated keystore was configured.
export CIELO_ANDROID_STORE_PASSWORD
cert="$(keytool -exportcert -keystore "$work/release.p12" -storetype PKCS12 -alias cielo \
    -storepass:env CIELO_ANDROID_STORE_PASSWORD | sha256sum)"
[[ "${cert%% *}" == "$(cat release/android/signer.sha256)" ]] || {
    echo 'Unexpected Android signing certificate.' >&2
    exit 1
}
"$bt/apksigner" sign --ks "$work/release.p12" --ks-type PKCS12 --ks-key-alias cielo \
    --ks-pass env:CIELO_ANDROID_STORE_PASSWORD --key-pass env:CIELO_ANDROID_STORE_PASSWORD \
    --alignment-preserved true --v1-signing-enabled false --v4-signing-enabled false \
    --out "$work/signed.apk" "$apk"
unset CIELO_ANDROID_STORE_PASSWORD
mv "$work/signed.apk" "$out"
