# Android emulator checks

GitHub Actions runs Android 14 and Android 16 (API 34 and 36) in parallel on fresh Linux runners. Each job verifies the SHA-256 digest of the unsigned APK from the Android build. The job signs a copy with a temporary key so it can test the app without a release key. The original APK stays unchanged.

The [instrumentation test](../tests/emulator/Smoke.java) launches the installed app and checks that Android WebView loads the packaged home screen, reports native session support and opens the testing assistant. In offline practice it sends an Android keyboard event through the native activity and checks which key appears on screen. It then switches between landscape and portrait, checks that the session and video area survive, reopens the assistant from Settings and exits.

The 0.9.0 migration pull request also tests an upgrade on API 34. The runner builds 0.8.3 Final from the pinned source, signs both builds with the same temporary key and saves sample settings in the old app. After installing the new APK with `adb install -r`, the test checks that Cielo still loads the saved host, keyboard layout, custom shortcut and pointer profile.

To repeat this on a fresh disposable emulator, set `CIELO_UPGRADE_FROM` to the absolute path of the unsigned 0.8.3 Final APK when you run `tools/emulator.sh`.

The emulator uses no personal profile, network KVM or camera. You’ll need a real device to check Samsung DeX, S Pen input, biometrics, USB and HDMI. See the [hardware checklist](hardware-testing.md).

## Run on Linux

Use a JDK 21 environment and set `ANDROID_HOME` to the Android SDK directory. Install Android SDK Platform 36, Build Tools 36.0.0, platform tools and the latest command line tools. The full test requires x86_64, writable access to `/dev/kvm`, the SDK licenses for your selected images and a free emulator port 5574. The script uses `sdkmanager` to install the emulator and selected Google APIs image.

```bash
CIELO_UNSIGNED=1 ./build.sh
bash tools/emulator.sh 34
bash tools/emulator.sh 36
```

If hardware acceleration is unavailable, `bash tools/emulator.sh --compile-only` builds and signs both disposable APKs and verifies their signatures. It does not run the Android checks. The temporary directory, AVD and test identity are removed when the script exits.

## Read failures

A failed instrumentation check, timeout or missing result fails the job. Look for the last check that passed, then review the emulator startup messages and filtered Android log. The job also prints the WebView details for the selected OS image.
