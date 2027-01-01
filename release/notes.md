## Live Keyboard Translation

On Android, Backspace now removes the last pending character even when the on-screen keyboard sends no key event. If three characters are waiting, pressing Backspace once leaves two. Once the queue is empty, Backspace goes to the remote computer.

The typing bar clears each character as Cielo sends it. Android now asks the keyboard to turn off predictive corrections in live mode so it can send ordinary typing sooner. Your keyboard still controls when it finishes composing an accent or a word.

On Comet Pro and JetKVM, open **Keyboard** and select the keyboard with an arrow to [turn on live typing](https://github.com/javipelopi/cielo-kvm/blob/v0.13.2/docs/guide.md#live-keyboard-translation). The symbol button now reads **Characters**.

## Update or install

On desktop 0.13.1 or Android 0.10.0 and later from GitHub, save your work and choose **Cielo updates → Check for updates → Update and restart**. This closes all sessions. Android may ask for confirmation or require you to reopen the app.

- **Desktop 0.13.0 or earlier** — [Install 0.13.2 manually](https://github.com/javipelopi/cielo-kvm/blob/v0.13.2/mac/README.md#update-the-app). Older versions may reject the update during signature verification.
- **macOS** — Choose arm64 for Apple silicon or x64 for Intel. Apple hasn’t notarized the ad hoc signed builds.
- **Windows and Linux** — Extract the entire x64 ZIP to a writable location. Keep the folder named `Cielo KVM`. Windows may warn that the publisher is unknown.
- **Android** — Install the signed APK over 0.7.0 or later to keep your settings. For 0.4.0 through 0.6.0, follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.13.2/docs/guide.md#install-the-client).
