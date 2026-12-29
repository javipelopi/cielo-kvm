# Cielo KVM changes

## 0.6.0 · 2026-12-29

- Add English, Spanish, German and French across Android and desktop. Detect regional language preferences and save manual overrides. Switch during a session without reloading the video or changing the target keyboard layout.
- Reorder pinned shortcuts by dragging or using the arrow controls. Keep a separate bar for each target system and restore the default order without deleting custom shortcuts.
- Edit names and key combinations in place. Preview new shortcuts and capture them from a physical keyboard. Add punctuation and numeric keypad choices.
- Localize app dialogs, connection errors, accessibility labels, desktop menus and Android biometric prompts. Cover language and shortcut regressions in the release tests.

## 0.5.0 · 2026-12-29

- Identify the KVM before authentication. Migrate saved addresses and allow multiple named connections on each network.
- Protect optional saved passwords on Android 11+ with strong biometrics and Android Keystore on verified HTTPS connections.
- Calibrate the absolute pointer using two observed points. Store named profiles per KVM, target OS and decoded resolution. Improve desktop mapping at video boundaries.
- Import, validate, edit, export and restore HDMI EDID profiles for both providers.
- Download images from URLs on both devices. Add direct URL mounting and background download management on JetKVM. Mount read-only disk images on Comet. Add removal and USB controls.
- Add remote PNG captures, silent WebM clips and shortcut sequences. Document provider-specific controls and console-only features.
- Generate the five release packages in GitHub Actions. Verify the Android build against an offline signature before publication.

## 0.4.0 · 2026-12-29

- Added a local JetKVM provider alongside Comet Pro, including direct video, HID, USB images, audio and camera on supported firmware.
- Added Electron desktop packages for macOS on Apple Silicon and Intel, Windows x64 and Linux x64.
- Separated target profiles from the KVM provider. Added Android, Linux, iPad and BIOS presets, custom keyboard combinations and a relative mouse pad.
- Added controls for text entry, video, power, hardware extensions and diagnostics. The compatibility panel explains provider-specific features. Advanced administration opens in the device console.
- Limited S Pen settings to Samsung clients with pen support and added generic stylus handling.
- Switched the Android test build to a separate package and signing identity. Cielo 0.3.1 installations keep their own data.
