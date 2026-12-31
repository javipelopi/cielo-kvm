# Controls and bandwidth

During a session, open **Controls and bandwidth** from **Settings** or **More**. Cielo saves pointer, video and schedule preferences for each KVM on this client. In the Testing assistant, offline practice uses temporary settings and leaves your KVM untouched.

## Schedule a small mouse movement

1. Open **Scheduled mouse jiggle** and select the days you want the schedule to start.
2. Set different start and end times using your client’s local clock. For example, Monday 22:00 to 04:00 runs until Tuesday morning.
3. Set an idle interval between 30 seconds and 10 minutes. Choose **Enable for this session**.
4. Move the pointer over the remote image once. To change the schedule or stop it, select the mouse button in the session header.

After the idle interval, Cielo moves the pointer a short distance and back without clicking. It uses the last pointer position from this session. Your activity restarts the idle timer. Cielo can’t see input from a keyboard or mouse plugged directly into the remote computer.

The window must be visible and in focus, with video and controls working. Cielo waits while you interact with the session, hold a key or button, transfer a file or have a panel, keyboard or relative mouse pad open.

The schedule runs on your client. It has no background service or firmware task. Enable it again for each new session, including after a full reconnect or display rebuild. When you export preferences, the file includes the schedule but leaves it off. Use this feature only where you have permission to keep the display awake.

## Input

- **Show local cursor** toggles the client mouse pointer. The remote pointer remains part of the incoming video.
- **Right button as primary** swaps left and right clicks. On the relative pad, the dedicated left and right buttons still do what their labels say.
- **Scroll speed** ranges from 0.2× to 4×. Invert one axis, both, or neither.
- **Relative mouse** opens the mouse pad for BIOS use. The KVM must support relative USB input and have it turned on.
- **Release keys immediately** sends a short tap for each physical key, along with any modifiers you’re holding. Turn it off to hold keys down or combine a physical modifier with a mouse click. On a Mac target, **Swap ⌘ and Ctrl** applies only to your physical keyboard. The on-screen keyboard and stored shortcuts still send the keys shown.

## Video

Select the network and resolution under the session title, or open **Bandwidth and display**. The dot turns amber when Cielo sees sustained packet loss or jitter. The meter shows incoming video bitrate, frame rate, recent packet loss and jitter when available. Jitter measures how much packet arrival times vary. The meter leaves out audio, uploads and network overhead.

### Choose a streaming mode

Open **Streaming mode**, choose a preset and review the proposed settings. **Apply mode** asks for confirmation because a change on the KVM can affect other viewers. The KVM keeps its last quality setting after you disconnect. Cielo starts each new session in **Custom** and only starts automatic adjustments with your approval.

| Mode | Comet Pro target | JetKVM target |
| --- | --- | --- |
| Automatic | Starts at 4,500 kb/s and 30 fps. Can step down to 1,500 kb/s and 15 fps or up to 9,000 kb/s and 50 fps. | Starts at Medium and can switch to Low or High. |
| Productivity | 8,500 kb/s and 24 fps for sharp text | High |
| Low latency | 3,500 kb/s and 50 fps | Medium |
| Multimedia | 12,000 kb/s and 60 fps for smooth motion | High |
| Data saver | 1,000 kb/s and 15 fps | Low |
| Custom | Set bitrate and frame rate yourself. | Choose Low, Medium or High. |

Cielo respects the limits the Comet reports. Actual bitrate and frame rate depend on the video source and network. Low latency and Multimedia also request a local playback buffer of 0 ms and 100 ms respectively on supported clients. You can override this in **Playback latency**.

**Automatic** needs live WebRTC statistics. Cielo samples about every two seconds and waits at least 14 seconds between adjustments. It lowers quality after two poor samples and raises it after six good ones. It ignores idle periods with too few packets, pauses while the app is hidden and checks the current KVM quality before making another change. If another viewer has changed the setting or the video connection is replaced, Cielo stops adjusting.

To stop, select **Stop adjusting automatically** or apply a manual quality setting. Stopping leaves the last encoder setting on the KVM. Reconnecting, importing preferences or opening the panel never starts automatic adjustments.

### Manual controls

| Control | Comet Pro | JetKVM |
| --- | --- | --- |
| Incoming bandwidth | Set an H.264 bitrate from 500 to 20,000 kb/s and choose the frame rate within the reported firmware limits. | Select Low, Medium or High. The API lets you choose quality but gives you no exact bitrate control. |
| FEC redundancy | Choose 5%, 10%, 15% or 20%. Applying the setting renegotiates the video connection and turns off the camera. | No FEC setting. |
| Playback latency | Automatic, low latency or smooth playback on clients with a configurable WebRTC jitter buffer. | Same. |
| Local image rotation | 0°, 90°, 180° or 270°, including pointer remapping. | Same. The physical display on the JetKVM enclosure has a separate control. |

Changing video quality on the KVM may affect other viewers. Rotation, playback buffering and the Comet FEC request apply to this client. Your browser may adjust the buffer size you request. To change the quality of the video you send, open **Settings → Camera and quality**.

Cielo uses WebRTC with FEC on Comet. It doesn’t support Native or Direct transport, the proprietary Smart mode or lossless streaming. Rotating the picture in Cielo leaves the HDMI signal and webcam orientation unchanged.

References include the [Comet Pro console guide](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/), the [JetKVM 0.5.12 quality options](https://github.com/jetkvm/kvm/blob/release/0.5.12/ui/src/routes/devices.$id.settings.video.tsx) and [WebRTC jitter buffer targets](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpReceiver/jitterBufferTarget).
