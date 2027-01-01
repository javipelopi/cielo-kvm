# Cielo KVM 0.14.1 user guide

The phone or computer running Cielo is your **client**. The computer you want to control is the **target**. Connect the target to a GL.iNet Comet Pro GL-RM10 or an original JetKVM, then open Cielo on Android, macOS, Windows or Linux.

## Install the client

On Android 9 or later, install `Cielo-KVM-0.14.1-Android.apk` from [GitHub Releases](https://github.com/javipelopi/cielo-kvm/releases/tag/v0.14.1).

Keep Android System WebView up to date.

If you have a GitHub build from 0.7.0 through 0.14.0, install the APK over it. Android should keep your profiles and app data. If Android rejects the update, check the installed package and certificate before uninstalling anything.

**Moving from Android 0.4.0–0.6.0**

1. Keep the previous app installed. Write down your KVM addresses, names, keyboard settings and any custom shortcuts or pointer calibration you want to recreate. Make sure you know your KVM passwords.
2. Install 0.14.1 and choose **Open** in the installer. The new app uses the package ID `dev.cielo.kvm.client` and a new signing certificate. Versions 0.4.0–0.6.0 used `dev.cielo.kvm.next`. Both apps are named **Cielo KVM**.
3. Reconnect to each device, verify its certificate using a trusted source and save your preferences. Android keeps the apps' data separate. Stored passwords and certificate trust do not transfer.
4. Once the new app works, you can uninstall the old one. Check the version in Android's app info first. Uninstalling an app deletes its local data.

On a computer, see the [desktop guide](../mac/README.md). macOS may block the ad hoc signed packages because Apple has not notarized them. Windows may warn that the publisher is unknown.

## Update Cielo

**Using desktop 0.10.0 through 0.13.0?** A signature verification error can stop the update before the ZIP downloads. Follow the [manual desktop update steps](../mac/README.md#update-the-app). This issue doesn’t affect Android.

Open the sliders on the connection screen, then choose **Cielo updates**. During a session, use **Settings → Cielo updates**. You can also search for “updates” in **More** or **Settings**. If you're on 0.9.0 or earlier, download the latest release from [GitHub Releases](https://github.com/javipelopi/cielo-kvm/releases/latest).

Choose **Check for updates**. If a newer version is available, save your work and select **Update and restart**. This ends all Cielo sessions. Keep Cielo open until the update starts.

- **Google Play** handles the download, installation and restart. Follow any prompts. If Play can only update through the store, Cielo offers **Open Google Play**.
- **Android APK from GitHub** downloads directly in Cielo. The first time, Android may ask you to allow Cielo to install the update. Return to Cielo and approve any system prompt. If Android blocks the automatic restart, reopen Cielo. Keep your existing app installed.
- **macOS, Windows and Linux** download and verify the right package for your processor, then replace and reopen the app. Keep the original `Cielo KVM` folder or `Cielo KVM.app` name in a location you can write to. Finish any file transfers first. If the new version fails to start, the updater tries to restore and reopen the previous version.
- **Other Android builds** use the store or administrator that manages the installation. For a build you signed yourself, use your original signing key.

Checks are manual. GitHub builds look for stable releases, including Final revisions. A failed check leaves your current version in place. Check your internet connection and try again later.

## Choose the interface language

Tap the globe beside Help on the connection screen, or choose **Settings → Interface language** during a session. Choose English, Spanish, German or French. Cielo switches immediately and remembers your choice on this device.

**Use system language** picks the first language Cielo supports in your device preferences. If none match, Cielo uses English. System prompts and the manufacturer's console may use a different language.

Changing the language leaves your shortcuts, device names, profiles and remote keyboard layout alone. Set the virtual keyboard to match the layout on the remote computer.

<p>
  <img src="android.png" alt="Connection screen in the HTTPS-only build, with the language globe beside Help" width="300">
  <img src="languages.png" alt="Interface language picker with automatic selection and four languages" width="300">
</p>

## Connect for the first time

For guided setup, choose **Set up step by step** on a fresh installation. You can come back to it from the sliders in the top bar. The guide asks for the network and model, the KVM address, then the remote OS and keyboard. **Verify and connect** starts the same checks as a manual connection. Cielo never scans your network.

1. To try the keyboard, camera or microphone before connecting a KVM, tap the sliders on the connection screen and choose **Testing assistant**.
2. Connect the target’s HDMI output to the KVM and plug the KVM’s USB control cable into a data port on the target. On Comet Pro, select **WebRTC (FEC)**. Camera forwarding requires compatible 1.10-series firmware. On JetKVM, complete local setup first. Cielo targets version 0.5.12.
3. If you use Tailscale, connect it on your phone or computer. Enter the KVM's private IP address or hostname. If you link LAN and Tailscale addresses later, Cielo can check both verified addresses when you connect.
4. Open **Remote computer** to choose Mac, Windows, Android, Linux, iPad or BIOS. Use the keyboard layout configured on that device. The title at the top of a session and the system button on the virtual keyboard open the same picker.
5. Select **Connect**. If **Auto** can’t identify the KVM, choose the model under **Connection**.
   - For HTTPS, compare the certificate fingerprint with one from a trusted device. Investigate any unexpected change before forgetting a device.
   - For a JetKVM that only serves HTTP, enter the full address starting with `http://` and confirm the warning only on a trusted network. HTTP leaves the password and signaling traffic unencrypted. Cielo never switches to HTTP automatically.
6. Check the KVM model and address. On Comet, select the username to change it. Enter your password and choose **Sign in**. If your JetKVM allows passwordless access, leave the field empty and select **Sign in**. **Change KVM** clears the password and returns to the address.

### Which setting should I change?

| Setting | Where | Effect |
| --- | --- | --- |
| Language | Globe or Settings | Changes the Cielo interface on this client. |
| KVM model | Connection | Leave Auto on unless identification fails. This selects the device protocol. |
| Network | Connection | Groups saved addresses. Cielo suggests Tailscale for its IPv4 range and names ending in `.ts.net`. For subnet routes or short MagicDNS names, choose the group yourself. The operating system handles routing. |
| Target OS | Remote computer or the session title | Changes keys and shortcuts for the device connected to the KVM. Cielo remembers the target for each saved address. |
| Keyboard layout | Remote computer, Settings or the virtual keyboard | Cielo saves this layout with the computer and uses it as the default for new computers with that OS. Tap the layout name to [search the catalog](#find-a-keyboard-layout). |
| Camera, audio and USB | Session toolbar | Available controls depend on the KVM and firmware. Use More for additional tools. |

<p>
  <img src="remote-computer.png" alt="Swiss keyboard layouts in the remote computer picker" width="280">
  <img src="sign-in.png" alt="JetKVM sign-in after verification" width="280">
</p>

## Explore the controls

[Check your KVM](https://cielokvm.com/compatibility/) before connecting. Pick the model, KVM software version, Cielo version and client. To see what an update changes, select the same model twice, change just one version and turn on **Only differences**.

Open **More → Compatibility** and select **This session** to see what the connected KVM reports. Choose **Check again** after changing a setting or accessory. If a check times out, Cielo leaves the result unconfirmed. Selecting another model in this panel only previews its features. It never changes the active connection.

To practice offline, tap the sliders on the connection screen and open **Testing assistant**. To check a real KVM, connect to it and choose **Settings → Testing assistant**.

Pick a check, read the expected result and choose **Try now**. When you finish, select **Record result** on the shortcut bar. If the bar is hidden, reopen the assistant from Settings. Mark the check **Pass**, **Fail** or **Skip**. You can review your report as soon as you’ve recorded one result. [Full instructions](hardware-testing.md#use-the-testing-assistant)

In offline practice, you can try the pointer challenge in Settings, mount and eject a sample ISO under **USB** or turn the simulated computer off and on. Change the simulated bitrate to see roughly how much video data you’d receive in an hour.

To control a second computer, choose **Settings → New session**. Check the window title before typing. Disconnect each session separately.

See the [Android guide](android-sessions.md) for split screen, DeX and launcher shortcuts, or the [desktop guide](../mac/README.md) for multiple monitors. For schedules and client settings, see [Controls and bandwidth](controls.md). For optional desktop MCP access, see [Agents and API](agents.md).

## Manage saved KVMs

After you connect, Cielo saves the device in **My KVMs** beside the address field. If you have several devices and there’s room on screen, **Quick connect** shows the two you most recently saved or used.

- Select a device to start verification and connect.
- To save a KVM before you connect, enter its address, open the list, name the KVM and save it.
- Open **•••** beside a device to rename it, change its target profile, edit the address in the connection form or forget the device.

### Use LAN and Tailscale for the same computer

1. Sign in to the KVM over HTTPS, then disconnect. Open **My KVMs → ••• → Link another address**.
2. Enter its address on the other network or choose an existing entry. Check that both addresses belong to the same physical KVM before selecting **Link addresses**. Cielo keeps the first name, OS and keyboard layout and combines pointer profiles by resolution. Mouse controls, screen rotation and key release preferences also follow the computer. Each address keeps its own network tuning, username, certificate and saved password.
3. Select the new address under **LAN and Tailscale**. Check its certificate independently and sign in. **Test both addresses** shows the time for a verified status check, including connection setup. An unpaired address can’t win automatic selection.
4. Next time, choose the computer in **My KVMs** or **Quick connect**. Cielo tries both verified addresses together and uses the first response. If neither responds, Cielo tries the selected address through the normal sign-in screen. To force a particular route for a session, select its address under **•••**.

If both video and controls stop and only the other verified address responds, Cielo can switch networks while the session is visible and idle. Sign in at the new address, using biometrics if configured. Cielo never forwards a password, session cookie or pending keystrokes from the previous connection. Camera and microphone stay off.

**Unlink addresses** keeps two independent entries and copies of the shared calibrations. **Forget this address** clears the displayed address and its trust data. A JetKVM connection over HTTP stays separate.

### Sign in with biometrics on Android

On Android 11 or later, you can use strong biometrics with a verified HTTPS connection.

1. After verifying the KVM, enter the password and select the checkbox below it. Choose **Sign in** and approve the Android prompt.
2. Next time, choose the saved KVM, leave the password blank and follow the phone’s biometric prompt. You can cancel and enter the password yourself.
3. To remove just the password, open **Settings → Privacy and data** during a session and choose **Remove saved password**. Forgetting the KVM also removes its saved connection and certificate trust.

Android Keystore protects the saved password. If you change the fingerprints enrolled on your phone, you may need to save it again. On desktop or over HTTP, enter the password each time the KVM asks for it.

**More → Local console** opens the manufacturer’s interface in your browser. Sign in there separately to manage the network, security, firmware or terminal.

## Transfer settings

1. On the connection screen, tap the sliders, choose **Privacy and data → Export settings** and save the JSON file somewhere private.
2. Back up the settings on the device you’re importing to. Before you sign in, open **Privacy and data → Import settings** and select a file you trust.
3. Review the counts before you confirm. Cielo keeps existing devices with the same network and address. The import replaces matching options, shortcut bars, sequences, tuning settings and calibrations.

The export contains device names, addresses and shortcut content. It leaves out usernames, passwords, approved certificates, camera IDs, launcher shortcuts and agent permissions. Verify new addresses, sign in and re-enable any mouse schedules you want to use.

To remove a stored password during a session, open **Settings → Privacy and data**. See the [privacy policy](privacy.md) for details.

## Control a phone or tablet

The target Android device or iPad must support video output and USB host mode at the same time. Use a suitable USB-C adapter with HDMI and USB data ports. Connect external power if needed. Enable mirroring or desktop mode on the target and select its profile in Cielo.

On Android, the Meta modifier corresponds to the Windows or ⌘ key. Some shortcuts depend on the device manufacturer. An external camera or microphone must be supported by both the target OS and the app using it.

## Use the camera and microphone in meetings

1. Use the arrow beside **Audio**, **Mic** or **Camera** to choose a local device. The main button turns that channel on or off. Grant capture permissions when prompted. If a channel requires changing the USB configuration, eject any mounted drives before continuing. The keyboard and mouse may disconnect briefly.
2. In the meeting app on the target, choose the KVM’s devices. For Comet Pro, use the display’s **HDMI** output, **Comet Microphone** and **UVC Camera**. For JetKVM, enable the USB devices you need and select its **USB** audio output, microphone and camera. Match the mic and output in the target’s system sound settings.
3. Select the icon on your camera preview to switch cameras on a phone or open the device selector on desktop. Camera settings list the cameras your OS makes available. The picture rotates with your phone. You can also rotate it 90° yourself.
4. Choose a quality setting.
   - Comet uses WebRTC. Cielo requests 640 × 480 at 24 fps in low-bandwidth mode, 960 × 720 at 30 fps in Auto or 1920 × 1080 at 30 fps in Full HD. Your network or firmware may limit the actual rate.
   - On JetKVM, the target negotiates the USB camera resolution. The setting controls how much Cielo compresses the MJPEG frames on your client.
5. You can click another window while the call stays visible. Minimizing the call window or sending it to the background on Android switches off all three channels. On macOS, hiding Cielo switches them off in every window. Turn them back on when you return.

### Test the audio in both directions

Open **Settings → Sound and microphone**. On desktop, choose the speaker and mic separately. **Find audio devices** briefly opens the mic to identify devices. On Android 12 and later, **Call audio** selects the speaker and matching microphone together. Connect Bluetooth headsets to the client. The Bluetooth entry in the compatibility table refers to connecting to the KVM itself. On older Android versions, check the system sound settings if a device is missing.

1. **Test speaker** plays a local tone. Turn off **Mic** in every session before choosing **Record and play back** for a private five-second test. Any call already using the mic can still hear you during the test.
2. Turn on **Audio** and **Mic** in the toolbar and reopen **Sound and microphone**. Speak and watch the local mic level and sent packet count. Play a sound on the target and check the incoming level and received packets. When available, JetKVM also reports whether the target uses or mutes its USB mic. The meeting app can still select another device.
3. If a channel stalls, choose **Repair audio**. This reconnects the active sound channels while keeping the video and camera running. It leaves the target’s sound settings unchanged.

On a target Mac, the Comet mic may appear as **Capture Inactive** and the JetKVM USB output as **Playback Inactive**. Outside a call, open **QuickTime Player → File → New Audio Recording** on the Mac, select the KVM’s USB mic, record a few words and play them back. If HDMI is silent on Comet, try switching to the Mac’s built-in speakers and back to HDMI.

## Find a control

During a session, open **Settings**. Under **Basic settings** you can adjust the video, mouse, keyboard and camera, open a virtual drive or troubleshoot the connection. To hide your camera preview, open **Camera and quality**. Hiding the preview leaves the camera on.

Expand **Advanced settings** in **Settings** or **More** for USB configuration, diagnostics and other device controls. Choose **Advanced video settings** for options such as EDID, playback latency, FEC on Comet or codec selection on JetKVM. You can also expand **Advanced settings** inside **Video and display**.

Cielo remembers which sections you opened or closed on this client. Searching can reveal a hidden control for one visit without changing your preference.

The search field in **More** or **Settings** checks both menus. Type a name or abbreviation. The path under each result tells you where to find it. Click a result or use the arrow keys and Enter. Cielo opens the panel and highlights the control. You decide whether to change the setting or run the command.

For example, search for `EDID` to open the monitor editor, `jiggle` to see the schedule or `scroll direction` to locate the scrolling preference. Searching for `Portuguese` opens the layout picker with that filter ready. Options depend on the session and KVM. Press Escape or clear the text to return to the menu. Searches run locally and do not send keystrokes to the remote computer.

<img src="menu-search.png" alt="Searching Settings for scroll shows two results under Controls and bandwidth, then Mouse" width="280">

## Find a keyboard layout

Choose **Remote computer → Remote keyboard layout** or tap the layout code on the virtual keyboard. You can also choose a layout during setup or in Settings. Search by name, country, language, code or keyboard family. Select a row to apply it. During guided setup, your choice takes effect when you finish the last step. Cielo remembers a layout for each target OS.

| Search | What to look for |
| --- | --- |
| `Swiss` | Swiss German (CH) or Swiss French (CH-FR) |
| `AZERTY` | French (FR) and variants such as Belgian (BE) |
| `QWERTZ` | German (DE) and Swiss layouts |
| `US` | US English, international and alternative US variants |
| `русский` | Russian, phonetic and typewriter layouts |

The 17 primary profiles cover Spanish ISO, Swiss German, US and UK English, German, French, Italian, Portuguese, Swiss French, Swedish, Finnish, Danish, Norwegian, Latin American Spanish, Polish (programmers), Dvorak and Colemak.

Use the 177 **XKB** profiles with the matching PC input source, usually on Linux. They cover standard character keys, Shift, AltGr and Shift with AltGr. They don’t cover dedicated regional hardware keys, input method editors or arbitrary Unicode input. A Mac or Windows layout with a similar name may use different key combinations. Cielo never changes the input source on the remote computer.

## Mouse, touch and keyboard

| Task | How to do it |
| --- | --- |
| Click or right-click | Tap once or press and hold. A physical mouse sends its buttons and scroll wheel directly. |
| Drag | Tap twice and keep your finger down after the second tap while moving. |
| Scroll, zoom or pan | Use two fingers to scroll or pinch to zoom. Use three fingers to pan a zoomed image. |
| Use relative mouse input | Choose **More → Relative mouse**. The KVM must support this mode. Enable it in the Comet console when needed. |
| Right-click with S Pen | On a supported Samsung device, press the pen button while hovering, or touch with the button held down. If One UI opens Air Command, hold the tip still on the screen for a long press. Cielo leaves global pen settings unchanged. |
| Switch between DeX and the phone | Wait for dialogs and transfers to finish. Cielo rebuilds the view and resets zoom. The camera and microphone remain off after a rebuild. Use the display refit option in Settings if the view is cropped. |
| Set up the keyboard | Select the active input layout on the target. Virtual modifiers apply to the next key. The pencil on the shortcut bar lets you create and reorder shortcuts. |
| Send special keys or text | **More** includes F1–F12, navigation keys and text entry. BIOS shortcuts vary by manufacturer. Text entry simulates keystrokes in the focused field. Check tabs and line breaks. Some layouts cannot represent every character. |

## Live Keyboard Translation

Available since Cielo 0.13.0 on Android (including DeX), macOS, Windows and Linux with either Comet Pro or JetKVM. **Direct keyboard** remains the default.

1. Select the remote OS and [keyboard layout](#find-a-keyboard-layout) that the target actually uses. Click the field you want to type in.
2. Open **Keyboard** and select the keyboard with an arrow, or go to **Settings → Live Keyboard Translation → Live translation**. Cielo remembers your choice for this KVM.
3. Type with your usual keyboard. For example, if you compose `ñ` on a Mac and the Windows target uses Spanish ISO, Cielo sends the Spanish `ñ` key. Command+C becomes Ctrl+C, and Command+Left Arrow becomes Home. [Local clipboard shortcuts](clipboard.md#keyboard-toolbar-and-shortcuts) still work separately.

The typing bar shows what’s waiting. Each character disappears as Cielo sends it. You can keep typing while the KVM catches up. Enter, Tab and shortcuts wait their turn. Backspace removes the last pending character first. Once the bar is empty, Backspace goes to the remote computer. Wait for pending input to finish or cancel it before clicking another field.

If the selected layout can’t type a character, Cielo pauses there. Choose **Replace** and enter text the layout supports, **Skip** to omit the character, or **Cancel pending** to discard everything still waiting. Escape also cancels pending input. Cielo leaves anything already sent on the remote computer. If a connection or focus change interrupts typing, check the last character and the remote cursor before choosing **Resume**. Closing the session discards the queue.

In **Keyboard settings**, choose **Automatic**, **Always visible** or **Hidden except for alerts**. For private text, turn on **Hide text** before typing. It masks the local bar, including unsupported characters. Your keyboard’s suggestion strip and the remote screen have their own display settings.

Use **Direct keyboard** for BIOS controls, held keys or combinations that need exact key positions. Choose **Virtual keyboard** to tap individual keys in Cielo.

## Paste or copy text

Select the lightning bolt at the top right to open **Shortcuts**. Under **Local clipboard**, choose **Paste to remote** to type short clipboard text immediately or **Copy from screen** to freeze the video and select text in multiple languages. Both actions are also on the keyboard toolbar. **Remote copy** and **Remote paste** send the usual shortcuts to the remote computer and leave your local clipboard alone.

Recognition starts automatically and runs offline. On a physical keyboard, press Ctrl+left Alt+V or Ctrl+left Alt+C. On a Mac, use Command+Option+V or Command+Option+C.

Open **More → Type text** to preview a local draft, check unsupported characters and choose a typing speed. To copy from the remote computer, choose **More → Copy text from an area** and drag over the text in the frozen frame. Check recognition errors before copying. The [clipboard guide](clipboard.md) covers supported scripts, precise selection, cancellation and the alternative Comet firmware mode.

## Type symbols and use macOS Auto-Type

In **Remote computer**, choose the system and keyboard layout of the computer you’re controlling. For example, if you use a Mac to control a Windows PC with a Spanish keyboard, choose **Windows** and **ES**. Changing the app language leaves these settings alone.

- Tap `@` on the virtual keyboard to send it directly. The button is disabled when the layout has no `@` mapping. Choose **Characters** for the available punctuation, currency symbols and accented letters. Scroll or tap the arrows to see more. The panel stays open while you type. Tap **ABC** to return to letters.
- On a Mac running Cielo, first try KeePassXC Auto-Type with a dummy entry. Set the username to `aB7@.z` and the Auto-Type sequence to `{USERNAME}` only. Focus a blank text editor in the remote video and run Auto-Type. Check the exact text before using real data.
- If **Typing paused** appears, wait for Auto-Type to finish. Dismiss the message, clear any partial input on the remote computer and check the target layout. Some characters have no keystroke on the selected layout. A layout mismatch can also produce a different printable character without a warning.

<img src="special-characters.png" alt="Special characters and the ABC button in a simulated session" width="280">

## Align two pointers that stay apart

1. Select the target OS. If you control a Windows computer from a Mac, select **Windows**.
2. Open **Settings → Align pointer** and start calibration. Wait for the remote pointer to stop. Mark its tip inside the image, then repeat at the second position. Cielo keeps both clicks local.
3. Name the computer and save the profile. Check the center and all four corners of the screen. The calibration corrects position and scale on both axes for absolute input. Choose **No correction** to use the original coordinates again.
4. Cielo remembers the last calibration you used for each combination of KVM address, model, target OS and incoming video resolution. If two computers share those settings, save a profile for each one and switch by name. Linked LAN and Tailscale addresses share pointer profiles.

## Edit the monitor EDID

See [Cielo display profiles](display-profiles.md) for Mac scaling, experimental ultrawide timings and examples for each KVM.

Open **More → Video and display → Advanced settings → Monitor EDID** and save the current EDID. Under **Cielo presets**, choose **Match my display** or a specific resolution. The preview shows the estimated local display size, incoming video and proposed full-screen fit. Choose **Load into editor**, review the summary, then select **Apply custom profile** and confirm. You can also import a 128-byte or 256-byte binary file or edit the hexadecimal text.

Changing EDID can interrupt the HDMI signal. Keep a second way to reach the target. Cielo stores the previous profile locally when it can read and validate it.

## Customize the shortcut bar

Choose the target OS first. Select the pencil at the end of the bar or open **Settings** and choose the shortcuts for that OS. You can also edit shortcuts during offline practice in the Testing assistant.

- Drag a handle or use the up and down arrows. Cielo saves the order on this client for each target system.
- Select **×** to hide a shortcut. Add it back from the list below. Restoring the default bar keeps your custom shortcuts available.
- Choose **Create shortcut**, give it a name, select modifiers and a main key, then check the preview and save. Cielo supports up to 40 custom shortcuts per target system.
- To use a physical keyboard, select **Record keys** and press the combination. Escape cancels capture. The remote device receives no keystrokes during capture. Choose keys manually if the local system intercepts the combination.
- Select the pencil beside a custom shortcut to rename it, change its keys or delete it. Editing preserves its position, including when hidden. Deletion requires confirmation.

<p>
  <img src="shortcuts.png" alt="Shortcut editor with drag handles and up and down controls" width="300">
  <img src="shortcut-editor.png" alt="Creating a New window shortcut with Command and N" width="300">
</p>

## Capture video and run shortcuts

Open **More** to find both tools.

- **Screenshots and recording** saves a PNG image. If your client has a VP8 encoder, you can record silent WebM clips of up to 30 seconds and 12 MiB. The clip includes only the remote screen. Leaving the app during recording discards the clip.
- **Key sequences** combine up to 16 shortcuts from the target profile with a pause between steps. You can stop a sequence during playback.

## Virtual media and power

On Comet, upload files and attach the virtual drive to the target, or mount an ISO. To bring files back to your client, copy them to the virtual drive on the target. Eject the drive there first, disconnect it in Cielo, then save the files on your phone or computer.

On JetKVM, upload and mount disk or CD/DVD images. To resume an upload, select the exact same file. Drives may remain mounted after you close a connection.

Both KVMs can download an image from a URL in the USB menu. The KVM itself must be able to reach the URL. On Comet, wait for the download to finish and select a CD/DVD or read-only disk. JetKVM can also mount the image directly if the server supports HTTP range requests.

**Eject and disconnect all drives before changing USB peripherals.**

Wake-on-LAN depends on target support. ATX controls, the Fingerbot power button and DC power controls require the corresponding hardware. Power actions require confirmation. Resetting or cutting power can cause data loss.

See the [feature comparison and limitations](compatibility.md) for model-specific controls.

## Recover a session

Choose **Troubleshoot** after a failed connection or open it from Settings during a session. Start with the problem Cielo flags. You can retry a password on the device you’ve already verified. If its certificate has changed, check the device’s identity again before signing in.

When the network comes back, or if controls or video stop working, Cielo can try to reconnect twice while the session is visible. It uses your current login and waits for you to finish file transfers or confirm pending changes. If your login has expired, disconnect and sign in again.

Use **Reconnect now** to try again yourself. The camera and microphone stay off after Cielo reconnects.

If you need help, choose **Report without identifiers** and review the JSON before saving it. The report leaves out device names, addresses, credentials, screen content and raw logs. Never submit a settings backup as a report.

## Troubleshoot a connection

Open **Settings → Advanced settings → Diagnostics** to inspect the control channel, USB devices and video.

- No video from the target? Check HDMI first. On Comet, also check WebRTC FEC.
- Video works but input doesn’t? Check the USB data cable and USB settings.
- JetKVM peripheral missing? Check the USB configuration and available resources.

When [reporting a problem](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml), include the KVM model and firmware, client platform, target system and steps to reproduce the issue. Remove passwords, private addresses, cookies, session dumps and screenshots containing personal information.
