# Android sessions and shortcuts

## Work with two KVMs

1. Connect to the first computer. Open **Settings → New session**. On the connection screen, use **Sessions and privacy → New session**.
2. Choose a different KVM in the new Android task. Switch between tasks in Recents. On supported devices, arrange the windows in split screen or Samsung DeX.
3. Focus the intended window before typing. Switching focus releases pressed keys and mouse buttons, cancels a running key sequence and stops local recording, speaker playback, camera and microphone. Turn audio or capture back on where needed. A system permission prompt can temporarily take focus while you approve a camera or microphone request.
4. Disconnect each computer separately. Closing one window leaves the other window running. A mounted disk remains connected at the hardware until you eject it.

Each window has its own WebView, input surface and native KVM connection. Android may pause background rendering or reclaim a task under memory pressure. A reclaimed task needs a fresh connection. The list of saved KVMs, trusted certificates and user preferences is shared. Changing video, power or USB settings on the KVM itself affects other clients connected to that same hardware.

## Add a home screen shortcut

In **My KVMs**, tap **•••** beside a saved computer, select **Add to home screen**, choose a public label and confirm the launcher prompt. This option appears only when the launcher supports pinning. A shortcut opens its own task and starts normal verification. Biometric and password requirements still apply. Forgetting the KVM removes the local shortcut target and requests that the launcher disable the corresponding shortcut.

The launcher receives the label, icon and a random identifier. The address stays in app-private storage. Use a generic label if your home screen is visible to other people. Shortcuts are local to this device and are excluded from preference exports.

## Play and GitHub builds

The Google Play build requires HTTPS to connect to either model. A JetKVM serving only HTTP needs an HTTPS endpoint. The GitHub edition retains the explicit HTTP option for JetKVM with a warning. With HTTP, sensitive traffic, including passwords, can be read by anyone able to observe that traffic. Use HTTPS wherever possible.

## Verification

After building the unsigned Android app, run `CHROME_BIN=/path/to/chromium python3 tests/android_sessions.py`. The suite checks native Play transport restrictions, JSON size limits, two KVM models across three simulated windows, display rebuilds, menu actions and shortcut selection. Use a real Android device to check launcher approval, split screen, focus changes with a physical keyboard, concurrent KVM streams, media permissions, file pickers and transitions to and from DeX.
