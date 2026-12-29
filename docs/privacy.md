# Cielo KVM privacy policy

Effective December 29, 2026. This policy covers Cielo KVM for Android, macOS, Windows and Linux, maintained by [javipelopi](https://github.com/javipelopi).

## What leaves your device

Cielo has no account service, advertising or analytics backend. The project does not sell your data. You select the KVM address. Cielo connects to it over your network or an existing Tailscale connection. Network and DNS providers handle connections under their own policies.

- The KVM receives your login information, connection details, input and device commands. It sends screen video, status and any enabled audio to Cielo. The connected computer receives the input and any enabled virtual peripherals.
- Camera and microphone access are optional. If you enable them in a live session, media goes to the KVM for forwarding to the target. Meeting software and other people with access to the target may see, hear or record it. Use the toolbar to stop sharing. Offline practice keeps the camera and microphone local.
- You choose what to type, paste, upload or mount. Network images may cause the KVM to contact the server hosting the image. Files stored on the KVM can remain there after disconnection. Use the KVM's own controls to unmount or delete them.
- The vendor console opens separately and has its own login and data practices. A Tailscale connection is configured outside Cielo.
- Desktop MCP access is off by default. With your permission a local client can request images of the remote screen for up to 15 minutes. It may send them to its AI provider. Optional control requires separate approval for each click or key combination. Stop access with the MCP button. The KVM's own agent settings are independent.

## Local storage and security

Cielo stores connection names, addresses, usernames, preferences, shortcuts, calibration data and approved certificate fingerprints on this device. Verify a new fingerprint independently. The Play build requires HTTPS. The GitHub build can also connect to JetKVM over HTTP after a warning. HTTP exposes login and signaling data to network observers.

On compatible Android devices you can save passwords for verified HTTPS connections. Android Keystore protects the encryption key. Android performs the biometric check and Cielo never receives biometric templates. Desktop has no saved-password feature. A pinned launcher shortcut exposes its label and a random identifier to your launcher.

## Your choices

- Open **Settings → Privacy and data** to stop camera or microphone capture. Revoke device permissions in system settings. Disconnect each open session separately.
- Choose **Remove saved password** during a session or forget the device under **My KVMs**. Forgetting a device also clears local trust and credentials for that address. To remove all Cielo preferences, clear Android app storage or remove the desktop user profile after quitting the app.
- Saved screenshots, recordings, downloaded files and settings backups remain wherever you saved them until you delete them. Check any cloud sync enabled for that location. Backups include names, addresses and custom shortcuts. Keep them private.
- The testing assistant keeps checklist outcomes and symptom categories locally for each KVM and separate offline practice. Clear them with **Clear results**. Forgetting a saved KVM clears its checklist. Test reports include the app version, client type, model family where applicable and test outcomes. Current technical diagnostics are optional. You can review the exact contents before saving or opening the Android share sheet. Sharing gives the chosen app or recipient the data you reviewed. Deleting your local results does not delete copies already exported or shared.
- Troubleshooting reports contain selected technical details such as the device family, connection state, network type, resolution and media statistics. You review them before saving. Cielo never automatically uploads a report. Remove sensitive information before voluntarily posting anything.

## Contact

Use the [Cielo KVM issue tracker](https://github.com/javipelopi/cielo-kvm/issues) for general privacy questions or to request a private contact route. It is public. Do not include addresses, tokens, passwords, images of your screen or personal information. Cielo maintainers cannot remotely access or erase data on your devices.
