# Developing and testing Cielo KVM 0.7.0

For connection instructions, see the [user guide](docs/guide.md). The [compatibility guide](docs/compatibility.md) lists the features available on each KVM and client platform.

## Build for Android

The Android client uses Java, native Android components and a locally bundled web interface. The Bash script builds an installable APK directly, without Gradle. Install JDK 17 or 21, Android SDK Platform 36, Android SDK Build Tools 36.0.0, curl, OpenSSL, zip and unzip.

On macOS, set the SDK path and run these commands from the project root.

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
bash build.sh
bash build.sh verify build/Cielo.apk
```

On Linux, the script also checks `$HOME/Android/Sdk`. The first build downloads the JARs listed in `tools/dependencies.lock` from Maven Central. The script verifies each SHA-256 digest, including for cached files. See `THIRD_PARTY` for licenses and notices.

The signed APK is written to `build/Cielo.apk`. The verification step checks the signature and ZIP alignment, then reports the signature schemes, including v3, the package name and Android SDK versions.

### Choose a signing key

For local builds, the script generates a key in `$XDG_CONFIG_HOME/cielo-kvm`, which defaults to `~/.config/cielo-kvm`. To use an existing signing identity, set `CIELO_KEYSTORE`, `CIELO_ALIAS` and `CIELO_STORE_PASS`. Set `CIELO_KEY_PASS` as well if the key and keystore passwords differ.

Keep the private key and its passwords outside the repository. The private key used to sign the distributed test APK is excluded from the source package. If you switch signing identities, you must uninstall the previous build of the same package first. Uninstalling erases local profiles, certificate fingerprints and saved credentials. To maintain your own update path, use your own signing key from the first installation and keep a secure backup.

## Build for desktop

Open the `mac` directory and follow the [desktop development instructions](mac/README.md). The Electron client shares its web assets with Android and uses the same code on macOS, Windows and Linux. The macOS test builds have ad hoc signatures and have not been notarized. The Windows build has no project-specific distribution signature.

## Components

- `MainActivity.java` manages the WebView, the internal `cielo.invalid` origin, permissions, document pickers and display changes. `ControlSurface.java` distinguishes mouse, touch and stylus events. `ExternalKeys.java` maps physical key positions.
- `Link.java` uses OkHttp for local connections, certificate verification, vendor-specific sign-in and WebSocket channels. `GlTools.java` restricts additional Comet operations to named commands. For JetKVM, HTTP requires an explicit HTTP address and user confirmation. On desktop, `mac/net.cjs` implements the transport and `mac/preload.cjs` exposes the bridge to the isolated renderer.
- `app.js` tracks session state. `tools.js` provides the compatibility list, shortcut editor and KVM-specific tools. `library.js` stores device names and connection preferences. Network profiles are local to the client. Configure Tailscale separately.
- `PasswordVault.java` and `AndroidBiometrics.java` protect optional password storage for verified HTTPS connections. Connection preferences contain no passwords.
- `edid.js` validates EDID blocks. `remote.js` manages remote disk images. `extras.js` handles calibration by device and resolution, video clips and keystroke sequences.
- `keys.js` and `android-target.js` manage keyboard layouts and key labels. `hid.js` implements the GLKVM control protocol. `media.js` manages Comet WebRTC audio and video and shares camera orientation handling with the JetKVM client.
- `jet.js` configures WebRTC, RPC, HID messages, disk image uploads, audio and MJPEG camera support for JetKVM. Transfers go directly to the KVM. Cielo runs no intermediary file transfer service. The client needs direct network access to the media streams.

## Interface languages

The shared page loads `i18n.js` and the four `messages-*.js` catalogs before the UI modules. Use `tr()` for app-owned strings. Spanish source text maps to English, German and French, in that order. Use numbered placeholders for variable data. Keep user-defined names, HID key codes, KVM addresses, clipboard content and protocol fields out of the translation catalog.

The language selector stores `uiLanguage` locally. Automatic mode tries the system languages in order, then falls back to English. The app updates its labels, shortcut hints and native bridge without reloading the page. Keep Android string resources, Electron menus and macOS permission descriptions in sync when adding a language.

`tests/i18n.test.cjs` checks the catalogs and error bridge. The provider suite runs `tests/language_shortcuts.py` to verify live switching, regional preferences, shortcut capture, editing, persistence and reordering. Keep action indexes stable when changing presets. The bar uses the same per-target keys as version 0.5.0.

## Run the tests

After building the APK, install Node.js 22 or later, npm, a JDK, OpenSSL, Python 3.10 or later, aiohttp, Playwright and Chromium. Set `CHROME_BIN` to the local browser executable if it differs from the path below. The network tests use temporary certificates and simulated devices on loopback. The Java test harness downloads a JSON library from Maven Central and verifies its SHA-256 digest.

```bash
(cd mac && npm ci --ignore-scripts)
node --test tests/*.test.cjs mac/tests/*.test.cjs
python3 tests/control_surface.py
python3 tests/link_test.py
export CHROME_BIN="$(command -v chromium)"
python3 tests/providers.py
python3 tests/ui.py
python3 tests/library.py
python3 tests/video_tools.py
python3 tests/extra_ui.py
python3 tests/rotation.py
python3 tests/jet_media.py
python3 tests/media.py
```

If no network interface is suitable for ICE, replace the final command with `SIGNALING_ONLY=1 python3 tests/media.py`. This variant checks negotiation, track handling, muting and recovery. It leaves end-to-end media transport untested. The JetKVM media test uses simulated channels and checks JPEG encoding and decoding. See the [desktop README](mac/README.md) for the optional Electron UI test.

## Publish a release with GitHub Actions

The workflow in `.github/workflows/release.yml` runs when a push to `main` changes `release/version.txt`. You can also select **Run workflow** in GitHub Actions and choose `main`. Update the Android manifest, desktop client version and `release/notes.md` alongside the release number.

The test and build jobs have read-only repository access. Only the publishing job receives write access, and it runs after verification succeeds. It creates the version tag at the tested commit and publishes all five packages together with their SHA-256 digests in `SHA256SUMS.txt`.

- The Android job builds from source on Ubuntu with JDK 21, Android SDK Platform 36 revision 2 and Build Tools 36.0.0. On Linux, `bash tools/android-sdk.sh "$ANDROID_HOME"` downloads these tools into an empty directory specified by an absolute path and checks their SHA-256 digests.
- Two Ubuntu runners package the desktop clients. One builds Windows x64 and Linux x64. The other builds macOS arm64 and x64, applies ad hoc signatures with `rcodesign`, and verifies the architectures and signatures. The ZIP archives retain the Electron licenses.

### Sign Android releases without a private key on the runner

The APK produced by Actions must match the build approved by the signer byte for byte. Each `release/android/<version>` directory contains only the public APK signing block, its offset and two checksum files. The signer uses `apksigcopier` 1.1.1 to extract the signature metadata from a locally signed reference APK. The private key stays outside GitHub.

To prepare a release on Linux, use the same signing key and tool versions as the reference build. Install `apksigcopier` 1.1.1 for the extraction step, then run the following commands before pushing the release commit.

```bash
version="$(cat release/version.txt)"
metadata="release/android/$version"
mkdir -p "$metadata"
CIELO_UNSIGNED=1 ./build.sh
./build.sh
apksigcopier extract build/Cielo.apk "$metadata"
sha256sum build/Cielo-unsigned.apk > "$metadata/unsigned.sha256"
sha256sum build/Cielo.apk | sed "s|build/Cielo.apk|build/Cielo-KVM-$version-Android.apk|" > "$metadata/signed.sha256"
bash tools/verify-release.sh
```

The runner checks the unsigned APK digest before applying the signature. It then runs `apksigner` and `zipalign`, checks the expected public certificate fingerprint, package name and version, and verifies the signed APK digest. Any change to the APK blocks publication. Actions retains the unsigned build for three days so you can compare differences.

Never publish a private key, a keystore or its passwords. Forks must use their own signing identity and update the expected certificate fingerprint in `tools/verify-release.sh`.

## Validation status

Version 0.7.0 uses Android application ID `dev.cielo.kvm.client`, version code 9 and a new signing certificate. The previous signing identity was unavailable. Releases 0.4.0–0.6.0 keep their own data under `dev.cielo.kvm.next`. For updates to 0.7.0, preserve the new identity and verify the certificate fingerprint pinned in `tools/verify-release.sh`.

The Node.js, local server, simulated Android input and Chromium UI checks passed on Linux. The UI tests cover saved-device selection, password retries, six window sizes, density and orientation changes, zoom reset, USB controls, isolation between KVM providers and capture shutdown. Biometric authentication used a simulated sensor.

The build environment had only a loopback interface, so the GLKVM media test ran in signaling-only mode. Hardware validation remains open for end-to-end calls through a physical KVM, Samsung DeX, S Pen behavior under One UI, a live Tailscale connection and launching the client on physical Android, macOS and Windows devices.

Before relying on the client, move the session between displays, check pointer alignment at all four corners, test the microphone inside your meeting app and mount a disposable USB image.

## References

- [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/)
- [GLKVM source code](https://github.com/gl-inet/glkvm)
- [JetKVM reference release](https://github.com/jetkvm/kvm/tree/release/0.5.12)
- [JetKVM firmware changelog](https://jetkvm.com/changelog)
