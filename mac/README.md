# Cielo KVM for desktop

Use Cielo KVM on macOS, Windows or Linux to control a computer through GLKVM or JetKVM. Choose the profile for the system on the other end, even if it differs from yours. Cielo has profiles for Mac, Windows, Android, Linux, iPad and BIOS. The desktop app runs in Electron and shares its interface and WebRTC code with Android.

See the [user guide](../docs/guide.md) for setup, the [compatibility guide](../docs/compatibility.md) for hardware and firmware requirements, and the [development guide](../DEVELOPMENT.md) for the rest of the project.

## Open the app

Extract the entire ZIP archive. On Windows and Linux, keep the executable in the extracted folder alongside the other files.

| Platform | Release archive | Open |
| --- | --- | --- |
| Mac with Apple silicon | `Cielo-KVM-0.14.1-macOS-arm64.zip` | `Cielo KVM.app` |
| Intel Mac | `Cielo-KVM-0.14.1-macOS-x64.zip` | `Cielo KVM.app` |
| Windows x64 | `Cielo-KVM-0.14.1-Windows-x64.zip` | `Cielo KVM.exe` |
| Linux x64 | `Cielo-KVM-0.14.1-Linux-x64.zip` | `cielo-kvm` |

Apple hasn’t notarized the ad hoc signed Mac builds. The Windows build has no project signing certificate. If your system blocks the app, you can [run it from source](#development-and-testing) in a development environment. On Linux, you’ll need Electron’s desktop libraries and support for its process sandbox.

## Update the app

**If you have 0.13.0 or earlier, install 0.14.1 manually.** Versions 0.10.0 through 0.13.0 can find a new release but reject its signature. The fix runs in the app that downloads the update, so it takes effect after this installation.

1. Download the ZIP for your system and processor from [GitHub Releases](https://github.com/javipelopi/cielo-kvm/releases/latest). Extract it in a separate folder.
2. Finish any transfers, save your work and quit Cielo. Move the old app or folder somewhere safe.
3. Put the extracted `Cielo KVM.app` (macOS) or the entire `Cielo KVM` folder (Windows and Linux) in its place. Open it and check the installed version in **Cielo updates**. Your devices and settings stay in your user profile.

For subsequent updates, open the sliders on the connection screen and select **Cielo updates → Check for updates → Update and restart**. Keep the default app folder name and put the app in a writable location. Cielo closes all windows, replaces the app and reopens it. A hidden folder next to the app keeps the original installation and any locally modified copies as backups.

## Connect to a KVM

1. To practice right-clicking, typing or sending shortcuts offline, click the sliders at the top of the connection screen. Open **Testing assistant**, pick a check and click **Try now**.
2. Enter the KVM’s hostname or private IP address, including the port if needed, or choose a saved device. Cielo checks only that address. Open **Connection** to change the model or network group. In **Remote computer**, choose the OS and keyboard layout of the device you’re controlling.
3. For HTTPS, verify the certificate’s SHA-256 fingerprint through a trusted channel before accepting it. Cielo blocks unexpected certificate changes. If you deliberately renewed the certificate, open **My KVMs** beside the address field. Use the device’s edit menu to forget it, then reconnect and verify the new fingerprint.
4. If your JetKVM lacks HTTPS, use a trusted network, enter the full address beginning with `http://`, and confirm the warning. HTTP sends your password, session cookie, and commands without transport encryption. A host with a saved HTTPS fingerprint requires HTTPS.
5. Confirm the model and address, enter the local password if required, then choose **Sign in**. You can change the remote OS and keyboard later by selecting the session title.
6. If your KVM supports them, enable the camera and microphone from the session toolbar. Minimizing the window stops capture. On macOS, review access under **System Settings → Privacy & Security → Camera** and **Microphone**.

## Open another KVM

Choose **Window → New session** or open the sessions menu on the connection screen. During a session, you can also start another one from Settings. Connect to a different KVM in the new window. Put the windows side by side or on separate monitors. Check the host in the title before you type.

Each window has its own connection, video, keyboard and pointer state, file transfers and optional agent access. Closing one leaves the others connected.

All windows share the saved KVM list, preferences and trusted fingerprints in your desktop profile. Switching windows releases held keys and buttons but keeps your call running. Minimizing a window stops its camera, microphone, audio playback and temporary MCP access. On macOS, hiding Cielo stops all four in every window.

Use the arrows beside **Audio**, **Mic** and **Camera** to select devices without switching the channels on. Pair Bluetooth headsets with the computer running Cielo. Choose the speaker and microphone separately in each window. If the other person can’t hear you, [test the audio in both directions](../docs/guide.md#test-the-audio-in-both-directions).

If you use a local AI client, see [agent access and the MCP tools](../docs/agents.md). Access is off by default and requires an active HTTPS session. You can allow viewing for 15 minutes and review each input request before approving it.

## Use the remote desktop

Cielo keeps the pointer aligned with the video as you resize the window. Right-clicks, scrolling and dragging go to the remote system.

- Pinch on the trackpad to zoom around the pointer. Hold the middle mouse button and drag to pan while zoomed in.
- To reset zoom, click the fit button just left of the full-screen button. Press **Esc** to leave full screen.
- If your local OS intercepts a key combination, send it from the shortcut bar.

**More → Local console** opens the KVM in your default browser. Sign in separately there.

Virtual USB uses your system’s file picker. If you enter an image URL, the KVM downloads the file directly. Make sure you trust the source and the KVM can reach it. When downloading a file from GLKVM, choose a new filename.

Use the system save dialog to export PNG screenshots, WebM recordings, and binary EDID profiles. Each export can be up to 12 MiB.

## Development and testing

To build distribution archives, install Go 1.24 or later. The standalone helper uses only the Go standard library. Run `(cd updater && go test ./...)` from the repository root to exercise staging, relaunch and rollback. The packaging script also checks the actual release archives with this helper.

Install Rust stable through rustup and Node.js 24 LTS (24.15.0 or later in that series) with npm. See `package.json` for other supported Node.js versions. Network tests use OpenSSL to generate temporary certificates. From the `mac/` directory, compile the shared client, install dependencies, run the tests and launch the app.

```sh
bash ../tools/compile.sh
npm ci --ignore-scripts
npm test
npm exec --yes --package=electron@45.8.2 -- electron .
```

The optional interface test runs Electron with a temporary profile. On Linux it uses simulated audio and video. If you already have the official Electron executable, you can pass `tests/desktop.cjs` to it directly.

```sh
npm exec --yes --package=electron@45.8.2 -- electron tests/desktop.cjs
```

## Release builds

GitHub Actions builds the release archives. Each job installs the dependencies pinned in `package-lock.json`, runs the tests, and names the archives using the version in `package.json`. The workflow runs these commands from the repository root in separate jobs.

```sh
bash mac/release.sh Linux-x64 Windows-x64
bash mac/release.sh macOS-arm64 macOS-x64
```

The macOS job uses the `RCODESIGN` environment variable to locate the `rcodesign` executable on Linux. On a Mac, the script uses the system `codesign` tool by default. It checks the target architecture, signs nested components first, and verifies the finished bundle.

### Test the packaging process locally

Install Python 3.10 or later, `zip`, and `unzip`. Run the following commands from `mac/` after installing the npm dependencies. The packaging script pins the Electron version and SHA-256 checksums. Use `--cache` to set a directory for reusing verified Electron archives.

On macOS, you can build all four targets at once.

```sh
python3 package.py macOS-arm64 macOS-x64 Windows-x64 Linux-x64
```

On Linux, install apple-codesign and supply the path to `rcodesign` for the Mac targets.

```sh
python3 package.py --rcodesign "$(command -v rcodesign)" macOS-arm64 macOS-x64
python3 package.py Windows-x64 Linux-x64
```

The Linux signing check inspects signature metadata. For full validation, verify the signature with Apple’s tools and test the app on a Mac.

The script writes archives to `mac/dist/`. Each contains the desktop client, shared resources from `app/src/main/assets/`, third-party license notices, the `ws` module, and the Electron runtime.

## Architecture

Edit the sources in `desktop/` at the repository root. TypeScript generates `.cjs` files for Electron’s main process and preload script, and `.js` files for the renderer. Android WebView and Electron load the same compiled Rust module.

- `main.cts` serves local assets from the internal `cielo.invalid` origin, routes messages by the sending window and main frame, and manages native dialogs.
- `agents.cts` runs an optional per-window MCP endpoint on loopback. `agents.ts` captures only the incoming video and maps approved tools to physical input.
- `preload.cts` exposes a small set of operations through an isolated context.
- `desktop.ts` maps mouse and trackpad events to HID coordinates. Shared code handles keyboard input and shortcuts.
- `net.cts` restricts HTTP and WebSocket connections to private IPv4 addresses, the Tailscale address range, and IPv6 unique local addresses. It keeps the selected IP address for the session and checks the server certificate fingerprint before sending credentials over HTTPS. Session cookies stay in memory. The local profile stores fingerprints and preferences.
- The shared interface manages media streams and data channels. Available features depend on KVM hardware and firmware.
