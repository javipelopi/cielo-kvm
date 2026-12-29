/*
 * Cielo • GLKVM input transport. Public protocol definition at
 * https://github.com/gl-inet/glkvm/tree/main/kvmd/apps/kvmd (server.py,
 * api/hid.py). Neither credentials nor typed text are persisted here.
 */
(function (host) {
  "use strict";
  const tr = globalThis.tr || (text => text);
  const buttons = new Set(["left", "right", "middle", "up", "down"]);
  const bounded = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(n)));
  const ping = new Uint8Array([0]);
  const legacyPing = JSON.stringify({ event_type: "ping", event: {} });
  const now = () => performance.now();

  function createSocket(path) {
    if (host.CieloSocket) return new host.CieloSocket(path);
    // Only allow a browser fallback when this asset is actually hosted
    // alongside a trusted HTTPS console.
    if (location.protocol !== "https:" || location.hostname === "cielo.invalid")
      throw new Error(tr("El canal de control del KVM no está disponible."));
    return new WebSocket("wss://" + location.host + path);
  }

  function switchFrame(op, name, down) {
    const bytes = new Uint8Array(2 + name.length);
    bytes[0] = op;
    bytes[1] = down ? 1 : 0;
    for (let i = 0; i < name.length; i++) bytes[2 + i] = name.charCodeAt(i);
    return bytes;
  }

  function startHID(stream = false) {
    if (host.CieloHID && typeof host.CieloHID.stop === "function") host.CieloHID.stop();
    const path = "/api/ws?stream=" + (stream ? "1" : "0");
    const heldKeys = new Set(),
      heldButtons = new Set();
    let channel = null,
      state = "connecting",
      mode = "binary";
    let heartbeat = null,
      deadline = null,
      reconnect = null,
      failures = 0,
      lastPong = 0;
    let waitingMove = null,
      frame = null;

    function cancelMove() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = waitingMove = null;
    }

    function teardown() {
      clearInterval(heartbeat);
      clearTimeout(deadline);
      clearTimeout(reconnect);
      cancelMove();
      heldKeys.clear();
      heldButtons.clear();
      const retiring = channel;
      channel = null;
      if (retiring) {
        retiring.onopen = retiring.onmessage = retiring.onerror = retiring.onclose = null;
        try {
          retiring.close();
        } catch (_) {
          /* Already disconnected. */
        }
      }
    }

    // Never replay inputs across sessions. KVMD itself clears events on
    // connection close/open, including after a network outage.
    function lost() {
      if (state === "closed" || state === "offline") return;
      state = "offline";
      teardown();
      const delay = Math.min(10000, 500 * Math.pow(2, Math.min(5, failures++)));
      reconnect = setTimeout(connect, delay);
      if (typeof api.onReset === "function") api.onReset();
    }

    function transmit(data) {
      if (state !== "ready" || !channel || channel.readyState !== 1) return false;
      try {
        // Drop a stalled connection rather than replaying stale clicks later.
        if (channel.bufferedAmount > 32768) {
          lost();
          return false;
        }
        channel.send(data);
        return true;
      } catch (_) {
        lost();
        return false;
      }
    }

    function receive(data) {
      if (typeof data === "string") {
        let msg;
        try {
          msg = JSON.parse(data);
        } catch (_) {
          return;
        }
        if (!msg || typeof msg.event_type !== "string") return;
        if (msg.event_type === "pong") {
          mode = "json";
          lastPong = now();
          failures = 0;
        } else if (typeof api.onEvent === "function") {
          api.onEvent(msg.event_type, msg.event);
        }
      } else if (data && (ArrayBuffer.isView(data) || data instanceof ArrayBuffer)) {
        const bytes = ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : new Uint8Array(data);
        if (bytes[0] === 255) {
          mode = "binary";
          lastPong = now();
          failures = 0;
        }
      }
    }

    function tick() {
      const age = now() - lastPong;
      if (age > 15000) {
        lost();
        return;
      }
      // Earlier KVMD revisions only answer JSON ping. Do not send an action
      // twice when discovering which transport is available.
      transmit(mode === "json" || age > 3500 ? legacyPing : ping);
    }

    function connect() {
      if (state === "closed") return;
      state = "connecting";
      try {
        const socket = (channel = createSocket(path));
        socket.binaryType = "arraybuffer";
        deadline = setTimeout(lost, 10000);
        socket.onopen = () => {
          if (socket !== channel || state !== "connecting") return;
          clearTimeout(deadline);
          state = "ready";
          lastPong = now();
          heartbeat = setInterval(tick, 1000);
          tick();
        };
        socket.onmessage = (e) => {
          if (socket === channel) receive(e.data);
        };
        socket.onerror = socket.onclose = () => {
          if (socket === channel) lost();
        };
      } catch (_) {
        lost();
      }
    }

    function legacy(type, event) {
      return transmit(JSON.stringify({ event_type: type, event: event }));
    }

    function flush() {
      if (!waitingMove) return;
      const { x, y } = waitingMove;
      cancelMove();
      if (mode === "json") return legacy("mouse_move", { to: { x, y } });
      const packet = new Uint8Array(5);
      const view = new DataView(packet.buffer);
      packet[0] = 3;
      view.setInt16(1, x, false);
      view.setInt16(3, y, false);
      return transmit(packet);
    }

    function move(x, y) {
      if (state !== "ready" || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      waitingMove = { x: bounded(x, -32768, 32767), y: bounded(y, -32768, 32767) };
      api.onActivity?.("absolute",waitingMove.x,waitingMove.y);
      if (frame === null) frame = requestAnimationFrame(flush);
      return true;
    }

    function change(isKey, name, down) {
      const held = isKey ? heldKeys : heldButtons;
      if (
        state !== "ready" ||
        typeof name !== "string" ||
        !(isKey ? /^[a-zA-Z][a-zA-Z0-9]{0,31}$/.test(name) : buttons.has(name))
      )
        return false;
      api.onActivity?.();
      const pressed = !!down;
      if (held.has(name) === pressed) return true;
      flush(); // Move before click. Send the final drag position before release.
      const ok =
        mode === "binary"
          ? transmit(switchFrame(isKey ? 1 : 2, name, pressed))
          : legacy(isKey ? "key" : "mouse_button", { [isKey ? "key" : "button"]: name, state: pressed });
      if (ok) {
        if (pressed) held.add(name);
        else held.delete(name);
      }
      return ok;
    }

    function relative(dx, dy) {
      if (state !== "ready" || !Number.isFinite(dx) || !Number.isFinite(dy)) return false;
      api.onActivity?.("relative");
      dx = bounded(dx, -2048, 2048);
      dy = bounded(dy, -2048, 2048);
      flush();
      const count = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 127);
      for (let i = count; i > 0; i--) {
        const x = Math.round(dx / i), y = Math.round(dy / i);
        if (!(mode === "json" ? legacy("mouse_relative", { delta: { x, y } })
             : transmit(new Uint8Array([4, 0, x & 255, y & 255])))) return false;
        dx -= x;
        dy -= y;
      }
      return true;
    }

    function wheel(x, y) {
      if (state !== "ready" || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      x = bounded(x, -127, 127);
      y = bounded(y, -127, 127);
      if (!x && !y) return false;
      api.onActivity?.();
      flush();
      return mode === "json"
        ? legacy("mouse_wheel", { delta: { x, y } })
        : transmit(new Uint8Array([5, 0, x & 255, y & 255]));
    }

    function releaseAll() {
      flush();
      for (const name of Array.from(heldButtons).reverse()) change(false, name, false);
      for (const name of Array.from(heldKeys).reverse()) change(true, name, false);
      heldButtons.clear();
      heldKeys.clear();
      if (typeof api.onReset === "function") api.onReset();
    }

    function visibility() {
      if (document.hidden) releaseAll();
    }

    function stop() {
      if (state === "closed") return;
      releaseAll();
      state = "closed";
      teardown();
      host.removeEventListener("blur", releaseAll);
      host.removeEventListener("pagehide", stop);
      document.removeEventListener("visibilitychange", visibility);
    }

    const api = {
      flush,
      idle: () => !heldKeys.size && !heldButtons.size && !waitingMove,
      move,
      relative,
      wheel,
      key: (code, down) => change(true, code, down),
      button: (name, down) => change(false, name, down),
      releaseAll,
      stop,
      status: () => state,
      onEvent: null,
      onReset: null,
    };
    host.CieloHID = api;
    host.addEventListener("blur", releaseAll);
    host.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", visibility);
    connect();
    return api;
  }

  host.startHID = startHID;
})(window);
