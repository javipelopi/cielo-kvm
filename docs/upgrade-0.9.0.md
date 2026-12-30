# Checking the 0.9.0 rewrite against 0.8.3 Final

The comparison uses the executable files at [2676b45](https://github.com/javipelopi/cielo-kvm/commit/2676b453241849d7e42a14ccfc0d7b6a71a861f0). The candidate is the output of the normal TypeScript and Rust build. The checks load both applications in independent environments and use synthetic data. The release notes and feature matrix provide no test inputs.

## Reproduce the comparison

Use the [build prerequisites](../DEVELOPMENT.md#build-the-shared-client) and a checkout containing the baseline commit. Run from the 0.9.0 repository root.

```sh
bash tools/compile.sh
base="$(mktemp -d)"
git archive 2676b453241849d7e42a14ccfc0d7b6a71a861f0 | tar -x -C "$base"
node tests/upgrade.cjs "$base"
node tests/upgrade-input.cjs "$base"
npm install --prefix "$base/test-ui" --ignore-scripts --no-audit --no-fund jsdom@27.4.0
NODE_PATH="$base/test-ui/node_modules" node tests/upgrade-ui.cjs "$base"
```

The migration PR checks out the same commit separately in GitHub Actions. It also runs shared desktop regression cases against the earlier Electron code. On a fresh API 34 emulator it installs the original APK, saves a synthetic device, layout, shortcut and calibration, and installs the candidate over it with the same disposable test identity. API 36 exercises a clean install. See [emulator tests](emulator.md).

## What each check establishes

| Area | Evidence | Limit |
| --- | --- | --- |
| Commands | `upgrade.cjs` parses both clients and compares 21 Comet actions, 47 JetKVM RPC names used in calls, all 62 allowed RPC names, host operations and six drive actions. | Matching names alone cannot establish firmware support. |
| Input | `upgrade-input.cjs` resolves 194 layouts for six target profiles. It compares 271,581 character plans, 105 preset shortcuts, key transitions, wheel events, moves, drag and paste. It captures 2,477,303 GL and JetKVM reports across binary and JSON transports. | Simulated sockets capture the reports before a target OS interprets them. |
| Display | The tests compare 21 Comet EDIDs and the 13 available to JetKVM, binary and text imports, every single-byte corruption, 262,144 calibrated points, rotations and schedule boundaries. A separate workflow runs edid-decode. | A physical HDMI source and monitor can negotiate differently. |
| Settings and UI | `upgrade-ui.cjs` compares 263 steps for each of four platform configurations and four languages. It checks the page structure, forms, focus, host calls, backups, restart, practice and simulated provider sessions. It normalizes release strings and JSON property order. | These are 4,208 DOM and state checkpoints in JSDOM. The separate browser screenshot suite checks visual rendering. |
| Media | The tests compare 12 camera configurations and 42 local offer and answer rewrites, including descriptions larger than one WebAssembly page. Browser suites cover synthetic video, microphone changes, rotation, reconnects and permission denial. | A local peer cannot verify KVM firmware, actual audio quality or camera orientation on a specific phone. |
| Desktop | The same IPC tests exercise login, both sign-in steps, all Comet tools, USB actions, oversized exports, permissions and shortcut handling. Packaging checks inspect Windows x64, Linux x64 and both Mac archives. | Packaging does not launch the app on every OS. |
| Android | The migration test compares all nine Java sources, the manifest apart from version fields and the pinned certificate fingerprint. Instrumentation checks startup, display geometry, physical key dispatch, rotation and exit. | The test signer is temporary. Real biometric sensors, S Pen and DeX still need hardware. |

## Differences to keep in mind

- The Android platform and trusted network layer remain in Java. The shared client uses Rust and TypeScript, and the Electron host uses TypeScript. A working WebAssembly implementation is now required.
- The Testing assistant keeps the previous report in storage and starts a fresh checklist when the application version changes. This follows the existing release scoping.
- The client rejects malformed inputs and ignores late replies from closed channels. Local SDP processing leaves disabled media sections alone and uses UTF-8 for signaling. Tests compare ordinary successful flows separately from these stricter cases.
- Live LAN and Tailscale sessions, device-specific USB and video behavior, physical keyboard layouts, and the real release signing identity require separate checks. Follow the [hardware test plan](hardware-testing.md) before broad deployment.
