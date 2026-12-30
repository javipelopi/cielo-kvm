# Controls and bandwidth

Open **Settings → Controls and bandwidth** or **More → Controls and bandwidth** in a session. Each saved KVM has its own pointer, video and schedule preferences on this client. Offline practice in the Testing assistant uses temporary preferences. A demonstration never changes a remote KVM.

## Schedule a small mouse movement

1. Choose **Scheduled mouse jiggle** and select the days when the interval starts.
2. Choose a start and end time using the client's local clock. For example, Monday 22:00 to 04:00 includes the early hours of Tuesday. Start and end must differ.
3. Set an idle interval between 30 seconds and 10 minutes. Choose **Enable for this session**.
4. Move the pointer over the remote image once. To change the schedule or stop it, select the mouse button in the session header.

Cielo sends a small movement and a return movement without clicking. It needs a known pointer position from this session. It waits while you are interacting, while keys or buttons are held, during a transfer, or when a panel, keyboard or relative mouse pad is open. The window must be focused and visible with working video and control channels. The idle timer restarts after activity. Input on the remote computer's own physical keyboard or mouse is invisible to Cielo.

This runs on the client. There is no background service or firmware task. A new session, including a full reconnect or display rebuild, requires a new opt-in. Preference exports include the timetable but never its activation. Use only on systems where you are authorized to keep the display awake.

## Input

- **Show local cursor** toggles the client mouse pointer. The remote pointer remains part of the incoming video.
- **Right button as primary** reverses the two primary clicks. Explicit left and right buttons on the relative pad retain their labels.
- **Scroll speed** ranges from 0.2× to 4×. Invert one axis, both, or neither.
- **Relative mouse** opens the existing BIOS mouse pad. The KVM must support and enable relative USB input.
- **Release keys immediately** sends each physical key as a short tap, including any held modifiers in each chord. Turn it off to hold keys continuously or combine a physical modifier with a mouse click. On a Mac target, **Swap ⌘ and Ctrl** affects physical keyboard events. The visual keyboard and stored shortcuts still send the keys shown.

## Video

Use **Bandwidth and display** to see the incoming video bitrate, frame rate and packet loss when available. The meter uses received WebRTC video bytes over time. It excludes audio, upload traffic and network overhead. It does not represent the total connection speed.

| Control | Comet Pro | JetKVM |
| --- | --- | --- |
| Incoming bandwidth | Set an H.264 bitrate from 500 to 20,000 kb/s and choose the frame rate within the reported firmware limits. | Select Low, Medium or High. The supported API uses a quality factor and exposes no exact bitrate setting. |
| FEC redundancy | Choose 5%, 10%, 15% or 20%. Applying it renegotiates the video peer and turns off the camera. | No equivalent redundancy control is exposed. |
| Playback latency | Automatic, low latency or smooth playback on clients with a configurable WebRTC jitter buffer. | Same. |
| Local image rotation | 0°, 90°, 180° or 270°, including pointer remapping. | Same. The physical display on the JetKVM enclosure has a separate control. |

Device quality changes may affect other connected viewers. Local rotation, playback buffering and the Comet FEC request apply on the client. Buffer values are hints and may be adjusted by the browser. Camera upload quality remains under **Settings → Camera and quality**.

The Comet client uses WebRTC with FEC. Native and Direct transport, proprietary Smart mode and a lossless stream are outside this client. Local image rotation does not change the HDMI signal or the webcam orientation.

References include the [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/), the [JetKVM 0.5.12 quality options](https://github.com/jetkvm/kvm/blob/release/0.5.12/ui/src/routes/devices.$id.settings.video.tsx) and [WebRTC jitter buffer targets](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpReceiver/jitterBufferTarget).
