#!/usr/bin/env bash
# Rebuild with Play-only network restrictions. Keep upload credentials out of builds.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME}"
root=$PWD
version=$(cat release/version.txt)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
tool="${BUNDLETOOL:-$work/bundletool.jar}"
if [[ -z "${BUNDLETOOL:-}" ]]; then
    curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' \
        https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar -o "$tool"
fi
echo "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29  $tool" | sha256sum -c
tool=$(realpath "$tool")
mkdir -p build "$work/tools" "$work/module"
bash tools/compile.sh
cp -R app THIRD_PARTY build.sh "$work/"
cp tools/dependencies.lock "$work/tools/"
cd "$work"
sed -i 's/android:usesCleartextTraffic="true"/android:usesCleartextTraffic="false"/' app/src/main/AndroidManifest.xml
echo https > app/src/main/assets/PLAY_DISTRIBUTION
cp app/src/play/java/dev/cielo/kvm/ApkUpdates.java app/src/main/java/dev/cielo/kvm/
CIELO_UNSIGNED=1 bash build.sh
"$ANDROID_HOME/build-tools/36.0.0/aapt2" convert --output-format proto -o proto.apk build/Cielo-unsigned.apk
python3 - <<'PY'
from zipfile import ZipFile, ZIP_DEFLATED
with ZipFile("proto.apk") as apk, ZipFile("base.zip", "w", ZIP_DEFLATED) as base:
    for name in sorted(apk.namelist()):
        if name.endswith("/"):
            continue
        if name == "AndroidManifest.xml":
            dest = "manifest/" + name
        elif name.startswith("classes") and name.endswith(".dex"):
            dest = "dex/" + name
        elif name.startswith(("res/", "assets/", "lib/")) or name == "resources.pb":
            dest = name
        else:
            dest = "root/" + name
        base.writestr(dest, apk.read(name))
PY
java -jar "$tool" build-bundle --modules=base.zip --output=play.aab
java -jar "$tool" validate --bundle=play.aab
java -jar "$tool" dump manifest --bundle=play.aab > manifest.xml
python3 - "$version" <<'PY'
import sys
from zipfile import ZipFile
import xml.etree.ElementTree as ET
a = "{http://schemas.android.com/apk/res/android}"
m = ET.parse("manifest.xml").getroot()
assert m.get("package") == "dev.cielo.kvm.client" and m.get(a + "versionName") == sys.argv[1]
assert m.find("application").get(a + "usesCleartextTraffic") == "false"
with ZipFile("play.aab") as z:
    assert z.read("base/assets/PLAY_DISTRIBUTION") == b"https\n"
    assert z.read("base/assets/release.txt").strip().decode() in (sys.argv[1], sys.argv[1] + "-final")
    for name in z.namelist():
        if name.endswith(".dex"):
            assert b"api.github.com/repos/javipelopi/cielo-kvm/releases" not in z.read(name)
    for path in ["base/dex/classes.dex", "base/assets/index.html", "base/resources.pb"]:
        assert z.getinfo(path).file_size
PY
mv play.aab "$root/build/Cielo-KVM-$version-Play-unsigned.aab"
