# Cielo KVM 0.9.0 user guide

Use Cielo on Android, macOS, Windows or Linux to control a device connected to a GL.iNet Comet Pro GL-RM10 or an original JetKVM. The **client** is the phone or computer running Cielo. The **target** is the device connected to the KVM.

## Choose the interface language

Use the globe beside Help on the connection screen, or open **Settings → Interface language** in a session. Cielo remembers your selection on this device and applies it immediately. **Use system language** selects the first supported language from your device preferences. The choices are English, Spanish, German and French, with English as the fallback. Native system prompts and the vendor console can follow their own language settings.

The UI language leaves your remote keyboard layout, shortcuts, device names and profiles unchanged. Match the virtual keyboard to the input layout of the remote machine.

<p>
  <img src="android.png" alt="Connection screen in the HTTPS-only build, with the language globe beside Help" width="300">
  <img src="languages.png" alt="Interface language picker with automatic selection and four languages" width="300">
</p>

## Install the client

On Android 9 or later, install `Cielo-KVM-0.9.0-Android.apk` from [GitHub Releases](https://github.com/javipelopi/cielo-kvm/releases/tag/v0.9.0).

Keep Android System WebView up to date. If you installed the 0.9.0 prerelease, you already have the final build.

**Already using 0.7.0 or any 0.8.x build?** Install the APK over it. Android should keep your profiles and app data. If Android rejects the update, check the installed package and certificate before uninstalling anything.

**Moving from Android 0.4.0–0.6.0**

1. Keep your previous app installed for now. Note the KVM addresses, names, keyboard settings and any custom shortcuts or pointer calibration you want to recreate. Make sure you know your KVM passwords.
2. Install 0.9.0 and choose **Open** in the installer. The new app uses the package ID `dev.cielo.kvm.client` and a new signing certificate. Versions 0.4.0–0.6.0 used `dev.cielo.kvm.next`. Both apps are named **Cielo KVM**.
3. Reconnect to each device, verify its certificate using a trusted source and save your preferences. Android keeps the apps' data separate. Stored passwords and certificate trust do not transfer.
4. After verifying the new app, you may uninstall the old one. Check the version in Android's app info first. Uninstalling removes that installation's local data.

On a computer, see the [desktop guide](../mac/README.md). macOS may block the ad hoc signed packages because Apple has not notarized them. Windows may warn that the publisher is unknown.

## Explore the controls

Open **Testing assistant** from the sliders on the home screen for offline tests, or from Settings during a session for the current KVM. Each check describes an action and an expected result. Choose **Try now**, try the action and return using **Record result** on the shortcut bar. Open the assistant again from Settings if the bar is hidden. Select **Pass**, **Fail** or **Skip**. You can review the report at any time after recording your first result. [Full instructions](hardware-testing.md#use-the-testing-assistant)

On a fresh installation, choose **Set up step by step**. Later, open the sliders in the top bar to return to the guide. The three steps cover the network and model, the KVM address, and the target OS and keyboard. **Verify and connect** starts normal verification. Cielo never scans your network.

To get familiar with the controls offline, open **Testing assistant**, select a check and choose **Try now**. Try the pointer challenge in Settings, mount and eject an example ISO with **USB**, change the simulated bitrate or turn the test computer off and on. The estimate shows the approximate size of one hour of video at the chosen rate.

For a second live connection, select **Settings → New session** and choose another computer. Check the window title before typing. Disconnect each session separately. Follow the [Android guide](android-sessions.md) for split screen, DeX and launcher shortcuts, or the [desktop guide](../mac/README.md) for multiple monitors. See [Controls and bandwidth](controls.md) for schedules and client settings, and [Agents and API](agents.md) for optional desktop MCP access.

## Transfer settings

Open the sliders on the connection screen, select **Privacy and data → Export settings** and save the JSON file privately. On the other installation, open **Privacy and data → Import settings** before signing in. Review the counts and confirm. Existing entries for the same network and address are kept. Imported options, shortcut bars, sequences, tuning and calibration records replace matching settings. Back up your current configuration first. Use trusted files only.

The file includes device names, addresses and shortcut content. It omits usernames, passwords, approved certificates, camera IDs, launcher shortcuts and agent permissions. You must verify new addresses and sign in. Mouse schedules need fresh activation. To remove a stored password while connected, go to **Settings → Privacy and data**. See the [privacy policy](privacy.md) for data handling.

## Recover a session

Select **Troubleshoot** after a failed connection or from Settings in a live session. Check the indicated layer first. For example, a password retry stays on the verified device. A changed certificate deserves a separate identity check. When the network returns or controls or video remain unavailable, Cielo can rebuild the connections up to twice in a visible session using its current login. It waits while you are transferring files or confirming a change. If the login has expired, disconnect and sign in again.

Use **Reconnect now** for a manual rebuild. Camera and microphone stay off after the rebuild. For help, choose **Report without identifiers**. Review the JSON before saving. This report omits device names, addresses, credentials, screen content and raw logs. Never submit a settings backup as a report.

## Connect for the first time

1. Open the sliders on the connection screen and choose **Testing assistant**. It lets you test the keyboard, camera and microphone without a KVM.
2. Connect the target's HDMI output to the KVM. Connect the KVM's USB control cable to a data port on the target. On Comet Pro, select **WebRTC (FEC)**. Camera forwarding requires compatible 1.10-series firmware. On JetKVM, complete local setup first. Cielo targets version 0.5.12.
3. If you use Tailscale, connect it on your phone or computer. Enter the KVM's private IP address or hostname. Cielo checks only this address.
4. Open **Remote computer** to choose Mac, Windows, Android, Linux, iPad or BIOS. Use the keyboard layout configured on that device. The title at the top of a session and the system button on the virtual keyboard open the same picker.
5. Select **Connect**. Auto identifies the KVM. If it cannot identify the device, choose the model in **Connection**. Verify the HTTPS certificate fingerprint against one obtained from a trusted device. Check unexpected changes before forgetting a device. For a JetKVM that only serves HTTP, enter the full address starting with `http://` and confirm the warning on a trusted network. HTTP leaves the password and signaling traffic unencrypted. Cielo never switches to HTTP automatically.
6. Check the KVM model and address. On Comet, select the username to change it. Enter your password and choose **Sign in**. If your JetKVM allows passwordless access, leave the field empty and select **Sign in**. **Change KVM** clears the password and returns to the address.

### Which setting should I change?

| Setting | Where | Effect |
| --- | --- | --- |
| Language | Globe or Settings | Changes the Cielo interface on this client. |
| KVM model | Connection | Leave Auto on unless identification fails. This selects the device protocol. |
| Network | Connection | Groups saved addresses. Cielo suggests Tailscale for its IPv4 range and names ending in `.ts.net`. For subnet routes or short MagicDNS names, choose the group yourself. The operating system handles routing. |
| Target OS | Remote computer or the session title | Changes keys and shortcuts for the device connected to the KVM. Cielo remembers the target for each saved address. |
| Keyboard layout | Remote computer, Settings or the virtual keyboard | Sets the input layout for that target OS across saved KVMs. Tap the layout name to [search the catalog](#find-a-keyboard-layout). |
| Camera, audio and USB | Session toolbar | Available controls depend on the KVM and firmware. Use More for additional tools. |

<p>
  <img src="remote-computer.png" alt="Swiss keyboard layouts in the remote computer picker" width="280">
  <img src="sign-in.png" alt="JetKVM sign-in after verification" width="280">
</p>

## Manage saved KVMs

Cielo adds each successful connection to **My KVMs** next to the address field. When you have several saved entries, **Quick connect** shows the two most recently saved or used devices where space permits. Select one to begin verification. To add a device before connecting, enter its address, open the list, give the device a name and save the address. Select a saved device to connect. Use **•••** beside it to rename it, change the target profile, reopen the address in the form or forget the device.

### Sign in with biometrics on Android

On Android 11 or later, you can use strong biometrics with a verified HTTPS connection.

1. After verifying the KVM, enter the password and select the checkbox below it. Choose **Sign in** and approve the Android prompt.
2. On your next visit, select the saved KVM and authenticate with the phone when prompted. You can cancel and enter the password manually.
3. To remove just the password, open Settings during a session and choose the saved password removal option. Forgetting a KVM also removes its saved connection and certificate trust.

Android Keystore protects the saved password. You may need to save it again after changing the enrolled fingerprints. Desktop clients and connections over HTTP require manual password entry whenever the KVM requires a password.

The local console option in the additional tools menu opens the manufacturer’s interface in your browser. Sign in there separately to manage the network, security, firmware or terminal.

## Control a phone or tablet

The target Android device or iPad must support video output and USB host mode at the same time. Use a suitable USB-C adapter with HDMI and USB data ports. Connect external power if needed. Enable mirroring or desktop mode on the target and select its profile in Cielo.

On Android, the Meta modifier corresponds to the Windows or ⌘ key. Some shortcuts depend on the device manufacturer. An external camera or microphone must be supported by both the target OS and the app using it.

## Use the camera and microphone in meetings

1. Turn on the audio, microphone and camera channels you need. Grant capture permissions when prompted. If a channel requires changing the USB configuration, eject any mounted drives before continuing. The keyboard and mouse may disconnect briefly.
2. In the meeting app on the target, select the KVM's camera, microphone and audio output. Typical Comet names include **UVC Camera**, **Comet Microphone** and the HDMI audio output. Make a test call to confirm that the target receives the picture and sound.
3. Use the icon on your camera preview to switch cameras on the phone or open the device selector on desktop. Camera settings let you select among the cameras exposed by the OS. Mobile video follows the phone’s orientation. A manual 90° rotation control is available.
4. Choose a quality setting. Comet uses WebRTC and requests 640 × 480 at 24 fps in the low-bandwidth mode, 960 × 720 at 30 fps in Auto or 1920 × 1080 at 30 fps in Full HD. Network and firmware limits may reduce the actual rate. On JetKVM, the target negotiates the USB camera resolution. Cielo compresses frames to MJPEG on the client, and the quality setting controls compression.
5. Cielo turns off the camera and microphone when you move the Android app into the background or minimize the desktop window. Check their state when you return.

## Find a control

Open **More** or **Settings** during a session. Both search fields cover both menus. Type a control name or a common abbreviation, then click a result or use the arrow keys and Enter. The path below each result shows where the option lives. Cielo opens the corresponding panel and highlights individual controls. You still choose whether to change a setting or run a command.

For example, search for `EDID` to open the monitor editor, `jiggle` to see the schedule or `scroll direction` to locate the scrolling preference. Searching for `Portuguese` opens the layout picker with that filter ready. Options depend on the session and KVM. Press Escape or clear the text to return to the menu. Searches run locally and do not send keystrokes to the remote computer.

<img src="menu-search.png" alt="Searching Settings for scroll shows two results under Controls and bandwidth, then Mouse" width="280">

## Find a keyboard layout

Choose **Remote computer → Remote keyboard layout** or tap the layout code on the virtual keyboard. The same chooser appears in setup and Settings. Start typing a name, country, language, code or keyboard family. Select a row to apply it. In guided setup the choice applies when you finish the last step. Cielo remembers a layout for each target OS.

| Search | What to look for |
| --- | --- |
| `Swiss` | Swiss German (CH) or Swiss French (CH-FR) |
| `AZERTY` | French (FR) and variants such as Belgian (BE) |
| `QWERTZ` | German (DE) and Swiss layouts |
| `US` | US English, international and alternative US variants |
| `русский` | Russian, phonetic and typewriter layouts |

The 17 primary profiles cover Spanish ISO, Swiss German, US and UK English, German, French, Italian, Portuguese, Swiss French, Swedish, Finnish, Danish, Norwegian, Latin American Spanish, Polish (programmers), Dvorak and Colemak. The 177 profiles marked **XKB** are PC maps intended for the matching XKB input source, typically on Linux. They cover standard character keys, Shift, AltGr and Shift with AltGr. Dedicated regional hardware keys, input method editors and arbitrary Unicode input are outside this set. A Mac or Windows layout with a similar name can use different combinations. Cielo never changes the active input source on the remote machine.

## Mouse, touch and keyboard

| Task | How to do it |
| --- | --- |
| Click or right-click | Tap once or press and hold. A physical mouse sends its buttons and scroll wheel directly. |
| Drag | Tap twice and keep your finger down after the second tap while moving. |
| Scroll, zoom or pan | Use two fingers to scroll or pinch to zoom. Use three fingers to pan a zoomed image. |
| Use relative mouse input | Open the relative mouse pad in the additional tools menu. The KVM must support this mode. Enable it in the Comet console when needed. |
| Right-click with S Pen | On a supported Samsung device, press the pen button while hovering, or touch with the button held down. If One UI opens Air Command, hold the tip still on the screen for a long press. Cielo leaves global pen settings unchanged. |
| Switch between DeX and the phone | Wait for dialogs and transfers to finish. Cielo rebuilds the view and resets zoom. The camera and microphone remain off after a rebuild. Use the display refit option in Settings if the view is cropped. |
| Set up the keyboard | Select the active input layout on the target. Virtual modifiers apply to the next key. The pencil on the shortcut bar lets you create and reorder shortcuts. |
| Send special keys or text | The additional tools menu includes F1–F12, navigation keys and text entry. BIOS shortcuts vary by manufacturer. Text entry simulates keystrokes in the focused field. Check tabs and line breaks. Some layouts cannot represent every character. |

## Type symbols and use macOS Auto-Type

Choose **Remote computer** and match the system and active input layout at the far end. For example, when using a Mac to control a Windows PC with a Spanish keyboard, choose **Windows** and **ES**. Changing the interface language leaves these settings alone.

- Tap `@` on the virtual keyboard to send it directly. The button is disabled when the layout has no `@` mapping. Choose **Special characters** for the available punctuation, currency symbols and accented letters. Scroll or tap the arrows to see more. The panel stays open while you type. Tap **ABC** to return to letters.
- On a Mac running Cielo, first try KeePassXC Auto-Type with a dummy entry. Set the username to `aB7@.z` and the Auto-Type sequence to `{USERNAME}` only. Focus a blank text editor in the remote video and run Auto-Type. Check the exact text before using real data.
- If **Typing paused** appears, wait for Auto-Type to finish. Dismiss the message, clear any partial input on the remote computer and check the target layout. Some characters have no keystroke on the selected layout. A layout mismatch can also produce a different printable character without a warning.

<img src="special-characters.png" alt="Special characters and the ABC button in a simulated session" width="280">

## Align two pointers that stay apart

1. Select the target OS. If you control a Windows computer from a Mac, select **Windows**.
2. Open Settings, choose pointer alignment and start calibration. Wait for the remote arrow to stop. Mark its tip inside the image. Repeat at the second position. Cielo keeps these two clicks local.
3. Name the computer and save the profile. Check the center and all four corners of the screen. The calibration corrects position and scale on both axes for absolute input. Select the original coordinates option to undo the correction.
4. Cielo remembers the last active calibration for each KVM address, model, target OS and incoming video resolution. You can save several names for the same combination. If two computers share the same KVM, OS and resolution, select the appropriate name when switching computers. A LAN address and a Tailscale address each have their own profiles.

## Edit the monitor EDID

See [Cielo display profiles](display-profiles.md) for Mac scaling, experimental ultrawide timings and examples for each KVM.

Open **More → Video and display → Monitor EDID** and save the current EDID. Under **Cielo presets**, choose **Match my display** or a specific resolution. The preview shows the estimated local display size, incoming video and proposed full-screen fit. Choose **Load into editor**, review the summary, then select **Apply custom profile** and confirm. You can also import a 128-byte or 256-byte binary file or edit the hexadecimal text.

Changing EDID can interrupt the HDMI signal. Keep a second way to reach the target. Cielo stores the previous profile locally when it can read and validate it.

## Customize the shortcut bar

Choose the target OS first. Open the pencil at the end of the bar or select **Settings → Shortcuts** for the current system. You can also do this during offline practice in the Testing assistant.

- Drag a handle or use the up and down arrows. The order saves automatically for each target system on this client.
- Select **×** to hide a shortcut. Add it back from the list below. Restoring the default bar keeps your custom shortcuts available.
- Choose **Create shortcut**, give it a name, select modifiers and a main key, then check the preview and save. Cielo supports up to 40 custom shortcuts per target system.
- To use a physical keyboard, select **Record keys** and press the combination. Escape cancels capture. The remote device receives no keystrokes during capture. Choose keys manually if the local system intercepts the combination.
- Select the pencil beside a custom shortcut to rename it, change its keys or delete it. Editing preserves its position, including when hidden. Deletion requires confirmation.

<p>
  <img src="shortcuts.png" alt="Shortcut editor with drag handles and up and down controls" width="300">
  <img src="shortcut-editor.png" alt="Creating a New window shortcut with Command and N" width="300">
</p>

## Capture video and run shortcuts

- **Screen capture** saves a PNG image. Clients with a VP8 encoder can record silent WebM clips of up to 30 seconds and 12 MiB. Only the remote screen is included. Leaving the app during recording discards the clip.
- **Key sequences** combine up to 16 shortcuts from the target profile with a pause between steps. You can stop a sequence during playback.

Both tools are in the additional tools menu.

## Virtual media and power

On Comet, upload files and attach the virtual drive to the target, or mount an ISO. To retrieve files, copy them onto the virtual drive from the target, eject the drive on the target, disconnect it in Cielo and save the files on your client.

On JetKVM, upload and mount disk or CD/DVD images. To resume an upload, select the exact same file. Drives may remain mounted after you close a connection.

Both devices can download images directly from a URL in the USB menu. The URL must be reachable from the KVM. JetKVM can also mount a remote image directly if the server supports HTTP range requests. On Comet, wait for the download to finish and select a CD/DVD or read-only disk. Eject and disconnect all drives before changing USB peripherals.

Wake-on-LAN depends on target support. ATX controls, the Fingerbot power button and DC power controls require the corresponding hardware. Power actions require confirmation. Resetting or cutting power can cause data loss.

See the [feature comparison and limitations](compatibility.md) for model-specific controls.

## Troubleshoot a connection

Open diagnostics in Settings to inspect the control channel, USB devices and video. Check WebRTC FEC on Comet. If video works but input does not, check the USB data cable and USB settings. If a JetKVM peripheral is missing, check the USB configuration and available resources. If the target sends no video, check HDMI first.

When [reporting a problem](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml), include the KVM model and firmware, client platform, target system and steps to reproduce the issue. Remove passwords, private addresses, cookies, session dumps and screenshots containing personal information.
