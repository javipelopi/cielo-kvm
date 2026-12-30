# Developing and testing Cielo KVM 0.9.0

For connection instructions, see the [user guide](docs/guide.md). The [compatibility guide](docs/compatibility.md) lists the features available on each KVM and client platform.

## Build the shared client

Install Rust stable through rustup, Node.js 22 or newer, and npm. From the repository root run

```bash
bash tools/compile.sh
npm run check
cargo fmt --all --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```

The script installs the locked build dependencies and the `wasm32-unknown-unknown` target if missing. Run `npm ci --ignore-scripts` again after changing the root lockfile. Android and desktop release scripts call the same compiler. Use `npm run build` after editing sources if the dependencies and target are already installed.

The source directories are `core/src` for Rust, `web` for the shared TypeScript client and `desktop` for Electron. The compiler writes ignored JavaScript into `app/src/main/assets` and `mac`. Run the build before opening the app or running tests. Editing generated files has no lasting effect.

The Rust module has no host imports. Each renderer loads its own embedded bytes, input scratch space and session policy. The browser compiles asynchronously and waits before accepting input or restoring an Android window. Node tools load the same module synchronously. The browser needs WebAssembly support. Keep the local script policy limited to the bundled sources and the WebAssembly compiler.

See [0.9.0 upgrade checks](docs/upgrade-0.9.0.md) for the pinned source comparison and its limits.

## Build for Android

The Android client loads the shared client in an Android WebView. Its Java host manages Android integration, trusted transport and credential storage. The Bash script builds an installable APK directly, without Gradle. Install JDK 17 or 21, Android SDK Platform 36, Android SDK Build Tools 36.0.0, curl, OpenSSL, zip and unzip.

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

- Rust in `input.rs` encodes HID reports, `pointer.rs` maps calibrated positions and rotation, and `session.rs` handles provider matching, reconnect limits and weekly schedules. `display.rs` builds and parses EDIDs. `sdp.rs` adjusts locally generated Comet WebRTC descriptions. TypeScript owns device I/O, media capture and interaction.

- `MainActivity.java` manages the WebView, the internal `cielo.invalid` origin, permissions, document pickers and display changes. `ControlSurface.java` distinguishes mouse, touch and stylus events. `ExternalKeys.java` maps physical key positions.
- `Link.java` uses OkHttp for local connections, certificate verification, vendor-specific sign-in and WebSocket channels. `GlTools.java` restricts additional Comet operations to named commands. For JetKVM, HTTP requires an explicit HTTP address and user confirmation. On desktop, `desktop/net.cts` implements the transport and `desktop/preload.cts` exposes the bridge to the isolated renderer.
- `web/app.ts` tracks session state. `web/tools.ts` provides the compatibility list, shortcut editor and KVM-specific tools. `web/library.ts` stores device names and connection preferences. Network profiles are local to the client. Configure Tailscale separately.
- `PasswordVault.java` and `AndroidBiometrics.java` protect optional password storage for verified HTTPS connections. Connection preferences contain no passwords.
- `web/edid.ts` validates EDID blocks. `web/remote.ts` manages remote disk images. `web/extras.ts` handles calibration by device and resolution, video clips and keystroke sequences.
- `web/keys.ts` and `web/android-target.ts` manage keyboard layouts and key labels. `web/hid.ts` implements the GLKVM control protocol. `web/media.ts` manages Comet WebRTC audio and video and shares camera orientation handling with the JetKVM client.
- `web/jet.ts` configures WebRTC, RPC, HID messages, disk image uploads, audio and MJPEG camera support for JetKVM. Transfers go directly to the KVM. Cielo runs no intermediary file transfer service. The client needs direct network access to the media streams.

## Interface languages

The shared page loads `web/i18n.ts` and the `web/messages-*.ts` catalogs before the UI modules. Use `tr()` for app-owned strings. Spanish source text maps to English, German and French, in that order. Use numbered placeholders for variable data. Keep user-defined names, HID key codes, KVM addresses, clipboard content and protocol fields out of the translation catalog.

The language selector stores `uiLanguage` locally. Automatic mode tries the system languages in order, then falls back to English. The app updates its labels, shortcut hints and native bridge without reloading the page. Keep Android string resources, Electron menus and macOS permission descriptions in sync when adding a language.

`tests/i18n.test.cjs` checks the catalogs and error bridge. The provider suite runs `tests/language_shortcuts.py` to verify live switching, regional preferences, shortcut capture, editing, persistence and reordering. Keep action indexes stable when changing presets. The bar uses the same per-target keys as version 0.5.0.

## Export EDID profiles

Run `node tools/export-edids.cjs` from the repository root to write binary and text pairs to a new or empty `build/Cielo-EDID` folder. Pass another empty directory as the first argument to choose the destination. The exporter uses the app's timing table. The [display guide](docs/display-profiles.md) is included in the pack.

Run `node --test tests/display-profiles.test.cjs` for the timing, audio and matching checks. The dedicated profile workflow also checks every binary with `edid-decode --check`. Use the [hardware checks](docs/hardware-testing.md) to verify signal, sound and pointer behavior separately.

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
python3 tests/android_sessions.py
python3 tests/journey.py
python3 tests/tuning_ui.py
python3 tests/assistant.py
python3 tests/screenshots.py
python3 tests/resilience.py
bash mac/tests/permissions.sh
python3 tests/library.py
python3 tests/video_tools.py
python3 tests/extra_ui.py
python3 tests/rotation.py
python3 tests/jet_media.py
python3 tests/media.py
```

### Beta release checks

The assistant suite checks both entry points, platform filtering, per-device results, malformed stored data, consent and report contents. The desktop permission test launches two real Electron windows with local synthetic video. It runs on headless Linux x64 in CI and supports local runs on macOS. The Linux runner must support unprivileged user namespaces for the Chromium sandbox. Install the desktop npm dependencies first. The script downloads and verifies the matching release runtime.

- [Android emulator job](docs/emulator.md) runs an instrumentation APK on Android 14 and 16. Each emulator checks a disposable copy of the same unsigned APK the release signer receives.
- [Resilience checks](docs/resilience.md) exercise simulated KVMs, packet drops, reconnections and concurrent input. The push release adds a four-minute sustained test. The independent endurance workflow runs for 30 minutes weekly on Mondays at 04:37 UTC and supports manual dispatch. It has no release or signing permissions.
- Install Pillow alongside Playwright to run the screenshot suite. Chromium renders the home screen, checklist and first step in all four languages at 320×568, 412×892, 844×390 and 1280×800. The tests compare RGB cell averages from 48 actual screenshots with compressed reference samples under `tests/visual`. They also check for horizontal overflow and reject blank frames. A failed comparison uploads synthetic screenshots to the workflow for seven days.
- To review an intentional visual change, run `python3 tests/screenshots.py --update` locally. Inspect the rendered PNGs in `build/screenshots`, review the layout and run the comparison again. Commit only the reviewed reference samples. CI cannot update them.

All required release checks run before the Android signing environment is used. The independent weekly test supplements the release checks. None of these jobs connects to a personal KVM.

If no network interface is suitable for ICE, replace the final command with `SIGNALING_ONLY=1 python3 tests/media.py`. This variant checks negotiation, track handling, muting and recovery. It leaves end-to-end media transport untested. The JetKVM media test uses simulated channels and checks JPEG encoding and decoding. See the [desktop README](mac/README.md) for the optional Electron UI test.

## Publish a release with GitHub Actions

Set `release/prerelease.txt` to the exact version to publish a GitHub prerelease without changing the latest stable download. Version 0.9.0 uses version code 15 and the Android 0.7.0 package and certificate.

On Linux, run `bash tools/play-bundle.sh` with the Android SDK configured. This builds the HTTPS-only variant in a temporary directory, checks the pinned bundletool digest, validates the resulting bundle and inspects its manifest, assets and code. Set `BUNDLETOOL` to a local copy of the pinned JAR to reuse it. The release run retains the unsigned AAB for 14 days as `play-unsigned`. It is outside the public release assets. See [Play preparation](docs/play.md) for the remaining upload steps.

The workflow in `.github/workflows/release.yml` runs when a push to `main` changes `release/version.txt` or `release/revision.txt`. When the revision contains the current version followed by `-final`, the publisher uses a separate final tag and filenames, keeping the first release intact. Other version numbers use the normal release path. Update the Android manifest (including the numeric version code), the Rust manifest and lockfile, root and desktop npm manifests and lockfiles, `web/journey.ts`, changelog and `release/notes.md` alongside the release number. A normal release does not require a locally signed APK or a new signing block. To run manually, select **Run workflow** on `main`. Manual runs default to a signing check. Clear `check_signing` only to publish a new version.

The test and build jobs have read-only repository access. Only the publishing job receives write access, and it runs after verification succeeds. It creates the version tag at the tested commit and publishes all five packages together with their SHA-256 digests in `SHA256SUMS.txt`.

- The Android job builds from source on Ubuntu with JDK 21, Android SDK Platform 36 revision 2 and Build Tools 36.0.0. On Linux, `bash tools/android-sdk.sh "$ANDROID_HOME"` downloads these tools into an empty directory specified by an absolute path and checks their SHA-256 digests.
- Two Ubuntu runners package the desktop clients. One builds Windows x64 and Linux x64. The other builds macOS arm64 and x64, applies ad hoc signatures with `rcodesign`, and verifies the architectures and signatures. The ZIP archives retain the Electron licenses.

### Keyboard catalog

Run `python3 tools/generate-layouts.py` on a Debian machine with libxkbcommon0, xkb-data and iso-codes to regenerate the offline XKB profiles and bundled notice. Review the generated changes before committing. Run `node --test tests/*layouts.test.cjs` to check character positions, dead keys and composition. Only the generated layout data ships with the client.

### Automatic Android signing

The Android build job compiles the unsigned APK and runs the tests. The APK’s SHA-256 digest identifies the artifact for this run. Pull requests that change app code, tests, the release workflow, signing scripts or certificate pin run the Android job with read-only permissions. If the build matches an archived APK, the job verifies its public signature. Pull requests can upload the unsigned emulator artifact and synthetic screenshot failures. Only main can use the signing environment and publish releases.

On `main`, new releases and manual signing checks use the private key. A fresh Ubuntu job named `sign-android` downloads that same artifact, verifies its digest, package and version, and checks the signing certificate before using the key. Only its signing step receives the two environment secrets. The temporary keystore is removed on exit. A separate step verifies the APK signature, signer fingerprint, ZIP alignment, package ID and version before uploading the signed APK. A failed check blocks publication. No signing key is generated in CI.

Use the GitHub Actions environment **android-release**. In **Settings → Environments**, restrict deployments to the selected **branch** `main`. Use no tag patterns. Restrict who can change workflows and push to `main`. Any workflow allowed to use this environment could access the signing secrets. Review changes to release scripts, workflows and the pinned signer carefully.

| Environment secret | Value |
| --- | --- |
| `CIELO_ANDROID_KEYSTORE_B64` | Single-line Base64 of the encrypted PKCS#12 file containing the `cielo` alias |
| `CIELO_ANDROID_STORE_PASSWORD` | Password for the store and signing key |

The repository tracks the public SHA-256 certificate fingerprint in `release/android/signer.sha256`. Keep the encrypted keystore backed up independently and the password in a separate password manager. GitHub does not provide a way to download secret values. Never paste signing material into an issue, a commit, a log or a workflow input.

For initial provisioning or recovery, use the original 0.7.0 keystore and an authenticated GitHub CLI on a trusted machine. Verify the repository and environment restrictions first. Set `CIELO_KEYSTORE` to the local path. These commands replace the corresponding secret if it exists.

```bash
repo=javipelopi/cielo-kvm
base64 < "$CIELO_KEYSTORE" | tr -d '\n' | gh secret set CIELO_ANDROID_KEYSTORE_B64 --repo "$repo" --env android-release
gh secret set CIELO_ANDROID_STORE_PASSWORD --repo "$repo" --env android-release
```

Enter the password at the CLI prompt. To test both secrets without creating a tag or publishing a release, select **Run workflow** on `main` and enable **Test the Android signing secrets without publishing a release**. The check runs the Android build, tests and signature verification. It skips desktop packaging, signed APK upload and publication.

### Archived signature verification

For a release with an existing `release/android/<version>/` directory, the workflow uses its detached signature and requires both archived hashes to match. A signing check always exercises the real secrets, even for an archived version. Neither path retries with a different identity on failure.

For 0.7.0, the public files under `release/android/0.7.0` also let you reproduce the published APK without the private key. On a clean Linux build of the same source, run `CIELO_UNSIGNED=1 ./build.sh` and `bash tools/verify-release.sh`. The verifier checks the archived unsigned and signed hashes. The automatic signing job also checks those hashes when archived metadata exists. For earlier signing identities, use the corresponding release tag and verifier.

## Validation status

Version 0.7.0 uses Android application ID `dev.cielo.kvm.client`, version code 9 and a new signing certificate. The previous signing identity was unavailable. Releases 0.4.0–0.6.0 keep their own data under `dev.cielo.kvm.next`. For updates to 0.7.0, preserve the new identity and verify the certificate fingerprint pinned in `release/android/signer.sha256`.

The Node.js, local server, simulated Android input and Chromium UI checks passed on Linux. The UI tests cover saved-device selection, password retries, six window sizes, density and orientation changes, zoom reset, USB controls, isolation between KVM providers and capture shutdown. Biometric authentication used a simulated sensor.

The standard Android job uses signaling-only GLKVM tests. The migration workflow also runs a local pair of Chromium peers with synthetic media. Hardware validation remains open for end-to-end calls through a physical KVM, Samsung DeX, S Pen behavior under One UI, a live Tailscale connection and launching the client on physical Android, macOS and Windows devices.

Before relying on the client, move the session between displays, check pointer alignment at all four corners, test the microphone inside your meeting app and mount a disposable USB image.

## References

- [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/)
- [GLKVM source code](https://github.com/gl-inet/glkvm)
- [JetKVM reference release](https://github.com/jetkvm/kvm/tree/release/0.5.12)
- [JetKVM firmware changelog](https://jetkvm.com/changelog)
