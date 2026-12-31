If you installed the Cielo KVM 0.9.0 prerelease, you already have the stable build. There's nothing to reinstall.

## What changes when you update

Your saved devices, shortcuts and pointer profiles carry over from 0.8.3 Final. All 194 keyboard layouts are still available. The Testing assistant starts a new checklist when you upgrade from an earlier version.

The interface and Electron desktop app now use TypeScript. Each window runs Rust locally through WebAssembly to handle keyboard and mouse input, pointer calibration, HDMI profiles and parts of WebRTC negotiation. Android still handles native controls, connections and biometric storage.

## Install or update

On **Android**, install the signed APK over 0.7.0 or 0.8.x. The package name and signing certificate are unchanged. Keep Android System WebView up to date.

On **macOS, Windows or Linux**, download the ZIP for your operating system and processor. Extract the whole archive before opening Cielo. The Mac builds have ad hoc signatures and aren't notarized by Apple. The Windows build has no project signing certificate.

See the [user guide](https://github.com/javipelopi/cielo-kvm/blob/main/docs/guide.md) for help connecting. If you try Cielo on your own hardware, [tell us how it went](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml). Include your KVM model, firmware and the platform running Cielo. Leave out passwords, private addresses and session recordings.
