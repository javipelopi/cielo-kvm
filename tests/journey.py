"""Exercise the offline lab, setup, support, settings and recovery UI without hardware."""
import json
import os
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / "app/src/main/assets"
origin = "https://cielo.invalid/"
# Chromium enforces the app CSP on Playwright's repeated in-page eval.
# Poll from the test process without relaxing the WebView policy.
def wait_until(page, expression):
    for _ in range(120):
        if page.evaluate(expression):
            return
        page.wait_for_timeout(100)
    raise AssertionError("Timed out waiting for " + expression)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or which("chromium"),
                                args=["--no-sandbox"])
    page = browser.new_page(locale="en", viewport={"width": 384, "height": 830})
    page.set_default_timeout(18000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    def route(req):
        assert req.request.url.startswith(origin)
        path = assets / req.request.url[len(origin):]
        assert path.parent == assets and path.is_file(), path
        req.fulfill(path=path)
    page.route("**/*",route)
    page.add_init_script("""window.ops=[];window.CieloNative={
      deviceFeatures:()=>JSON.stringify({multiSession:true,httpsOnly:true}),
      post(raw) {
        const a=JSON.parse(raw);ops.push(a);
        if (!a.id) return;
        let r={ok:true},err="";
        if (a.op==="updateInfo") r={channel:"play",installed:"0.9.0",target:"Android"};
        if (a.op==="probe") {
          r.provider="gl";
          if (window.fail) err="Certificate changed on private.kvm";
        }
        if (a.op==="login") err="Refused test password";
        if (a.op==="loadJSON") r={text:window.backupText};
        if (a.op==="saveJSON") window.saved=JSON.parse(a.text);
        setTimeout(()=>receive("reply",a.id,r,err),2);
      },socket(){},send(){},drop(){}
    };""")
    page.goto(origin+"index.html")
    click=page.click
    val=page.evaluate
    # Mock only the host operations. Settings and search must never trigger
    # a release lookup or pass a KVM address, download URL or path to the host.
    for channel in ("play", "managed", "apk", "desktop"):
        page.reload()
        val("""channel => {
          window.CieloNative.post = raw => {
            const cmd = JSON.parse(raw);
            if (!cmd.id) return;
            ops.push(cmd);
            const reply = result => receive("reply",cmd.id,result,"");
            if (cmd.op === "updateInfo") reply({channel,installed:"0.9.0",
              target:channel==="desktop"?"Linux x64":"Android"});
            if (cmd.op === "openStore") reply({});
          };
        }""", channel)
        click("#hub")
        click("#updates")
        page.wait_for_selector("#contents .featureNote")
        assert val("ops.filter(a=>a.id).map(a=>a.op)") == ["updateInfo"]
        if channel == "managed":
            assert not page.locator("#contents button").count()
            continue
        click("#checkUpdate")
        val('receive("reply",ops.at(-1).id,null,"offline")')
        assert "try again" in page.inner_text("#contents")
        if channel == "play":
            click("#checkUpdate")
            val('receive("reply",ops.at(-1).id,{available:false,storeOnly:true,version:""},"")')
            click("#openStore")
            assert val("ops.at(-1).op") == "openStore"
        click("#checkUpdate")
        val('receive("reply",ops.at(-1).id,{available:false,version:"0.9.0"},"")')
        assert not page.locator("#downloadUpdate").count()
        click("#checkUpdate")
        click("#close")
        click("#hub")
        val('play=>receive("reply",ops.at(-1).id,{available:true,version:play?"":"0.10.0",size:1500000},"")',
            channel == "play")
        assert val('activeView==="hub"')
        click("#updates")
        assert ("Update available" if channel == "play" else "0.10.0") in page.inner_text("#contents")
        assert "Update and restart" in page.inner_text("#downloadUpdate")
        assert "close all sessions" in page.inner_text("#contents")
        assert not val('ops.some(a=>a.op==="downloadUpdate")')
        click("#downloadUpdate")
        assert val('ops.at(-1).op==="downloadUpdate"')
        assert not page.locator("#downloadUpdate").count()
        if channel == "desktop":
            val('receive("reply",ops.at(-1).id,{cancelled:true,verificationFailed:true},"")')
            assert "couldn’t verify the update" in page.inner_text("#contents")
            assert "free space" not in page.inner_text("#contents")
            assert not page.locator("#downloadUpdate").count()
            click("#checkUpdate")
            val('receive("reply",ops.at(-1).id,{available:true,version:"0.10.0",size:1500000},"")')
            click("#downloadUpdate")
        if channel != "play":
            val('receive("reply",ops.at(-1).id,{cancelled:true},"")')
            click("#downloadUpdate")
            val('receive("updateProgress",23,100)')
            click("#close")
            click("#hub")
            click("#updates")
            assert val('$("updateProgress").value') == 23
        val('receive("reply",ops.at(-1).id,{},"")')
        assert "Restarting Cielo" in page.inner_text("#contents")
        assert val("ops.filter(a=>a.id).every(a=>Object.keys(a).length===2)")
    print("OK · Update and restart, Play fallback, managed installs, retry, cancellation and progress")
    page.reload()
    click("#firstRun")
    page.select_option("#contents select:first-of-type", "tail")
    click("#guideNext")
    page.fill("#contents input","alice:password@bad.test")
    click("#guideNext")
    assert page.is_visible("#contents input")
    page.fill("#contents input","my-private.ts.net")
    click("#guideNext")
    page.select_option("#contents select:first-of-type","win")
    click("#targetLayout")
    page.fill("#layoutSearch","US")
    page.press("#layoutSearch","Enter")
    assert val("$('targetLayout').dataset.current==='US'")
    click("#guideNext")
    page.wait_for_selector("#pass")
    assert val("net==='tail' && targetOS==='win' && opts.winLayout==='US'")
    page.fill("#pass","unique-sample-private-value")
    click("#join")
    click("#troubleshoot")
    assert "local password" in page.inner_text("#contents")
    click("#report")
    click("#contents .primary")
    wait_until(page, "window.saved?.state==='login'")
    report=json.dumps(val("saved"))
    for token in ["my-private","private-value","Refused","login-local","alice"]:
        assert token not in report
    click("#editConnection")
    page.fill("#host","http://jet.local")
    old=val("ops.length")
    click("#join")
    page.wait_for_selector("#connectMsg")
    assert "HTTPS" in page.inner_text("#connectMsg")
    assert not val("ops.slice("+str(old)+").some(a=>a.op==='probe')")
    page.fill("#host","private.kvm")
    val("window.fail=true")
    click("#join")
    click("#troubleshoot")
    assert "fingerprint" in page.inner_text("#contents")
    click("#close")
    click("#hub")
    click("#newSession")
    wait_until(page, "ops.some(x=>x.op==='newSession')")
    print("OK · Guided Tailscale login, transport policy, targeted troubleshooting and anonymous report")
    val("""() => {
      const item={network:"lan",provider:"gl",host:"desk.local",user:"sensitive-account",
        name:"Office",unlock:true,mode:"auto",os:"mac",secret:"sensitive-credential"};
      save("library",[item]);
      save("pointer.gl.desk.local@mac.1920x1080",{active:"Work",items:[{name:"Work",
        fit:[{scale:1,offset:.01},{scale:.9,offset:.1}]}]});
      save("custom.shortcuts",[["Test","Ctrl K","ControlLeft KeyK"]]);
      save("tuning.lan.gl.desk.local",{rate:10,armed:true,schedule:{start:"20:00",end:"04:30",days:[6]}});
      save("sessionToken","sensitive-token");
      Object.assign(opts,{layout:"ES",linuxLayout:"US-INTL",winLayout:"DE",biosLayout:"invalid",device:"sensitive-camera"});
    }""")
    click("#hub")
    click("#privacy")
    click("#backup")
    wait_until(page, "window.saved.format==='cielo-settings'")
    data=val("saved")
    assert "sensitive-" not in json.dumps(data)
    assert "unlock" not in json.dumps(data) and "armed" not in json.dumps(data)
    assert data["options"]["layout"]=="ES"
    assert data["options"]["linuxLayout"]=="US-INTL" and data["options"]["winLayout"]=="DE"
    assert "biosLayout" not in data["options"]
    val("""() => {
      window.backupText=JSON.stringify(saved);
      delete opts.linuxLayout; delete opts.biosLayout; delete opts.winLayout;
      localStorage.clear();
      save("library",[{name:"Other",os:"win",provider:"gl",host:"second.local",network:"lan",mode:"auto",unlock:true}]);
    }""")
    click("#restore")
    click("#contents .primary")
    assert val("savedList().length===2 && savedList()[0].unlock && !savedList()[1].unlock")
    assert val("get('custom.shortcuts')[0][2]")== "ControlLeft KeyK"
    assert val("get('pointer.gl.desk.local@mac.1920x1080').active")=="Work"
    assert val("get('tuning.lan.gl.desk.local').rate")==10
    assert val("opts.winLayout==='DE' && get('opts').linuxLayout==='US-INTL'")
    val("window.backupText=JSON.stringify({...saved,alignment:{'uiLanguage':{}}})")
    click("#hub")
    click("#privacy")
    click("#restore")
    wait_until(page, "document.getElementById('toast').textContent.includes('Invalid')")
    assert val("localStorage.getItem('uiLanguage')") is None
    click("#close")
    print("OK · Preferences round trip, credential exclusions and invalid import rejected")
    val("ops.length=0")
    page.evaluate("start(true)")
    click("#t-sliders")
    page.fill("#menuSearch", "updates")
    click("#menuMatch0")
    assert val('activeView==="updates" && !ops.some(a=>a.op==="checkUpdate")')
    click("#close")
    click("#t-usb")
    click("#contents button:has-text('Cielo-Live.iso')")
    click("#demoEject")
    click("#close")
    click("#t-extra")
    click("#videoTool")
    page.select_option("#demoRate","8")
    click("#demoApply")
    assert "8 Mb/s" in page.inner_text(".practiceBadge")
    click("#t-sliders")
    click("#contents button:has-text('Pointer challenge')")
    for x,y in [(18,21),(82,21),(82,78),(18,78)]:
        val("""([x,y])=>{appEvent("input","move",x*655.35-32768,y*655.35-32768);
          appEvent("input","button","left",true);appEvent("input","button","left",false);}""",[x,y])
    assert not page.is_visible(".practiceMarker")
    assert not val("ops.some(x=>['probe','login','upload','mount','export','gl','socket'].includes(x.op))")
    click("#exit")
    val("""() => {
      window.hidCount=0;
      window.startHID=()=>{window.hidCount++;return testHID()};
      window.Conference=class {peers={};configure(){return Promise.resolve()} stop(){}};
      start(false);
      want.camera=want.mic=true;
      window.dispatchEvent(new Event("online"));
    }""")
    wait_until(page, "window.hidCount>=2")
    assert val("window.hidCount")==2, (errors, val("[window.hidCount,online,provider,activeView,busy,navigator.onLine,document.hidden]"))
    assert val("online && !want.camera && !want.mic")
    val("usbBusy=true")
    click("#t-sliders")
    click("#health")
    click("#recover")
    assert val("hidCount") == 2
    assert not val("ops.some(x=>['probe','login','mount','upload'].includes(x.op))")
    assert not errors, errors
    browser.close()
    print("OK · Offline hardware simulations and network resume without credential, media or USB replay")
