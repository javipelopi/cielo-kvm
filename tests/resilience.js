// Device-side fixtures. Keep the real Cielo bridge, sign-in, input encoders,
// signaling state machines, retry timers, video elements and UI in the loop.
(() => {
  "use strict";
  const links = new Map(), peers = new Set();
  const assert = (ok, why) => { if (!ok) throw Error(why); };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (fn, reason, ms = 12000) => {
    const until = performance.now() + ms;
    while (!fn()) {
      assert(performance.now() < until, reason + " " + JSON.stringify(summary()));
      await sleep(40);
    }
  };
  let host, isJet, letter, round = 0, logins = 0, opens = 0, messages = 0;
  let keysIn = 0, keysOut = 0, clicks = 0, moves = 0, lostPongs = 0;
  let blackhole, dropRpc = false, packets = 0, drops = 0;
  const jitter = callback => setTimeout(callback, [2, 31, 5, 19][++messages % 4]);
  const signal = (id, value) => receive("socket",id,"text",JSON.stringify(value));
  function checkKey(code, pressed) {
    assert(code === "Key"+letter, "Key crossed a session boundary");
    if (pressed) keysIn++; else keysOut++;
  }
  function summary() {
    return {host, round, logins, opens, links:links.size, sockets:sockets.size, peers:peers.size,
      pending:pending.size, rpc:call?.pending?.size || 0, state:hid?.status(), video:actual?.video,
      keysIn, keysOut, clicks, moves, lostPongs, packets, drops};
  }

  // Model WebRTC at the data channel and track boundaries. A missing packet
  // here skips a synthetic video frame before it reaches the live canvas.
  window.RTCPeerConnection = class {
    constructor() {
      peers.add(this);
      this.channels = [];
      this.connectionState = "new";
      this.rx = this.loss = 0;
    }
    addTransceiver() { return {sender:{track:null}}; }
    async createOffer() { return {type:"offer",sdp:"v=0\r\n"}; }
    async setLocalDescription(value) { this.localDescription=value; }
    async setRemoteDescription(value) {
      assert(value.type === "answer", "Wrong signaling payload");
      this.remoteDescription=value;
      this.transition("connected");
      for (const channel of this.channels) {
        channel.readyState="open";
        channel.onopen?.();
      }
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 90;
      this.ctx = canvas.getContext("2d");
      this.track = canvas.captureStream(0).getVideoTracks()[0];
      this.ontrack({track:this.track});
      this.frame = setInterval(()=>this.packet(false), 120);
      this.packet(false);
    }
    packet(drop) {
      packets++;
      if (drop) { this.loss++; drops++; return; }
      this.ctx.fillStyle = ++this.rx % 2 ? "#255967" : "#212035";
      this.ctx.fillRect(0,0,160,90);
      this.track.requestFrame();
    }
    async getStats() {
      return [{type:"inbound-rtp",kind:"video",packetsReceived:this.rx,packetsLost:this.loss,
        framesPerSecond:8,bytesReceived:500*this.rx,id:"stream",timestamp:performance.now()}];
    }
    transition(state) {
      this.connectionState=state;
      this.onconnectionstatechange?.();
    }
    createDataChannel(label) {
      const channel = {label,readyState:"connecting",bufferedAmount:0,send(data) {
        assert(channel.readyState === "open", "Sent to a retired channel");
        if (label === "hidrpc") {
          const [kind,key,pressed] = data;
          if (kind===1) channel.onmessage({data:new Uint8Array([1,1]).buffer});
          if (kind===5) checkKey("Key"+String.fromCharCode(65+key-4),pressed);
          if (kind===3) { moves++; if (data[9]===1) clicks++; }
        } else if (label==="rpc") {
          const rpc=JSON.parse(data);
          // One JetKVM answers identification. The other supports USB
          // but rejects optional methods. Neither case may interrupt HID.
          const reads={
            getUsbDevices:{keyboard:true,absolute_mouse:true},
            getLocalVersion:{appVersion:"0.5.12"},
            getActiveExtension:"atx-power"
          };
          assert(Object.hasOwn(reads,rpc.method), "Unexpected RPC " + rpc.method);
          assert(Object.keys(rpc.params).length===0,"Unexpected probe parameters");
          const reply=letter==="D" && rpc.method!=="getUsbDevices" ?
            {error:{code:-32601,message:"Method not found"}} : {result:reads[rpc.method]};
          if (!dropRpc) jitter(()=>channel.onmessage?.({data:JSON.stringify({
            jsonrpc:"2.0",id:rpc.id,...reply
          })}));
        }
      }};
      this.channels.push(channel);
      return channel;
    }
    close() {
      peers.delete(this);
      clearInterval(this.frame);
      this.track?.stop();
      for (const channel of this.channels) channel.readyState="closed";
      this.connectionState="closed";
    }
  };

  window.CieloNative = {
    deviceFeatures:()=>JSON.stringify({multiSession:true,httpsOnly:true}),
    post(text) {
      const op=JSON.parse(text);
      if (op.op==="login") logins++;
      if (op.op==="probe") assert(op.host===host,"Probed the wrong host");
      if (op.id) jitter(()=>receive("reply",op.id,{ok:true,provider:isJet?"jet":"gl"},""));
    },
    socket(id,path) {
      const jetSocket=path==="/webrtc/signaling/client";
      assert(isJet ? jetSocket : ["/api/ws?stream=1","/pion/ws"].includes(path),"Wrong adapter");
      links.set(id,path);
      opens++;
      jitter(()=>{
        receive("socket",id,"open");
        if (jetSocket) signal(id,{type:"device-metadata",data:{deviceVersion:"0.5.12"}});
      });
    },
    drop(id) { links.delete(id); },
    send(id,data,binary) {
      const path=links.get(id);
      assert(path, "Sent to a closed socket");
      if (path.startsWith("/api/ws")) {
        const bytes = binary ? atob(data) : "";
        if ((binary && bytes.charCodeAt(0)===0) || (!binary && JSON.parse(data).event_type==="ping")) {
          if (id===blackhole) lostPongs++;
          else jitter(()=>receive("socket",id,"bin","/w=="));
          return;
        }
        assert(binary, "Unexpected Comet transport");
        const kind=bytes.charCodeAt(0);
        if (kind===1) checkKey(bytes.slice(2),bytes.charCodeAt(1));
        if (kind===2 && bytes.charCodeAt(1)) clicks++;
        if (kind===3) moves++;
        return;
      }
      if (JSON.parse(data).type==="offer") {
        const sdp = btoa(JSON.stringify({type:"answer",sdp:"v=0\r\n"}));
        jitter(()=>signal(id,isJet ? {type:"answer",data:sdp} : {type:"answer",sdp}));
      }
    }
  };

  const live = () => online && !busy && hid?.status()==="ready" && actual.video &&
    !pending.size && !call.pending?.size && $("remote").videoWidth===160;
  const pc = () => call?.peers?.video?.pc;
  function checkLive() {
    assert(profiles[profileKey()].host === host && jet()===isJet, "Switched targets");
    assert(live() && peers.size===1 && links.size===(isJet ? 1 : 2) &&
      links.size===sockets.size && logins===1 && !want.camera && !want.mic,
      "Unexpected session state " + JSON.stringify(summary()));
  }
  const key = down => receive("physical","Key"+letter,down);
  function burst() {
    checkLive();
    const before=summary(), n=8;
    for (let i=0;i<n;i++) {
      receive("input","move",i*100,-i*100);
      receive("input","button","left",true);
      receive("input","button","left",false);
      key(true); key(false);
    }
    assert(keysIn-before.keysIn===n && keysOut-before.keysOut===n &&
      clicks-before.clicks===n && moves-before.moves===(isJet?3:1)*n && hid.idle(),
      "Lost, duplicated or misrouted input " + JSON.stringify(summary()));
  }
  async function rebuild() {
    const old=pc(), ids=[...links.keys()];
    const flags=detachDisplay();
    assert(flags>0 && !peers.size && !links.size && !sockets.size,"Leaked active transport");
    resumeDisplay(flags);
    await wait(live,"Rebuild failed");
    // Simulate late native callbacks on both retired signaling channels.
    for (const id of ids) receive("socket",id,"close",1006);
    old.transition("failed");
    assert(pc()!==old && old.track.readyState==="ended","Track still active after rebuild");
    checkLive();
  }
  async function impair() {
    const peer=pc();
    peer.rx=peer.loss=0;
    for (let i=0;i<40;i++) peer.packet(i%4===0);
    const stats=await Journey.report();
    assert(stats.lossPercent===25 && stats.video,"Packet-loss report " + JSON.stringify(stats));
    if (isJet) {
      key(true);
      peer.transition("disconnected");
      assert(!hid.key("Key"+letter,true) && !hid.button("left",true) && hid.idle(),
        "JetKVM queued input during an outage");
      await sleep(125);
      peer.transition("connected");
      await wait(live,"JetKVM short outage");
      assert(peer===pc(),"JetKVM short outage replaced the peer");
      dropRpc=true;
      const query=call.rpc("getUsbDevices").then(()=>false,()=>true);
      const previous=keysIn;
      peer.transition("disconnected");
      await wait(()=>hid.status()==="offline" || pc()!==peer,"JetKVM sustained outage");
      dropRpc=false;
      assert(await query && !call.pending.size, "In-flight RPC not rejected");
      await wait(live,"JetKVM failed to recover");
      assert(peer!==pc() && previous===keysIn,"JetKVM replayed input");
    } else {
      if (letter==="A") {
        // Lose every heartbeat until the actual 15-second deadline expires.
        blackhole=[...links].find(([,p])=>p.startsWith("/api/ws"))[0];
        await wait(()=>lostPongs>=2,"Missing heartbeat probes");
        key(true);
        const previous=keysIn;
        await wait(()=>!links.has(blackhole),"Comet missed heartbeat timeout",22000);
        await wait(live,"Comet HID retry");
        assert(pc()===peer && keysIn===previous && hid.idle() && !keys.held.size,
          "Comet replayed the interrupted key or lost the video peer");
      } else {
        peer.transition("disconnected");
        await sleep(120);
        peer.transition("connected");
        assert(live() && pc()===peer,"Short outage failed");
        peer.transition("failed");
        await wait(()=>live() && pc()!==peer,"Comet failed to replace its lost video channel");
        const id=[...links].find(([,p])=>p.startsWith("/api/ws"))[0];
        links.delete(id);
        receive("socket",id,"error","offline");
        assert(!hid.key("Key"+letter,true) && !hid.button("left",true),
          "Comet queued input while disconnected");
        await wait(live,"Comet control channel retry");
      }
    }
    burst();
    return summary();
  }
  window.lab = {
    summary, impair,
    async connect(index) {
      isJet=!!(index%2);
      letter=String.fromCharCode(65+index);
      host=(isJet?"jet":"comet")+index+".local";
      $("host").value=host;
      $("host").dispatchEvent(new Event("input"));
      $("connect").requestSubmit();
      await wait(()=>verified && !busy,"Identification");
      $("pass").value="fixture";
      $("connect").requestSubmit();
      await wait(live,"Initial stream failed");
      if (isJet) {
        assert(DeviceSupport.context().firmware===(letter==="D"?"":"0.5.12"),"Incorrect session version");
        assert(DeviceSupport.details().extension===(letter==="D"?"":"atx-power"),"Incorrect session extension");
      }
      burst();
    },
    async cycle(replace) {
      round++;
      burst();
      settings();
      dismiss();
      if (replace) await rebuild();
      burst();
      return summary();
    },
    async retire() {
      if (isJet) {
        const count=opens;
        signal(call.link.socket.id,{type:"other-session-connected"});
        await wait(()=>hid.status()==="closed","JetKVM failed to yield control");
        dispatchEvent(new Event("online"));
        await sleep(3100);
        assert(count===opens && hid.status()==="closed","JetKVM reclaimed a superseded session");
      }
      const leaving=exit();
      document.querySelector("#contents .primary").click();
      await leaving;
      const count=opens;
      await sleep(1200);
      assert(count===opens && !online && !peers.size && !links.size && !sockets.size &&
        !pending.size && !$("remote").srcObject && !$("self").srcObject && !call && !hid && !keys,
        "Retired session leaked " + JSON.stringify(summary()));
      return summary();
    }
  };
})();
