# Cielo KVM

Control a computer from your phone or desktop through a **GL.iNet Comet Pro** or **JetKVM**. Connect over your LAN or Tailscale, choose the keyboard profile for the remote device and use the camera and microphone on the device in front of you.

**[Download 0.5.0](https://github.com/javipelopi/cielo-kvm/releases/tag/v0.5.0) · Experimental** · [Feature matrix](docs/compatibilidad.md) · Spanish interface · [Guía en español](docs/guia.md) · [Build and test](DESARROLLO.md) · [Desktop packages](mac/README.md) · [☕ Buy Me a Coffee](https://buymeacoffee.com/javipelopi)

![Cielo KVM desktop connection screen with separate KVM, target OS and network selectors](docs/desktop.png)

## Try it

1. Install a [release](https://github.com/javipelopi/cielo-kvm/releases/latest) or build for [Android](DESARROLLO.md) or [macOS, Windows and Linux](mac/README.md). Open **Probar los controles** for an offline keyboard, input and camera test.
2. Connect the target's HDMI output and a USB data port to the KVM. Leave **Auto** selected to identify the KVM at the supplied address before login. Select Comet or JetKVM manually for firmware with incomplete identification. For Comet Pro select **WebRTC (FEC)** in the vendor console.
3. Pick the **target**, independently of the device running Cielo. Mac, Windows and Android are in the header. The overflow menu also contains Linux, iPad and BIOS. The profiles change key legends and shortcuts, not the target OS.
4. Enter the KVM's private address. HTTPS is the default. Check the certificate fingerprint on first use. A JetKVM that only serves HTTP requires an explicit URL and confirmation. HTTP exposes the local login and signaling traffic to the network.
5. **Mis KVM** stores named connections. On Android 11+ with strong biometrics and verified HTTPS, opt in to protected password storage. Leave the password field empty on the next visit to unlock using Android biometrics.
6. For a persistent cursor offset open **Ajustes → Alinear el ratón**. Mark the remote pointer tip twice. Name the calibration for each computer. The last selection is remembered per KVM address, target system and video resolution.
7. Open **Más** for text entry, video settings, virtual media, power and diagnostics. Tap the information icons to see device-specific features. **Consola local** opens the vendor UI in your browser with an independent login.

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

Cielo KVM is an independent project. GL.iNet and JetKVM are unaffiliated with it. See [third-party notices](THIRD_PARTY/NOTICE.txt) and the licenses shipped with each desktop runtime.
