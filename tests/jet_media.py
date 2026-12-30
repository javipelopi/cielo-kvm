"""Exercise real SDP, fake local media, JPEG encode/decode and microphone switching.
The transport is simulated. No physical KVM or functioning ICE interface is required.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,shutil
src=Path(__file__).resolve().parents[1]/'app/src/main/assets'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('chromium'),args=['--allow-loopback-in-peer-connection','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--no-sandbox'])
 page=b.new_page()
 page.on('pageerror',lambda e:print("error",e))
 page.on('console',lambda e:print("console",e.text))
 page.route('https://cielo.invalid/',lambda r:r.fulfill(content_type='text/html',body='<video id="desktop" playsinline></video><video id="preview" playsinline></video><audio id="sound"></audio>'))
 page.goto('https://cielo.invalid/')
 for f in ['core','input','media','keys','jet']:page.add_script_tag(path=str(src/(f+'.js')))
 page.evaluate("""async () => {
 window.logs=[];window.errors=[];window.acks=0;window.micTrack=null;
 const media=await navigator.mediaDevices.getUserMedia({video:true,audio:true});
 const endpoint=new RTCPeerConnection({iceServers:[]});
 window.endpoint=endpoint;
 for(const t of media.getTracks()) endpoint.addTrack(t,media);
 endpoint.ontrack=({track})=>{if(track.kind==='audio')window.micTrack=track};
 endpoint.ondatachannel=({channel:c})=>{
   console.log("opened",c.label);c.binaryType="arraybuffer";
   if(c.label==="rpc") {
     let enabled=false;
     c.onmessage=({data})=>{
       const req=JSON.parse(data);
       if(req.method==='setAudioConfig') enabled=req.params.params.enabled;
       const result=({getAudioConfig:{enabled},getMicrophoneState:{active:true},getCameraState:{active:true}})[req.method]||null;
       c.send(JSON.stringify({jsonrpc:'2.0',result,id:req.id}));
     }
   }else if(c.label==="hidrpc") {
     c.onmessage=({data})=> { if(new Uint8Array(data)[0]===1)c.send(new Uint8Array([1,1])) }
   }else if(c.label==="camera") {
     let parts=[];
     c.send(JSON.stringify({width:640,height:360,streaming:true,budget:70000,maxSize:90000,fps:25}));
     c.onmessage=async({data})=>{
       const part=new Uint8Array(data);parts.push(part.slice(1));
       if(part[0]) {
         const blob=new Blob(parts,{type:"image/jpeg"});parts=[];
         const frame=await createImageBitmap(blob);
         if(frame.width!==640||frame.height!==360) throw Error("bad frame");
         frame.close();c.send(new Uint8Array(6));window.acks++;
       }
     };
   }
 };
 const original=RTCPeerConnection.prototype.createDataChannel;
 const channels=[];
 RTCPeerConnection.prototype.createDataChannel=function(label,...opts){
   original.call(this,label,...opts);
   const peer={label,send(data){setTimeout(()=>local.onmessage({data:typeof data==="string"?data:data.buffer}),1)}};
   const local={label,readyState:"connecting",bufferedAmount:0,send(data){setTimeout(()=>peer.onmessage({data:typeof data==="string"?data:data.buffer}),1)},close(){this.readyState="closed"}};
   const open=()=>{local.readyState="open";endpoint.ondatachannel({channel:peer});local.onopen?.()};
   if(this.remoteDescription) setTimeout(open,10);else channels.push(open);
   return local;
 };
 window.CieloSocket=class {
   constructor(path) {
    this.readyState=1;
    this.queue=Promise.resolve();
    endpoint.onicecandidate=({candidate})=>{if(candidate)this.from("new-ice-candidate",candidate)};
    setTimeout(()=>this.from("device-metadata",{deviceVersion:"0.5.12"}),0);
   }
   from(type,data){this.onmessage({data:JSON.stringify({type,data})})}
   close(){this.readyState=3;endpoint.close()}
   send(data){this.queue=this.queue.then(()=>this.got(JSON.parse(data))).catch(e=>console.log(e.toString()))}
   async got({type,data}){
      if(type==="offer"){
       await endpoint.setRemoteDescription(JSON.parse(atob(data.sd)));
       await endpoint.setLocalDescription(await endpoint.createAnswer());
       this.from("answer",btoa(JSON.stringify(endpoint.localDescription)));
      } else if(type==="new-ice-candidate"){await endpoint.addIceCandidate(data)}
   }
 };
 window.jet=new JetSession({video:desktop,audio:sound,preview,onState:s=>{window.state=s;logs.push(s);console.log(JSON.stringify(s))},onError:e=>{errors.push(e);console.log(e)}});
 window.launchMedia=()=>{
   if(!jet.link.audio.sender)throw Error("audio missing");
   for(const track of media.getTracks())jet.link.pc.ontrack({track});
   channels.forEach(open=>open());
 };
 await jet.configure();
 }""")
 try:
  page.wait_for_function("!!jet.link?.pc?.remoteDescription && !!endpoint.remoteDescription",timeout=3000)
  page.evaluate("window.launchMedia()")
  page.wait_for_function("state.video && state.ready", timeout=8000)
  page.evaluate("jet.configure({speaker:true,mic:true,camera:true,facing:'user',quality:'eco'})")
  page.wait_for_function("state.mic && state.camera && state.speaker && acks>=4 && jet.link.audio.sender.track",timeout=8000)
  print(page.evaluate("jet.cameraStats"))
  page.evaluate("jet.configure({camera:true,quality:'auto'})")
  page.wait_for_function("jet.cameraStats?.frames>=4", timeout=5000)
  print(page.evaluate("jet.cameraStats"))
  page.evaluate("jet.configure({speaker:false,camera:false,mic:false})")
  page.wait_for_function("!state.mic && !state.camera && !state.speaker && state.video",timeout=3000)
  assert page.evaluate("errors.length===0 && !preview.srcObject && !jet.cameraStats && !jet.link.audio.sender.track")
  page.evaluate("jet.stop()")
 except Exception as e:
  print(page.evaluate("({logs,errors,acks,pc:jet.link?.pc?.connectionState,remote:endpoint.connectionState,ice:endpoint.iceConnectionState,stats:jet.cameraStats})"))
  raise
 b.close()
