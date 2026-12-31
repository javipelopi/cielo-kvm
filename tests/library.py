"""Playwright exercises Mis KVM, detection and credential UI with a local bridge.
Run CHROME_BIN=/path/to/chromium python tests/library.py. No KVM is contacted.
Android Keystore and the biometric sensor are outside this browser fixture.
"""
import os
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / "app/src/main/assets"
secret = "sample-private-value"
pin = "a" * 64
origin = "https://cielo.invalid/"
bridge = """
// Drive the recovery watcher deterministically, without waiting on browser timers.
const schedule = window.setInterval.bind(window);
window.setInterval = (fn, ms, ...args) => {
  if (fn.name === "watch" && ms === 1800) { window.checkRecovery = fn; return 0; }
  return schedule(fn, ms, ...args);
};
window.scenario = {};
window.ops = [];
window.secretWrites = [];
const write = Storage.prototype.setItem;
Storage.prototype.setItem = function(key, value) {
  if (String(value).includes("sample-private-value")) secretWrites.push(key);
  return write.call(this, key, value);
};
window.CieloNative = {
  deviceFeatures() {return JSON.stringify({biometric:scenario.hardware !== false});},
  post(data) {
    const a = JSON.parse(data);
    if (!a.id) return;
    ops.push(a);
    let result = {ok:true}, error = "";
    if (a.op === "route") result = !!scenario.routes?.[a.host];
    if (a.op === "probe") {
      if (scenario.unknown && a.provider === "auto")
        error = "Elige GLKVM o JetKVM manualmente.";
      if (scenario.pair && !a.pin)
        result = {verify:"a".repeat(64), host:a.host};
      if (a.provider === "auto")
        result.provider = a.pin && scenario.changed ? "jet" : (scenario.model || "gl");
    }
    if (a.op === "credential") result = {saved:!!scenario.saved};
    if (a.op === "login") {
      if (scenario.reject) error = "Sesión rechazada.";
      if (a.usePassword && scenario.cancel) error = "Identificación cancelada.";
      if (a.savePassword) result = scenario.approval ? {pending:true} : {ok:true,saved:!scenario.cancel};
    }
    if (a.op === "complete") result = {ok:true,saved:true};
    setTimeout(() => receive("reply",a.id,error ? null : result,error), 3);
  },
  socket(){}, drop(){}, send(){}
};
"""
media = """() => {
    window.startHID = () => testHID();
    window.Conference = class {async configure(){} stop(){}};
    window.JetSession = class {
        constructor(args) { this.settings={}; this.peers={}; this.args=args; }
        status(){return "ready"}
        async configure(opts){this.settings=opts}
        releaseAll(){} stop(){}
    };
}"""


def route_local(route):
    url = route.request.url
    assert url.startswith(origin), url
    src = assets / url[len(origin):]
    assert src.parent == assets and src.is_file(), src
    route.fulfill(path=src)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"),
                                 args=["--no-sandbox"])
    p = browser.new_page(locale='es-ES', viewport={"width": 384, "height": 800})
    p.set_default_timeout(5000)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.route("**/*", route_local)
    p.add_init_script(bridge)
    p.goto(origin + "index.html")
    p.evaluate(media)

    def click(selector):
        p.locator(selector).first.click()

    def tap(text):
        p.locator("#contents button").filter(has_text=text).first.click()

    def mock(**scenario):
        p.evaluate("config=>{window.scenario=config;ops.length=0}", scenario)

    def calls():
        return p.evaluate("ops.filter(a=>['probe','login','complete','credential','forget'].includes(a.op))")

    def profiles():
        return p.evaluate("JSON.parse(localStorage.getItem('library'))")

    def safe():
        assert not errors, errors
        assert p.evaluate("secretWrites") == []
        assert secret not in p.evaluate("JSON.stringify(localStorage)")
        assert pin not in p.evaluate("JSON.stringify(localStorage)")
        assert not p.input_value("#pass")

    def session(model):
        p.wait_for_selector("#exit")
        p.wait_for_function("() => !busy && online")
        assert p.evaluate("provider") == model
        safe()

    def disconnect():
        click("#exit")
        tap("Cerrar sesión")
        p.wait_for_selector("#join")
        p.wait_for_function("() => !busy && !online")
        safe()

    def reload():
        safe()
        p.reload()
        p.evaluate(media)

    def fresh():
        p.evaluate("localStorage.clear()")
        reload()

    # Existing 0.4.0 local/Tailscale preferences migrate once, preserving targets.
    p.evaluate("""() => {
      localStorage.clear();
      localStorage.setItem('profiles', JSON.stringify({
        lan:{host:"comet.local",user:"operador"},'jet.lan':{host:"jet.local"},
        tail:{host:"100.75.1.10"},'jet.tail':{host:"100.75.1.11"}
      }));
      localStorage.setItem('os.lan','"win"');
      localStorage.setItem('os.jet.tail','"android"');
    }""")
    reload()
    initial = profiles()
    assert len(initial) == 4 and p.input_value("#host") == "comet.local"
    assert {i["host"]:i["os"] for i in initial}["100.75.1.11"] == "android"
    assert p.locator("#recentList button").count() == 2
    assert "comet.local" in p.inner_text("#recentList") and "jet.local" in p.inner_text("#recentList")
    assert p.evaluate("currentUser") == "operador" and p.evaluate("targetOS") == "win"
    click("#library")
    assert p.locator(".savedRow").count() == 4
    assert p.locator(".savedRow").filter(has_text="Local").count() == 2
    assert p.locator(".savedRow").filter(has_text="Tailscale").count() == 2
    click("#close")
    reload()
    assert profiles() == initial
    fresh()
    print("OK · Four saved addresses migrated from 0.4.0 without duplicates")

    # Unrecognized devices and provider changes must stop before credential lookup.
    assert p.locator('[data-provider=auto]').get_attribute("aria-pressed") == "true"
    mock(unknown=True)
    p.fill("#host","192.168.1.80")
    assert not p.is_visible("#pass")
    click("#join")
    p.wait_for_selector("#connectMsg")
    assert "manualmente" in p.inner_text("#connectMsg")
    assert [a["op"] for a in calls()] == ["probe"] and "pass" not in calls()[0]
    safe()
    assert p.is_visible("#providers")
    click("[data-provider=gl]")
    assert p.input_value("#host") == "192.168.1.80"
    click("#join")
    p.fill("#pass",secret)
    click("#join")
    session("gl")
    assert calls()[-2]["provider"] == "gl" and calls()[-1]["pass"] == secret
    disconnect()
    fresh()
    mock(pair=True, changed=True)
    p.fill("#host","https://comet.local")
    assert not p.is_visible("#pass")
    click("#join")
    tap("Confiar en Comet")
    p.wait_for_selector("#connectMsg")
    assert "cambiado" in p.inner_text("#connectMsg")
    assert [a["op"] for a in calls()] == ["probe","probe"]
    assert all(a["provider"] == "auto" and "pass" not in a for a in calls())
    assert "pin" not in calls()[0] and calls()[1]["pin"] == pin
    assert not profiles()
    safe()
    print("OK · Fallback to manual model and refusal on a provider change")

    # The password is sent only to login, never to probes, preferences or 2FA polling.
    mock(pair=True, approval=True)
    click("#join")
    tap("Confiar en Comet")
    click("#editUser")
    p.fill("#contents input","operador")
    tap("Guardar")
    p.fill("#pass",secret)
    p.check("#remember")
    click("#join")
    session("gl")
    login = calls()
    assert [a["op"] for a in login] == ["probe","probe","login","complete"]
    assert login[2]["savePassword"] is True and login[2]["user"] == "operador"
    assert [a["op"] for a in login if "pass" in a] == ["login"]
    assert profiles()[0]["unlock"] is True
    disconnect()
    click("#library")
    click('[aria-label="Editar https://comet.local"]')
    p.fill("#contents input","Estudio")
    p.select_option("#contents select","linux")
    tap("Guardar cambios")
    assert "Estudio" in p.inner_text(".savedRow") and "Linux" in p.inner_text(".savedRow")
    click("#close")
    reload()
    mock(saved=True)
    click("#library")
    tap("Estudio")
    session("gl")
    assert p.evaluate("targetOS") == "linux"
    assert "Estudio" in p.inner_text("#target") and "Linux" in p.inner_text("#target")
    click("#target")
    assert p.get_attribute('#sheet [data-os=linux]', "aria-pressed") == "true"
    click("#doneTarget")
    assert [a["op"] for a in calls()] == ["probe","credential","login"]
    assert calls()[1]["action"] == "status" and calls()[1]["user"] == "operador"
    assert calls()[2]["usePassword"] is True and "pass" not in calls()[2]
    assert len(profiles()) == 1
    disconnect()
    mock(saved=True, cancel=True)
    click("#join")
    p.wait_for_selector("#connectMsg")
    assert "cancelada" in p.inner_text("#connectMsg")
    assert "pass" not in calls()[-1]
    safe()
    assert p.is_visible("#pass") and p.input_value("#pass") == ""
    click("#editConnection")
    mock(cancel=True)
    p.fill("#host","192.168.1.82")
    click("#join")
    p.fill("#pass",secret)
    p.check("#remember")
    click("#join")
    session("gl")
    assert profiles()[0]["unlock"] is False and len(profiles()) == 2
    disconnect()
    print("OK · HTTPS pairing, save after approval, biometric unlock and cancellation")

    # HTTP needs explicit consent, and never consults a saved secret.
    mock(model="jet",saved=True)
    p.fill("#host","http://jet.local")
    assert not p.is_visible("#rememberLine")
    click("#join")
    tap("Cancelar")
    assert not calls()
    click("#join")
    tap("Conectar por HTTP")
    p.wait_for_selector("#pass")
    assert not p.is_visible("#rememberLine")
    click("#join")
    session("jet")
    assert [a["op"] for a in calls()] == ["probe","login"]
    assert calls()[0]["allowHttp"] is True and "usePassword" not in calls()[1]
    assert not profiles()[0]["unlock"]
    disconnect()
    mock(model="jet",hardware=False)
    p.fill("#host","https://jet-secure.local")
    click("#join")
    p.wait_for_selector("#pass")
    assert not p.is_visible("#rememberLine")
    click("#join")
    session("jet")
    assert [a["op"] for a in calls()] == ["probe","login"]
    disconnect()
    print("OK · Explicit JetKVM HTTP and devices without eligible biometrics")

    # Add two custom names on the other network without initiating a probe.
    mock()
    click("#options summary")
    click("[data-net=tail]")
    for address, name in [("100.97.12.5","Oficina"),("100.97.12.6","Taller")]:
        p.fill("#host",address)
        click("#library")
        p.fill("#contents input",name)
        tap("Guardar dirección")
        click("#close")
    assert len([d for d in profiles() if d["network"]=="lan"]) == 4
    assert len([d for d in profiles() if d["network"]=="tail"]) == 2
    assert not calls()
    reload()
    click("#library")
    assert p.locator(".savedRow").count() == 6
    click('[aria-label="Editar Taller"]')
    tap("Abrir en el formulario")
    assert p.input_value("#host") == "100.97.12.6"
    click("#library")
    click('[aria-label="Editar Taller"]')
    click("#forget")
    tap("Cancelar")
    assert not calls() and len(profiles()) == 6
    click("#library")
    click('[aria-label="Editar Taller"]')
    click("#forget")
    tap("Olvidar")
    p.wait_for_function("() => !busy && activeView === 'library'")
    assert len(profiles()) == 5 and calls()[0]["op"] == "forget"
    assert calls()[0]["host"] == "100.97.12.6"
    click("#close")
    reload()
    assert len(profiles()) == 5
    safe()
    print("OK · Multiple profiles per network, edit, address-only save and confirmed removal")

    # Never send an empty login just because the user selected a saved address.
    mock()
    p.locator("#recentList button").filter(has_text="Oficina").click()
    p.wait_for_selector("#pass")
    assert [a["op"] for a in calls()] == ["probe"]
    assert p.inner_text("#authHost") == "100.97.12.5"
    p.fill("#pass",secret)
    p.evaluate("receive('back')")
    assert p.input_value("#host") == "100.97.12.5" and not p.is_visible("#pass")
    safe()
    assert [a["op"] for a in calls()] == ["probe"]
    print("OK · Selecting a saved address waits for input and Back clears the secret")

    fresh()
    p.fill("#host","100.101.102.103")
    assert p.evaluate("net") == "tail"
    p.fill("#host","kvm.test.ts.net")
    assert p.evaluate("net") == "tail"
    p.fill("#host","100.128.0.1")
    assert p.evaluate("net") == "lan"
    p.fill("#host","station.local")
    click("#targetPicker")
    click("#sheet [data-os=win]")
    click("#targetLayout")
    p.fill("#layoutSearch","Suizo")
    click("#sheet [data-layout=CH]")
    click("#doneTarget")
    click("#options summary")
    for choice in ("net=tail", "provider=jet", "net=lan", "provider=auto"):
        click(f"[data-{choice}]")
        assert p.input_value("#host") == "station.local"
        assert p.inner_text("#selectedTarget") == "Windows · CH"
    assert not calls()
    print("OK · Tailscale inference and manual network/model changes preserve drafts")

    mock(model="jet", reject=True)
    click("#join")
    p.wait_for_selector("#pass")
    click("#help")
    assert "WebRTC (FEC)" not in p.inner_text("#contents")
    click("#close")
    p.fill("#pass",secret)
    click("#join")
    p.wait_for_selector("#connectMsg")
    assert p.is_visible("#pass") and p.input_value("#pass") == ""
    assert p.inner_text("#authHost") == "station.local"
    assert [a["op"] for a in calls()] == ["probe","login"]
    mock(model="jet")
    p.fill("#pass",secret)
    click("#join")
    session("jet")
    assert [a["op"] for a in calls()] == ["login"]
    disconnect()
    # A manual override must not replace an existing profile or reuse its password.
    before = profiles()
    mock()
    click("#options summary")
    click("[data-provider=gl]")
    click("#library")
    assert not p.is_visible("#contents input")
    click("#close")
    click("#join")
    p.wait_for_selector("#connectMsg")
    assert not calls() and profiles() == before
    safe()
    print("OK · Retry on the verified device, contextual help and saved model protection")
    # A linked device keeps one profile, separate users and independent trust.
    fresh()
    p.evaluate("""() => {
      const a={name:"Desk",host:"desk.local",network:"lan",provider:"gl",mode:"auto",os:"linux",layout:"CH",unlock:true,user:"operator"};
      const b={...a,name:"Remote",host:"desk.ts.net",network:"tail",unlock:false,user:"other",os:"mac",layout:"DE"};
      save("library",[a,b]);
      save(CieloTuning.storageKey(a),{right:true,axis:"x",rate:12,fec:5,buffer:0});
      save(CieloTuning.storageKey(b),{right:false,fec:15,buffer:100});
      for(const [d,offset] of [[a,.01],[b,.02]]) {
        save(pointerPrefix(d)+"linux.1920x1080",{active:"Screen",items:[{name:"Screen",fit:[{scale:1,offset},{scale:1,offset}]}]});
      }
      updateLibrary();
    }""")
    mock()
    click("#library")
    click('[aria-label="Editar Desk"]')
    click("#linkAddress")
    p.fill("#peerHost","http://other.local")
    click("#contents .primary")
    p.wait_for_selector("#toast")
    assert not p.evaluate("savedList().some(x=>x.peer)")
    tap("Remote")
    tap("Vincular direcciones")
    p.wait_for_selector("#unlinkAddress")
    assert not calls()
    assert p.evaluate("()=>{const t=get('tuning.tail.gl.desk.ts.net');return t.right && t.axis==='x' && t.rate===12 && t.fec===15 && t.buffer===100}")
    assert p.evaluate("CieloBackup.collect().devices.every(d=>d.peer && d.layout==='CH' && !d.user && !d.unlock)")
    assert p.evaluate("savedList().every(d=>readAlignments(pointerPrefix(d)+'linux.1920x1080').items.length===2)")
    click("#close")
    reload()
    mock(routes={"desk.ts.net": True}, saved=True)
    click("#library")
    assert p.locator(".savedRow").count()==1
    tap("Desk")
    p.wait_for_selector("#pass")
    assert p.inner_text("#authHost")=="desk.ts.net"
    assert len(calls())==1 and calls()[0]["host"]=="desk.ts.net"
    assert p.evaluate("ops.filter(x=>x.op==='route').length===2 && currentUser==='other' && activeLayout()==='CH'")
    p.fill("#pass",secret)
    click("#join")
    session("gl")
    p.evaluate("setLayout('US')")
    assert all(d["layout"]=="US" for d in profiles())
    # No automatic handoff while transferring. Recovery must sign in at the new origin.
    mock(routes={"desk.local": True})
    p.evaluate("""() => {
       window.now=Date.now();
       Date.now=()=>window.now;
       hid.status=()=>"closed";
       actual.video=false;
       usbBusy=true;
    }""")
    p.evaluate("usbBusy=false; checkRecovery(); window.now+=10000; checkRecovery()")
    assert p.evaluate("online && !ops.some(x=>x.op==='route')")  # Terminal close yields control.
    p.evaluate("hid.status=()=>'offline'; usbBusy=true; checkRecovery(); window.now+=10000; checkRecovery()")
    assert p.evaluate("online && !ops.some(x=>x.op==='route')")
    p.evaluate("usbBusy=false; checkRecovery()")
    p.wait_for_selector("#pass")
    assert p.inner_text("#authHost")=="desk.local"
    assert all(x["op"]!="login" for x in calls())
    safe()
    click("#editConnection")
    reload()
    mock(routes={"desk.local": True})
    click("#library")
    click('[aria-label="Editar Desk"]')
    click("#testRoutes")
    p.wait_for_selector("#testRoutes:enabled")
    assert "ms" in p.inner_text("#only-lan")
    assert "Sin respuesta" in p.inner_text("#only-tail")
    mock(routes={"desk.local": True})
    click("#only-tail")
    p.wait_for_selector("#pass")
    assert p.inner_text("#authHost")=="desk.ts.net"
    assert p.evaluate("!allowHandoff && !ops.some(x=>x.op==='route')")
    click("#editConnection")
    click("#options summary")
    click("[data-net=lan]")
    assert p.input_value("#host")=="desk.local" and p.evaluate("currentUser")== "operator"
    click("#library")
    click('[aria-label="Editar Desk"]')
    click("#unlinkAddress")
    assert p.locator(".savedRow").count()==2
    assert all("peer" not in x for x in profiles())
    assert sorted(x["user"] for x in profiles())==["operator","other"]
    safe()
    print("OK · Linked verified routes, calibration, layout, independent sign-in, failover and manual selection")
    browser.close()
