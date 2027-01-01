"""Host-side Play policy, document limits and two shared-storage WebView simulations.

Run after CIELO_UNSIGNED=1 ./build.sh. Requires Python Playwright, Chromium and JDK 17+.
No device, real shortcut, network connection or signing identity is used.
"""
from os import getenv, pathsep
from pathlib import Path
from shutil import which
from subprocess import run
from sys import executable
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
app = root / 'app/src/main'
java = app / 'java/dev/cielo/kvm'
assets = app / 'assets'
sdk = Path(getenv('ANDROID_HOME', getenv('ANDROID_SDK_ROOT', '/tmp/cielo-sdk')))
cache = Path(getenv('XDG_CACHE_HOME', Path.home() / '.cache')) / 'cielo-kvm'
dependencies = [cache / s.split('/')[-1] for s in (root/'tools/dependencies.lock').read_text().splitlines()]

run([executable, root / 'tests/audio_routes.py'], check=True)

android = '{http://schemas.android.com/apk/res/android}'
tasks = ElementTree.parse(app/'AndroidManifest.xml').findall('application/activity')
session = next(task for task in tasks if task.get(android+'name') == 'dev.cielo.kvm.SessionActivity')
assert session.get(android+'documentLaunchMode') == 'always'
assert session.get(android+'exported') == 'false'
assert session.get(android+'resizeableActivity') == 'true'

with TemporaryDirectory() as classes:
    cp = pathsep.join(map(str, [classes, *dependencies, sdk/'platforms/android-36/android.jar']))
    run(['java', '-m', 'jdk.compiler/com.sun.tools.javac.Main', '-cp', cp, '-d', classes,
         java/'PortableJson.java', java/'Link.java', root/'tests/AndroidSessionTest.java'], check=True)
    run(['java', '-ea', '-cp', cp, 'dev.cielo.kvm.AndroidSessionTest'], check=True)

origin = 'https://cielo.invalid/'
errors = []
bridge = """
window.ops=[];
window.CieloNative={
  deviceFeatures:()=>JSON.stringify({httpsOnly:true,multiSession:true,pinShortcut:true,audioRoutes:true}),
  takeShortcut:()=>window.shortcut ?? null,
  keepDisplay(value){window.snapshot=value},
  takeDisplay(){const state=window.snapshot;window.snapshot=null;return state},
  post(text){
    const op=JSON.parse(text);
    ops.push(op);
    if (!op.id) return;
    if (["audioRoutes","selectAudioRoute"].includes(op.op)) {
      const devices=[{id:"r1",kind:"bluetooth",label:"Test headset"}];
      const selected=op.device || "";
      const state={supported:true,devices,current:selected,selected,status:selected?"active":"auto"};
      if (selected && window.deferBluetooth) {
        return setTimeout(()=>{
          receive("reply",op.id,{...state,current:"",status:"pending"},"");
          window.connectHeadset=()=>receive("audioRoutesChanged",state);
        },1);
      }
      return setTimeout(()=>receive("reply",op.id,state,""),1);
    }
    const provider=op.host?.includes("jet")?"jet":"gl";
    setTimeout(()=>receive("reply",op.id,{ok:true,provider},""),1);
  }, drop(){}, send(){}, socket(){}
}
"""
adapters = """()=>{
  window.startHID = () => testHID();
  window.Conference = class {constructor(){this.peers={};this.settings={}} async configure(o){this.settings=o}
    async repairAudio(){this.repairs=(this.repairs||0)+1}
    async refreshMicrophone(){this.reopened=true}
    stop(){}};
  window.JetSession = class {
    constructor(){this.settings={};this.peers={}}
    status(){return "ready"}
    async configure(opts){this.settings=opts}
    releaseAll(){} stop(){}
  };
}"""

def route(req):
    assert req.request.url.startswith(origin)
    file = assets / req.request.url[len(origin):]
    assert file.parent == assets and file.is_file(), file
    req.fulfill(path=file)

def new_window(context):
    page = context.new_page()
    page.set_default_timeout(18000)
    page.add_init_script(bridge)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(origin+"index.html")
    page.evaluate(adapters)
    return page

def sign_in(page, host, system):
    page.fill("#host", host)
    page.evaluate("os=>selectOS(os,true)", system)
    page.click("#join")
    page.fill("#pass", "fake-secret")
    page.click("#join")
    wait_until(page, "online && !busy")

def identity(page):
    return page.evaluate("[online,provider,profiles[profileKey()]?.host,targetOS,net]")

def rebuild(page):
    flags, snapshot = page.evaluate("[detachAndroidDisplay(),snapshot]")
    assert flags > 0 and 'fake-secret' not in snapshot and 'pending-dex' not in snapshot
    page.reload()
    page.evaluate(adapters)
    page.evaluate("([state,flags])=>{window.snapshot=state;restoreAndroidDisplay(flags)}", [snapshot, flags])
    wait_until(page, "online")
    assert not page.evaluate("ops.some(a=>['probe','login'].includes(a.op))")

# Chromium enforces the app CSP on Playwright's repeated in-page eval.
# Poll from the test process without relaxing the WebView policy.
def wait_until(page, expression):
    for _ in range(120):
        if page.evaluate(expression):
            return
        page.wait_for_timeout(100)
    raise AssertionError("Timed out waiting for " + expression)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=getenv('CHROME_BIN') or which('chromium'), args=['--no-sandbox'])
    context = browser.new_context(locale="es-ES", viewport={"width": 410, "height": 820})
    context.route("**/*", route)
    first = new_window(context)
    first.fill("#host", "http://jet.local")
    first.click("#join")
    wait_until(first, "document.getElementById('connectMsg').textContent.includes('HTTPS')")
    assert not first.evaluate("ops.some(a=>a.op==='probe')")
    sign_in(first, "comet.local", "win")
    first.click("#t-sliders")
    first.click("#newSession")
    assert first.evaluate("ops.filter(a=>a.op==='newSession').length") == 1
    first.evaluate("()=>{if(activeView) dismiss()}")
    first.click("#pick-mic")
    first.get_by_text("Bluetooth · Test headset", exact=True).click()
    wait_until(first, "document.querySelectorAll('#audioPicker [aria-pressed=true]')[0]?.textContent.includes('Test headset')")
    assert not first.evaluate("want.mic || want.speaker || ops.some(a=>a.op==='selectAudioRoute')")
    first.click("#close")
    first.evaluate("window.deferBluetooth=true")
    first.click("#t-mic")
    wait_until(first, "typeof window.connectHeadset==='function'")
    first.click("#t-speaker")
    assert first.evaluate("!want.mic && !want.speaker && ops.filter(a=>a.op==='selectAudioRoute').length===1")
    first.evaluate("()=>{window.deferBluetooth=false; connectHeadset()}")
    wait_until(first, "want.mic && call.settings.mic && want.speaker && call.settings.speaker")
    first.evaluate("()=>{want.camera=true; return applyMedia()}")
    first.evaluate("()=>receive('release')")
    assert first.evaluate("want.speaker && want.camera && want.mic && call.settings.mic")
    first.evaluate("""()=>receive('audioRoutesChanged',{supported:true,devices:[],selected:'r1',current:'',status:'missing'})""")
    assert first.evaluate("document.getElementById('sound').volume===0")
    first.evaluate("()=>{document.hasFocus=()=>false}")
    first.evaluate("""()=>receive('audioRoutesChanged',{supported:true,devices:[{id:'r1',kind:'bluetooth',label:'Test headset'}],
      selected:'r1',current:'r1',status:'active'})""")
    assert first.evaluate("document.getElementById('sound').volume===1 && !call.reopened && want.mic")
    first.evaluate("()=>{document.hasFocus=()=>true; window.dispatchEvent(new Event('focus')); delete document.hasFocus}")
    assert first.evaluate("call.reopened && want.mic")
    first.click("#pick-speaker")
    first.click("#repairAudio")
    wait_until(first, "call.repairs===1 && call.settings.camera && call.settings.mic && call.settings.speaker")
    first.evaluate("suspendAndroidInput()")
    assert first.evaluate("ops.some(a=>a.op==='releaseAudioRoute') && !activeView && !JSON.stringify(localStorage).includes('Test headset')")
    assert not first.evaluate("want.speaker||want.camera||want.mic")
    # A display move cannot transfer a live typing job to a different
    # WebView. Back cancels the queue without disconnecting the session.
    first.evaluate("()=>{if (activeView) dismiss(); actual.video=true; sync()}")
    first.click("#t-keyboard")
    first.click("#liveToggle")
    first.keyboard.insert_text("🎈pending-dex")
    wait_until(first, "LiveKeyboard.busy")
    first.evaluate("suspendAndroidInput()")
    assert first.evaluate("detachAndroidDisplay()===-1 && typeof snapshot==='undefined'")
    assert not first.evaluate("JSON.stringify([ops,localStorage]).includes('pending-dex')")
    first.evaluate("receive('back')")
    assert first.evaluate("online && LiveKeyboard.enabled && !LiveKeyboard.busy")
    second = new_window(context)
    sign_in(second, "jet.local", "mac")
    third = new_window(context)
    sign_in(third, "other.local", "linux")
    # New windows replace the last-used provider and profile, even within the same LAN.
    for page in (first, second, third):
        rebuild(page)
        assert identity(first) == [True, "gl", "comet.local", "win", "lan"]
        assert identity(second) == [True, "jet", "jet.local", "mac", "lan"]
        assert identity(third) == [True, "gl", "other.local", "linux", "lan"]
        assert first.evaluate("LiveKeyboard.enabled && !LiveKeyboard.busy")
        assert all(not p.evaluate("LiveKeyboard.enabled") for p in (second, third))
    launcher = new_window(context)
    launcher.click("#hub")
    launcher.click("#newSession")
    assert launcher.evaluate("ops.some(a=>a.op==='newSession')")
    launcher.click("#library")
    launcher.locator(".savedRow .round").first.click()
    launcher.click("#pinShortcut")
    launcher.fill("#contents input", "Office")
    launcher.click("#contents button.primary")
    assert launcher.evaluate("ops.find(a=>a.op==='pinShortcut')") == {
        "op":"pinShortcut","host":"other.local","network":"lan","label":"Office",
        "id": launcher.evaluate("ops.find(a=>a.op==='pinShortcut').id")
    }
    launcher.evaluate("openAndroidShortcut(JSON.stringify({host:'gone.local',network:'lan'}))")
    assert not launcher.evaluate("ops.some(a=>a.op==='probe')")
    launcher.evaluate("""()=>{
        window.shortcut=JSON.stringify({host:'jet.local', network:'lan'});
        restoreAndroidDisplay(0);
    }""")
    launcher.wait_for_selector("#pass")
    assert launcher.evaluate("ops.find(a=>a.op==='probe').host") == "jet.local"
    assert not launcher.evaluate("ops.some(o=>o.op==='login')")
    assert not errors, errors
    browser.close()
    print('OK • session menus, camera/audio pause, isolated DeX rebuilds, launcher and verified sign-in')
