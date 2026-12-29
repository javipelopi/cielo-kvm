Cielo KVM 0.5.0 is an experimental release for the GL.iNet Comet Pro GL-RM10 and the original JetKVM. The app interface is in Spanish.

## Downloads

Choose the Android APK or the ZIP for your desktop. On Mac, use **macOS-arm64** for Apple silicon or **macOS-x64** for Intel. The Android package uses the same signing certificate as 0.4.0 and preserves saved addresses on upgrade.

## What's new

- **Automatic detection** identifies the KVM at the address you enter before sending your password. Save multiple connections by name and choose a target system for each one.
- **Biometric sign-in** lets you save and unlock a password on Android 11 or later with strong biometrics and a verified HTTPS connection.
- **Pointer calibration** corrects a persistent offset or scaling error. In Settings, start calibration and mark the remote pointer tip twice. Name the profile for that computer. Cielo remembers the last selection for each KVM address, target system and video resolution.
- **Custom EDID** lets you import, edit, validate and export HDMI display profiles on both devices.
- **Virtual USB** can download images from a URL on either KVM. JetKVM can also mount a remote image directly. Both models offer more USB device controls.
- **Shortcuts and capture** include key sequences, PNG screenshots and silent WebM clips of up to 30 seconds and 12 MiB on supported clients.

## Before you install

The macOS packages use ad hoc signing and have not been notarized by Apple. Windows may display an unknown publisher warning. Automated tests use simulated KVMs. Physical hardware validation is still pending. Keep another way to reach the target before changing EDID, USB devices or power settings.

[User guide](https://github.com/javipelopi/cielo-kvm/blob/main/docs/guide.md) · [Compatibility and limitations](https://github.com/javipelopi/cielo-kvm/blob/main/docs/compatibility.md) · [Report an issue](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml)
