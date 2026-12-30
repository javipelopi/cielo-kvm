**Cielo KVM 0.8.3 beta** adds one-tap symbols and fixes repeated “a” characters during macOS Auto-Type. The Android APK updates 0.7.0 and previous 0.8.x releases in place.

## Try the keyboard

1. Choose **Remote computer** and select the system and active keyboard layout on the remote machine. ES, CH and US use different key combinations.
2. Tap `@` on the virtual keyboard. Tap `#+=` to enter several symbols, then **ABC** to return to letters.
3. On a Mac running Cielo, try a dummy KeePassXC entry with username `aB7@.z` and the Auto-Type sequence `{USERNAME}` only. Focus a blank remote text editor and check for those exact six characters before using real data.

If **Typing paused** appears, wait for Auto-Type to finish, dismiss the message and clear any partial input. Check the remote keyboard layout. Some characters cannot be sent on every layout.

## Display profiles and testing

This beta includes the 0.8.2 Mac and ultrawide profiles under **More → Video and display → Monitor EDID → Match my display**. Save the current EDID and keep a second way to reach the target before applying a change. There is no timed rollback.

Automated checks simulate macOS key events for JetKVM and Comet Pro. Auto-Type with a real Mac and physical KVM still needs verification. The Mac packages use ad hoc signatures without notarization. The Windows package has no project signing certificate.

[Keyboard guide](https://github.com/javipelopi/cielo-kvm/blob/v0.8.3/docs/guide.md#type-symbols-and-use-macos-auto-type) · [Hardware testing](https://github.com/javipelopi/cielo-kvm/blob/v0.8.3/docs/hardware-testing.md) · [Display profiles](https://github.com/javipelopi/cielo-kvm/blob/v0.8.3/docs/display-profiles.md) · [Installation](https://github.com/javipelopi/cielo-kvm/blob/v0.8.3/docs/guide.md#install-the-client) · [Privacy](https://github.com/javipelopi/cielo-kvm/blob/v0.8.3/docs/privacy.md)
