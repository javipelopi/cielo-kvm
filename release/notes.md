Cielo KVM 0.12.0 lets you select text directly on the remote screen. Recognition runs offline on Android, macOS, Windows and Linux, with all language models included.

## Copy and paste between devices

Open **Shortcuts** with the lightning bolt at the top right, or use the on-screen keyboard. Both offer the same two actions.

- **Copy from screen** freezes the video while the remote computer keeps running. Tap a word or drag across lines, adjust the handles and choose **Copy**. Check commands and URLs for recognition errors. You can edit the text before copying.
- **Paste to remote** reads your local clipboard once and types short text using the remote keyboard layout. Click the destination field first. To review a draft before sending, choose **More → Type text**.

**Remote copy** and **Remote paste** in your favorites use the remote computer’s own clipboard. They leave your local clipboard alone.

## Physical shortcuts

| Action | Windows, Linux and Android with a keyboard, including DeX | macOS |
| --- | --- | --- |
| Paste to remote | Ctrl + left Alt + V | Command + Option + V |
| Copy from screen | Ctrl + left Alt + C | Command + Option + C |

The shortcuts work with the on-screen keyboard closed. On small phones the keyboard keeps both actions in one row. See the [clipboard guide](https://github.com/javipelopi/cielo-kvm/blob/v0.12.0/docs/clipboard.md) for supported scripts and selection tips.

## Update or install

If you have 0.10.0 or 0.11.0 from GitHub, open **Cielo updates → Check for updates** on the connection screen or in Settings. Save your work before selecting **Update and restart**. This closes all sessions. Android may ask for confirmation or require you to reopen the app.

For a new installation or an earlier version, choose the download for your device.

- **Android** — Install the signed APK over 0.7.0 or later to keep your settings. For versions 0.4.0–0.6.0, follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.12.0/docs/guide.md#install-the-client).
- **macOS** — Choose arm64 for Apple silicon or x64 for Intel. Extract the ZIP and put `Cielo KVM.app` in a folder you can write to. The builds are ad hoc signed. Apple hasn’t notarized them.
- **Windows and Linux** — Extract the entire x64 ZIP to a writable location. Keep the folder named `Cielo KVM`. Open `Cielo KVM.exe` on Windows or `cielo-kvm` on Linux. Windows may warn that the publisher is unknown.
