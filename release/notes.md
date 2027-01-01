Cielo 0.11.0 lets you keep one entry for a KVM you use at home and over Tailscale. It can also adjust streaming quality during a session and copy text from a selected area of the remote screen.

## What’s new

- **One KVM, two addresses.** Open **My KVMs → ••• → Link another address**. Verify each HTTPS address separately. Cielo can choose the first one to respond or use the one you pick. Both share your keyboard layout and pointer profiles. Switching addresses requires a fresh sign-in.
- **Streaming modes.** Choose a preset in **More → Video and display**, or allow **Automatic** to adjust quality as your connection changes. This can affect other viewers. Automatic adjustments stop if another viewer changes the quality.
- **Clipboard tools.** Open **More → Type text** to check the keyboard layout, review line breaks and choose a typing speed. You can cancel while Cielo types. **Copy text from an area** reads English text offline on both KVMs. Cielo only reads your clipboard when you choose to paste.
- **Simpler menus.** Expand **Advanced settings** in **Settings**, **More** or **Video and display**. Each panel remembers your choice. Search still finds hidden controls.
- **Compatibility.** Open **More → Compatibility** to check your current session or [compare models, firmware and Cielo versions](https://cielokvm.com/compatibility/).

## Update or install

If you have 0.10.0 from GitHub, open **Cielo updates → Check for updates** on the connection screen or in Settings. Save your work before selecting **Update and restart**. This closes all sessions. Android may ask for confirmation or require you to reopen the app.

For a new installation or an earlier version, choose the download for your device.

- **Android** — Install the signed APK over 0.7.0 or later to keep your settings. For versions 0.4.0–0.6.0, follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.11.0/docs/guide.md#install-the-client).
- **macOS** — Choose arm64 for Apple silicon or x64 for Intel. Extract the ZIP and put `Cielo KVM.app` in a folder you can write to. The builds are ad hoc signed. Apple hasn’t notarized them.
- **Windows and Linux** — Extract the entire x64 ZIP to a writable location. Keep the folder named `Cielo KVM`. Open `Cielo KVM.exe` on Windows or `cielo-kvm` on Linux. Windows may warn that the publisher is unknown.
