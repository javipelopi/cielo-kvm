# Network resilience and session endurance

Run these tests from the repository root with Python 3.10 or later, Playwright and Chromium. No physical KVM, LAN connection, credentials or Android SDK are required.

```sh
python3 -m pip install playwright
export CHROME_BIN="$(command -v google-chrome || command -v chromium)"
python3 tests/resilience.py
python3 tests/resilience.py --seconds 1800
```

Pull requests and release builds run the short test. Release builds add a 240-second run. Weekly and manual endurance tests run for 1,800 seconds.

## What the tests exercise

The test opens four browser windows in one profile, each connected to a different simulated KVM through Cielo’s normal connection form. Two use the Comet adapter and two use the JetKVM adapter. The test simulates the native bridge, device replies and WebRTC peers to keep traffic local. Cielo handles sign-in, signaling, input encoding, video playback, timers, reconnections, diagnostics and display rebuilds.

The test varies response times and briefly drops every fourth simulated video packet to check Cielo’s reported loss percentage. It also drops all Comet heartbeat replies long enough to trigger the actual control timeout. Other cases include short and sustained WebRTC outages, an unanswered JetKVM request and an abrupt Comet socket closure.

Each window receives a different key. The test inspects key and button packets at each adapter. It checks that Cielo releases an interrupted key, that old channels can’t disrupt a rebuilt session and that JetKVM yields to a newer console after a network change.

The short run rebuilds all four displays repeatedly. With `--seconds`, two windows stay connected while the other two rebuild every ten cycles. All four keep sending input and using Settings. At shutdown, each window must release its simulated connections and clear the app’s pending requests and media references.

## Interpreting a failure

Chromium runs garbage collection after three warmup rebuilds and at each later checkpoint. The test compares each window to its own baseline every minute and at the end. An increase of more than 6 MiB of JavaScript heap, 700 DOM nodes, 120 event listeners or one document fails the test. Separate checks count live sockets and peers.

If a window exceeds a limit, check which objects it’s holding on to. A slow leak may still pass these checks.

The fixture simulates packet delivery and WebRTC connection state at the app boundary. It does not measure real radio conditions, codec resilience, FEC recovery, native Android memory or physical KVM firmware. See [hardware testing](hardware-testing.md) for the live call and network change checks.
