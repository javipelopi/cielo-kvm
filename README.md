# Cielo KVM

Cielo lets you use a GL.iNet Comet Pro or an original JetKVM from Android, macOS, Windows or Linux. You can keep both computers open side by side, use a different keyboard layout for each and switch between them without signing out. Connect over your local network or Tailscale.

[Download 0.9.0](https://github.com/javipelopi/cielo-kvm/releases/latest) · [User guide](docs/guide.md) · [Check your model](docs/compatibility.md) · [Build and test](DEVELOPMENT.md) · [Desktop packages](mac/README.md) · [Hardware fundraiser](https://gofund.me/c6227bfb9) · [Buy Me a Coffee](https://buymeacoffee.com/javipelopi)

![Cielo KVM connection screen in the HTTPS-only build](docs/desktop.png)

## Quick start

1. Install the [app for your device](https://github.com/javipelopi/cielo-kvm/releases/latest). If you don't have a KVM handy, open the sliders on the connection screen and choose **Testing assistant**. You can practice moving the pointer and try simulated video, virtual media and power controls.
2. Connect the remote computer's HDMI output and USB data port to the KVM. On a Comet Pro, select **WebRTC (FEC)** in its web console. On a JetKVM, finish the local setup first.
3. Enter the KVM address or choose a saved device in **My KVMs**. Cielo checks only the address you give it. Under **Connection**, you can pick the model yourself and switch between your LAN and Tailscale lists. Choose **Set up step by step** if you'd like a walkthrough.
4. In **Remote computer**, choose the operating system and keyboard layout of the computer you're controlling. If you're using your phone to connect to a Windows PC with a US keyboard, choose Windows and US. You can change these later by selecting the session title.
5. Select **Connect**. Check the HTTPS certificate fingerprint the first time you connect. Only JetKVM accepts an explicit `http://` address, and Cielo asks you to confirm it. HTTP leaves your login and signaling traffic unencrypted.
6. Check the model and address, then select **Sign in**. If your JetKVM allows access without a password, leave that field blank. On Android, you can unlock a saved password with biometrics.

To use Cielo in English, Spanish, German or French, select the globe on the connection screen or open **Settings → Interface language**. Changing the language leaves the remote keyboard layout alone.

## What’s new in 0.9.0

If you installed the 0.9.0 prerelease, you're up to date. On Android you can install 0.9.0 over 0.7.0 or 0.8.x. Versions 0.4.0 through 0.6.0 stay installed separately. Both icons say Cielo KVM, so keep the old app until you've copied your settings and connected with the new one. [Android installation guide](docs/guide.md#install-the-client)

The shared client and Electron app now use TypeScript. Each window runs Rust locally through WebAssembly. The Android host still uses Java. See [how to build Cielo](DEVELOPMENT.md#build-the-shared-client) and [what we checked against 0.8.3 Final](docs/upgrade-0.9.0.md).

## Everyday use

If your clicks land a little off, open **Settings** and start pointer calibration. Mark the tip of the remote pointer in two positions and give the profile a name. Cielo remembers your choice for each KVM address, operating system and video resolution.

To keep a second computer open, choose **Settings → New session**. Each window has its own connection, video and input. You can use [Android tasks, DeX or home screen shortcuts](docs/android-sessions.md), or arrange [desktop windows](mac/README.md) side by side.

You can name each KVM in the list beside the address field. Android 11 and later can save passwords if you use strong biometrics and a verified HTTPS connection. Choose the saved device the next time you want to sign in.

## Explore the controls

[Search **More** or **Settings**](docs/guide.md#find-a-control) for a setting like scroll direction, scheduled jiggle or EDID. Selecting a result takes you to the control. It won't change the setting.

### Keyboard and shortcuts

[Find the remote keyboard layout](docs/guide.md#find-a-keyboard-layout) by country, language, key order or code. All 194 layouts work offline. The 177 XKB maps need a matching input source on the remote computer. You can also choose from 17 standard layouts.

Tap `@` on the virtual keyboard to type an email address. **Special characters** stays open while you enter several symbols. On a Mac, [test KeePassXC Auto-Type](docs/guide.md#type-symbols-and-use-macos-auto-type) with a dummy entry first.

Select the pencil to [customize the shortcut bar](docs/guide.md#customize-the-shortcut-bar). Drag a handle or use the arrows to move a shortcut. Choose keys onscreen or record a combination on a physical keyboard. Each remote operating system has its own bar.

<p>
  <img src="docs/menu-search.png" width="245" alt="Search results for scroll speed and direction with paths to the mouse settings">
  <img src="docs/remote-computer.png" width="245" alt="Searching for Swiss German and Swiss French keyboard layouts">
  <img src="docs/special-characters.png" width="245" alt="Special characters on the Spanish ISO keyboard with a shortcut back to ABC">
</p>

### Video, USB and power

**More** includes text entry, video, virtual media, power and diagnostics. Select an information icon to see what your KVM supports. **Local console** opens the manufacturer's web interface in your browser. Sign in there separately.

For a Mac or ultrawide monitor, open **More → Video and display → Monitor EDID**. Save the current EDID before you preview **Match my display** or a [Cielo preset](docs/display-profiles.md). You have to select experimental timings yourself. Keep another way to reach the computer in case the picture disappears.

In [**Controls and bandwidth**](docs/controls.md) you can schedule mouse movement, adjust scrolling, rotate the picture and see live video statistics.

### Connection problems and privacy

Open **Troubleshoot** if a connection fails. You can review a diagnostic report on your device before saving it. Under **Privacy and data** you can [transfer settings](docs/guide.md#transfer-settings) without exporting passwords.

Desktop users can give an agent [temporary local MCP access](docs/agents.md) under **Agents and API**. Access is off by default. You approve each click or shortcut.

[Privacy policy](docs/privacy.md) · [Google Play test preparation](docs/play.md) · [Hardware checks](docs/hardware-testing.md)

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

Cielo targets [GLKVM](https://github.com/gl-inet/glkvm) on Comet Pro firmware 1.10.x and [JetKVM 0.5.12](https://github.com/jetkvm/kvm/tree/release/0.5.12). Ports, USB resources and APIs vary by firmware. I haven't verified older firmware or the JetKVM Mini. Cielo connects directly to the KVM and doesn't offer vendor cloud sign-in.

### Phones and tablets as targets

To control a phone or tablet, it must support video output and USB host mode at the same time. Connect a powered USB-C adapter, turn on mirroring or desktop mode and check that the device accepts a USB keyboard and mouse. The app you're using on the phone or tablet also has to support external cameras or microphones if you want to use them. You don't need ADB or a remote access app on the target.

### Controls that adapt to the client

On Android, Cielo tells touch, mouse and pen input apart. It uses the current screen dimensions in Samsung DeX. S Pen options appear only on Samsung devices that support a pen. If Android intercepts the pen button, hold the tip still for a long press. On desktop you can use mouse buttons, scrolling, a physical keyboard and trackpad zoom.

## Help test Cielo

I can test a Comet Pro and an original JetKVM here. To check what happens when I switch between two JetKVMs running different firmware, I need a second one. The [GoFundMe for the Cielo test lab](https://gofund.me/c6227bfb9) will help pay for matching pairs of KVMs, two refurbished computers and the switches to connect them. I'll post what I buy, what manufacturers lend or donate and which features work on each model.

You can also [try one thing on your own KVM](docs/hardware-testing.md) and tell me how it went. For example, did the pointer still line up after you switched from DeX to your phone?

While connected, open **Settings → Testing assistant**. [Choose a check](docs/hardware-testing.md#use-the-testing-assistant), review the result and save a report without device addresses. I don't need your login or access to your network.

## Validation and feedback

The [automated tests](DEVELOPMENT.md) cover input, local HTTP, HTTPS and WebSocket connections, the browser interface, media negotiation and Electron startup. Your hardware and firmware can still behave differently. Keep a second way to reach the computer when testing power, video modes or USB changes.

[Report what worked or failed](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml). Include the KVM model and firmware, the device running Cielo and the computer you controlled. Remove addresses, credentials, private screenshots and connection logs.

## Licensing and attribution

Cielo KVM is independent of GL.iNet and JetKVM. The repository includes [third-party notices](THIRD_PARTY/NOTICE.txt) and [licenses for bundled components](THIRD_PARTY/). Desktop packages also include their runtime licenses. The project hasn't specified a license for Cielo KVM's own source code.
