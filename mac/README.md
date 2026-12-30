# Cielo KVM for desktop

Cielo KVM is an Electron client for GLKVM and JetKVM on macOS, Windows, and Linux. It shares its interface and WebRTC code with the Android app. Choose the Mac, Windows, Android, Linux, iPad, or BIOS profile to match the system you control.

See the [user guide](../docs/guide.md) for setup, the [compatibility guide](../docs/compatibility.md) for hardware and firmware requirements, and the [development guide](../DEVELOPMENT.md) for the rest of the project.

## Open the app

Extract the entire ZIP archive. On Windows and Linux, keep the executable in the extracted folder alongside the other files.

| Platform | Release archive | Open |
| --- | --- | --- |
| Mac with Apple silicon | `Cielo-KVM-0.8.3-final-macOS-arm64.zip` | `Cielo KVM.app` |
| Intel Mac | `Cielo-KVM-0.8.3-final-macOS-x64.zip` | `Cielo KVM.app` |
| Windows x64 | `Cielo-KVM-0.8.3-final-Windows-x64.zip` | `Cielo KVM.exe` |
| Linux x64 | `Cielo-KVM-0.8.3-final-Linux-x64.zip` | `cielo-kvm` |

The Mac builds have ad hoc signatures and lack Apple notarization. The Windows build carries no project signing certificate. If your system blocks the app, you can [run it from source](#development-and-testing) in a development environment. Linux requires Electron’s desktop libraries and support for its process sandbox.

## Connect to a KVM

1. To try right-clicking, typing, and shortcuts offline, select the button with the pointer icon below the connection form.
2. Enter the KVM’s hostname or private IP address, including the port if needed, or choose a saved device. Automatic detection checks only that address. Open **Connection** to override the model or network group. Use **Remote computer** for the target OS and keyboard layout.
3. For HTTPS connections, verify the certificate’s SHA-256 fingerprint through a trusted channel before accepting it. Cielo blocks unexpected certificate changes. If you deliberately renewed the certificate, open the saved device list beside the address field, edit the device, choose the option to forget it, and verify the new fingerprint when reconnecting.
4. If your JetKVM lacks HTTPS, use a trusted network, enter the full address beginning with `http://`, and confirm the warning. HTTP sends your password, session cookie, and commands without transport encryption. A host with a saved HTTPS fingerprint requires HTTPS.
5. Confirm the model and address, enter the local password if required, then choose **Sign in**. You can change the remote OS and keyboard later by selecting the session title.
6. If your KVM supports them, enable the camera and microphone from the session toolbar. Minimizing the window stops capture. On macOS, review access under **System Settings → Privacy & Security → Camera** and **Microphone**.

## Open another KVM

Choose **Window → New session** or open the sessions menu on the connection screen. During a session, the same action is available in Settings. Connect to another KVM in the new window. Each window has its own live connection, video, keyboard and pointer state, file transfers and optional agent access. The title shows the host. Arrange the windows side by side or on separate monitors. Closing one leaves the others connected.

The saved KVM list, preferences and trusted fingerprints share the local desktop profile. A window releases held keys and buttons when it loses focus. Minimizing the window also stops its camera, microphone and temporary MCP access. Switching focus alone leaves your call running.

For an optional local AI client, see [agent access and the MCP tools](../docs/agents.md). Access starts off and requires an active HTTPS session. You can authorize viewing for 15 minutes and approve individual input requests.

## Use the remote desktop

The pointer follows the displayed video as you resize the window. Right-clicks, scrolling, and dragging go to the remote system. Pinch on the trackpad to zoom around the pointer. Hold the middle mouse button and drag to pan a magnified image. To reset zoom, select the fit button immediately to the left of the full-screen button. Press **Esc** to leave full screen. If the local operating system intercepts a key combination, send it from the shortcut bar.

The web console opens the connected KVM’s address in your default browser. Sign in separately in the browser. Virtual USB uses your system’s file picker. When you provide an image URL, the KVM downloads the file directly. Check that you trust the source and that the KVM can reach it. When downloading a file from GLKVM, choose a new filename.

Use the system save dialog to export PNG screenshots, WebM recordings, and binary EDID profiles. Each export can be up to 12 MiB.

## Development and testing

Install Rust stable through rustup and Node.js 22 or later with npm. Network tests use OpenSSL to generate temporary certificates. From the `mac/` directory, compile the shared client, install dependencies, run the tests and launch the app.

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

On macOS, you can build all four targets in one invocation.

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

Edit the sources under `desktop/` at the repository root. TypeScript emits `.cjs` files for the Electron main process and preload and `.js` files for renderer scripts. The WebView and Electron use the same compiled Rust module.

- `main.cts` serves local assets from the internal `cielo.invalid` origin, routes messages by the sending window and main frame, and manages native dialogs.
- `agents.cts` runs an optional per-window MCP endpoint on loopback. `agents.ts` captures only the incoming video and maps approved tools to physical input.
- `preload.cts` exposes a small set of operations through an isolated context.
- `desktop.ts` maps mouse and trackpad events to HID coordinates. Shared code handles keyboard input and shortcuts.
- `net.cts` restricts HTTP and WebSocket connections to private IPv4 addresses, the Tailscale address range, and IPv6 unique local addresses. It keeps the selected IP address for the session and checks the server certificate fingerprint before sending credentials over HTTPS. Session cookies stay in memory. The local profile stores fingerprints and preferences.
- The shared interface manages media streams and data channels. Available features depend on KVM hardware and firmware.
