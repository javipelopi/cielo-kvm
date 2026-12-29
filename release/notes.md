**Cielo KVM 0.8.1 beta** adds an in-app testing assistant for Comet Pro and JetKVM. Install the Android APK over 0.7.0 or 0.8.0. Earlier installations use a separate identity. See the [installation guide](https://github.com/javipelopi/cielo-kvm/blob/v0.8.1/docs/guide.md#install-the-client).

## Try one check

1. Open the sliders on the connection screen for offline practice, or open **Settings → Testing assistant** during a live session.
2. Choose a check, read the expected result and select **Try now**. Use **Record result** in the shortcut bar or open the assistant again from Settings.
3. Mark a pass, record a failure with a symptom, or skip the check. Progress stays on your device. Each KVM and offline practice have separate results.
4. Choose **Review report**. Technical diagnostics are optional. Review the exact JSON and save it or use Android’s share menu. No automatic uploads.

The assistant supports English, Spanish, German and French. Client-specific checks include Samsung DeX, S Pen, Android biometrics and desktop MCP permissions.

## Other changes

- Stop automatic recovery from reclaiming a JetKVM session after another viewer takes over.
- Show feedback when a scheduled movement runs in offline practice.
- Test Android 14 and Android 16 in emulators, compare 48 screenshots, exercise four simultaneous simulated sessions, monitor retained memory and verify MCP permissions in two Electron windows.

Physical video calls, Samsung display handoffs, USB and real network changes still need hardware feedback. The macOS builds use ad hoc signatures without notarization. Windows has no project distribution signature. Google Play submission remains separate.

[Testing guide](https://github.com/javipelopi/cielo-kvm/blob/v0.8.1/docs/hardware-testing.md) · [Privacy policy](https://github.com/javipelopi/cielo-kvm/blob/v0.8.1/docs/privacy.md) · [Report a hardware result](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml)
