"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Advance one HID chord at a time without relying on wall-clock time.
function rig({layout="ES", target="win", legacy=false, ...options}={}) {
  const events = [], timers = new Map();
  let id = 0;
  const context = vm.createContext({
    window:{},
    setTimeout(fn, delay) {
      timers.set(++id, {fn, delay});
      return id;
    },
    clearTimeout(handle) { timers.delete(handle); },
  });
  if (legacy) vm.runInContext("Intl.Segmenter = undefined",context);
  for (const entry of ["keys", "android-target", "live-queue"]) {
    const filename = path.resolve(__dirname,"../app/src/main/assets/" + entry + ".js");
    vm.runInContext(fs.readFileSync(filename,"utf8"),context,{filename});
  }
  const LiveQueue = vm.runInContext("LiveQueue",context);
  const q = new LiveQueue({
    layout:()=>layout, target:()=>target, changed() {},
    emit:codes=>{ events.push(codes.join("+")); return true; },
    ...options,
  });
  function step() {
    assert.equal(timers.size,1);
    const [key,{fn,delay}] = timers.entries().next().value;
    timers.delete(key);
    fn();
    return delay;
  }
  function drain() {
    for (let n=0; timers.size; n++) {
      assert(n<100, "The queue did not reach a stopping point");
      step();
    }
  }
  return {q, events, step, drain, timers, shortcut:LiveQueue.shortcut};
}

test("live text emits immediately, paces dead keys and sends later commands in order", () => {
  const {q, events, step, drain} = rig({delay:()=>31});
  assert(q.text("n\u0303á"));
  assert.deepEqual(events,["Semicolon"]);
  assert.equal(q.sent,1);
  q.text("@");
  const copy = ["ControlLeft","KeyC"];
  q.chord(copy);
  copy[1] = "KeyV";
  q.chord(["Tab"]);
  q.chord(["Enter"]);
  assert.equal(q.preview,"á@⌨⇥↵");
  assert.equal(step(),31);
  assert.deepEqual(events,["Semicolon","Quote"]);
  assert.equal(q.sent,1);
  assert.equal(q.pending,5);
  drain();
  assert.deepEqual(events,["Semicolon","Quote","KeyA","AltRight+Digit2","ControlLeft+KeyC","Tab","Enter"]);
  assert.equal(q.preview,"");
  assert.equal(q.sent,3);
  assert(!q.busy && !q.paused);
});

test("live text uses remote OS-specific maps and never adds a Unicode fallback", () => {
  for (const [target,layout,text,expected] of [
    ["mac","ES","@",["AltLeft+Digit2"]],
    ["ipad","ES","@",["AltLeft+Digit2"]],
    ["linux","DE","z@",["KeyY","AltRight+KeyQ"]],
    ["android","SE","á",["AltRight+KeyA"]],
    ["win","CH","ñ",["AltRight+Equal","KeyN"]],
  ]) {
    const {q,events,drain} = rig({target, layout});
    q.text(text);
    drain();
    assert.deepEqual(events,expected);
  }
  const {q,events} = rig({target:"win",layout:"US"});
  q.text("ñ");
  assert.equal(q.blocked,"ñ");
  assert.deepEqual(events,[]);
});

for (const legacy of [false,true]) {
  test("one unsupported grapheme stops Enter and editing continues" + (legacy ? " in older WebViews" : ""), () => {
    const {q, events, drain} = rig({legacy});
    q.text("a👩🏾‍💻b");
    q.chord(["Enter"]);
    drain();
    assert.deepEqual(events,["KeyA"]);
    assert.equal(q.blocked,"👩🏾‍💻");
    assert.equal(q.pending,3);
    assert(q.paused);
    q.text("n\u0303");
    q.resume();
    drain();
    assert.equal(q.preview,"👩🏾‍💻b↵n\u0303");
    assert.deepEqual(events,["KeyA"]);
    assert(!q.replace(""));
    assert(q.replace("ok"));
    drain();
    assert.deepEqual(events,["KeyA","KeyO","KeyK","KeyB","Enter","Semicolon"]);
    assert(!q.paused && !q.busy);
  });
}

test("skip and replacement cannot clear a separate focus pause", () => {
  const {q, events, drain} = rig();
  q.text("🙂ñ");
  q.text("!");
  q.pause();
  assert(q.suspended);
  assert(q.replace("🦊"));
  assert(q.paused);
  q.resume();
  assert.equal(q.blocked,"🦊");
  assert(!q.suspended);
  q.pause();
  q.skip();
  drain();
  assert.deepEqual(events,[]);
  assert.equal(q.preview,"ñ!");
  q.resume();
  drain();
  assert.deepEqual(events,["Semicolon","ShiftLeft+Digit1"]);
});

test("backspace removes one unsent grapheme and undo removes one pending commit", () => {
  const {q, events, drain} = rig();
  q.text("ab");
  q.text("cd🙂");
  q.backspace();
  assert.equal(q.preview,"bcd");
  q.undo(["ControlLeft","KeyZ"]);
  assert.equal(q.preview,"b");
  q.backspace();
  assert(!q.busy);
  q.backspace();
  q.undo(["ControlLeft","KeyZ"]);
  drain();
  assert.deepEqual(events,["KeyA","Backspace","ControlLeft+KeyZ"]);
  q.text("🙂");
  assert(q.blocked);
  q.backspace();
  assert(!q.blocked && !q.busy && !q.paused);
  q.text("ñ");
  assert.equal(events.at(-1),"Semicolon");
});

test("edits do not cut through a partial accent or jump past a cursor key", () => {
  const {q, events, drain} = rig();
  q.text("á");
  q.backspace();
  q.text("x");
  q.chord(["ArrowLeft"]);
  q.backspace();
  drain();
  assert.deepEqual(events,["Quote","KeyA","Backspace","KeyX","ArrowLeft","Backspace"]);
});

test("cancel clears the tail, blocked text, commands and scheduled work", () => {
  const {q, events, timers, drain} = rig();
  q.text("ab");
  q.chord(["Enter"]);
  q.cancel();
  assert(!timers.size && !q.busy && !q.sent && !q.preview && !q.paused);
  q.text("💬private");
  q.chord(["Tab"]);
  assert(q.blocked);
  q.cancel();
  q.resume();
  drain();
  assert(!q.blocked && !q.preview);
  assert.deepEqual(events,["KeyA"]);
});

test("the preview drains as text is sent and Backspace edits pending text first", () => {
  const {q, events, drain} = rig();
  q.text("abcd");
  assert.equal(q.preview,"bcd");
  for (const pending of ["bc","b",""]) {
    assert(q.backspace());
    assert.equal(q.preview,pending);
    assert.equal(q.pending,pending.length);
    assert.equal(q.sent,1);
    assert.deepEqual(events,["KeyA"]);
  }
  q.backspace();
  drain();
  assert.deepEqual(events,["KeyA","Backspace"]);
  assert.equal(q.sent,0);
  assert.equal(q.preview,"");
  q.text("private");
  drain();
  assert(!JSON.stringify(q).includes("private"));
  assert.equal(q.sent,7);
  q.resetCount();
  assert.equal(q.sent,0);
});

test("failed or throwing transport stops the queue and never retries a partial character", () => {
  for (const throws of [true,false]) {
    const events = [];
    const {q, drain} = rig({emit:codes=>{
      events.push(codes[0]);
      if (codes[0]==="KeyA" && throws) throw Error("disconnected");
      return codes[0]!=="KeyA";
    }});
    q.text("áx");
    q.chord(["Enter"]);
    drain();
    assert(q.failed && q.paused && !q.blocked);
    assert.equal(q.sent,0);
    assert.equal(q.preview,"x↵");
    q.text("y");
    drain();
    assert.deepEqual(events,["Quote","KeyA"]);
    q.resume();
    drain();
    assert.deepEqual(events,["Quote","KeyA","KeyX","Enter","KeyY"]);
    assert(!q.failed && !q.busy);
  }
});

test("losing focus mid-accent or closing the session inside emit leaves no stale repeat", () => {
  const {q, events, drain} = rig();
  q.text("áx");
  q.pause();
  drain();
  assert(q.failed && q.suspended);
  assert.deepEqual(events,["Quote"]);
  assert.equal(q.preview,"x");
  q.cancel();
  const close = rig({emit(){ close.q.cancel(); return false; }});
  close.q.text("abc");
  assert(!close.q.busy && !close.q.failed && !close.timers.size);
});

test("bounded input refuses entire oversized commits and requires explicit Tab and Enter", () => {
  const {q, events, drain} = rig();
  assert(!q.text("a".repeat(4097)));
  assert.deepEqual(events,[]);
  assert(q.text("😊" + "b".repeat(4094)));
  assert(!q.chord(["Tab"]));
  assert(!q.replace("bbb"));
  assert.equal(q.blocked,"😊");
  assert.equal(q.pending,4095);
  q.cancel();
  q.text("a\n\tb");
  drain();
  assert.equal(q.blocked,"\n");
  q.skip();
  assert.equal(q.blocked,"\t");
  q.skip();
  drain();
  assert.deepEqual(events,["KeyA","KeyB"]);
});

test("live shortcuts translate only known editing actions, including remote letter positions", () => {
  const {shortcut} = rig();
  const mac = (code,mods={},target="win",layout="US") =>
    shortcut({code, metaKey:true,...mods},true,target,layout)?.join("+");
  const pc = (code,mods={},target="mac",layout="US") =>
    shortcut({code, ctrlKey:true,...mods},false,target,layout)?.join("+");
  for (const key of ["C","X","V","Z","A","S","F"]) {
    assert.equal(mac("Key"+key),"ControlLeft+Key"+key);
    assert.equal(pc("Key"+key),"MetaLeft+Key"+key);
  }
  assert.equal(mac("KeyZ",{shiftKey:true}),"ControlLeft+KeyY");
  assert.equal(mac("KeyZ",{shiftKey:true},"linux"),"ControlLeft+ShiftLeft+KeyZ");
  assert.equal(mac("KeyZ",{shiftKey:true},"android"),"ControlLeft+ShiftLeft+KeyZ");
  assert.equal(pc("KeyY"),"MetaLeft+ShiftLeft+KeyZ");
  assert.equal(pc("KeyZ",{shiftKey:true},"ipad"),"MetaLeft+ShiftLeft+KeyZ");
  assert.equal(pc("KeyY",{key:"z"},"mac","US"),"MetaLeft+KeyZ");
  assert.equal(mac("KeyZ",{key:"z"},"win","CH"),"ControlLeft+KeyY");
  assert.equal(mac("KeyA",{},"win","FR"),"ControlLeft+KeyQ");
  assert.equal(mac("KeyQ",{key:"a"},"win"),"ControlLeft+KeyA");
  assert.equal(mac("KeyQ"),"MetaLeft+KeyQ");
  assert.equal(mac("KeyC",{},"bios"),"MetaLeft+KeyC");
  assert.equal(pc("KeyC",{shiftKey:true}),"ControlLeft+ShiftLeft+KeyC");
  assert.equal(pc("KeyY",{},"linux"),"ControlLeft+KeyY");
});

test("line, document and word navigation preserve selection in either direction", () => {
  const {shortcut} = rig();
  for (const [mac,pc] of [
    ["Meta+ArrowLeft","Home"], ["Meta+ArrowRight","End"],
    ["Meta+ArrowUp","Control+Home"], ["Meta+ArrowDown","Control+End"],
    ["Alt+ArrowLeft","Control+ArrowLeft"], ["Alt+ArrowRight","Control+ArrowRight"],
    ["Alt+Backspace","Control+Backspace"], ["Alt+Delete","Control+Delete"],
  ]) {
    for (const [source,dest] of [[mac,pc],[pc,mac]]) for (const shiftKey of [false,true]) {
      const src = source.split("+"), code = src.pop(), dst = dest.split("+"), output = dst.pop();
      const appleLocal = source === mac;
      const e = {code, shiftKey, ctrlKey:src.includes("Control"), metaKey:src.includes("Meta"), altKey:src.includes("Alt")};
      const expected = [...dst.map(mod=>mod+"Left"), ...(shiftKey ? ["ShiftLeft"] : []),output];
      assert.deepEqual([...shortcut(e,appleLocal,appleLocal ? "win" : "mac")],expected);
    }
  }
});

test("printable keys, AltGr, dead keys and IME commits stay local until input", () => {
  const {shortcut} = rig();
  for (const [e,appleLocal,rightAlt] of [
    [{code:"KeyA",key:"a"},false],
    [{code:"Space",key:" "},true],
    [{code:"Digit2",key:"@",shiftKey:true},true],
    [{code:"KeyN",key:"Dead",altKey:true},true],
    [{code:"KeyG",key:"@",altKey:true},true],
    [{code:"KeyV",key:"v",altKey:true,ctrlKey:true,getModifierState:k=>k==="AltGraph"},false],
    [{code:"KeyV",key:"v",altKey:true,ctrlKey:true},false,true],
    [{code:"KeyQ",key:"@",altKey:true,ctrlKey:true},false],
    [{code:"Enter",key:"Process"},false],
    [{code:"Enter",isComposing:true},true],
    [{code:"ShiftLeft",shiftKey:true},true],
    [{code:"CapsLock"},false],
  ]) assert.equal(shortcut(e,appleLocal,"win","ES",rightAlt),null);
  assert.deepEqual([...shortcut({code:"Tab",shiftKey:true},false,"mac")],["ShiftLeft","Tab"]);
  assert.deepEqual([...shortcut({code:"Enter"},true,"win")],["Enter"]);
  assert.deepEqual([...shortcut({code:"Delete",ctrlKey:true,altKey:true},false,"win")],["ControlLeft","AltLeft","Delete"]);
});
