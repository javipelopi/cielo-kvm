# Android emulator checks

The GitHub Actions emulator matrix runs Android 14 and Android 16 (API 34 and 36) in parallel on fresh Linux runners. Each job verifies the SHA-256 digest of the unsigned APK from the Android build. A disposable signing identity lets the Android test process exercise a copy of the client. The job never needs a release signing key. The original APK stays unchanged.

The separate [instrumentation test](../tests/emulator/Smoke.java) launches the installed application and checks that its Android WebView loads the packaged home screen, reports the native session feature and opens the testing assistant. It enters offline practice, dispatches an Android keyboard event through the native activity and checks the resulting key on screen. It requests landscape and portrait orientations, checks that the session and video area survive, reopens the assistant from Settings and exits.

The 0.9.0 migration pull request also tests an upgrade on API 34. The runner builds 0.8.3 Final from the pinned source, signs both copies with the same ephemeral identity and uses the old app to save sample settings before installing the new APK with `adb install -r`. The test checks that the app can still load the saved host, keyboard layout, custom shortcut and pointer profile. To repeat this on a new disposable emulator, set `CIELO_UPGRADE_FROM` to the absolute path of the unsigned 0.8.3 Final APK when invoking `tools/emulator.sh`.

The test uses no user profile, network KVM or camera. It cannot establish whether Samsung DeX, an S Pen, biometrics or physical USB and HDMI work on a given device. Use the [hardware checklist](hardware-testing.md) for those checks.

## Run on Linux

Use a JDK 21 environment and set `ANDROID_HOME` to the Android SDK directory. Install Android SDK Platform 36, Build Tools 36.0.0, platform tools and the latest command line tools. The full test requires x86_64, writable access to `/dev/kvm`, the SDK licenses for your selected images and a free emulator port 5574. The script uses `sdkmanager` to install the emulator and selected Google APIs image.

```bash
CIELO_UNSIGNED=1 ./build.sh
bash tools/emulator.sh 34
bash tools/emulator.sh 36
```

If hardware acceleration is unavailable, `bash tools/emulator.sh --compile-only` builds and signs both disposable APKs and verifies their signatures. It does not run the Android checks. The temporary directory, AVD and test identity are removed when the script exits.

## Read failures

The job prints the OS image's WebView information and the individual checks that passed. On failure, inspect the last successful stage, the emulator startup messages and the filtered Android log. A missing result, timeout or unsuccessful instrumentation result fails the job.
