# Android sessions and shortcuts

## Work with two KVMs

1. Connect to the first computer, then choose **Settings → New session**. If you’re on the connection screen, use **Sessions and privacy → New session** instead.
2. In the new window, choose a different KVM. Use Recents to switch between the two Android tasks. On supported devices, you can also put the windows side by side in split screen or Samsung DeX.
3. Select the window you want before typing. The other visible window keeps its audio, microphone and camera on. Cielo releases held keys and mouse buttons in that window, cancels running key sequences and discards any screen clip in progress.
4. Disconnect each computer separately. Closing one window leaves the other running. A mounted disk stays connected to the KVM until you eject it.

Each window has its own WebView, input surface and native KVM connection. Android can pause a background window or close its task to free memory. If Android closes the task, reconnect to the KVM.

Both windows share saved KVMs, trusted certificates and preferences. If you change video, power or USB settings on a KVM, the change also affects other clients connected to it.

## Keep a call open in split screen or DeX

Keep the call window visible while you work in the other window. If Android takes the call window off screen or turns off the display, Cielo switches off **Audio**, **Mic** and **Camera**. Turn them back on when you return.

On Android 12 or later, pair your Bluetooth headset with the phone, then use the arrow beside **Audio** or **Mic** to select it under **Call audio**. Android pairs the speaker and microphone for calls. One Cielo window controls that choice at a time. If the headset reconnects while you’re working in the other window, return to the call window so Cielo can reopen its mic. On older versions, use the system sound settings if the headset is missing. [Test your audio](guide.md#test-the-audio-in-both-directions) before joining the meeting.

## Add a home screen shortcut

If your launcher supports pinning, open **My KVMs** and tap **•••** beside a saved computer. Select **Add to home screen**, choose a label others can see and confirm the launcher prompt.

The shortcut opens a separate task. Cielo verifies the KVM as usual and asks for biometrics or a password when required. If you forget the KVM, Cielo removes the local shortcut target and asks the launcher to disable the shortcut.

The launcher receives the label, icon and a random identifier. The address stays in app-private storage. Use a generic label if your home screen is visible to other people. Shortcuts are local to this device and are excluded from preference exports.

## Play and GitHub builds

The Google Play build requires HTTPS for both models. If your JetKVM only serves HTTP, you’ll need an HTTPS endpoint to use that build. The GitHub edition lets you choose HTTP for JetKVM after a warning. Anyone who can observe the HTTP traffic can read sensitive data, including your password. Use HTTPS wherever possible.

## Verification

After building the unsigned Android app, run `CHROME_BIN=/path/to/chromium python3 tests/android_sessions.py`. The suite checks native Play transport restrictions, JSON size limits, two KVM models across three simulated windows, display rebuilds, menu actions and shortcut selection. Use a real Android device to check launcher approval, split screen, focus changes with a physical keyboard, concurrent KVM streams, media permissions, file pickers and transitions to and from DeX.
