"""Real WebRTC over a local test signaling adapter. Requires Python Playwright + Chromium."""
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

# Set SIGNALING_ONLY=1 on hosts with no ICE-capable network interfaces.
# This still tests real SDP negotiation and track directions. It deliberately
# does not simulate ICE success, decoded video, or audible output.
signaling = os.getenv('SIGNALING_ONLY') == '1'
script = Path(__file__).resolve().parents[1] / 'app/src/main/assets/media.js'

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.getenv('CHROME_BIN') or shutil.which('chromium'),
        args=['--allow-loopback-in-peer-connection','--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
              '--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
    page = browser.new_page()
    page.on('pageerror', lambda err: print('Browser error', err))
    page.route('https://cielo.invalid/', lambda r: r.fulfill(
        content_type='text/html',
        body='<video id="screen" playsinline></video><audio id="speaker"></audio><video id="preview" playsinline></video>'))
    page.goto('https://cielo.invalid/')
    page.add_script_tag(path=str(script.with_name("core.js")))
    page.evaluate("() => CieloCore.ready")
    page.add_script_tag(path=str(script))
    page.evaluate("""async () => {
      window.errors=[]; window.sessions=[]; window.historyStates=[];
      window.failures=[];
      window.fakeSource=await navigator.mediaDevices.getUserMedia({video:true,audio:true});
      window.CieloSocket=class {
        constructor(path) {
          if(path!='/pion/ws') throw Error(path);
          sessions.push(this);
          this.readyState=0;
          this.up={};
          this.queue=Promise.resolve();
          setTimeout(()=>{ if(this.readyState===0) {this.readyState=1; this.onopen?.()} },1);
        }
        close(){ this.readyState=3; this.pc?.close() }
        fromDevice(msg) { if(this.readyState===1) this.onmessage?.({data:JSON.stringify(msg)}) }
        send(data) {
          this.queue=this.queue.then(()=>this.react(JSON.parse(data)))
              .catch(e=>failures.push(String(e)));
        }
        async react(msg) {
          if(this.readyState!==1) return;
          if(msg.type==='config') {
            this.config=msg;
            this.pc=new RTCPeerConnection({iceServers:[]});
            this.pc.onicecandidate=e=>{
              if(e.candidate) this.fromDevice({...e.candidate.toJSON(), type:'candidate'});
            };
            this.pc.ontrack=e=>this.up[e.track.kind]=e.track;
            return;
          }
          const pc=this.pc;
          if(msg.type==='candidate') {
            if(pc.remoteDescription) await pc.addIceCandidate(msg);
            return;
          }
          if(msg.type!=='offer') return;
          const desc=JSON.parse(atob(msg.sdp));
          this.sdp=desc.sdp;
          await pc.setRemoteDescription(desc);
          if(this.readyState!==1) return;
          const c=this.config;
          for(const [index,tr] of pc.getTransceivers().entries()) {
            if(index===0 && (c.video||c.speaker)) {
              const track=fakeSource.getTracks().find(t=>t.kind===tr.receiver.track.kind);
              await tr.sender.replaceTrack(track);
              tr.direction='sendonly';
            } else tr.direction='recvonly';
          }
          const answer=await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.fromDevice({type:'answer',sdp:btoa(JSON.stringify(pc.localDescription))});
        }
      };
      window.conf=new Conference({video:document.querySelector('#screen'),audio:speaker,preview,
         onState:value=>{ window.state=value;historyStates.push(value) },
         onError:message=>errors.push(message)});
      await conf.configure();
    }""")

    def check(expression):
        value = page.evaluate(f'() => !!({expression})')
        assert value, expression

    def wait(expression):
        try:
            page.wait_for_function(expression, timeout=9000)
        except Exception:
            print(page.evaluate("""()=>({errors,failures,historyStates,
                                  sessions:sessions.map(x=>[x.config,x.pc?.connectionState,x.pc?.iceConnectionState,x.pc?.iceGatheringState,x.pc?.signalingState,x.sdp?.length])})"""))
            raise

    def negotiated(video, camera, speaker, mic):
        if not signaling:
            wait(f"state.video==={str(video).lower()} && state.camera==={str(camera).lower()} && "
                 f"state.speaker==={str(speaker).lower()} && state.mic==={str(mic).lower()}")
            return
        for kind, receive, send in (("video", video, camera), ("audio", speaker, mic)):
            if receive or send:
                directions = ','.join((['recvonly'] if receive else []) + (['sendonly'] if send else []))
                wait(f"""() => {{
                    const p=conf.peers.{kind}?.pc;
                    return p?.remoteDescription && p.signalingState==='stable' &&
                      p.getTransceivers().map(t=>t.currentDirection).join(',')==='{directions}';
                }}""")
            else:
                check(f'!conf.peers.{kind}')

    negotiated(True,False,False,False)
    check("!state.mic && !state.camera && !state.speaker")
    check("sessions[0].config.offerer && sessions[0].config.flexfecLevel===20 && sessions[0].config.orientation===0")
    check("sessions[0].sdp.includes('flexfec-03/90000')")
    check("CieloCore.buffer().every(byte => byte === 0)")
    page.evaluate("()=>conf.configure({camera:true, speaker:true,mic:true})")
    negotiated(True,True,True,True)
    check("sessions.length===3")
    check("sessions[1].config.video && sessions[1].config.camera && !sessions[1].config.mic")
    check("!sessions[2].config.video && sessions[2].config.mic && sessions[2].config.speaker")
    check("sessions[2].sdp.includes('sprop-stereo=1')")
    check("sessions[1].up.video && sessions[2].up.audio")
    if not signaling:
        wait("sessions[1].up.video?.muted===false && sessions[2].up.audio?.muted===false")
        check("document.querySelector('#screen').videoWidth>0")
    check("preview.srcObject.getVideoTracks()[0].readyState==='live'")
    page.evaluate("""()=>{window.oldCamera=preview.srcObject.getVideoTracks()[0];
                     window.oldMic=conf.peers.audio.track;
                     return conf.configure({mic:false})}""")
    negotiated(True,True,True,False)
    check("oldMic.readyState==='ended' && oldCamera.readyState==='live'")
    check("sessions.length===4 && sessions[3].config.speaker && !sessions[3].config.mic")
    check("errors.length===0 && failures.length===0")
    page.evaluate("()=>sessions[1].onerror()")
    wait("sessions.length===5")
    negotiated(True,False,True,False)
    check("oldCamera.readyState==='ended' && !preview.srcObject && !sessions[4].config.camera")
    page.evaluate("""async()=>{ await conf.configure({speaker:false,mic:true}) }""")
    negotiated(True,False,False,True)
    page.evaluate("()=>conf.stop()")
    check("sessions.every(s=>s.readyState===3) && !state.mic && !state.video")
    check("!speaker.srcObject && !document.querySelector('#screen').srcObject")
    # Rotate from the front to the rear camera without leaving a second
    # local capture active. Chromium supplies synthetic video in both cases.
    page.evaluate("()=>conf.configure({camera:true,facing:'user'})")
    negotiated(True,True,False,False)
    page.evaluate("""()=>{window.front=conf.peers.video.track;
                     window.oldVideoPC=conf.peers.video.pc;
                     window.oldSender=conf.peers.video.sender.sender.track;
                     return conf.configure({camera:true,facing:'environment'})}""")
    negotiated(True,True,False,False)
    check("oldVideoPC===conf.peers.video.pc && oldSender===conf.peers.video.sender.sender.track && preview.srcObject.getVideoTracks()[0]===oldSender")
    wait("preview.videoWidth>0")
    page.evaluate("()=>cameraAngle(1,0)")
    wait("preview.videoHeight>preview.videoWidth")
    page.evaluate("()=>cameraAngle(0,0)")
    wait("preview.videoWidth>preview.videoHeight")
    check("front.readyState==='ended' && conf.peers.video.track.readyState==='live'")
    page.evaluate("""()=>{window.rear=conf.peers.video.track;
                    return conf.configure({quality:"eco",device:rear.getSettings().deviceId})}""")
    negotiated(True,True,False,False)
    check("rear.readyState==='ended' && conf.peers.video.track.getSettings().deviceId===conf.settings.device")
    wait("conf.peers.video.sender.sender.getParameters().encodings[0].maxBitrate===850000")
    page.evaluate("()=>conf.configure({quality:'hd'})")
    negotiated(True,True,False,False)
    check("!conf.peers.video.sender.sender.getParameters().encodings[0].maxBitrate")
    page.evaluate("()=>conf.stop()")
    # An Android microphone denial must restore speaker playback and must
    # not trigger a second microphone permission request.
    page.evaluate("""async()=>{
      window.denials=0;
      navigator.mediaDevices.getUserMedia=async()=>{denials++; throw Error('permission denied')};
      await conf.configure({mic:true,speaker:true});
    }""")
    negotiated(True,False,True,False)
    check("denials===1 && errors.at(-1).includes('micrófono')")
    page.evaluate("()=>conf.stop()")
    # Simulate the user leaving while a camera permission prompt is pending.
    page.evaluate("""async()=>{
      const clone=fakeSource.clone();
      navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>window.allowLater=()=>resolve(clone));
      const pending=conf.configure({camera:true}); await Promise.resolve(); conf.stop(); allowLater();
      await pending;
      window.released=clone.getTracks().every(t=>t.readyState==='ended');
    }""")
    check('released && sessions.every(s=>s.readyState===3)')
    check('failures.length===0')
    browser.close()
    print('OK • local WebRTC negotiating desktop, camera, audio, mute, reconnect and privacy',
          '(SDP only)' if signaling else '(with media)')
