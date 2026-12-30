# Cielo KVM

Control a computer from your phone or desktop through a **GL.iNet Comet Pro** or **JetKVM**. Connect over your LAN or Tailscale, choose the keyboard profile for the remote device and use the camera and microphone on the device in front of you.

**[Download 0.8.3 Final](https://github.com/javipelopi/cielo-kvm/releases/latest) · Experimental** · [User guide](docs/guide.md) · [Feature matrix](docs/compatibility.md) · [Build and test](DEVELOPMENT.md) · [Desktop packages](mac/README.md) · [☕ Buy Me a Coffee](https://buymeacoffee.com/javipelopi)

The interface is available in **English, Spanish, German and French**. Use the globe on the connection screen or **Settings → Interface language** during a session. The remote keyboard layout stays independent.

![Cielo KVM connection screen at desktop width in the HTTPS-only build](docs/desktop.png)

**Android 0.8.3 Final updates 0.7.0 and 0.8.x in place, including the first 0.8.3 build.** These versions install separately from 0.4.0–0.6.0. The launcher name remains Cielo KVM. Keep the old installation until you have copied your settings and connected from the new one. [Android installation guide](docs/guide.md#install-the-client)

## 0.9.0 development

The shared client and Electron sources now use TypeScript. Rust runs locally in each window through WebAssembly. The Android host still uses Java. See the [build instructions](DEVELOPMENT.md#build-the-shared-client) and [comparisons with the 0.8.3 Final code](docs/upgrade-0.9.0.md). The stable download link above stays on 0.8.3 Final during testing.

## What’s new in 0.8.3 Final

**Find a control.** Search **More** or **Settings** for a feature such as EDID, scheduled jiggle or scroll direction. Select a result to jump to the matching panel. [Search the menus](docs/guide.md#find-a-control)

**Pick the remote layout.** Search 194 layouts by language, country, key order or code. The 17 primary layouts and 177 additional XKB maps work offline. Use an XKB profile only with a matching input source. [Find a keyboard layout](docs/guide.md#find-a-keyboard-layout)

**Type an email address.** Tap `@` on the virtual keyboard or open **Special characters** to enter several symbols. On a Mac, [try KeePassXC Auto-Type](docs/guide.md#type-symbols-and-use-macos-auto-type) with a dummy entry. Choose the keyboard layout used by the remote computer.

<p>
  <img src="docs/menu-search.png" width="245" alt="Search results for scroll speed and direction with paths to the mouse settings">
  <img src="docs/remote-computer.png" width="245" alt="Searching for Swiss German and Swiss French keyboard layouts">
  <img src="docs/special-characters.png" width="245" alt="Special characters on the Spanish ISO keyboard with a shortcut back to ABC">
</p>

**Match a Mac or ultrawide display.** Connect and open **More → Video and display → Monitor EDID**. Save the current EDID, then preview **Match my display** or choose a [Cielo preset](docs/display-profiles.md). Experimental timings require a manual selection. Keep another way to reach your target before applying a profile.

**Help test Cielo in a few minutes.** Open the sliders on the home screen and choose **Testing assistant** for offline practice. Once connected, use **Settings → Testing assistant** to check the actual KVM. You can test just one feature, review the results and save a report without device addresses. [How to test and share results](docs/hardware-testing.md#use-the-testing-assistant)

Open **Settings → New session** to keep several computers connected. Each window keeps its own video, input and connection. Use [Android tasks, DeX and home screen shortcuts](docs/android-sessions.md) or open [desktop windows](mac/README.md) side by side.

- **Set up step by step** walks you through LAN or Tailscale, the KVM address and the target keyboard. The **Testing assistant** includes an offline pointer challenge and simulated virtual media, video and power controls.
- **Controls and bandwidth** includes [scheduled mouse movement, scrolling, orientation and live video statistics](docs/controls.md).
- **Troubleshoot** helps diagnose connection failures. Review the technical report locally before saving. **Privacy and data** lets you [transfer your settings](docs/guide.md#transfer-settings) without exporting passwords.
- **Agents and API** offers [temporary local MCP access](docs/agents.md) on desktop. Access starts off. You approve every requested click or shortcut.

[Privacy policy](docs/privacy.md) · [Google Play test preparation](docs/play.md) · [Hardware checks](docs/hardware-testing.md)

## Quick start

1. Install a [release](https://github.com/javipelopi/cielo-kvm/releases/latest) for Android, macOS, Windows or Linux. For offline practice, open the sliders on the connection screen and choose **Testing assistant**.
2. Connect the target's HDMI output and USB data port to the KVM. For Comet Pro, select **WebRTC (FEC)** in the device console. For JetKVM, finish local setup first.
3. Pick a saved device in **My KVMs** or enter the KVM address. Cielo checks only that address. Open **Connection** to change Auto to Comet or JetKVM, or to change the LAN or Tailscale group.
4. Open **Remote computer** to match the target OS and keyboard layout. For example, choose Windows and US for a Windows machine with a US keyboard, even if Cielo runs on Android. You can also select the session title to change this later.
5. Select **Connect** and check the HTTPS fingerprint on first use. Only JetKVM can use an explicit `http://` address with confirmation. HTTP leaves login and signaling traffic unencrypted.
6. Check the identified KVM and address, then **Sign in**. If the JetKVM allows access without a password, leave the field empty. Cielo asks for biometric confirmation when a saved Android password is available.

## Everyday use

- **Shortcut bar.** Select the pencil to move shortcuts with the handles or arrows. Create your own by choosing keys or recording a combination with a physical keyboard. Each target system remembers its own bar. [Customize shortcuts](docs/guide.md#customize-the-shortcut-bar)
- **Saved connections.** Open the list next to the address field to name each KVM. On Android 11 or later with strong biometrics and verified HTTPS, you can save a password. Select the device to unlock it on your next visit.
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

## Help test Cielo

Have a Comet Pro or original JetKVM? [Try a short test on your own equipment](docs/hardware-testing.md) and share what worked or where you got stuck. You can help by checking one task, such as reconnecting to a saved computer or switching between Samsung DeX and the phone. We never need your login or network access.

## Validation and feedback

The source includes input, local HTTP/HTTPS and WebSocket fixtures, browser UI tests, media negotiation tests and an Electron smoke test. Physical KVM sessions, native macOS and Windows launches and calls on real hardware still need verification. Keep a second access path available when testing power, video modes and USB changes.

[Report a compatibility result](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml) with the KVM model, firmware, client and target. Remove addresses, credentials, private screenshots and connection logs.

## Licensing and attribution

Cielo KVM is an independent project. GL.iNet and JetKVM are unaffiliated with it. The repository currently includes [third-party notices](THIRD_PARTY/NOTICE.txt) and [license texts for bundled components](THIRD_PARTY/). Desktop packages also contain the licenses for their runtime. No license has been specified for Cielo KVM's own source code.
