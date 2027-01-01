## Keep a call open while you work

You can switch between visible Comet Pro and JetKVM windows without interrupting the call. **The camera, microphone and audio stay on in the window you leave.** Use the toolbar to turn them off, or minimize the call window to stop all three.

The arrows beside **Audio**, **Mic** and **Camera** open device lists without turning capture on. On Android 12 or later, select a paired Bluetooth headset under **Call audio**. Android chooses the speaker and microphone together. On earlier Android versions, use the system sound settings. On desktop, choose each device separately.

## Check your audio before a meeting

Open **Settings → Sound and microphone** to play a tone or record and hear five seconds of speech. Turn off **Mic** in every session for a private test. Cielo discards the sample after playback.

During a call, compare the audio levels and packet counts in both directions. **Repair audio** reconnects the active sound channels while the video and camera stay on. The [audio guide](https://github.com/javipelopi/cielo-kvm/blob/v0.14.0/docs/guide.md#test-the-audio-in-both-directions) includes checks for a remote Mac.

## Update or install

On desktop 0.13.1 or later and Android 0.10.0 or later from GitHub, save your work and choose **Cielo updates → Check for updates → Update and restart**. This closes all sessions. Android may ask for confirmation or require you to reopen the app.

- **Desktop 0.13.0 or earlier** — [Install 0.14.0 manually](https://github.com/javipelopi/cielo-kvm/blob/v0.14.0/mac/README.md#update-the-app). Older versions may reject the update during signature verification.
- **macOS** — Choose arm64 for Apple silicon or x64 for Intel. Apple hasn’t notarized the ad hoc signed builds.
- **Windows and Linux** — Extract the entire x64 ZIP to a writable location. Keep the folder named `Cielo KVM`. Windows may warn that the publisher is unknown.
- **Android** — Install the signed APK over 0.7.0 or later to keep your settings. For 0.4.0 through 0.6.0, follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.14.0/docs/guide.md#install-the-client).
