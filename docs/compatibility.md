# Cielo KVM compatibility

This matrix covers the features Cielo implements for the **GL.iNet Comet Pro GL-RM10 with firmware 1.10.x** and the **original JetKVM with application version 0.5.12**. Automated tests use simulated devices. Physical results can vary by firmware and client, particularly when switching displays with Samsung DeX. Other models, including the JetKVM Mini, may offer different features.

Open **More** and tap the information icon to see which features depend on the KVM. In the tables below, **Local console** means you can open **More → Local console** to use the manufacturer's interface. The browser may ask you to sign in again. **Unavailable** means Cielo has no control for that feature on that KVM.

See the [user guide](guide.md) for setup instructions and the [development guide](../DEVELOPMENT.md) for build and test instructions.

## Connections and controls

| Feature | GLKVM · Comet Pro | Original JetKVM |
| --- | --- | --- |
| Auto detection and My KVMs | Identifies the KVM before sending a password. Saves its name, address, network, username and target profile. | Uses the same detection and saved device list. JetKVM accepts a local password or allows access without one, depending on its configuration. |
| LAN or Tailscale | Connects directly over HTTPS. Supports access requests that require approval on the Comet. | The Play build requires HTTPS. In the GitHub build, if the KVM only serves HTTP, enter `http://` and confirm the warning. HTTP leaves the password and signaling traffic unencrypted on that connection. |
| Saved passwords | Optional on Android 11 or later with strong biometric authentication and a verified HTTPS certificate. | Same requirements. Unavailable over HTTP. |
| Keyboard, mouse and touch | Physical and on-screen keyboards, right-click, scrolling, dragging, zoom and a relative mouse trackpad. | Same controls. Relative mouse input requires the corresponding virtual USB device to be enabled. |
| Sending text to the target | The KVM converts text to keystrokes using the selected keyboard map. | Cielo generates keystrokes for the selected layout and rejects characters the layout cannot produce. |
| Reading text from the target | Screen OCR is available if the Comet has a recognition engine. | **Local console** for OCR in the official client. Cielo does not sync the target's clipboard. |
| Shortcut sequences | Run up to 16 shortcuts from the active profile, with pauses and a stop control. | Same support. |
| Screenshots and recordings | Save a PNG screenshot or record a silent WebM clip of up to 30 seconds and 12 MiB. Recording requires a VP8 encoder on the client. | Same support. |
| Independent sessions | Android tasks and desktop windows | Same. Hardware stream limits still apply. |
| Input and display | [Scheduled movement, scroll controls, click preference, rotation and buffering](controls.md) | Same. Buffering depends on the client runtime. |
| Incoming video rate | Measured video traffic, H.264 bitrate, frame rate and FEC | Measured video traffic and quality levels. No exact bitrate or FEC control. |
| Agent access | [Desktop MCP](agents.md) over an existing HTTPS session | Same. The separate JetKVM agent console requires compatible firmware. |
| Diagnostics | Video signal, WebRTC connection, audio and USB status. | Version, video signal, WebRTC, peripherals, USB status and active extension. |

**Auto** identifies the KVM at the address you enter. If detection fails, select the model manually. For Tailscale, establish connectivity between the networks first. In **My KVMs**, you can rename a device or forget its address. On Android, leave the password field blank to use biometric authentication with a saved password. The desktop client does not save passwords.

**Choose the profile for the device you control.** Mac, Windows, Android, Linux, iPad and BIOS profiles support saved shortcuts and custom key combinations. Match the [on-screen keyboard layout](guide.md#find-a-keyboard-layout) to the target. Extended XKB profiles expect the matching PC layout. The Comet text tool uses the separate keymaps supplied by its firmware. An Android device or iPad must support video output and USB host mode simultaneously. The device and its apps determine which keys and peripherals they accept.

On a Galaxy, Cielo distinguishes between touch, mouse and stylus input for each event. If One UI intercepts the S Pen button, hold the tip still against the screen to right-click. Cielo resets the zoom when you switch displays. If it needs to rebuild the session, check the camera and microphone before continuing.

If the remote pointer stays offset even when stationary, open **Settings → Align mouse**. Tap the tip of the remote pointer in each of the two images. Cielo remembers the active profile for each combination of KVM, target system and resolution. Save a named profile for each computer, switch profiles or select **No correction**.

## Video and conferencing

| Feature | GLKVM · Comet Pro | Original JetKVM |
| --- | --- | --- |
| Target video | Enable WebRTC (FEC) in the local console. Adjust the H.264 bitrate and frame rate within the firmware's limits. | Choose high, medium or low quality. When available, select automatic codec negotiation, H.264 or H.265. The client must be able to decode the selected format. |
| Audio and microphone | Listen to HDMI audio and present the client's microphone to the target as a USB microphone. | Enable USB audio and microphone. On the target, select the KVM's audio output and microphone. |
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
| File sharing | Upload, download or delete files. Mount the entire virtual drive for read and write access from the target. | Upload images and delete complete or partial files. To resume an upload, select the exact same file. Cielo cannot copy files from the shared drive to the client. |
| Mounting a stored image | Mount an ISO as a CD/DVD or an ISO, IMG or RAW image as a read-only USB disk. | Choose a CD/DVD or USB disk when mounting the image. |
| Downloading an image from a URL | The Comet saves the file. Wait for the download to finish, then choose how to mount it. | Download an ISO or IMG in the background. Check progress or cancel the download in **USB**. |
| Mounting a URL without saving a copy | **Unavailable.** Download the file to the Comet first. | Choose a CD/DVD or USB disk. The server must support HTTP byte-range requests and remain reachable. |
| USB peripherals | Camera, microphone, virtual disk and optical drive, depending on firmware. Reset the keyboard and mouse or the entire USB connection. | Audio, microphone, camera, disk and relative mouse, subject to available resources. Reconnect all emulated USB devices. |
| Power and wake | Wake-on-LAN, plus ATX and Fingerbot button control if connected. | Wake-on-LAN, USB wake and the active ATX or DC power extension. |

**Eject the drive on the target before disconnecting it, changing peripherals or resetting USB.** The drive may stay mounted after you close Cielo.

The URL must be reachable **from the KVM**. Use a trusted direct link without embedded credentials, preferably over HTTPS. The KVM downloads the content directly, so traffic does not pass through your phone. Cielo supports virtual storage and does not forward physical USB devices attached to the client.

## Features outside Cielo

Use the **Local console** for network and Wi-Fi settings where available, Tailscale enrollment, firmware, certificates, user accounts, full logs, terminal access, the serial console, advanced accessory settings and other manufacturer administration tools. Availability depends on the hardware and firmware.

This release excludes services that require an agent on the target computer, including clipboard synchronization, drag-and-drop file transfers and the JetKVM OS Services terminal. Cielo does not provide access through the manufacturer's cloud, direct ADB control or Bluetooth connectivity.

## Manufacturer references

- GL.iNet publishes the [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/), [camera forwarding requirements](https://docs.gl-inet.com/kvm/en/faq/use_camera_forwarding_for_remote_meetings/) and [EDID guide](https://docs.gl-inet.com/kvm/en/faq/how_to_set_edid_for_glkvm/).
- The GLKVM source covers [virtual storage](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/msd.py), [keyboard and mouse input](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/hid.py), [peripherals](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/system.py) and [EDID](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/upgrade.py).
- JetKVM publishes a [firmware changelog](https://jetkvm.com/changelog). The version 0.5.12 sources cover [local API methods](https://github.com/jetkvm/kvm/blob/release/0.5.12/jsonrpc.go), [camera](https://github.com/jetkvm/kvm/blob/release/0.5.12/camera.go), [microphone](https://github.com/jetkvm/kvm/blob/release/0.5.12/microphone.go), [virtual media](https://github.com/jetkvm/kvm/blob/release/0.5.12/usb_mass_storage.go), [downloads](https://github.com/jetkvm/kvm/blob/release/0.5.12/internal/imagedownload/imagedownload.go) and [OCR in the official interface](https://github.com/jetkvm/kvm/blob/release/0.5.12/ui/src/components/OcrOverlay.tsx).
