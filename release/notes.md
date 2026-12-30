**Cielo KVM 0.9.0** is a prerelease for testing the new Rust and TypeScript client on Android, macOS, Windows and Linux.

The interface, saved devices and keyboard layouts carry over from 0.8.3 Final. Rust now handles keyboard and mouse reports, pointer calibration, HDMI profiles and parts of WebRTC negotiation. Each window runs its own local WebAssembly instance. Android users should keep Android System WebView up to date.

## Updating

The Android APK keeps the application ID and signing configuration used since 0.7.0. Its version code is 15. Export preferences before testing. Exports exclude passwords and trusted certificate fingerprints. Returning to an older Android build can require uninstalling the newer app and losing its local data.

On desktop, extract the entire archive for your platform. Mac builds use ad hoc signatures and lack notarization. Windows builds have no project signing certificate.

## What to test

Open the Testing assistant and start with offline practice. Then check pointer alignment, your keyboard layout, video and audio in both directions, and USB with a disposable image on your KVM. The assistant starts a fresh checklist for this version. Automated comparisons use synthetic devices and cannot confirm the behavior of your firmware or physical setup.
