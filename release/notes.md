**Cielo KVM 0.8.0 beta** lets you keep more than one Comet Pro or JetKVM open. Start in **Settings → New session**. On Android, use Recents, split screen or Samsung DeX. On desktop, arrange the windows side by side.

## What to try

- Choose **Set up step by step** on first launch or **Try the controls** to practice offline. Mount a simulated ISO, change the video rate, test power controls or hit four pointer targets.
- Open **Settings → Controls and bandwidth**. Schedule idle mouse movement by weekday and time, adjust scrolling and keyboard behavior, rotate the picture or view live video traffic. Comet offers bitrate, FPS and FEC controls. JetKVM offers quality levels.
- Open **Privacy and data** to move device preferences, custom shortcuts, sequences and pointer profiles between installations. The JSON file contains private addresses. Passwords, certificate trust and active permissions stay out.
- Use **Troubleshoot** for connection checks and a technical report you can preview before saving. Cielo tries to recover stuck sessions without submitting passwords again. After a full reconnect, turn the camera and microphone back on manually.
- On Android, open the menu beside a saved KVM to add a home screen shortcut.
- On desktop, use **More → Agents and API** for optional [local MCP access](https://github.com/javipelopi/cielo-kvm/blob/v0.8.0/docs/agents.md). It requires HTTPS, lasts up to 15 minutes and asks you to approve each click or shortcut. An external AI client can send remote images to its provider.

## Installation and limits

Install the GitHub APK over 0.7.0. Both use the same package and signing identity. Users of 0.4.0–0.6.0 should follow the [migration guide](https://github.com/javipelopi/cielo-kvm/blob/v0.8.0/docs/guide.md#install-the-client). The macOS packages have ad hoc signatures and no Apple notarization. Windows has no project signing certificate.

Scheduled movement requires an enabled, visible and focused session. The Play build is separate and has not been submitted to Google Play. This beta needs hardware testing, especially simultaneous video sessions, Samsung DeX transitions and live calls. Keep a second access path available.

[Controls guide](https://github.com/javipelopi/cielo-kvm/blob/v0.8.0/docs/controls.md) · [Privacy policy](https://github.com/javipelopi/cielo-kvm/blob/v0.8.0/docs/privacy.md) · [Help test the beta](https://github.com/javipelopi/cielo-kvm/blob/v0.8.0/docs/hardware-testing.md)
