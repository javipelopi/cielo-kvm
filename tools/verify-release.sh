#!/usr/bin/env bash
# Only public signing metadata is used by Actions. Any build difference stops publication.
set -euo pipefail
cd "$(dirname "$0")/.."
version="$(cat release/version.txt)"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
test "$version" = "$(node -p "require('./mac/package.json').version")"
meta="release/android/$version"
sha256sum --check "$meta/unsigned.sha256"
python -m pip install 'click>=8,<9'
echo 'apksigcopier==1.1.1 --hash=sha256:0834bb7d6f3607bb0994cf8cd2e26b8f0c9d481e13b75872e0fa9cec052e519b' |
  python -m pip install --no-deps --require-hashes --only-binary=:all: -r /dev/stdin
out="build/Cielo-KVM-$version-Android.apk"
APKSIGCOPIER_SKIP_REALIGNMENT=1 apksigcopier patch "$meta" build/Cielo-unsigned.apk "$out"
./build.sh verify "$out" | tee build/verification.txt
grep -Fq "certificate SHA-256 digest: a5adc18b1ff16ba2c94a77628de1f7f71080977eddcb2528958bd7f961ef49f4" build/verification.txt
grep -Fq "name='dev.cielo.kvm.next'" build/verification.txt
grep -Fq "versionName='$version'" build/verification.txt
sha256sum --check "$meta/signed.sha256"
