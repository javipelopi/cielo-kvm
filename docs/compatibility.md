# Cielo KVM compatibility

Cielo supports the **GL.iNet Comet Pro GL-RM10 with firmware 1.10.x** and the **original JetKVM with application version 0.5.12**. Other models, including the JetKVM Mini, may work differently. Automated tests simulate both devices. Results on real hardware depend on your firmware and client, especially when you switch displays with Samsung DeX.

Tap the information icon in **More** to check which features your KVM supports. Where you see **Local console** below, open **More → Local console** to use the manufacturer’s interface. Your browser may ask you to sign in again. **Unavailable** means Cielo has no control for that feature on that KVM.

See the [user guide](guide.md) to set up Cielo or the [development guide](../DEVELOPMENT.md) to build and test it.

<!-- compatibility:start -->
[Compare your setup](https://cielokvm.com/compatibility/) · [Comet Pro GL-RM10](support/gl-rm10.md) · [Original JetKVM](support/jet-original.md) · [Changes by release](support/releases.md) · [Hardware reports](support/evidence.md)

Cielo 0.14.1 · 122 entries. Platform differences appear in the cells. For a shorter list, [choose your setup and filter by feature](https://cielokvm.com/compatibility/).

## Connection

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| Direct LAN connection | Requires setup · Select WebRTC (FEC) in the Comet console. | Requires setup · Complete setup in the JetKVM console. |
| Connect over Tailscale | Requires setup · Set up routing to the KVM first. | Requires setup · Set up routing to the KVM first. |
| Automatic identification | Supported | Supported |
| HTTPS and certificate check | Supported | Supported |
| Explicit HTTP connection | Android · GitHub APK, Android · Managed, macOS, Windows, Linux — Unavailable<br>Android · Google Play — Unavailable · The Play build requires HTTPS. | Android · GitHub APK, macOS, Windows, Linux — Requires setup · Type http:// and confirm the warning. Login and signaling are unencrypted.<br>Android · Google Play — Unavailable · The Play build requires HTTPS.<br>Android · Managed — Unknown · Your Android installation policy determines whether HTTP is available. |
| Access approval | Requires setup · Approve the request on the Comet. | Unavailable |
| Passwordless sign-in | Unavailable | Requires setup · Enable passwordless local access on the KVM. |
| Automatic reconnection | Supported | Supported |
| Choose between linked LAN and Tailscale addresses | Requires setup · Verify each HTTPS address separately. | Requires setup · Verify each HTTPS address separately. |
| Guided setup | Supported | Supported |

## Mouse and keyboard

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| Absolute pointer | Supported | Supported |
| Relative trackpad | Requires setup · Enable relative input in the console if required. | Requires setup · Enable the relative mouse in USB settings. |
| Touch, zoom and drag | Supported | Supported |
| Scroll direction and speed | Supported | Supported |
| Right-click and click preference | Supported | Supported |
| Saved pointer alignment | Supported | Supported |
| Scheduled mouse movement | Supported | Supported |
| Physical and on-screen keyboards | Supported | Supported |
| Remote keyboard layouts | Requires setup · Match the layout to the remote computer. | Requires setup · Match the layout to the remote computer. |
| Live Keyboard Translation | Requires setup · The selected layout must support each character. | Requires setup · The selected layout must support each character. |
| 194 searchable layouts | Requires setup · Extended XKB layouts need a matching PC layout. | Requires setup · Extended XKB layouts need a matching PC layout. |
| Special characters and @ | Requires setup · Available keys depend on the selected layout. | Requires setup · Available keys depend on the selected layout. |
| macOS Auto-Type | Android · GitHub APK, Android · Google Play, Android · Managed, Windows, Linux — Unavailable · Requires macOS.<br>macOS — Requires setup · Match the Mac and target layouts. | Android · GitHub APK, Android · Google Play, Android · Managed, Windows, Linux — Unavailable · Requires macOS.<br>macOS — Requires setup · Match the Mac and target layouts. |
| Custom shortcut bars | Supported | Supported |
| Sequences of up to 16 shortcuts | Supported | Supported |
| Target OS and BIOS profiles | Supported | Supported |
| Paste, preview and cancel local typing | Requires setup · The selected layout must support each character. | Requires setup · The selected layout must support each character. |
| Paste local text from the keyboard or Shortcuts | Requires setup · The selected layout must support each character. | Requires setup · The selected layout must support each character. |
| Physical shortcuts for paste and screen OCR | Requires setup · Requires a physical keyboard. | Requires setup · Requires a physical keyboard. |
| Send text as keystrokes | Requires setup · The selected layout must support each character. | Requires setup · The selected layout must support each character. |
| Firmware text keymap | Supported | Unavailable |

## Video and sound

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| Live video | Requires setup · Use WebRTC (FEC). | Supported |
| Bandwidth and stream statistics | Supported | Supported |
| Exact H.264 bitrate | Supported | Unavailable |
| Frame rate control | Supported | Unavailable |
| FEC packet control | Supported | Unavailable |
| High, medium or low quality | Unavailable | Supported |
| Auto, H.264 or H.265 | Unavailable | Requires setup · Both firmware and client decoder must support the codec. |
| Playout delay | Requires setup · Requires client support for jitter buffer control. | Requires setup · Requires client support for jitter buffer control. |
| Rotate the remote view | Supported | Supported |
| Restart KVM video stream | Supported | Unavailable |
| Restart video and audio | Supported | Unavailable |
| PNG screenshots | Supported | Supported |
| Silent WebM clips | Requires setup · Requires a VP8 encoder. Up to 30 seconds or 12 MiB. | Requires setup · Requires a VP8 encoder. Up to 30 seconds or 12 MiB. |
| Listen to the target | Requires setup · Send audio over HDMI. | Requires setup · Enable USB audio and select it on the target. |
| Forward microphone | Requires setup · Allow microphone access and select the USB microphone on the target. | Requires setup · Allow microphone access and select the USB microphone on the target. |
| Bluetooth call device on Android | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires Android 12 or later and a paired headset that supports calls.<br>macOS, Windows, Linux — Unavailable · Requires Android. | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires Android 12 or later and a paired headset that supports calls.<br>macOS, Windows, Linux — Unavailable · Requires Android. |
| Separate microphone and speaker selection | Android · GitHub APK, Android · Google Play, Android · Managed — Unavailable · Requires the desktop client.<br>macOS, Windows, Linux — Requires setup · Choose from the devices your system makes available. | Android · GitHub APK, Android · Google Play, Android · Managed — Unavailable · Requires the desktop client.<br>macOS, Windows, Linux — Requires setup · Choose from the devices your system makes available. |
| Test tone and five-second recording | Requires setup · Allow microphone access to record a sample. | Requires setup · Allow microphone access to record a sample. |
| Audio levels and packet counts | Supported | Supported |
| Reconnect audio during a call | Requires setup · Turn on Audio or Mic first. | Requires setup · Turn on Audio or Mic first. |
| Automatic streaming and presets | Requires setup · Automatic mode needs live video statistics and permission to change shared quality. | Requires setup · Automatic mode needs live video statistics and permission to change shared quality. |
| Forward camera | Requires setup · Requires GL-RM10 firmware 1.10.0 or later and WebRTC (FEC). | Requires setup · Enable the USB camera. The target selects the MJPEG format. |
| Camera choice and quality | Requires setup · Grant camera access. Only devices exposed by the client appear. | Requires setup · Grant camera access. Only devices exposed by the client appear. |
| Rotate camera with phone | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires camera forwarding.<br>macOS, Windows, Linux — Unavailable · Requires Android. | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires camera forwarding.<br>macOS, Windows, Linux — Unavailable · Requires Android. |
| Hide the local HDMI monitor | Requires setup · Requires a compatible HDMI passthrough output. | Unavailable |

## Display and EDID

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| Copy text from a screen selection (offline English OCR) | Supported | Supported |
| Select text directly on a frozen screen (offline multilingual OCR) | Supported | Supported |
| Read on-screen text (OCR) | Requires setup · Requires a recognition engine on the KVM. | Local console · Open More → Local console. Options vary by firmware. |
| Built-in screen brightness | Unavailable | Supported |
| Rotate built-in screen | Unavailable | Supported |
| Virtual display when idle | Unavailable | Supported |
| HDMI power saving | Unavailable | Requires setup · Requires compatible firmware. |
| Edit monitor EDID | Supported | Supported |
| Import EDID from file or hex | Supported | Supported |
| Export EDID | Supported | Supported |
| Presets and display matching | Supported | Supported |
| Restore previous EDID | Requires setup · Requires a valid saved profile. | Requires setup · Requires a valid saved profile. |
| Restore factory EDID | Unavailable | Supported |

## Virtual media

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| Upload files or images | Supported | Supported |
| Resume an upload | Unavailable | Requires setup · Select the same file again. |
| Download files to the client | Supported | Unavailable |
| Delete stored files | Supported | Supported |
| Writable shared drive | Supported | Unavailable |
| Mount ISO as CD/DVD | Supported | Supported |
| Mount an image as a USB disk | Supported | Supported |
| Disconnect virtual media | Requires setup · Eject the drive on the target first. | Requires setup · Eject the drive on the target first. |
| Download an image to the KVM from a URL | Requires setup · The KVM must be able to reach the server. | Requires setup · The KVM must be able to reach the server. |
| Cancel a URL download | Unavailable | Supported |
| Mount a URL without saving a copy | Unavailable | Requires setup · Keep the server reachable. It must support HTTP byte ranges. |

## USB devices

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| USB camera switch | Requires setup · Requires a camera interface and free USB resources. | Requires setup · Requires a camera interface and free USB resources. |
| USB microphone switch | Requires setup · Requires a microphone interface and free USB resources. | Requires setup · Requires a microphone interface and free USB resources. |
| USB audio switch | Unavailable | Requires setup · Requires free USB resources. |
| Relative mouse switch | Unavailable | Supported |
| Virtual disk switch | Supported | Supported |
| Separate optical drive switch | Supported | Unavailable |
| Reset keyboard and mouse | Supported | Unavailable |
| Reconnect USB devices | Requires setup · Eject mounted drives before you reset USB. | Requires setup · Eject mounted drives before you reset USB. |

## Power

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| Wake-on-LAN | Requires setup · Enable Wake-on-LAN on the target. | Requires setup · Enable Wake-on-LAN on the target. |
| ATX power and reset | Requires setup · Connect an ATX controller. | Requires setup · Select the ATX power extension. |
| Fingerbot power button | Requires setup · Connect a Fingerbot. | Unavailable |
| DC power control | Unavailable | Requires setup · Select the DC power extension. |
| Wake over USB | Unavailable | Requires setup · Enable USB wake on the target and use compatible firmware. |

## App and platform

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| Saved KVMs and quick connect | Supported | Supported |
| Saved passwords | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Android 11+, strong biometrics and verified HTTPS.<br>macOS, Windows, Linux — Unavailable · Requires Android. | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Android 11+, strong biometrics and verified HTTPS.<br>macOS, Windows, Linux — Unavailable · Requires Android. |
| Independent sessions | Requires setup · The KVM limits simultaneous streams. | Requires setup · The KVM limits simultaneous streams. |
| Home screen shortcuts | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires launcher support.<br>macOS, Windows, Linux — Unavailable · Requires Android. | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires launcher support.<br>macOS, Windows, Linux — Unavailable · Requires Android. |
| Samsung DeX | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires a Galaxy with DeX.<br>macOS, Windows, Linux — Unavailable · Requires Android. | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires a Galaxy with DeX.<br>macOS, Windows, Linux — Unavailable · Requires Android. |
| S Pen right-click | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires a compatible Galaxy. Use a long press if One UI intercepts the button.<br>macOS, Windows, Linux — Unavailable · Requires Android. | Android · GitHub APK, Android · Google Play, Android · Managed — Requires setup · Requires a compatible Galaxy. Use a long press if One UI intercepts the button.<br>macOS, Windows, Linux — Unavailable · Requires Android. |
| English, Spanish, German and French | Supported | Supported |
| Search More and Settings | Supported | Supported |
| Transfer settings without passwords | Supported | Supported |
| Basic and advanced settings | Supported | Supported |
| Update from Cielo | Android · GitHub APK — Supported · Android may ask you to confirm installation and reopen Cielo.<br>Android · Google Play — Supported · Google Play handles installation.<br>Android · Managed — Unavailable · Use the installer that manages this copy of Cielo.<br>macOS, Windows, Linux — Supported · Keep the app in a writable folder to update and restart. | Android · GitHub APK — Supported · Android may ask you to confirm installation and reopen Cielo.<br>Android · Google Play — Supported · Google Play handles installation.<br>Android · Managed — Unavailable · Use the installer that manages this copy of Cielo.<br>macOS, Windows, Linux — Supported · Keep the app in a writable folder to update and restart. |
| Local MCP access | Android · GitHub APK, Android · Google Play, Android · Managed — Unavailable · Requires the desktop client.<br>macOS, Windows, Linux — Requires setup · Requires an existing HTTPS session and your approval. | Android · GitHub APK, Android · Google Play, Android · Managed — Unavailable · Requires the desktop client.<br>macOS, Windows, Linux — Requires setup · Requires an existing HTTPS session and your approval. |

## Diagnostics and management

| Feature | Comet Pro GL-RM10 | Original JetKVM |
| --- | --- | --- |
| KVM diagnostics | Supported | Supported |
| Troubleshooting and local reports | Supported | Supported |
| Offline practice | Supported | Supported |
| Testing assistant and JSON export | Supported | Supported |
| JetKVM agent console shortcut | Unavailable | Requires setup · Requires compatible JetKVM firmware. |
| Open local console | Supported | Supported |
| Network, Wi-Fi and Tailscale setup | Local console · Open More → Local console. Options vary by firmware. | Local console · Open More → Local console. Options vary by firmware. |
| Update KVM firmware | Local console · Open More → Local console. Options vary by firmware. | Local console · Open More → Local console. Options vary by firmware. |
| Accounts and certificates | Local console · Open More → Local console. Options vary by firmware. | Local console · Open More → Local console. Options vary by firmware. |
| Logs and advanced device tools | Local console · Open More → Local console. Options vary by firmware. | Local console · Open More → Local console. Options vary by firmware. |
| Automatic clipboard sync | Unavailable | Unavailable |
| Physical USB passthrough | Unavailable | Unavailable |
| Direct ADB control | Unavailable | Unavailable |
| Connect to the KVM over Bluetooth | Unavailable | Unavailable |
| Drag-and-drop file transfer | Unavailable | Unavailable |
| JetKVM OS Services terminal | Unavailable | Unavailable |
| Vendor cloud sign-in | Unavailable | Unavailable |
<!-- compatibility:end -->

## Connections and controls

Cielo identifies the KVM before sending a password. Read about [input and display settings](controls.md) or [giving an agent temporary access](agents.md). The Comet diagnostics show the video signal, WebRTC connection, audio and USB status. On JetKVM you can also check software versions and the active extension.

If you use Tailscale, make sure the two networks can reach each other first. **Auto** checks the address you enter. If it can’t identify the KVM, select the model yourself.

In **My KVMs**, you can rename a device or forget its address. On Android, leave the password field blank to use biometrics with a saved password. The desktop client doesn’t save passwords.

Choose the profile that matches the device you’re controlling. Mac, Windows, Android, Linux, iPad and BIOS profiles all support saved shortcuts and custom key combinations. Match the [on-screen keyboard layout](guide.md#find-a-keyboard-layout) to the target. Extended XKB profiles need the matching PC layout. The Comet text tool uses its firmware’s own keymaps.

To control an Android device or iPad, it must support video output and USB host mode at the same time. The device and its apps determine which keys and peripherals they accept.

On a Galaxy, Cielo distinguishes between touch, mouse and stylus input for each event. If One UI intercepts the S Pen button, hold the tip still against the screen to right-click. Cielo resets the zoom when you switch displays. If it needs to rebuild the session, check the camera and microphone before continuing.

If the two pointers stay apart even after you stop moving the mouse, open **Settings → Align pointer**. Tap the tip of the remote pointer in each of the two images. Cielo remembers your selection for each KVM, target system and resolution. You can save a named profile for each computer, switch profiles or choose **No correction**.

## Video and conferencing

Comet Pro camera forwarding requires WebRTC (FEC). The GL-RM1 and GL-RMQ1 lack this feature. On JetKVM the target requests the resolution and frame rate of the MJPEG camera. The idle display setting changes whether the target detects a monitor. It cannot hide the image on a physical screen.

If a JetKVM stream stalls, end the session and reconnect. The Comet can restart the video stream separately and may expand a 128-byte EDID to 256 bytes.

Select a camera in the preview and adjust quality in **Settings → Camera and quality**. On a phone, the image rotates with the device. To check that forwarding works, select the KVM's camera and microphone in the meeting app on the target. If USB resources run low, disable an unused peripheral.

In **More → Video and display → Advanced settings → Monitor EDID**, select a profile from the KVM, paste hexadecimal text or import a `.bin`, `.edid` or `.txt` file. Cielo checks the header, verifies that the profile is 128 or 256 bytes long and validates each block's checksum. It saves a local copy of the previous profile if valid. Keep another way to access the target in case it stops producing a compatible video signal.

## Storage and power

On Comet Pro you can mount ISO, IMG or RAW images as read-only disks. Download an image to the KVM before mounting it. JetKVM also lets you mount a URL directly and delete incomplete uploads. To resume an upload, choose the original file again.

**Eject the drive on the target before disconnecting it, changing peripherals or resetting USB.** The drive may stay mounted after you close Cielo.

The **KVM** needs to reach the URL. It downloads the image itself, so the file never passes through your phone. Use a direct link you trust, preferably over HTTPS, and leave credentials out of the URL. Cielo supports virtual storage. It can’t forward a physical USB device plugged into your phone or computer.

## Features outside Cielo

Open **Local console** to manage the network, Wi-Fi, Tailscale enrollment, firmware, certificates and user accounts. You’ll also find the manufacturer’s tools for full logs, terminal access, the serial console and advanced accessory settings there. The options depend on your hardware and firmware.

Clipboard sync, drag-and-drop file transfers and the JetKVM OS Services terminal require an agent on the remote computer. Cielo doesn’t support those services, access through the manufacturer’s cloud, direct ADB control or Bluetooth connections.

## Manufacturer references

- GL.iNet publishes the [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/), [camera forwarding requirements](https://docs.gl-inet.com/kvm/en/faq/use_camera_forwarding_for_remote_meetings/) and [EDID guide](https://docs.gl-inet.com/kvm/en/faq/how_to_set_edid_for_glkvm/).
- The GLKVM source covers [virtual storage](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/msd.py), [keyboard and mouse input](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/hid.py), [peripherals](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/system.py) and [EDID](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/upgrade.py).
- JetKVM publishes a [firmware changelog](https://jetkvm.com/changelog). The version 0.5.12 sources cover [local API methods](https://github.com/jetkvm/kvm/blob/release/0.5.12/jsonrpc.go), [camera](https://github.com/jetkvm/kvm/blob/release/0.5.12/camera.go), [microphone](https://github.com/jetkvm/kvm/blob/release/0.5.12/microphone.go), [virtual media](https://github.com/jetkvm/kvm/blob/release/0.5.12/usb_mass_storage.go), [downloads](https://github.com/jetkvm/kvm/blob/release/0.5.12/internal/imagedownload/imagedownload.go) and [OCR in the official interface](https://github.com/jetkvm/kvm/blob/release/0.5.12/ui/src/components/OcrOverlay.tsx).
