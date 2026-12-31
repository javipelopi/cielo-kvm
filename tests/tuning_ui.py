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
    record.requests.push(a.action || a.op);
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
    page.evaluate("start(true)")
    # Search stays local, handles diacritics, and opens the appropriate
    # submenu from either sheet without pressing an action in that submenu.
    for locale, query in [("es","direccion de desplazamiento"), ("fr","sens de defilement"),
                          ("de","Bildlaufrichtung"), ("en","scroll direction")]:
        read("lang=>{CieloI18n.choose(lang);applyLanguage()}",locale)
        click("#t-extra")
        page.fill("#menuSearch",query)
        assert page.is_visible("#menuMatch0")
        assert read('$("sheet").scrollWidth <= $("sheet").clientWidth + 1')
        page.press("#menuSearch","Enter")
        page.wait_for_selector("#scrollDirection.menuLocated")
        assert page.input_value("#scrollDirection") == "normal"
        click("#close")
    # Each sheet remembers only explicit choices. A result can temporarily
    # expand its parent without revealing anything on the next visit.
    for language, title in [("de","Erweiterte Einstellungen"), ("fr","Réglages avancés"),
                            ("es","Configuración avanzada"), ("en","Advanced settings")]:
        read("lang=>{CieloI18n.choose(lang);applyLanguage()}",language)
        click("#t-sliders")
        assert title in page.inner_text("#advancedToggle")
        assert not read('document.querySelector(".advancedSettings").open')
        page.fill("#menuSearch",title)
        page.press("#menuSearch","Enter")
        page.wait_for_selector("#advancedToggle.menuLocated")
        assert read('document.querySelector(".advancedSettings").open')
        assert read('$("sheet").scrollWidth <= $("sheet").clientWidth + 1')
        assert read('localStorage.getItem("advanced.settings")') is None
        click("#close")
    click("#t-sliders")
    assert page.is_visible("#basicSettings") and page.is_visible("#videoTool")
    assert not page.is_visible(".advancedSettings button")
    page.press("#advancedToggle","Space")
    assert page.is_visible(".advancedSettings button")
    click("#close")
    click("#t-extra")
    assert not page.is_visible(".advancedSettings button")
    click("#close")
    click("#t-sliders")
    assert page.is_visible(".advancedSettings button")
    click("#advancedToggle")
    click("#close")
    click("#t-extra")
    field = page.locator("#menuSearch")
    field.fill("Portuguese")
    click("#menuMatch0")
    assert page.input_value("#layoutSearch") == "Portuguese"
    assert page.is_visible('#layoutResults [data-layout="PT"]')
    assert read("opts.layout") == "ES"
    click("#close")
    click("#t-sliders")
    last_key = page.inner_text("#lastKey")
    field.fill("@")
    click("#menuMatch0")
    assert page.is_visible("#symbolGrid") and page.inner_text("#lastKey") == last_key
    click("#dismissKeys")
    click("#t-sliders")
    field.fill("scroll")
    field.press("ArrowDown")
    assert field.get_attribute("aria-activedescendant") == "menuMatch1"
    field.fill("xxx-nothing-found-test")
    assert page.is_visible(".menuEmpty")
    assert not page.is_visible("#tuningTool")
    field.press("Escape")
    assert page.is_visible("#tuningTool") and not field.input_value()
    field.fill("jiggle")
    click("#menuMatch0")
    assert page.is_visible("#jiggleFrom") and not page.is_visible("#jiggleStatus")
    click("#close")
    click("#t-extra")
    field.fill("right button as primary")
    click("#menuMatch0")
    assert page.get_attribute("#primaryClick","aria-pressed") == "false"
    click("#close")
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
    click("#t-sliders")
    before = read("record.requests.slice()")
    assert not page.is_visible("#advancedVideo")
    click("#advancedToggle")
    assert page.is_visible("#advancedVideo")
    assert read("record.requests") == before
    click("#advancedVideo")
    page.wait_for_selector("#advancedToggle.menuLocated")
    assert page.is_visible("#fecLevel") and page.is_visible("#edidTool")
    assert not read("record.writes.length")
    assert read('localStorage.getItem("advanced.video")') is None
    click("#close")
    click("#t-sliders")
    click("#advancedToggle")
    field.fill("Reset keyboard and mouse")
    before = read("record.requests.slice()")
    click("#menuMatch0")
    page.wait_for_selector(".advancedSettings button.menuLocated")
    assert read("record.requests") == before
    assert read("activeView === 'settings'")
    assert read('localStorage.getItem("advanced.settings")') == 'false'
    field.fill("Camera preview")
    click("#menuMatch0")
    page.wait_for_selector("#contents button.menuLocated")
    assert read("activeView === 'camera' && !want.camera && !opts.noPreview")
    click("#close")
    click("#t-sliders")
    before = read("record.requests.slice()")
    field.fill("OCR")
    assert read("record.requests") == before
    click("#menuMatch0")
    assert read("activeView === 'tools' && !record.requests.includes('ocr')")
    field.fill("FEC")
    assert "Advanced settings" in page.inner_text("#menuMatch0 .sub")
    click("#menuMatch0")
    page.wait_for_selector("#fecLevel.menuLocated")
    assert read("activeView === 'video' && !record.writes.length")
    click("#close")
    click("#t-extra")
    click("#videoTool")
    page.wait_for_selector("#advancedToggle")
    assert not page.is_visible("#fecLevel") and not page.is_visible("#edidTool")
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
    click("#advancedToggle")
    assert page.is_visible("#edidTool")
    page.select_option("#fecLevel","5")
    click('#contents button:has-text("Apply FEC")')
    click("#contents .primary")
    assert read("record.media.at(-1).fec") == 5
    assert not read("record.media.at(-1).camera")
    assert not errors,errors
    b.close()
print("OK · Localized menu search, scheduled mouse, input controls, rotated pointer and Comet video controls")
