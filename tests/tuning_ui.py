"""Exercise scheduled input, display geometry and device-specific settings with no hardware."""
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / 'app/src/main/assets'
bridge = """
window.record = {writes:[], layout:{}, requests:[], media:[]};
window.CieloNative = {
  deviceFeatures() {return "{}"},
  post(raw) {
    const a=JSON.parse(raw);
    if (a.op==="layout") record.layout=a;
    if (!a.id) return;
    let result={ok:true};
    if (a.action==="stream")
      result={params:{desired_fps:30,h264_bitrate:4275},limits:{h264_bitrate:{min:1400,max:7700}}};
    if (a.action==="video") record.writes.push(a);
    receive("reply",a.id,result,"");
  }
};
"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"),
                           args=["--no-sandbox"])
    page = b.new_page(locale="en-US", viewport={"width": 360, "height": 740})
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror",lambda error: errors.append(str(error)))
    page.route("https://cielo.invalid/**", lambda route: route.fulfill(
        path=assets / route.request.url.split("/")[-1]))
    page.add_init_script(bridge)
    page.goto("https://cielo.invalid/index.html")
    click = page.click
    read = page.evaluate
    click("#practice")
    click("#t-sliders")
    click("#tuningTool")
    click("#primaryClick")
    click("#fastKeys")
    page.select_option("#scrollDirection","y")
    click("#jiggleTool")
    assert read('document.getElementById("sheet").scrollWidth<=document.getElementById("sheet").clientWidth+1')
    page.fill("#jiggleFrom","22:00")
    page.fill("#jiggleTo","04:00")
    assert "next day" in page.inner_text("#contents")
    page.select_option("#jiggleInterval","30")
    read("""() => {
      const RealDate = Date;
      window.Date = class extends RealDate {
        constructor(...args) { if (args.length) super(...args); else super(2023,0,3,3,30); }
      };
      window.elapsed=0;
      performance.now=()=>elapsed;
      const start=setInterval;
      window.setInterval=(fn,ms,...rest)=>{
        if (ms===1000) window.scheduledTick=fn;
        return start(fn,ms,...rest);
      };
      window.moveEvents=[];
      const move=hid.move;
      hid.move=function(...args){moveEvents.push(args);return move.apply(this,args)};
      window.focused=true;
      document.hasFocus=()=>focused;
    }""")
    click("#jiggleApply")
    assert page.is_visible("#jiggleStatus")
    read("receive('input','move',400,-100)")
    read("receive('input','button','left',true)")
    assert page.inner_text("#lastKey") == "Right click"
    # No jiggle during drag, while unfocused, while a sheet is open or before idle timeout.
    assert read("elapsed+=31000; scheduledTick(); moveEvents.length") == 1
    read("receive('input','button','left',false)")
    assert read("focused=false; elapsed+=31000; scheduledTick(); moveEvents.length") == 1
    assert read("focused=true; elapsed+=29000; scheduledTick(); moveEvents.length") == 1
    assert read("elapsed+=2000; scheduledTick(); moveEvents.length") == 3
    assert read("moveEvents[2]") == [400,-100]
    assert read("moveEvents[1][0]") != 400
    read("receive('input','wheel',0,2)")
    assert "↓" in page.inner_text("#lastKey")
    read("receive('physical','ControlLeft',true);receive('physical','KeyC',true)")
    assert read("keys.held.size") == 0
    assert "C" in page.inner_text("#lastKey")
    read("receive('physical','ControlLeft',false)")
    click("#jiggleStatus")
    assert read("elapsed+=31000; scheduledTick(); moveEvents.length") == 3
    click("#jiggleStop")
    click("#close")
    assert not page.is_visible("#jiggleStatus")
    click("#exit")

    read("""() => {
      window.startHID=()=>testHID();
      window.Conference=class {
        constructor(args){this.args=args;this.peers={};}
        async configure(s){record.media.push(s);this.settings=s;this.args.onState({video:true})}
        stop(){}
      };
      profiles.lan={host:"demo.local"};
      Object.defineProperties($("remote"),{videoWidth:{value:1920},videoHeight:{value:1080}});
      start(false);
    }""")
    assert not page.is_visible("#jiggleStatus")
    click("#t-extra")
    click("#videoTool")
    click("#localRotation button:nth-child(2)")
    assert read("[record.layout.vw,record.layout.vh]") == [1080,1920]
    assert page.input_value("#glKbps") == "4275"
    page.fill("#glKbps","8000")
    click('#contents button:has-text("Apply quality")')
    assert not read("record.writes.length")
    page.fill("#glKbps","3350")
    page.select_option("#glFPS","24")
    click('#contents button:has-text("Apply quality")')
    assert not read("record.writes.length")
    click("#contents .primary")
    assert read("record.writes.map(v=>[v.kbps,v.fps])") == [[3350,24]]
    read("receive('input','move',20,150)")
    assert read("Math.round(parseFloat($('cursor').style.top)*655.35)-32768") == -21
    click("#t-extra")
    click("#videoTool")
    page.select_option("#fecLevel","5")
    click('#contents button:has-text("Apply FEC")')
    click("#contents .primary")
    assert read("record.media.at(-1).fec") == 5
    assert not read("record.media.at(-1).camera")
    assert not errors,errors
    b.close()
print("OK · Scheduled mouse, input controls, rotated pointer and Comet video controls")
