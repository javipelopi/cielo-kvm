# Cielo KVM privacy policy

Effective December 29, 2026. Updated January 1, 2027. This policy covers Cielo KVM for Android, macOS, Windows and Linux, maintained by [javipelopi](https://github.com/javipelopi).

## What leaves your device

Cielo connects to the KVM address you choose over your network or an existing Tailscale connection. When you link LAN and Tailscale addresses, Cielo can check both previously verified HTTPS endpoints at connection time and during recovery. These status requests contain no login credentials. Your network and DNS providers handle those connections under their own policies. Cielo has no account service, advertising or analytics backend. The project does not sell your data.

- The KVM receives your login information, connection details, input and device commands. It sends screen video, status and any enabled audio to Cielo. The connected computer receives the input and any enabled virtual peripherals.
- You choose whether to use the camera or microphone. In a live session, Cielo sends the audio or video you enable to the KVM, which forwards it to the remote computer. Meeting software and anyone with access to that computer may see, hear or record it. **Sharing continues when you click another window while the call stays visible.** Use the toolbar to stop sharing. In offline practice, the camera and microphone stay local.
- **Find audio devices** briefly opens the microphone to show device names. **Record and play back** keeps a five-second sample in memory on this device and discards it after playback or cancellation. Cielo never sends the recording to the KVM. Turn off **Mic** in every session before a private test because a live microphone continues to transmit while you test it.
- When you choose **Paste to remote** in Shortcuts, on the keyboard or with a physical shortcut, Cielo reads plain text from this device’s clipboard once. It can type that text immediately on the remote computer. To review the text first, use **More → Type text → Paste from clipboard**. **Remote copy** and **Remote paste** send key combinations and leave the local clipboard alone.
- **Copy from screen** and **More → Copy text from an area** freeze a video frame and automatically recognize text on this device. Cielo includes the models in the app, writes to the clipboard only when you copy and discards the frame and recognized text when you close the tool. Cielo keeps no clipboard history. Your operating system may store or sync copied text. Comet’s separate screen reader uses its own OCR engine.
- You decide what to type, paste, upload or mount. If you mount a network image, the KVM may contact the server hosting it. Files you store on the KVM may stay there after you disconnect. Use the KVM’s controls to unmount or delete them.
- The manufacturer’s console opens separately and has its own login and data practices. You configure Tailscale outside Cielo.
- When you check for updates in a GitHub build, Cielo requests the latest public release from GitHub. Choosing **Update and restart** downloads the package and, on desktop, its signed release information. GitHub and its download servers see your IP address. Cielo sends no KVM addresses, credentials or session data. Verification takes place on your device.
- The Play build uses Google Play to check eligibility and install updates. Play can use device information, the app version and installed modules or asset packs to determine availability and download size. Cielo only checks when asked or when resuming a requested update.
- Desktop MCP access is off by default. If you allow it, a local client can request images of the remote screen for up to 15 minutes. That client may send the images to its AI provider. If you also enable control, you must approve each click or key combination separately. Use the MCP button to stop access. The KVM has its own independent agent settings.

## Local storage and security

Cielo stores connection names, addresses, usernames, preferences, shortcuts, calibration data and approved certificate fingerprints on this device. Verify a new fingerprint independently. The Play build requires HTTPS. The GitHub build can also connect to JetKVM over HTTP after a warning. HTTP exposes login and signaling data to network observers.

On compatible Android devices, you can save passwords for verified HTTPS connections. Android Keystore protects the encryption key. Android checks your biometrics. Cielo never receives your biometric templates. The desktop app doesn’t save passwords. When you pin a shortcut, your launcher can see its label and a random identifier.

## Your choices

- Open **Settings → Privacy and data** to stop camera or microphone capture. Revoke device permissions in system settings. Disconnect each open session separately.
- Choose **Remove saved password** during a session or forget the device under **My KVMs**. Forgetting a device also clears local trust and credentials for that address. To remove all Cielo preferences, clear Android app storage or remove the desktop user profile after quitting the app.
- Screenshots, recordings, downloaded files and settings backups stay where you saved them until you delete them. Check whether that location syncs to the cloud. Keep backups private because they include names, addresses and custom shortcuts.
- The testing assistant stores results and symptom categories on your device, separately for each setup and for offline practice. Choose **Clear results** to erase the current checklist. Forgetting a KVM clears its checklists. Copies you’ve exported or shared remain outside the app.
- Test reports include the Cielo version, client type and test results. Each hardware result also records the date, feature ID, target OS profile and available KVM details, including the model, hardware revision, software versions and active power extension. You can enter missing details yourself. You choose whether to include current diagnostics. Review the report before saving it or opening the Android share sheet. If you share it, the app or recipient you select receives that data.
- Troubleshooting reports include technical details such as the device family, connection state, network type, resolution and media statistics. You review them before saving. Cielo never uploads a report automatically. Remove sensitive details before posting a report.

## Contact

The [Cielo KVM issue tracker](https://github.com/javipelopi/cielo-kvm/issues) is public. Use it for general privacy questions or to ask how to get in touch privately. Leave out addresses, tokens, passwords, screenshots and personal information. Cielo maintainers cannot access or erase data on your devices remotely.
