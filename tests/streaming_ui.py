"""Simulate an inbound stream, degraded network and concurrent viewer on both providers."""
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / "app/src/main/assets"
fixture = """
window.writes=[];
window.remoteQuality={fps:30,kbps:4100};
window.jetQuality=1;
window.CieloNative={
  deviceFeatures(){return "{}"},
  post(raw){
    const msg=JSON.parse(raw);
    if (!msg.id) return;
    let data={};
    if(msg.action==="stream") {
      data={params:{desired_fps:remoteQuality.fps,h264_bitrate:remoteQuality.kbps}};
      if(window.holdRead) {
        window.holdRead=false;
        window.releaseRead=()=>receive("reply",msg.id,data,"");
        return;
      }
    }
    if(msg.action==="video") writes.push(remoteQuality={kbps:msg.kbps,fps:msg.fps});
    receive("reply",msg.id,data,"");
  }
};
"""
simulate = """
device=>{
  window.elapsed=0;
  const set=window.setTimeout;
  window.setTimeout=(fn,ms,...args)=>{
    if (fn.name==="poll" && (ms===500 || ms===2000)) {window.pollQuality=fn;return 0}
    return set(fn,ms,...args);
  };
  window.background=false;
  Object.defineProperty(document,"hidden",{get(){return background}});
  performance.now=()=>elapsed;
  window.receiver={track:{kind:"video"},jitterBufferTarget:null};
  const report={id:"v",type:"inbound-rtp",kind:"video",timestamp:0,bytesReceived:0,framesPerSecond:30,
    jitter:0.005,packetsLost:0,packetsReceived:0};
  const pc={getReceivers:()=>[receiver],getStats:async()=>new Map([["v",{...report}]])};
  window.advance=async(n,lost)=>{
    for (let i=0;i<n;i++){
      report.timestamp=elapsed+=2000;
      report.bytesReceived+=500000;
      report.packetsReceived+=100-lost;
      report.packetsLost+=lost;
      await pollQuality();
    }
  };
  window.startHID=()=>testHID();
  window.Conference=class {
    constructor(args){this.args=args;this.peers={video:{pc}}}
    async configure(s){this.settings=s;this.args.onState({video:true,ready:true})}
    status(){return "ready"}
    releaseAll(){}
    stop(){}
  };
  window.JetSession=class extends Conference {
    async rpc(name,params){
      if(name==="getStreamQualityFactor") {
        if (window.holdRead) {
          window.holdRead=false;
          await new Promise(resolve=>{window.releaseRead=resolve});
        }
        return jetQuality;
      }
      if(name==="setStreamQualityFactor") writes.push(jetQuality=params.factor);
      if(name==="getUsbDevices") return {camera:true,microphone:true};
    }
  };
  provider=device;
  profiles[profileKey()]={host:"sample.local"};
  start(false);
}
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"),
                                 args=["--no-sandbox"])
    for provider in ("gl", "jet"):
        page = browser.new_page(locale="en-US", viewport={"width": 320, "height": 710})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("https://cielo.invalid/**", lambda route: route.fulfill(
            path=assets / route.request.url.split("/")[-1]))
        page.add_init_script(fixture)
        page.set_default_timeout(4500)
        page.goto("https://cielo.invalid/index.html")
        read, click = page.evaluate, page.click
        read(simulate, provider)
        read("advance(9,5)")
        assert not read("writes.length")
        assert "degraded" in page.get_attribute("#streamHealth","class")
        click("#streamHealth")
        assert "2.00 Mb/s" in page.inner_text("#streamStatus")
        assert page.input_value("#streamMode") == "custom"
        assert read('$("sheet").scrollWidth<=$("sheet").clientWidth+1')
        page.select_option("#streamMode","auto")
        click("#streamApply")
        assert "everyone" in page.inner_text("#contents")
        click("#close")
        read("advance(10,0)")
        assert not read("writes.length")
        def apply(mode):
            click("#streamHealth")
            page.select_option("#streamMode",mode)
            click("#streamApply")
            click("#contents .primary")
        apply("auto")
        read("advance(6,5)")
        assert read("writes.length") == 1
        read("advance(1,5)")
        assert read("writes") == ([{"fps":30,"kbps":4500},{"fps":15,"kbps":1500}]
                                   if provider=="gl" else [0.5,0.1])
        read("background=true; advance(10,0)")
        assert read("writes.length") == 2
        read("background=false; advance(7,0)")
        assert read("writes.length") == 3
        # A different viewer sets their own quality. Don't undo their change.
        read("remoteQuality.kbps=3333; jetQuality=1; advance(8,5)")
        assert read("writes.length") == 3
        click("#streamHealth")
        assert page.input_value("#streamMode") == "custom"
        click("#close")
        apply("fast")
        assert read("receiver.jitterBufferTarget") == 0
        apply("media")
        assert read("receiver.jitterBufferTarget") == 100
        apply("auto")
        click("#streamHealth")
        click("#streamStop")
        assert page.input_value("#streamMode") == "custom"
        click("#close")
        read("advance(10,5)")
        assert read("writes.length") == 6
        apply("auto")
        read("call.peers.video.pc={...call.peers.video.pc}; advance(10,5)")
        assert read("writes.length") == 7
        click("#streamHealth")
        assert page.input_value("#streamMode") == "custom"
        click("#close")
        apply("auto")
        # Cancel while a read of current hardware quality is still outstanding.
        read("window.holdRead=true; window.deferred=advance(8,5); void 0")
        assert read("typeof releaseRead") == "function"
        click("#streamHealth")
        click("#streamStop")
        read("releaseRead(); deferred")
        assert read("writes.length") == 8
        click("#close")
        apply("auto")
        click("#streamHealth")
        click('#contents button:has-text("Apply quality")')
        click("#contents .primary")
        read("advance(10,5)")
        assert read("writes.length") == 10
        read("call.peers.video.pc.getStats=undefined")
        click("#streamHealth")
        assert not page.locator('#streamMode option[value="auto"]').count()
        assert not errors, errors
        page.close()
    browser.close()
print("OK · Streaming consent, recovery, concurrent viewers, presets and peer replacement")
