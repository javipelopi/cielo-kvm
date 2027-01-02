# Cielo KVM changes

## 0.14.2 · 2027-01-02

- Restore focus to Live Keyboard Translation automatically when a saved KVM session becomes ready, even if the app window gains focus later.
- Keep direct keyboard mode for devices where translation is disabled. Android build 24 uses the existing package and signing certificate.

## 0.14.1 · 2027-01-01

- Fixed an empty draft when pasting text from macOS, Windows or Linux. Cielo checks the window and session again after reading the clipboard.
- On macOS, Command+Option+V works when you return to Cielo with Command held down or paste twice without releasing the modifiers.
- Fixed desktop permission checks that could prevent Cielo from listing audio devices or selecting a speaker.
- Hiding Cielo on macOS now turns off the camera, microphone and audio playback and ends temporary MCP access across all windows. Switching windows keeps calls running.
- Android build 23 keeps the same package and signing certificate as 0.7.0 through 0.14.0.

## 0.14.0 · 2027-01-01

- Keep the camera, microphone and playback running when switching between visible windows, including in Android split screen and Samsung DeX. Minimizing the call stops all three.
- Choose devices from the arrows beside Audio, Mic and Camera. Android 12 and later can route calls through a Bluetooth headset. Desktop clients can choose the microphone and speaker independently.
- Play a test tone, record and hear five seconds of speech locally, and check audio levels and packet counts on Comet Pro and JetKVM. Where available, JetKVM also reports whether the remote computer is using its USB microphone.
- Switch microphones or reconnect active audio channels without restarting the video stream.
- Android build 22 keeps the same package and signing certificate as 0.7.0 through 0.13.2.

## 0.13.2 · 2027-01-01

- Fixed Backspace on Android keyboards that delete text without sending a key event. Live Keyboard Translation asks the keyboard to turn off predictive corrections so it can send ordinary typing sooner.
- The typing bar shows only text that’s still waiting. The keyboard with an arrow opens live typing, and the shorter **Characters** label leaves more room on small screens.
- Android build 21 keeps the same package and signing certificate as 0.7.0 through 0.13.1.

## 0.13.1 · 2027-01-01

- Fixed a signature verification error that could stop desktop updates before the download began. On macOS, Windows and Linux, [install 0.13.1 manually](mac/README.md#update-the-app) to get the fix.
- If Cielo can’t verify an update, it keeps your sessions open and explains the failure. You can check again without restarting.
- Android build 20 uses the same package and signing certificate as 0.7.0 through 0.13.0. The Android updater is unchanged.

## 0.13.0 · 2027-01-01

- Turn on **Live Keyboard Translation** for a Comet Pro or JetKVM on Android, including DeX, macOS, Windows or Linux. Cielo translates composed characters and common editing shortcuts using the remote layout and OS. Direct input remains the default.
- The typing bar shows pending text and lets you hide it. If the selected layout can’t type a character, replace it, skip it or cancel the rest. Check the remote cursor before resuming after an interruption.
- Compare keyboard support across versions in **More → Compatibility** and on [cielokvm.com](https://cielokvm.com/compatibility/).
- Android build 19 keeps the same package and signing certificate as 0.7.0 through 0.12.0.

## 0.12.0 · 2027-01-01

- The lightning bolt in the session header opens **Shortcuts**. **Local clipboard** groups the two ways to move text between devices. **Remote copy** and **Remote paste** use the remote computer’s own clipboard.
- Choose **Paste to remote** in Shortcuts or on the keyboard to type short clipboard text with the remote layout. **Copy from screen** freezes the video and automatically recognizes text in multiple languages offline. Select words directly, drag the handles to adjust individual characters or edit the text before copying. If you opened the tool while typing, closing it restores the keyboard, including the special character panel.
- Press Ctrl+left Alt+V or Ctrl+left Alt+C on Windows, Linux and Android with a physical keyboard, including DeX. On Mac, use Command+Option+V or Command+Option+C. Standard copy and paste shortcuts still reach the remote computer.
- The keyboard toolbar stays on one row on a 320 px screen. Wider windows show shortcut hints on the buttons.
- Android build 18 keeps the same package and signing certificate as 0.7.0 through 0.11.0.

## 0.11.0 · 2027-01-01

- Link a KVM’s LAN and Tailscale addresses and use one name, keyboard layout and set of pointer profiles. Cielo verifies each address separately.
- Choose a streaming preset or let Cielo adjust shared quality during the session with your permission.
- Preview pasted text, check the keyboard layout and control typing speed. Copy text from a selected area using offline English OCR.
- Expand **Advanced settings** for detailed options in Settings, More and Video and display. Search still finds the controls inside.
- Compare features in **More → Compatibility** and on [cielokvm.com](https://cielokvm.com/compatibility/). The testing assistant can include the exact KVM model, firmware and Cielo version in hardware reports.
- Android build 17 keeps the same package and signing certificate as 0.7.0 through 0.10.0.

## 0.10.0 · 2026-12-31

- Open **Cielo updates** from the connection screen or Settings to check for a new version. **Update and restart** closes all sessions and installs the update.
- On macOS, Windows and Linux, Cielo verifies the release signature and download, then reopens the app. If the new version fails to start, the updater tries to restore the previous one.
- The GitHub APK verifies the download and signing certificate before asking Android to install the update. Android may require confirmation or ask you to reopen Cielo. Version code 16 keeps the package and certificate used since 0.7.0.
- The separate Google Play build uses Play’s in-app update flow. Other managed Android installations keep their existing update source.

## 0.9.0 · 2026-12-30

- Your saved devices, layouts, shortcuts and pointer calibrations carry over when you update. Android keeps the same application ID and native host. The version code is now 15.
- The shared client and Electron app now use strict TypeScript. Each window runs Rust locally to handle input reports, pointer calibration, display profiles, media negotiation and session rules.
- Android and desktop load WebAssembly asynchronously. A startup test checks that Android can still restore the display if loading takes longer than usual.
- The [upgrade checks](docs/upgrade-0.9.0.md) in CI compared the packaged client with 0.8.3 Final, including control reports, actions in the interface and saved settings.

## 0.8.3 Final · 2026-12-30

- You can search 194 keyboard layouts by name, country, language, code or keyboard family. Cielo remembers your choice for each remote OS, even when you transfer settings to another device.
- **Special characters** shows the punctuation and accented letters your layout can type. The dedicated `@` key is disabled if the layout can’t produce that character. On macOS, Cielo now maps Unicode Auto-Type input to AZERTY keys.
- Selecting a search result in **More** or **Settings** opens the submenu and highlights the control without activating it.
- The **Try the controls** button is gone from the connection screen. You can still practice offline in the Testing assistant.
- The final packages have their own `v0.8.3-final` tag. Android build 14 installs over the previous build.

## 0.8.3 · 2026-12-30

- A dedicated key sends `@` in one tap. The symbols panel stays open so you can type several characters from the selected layout.
- On macOS, Auto-Type could repeat “a” when different characters shared a physical key code. Cielo now reads the supplied text. If it can’t send a character, it pauses typing so a later Enter won’t submit an incomplete field.
- The symbols panel, macOS Unicode input and JetKVM text entry now use the same key combinations for ES, CH and US layouts, including dead keys and combinations with several modifiers.

## 0.8.2 beta · 2026-12-30

- You can preview how an HDMI profile fits your display, including 16:10 Mac displays, whole-number scaling and optional ultrawide timings. Loading a profile into the EDID editor leaves the KVM unchanged until you confirm.
- If your client already supports EDID imports, you can use Cielo presets exported as binary files or hexadecimal text.

## 0.8.1 beta · 2026-12-29

- The Testing assistant guides you through offline practice and hardware checks in English, Spanish, German and French. It tracks progress separately for each KVM and distinguishes passed, failed, skipped and pending checks.
- You can review and save a test report with or without technical diagnostics. On Android, you can share the text you reviewed through the system share sheet.
- Automatic network recovery stops trying to reconnect when JetKVM ends a session. Offline practice now shows when a scheduled mouse movement occurs.
- Release checks must pass before signing. CI tests Android 14 and 16 in emulators, compares 48 screenshots, simulates network failures, monitors memory under load in four windows and checks MCP permissions in a running Electron app. A longer test runs weekly.

## 0.8.0 beta · 2026-12-29

- You can open each KVM in a separate Android task or desktop window. Android shortcuts to saved KVMs use a random local identifier when you pin them to the launcher.
- The setup guide walks you through your first connection. Troubleshooting advice depends on what went wrong, and Cielo can recover when video or input stops responding.
- Offline practice lets you try pointer alignment, virtual media, power controls and bandwidth settings without a KVM. You can also review and save a diagnostic report that leaves out connection identifiers.
- You can manage saved credentials and media sharing in Cielo. A JSON export lets you transfer selected settings, shortcut sequences and calibration profiles.
- New input settings let you schedule small mouse movements and adjust how Cielo handles a physical keyboard and mouse. When you rotate the picture, the pointer follows it.
- The bandwidth meter shows incoming traffic. You can adjust playback, set the bitrate and FEC on Comet or choose a quality level on JetKVM.
- On desktop, you can grant a local MCP client temporary access to one HTTPS session. Each input request needs your approval.
- The GitHub APK updates Android 0.7.0 in place. The release job separately builds and validates an unsigned, HTTPS-only bundle for Google Play.

## 0.7.0 · 2026-12-29

- **Quick connect** shows recent KVMs. If you change the model or network manually, Cielo keeps the address you’ve entered and the target system you chose. It suggests the Tailscale group for addresses it recognizes.
- Cielo verifies the device before asking for your password. If sign-in fails or you cancel a biometric prompt, you can try again on the same verified device. Cielo also guards against overwriting a named connection by mistake.
- The remote OS and keyboard layout now share one picker. The Windows keyboard opens it just like the keyboards for other systems. The session header shows the selected OS.
- The project now includes a guide to testing on real hardware, updated screenshots and more connection tests across languages.
- Android now uses `dev.cielo.kvm.client` and a new signing certificate. The launcher still says Cielo KVM, but this version installs separately and has its own profiles and credentials.

## 0.6.0 · 2026-12-29

- Android and desktop now support English, Spanish, German and French. Cielo follows your regional language preferences unless you choose a different language, which it remembers. You can switch during a session without interrupting the video or changing the remote keyboard layout.
- Each remote system has its own shortcut bar. You can drag pinned shortcuts or use the arrows to move them. Restoring the default order keeps your custom shortcuts.
- You can edit shortcut names and key combinations in place, preview new shortcuts and record them from a physical keyboard. The editor now includes punctuation and numeric keypad keys.
- The language choice covers app dialogs, connection errors, accessibility labels, desktop menus and Android biometric prompts. Release tests check for regressions in language and shortcut handling.

## 0.5.0 · 2026-12-29

- Cielo identifies the KVM before sign-in, migrates your saved addresses and lets you name several connections on each network.
- On Android 11+, you can save a password for a verified HTTPS connection. Android Keystore and strong biometric authentication protect it.
- If the remote pointer stays off target, mark two points to calibrate absolute input. You can save named profiles for each KVM, target OS and decoded video resolution. Desktop pointer mapping is more accurate at the edges of the video.
- Cielo can import, validate, edit, export and restore HDMI EDID profiles for either KVM.
- Both devices can download images from URLs. JetKVM can also mount a URL directly and manage background downloads. Comet can mount read-only disk images. Cielo includes controls for removing files and managing USB devices.
- You can save the remote screen as a PNG, record silent WebM clips and run sequences of shortcuts. The documentation explains which controls each KVM offers and which require the manufacturer’s console.
- GitHub Actions builds all five release packages and checks the Android build against an offline signature before publishing.

## 0.4.0 · 2026-12-29

- Local connections now work with JetKVM as well as Comet Pro. With compatible firmware, JetKVM supports direct video, HID input, USB images, audio and camera forwarding.
- The Electron desktop app is available for Apple Silicon and Intel Macs, Windows x64 and Linux x64.
- You can choose a target profile independently of the KVM model. New options include Android, Linux, iPad and BIOS presets, custom key combinations and a relative mouse pad.
- Cielo includes controls for text entry, video, power, hardware extensions and diagnostics. The compatibility panel explains what each KVM supports. Advanced administration opens in the device console.
- S Pen settings appear only on Samsung devices with pen support. Cielo also handles other styluses.
- The Android test build uses a separate package and signing identity. Cielo 0.3.1 installations keep their own data.
