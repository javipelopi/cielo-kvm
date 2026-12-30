# Help test Cielo KVM

A result from a real Comet Pro or original JetKVM helps us decide which changes are ready to ship. One test is enough. A successful result is useful too.

[Open a hardware report](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml) · [Get a release](https://github.com/javipelopi/cielo-kvm/releases) · [Check supported features](compatibility.md)

## Use the testing assistant

1. Open the sliders on the connection screen and choose **Testing assistant** to practice offline. Connect to a KVM first and choose **Settings → Testing assistant** to test live hardware. Keep a second access path for tests that interrupt connectivity. Use an empty text editor and avoid sensitive content.
2. Start the first pending check or pick any row. Read the instructions and expected result. **Try now** opens the relevant controls where available. Camera, microphone, storage changes, agent access and scheduled mouse movement always require your own action.
3. Return via **Record result** on the shortcut bar or open the assistant again from Settings. Mark **Pass**, **Fail** with a symptom, or **Skip** if the check does not apply. Skipped and untested items are separate from passes. Revisit a row to correct it.
4. Choose **Review report**. You can change a failed result, add the current technical snapshot or leave it out, and inspect the exact JSON before exporting. **Save JSON report** opens the system file picker. Android also offers **Share report**, which opens the system share sheet with the reviewed text. Nothing is submitted automatically.
5. Use **Clear results** to reset this list. Results are specific to the app version and stored locally. Practice has its own list. Each live list belongs to one model, network group and KVM address. If you change the computer behind a KVM, export your previous results and reset the checklist first.

Samsung DeX and S Pen checks depend on client features. Android login checks require biometrics and HTTPS. Desktop MCP checks require HTTPS. A test result is a human observation. The assistant cannot verify what a separate computer actually received.

Reports use the `cielo-tests-v1` format and include the version, platform, practice or hardware mode, model family, test IDs and outcomes. The optional diagnostic snapshot reflects conditions **at review time**. It can include the Android API level or desktop platform, target OS, network type, stream resolution, connection state, recovery count, frame rate, round-trip time and packet loss. It excludes addresses, login details, file names, key presses, screenshots, tokens and raw logs. Settings backups are not test reports. Never attach a settings backup to an issue.

## Try one task on your own equipment

Use a system you have permission to control. Start with an empty text editor and save any other work first. Keep a separate way to reach the computer. Use the instructions for the build you installed. The screenshots in a development branch may show changes that have yet to ship.

| Task | What to try | What to report |
| --- | --- | --- |
| First connection | Connect over LAN or Tailscale with Auto selected. Verify the certificate using a trusted device. Close the session and reconnect from My KVMs. | Did Cielo recognize the correct model and restore the right computer profile? Where did you hesitate? |
| Keyboard and shortcuts | Choose the remote OS. Match the layout to the remote keyboard. Type a sample phrase, select it and try Copy and Paste. | Which keys, labels or characters were unexpected? Did changing the app language affect the keyboard? |
| Mouse alignment | Compare the pointer tips at the center and corners. Wait for both to stop. Repeat after resizing the window. | Report the resolution, direction and approximate distance of any offset. Mention any active calibration. |
| Samsung DeX | Switch from the phone to DeX and back. Check framing, zoom and right-click with a mouse. | Which direction failed? Did the image fit after the switch? |
| Video call | In a private test call, turn on the camera and microphone separately, rotate the phone and switch lenses. End the call and close the session. | Which channels appeared? Did the picture rotate and did capture stop? |

## Share the result

Include the exact KVM model and firmware, Cielo version or commit, client OS, target OS, network type and steps. Record what you expected, what happened and whether you could repeat it.

GitHub issues are public. Leave out addresses, hostnames, identifiers, passwords, certificates, tokens, logs and screen contents. No one needs access to your KVM, account or Tailscale network to review your report.

If you can repeat a test on a future build, mention that in your report. If you maintain a hardware lab, a comparison across firmware versions is particularly useful. Other models remain outside the current test scope.

## Checks for 0.8.3 Final

- From both **More** and **Settings**, search for `jiggle`, `EDID` and `scroll direction`. Check the destination, verify the values are unchanged and confirm no search text appears in the remote editor.
- Look for `CH-FR`, `AZERTY` and a native language name in the keyboard picker. Check that the previous choice survives cancellation. Select a layout matching the target. Change the target OS, switch back and check that the layout is restored.
- On a target with a matching XKB input source, try US International and a non-Latin layout. Verify Shift, AltGr and accented letters. Check that a layout without `@` disables its button.

1. On JetKVM and Comet Pro, choose the remote OS and active ES, CH or US layout. Focus a blank text editor on the remote computer. Tap `@` and check for one at sign. Open **Special characters**, type `[]_+-`, switch back with **ABC** and type a lowercase letter. Check for extra characters or stuck modifiers.
2. In the Mac client, try a dummy KeePassXC entry with username `aB7@.z` and the Auto-Type sequence `{USERNAME}` only. Check that the remote editor receives those six characters in order. Try a normal shortcut and the letter A separately.
3. In the same editor, use the dummy username `a漢b` and sequence `{USERNAME}{ENTER}`. Check that **Typing paused** appears and the remote editor gets neither the trailing letter nor a newline. Wait for Auto-Type to finish, dismiss the warning and clear the field.
4. Record the client, KVM, target system, input layout and outcome. Use only synthetic test data. Never include real credentials in a report.

## Beta checks for 0.8.2

1. Keep another way to reach the target. On each KVM, open **More → Video and display → Monitor EDID** and save the original profile. Note the incoming resolution and the local display size.
2. Preview **Match my display**. Try moving the app to a second screen. Confirm that the recommendation follows the display and the KVM signal stays unchanged. Reopen the editor if DeX rebuilds the session.
3. Start with a standard timing such as 1440 × 900 at 60 Hz on a 2880 × 1800 display. Load it, review it and confirm. On the target Mac check **System Settings → Displays**. Compare the actual video size in Cielo, then test audio and pointer alignment.
4. For an optional 3440 × 1440 test, try 1720 × 720 at 60 Hz on original JetKVM or 3440 × 1440 at 30 Hz on Comet Pro. Record the requested mode, the Mac output, the received video size and any black bars or distortion. These [experimental profiles](display-profiles.md) have no timed rollback.
5. Restore the previous profile or import your backup. Verify the original image and audio return before testing another KVM.

## Other beta checks

- Open two different KVMs. Type a harmless character in an empty editor on each. Switch focus while holding a modifier, then move between the phone and DeX. Check the target address, fit and all four corners in each window. Close one window and check that the other still works.
- Check a pinned Android shortcut with biometrics. Cancel a prompt, remove the saved device and try the old shortcut. It must never silently connect to a different host.
- Change networks with an active call. Verify the microphone and camera remain off after a full rebuild. Check a failed connection and review the diagnostic report before sharing it.
- Inspect the bitrate meter. Compare Comet settings or JetKVM quality presets using a moving image. Check pointer alignment with picture rotation. Try a short mouse timetable while focused, then switch windows and confirm movement stops.
- In a disposable desktop test session, start MCP in view-only mode. Check the returned image and refuse a proposed action in control mode. Minimize the window and verify access ends. Keep all tokens private.
