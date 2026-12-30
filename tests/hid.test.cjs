// node --test tests/hid.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function rig() {
  const sockets = [], timers = new Map();
  let time = 0, seq = 0;
  function schedule(fn, ms, repeat) {
    timers.set(++seq, {fn, at: time + ms, repeat});
    return seq;
  }
  function advance(ms) {
    const end = time + ms;
    while (timers.size) {
      const [id, task] = Array.from(timers).sort((a, b) => a[1].at - b[1].at)[0];
      if (task.at > end) break;
      time = task.at;
      if (task.repeat) task.at += task.repeat;
      else timers.delete(id);
      task.fn();
    }
    time = end;
  }
  class MockSocket {
    constructor(url) {
      this.url = url;
      this.sent = [];
      this.readyState = 0;
      sockets.push(this);
    }
    open() { this.readyState = 1; this.onopen?.(); }
    receive(data) { this.onmessage?.({data}); }
    close() { this.readyState = 3; this.onclose?.(); }
    send(data) {
      assert.equal(this.readyState, 1);
      this.sent.push(typeof data === 'string' ? JSON.parse(data) : Array.from(data));
    }
  }
  const window = new EventTarget(), document = new EventTarget();
  window.CieloSocket = MockSocket;
  const context = vm.createContext({
    window, document, performance: {now: () => time}, ArrayBuffer, Uint8Array, DataView,
    setInterval: (fn, ms) => schedule(fn, ms, ms), clearInterval: id => timers.delete(id),
    setTimeout: (fn, ms) => schedule(fn, ms, 0), clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => schedule(fn, 16, 0), cancelAnimationFrame: id => timers.delete(id)
  });
  for (const name of ['core', 'input', 'hid', 'keys']) {
    const filename = path.resolve(__dirname, '../app/src/main/assets/' + name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf-8'), context, {filename});
  }
  assert.equal(sockets.length, 0, 'no connection before login');
  const hid = window.startHID(true);
  const keys = new window.Keys(hid);
  return {window, document, sockets, socket: sockets[0], hid, keys, timers, advance};
}
const key = (code, state) => [1, Number(state), ...Buffer.from(code)];
const btn = (name, state) => [2, Number(state), ...Buffer.from(name)];

test('handshake, route, events and binary heartbeat', () => {
  const {hid, socket, advance} = rig();
  assert.equal(socket.url, '/api/ws?stream=1');
  assert.equal(hid.status(), 'connecting');
  assert.equal(hid.key('KeyA', true), false);
  socket.open();
  assert.equal(hid.status(), 'ready');
  assert.deepEqual(socket.sent, [[0]]);
  const received = [];
  hid.onEvent = (type, data) => received.push([type, data.online]);
  socket.receive('bad json');
  socket.receive('{"event_type":"msd","event":{"online":true}}');
  assert.deepEqual(received, [['msd', true]]);
  for (let i = 0; i < 20; i++) {
    advance(1000);
    socket.receive(new Uint8Array([255]).buffer);
  }
  assert.equal(hid.status(), 'ready');
  assert.deepEqual(socket.sent.at(-1), [0]);
});

test('coalesced moves and ordering before clicks and drag release', () => {
  const {hid, socket, advance} = rig();
  socket.open();
  hid.move(0, 0);
  hid.move(99999, -99999);
  hid.button('right', true);
  hid.button('right', true);
  hid.move(-1, 258);
  hid.button('right', false);
  hid.wheel(-128, 140);
  hid.wheel(0, 1);
  advance(34);
  assert.deepEqual(socket.sent.slice(1), [
    [3, 127, 255, 128, 0], btn('right', true), [3, 255, 255, 1, 2], btn('right', false),
    [5, 0, 129, 127], [5, 0, 0, 1]
  ]);
  assert.equal(hid.button('bad', true), false);
  assert.equal(hid.key('bad key', true), false);
  assert.equal(hid.move(NaN, 1), false);
  assert.equal(hid.wheel(0, Infinity), false);
  hid.move(256, -257);
  advance(16);
  assert.deepEqual(socket.sent.at(-1), [3, 1, 0, 254, 255]);
});

test('JSON fallback receives single actions', () => {
  const {hid, socket, advance} = rig();
  socket.open();
  advance(4000);
  assert.equal(socket.sent.at(-1).event_type, 'ping');
  socket.receive('{"event_type":"pong","event":{}}');
  hid.key('KeyM', true);
  hid.move(42, 100);
  hid.button('middle', true);
  hid.wheel(0, 1);
  hid.releaseAll();
  assert.deepEqual(socket.sent.slice(-6), [
    {event_type:'key', event: {key:'KeyM', state:true}},
    {event_type:'mouse_move', event: {to:{x:42,y:100}}},
    {event_type:'mouse_button', event:{button:'middle', state:true}},
    {event_type:'mouse_wheel', event:{delta:{x:0,y:1}}},
    {event_type:'mouse_button', event:{button:'middle', state:false}},
    {event_type:'key', event:{key:'KeyM', state:false}}
  ]);
});

test('timeout, backoff, stale event immunity and clean handover', () => {
  const {window, hid, socket, sockets, advance, timers, keys} = rig();
  const staleOpen = socket.onopen;
  advance(10000);
  assert.equal(hid.status(), 'offline');
  advance(500);
  assert.equal(sockets.length, 2);
  staleOpen();
  assert.equal(hid.status(), 'connecting');
  sockets[1].open();
  keys.tap('MetaLeft');
  assert.equal(keys.active('MetaLeft'), true);
  const staleClose = sockets[1].onclose;
  sockets[1].close();
  assert.equal(keys.active('MetaLeft'), false);
  advance(1000);
  sockets[2].open();
  staleClose();
  assert.deepEqual(sockets[2].sent, [[0]]);
  advance(16000);
  assert.equal(hid.status(), 'offline');
  const next = window.startHID();
  assert.equal(hid.status(), 'closed');
  assert.equal(sockets.at(-1).url, '/api/ws?stream=0');
  next.stop();
  next.stop();
  assert.equal(timers.size, 0);
  advance(60000);
  assert.equal(sockets.length, 4);
});

test('focus loss, disconnect and page close clear pressed keys and buttons', () => {
  const {window, document, hid, socket, keys, timers} = rig();
  socket.open();
  keys.physical('ControlLeft', true);
  hid.button('left', true);
  window.dispatchEvent(new Event('blur'));
  assert.equal(keys.active('ControlLeft'), false);
  assert.deepEqual(socket.sent.slice(-2), [btn('left', false), key('ControlLeft', false)]);
  keys.tap('ShiftLeft');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(keys.active('ShiftLeft'), false);
  assert.deepEqual(socket.sent.at(-1), key('ShiftLeft', false));
  keys.tap('MetaLeft');
  window.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(socket.sent.at(-1), key('MetaLeft', false));
  assert.equal(timers.size, 0);
  assert.equal(hid.status(), 'closed');
  assert.equal(socket.readyState, 3);
});

test('macOS shortcuts preserve physical modifiers and one-shot latches', () => {
  const {socket, keys} = rig();
  socket.open();
  keys.physical('MetaLeft', true);
  keys.combo(['MetaLeft','ShiftLeft','Digit4']);
  assert.equal(keys.active('MetaLeft'), true);
  keys.physical('MetaLeft', false);
  assert.deepEqual(socket.sent.slice(1), [
    key('MetaLeft', true), key('ShiftLeft', true), key('Digit4', true),
    key('Digit4', false), key('ShiftLeft', false), key('MetaLeft', false)
  ]);
  keys.tap('MetaLeft');
  keys.tap('KeyC');
  assert.deepEqual(socket.sent.slice(-4), [
    key('MetaLeft', true), key('KeyC', true), key('KeyC', false), key('MetaLeft', false)
  ]);
  keys.tap('ShiftLeft');
  keys.physical('ShiftLeft',true);
  keys.tap('KeyX');
  assert.equal(keys.active('ShiftLeft'), true);
  keys.physical('ShiftLeft',false);
  assert.equal(keys.active('ShiftLeft'), false);
});

test('Spanish ISO, Swiss German and US keyboard positions and symbols', () => {
  const {socket, keys} = rig();
  socket.open();
  const label = (lang, code) => keys.layout(lang).flat().find(k=>k[0]===code)[1];
  for (const lang of ['ES','CH','US']) {
    assert.equal(keys.layout(lang).length,5);
    const codes = keys.layout(lang).flat().map(k=>k[0]);
    assert.equal(codes.length, new Set(codes).size);
    assert.equal(label(lang,'ArrowLeft'),'←');
  }
  assert.equal(label('ES','Semicolon'),'ñ');
  assert.equal(label('CH','KeyY'),'z');
  assert.equal(label('CH','KeyZ'),'y');
  assert.equal(label('US','KeyY'),'y');
  keys.tap('ShiftLeft');
  assert.equal(label('ES','Semicolon'),'Ñ');
  assert.equal(label('CH','BracketLeft'),'è');
  assert.equal(label('US','Digit2'),'@');
  keys.tap('ShiftLeft');
  keys.tap('AltLeft');
  assert.equal(label('ES','Digit2'),'@');
  assert.equal(label('CH','KeyG'),'@');
});

test("relative USB mouse splits large deltas without signed overflow", () => {
  const {hid, socket} = rig();
  assert.equal(hid.relative(1, 1), false);
  socket.open();
  assert.equal(hid.relative(254, -230), true);
  assert.deepEqual(socket.sent.slice(1), [[4, 0, 127, 141], [4, 0, 127, 141]]);
  assert.equal(hid.relative(NaN, 0), false);
});

test('one-tap symbols and text use the remote layout and release unrelated latches', () => {
  const {socket,keys} = rig();
  socket.open();
  for (const [layout,target,mod,code] of [
    ['ES','mac','AltLeft','Digit2'], ['ES','ipad','AltLeft','Digit2'],
    ['CH','mac','AltLeft','KeyG'], ['CH','win','AltRight','Digit2'],
    ['ES','linux','AltRight','Digit2'], ['US','mac','ShiftLeft','Digit2'],
    ['US','win','ShiftLeft','Digit2']
  ]) {
    keys.tap('MetaLeft');
    assert.ok(keys.character('@',layout,target));
    assert.deepEqual(socket.sent.slice(-5),[
      key('MetaLeft',false),key(mod,true),key(code,true),key(code,false),key(mod,false)
    ]);
    assert.equal(keys.latched.size,0);
    assert.equal(keys.held.size,0);
  }
  keys.physical('ControlLeft',true);
  assert.throws(()=>keys.character('@','ES','mac'));
  assert.deepEqual(socket.sent.at(-1),key('ControlLeft',true));
  keys.physical('ControlLeft',false);
});

test('all supported layouts cover printable ASCII and never substitute unsupported characters', () => {
  const {window,keys,socket} = rig();
  socket.open();
  for (const target of ['mac','win','linux','ipad','bios']) {
    for (const name of ['ES','CH','US']) {
      const symbols = window.Keys.symbols(name,target);
      assert.equal(symbols.length,new Set(symbols).size);
      for (let i=32;i<127;i++) {
        const c = String.fromCharCode(i);
        if (!/[a-zA-Z0-9 ]/.test(c)) assert.ok(symbols.includes(c));
        assert.ok(keys.character(c,name,target));
      }
      assert.equal(keys.held.size+keys.latched.size,0);
    }
  }
  const before = socket.sent.length;
  assert.throws(()=>keys.character('漢','ES','mac'),/caracteres/);
  assert.throws(()=>window.Keys.textPlan('start💫','CH','win'),/caracteres/);
  assert.equal(keys.character('\t','ES','mac'),false);
  assert.equal(keys.character('abc','ES','mac'),false);
  assert.equal(socket.sent.length,before);
});

test('dead keys type literal accents or compose once, including Swiss and US Mac layouts', () => {
  const {window} = rig();
  const plan = (str,layout,target='mac') => JSON.parse(JSON.stringify(window.Keys.textPlan(str,layout,target)));
  assert.deepEqual(plan('á´','ES'),[['Quote'],['KeyA'],['Quote'],['Space']]);
  assert.deepEqual(plan('~','US'),[['ShiftLeft','Backquote']]);
  assert.deepEqual(plan('~','ES'),[['AltLeft','Semicolon'],['Space']]);
  assert.deepEqual(plan('~','CH','win'),[['AltRight','Equal'],['Space']]);
  assert.deepEqual(plan('ñ','US'),[['AltLeft','KeyN'],['KeyN']]);
  assert.deepEqual(plan('yzYZ','CH'),[['KeyZ'],['KeyY'],['ShiftLeft','KeyZ'],['ShiftLeft','KeyY']]);
});
