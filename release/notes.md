Cielo KVM 0.7.0 simplifies connecting to the GL.iNet Comet Pro GL-RM10 and the original JetKVM.

## Android installation

**Install 0.7.0 as a separate app.** The launcher name is still **Cielo KVM**. Version 0.7.0 uses a new package ID and signing certificate, so it can run alongside 0.4.0–0.6.0. Both icons have the same name. Open the new app from the installer to tell them apart.

Saved devices, passwords, trusted certificates, shortcuts and pointer profiles stay in the previous installation. Keep it until you have copied the settings you need, reconnected and verified the new app. Uninstalling the old app removes its local data.

## What's new

- **Quick connect** shows the two most recently saved or used KVMs when you have multiple devices and enough space. Open **My KVMs** for the full list.
- **Connection** keeps model detection and network grouping in one place. Start with the address. Cielo suggests Tailscale for its IPv4 range and names ending in `.ts.net`. Changing the group or model keeps your address and target selection.
- **Sign in** appears after Cielo identifies the KVM and completes any required certificate verification. Selecting a saved address no longer submits a blank password. Retry a password or cancel a biometric prompt without retyping the address.
- **Remote computer** groups the target OS and keyboard layout. Open it from the connection form, session title or virtual keyboard. The Windows keyboard button now opens the picker. The globe still changes only the interface language.

## Downloads and testing

Choose the Android APK or the ZIP for your desktop. Use **macOS-arm64** for Apple silicon and **macOS-x64** for Intel. The Mac builds are ad hoc signed and have not been notarized by Apple. Windows may display an unknown publisher warning. SHA256SUMS.txt lists all five packages.

This is an experimental release. Automated checks use simulated devices. Physical KVM sessions and Samsung DeX transitions still need testing.

[User guide](https://github.com/javipelopi/cielo-kvm/blob/v0.7.0/docs/guide.md) · [Compatibility](https://github.com/javipelopi/cielo-kvm/blob/v0.7.0/docs/compatibility.md) · [Help test on real hardware](https://github.com/javipelopi/cielo-kvm/blob/v0.7.0/docs/hardware-testing.md)
