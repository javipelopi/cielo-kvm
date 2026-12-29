# Cielo KVM

Control a computer from your phone or desktop through a **GL.iNet Comet Pro** or **JetKVM**. Connect over your LAN or Tailscale, choose the keyboard profile for the remote device and use the camera and microphone on the device in front of you.

**[Download 0.6.0](https://github.com/javipelopi/cielo-kvm/releases/tag/v0.6.0) · Experimental** · [User guide](docs/guide.md) · [Feature matrix](docs/compatibility.md) · [Build and test](DEVELOPMENT.md) · [Desktop packages](mac/README.md) · [☕ Buy Me a Coffee](https://buymeacoffee.com/javipelopi)

The interface is available in **English, Spanish, German and French**. Use the globe on the connection screen or **Settings → Interface language** during a session. The remote keyboard layout stays independent.

![Cielo KVM desktop connection screen with separate KVM, target OS and network selectors](docs/desktop.png)

## Quick start

1. Install a [release](https://github.com/javipelopi/cielo-kvm/releases/latest) for Android, macOS, Windows or Linux. The practice button below the connection form lets you try the keyboard, pointer and camera offline.
2. Connect the target's HDMI output and USB data port to the KVM. For Comet Pro, select **WebRTC (FEC)** in the device console. For JetKVM, finish local setup first.
3. Choose the system you control at the top of the screen. Select Mac, Windows or Android, or open the three-dot menu for Linux, iPad or BIOS. This sets the keyboard layout and shortcuts.
4. Choose LAN or Tailscale and enter the KVM's private address. Leave **Auto** selected to identify the device before login. If your firmware provides too little information, choose Comet or JetKVM manually.
5. Verify the HTTPS certificate fingerprint on first use. A JetKVM that only serves HTTP requires an explicit `http://` URL and confirmation. HTTP leaves the local login and signaling traffic unencrypted.

## Everyday use

- **Shortcut bar.** Select the pencil to move shortcuts with the handles or arrows. Create your own by choosing keys or recording a combination with a physical keyboard. Each target system remembers its own bar. [Customize shortcuts](docs/guide.md#customize-the-shortcut-bar)
- **Saved connections.** Open the list next to the address field to name each KVM. On Android 11 or later with strong biometrics and verified HTTPS, you can save a password. Leave the password field empty to unlock it on your next visit.
- **Pointer alignment.** If the pointers stay apart even when stationary, open Settings and start pointer calibration. Mark the remote pointer tip in two positions. Save a named profile per computer. Cielo remembers the last selection for each KVM address, target system and video resolution.
- **Session tools.** Open the additional tools menu for text entry, video settings, virtual media, power and diagnostics. Information icons explain model-specific features. The local console opens the manufacturer's interface in your browser and requires a separate login.

## Hardware and features

| Capability | GLKVM · Comet Pro GL-RM10 | JetKVM · original |
| --- | --- | --- |
| Direct video and input | WebRTC FEC, HID WebSocket | WebRTC and data channels |
| Audio in both directions | HDMI audio and USB microphone | USB audio and microphone when supported |
| Camera from the client | WebRTC camera to USB UVC | MJPEG at the format requested by the USB host |
| Virtual USB | Writable virtual drive, ISO, read-only disk, download from URL | Resumable upload, download, direct URL mount, disk and CD/DVD |
| Input | Absolute pointer, relative pad, keyboard, shortcuts and text | Same, with text typed from the selected layout |
| Shared tools | Named pointer calibrations, shortcut sequences, PNG capture and silent WebM clips where supported | Same |
| Power | Wake-on-LAN, ATX and Fingerbot where present | Wake-on-LAN, USB wake, ATX or DC extension |
| Video tools | Custom EDID, H.264 bitrate and FPS, HDMI privacy, OCR if available | Custom EDID, quality, codec, HDMI idle behavior and device display controls |
| Administration | Vendor console for networking, firmware, terminal and advanced settings | Vendor console for networking, firmware, terminal and advanced settings |

The integrations target [GLKVM](https://github.com/gl-inet/glkvm) with Comet Pro 1.10.x and [JetKVM 0.5.12](https://github.com/jetkvm/kvm/tree/release/0.5.12). Ports, USB resources and APIs differ by firmware. Older firmware and JetKVM Mini have not been validated. The app does not include vendor cloud sign-in.

### Phones and tablets as targets

A phone or tablet needs video output and USB host support at the same time. Use a suitable powered USB-C adapter. Select mirroring or desktop mode on the target. The target must accept a USB keyboard and mouse. External cameras and microphones also depend on the target app. No ADB or remote software agent is used.

### Controls that adapt to the client

The Android client distinguishes touch, mouse and pen events. Samsung DeX uses the current display geometry. S Pen options only appear on Samsung devices with pen support. If the OS intercepts a pen-button press, use the stationary long press. Desktop clients support mouse buttons, scrolling, keyboard input and trackpad zoom.

## Validation and feedback

The source includes input, local HTTP/HTTPS and WebSocket fixtures, browser UI tests, media negotiation tests and an Electron smoke test. Physical KVM sessions, native macOS and Windows launches and calls on real hardware still need verification. Keep a second access path available when testing power, video modes and USB changes.

[Report a compatibility result](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml) with the KVM model, firmware, client and target. Remove addresses, credentials, private screenshots and connection logs.

## Licensing and attribution

Cielo KVM is an independent project. GL.iNet and JetKVM are unaffiliated with it. The repository currently includes [third-party notices](THIRD_PARTY/NOTICE.txt) and [license texts for bundled components](THIRD_PARTY/). Desktop packages also contain the licenses for their runtime. No license has been specified for Cielo KVM's own source code.
