# Help test Cielo KVM

If you have a Comet Pro or an original JetKVM, try one task and tell us how it went. Knowing which setups work helps us decide when to ship a change, even if you found no bugs.

[Open a hardware report](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml) · [Get a release](https://github.com/javipelopi/cielo-kvm/releases) · [Check supported features](compatibility.md)

## Use the testing assistant

Cielo 0.10.0 and earlier export the original checklist. The instructions for **KVM model and versions**, additional checks and version 2 reports apply to Cielo 0.11.0 and later.

1. To practice offline, tap the sliders on the connection screen and open **Testing assistant**. To test hardware, connect to the KVM and open **Settings → Testing assistant**. Keep another way to reach the computer in case a test interrupts the connection. Use an empty text editor and keep sensitive material off screen.
2. On hardware, check **KVM model and versions** before you start. If Cielo couldn’t read a field, you can fill it in for this session. Use the firmware version for a Comet and the **app** version for a JetKVM. Leave anything you can’t confirm blank. Your entries only affect the report and its checklist. They can’t enable a control.
3. Pick a check and read the instructions. **Try now** opens the relevant controls where available. You still have to turn on the camera, microphone, agent access or scheduled mouse movement yourself. You also decide whether to make any storage changes.
4. Choose **Record result** on the shortcut bar or reopen the assistant from Settings. Mark **Pass** if it worked, **Fail** and a symptom if it didn’t, or **Skip** if the check doesn’t apply. Record computer audio and USB microphone results separately. You can return to any row to correct it.
5. Choose **Review report**. You can change a failed result and decide whether to include current diagnostics. Read the JSON before you export it. Use **Save JSON report** to choose where to save the file or, on Android, **Share report** to open the system share sheet with the text you reviewed. Cielo never submits a report automatically.
6. Use **Clear results** to reset the current list. Cielo keeps separate lists for offline practice and for each KVM, network group, target OS, client and version combination. If you reconnect and entered any details manually, enter them again to find the same list. Before you switch to a different computer with the same OS on the same KVM, export your results and clear the list.

The assistant can’t see what the other computer received. Record what you observed there. DeX and S Pen checks depend on your Samsung device. Android login checks require biometrics and HTTPS. Desktop MCP checks also require HTTPS.

If you’ve already tried a feature without a guided check, choose **Record another feature** below the list. Pick the feature and record what happened. This only adds a result. It won’t send commands to the KVM. Use the [hardware report form](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml) for any feature missing from the list.

### What the report records

In a `cielo-tests-v2` hardware report, each check has a feature ID. When you record a result, Cielo saves the UTC date, Cielo release, client platform or build, target OS profile and the KVM details available at that point. Those details can include the model, hardware revision, firmware or app version, JetKVM system version and active power extension. An empty field means unknown. The report marks the setup as `manual` if you supplied details, `detected` if Cielo read them, or `partial` if the model or firmware is missing.

Practice results have no hardware setup or feature ID. If you have an older checklist for the same Cielo version, **Review earlier results** opens it in its original `cielo-tests-v1` format without adding any current hardware details.

Optional diagnostics describe the session **when you review the report**. They may include the Android API level or desktop platform, target OS, network type, stream resolution, connection state, recovery count, frame rate, round-trip time and packet loss. They leave out addresses, login details, file names, key presses, screenshots, tokens and raw logs. **Never attach a settings backup to an issue.** It contains private data that the test report leaves out.

## Try one task on your own equipment

Use a computer you have permission to control. Save your work, open an empty text editor and keep another way to reach the computer. Follow the instructions for your build. Screenshots on a development branch may show changes that haven’t shipped yet.

| Task | What to try | What to report |
| --- | --- | --- |
| First connection | Connect over LAN or Tailscale with Auto selected. Verify the certificate using a trusted device. Close the session and reconnect from My KVMs. | Did Cielo recognize the correct model and restore the right computer profile? Where did you hesitate? |
| Keyboard and shortcuts | Choose the remote OS. Match the layout to the remote keyboard. Type a sample phrase, select it and try Copy and Paste. | Which keys, labels or characters were unexpected? Did changing the app language affect the keyboard? |
| Mouse alignment | Compare the pointer tips at the center and corners. Wait for both to stop. Repeat after resizing the window. | Report the resolution, direction and approximate distance of any offset. Mention any active calibration. |
| Samsung DeX | Switch from the phone to DeX and back. Check framing, zoom and right-click with a mouse. | Which direction failed? Did the image fit after the switch? |
| Video call | In a private test call, turn on the camera and microphone separately, rotate the phone and switch lenses. End the call and close the session. | Which channels appeared? Did the picture rotate and did capture stop? |

### Check a call with two windows

1. Open **Settings → Sound and microphone** with **Mic** off. Try **Test speaker** and **Record and play back** with and without a Bluetooth headset. Check where the tone plays and which microphone picks up your voice. Close the panel during a recording and verify that capture stops.
2. [Set up the target](guide.md#use-the-camera-and-microphone-in-meetings). Turn on **Audio**, **Mic** and **Camera**. Compare both level meters and packet counts with what you actually hear at each end. On a Mac, use QuickTime on the target to check the USB microphone outside the call.
3. Keep both windows visible and click between them. Check that the call continues and only the focused window receives input. Try **Repair audio** and verify that the camera and remote video stay on.
4. Disconnect and reconnect the selected headset. Report any unexpected switch to the built-in speaker or microphone. Minimize the call window or lock the device, then return and check that all three channels are off.

## Share the result

Use the [hardware report form](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml) for any feature, including ones without a guided check. Name the feature, KVM model and firmware, Cielo version or commit, OS at each end and type of network. Include your steps, what you expected, what happened and whether you could repeat it. If you used the assistant, you can paste the reviewed JSON into the optional report field.

A maintainer reviews each report before listing a result in the compatibility guide. A community report applies to the feature and setup that were tested. We track tests on a maintainer’s hardware separately. Practice, simulated devices, skipped checks and checks you haven’t run never count as successful hardware tests.

GitHub issues are public. Leave out addresses, hostnames, identifiers, passwords, certificates, tokens, logs and screen contents. No one needs access to your KVM, account or Tailscale network to review your report.

Let us know if you can repeat the test on a future build. If you have access to a hardware lab, a comparison across firmware versions is especially useful. For now we’re testing only the Comet Pro and original JetKVM.

## Checks for 0.8.3 Final

- From both **More** and **Settings**, search for `jiggle`, `EDID` and `scroll direction`. Check the destination, verify the values are unchanged and confirm no search text appears in the remote editor.
- Look for `CH-FR`, `AZERTY` and a native language name in the keyboard picker. Check that the previous choice survives cancellation. Select a layout matching the target. Change the target OS, switch back and check that the layout is restored.
- On a target with a matching XKB input source, try US International and a non-Latin layout. Verify Shift, AltGr and accented letters. Check that a layout without `@` disables its button.

1. On JetKVM and Comet Pro, choose the remote OS and active ES, CH or US layout. Focus a blank text editor on the remote computer. Tap `@` and check for one at sign. Open **Characters**, type `[]_+-`, switch back with **ABC** and type a lowercase letter. Check for extra characters or stuck modifiers.
2. In the Mac client, try a dummy KeePassXC entry with username `aB7@.z` and the Auto-Type sequence `{USERNAME}` only. Check that the remote editor receives those six characters in order. Try a normal shortcut and the letter A separately.
3. In the same editor, use the dummy username `a漢b` and sequence `{USERNAME}{ENTER}`. Check that **Typing paused** appears and the remote editor gets neither the trailing letter nor a newline. Wait for Auto-Type to finish, dismiss the warning and clear the field.
4. Record the client, KVM, target system, input layout and outcome. Use only synthetic test data. Never include real credentials in a report.

## Beta checks for 0.8.2

1. Keep another way to reach the target. On each KVM, open **More → Video and display → Advanced settings → Monitor EDID** and save the original profile. Note the incoming resolution and the local display size.
2. Preview **Match my display**. Try moving the app to a second screen. Confirm that the recommendation follows the display and the KVM signal stays unchanged. Reopen the editor if DeX rebuilds the session.
3. Start with a standard timing such as 1440 × 900 at 60 Hz on a 2880 × 1800 display. Load it, review it and confirm. On the target Mac check **System Settings → Displays**. Compare the actual video size in Cielo, then test audio and pointer alignment.
4. For an optional 3440 × 1440 test, try 1720 × 720 at 60 Hz on original JetKVM or 3440 × 1440 at 30 Hz on Comet Pro. Record the requested mode, the Mac output, the received video size and any black bars or distortion. These [experimental profiles](display-profiles.md) have no timed rollback.
5. Restore the previous profile or import your backup. Verify the original image and audio return before testing another KVM.

## Other beta checks

- Open two different KVMs. Type a harmless character in an empty editor on each. Switch focus while holding a modifier, then move between the phone and DeX. Check the target address, fit and all four corners in each window. Close one window and check that the other still works.
- Check a pinned Android shortcut with biometrics. Cancel a prompt, remove the saved device and try the old shortcut. It must never silently connect to a different host.
- Change networks with an active call. Verify the microphone and camera remain off after a full rebuild. Check a failed connection and review the diagnostic report before sharing it.
- Check the bitrate meter with a moving image as you change Comet settings or JetKVM quality presets. Rotate the picture and check the pointer alignment. Schedule mouse movement for a short period with the window in focus. Switch windows and confirm the movement stops.
- In a disposable desktop test session, start MCP in view-only mode. Check the returned image and refuse a proposed action in control mode. Minimize the window and verify access ends. Keep all tokens private.
