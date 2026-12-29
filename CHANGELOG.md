# Cielo KVM changes

## 0.4.0 · 2026-12-29

- Added a local JetKVM provider alongside Comet Pro, including direct video, HID, USB images, audio and camera on supported firmware.
- Added Electron desktop packages for macOS on Apple Silicon and Intel, Windows x64 and Linux x64.
- Separated target profiles from the KVM provider. Added Android, Linux, iPad and BIOS presets, custom keyboard combinations and a relative mouse pad.
- Added controls for text entry, video, power, hardware extensions and diagnostics. The compatibility panel explains provider-specific features. Advanced administration opens in the device console.
- Limited S Pen settings to Samsung clients with pen support and added generic stylus handling.
- Switched the Android test build to a separate package and signing identity. Cielo 0.3.1 installations keep their own data.
