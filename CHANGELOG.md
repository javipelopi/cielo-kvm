# Cielo KVM changes

## 0.9.0 · 2026-12-30

- Move the shared client and Electron sources to strict TypeScript. Run Rust locally in every window for input reports, calibration, display profiles, media negotiation and session policy.
- Keep the existing Android application ID and native host. Increment the Android version code to 15. Retain saved devices, layouts, shortcuts and calibration profiles.
- Load WebAssembly asynchronously on Android and desktop. Check that delayed startup preserves Android display restoration.
- Compare the packaged client with 0.8.3 Final in CI, including control reports, UI actions and saved settings. See [upgrade checks](docs/upgrade-0.9.0.md).

## 0.8.3 Final · 2026-12-30

- Filter 194 layouts by name, country, language, code or keyboard family. Keep the layout for each target OS across sessions and settings transfers.
- Browse layout-specific punctuation and accented letters in **Special characters**. Disable the dedicated `@` key when the target layout cannot produce it. Map macOS Unicode Auto-Type on AZERTY.
- Search **More** or **Settings** to open a relevant submenu and highlight a control without executing its action.
- Remove the standalone **Try the controls** button from the connection screen. Keep the guided offline checks in the Testing assistant.
- Use Android build 14 for in-place upgrades and publish separate `v0.8.3-final` packages.

## 0.8.3 · 2026-12-30

- Send `@` in one tap and keep a panel of layout-specific symbols open for repeated input.
- Fix repeated “a” characters when macOS Auto-Type supplies different text with the same physical key code. Pause input if a character cannot be sent so a later Enter cannot submit a partial field.
- Use the same ES, CH and US key combinations for symbols, macOS Unicode events and JetKVM text entry, including dead keys and multi-modifier combinations.

## 0.8.2 beta · 2026-12-30

- Preview HDMI profiles for the client display, including 16:10 Mac sizes, whole-number scaling and opt-in ultrawide timings. Load a profile in the existing EDID editor before confirming any device change.
- Export Cielo presets in binary and hexadecimal formats for clients that already support EDID import.

## 0.8.1 beta · 2026-12-29

- Guide testers through offline practice and hardware checks in English, Spanish, German and French. Keep per-KVM progress and separate passed, failed, skipped and pending results.
- Review and save a test report with optional technical diagnostics. Share the reviewed text through the Android system chooser.
- Respect terminal JetKVM disconnections during automatic network recovery. Show scheduled movement feedback during practice.
- Add Android 14 and 16 emulator checks, 48 screenshot comparisons, simulated network failures, four-window stress and memory monitoring, and live Electron MCP permission checks. Gate signing on the release checks and run an extended weekly test.

## 0.8.0 beta · 2026-12-29

- Open independent Android tasks and desktop windows. Pin saved Android KVMs to the launcher with a random local identifier.
- Add a setup guide, contextual troubleshooting and recovery for stuck video and input channels.
- Practice pointer alignment, virtual media, power and bandwidth without a device. Review and save a diagnostic report without connection identifiers.
- Manage stored credentials and media sharing, and transfer selected settings, shortcut sequences and calibration profiles as JSON.
- Schedule mouse movement, customize physical input and rotate the incoming picture with matching pointer coordinates. Monitor received traffic, adjust playback and tune Comet bitrate and FEC or JetKVM quality.
- Offer optional desktop MCP access for a single HTTPS session with timed grants and individual input approvals.
- Build and validate an unsigned HTTPS-only Play bundle separately from the GitHub APK. Update Android 0.7.0 in place.

## 0.7.0 · 2026-12-29

- Add Quick connect for recent KVMs. Preserve draft addresses and the target system across manual model and network changes. Suggest the Tailscale group for recognized addresses.
- Separate device verification from password entry. Handle failed logins and canceled biometric prompts on the verified device. Protect named connections from accidental replacement.
- Bring the remote OS and keyboard layout together in one picker. Show the selected OS in the session header and let the Windows keyboard open the same picker as other systems.
- Add a real-device testing guide, update screenshots and expand multilingual connection tests.
- Move Android to `dev.cielo.kvm.client` with a new signing certificate. Keep the Cielo KVM launcher name. This is a separate installation with its own profiles and credentials.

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
