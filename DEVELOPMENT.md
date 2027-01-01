# Developing and testing Cielo KVM 0.12.0

For connection instructions, see the [user guide](docs/guide.md). The [compatibility guide](docs/compatibility.md) lists the features available on each KVM and client platform.

## Build the shared client

Install Rust stable through rustup, Node.js 22 or newer and npm. Run the build and checks from the repository root.

```bash
bash tools/compile.sh
npm run check
cargo fmt --all --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```

The build script installs the locked dependencies and the `wasm32-unknown-unknown` target if needed. If you change the root lockfile, run `npm ci --ignore-scripts` again. Once the dependencies and target are in place, use `npm run build` after editing the source. The Android and desktop release scripts call the same compiler.

The first build fetches the script models from a pinned revision of `tesseract-ocr/tessdata_fast`. The build helper in `tools/ocr-models.mjs` skips the word dictionaries, checks each compact model against its SHA-256 digest and caches it under `.cache/ocr`. Once the build dependencies and verified models are cached, you can rebuild offline. Both the Android and desktop packages include the models, the SIMD engine and a scalar WebAssembly fallback in `ocr-worker.js`. The worker loads only when you open screen selection.

Edit Rust in `core/src`, shared TypeScript in `web` and Electron code in `desktop`. Build before opening the app or running tests. The compiler overwrites generated JavaScript in `app/src/main/assets` and `mac`. Git ignores those outputs.

The Rust module has no host imports. Each renderer gets its own copy of the embedded bytes, scratch space for input and session policy. The browser needs WebAssembly support. It compiles the module asynchronously and waits for it to load before accepting input or restoring an Android window. Node tools load the same module synchronously. Limit the local script policy to the bundled sources and the WebAssembly compiler.

See [0.9.0 upgrade checks](docs/upgrade-0.9.0.md) for the pinned source comparison and its limits.

## Build for Android

On Android, the shared client runs in a WebView. The Java host handles Android integration, trusted connections and credential storage. The Bash script builds an installable APK without Gradle. You’ll need JDK 17 or 21, Android SDK Platform 36, Android SDK Build Tools 36.0.0, curl, OpenSSL, zip and unzip.

On macOS, set the SDK path and run these commands from the project root.

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
bash build.sh
bash build.sh verify build/Cielo.apk
```

On Linux, the script also checks `$HOME/Android/Sdk`. The first build downloads the JARs listed in `tools/dependencies.lock` from Maven Central. The script verifies each SHA-256 digest, including for cached files. See `THIRD_PARTY` for licenses and notices.

The script writes the signed APK to `build/Cielo.apk`. The verification step checks the signature and ZIP alignment. It reports the signature schemes (including v3), package name and Android SDK versions.

### Choose a signing key

For local builds, the script generates a key in `$XDG_CONFIG_HOME/cielo-kvm`, which defaults to `~/.config/cielo-kvm`. To use an existing signing identity, set `CIELO_KEYSTORE`, `CIELO_ALIAS` and `CIELO_STORE_PASS`. Set `CIELO_KEY_PASS` as well if the key and keystore passwords differ.

Keep your private key and passwords outside the repository. The source package excludes the private key used to sign the distributed test APK. To keep installing your own updates, use the same key from the first build and back it up securely.

If you change signing identities, you must uninstall the previous build of the same package first. **Uninstalling erases local profiles, certificate fingerprints and saved credentials.**

## Build for desktop

Open the `mac` directory and follow the [desktop development instructions](mac/README.md). The Electron client shares its web assets with Android and uses the same code on macOS, Windows and Linux. The macOS test builds have ad hoc signatures and have not been notarized. The Windows build has no project-specific distribution signature.

## Components

- In Rust, `input.rs` encodes HID reports, `pointer.rs` maps calibrated positions and rotation, and `session.rs` handles provider matching, reconnect limits and weekly schedules. `display.rs` builds and parses EDIDs. `sdp.rs` adjusts locally generated Comet WebRTC descriptions. TypeScript handles device I/O, media capture and user interaction.
- `MainActivity.java` manages the WebView, the internal `cielo.invalid` origin, permissions, document pickers and display changes. `ControlSurface.java` distinguishes mouse, touch and stylus events. `ExternalKeys.java` maps physical key positions.
- `Link.java` uses OkHttp for local connections, certificate verification, vendor-specific sign-in and WebSocket channels. `GlTools.java` restricts additional Comet operations to named commands. For JetKVM, HTTP requires an explicit HTTP address and user confirmation. On desktop, `desktop/net.cts` implements the transport and `desktop/preload.cts` exposes the bridge to the isolated renderer.
- `web/app.ts` tracks session state. `web/tools.ts` provides the compatibility list, shortcut editor and KVM-specific tools. `web/library.ts` stores device names and connection preferences. Network profiles are local to the client. Configure Tailscale separately.
- `PasswordVault.java` and `AndroidBiometrics.java` protect optional password storage for verified HTTPS connections. Connection preferences contain no passwords.
- `web/edid.ts` validates EDID blocks. `web/remote.ts` manages remote disk images. `web/extras.ts` handles calibration by device and resolution, video clips and keystroke sequences.
- `web/keys.ts` and `web/android-target.ts` manage keyboard layouts and key labels. `web/hid.ts` implements the GLKVM control protocol. `web/media.ts` manages Comet WebRTC audio and video and shares camera orientation handling with the JetKVM client.
- `web/jet.ts` handles WebRTC, RPC, HID messages, disk image uploads, audio and the MJPEG camera for JetKVM. Files go straight to the KVM. Cielo runs no file transfer service in between. The client also needs direct network access to the media streams.

## Interface languages

The shared page loads `web/i18n.ts` and the `web/messages-*.ts` catalogs before the UI modules. Use `tr()` for app-owned strings. Spanish source text maps to English, German and French, in that order. Use numbered placeholders for variable data. Keep user-defined names, HID key codes, KVM addresses, clipboard content and protocol fields out of the translation catalog.

The language selector stores `uiLanguage` locally. Automatic mode tries the system languages in order, then falls back to English. The app updates its labels, shortcut hints and native bridge without reloading the page. Keep Android string resources, Electron menus and macOS permission descriptions in sync when adding a language.

`tests/i18n.test.cjs` checks the catalogs and error bridge. The provider suite runs `tests/language_shortcuts.py` to verify live switching, regional preferences, shortcut capture, editing, persistence and reordering. Keep action indexes stable when changing presets. The bar uses the same per-target keys as version 0.5.0.

## Preview compatibility

During development, mark new capabilities with the `preview` boundary. The public comparison defaults to the latest release. For release preparation, set the boundary to the published version, add it to the release list, update the input text requirement and preview tests, then run `npm run compatibility`.

## Export EDID profiles

Run `node tools/export-edids.cjs` from the repository root to write binary and text pairs to a new or empty `build/Cielo-EDID` folder. Pass another empty directory as the first argument to choose the destination. The exporter uses the app's timing table. The [display guide](docs/display-profiles.md) is included in the pack.

Run `node --test tests/display-profiles.test.cjs` for the timing, audio and matching checks. The dedicated profile workflow also checks every binary with `edid-decode --check`. Use the [hardware checks](docs/hardware-testing.md) to verify signal, sound and pointer behavior separately.

## Run the tests

After building the APK, install a Node.js version supported by [the desktop dependencies](mac/package.json), npm, a JDK, OpenSSL, Python 3.10 or later, aiohttp, Playwright and Chromium. Set `CHROME_BIN` to the local browser executable if it differs from the path below. The network tests use temporary certificates and simulated devices on loopback. The Java test harness downloads a JSON library from Maven Central and verifies its SHA-256 digest.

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
python3 tests/streaming_ui.py
python3 tests/clipboard.py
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

The Testing assistant suite covers both entry points, platform filtering, per-device results, malformed stored data, consent and report contents.

The desktop permission test opens two Electron windows with synthetic video from a local source. It runs on headless Linux x64 in CI, and you can run it on macOS. The Linux runner needs unprivileged user namespaces for the Chromium sandbox. Install the desktop npm dependencies first. The script downloads and verifies the matching release runtime.

- [Android emulator job](docs/emulator.md) runs an instrumentation APK on Android 14 and 16. Each emulator checks a disposable copy of the same unsigned APK the release signer receives.
- [Resilience checks](docs/resilience.md) exercise simulated KVMs, packet drops, reconnections and concurrent input. The push release adds a four-minute sustained test. The independent endurance workflow runs for 30 minutes weekly on Mondays at 04:37 UTC and supports manual dispatch. It has no release or signing permissions.
- Install Pillow alongside Playwright to run the screenshot suite. Chromium renders the home screen, checklist and first step in all four languages at 320×568, 412×892, 844×390 and 1280×800. The tests compare RGB cell averages from 48 actual screenshots with compressed reference samples under `tests/visual`. They also check for horizontal overflow and reject blank frames. A failed comparison uploads synthetic screenshots to the workflow for seven days.
- To review an intentional visual change, run `python3 tests/screenshots.py --update` locally. Inspect the rendered PNGs in `build/screenshots`, review the layout and run the comparison again. Commit only the reviewed reference samples. CI cannot update them.

All required checks finish before the workflow uses the Android signing environment. The weekly test runs separately. None of these jobs connects to a personal KVM.

If no network interface is suitable for ICE, replace the final command with `SIGNALING_ONLY=1 python3 tests/media.py`. This variant checks negotiation, track handling, muting and recovery. It leaves end-to-end media transport untested. The JetKVM media test uses simulated channels and checks JPEG encoding and decoding. See the [desktop README](mac/README.md) for the optional Electron UI test.

## Publish a release with GitHub Actions

For a prerelease, set `release/prerelease.txt` to the exact version. The latest stable download will stay the same. Version 0.12.0 uses version code 18 and the Android 0.7.0 package and certificate.

On Linux, configure the Android SDK and run `bash tools/play-bundle.sh`. The script builds the HTTPS-only variant in a temporary directory, checks the pinned bundletool digest, validates the bundle and inspects its manifest, assets and code. To reuse a local copy of the pinned JAR, set `BUNDLETOOL` to its path. The release run keeps the unsigned AAB for 14 days as `play-unsigned` and leaves it out of the public downloads. See [Play preparation](docs/play.md) for upload instructions.

A push to `main` that changes `release/version.txt` or `release/revision.txt` starts `.github/workflows/release.yml`. For a separate final release, set the revision to the current version followed by `-final` and increase `android:versionCode` in `app/src/main/AndroidManifest.xml`. Every new APK or Play release needs a higher version code, even when the version name stays the same. Cielo rejects equal or lower codes. The publisher then uses a new tag and filenames, leaving the first release intact. Other versions follow the normal release process.

When changing the release number, update the Android manifest (including the numeric version code), the Rust manifest and lockfile, root and desktop npm manifests and lockfiles, `web/journey.ts`, the changelog and `release/notes.md`. A normal release needs neither a locally signed APK nor a new signing block.

To run the workflow manually, select **Run workflow** on `main`. It checks signing by default. Clear `check_signing` only when you intend to publish a new version.

The test and build jobs have read-only repository access. Only the publishing job receives write access, and it runs after verification succeeds. It creates the version tag at the tested commit and publishes all five packages together with their SHA-256 digests in `SHA256SUMS.txt`.

- The Android job builds from source on Ubuntu with JDK 21, Android SDK Platform 36 revision 2 and Build Tools 36.0.0. On Linux, `bash tools/android-sdk.sh "$ANDROID_HOME"` downloads these tools into an empty directory specified by an absolute path and checks their SHA-256 digests.
- Two Ubuntu runners package the desktop clients. One builds Windows x64 and Linux x64. The other builds macOS arm64 and x64, applies ad hoc signatures with `rcodesign`, and verifies the architectures and signatures. The ZIP archives retain the Electron licenses.

### Keyboard catalog

Run `python3 tools/generate-layouts.py` on a Debian machine with libxkbcommon0, xkb-data and iso-codes to regenerate the offline XKB profiles and bundled notice. Review the generated changes before committing. Run `node --test tests/*layouts.test.cjs` to check character positions, dead keys and composition. Only the generated layout data ships with the client.

### Automatic Android signing

The Android job builds the unsigned APK, runs the tests and identifies that build by its SHA-256 digest. Pull requests that touch app code, tests, the release workflow, signing scripts or certificate pin run this job with read-only permissions. If the build matches an archived APK, the job verifies its public signature. Pull requests can upload the unsigned emulator artifact and screenshots of failed tests using synthetic data. Only `main` can use the signing environment and publish releases.

On `main`, new releases and manual signing checks use the private key. A fresh Ubuntu job named `sign-android` downloads the same unsigned APK. It verifies the digest, package, version and signing certificate before using the key. Only the signing step receives the two environment secrets. It removes the temporary keystore on exit.

A separate step verifies the APK signature, signer fingerprint, ZIP alignment, package ID and version before uploading the signed APK. A failed check blocks publication. CI never generates a signing key.

The publish job signs the final file names and SHA-256 digests with the release workflow’s GitHub identity. It runs the desktop verifier before uploading `updates.sigstore.json`. The installed client checks the Sigstore signature, workflow on `main`, repository ID and signed package digest before staging. Keep the public Sigstore root in `mac/trusted_root.json` current with the official `sigstore/root-signing` trust material. If the workflow path or trust roots change, ship support for the new identity in a release verified by the current client first.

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

The Node.js, local server, simulated Android input and Chromium UI checks passed on Linux. The UI tests cover saved-device selection, password retries, six window sizes, density and orientation changes, zoom reset, USB controls, isolation between KVM providers and capture shutdown. The biometric tests used a simulated sensor.

The standard Android job checks GLKVM signaling only. The migration workflow also connects two local Chromium peers with synthetic media. Separate hardware checks are still needed for end-to-end calls through a physical KVM, Samsung DeX, S Pen behavior under One UI, a live Tailscale connection and launching the app on real Android, macOS and Windows devices.

Before relying on the client, move the session between displays, check pointer alignment at all four corners, test the microphone inside your meeting app and mount a disposable USB image.

## References

- [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/)
- [GLKVM source code](https://github.com/gl-inet/glkvm)
- [JetKVM reference release](https://github.com/jetkvm/kvm/tree/release/0.5.12)
- [JetKVM firmware changelog](https://jetkvm.com/changelog)

## Add a feature or review a hardware report

Edit the feature definitions and four labels in `web/capabilities.ts`. The two rules describe Comet and JetKVM respectively. To add another model that uses an existing protocol, add a profile, its exact model identifiers and any restrictions for that model, hardware revision or version. Keep the baseline empty until you can document a supported version. For a new driver, register its storage, USB and diagnostics panels in `web/device-support.ts` and test switching between devices. Use an explicit requirement when the user needs a setting, accessory or permission. Set the first release for new features. Keep the newest published stable build first in `releases`, with each final build listed separately. A new protocol still needs its own driver, identity checks, transport allowlist and fixtures.

`web/device-support.ts` reads per-session facts. A disabled switch still exists. Only a confirmed absence should remove a control. Clear session facts when the connection changes. Never start capture, send input or change settings to test for a feature. Keep confirmations and host-side validation in place.

Run `npm run compatibility` after editing the catalog. Commit the updated README, guide and files in `docs/support`. Each tag preserves the comparison and release differences in its source tree. Run `npm run compatibility:check` to check for drift and stage the static page in `build/pages/compatibility`. The Compatibility workflow tests the site against the homepage assets and updates the comparison directory on the Pages branch.

Keep hardware reports outside the repository. Read the issue and check the model, software versions and actual outcome. For a reviewed report, run the following with the public issue number.

```sh
node tools/compatibility.cjs --review /path/to/reviewed-report.json 123 community
```

Inspect the proposed records before copying them into the evidence list in `web/capabilities.ts`. Use `maintainer` only for a test you performed on hardware. Review conflicting results side by side. Practice, skipped and incomplete checks cannot confirm support. A report never changes a rule automatically. Keep simulation evidence separate and link it to the issue describing the fixture. Regenerate the documentation and send the change for review.
