"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../app/src/main/assets/audio-checks.js"), "utf8");
const flush = () => new Promise(resolve => setImmediate(resolve));

class Stream {
  constructor(tracks) { this.tracks = tracks; }
  getAudioTracks() { return this.tracks; }
  getTracks() { return this.tracks; }
}
const audio = (peak = 0.1) => new Stream([{readyState:"live",enabled:true,peak,stop(){this.readyState="ended";}}]);

function panel({shared, remote, peer, host, openMic, configureSink} = {}) {
  let now = 0;
  const timers = new Map(), buttons = {}, log = [], clips = [];
  const schedule = (fn,ms) => { timers.set(fn,ms); return fn; };
  const tick = ms => { now+=ms; for (const [fn,delay] of [...timers]) if (delay===ms) fn(); };
  const el = (tag,textContent) => ({
    tag,textContent,children:[],append(...nodes){this.children.push(...nodes);},setAttribute(){},remove(){},
    pause(){},load(){},removeAttribute(){},async play(){log.push("play");},
  });
  const root = el("main"), local = audio(), output = {srcObject:remote,volume:1};
  const context = vm.createContext({
    el,btn:(s,click)=>{const b=el("button",s);b.click=click;return b;},
    $:()=>output, tr:(s,value)=>s.replace("{0}",value),targetOS:"mac",demo:false,jet:()=>!!host,
    want:{mic:!!shared,speaker:!!remote},setTimeout:schedule,setInterval:schedule,
    clearTimeout:id=>timers.delete(id),clearInterval:id=>timers.delete(id),performance:{now:()=>now},
    Blob,URL:{createObjectURL(blob){clips.push(blob);return "blob:local";},revokeObjectURL(url){log.push(url);}},
    MediaStream:Stream,
    AudioContext:class {
      state="running";
      createMediaStreamSource(stream) {
        return {connect(analyser){analyser.track=stream.tracks[0];},disconnect(){}};
      }
      createAnalyser(){return {getFloatTimeDomainData(samples){samples.fill(this.track.peak);}};}
      async resume(){}
      async close(){log.push("closed");}
    },
    MediaRecorder:class {
      constructor(stream){this.stream=stream;}
      start(){this.state="recording";log.push(this.stream.tracks[0]);}
      stop(){this.state="inactive";this.ondataavailable({data:new Blob(["test"],{type:"audio/webm"})});this.onstop();}
    }
  });
  const mount = vm.runInContext(source+"\nAudioChecks.mount",context);
  const dispose = mount(root,{
    mic:()=>shared,pc:()=>peer,jetState:host,openMic:openMic || (async()=>{log.push("open");return local;}),
    beginTest:async()=>log.push("begin"),endTest:()=>log.push("end"),
    configureSink:configureSink || (async player=>{log.push("sink");buttons.player=player;}),
  });
  const [mic,speaker,usb,actions,status] = root.children[0].children;
  [buttons.tone,buttons.record]=actions.children;
  return {buttons,dispose,local,mic,speaker,usb,status,clips,log,timers,tick};
}

test("local tests use the selected output, release private capture at five seconds and revoke each URL",async()=>{
  const {buttons,dispose,local,log,tick,timers,clips}=panel();
  assert.deepEqual(log,[]);
  await buttons.tone.click();
  assert.deepEqual(log,["begin","sink","play"]);
  assert.equal(clips[0].type,"audio/wav");
  buttons.player.onended();
  assert.deepEqual(log.slice(-2),["blob:local","end"]);
  await buttons.record.click();
  assert.deepEqual(log.slice(-4),["begin","sink","open",local.tracks[0]]);
  assert.equal(clips.length,1);
  tick(5000);
  assert.equal(local.tracks[0].readyState,"ended");
  assert.equal(clips[1].type,"audio/webm");
  assert.equal(log.at(-1),"play");
  dispose();
  assert.deepEqual(log.slice(-2),["blob:local","end"]);
  assert.equal(timers.size,0);
});

test("a closed panel discards late capture permission without starting a recording",async()=>{
  let resolve;
  const stream=audio();
  const {buttons,dispose,log}=panel({openMic:()=>new Promise(r=>{resolve=r;})});
  const permission=buttons.record.click();
  await flush();
  dispose();
  resolve(stream);
  await permission;
  assert.equal(stream.tracks[0].readyState,"ended");
  assert.deepEqual(log,["begin","sink","end"]);
});

test("recording a shared microphone never stops that track, even when canceled",async()=>{
  const shared=audio(), {buttons,dispose,log,tick,clips}=panel({shared});
  await buttons.record.click();
  assert.equal(log.at(-1),shared.tracks[0]);
  await buttons.record.click();
  tick(5000);
  dispose();
  assert.equal(shared.tracks[0].readyState,"live");
  assert.equal(clips.length,0);
  assert.deepEqual(log.slice(-2),["end","closed"]);
});

test("failure to select the sink never leaks a sample to the default audio device",async()=>{
  const {buttons,dispose,log,status}=panel({configureSink:async()=>{throw Error("unavailable");}});
  await buttons.record.click();
  assert.deepEqual(log,["begin","end"]);
  assert.match(status.textContent,/salida de audio/);
  dispose();
});

test("meters distinguish silent audio from packet transport and JetKVM host state",async()=>{
  const shared=audio(), remote=audio(0);
  const peer={getStats:async()=>[
    {kind:"video",type:"outbound-rtp",packetsSent:999},
    {kind:"audio",type:"outbound-rtp",packetsSent:17},
    {kind:"audio",type:"inbound-rtp",packetsReceived:41}
  ]};
  const state={active:true,open:true,sharing:true,hostListening:false,muted:true};
  const {mic,speaker,usb,tick,dispose}=panel({shared,remote,peer,host:async()=>state});
  await flush();
  assert.ok(mic.children[1].value>0);
  assert.equal(speaker.children[1].value,0);
  assert.match(speaker.children[2].textContent,/Sin sonido/);
  assert.match(mic.children[3].textContent,/17$/);
  assert.match(speaker.children[3].textContent,/41$/);
  assert.match(usb.textContent,/no está usando/);
  state.hostListening=true;
  tick(1500);
  await flush();
  assert.match(usb.textContent,/silenciado/);
  state.sharing=false;
  tick(1500);
  await flush();
  assert.match(usb.textContent,/no está recibiendo/);
  Object.assign(state,{sharing:true,muted:false,volumeDb:-3,packets:27,lost:1});
  tick(1500);
  tick(1000);
  await flush();
  assert.match(usb.textContent,/-3 dB.*JetKVM · 27.*perdidos · 1/);
  assert.match(mic.children[3].textContent,/Sin paquetes nuevos/);
  shared.tracks[0].stop();
  tick(100);
  assert.match(mic.children[2].textContent,/detenido/);
  dispose();
});
