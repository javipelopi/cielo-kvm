## Paste from your computer

On macOS, Windows and Linux, **Paste to remote** could open an empty draft even when you had copied text. Cielo now waits for the clipboard and checks that the same KVM window still has focus before sending the text.

- **Mac** — Press **Command+Option+V** to paste from your Mac. You can keep Command and Option held down between pastes. **Command+V** still goes to the remote computer.
- **Windows and Linux** — Press **Ctrl+left Alt+V** or open **Shortcuts → Paste to remote**.

## Audio and privacy

Cielo now recognizes the desktop permissions needed to list audio devices and select a speaker. Use the arrow beside **Audio** to choose an output.

On macOS, hiding Cielo stops the camera, microphone, audio playback and temporary MCP access in every window. Switching between visible windows keeps your call running.

## Update or install

On desktop 0.13.1 or later and Android 0.10.0 or later from GitHub, save your work and choose **Cielo updates → Check for updates → Update and restart**. This closes all sessions. Android may ask for confirmation or require you to reopen the app.

- **Desktop 0.13.0 or earlier** — [Install 0.14.1 manually](https://github.com/javipelopi/cielo-kvm/blob/v0.14.1/mac/README.md#update-the-app). Older versions may reject the update during signature verification.
- **macOS** — Choose arm64 for Apple silicon or x64 for Intel. Apple hasn’t notarized the ad hoc signed builds.
- **Windows and Linux** — Extract the entire x64 ZIP to a writable location. Keep the folder named `Cielo KVM`. Windows may warn that the publisher is unknown.
- **Android** — Install the signed APK over 0.7.0 or later to keep your settings. For 0.4.0 through 0.6.0, follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.14.1/docs/guide.md#install-the-client).
