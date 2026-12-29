#!/usr/bin/env bash
# Check runner signatures and support detached verification of archived builds.
set -euo pipefail
cd "$(dirname "$0")/.."
version="$(cat release/version.txt)"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
test "$version" = "$(node -p "require('./mac/package.json').version")"
meta="release/android/$version"
out="build/Cielo-KVM-$version-Android.apk"
case "${1:-}" in
  --signed) ;; # The release runner has already signed the APK.
  "")
    sha256sum --check "$meta/unsigned.sha256"
    python -m pip install 'click>=8,<9'
    echo 'apksigcopier==1.1.1 --hash=sha256:0834bb7d6f3607bb0994cf8cd2e26b8f0c9d481e13b75872e0fa9cec052e519b' |
      python -m pip install --no-deps --require-hashes --only-binary=:all: -r /dev/stdin
    APKSIGCOPIER_SKIP_REALIGNMENT=1 apksigcopier patch "$meta" build/Cielo-unsigned.apk "$out"
    ;;
  *) echo 'Usage: bash tools/verify-release.sh [--signed]' >&2; exit 2 ;;
esac
./build.sh verify "$out" | tee build/verification.txt
signer="$(cat release/android/signer.sha256)"
[[ "$signer" =~ ^[0-9a-f]{64}$ ]]
test "$(grep -c '^Signer #[0-9]* certificate SHA-256 digest:' build/verification.txt)" = 1
grep -Fxq "Signer #1 certificate SHA-256 digest: $signer" build/verification.txt
grep -Fq "name='dev.cielo.kvm.client'" build/verification.txt
grep -Fq "versionName='$version'" build/verification.txt
if [[ -d "$meta" ]]; then
    sha256sum --check "$meta/signed.sha256"
fi
