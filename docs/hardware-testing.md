# Help test Cielo KVM

A result from a real Comet Pro or original JetKVM helps us decide which changes are ready to ship. One test is enough. A successful result is useful too.

[Open a hardware report](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml) · [Get a release](https://github.com/javipelopi/cielo-kvm/releases) · [Check supported features](compatibility.md)

## Try one task on your own equipment

Use a system you have permission to control. Start with an empty text editor and save any other work first. Keep a separate way to reach the computer. Use the instructions for the build you installed. The screenshots in a development branch may show changes that have yet to ship.

| Task | What to try | What to report |
| --- | --- | --- |
| First connection | Connect over LAN or Tailscale with Auto selected. Verify the certificate using a trusted device. Close the session and reconnect from My KVMs. | Did Cielo recognize the correct model and restore the right computer profile? Where did you hesitate? |
| Keyboard and shortcuts | Choose the remote OS. Match the ES, CH or US layout to the remote keyboard. Type a sample phrase, select it and try Copy and Paste. | Which keys, labels or characters were unexpected? Did changing the app language affect the keyboard? |
| Mouse alignment | Compare the pointer tips at the center and corners. Wait for both to stop. Repeat after resizing the window. | Report the resolution, direction and approximate distance of any offset. Mention any active calibration. |
| Samsung DeX | Switch from the phone to DeX and back. Check framing, zoom and right-click with a mouse. | Which direction failed? Did the image fit after the switch? |
| Video call | In a private test call, turn on the camera and microphone separately, rotate the phone and switch lenses. End the call and close the session. | Which channels appeared? Did the picture rotate and did capture stop? |

## Share the result

Include the exact KVM model and firmware, Cielo version or commit, client OS, target OS, network type and steps. Record what you expected, what happened and whether you could repeat it.

GitHub issues are public. Leave out addresses, hostnames, identifiers, passwords, certificates, tokens, logs and screen contents. No one needs access to your KVM, account or Tailscale network to review your report.

If you can repeat a test on a future build, mention that in your report. If you maintain a hardware lab, a comparison across firmware versions is particularly useful. Other models remain outside the current test scope.

## Beta checks for 0.8.0

- Open two different KVMs. Type a harmless character in an empty editor on each. Switch focus while holding a modifier, then move between the phone and DeX. Check the target address, fit and all four corners in each window. Close one window and check that the other still works.
- Check a pinned Android shortcut with biometrics. Cancel a prompt, remove the saved device and try the old shortcut. It must never silently connect to a different host.
- Change networks with an active call. Verify the microphone and camera remain off after a full rebuild. Check a failed connection and review the diagnostic report before sharing it.
- Inspect the bitrate meter. Compare Comet settings or JetKVM quality presets using a moving image. Check pointer alignment with picture rotation. Try a short mouse timetable while focused, then switch windows and confirm movement stops.
- In a disposable desktop test session, start MCP in view-only mode. Check the returned image and refuse a proposed action in control mode. Minimize the window and verify access ends. Keep all tokens private.
