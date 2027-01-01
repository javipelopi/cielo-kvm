## Live Keyboard Translation

Type `ñ` on a Mac with Option+N followed by N. If the remote Windows computer uses a Spanish ISO keyboard, Cielo sends its `ñ` key. Command+C becomes Ctrl+C and Command+V becomes Ctrl+V. Both shortcuts use the remote clipboard.

[Live Keyboard Translation](https://github.com/javipelopi/cielo-kvm/blob/v0.13.0/docs/guide.md#live-keyboard-translation) works with Comet Pro and JetKVM on Android (including DeX), macOS, Windows and Linux. Direct input stays on by default.

1. Choose the OS and keyboard layout that match the remote computer. Click the field you want to type in.
2. Open **Settings → Live Keyboard Translation → Live translation**. Cielo remembers your choice for this KVM.
3. Type at your own pace. The typing bar shows what’s waiting to be sent. For private text, turn on **Hide text** before you start.

If the layout can’t type a character, sending pauses. Choose **Replace**, **Skip** or **Cancel pending**. Anything already sent stays on the remote computer. If the connection drops or the window loses focus, check the remote cursor before you resume.

## Update or install

On desktop, save your work and quit Cielo before replacing the app or extracted folder. Versions 0.10.0 through 0.12.0 may reject the update during signature verification. In that case, download the ZIP for your computer from this release.

On Android 0.10.0 or later from GitHub, open **Cielo updates → Check for updates** on the connection screen or in Settings. **Update and restart** closes all sessions. Android may ask for confirmation or require you to reopen the app.

- **Android** — Install the signed APK over 0.7.0 or later to keep your settings. For versions 0.4.0–0.6.0, follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.13.0/docs/guide.md#install-the-client).
- **macOS** — Choose arm64 for Apple silicon or x64 for Intel. Extract the ZIP and put `Cielo KVM.app` in a folder you can write to. The builds are ad hoc signed. Apple hasn’t notarized them.
- **Windows and Linux** — Extract the entire x64 ZIP to a writable location. Keep the folder named `Cielo KVM`. Open `Cielo KVM.exe` on Windows or `cielo-kvm` on Linux. Windows may warn that the publisher is unknown.
