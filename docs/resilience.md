# Network resilience and session endurance

Run these tests from the repository root with Python 3.10 or later, Playwright and Chromium. No physical KVM, LAN connection, credentials or Android SDK are required.

```sh
python3 -m pip install playwright
export CHROME_BIN="$(command -v google-chrome || command -v chromium)"
python3 tests/resilience.py
python3 tests/resilience.py --seconds 1800
```

The short test runs for pull requests and release builds. Release builds also run the 240-second soak. The weekly and manual endurance runs use 1,800 seconds.

## What the tests exercise

Four concurrent browser windows use one profile with separate local test devices. Two run the Comet adapter and two run the JetKVM adapter. Each connects through the app's normal connection form. A simulated native bridge, device replies and WebRTC peers keep all activity local. The actual app handles sign-in, signaling messages, input encoding, video playback, timers, reconnections, diagnostics and display rebuilds.

The fixture delivers responses with varying delay. It discards every fourth synthetic video packet for a short burst and checks the loss percentage reported by Cielo. A second experiment drops all Comet heartbeat replies through the real control timeout. Other windows exercise short and sustained WebRTC outages, loss of an outstanding JetKVM request and abrupt Comet socket closure. Each window receives a distinct key. The test checks the key and button packets reaching each adapter, verifies an interrupted key is released and checks that old channels cannot disrupt a rebuilt session. It also checks that JetKVM yields to a newer console after a network change.

The short run rebuilds all four displays repeatedly. With `--seconds`, two windows hold their connections while the other two rebuild every ten cycles. All four continue sending input and exercising Settings. At shutdown each window must release its simulated transports and clear the app's pending requests and media references.

## Interpreting a failure

Chromium performs garbage collection after three warmup rebuilds and at each subsequent checkpoint. Each window is compared against its own warm baseline every minute and at the end. The test fails above 6 MiB of additional JavaScript heap, 700 additional DOM nodes, 120 additional event listeners or one additional document. Live socket and peer counts are checked independently. A reported growth limit is a signal to inspect retained objects. Passing these limits cannot rule out a slow leak.

The fixture simulates packet delivery and WebRTC connection state at the app boundary. It does not measure real radio conditions, codec resilience, FEC recovery, native Android memory or physical KVM firmware. See [hardware testing](hardware-testing.md) for the live call and network change checks.
