"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
function renderer(host) {
  const window = {CieloNative: host};
  const context = vm.createContext({window, atob, btoa});
  const script = fs.readFileSync(path.resolve(__dirname,"../app/src/main/assets/bridge.js"),"utf8");
  vm.runInContext(script,context);
  return {window, ...vm.runInContext("({request,pending,sockets})",context)};
}

test("replies settle once, including synchronous post failure and out-of-order replies",async () => {
  const messages = [];
  const host = {firstId: () => 500, post: raw => messages.push(raw)};
  const {request,window,pending} = renderer(host);
  const first = request("otg",{id:4});
  const second = request("state");
  assert.ok(messages[0].startsWith('{"id":501,'));
  window.receive("reply",502,{online:true},"");
  window.receive("reply",502,null,"late");
  window.receive("reply",501,null,"closed");
  assert.equal((await second).online,true);
  await assert.rejects(first,/closed/);
  host.post = () => {throw Error("window closed");};
  await assert.rejects(request("otg"),/window closed/);
  assert.equal(pending.size,0);
});

test("large binary views preserve offsets and retired sockets ignore late events",() => {
  const sent = [], closed = [];
  const {window,sockets} = renderer({
    socket() {}, send: (...args) => sent.push(args), drop: id => closed.push(id)
  });
  const socket = new window.CieloSocket("/api/ws?stream=1");
  const received = [];
  socket.onmessage = event => received.push(event.data);
  const notify = (type,value) => window.receive("socket",socket.id,type,value);
  notify("open");
  const bytes = new Uint8Array(200005).fill(254);
  bytes.set([7,8,9],1);
  const part = bytes.subarray(2,-2);
  socket.send(part);
  assert.equal(sent[0][2],true);
  assert.deepEqual(Buffer.from(sent[0][1],"base64"),Buffer.from(part));
  notify("bin",sent[0][1]);
  assert.deepEqual(Buffer.from(received[0]),Buffer.from(part));
  socket.close();
  socket.close();
  notify("open");
  notify("text","late");
  assert.equal(received.length,1);
  assert.deepEqual(closed,[socket.id]);
  assert.equal(sockets.size,0);
  assert.throws(()=>socket.send("late"));
});
