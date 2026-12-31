# Cielo KVM compatibility

Cielo supports the **GL.iNet Comet Pro GL-RM10 with firmware 1.10.x** and the **original JetKVM with application version 0.5.12**. Other models, including the JetKVM Mini, may work differently. Automated tests simulate both devices. Results on real hardware depend on your firmware and client, especially when you switch displays with Samsung DeX.

Tap the information icon in **More** to check which features your KVM supports. Where you see **Local console** below, open **More → Local console** to use the manufacturer’s interface. Your browser may ask you to sign in again. **Unavailable** means Cielo has no control for that feature on that KVM.

See the [user guide](guide.md) to set up Cielo or the [development guide](../DEVELOPMENT.md) to build and test it.

<!-- compatibility:start -->
[Compare your setup](https://cielokvm.com/compatibility/) · [Comet Pro GL-RM10](support/gl-rm10.md) · [Original JetKVM](support/jet-original.md) · [Changes by release](support/releases.md) · [Hardware reports](support/evidence.md)

Cielo 0.10.0 covers 104 features. Choose a profile above for all platforms. The setup notes below explain how to use the controls.
<!-- compatibility:end -->

## Connections and controls

| Feature | GLKVM · Comet Pro | Original JetKVM |
| --- | --- | --- |
| Auto detection and My KVMs | Identifies the KVM before sending a password. Saves its name, address, network, username and target profile. | Uses the same detection and saved device list. JetKVM accepts a local password or allows access without one, depending on its configuration. |
| LAN or Tailscale | Connects directly over HTTPS. Supports access requests that require approval on the Comet. | The Play build requires HTTPS. In the GitHub build, if the KVM only serves HTTP, enter `http://` and confirm the warning. HTTP leaves the password and signaling traffic unencrypted on that connection. |
| Saved passwords | Optional on Android 11 or later with strong biometric authentication and a verified HTTPS certificate. | Same requirements. Unavailable over HTTP. |
| Keyboard, mouse and touch | Physical and on-screen keyboards, right-click, scrolling, dragging, zoom and a relative mouse trackpad. | Same controls. Enable the relative mouse in the virtual USB settings. |
| Sending text to the target | The KVM converts text to keystrokes using the selected keyboard map. | Cielo generates keystrokes for the selected layout and rejects characters the layout cannot produce. |
| Reading text from the target | Screen OCR is available if the Comet has a recognition engine. | **Local console** for OCR in the official client. Cielo does not sync the target's clipboard. |
| Shortcut sequences | Run up to 16 shortcuts from the active profile, with pauses and a stop control. | Same support. |
| Screenshots and recordings | Save a PNG screenshot or record a silent WebM clip of up to 30 seconds and 12 MiB. Recording requires a VP8 encoder on the client. | Same support. |
| Independent sessions | Android tasks and desktop windows | Same. Hardware stream limits still apply. |
| Input and display | [Scheduled movement, scroll controls, click preference, rotation and buffering](controls.md) | Same. Buffering depends on the client runtime. |
| Incoming video rate | Measured video traffic, H.264 bitrate, frame rate and FEC | Measured video traffic and quality levels. No exact bitrate or FEC control. |
| Agent access | [Desktop MCP](agents.md) over an existing HTTPS session | Same. The separate JetKVM agent console requires compatible firmware. |
| Diagnostics | Video signal, WebRTC connection, audio and USB status. | Version, video signal, WebRTC, peripherals, USB status and active extension. |

If you use Tailscale, make sure the two networks can reach each other first. **Auto** checks the address you enter. If it can’t identify the KVM, select the model yourself.

In **My KVMs**, you can rename a device or forget its address. On Android, leave the password field blank to use biometrics with a saved password. The desktop client doesn’t save passwords.

Choose the profile that matches the device you’re controlling. Mac, Windows, Android, Linux, iPad and BIOS profiles all support saved shortcuts and custom key combinations. Match the [on-screen keyboard layout](guide.md#find-a-keyboard-layout) to the target. Extended XKB profiles need the matching PC layout. The Comet text tool uses its firmware’s own keymaps.

To control an Android device or iPad, it must support video output and USB host mode at the same time. The device and its apps determine which keys and peripherals they accept.

On a Galaxy, Cielo distinguishes between touch, mouse and stylus input for each event. If One UI intercepts the S Pen button, hold the tip still against the screen to right-click. Cielo resets the zoom when you switch displays. If it needs to rebuild the session, check the camera and microphone before continuing.

If the two pointers stay apart even after you stop moving the mouse, open **Settings → Align pointer**. Tap the tip of the remote pointer in each of the two images. Cielo remembers your selection for each KVM, target system and resolution. You can save a named profile for each computer, switch profiles or choose **No correction**.

## Video and conferencing

| Feature | GLKVM · Comet Pro | Original JetKVM |
| --- | --- | --- |
| Target video | Enable WebRTC (FEC) in the local console. Adjust the H.264 bitrate and frame rate within the firmware's limits. | Choose high, medium or low quality. When available, select automatic codec negotiation, H.264 or H.265. The client must be able to decode the selected format. |
| Audio and microphone | Listen to HDMI audio and use the client’s microphone as a USB microphone on the target. | Enable USB audio and microphone. On the target, select the KVM's audio output and microphone. |
| Client camera | Available as a USB camera from firmware 1.10.0 with WebRTC (FEC). The GL-RM1 and GL-RMQ1 lack this feature. | The client compresses video as MJPEG for the virtual USB camera. The target app requests the resolution and frame rate. |
| Custom EDID | Import, edit and save profiles or restore the previous profile. The Comet may extend a 128-byte profile to 256 bytes. | Same operations, plus the option to restore the factory EDID. |
| Hiding the local monitor | HDMI privacy mode requires a compatible HDMI passthrough output. | **Unavailable.** Hiding the virtual display when idle changes whether the target detects it. |
| Built-in display and sleep settings | **Unavailable.** | Adjust brightness and rotation on the built-in screen, control whether the target detects the virtual monitor when idle and enable HDMI power saving where supported. |
| Restarting the stream | Restart the Comet's video stream. | **Unavailable** through the local API. End the session and reconnect. |

Select a camera in the preview and adjust quality in **Settings → Camera and quality**. On a phone, the image rotates with the device. To check that forwarding works, select the KVM's camera and microphone in the meeting app on the target. If USB resources run low, disable an unused peripheral.

In **More → Video and display → Monitor EDID**, select a profile from the KVM, paste hexadecimal text or import a `.bin`, `.edid` or `.txt` file. Cielo checks the header, verifies that the profile is 128 or 256 bytes long and validates each block's checksum. It saves a local copy of the previous profile if valid. Keep another way to access the target in case it stops producing a compatible video signal.

## Storage and power

| Feature | GLKVM · Comet Pro | Original JetKVM |
| --- | --- | --- |
| File sharing | Upload, download or delete files. Mount the entire virtual drive for read and write access from the target. | Upload images and delete complete or partial files. To resume an upload, select the same file again. Cielo cannot copy files from the shared drive to the client. |
| Mounting a stored image | Mount an ISO as a CD/DVD or an ISO, IMG or RAW image as a read-only USB disk. | Choose a CD/DVD or USB disk when mounting the image. |
| Downloading an image from a URL | The Comet saves the file. Wait for the download to finish, then choose how to mount it. | Download an ISO or IMG in the background. Check progress or cancel the download in **USB**. |
| Mounting a URL without saving a copy | **Unavailable.** Download the file to the Comet first. | Choose a CD/DVD or USB disk. The server must support HTTP byte-range requests and remain reachable. |
| USB peripherals | Camera, microphone, virtual disk and optical drive, depending on firmware. Reset the keyboard and mouse or the entire USB connection. | Audio, microphone, camera, disk and relative mouse, subject to available resources. Reconnect all emulated USB devices. |
| Power and wake | Wake-on-LAN, plus ATX and Fingerbot button control if connected. | Wake-on-LAN, USB wake and the active ATX or DC power extension. |

**Eject the drive on the target before disconnecting it, changing peripherals or resetting USB.** The drive may stay mounted after you close Cielo.

The **KVM** needs to reach the URL. It downloads the image itself, so the file never passes through your phone. Use a direct link you trust, preferably over HTTPS, and leave credentials out of the URL. Cielo supports virtual storage. It can’t forward a physical USB device plugged into your phone or computer.

## Features outside Cielo

Open **Local console** to manage the network, Wi-Fi, Tailscale enrollment, firmware, certificates and user accounts. You’ll also find the manufacturer’s tools for full logs, terminal access, the serial console and advanced accessory settings there. The options depend on your hardware and firmware.

Clipboard sync, drag-and-drop file transfers and the JetKVM OS Services terminal require an agent on the remote computer. Cielo doesn’t support those services, access through the manufacturer’s cloud, direct ADB control or Bluetooth connections.

## Manufacturer references

- GL.iNet publishes the [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/), [camera forwarding requirements](https://docs.gl-inet.com/kvm/en/faq/use_camera_forwarding_for_remote_meetings/) and [EDID guide](https://docs.gl-inet.com/kvm/en/faq/how_to_set_edid_for_glkvm/).
- The GLKVM source covers [virtual storage](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/msd.py), [keyboard and mouse input](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/hid.py), [peripherals](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/system.py) and [EDID](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/upgrade.py).
- JetKVM publishes a [firmware changelog](https://jetkvm.com/changelog). The version 0.5.12 sources cover [local API methods](https://github.com/jetkvm/kvm/blob/release/0.5.12/jsonrpc.go), [camera](https://github.com/jetkvm/kvm/blob/release/0.5.12/camera.go), [microphone](https://github.com/jetkvm/kvm/blob/release/0.5.12/microphone.go), [virtual media](https://github.com/jetkvm/kvm/blob/release/0.5.12/usb_mass_storage.go), [downloads](https://github.com/jetkvm/kvm/blob/release/0.5.12/internal/imagedownload/imagedownload.go) and [OCR in the official interface](https://github.com/jetkvm/kvm/blob/release/0.5.12/ui/src/components/OcrOverlay.tsx).
