**Cielo KVM 0.9.0** is the stable release of the Rust and TypeScript client for Android, macOS, Windows and Linux. If you already installed the 0.9.0 prerelease, you have the final build. No reinstall is needed.

## What changed

- Each window runs a local Rust module through WebAssembly. It handles keyboard and mouse reports, pointer calibration, HDMI profiles and parts of WebRTC negotiation.
- The shared interface and Electron desktop client now use TypeScript. The Android host continues to handle native controls, connections and biometric storage.
- Saved devices, custom shortcuts, all 194 keyboard layouts and pointer profiles carry over from 0.8.3 Final. The Testing assistant starts a fresh checklist when you upgrade from an earlier version.

## Install or update

- **Android** — Install the signed APK over 0.7.0 or 0.8.x. The package and signing certificate are unchanged. Keep Android System WebView up to date.
- **Desktop** — Choose the archive for your operating system and processor, then extract the entire ZIP. Mac builds use ad hoc signatures and lack Apple notarization. Windows builds have no project signing certificate.

See the [user guide](https://github.com/javipelopi/cielo-kvm/blob/main/docs/guide.md) for setup. To share a compatibility result, include your KVM model, firmware and client platform in the [hardware report](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml). Leave out passwords, private addresses and session recordings.
