#!/usr/bin/env bash
# Build a Play-only AAB in a clean directory. No APK installer code or upload credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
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
gradle="${GRADLE_ZIP:-$work/gradle.zip}"
if [[ -z "${GRADLE_ZIP:-}" ]]; then
    curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' \
        https://services.gradle.org/distributions/gradle-8.14.9-bin.zip -o "$gradle"
fi
echo "a74b0d619ee5e00f660528209c00d653b176ff2bdd98f449573c5817c74cb8ff  $gradle" | sha256sum -c
unzip -q "$gradle" -d "$work"
mkdir -p build "$work/src"
bash tools/compile.sh
cp -R app/src/main "$work/src/"
cp app/src/play/java/dev/cielo/kvm/ApkUpdates.java "$work/src/main/java/dev/cielo/kvm/"
mkdir -p "$work/src/main/resources"
cp -R THIRD_PARTY "$work/src/main/resources/"
cp tools/play.gradle "$work/build.gradle"
cp tools/dependencies.lock "$work/"
cd "$work"
echo "rootProject.name = 'cielo'" > settings.gradle
echo https > src/main/assets/PLAY_DISTRIBUTION
python3 - "$version" <<'PY'
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
uri = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", uri)
a = "{" + uri + "}"
file = Path("src/main/AndroidManifest.xml")
m = ET.parse(file).getroot()
package = m.attrib.pop("package")
version = m.attrib.pop(a + "versionName")
assert package == "dev.cielo.kvm.client" and version == sys.argv[1]
code = int(m.attrib.pop(a + "versionCode"))
sdk = m.find("uses-sdk")
assert sdk.get(a + "minSdkVersion") == "28" and sdk.get(a + "targetSdkVersion") == "36"
m.remove(sdk)
for permission in m.findall("uses-permission"):
    if permission.get(a + "name") in ("android.permission.REQUEST_INSTALL_PACKAGES",
                                     "android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION"):
        m.remove(permission)
app = m.find("application")
app.set(a + "usesCleartextTraffic", "false")
for receiver in app.findall("receiver"):
    if receiver.get(a + "name") == "dev.cielo.kvm.ApkUpdates$Result":
        app.remove(receiver)
ET.ElementTree(m).write(file, encoding="utf-8")
Path("gradle.properties").write_text(
    f"android.useAndroidX=true\ncieloVersion={sys.argv[1]}\ncieloCode={code}\norg.gradle.jvmargs=-Xmx3g\n")
PY
./gradle-8.14.9/bin/gradle --no-daemon --max-workers=2 bundleRelease
bundles=(build/outputs/bundle/release/*.aab)
[[ ${#bundles[@]} == 1 && -s "${bundles[0]}" ]]
bundle="${bundles[0]}"
java -jar "$tool" validate --bundle="$bundle"
java -jar "$tool" dump manifest --bundle="$bundle" > manifest.xml
python3 - "$version" "$bundle" <<'PY'
import sys
from zipfile import ZipFile
import xml.etree.ElementTree as ET
a = "{http://schemas.android.com/apk/res/android}"
m = ET.parse("manifest.xml").getroot()
assert m.get("package") == "dev.cielo.kvm.client" and m.get(a + "versionName") == sys.argv[1]
assert m.find("application").get(a + "usesCleartextTraffic") == "false"
for item in m.iter():
    assert item.get(a + "name") not in ("android.permission.REQUEST_INSTALL_PACKAGES",
                                        "android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION",
                                        "dev.cielo.kvm.ApkUpdates$Result")
with ZipFile(sys.argv[2]) as z:
    assert z.read("base/assets/PLAY_DISTRIBUTION") == b"https\n"
    assert z.read("base/assets/release.txt").strip().decode() in (sys.argv[1], sys.argv[1] + "-final")
    dex = b"".join(z.read(name) for name in z.namelist() if name.endswith(".dex"))
    assert b"api.github.com/repos/javipelopi/cielo-kvm/releases" not in dex
    assert b"dev/cielo/kvm/ApkUpdates$Result" not in dex
    assert b"com/google/android/play/core/appupdate/AppUpdateManagerFactory" in dex
    assert b"startUpdateFlowForResult" in dex
    for path in ["base/dex/classes.dex", "base/assets/index.html", "base/resources.pb"]:
        assert z.getinfo(path).file_size
PY
mv "$bundle" "$root/build/Cielo-KVM-$version-Play-unsigned.aab"
