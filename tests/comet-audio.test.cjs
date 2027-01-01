// Exercise the Comet capture lifecycle without a network interface or a KVM.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const script = fs.readFileSync(path.resolve(__dirname, "../app/src/main/assets/media.js"), "utf8");

function source(id) {
  const track = {id, kind:"audio", readyState:"live", stop() { this.readyState = "ended"; }};
  return {getAudioTracks: () => [track], getTracks: () => [track]};
}

async function setup(t, beforeMicSend) {
  const errors = [], states = [], requests = [];
  const devices = {async getUserMedia({audio}) {
    requests.push(audio);
    return source(audio.deviceId?.exact);
  }};
  const window = {CieloSocket:class {close() {}}};
  vm.runInNewContext(script, {window, navigator:{mediaDevices:devices}, setTimeout, clearTimeout, TextEncoder, TextDecoder});
  const conf = new window.Conference({video:{}, audio:{}, beforeMicSend, onState:s=>states.push(s), onError:e=>errors.push(e)});
  t.after(() => conf.stop());
  await conf.configure({micDevice:"wired"});
  await conf.refreshMicrophone();
  await conf.repairAudio();
  assert.equal(requests.length, 0);
  await conf.configure({mic:true, speaker:true});
  const peer = conf.peers.audio;
  // Simulate a previously negotiated bidirectional session. Real SDP and
  // receipt of microphone packets are covered by tests/media.py.
  peer.pc = {signalingState:"stable", remoteDescription:{}, close() {this.closed = true;}};
  peer.connected = peer.playing = true;
  const sender = {track:peer.track, async replaceTrack(track) {this.track = track;}};
  peer.sender = {currentDirection:"sendonly", sender};
  peer.report();
  assert.ok(states.at(-1).speaker && states.at(-1).mic);
  return {conf, devices, sender, states, errors, requests};
}

test("Comet replaces the selected microphone in place and repairs only the audio connection", async t => {
  const {conf, sender, states, requests, errors} = await setup(t, track=>{ track.enabled = false; });
  const video = conf.peers.video;
  const {mic, pc} = conf.audioInfo();
  const first = mic.getAudioTracks()[0];
  assert.equal(first.id, "wired");
  assert.equal(first.enabled, false);
  await conf.configure({micDevice:"headset"});
  assert.equal(first.readyState, "ended");
  assert.equal(requests.at(-1).deviceId.exact, "headset");
  assert.equal(conf.audioInfo().pc, pc);
  assert.equal(sender.track, conf.audioInfo().mic.getAudioTracks()[0]);
  assert.equal(sender.track.id, "headset");
  assert.equal(sender.track.enabled, false);
  assert.ok(states.at(-1).speaker && states.at(-1).mic);
  const second = sender.track;
  await conf.refreshMicrophone();
  assert.equal(second.readyState, "ended");
  assert.equal(conf.audioInfo().pc, pc);
  assert.equal(sender.track.id, "headset");
  await conf.repairAudio();
  assert.equal(sender.track.readyState, "ended");
  assert.ok(pc.closed);
  assert.equal(conf.peers.video, video);
  assert.equal(conf.audioInfo().mic.getAudioTracks()[0].id, "headset");
  assert.equal(conf.audioInfo().mic.getAudioTracks()[0].enabled, false);
  assert.equal(errors.length, 0);
});

test("Comet never falls back to a different input after the selected device fails", async t => {
  const {conf, devices, sender, errors} = await setup(t);
  const video = conf.peers.video;
  let attempts = 0;
  devices.getUserMedia = async () => { attempts++; throw Error("unavailable"); };
  await conf.configure({micDevice:"unavailable"});
  assert.equal(attempts, 1);
  assert.equal(sender.track.readyState, "ended");
  assert.equal(conf.settings.mic, false);
  assert.equal(conf.settings.speaker, true);
  assert.equal(conf.audioInfo().mic, undefined);
  assert.equal(conf.peers.video, video);
  assert.match(errors.at(-1), /micrófono/);
});

test("Comet discards late capture after muting, even when a route change is queued", async t => {
  const {conf, devices, sender, errors} = await setup(t);
  let allow, count = 0;
  devices.getUserMedia = () => new Promise(resolve => { allow = resolve; count++; });
  const pending = conf.refreshMicrophone();
  await Promise.resolve();
  const change = conf.configure({micDevice:"headset"});
  await conf.configure({mic:false});
  const late = source("old");
  allow(late);
  await Promise.all([pending, change]);
  assert.equal(count, 1);
  assert.equal(sender.track.readyState, "ended");
  assert.equal(late.getAudioTracks()[0].readyState, "ended");
  assert.equal(conf.audioInfo().mic, undefined);
  assert.equal(conf.settings.mic, false);
  assert.equal(errors.length, 0);
});
