"""Exercise the guided assistant with real web assets and isolated local fixtures."""
import json
import os
from datetime import date
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
assets = root / "app/src/main/assets"
version = (root / "release/version.txt").read_text().strip()
origin = "https://cielo.invalid/"
errors = []

bridge = """
window.ops = [];
window.CieloNative = {
  deviceFeatures: () => JSON.stringify(window.features),
  post(raw) {
    const op=JSON.parse(raw);
    ops.push(op);
    const response = op.op === "updateInfo" ? {channel:window.CieloDesktop?"desktop":"apk",installed:Journey.version} :
      op.op === "gl" && op.action === "identity" ? {model:"private-unknown",version:"private-not-a-version"} :
      {ok:true,provider:op.host?.includes("jet")?"jet":"gl"};
    if (op.id) setTimeout(() => receive("reply",op.id,response,""),1);
  },
  socket(){}, send(){}, drop(){}
};
"""

adapters = """() => {
  const pc={getStats:async()=>[
    {type:"candidate-pair", nominated:true, currentRoundTripTime:.026, localCandidateId:"private-candidate"},
    {type:"inbound-rtp", kind:"video", packetsLost:5, packetsReceived:95, framesPerSecond:30, id:"private-track"}
  ]};
  window.startHID=()=>testHID();
  window.Conference=class {
    constructor({onState}) {this.peers={video:{pc}}; this.onState=onState;}
    async configure(settings){this.settings=settings; this.onState({video:true});}
    stop(){}
  };
  window.JetSession=class extends window.Conference {
    constructor(opts){super(opts); this.link={pc};}
    async configure(settings){this.settings=settings; this.onState({video:true,ready:true});}
    async rpc(method) {
      if (method==="getLocalVersion") return {model:"JetKVM original",appVersion:"0.5.12",systemVersion:"1.0.2",revision:"2"};
      if (method==="getActiveExtension") return window.fixtureExtension || "atx-power";
      return {};
    }
    status(){return "ready";}
    releaseAll(){}
  };
}"""


def route(request):
    url = request.request.url
    path = assets / url.removeprefix(origin)
    if not url.startswith(origin) or path.parent != assets or not path.is_file():
        errors.append("Unexpected resource request")
        return request.abort()
    request.fulfill(path=path)


def window(browser, desktop=False, **features):
    page = browser.new_page(locale="en", viewport={"width": 390, "height": 840})
    page.set_default_timeout(18000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", route)
    prefs = f"window.features={json.dumps(features)}; window.CieloDesktop={json.dumps(desktop)};"
    page.add_init_script(prefs + "window.CieloPlatform='linux';" + bridge)
    page.goto(origin + "index.html")
    return page


def connect(page, host):
    page.evaluate(adapters)
    page.fill("#host", host)
    page.click("#join")
    if host.startswith("http://"):
        page.click("#contents button.primary")
    page.fill("#pass", "private-credential")
    page.click("#join")
    page.wait_for_selector("#t-sliders")
    assert page.evaluate("online && !demo && actual.video")


def open_list(page):
    page.click("#t-sliders" if page.evaluate("online") else "#hub")
    page.click("#testAssistant")
    return set(page.locator("#testList [data-check]").evaluate_all("bs=>bs.map(b=>b.dataset.check)"))


def preview(page, schema="cielo-tests-v2"):
    raw = page.locator("#testJSON").text_content()
    assert "private-" not in raw
    assert len(raw) <= (16384 if schema == "cielo-tests-v1" else 65536)
    data = json.loads(raw)
    assert data["schema"] == schema and data["version"] == version
    return data


def check_export(page, button, op):
    raw = page.locator("#testJSON").text_content()
    count = page.evaluate("ops.length")
    page.click(button)
    calls = page.evaluate("n=>ops.slice(n).filter(o=>['saveJSON','shareTest'].includes(o.op))", count)
    assert len(calls) == 1 and calls[0]["op"] == op and calls[0]["text"] == raw
    if op == "saveJSON":
        assert calls[0]["report"] is True


def practice(browser):
    page = window(browser, apiLevel=36, shareTest=True)
    click = page.click
    ids = open_list(page)
    assert {"pointer", "keyboard", "usb", "power", "video"} <= ids
    assert not ids.intersection({"connect", "windows", "network", "mcp", "pen", "dex", "launcher", "unlock"})
    assert not page.locator("#testExtra").count()
    assert page.is_disabled("#testReview")
    click("#testNext")
    click("#testTry")
    assert page.is_visible(".practiceMarker")
    assert page.evaluate("demo && online")
    click("#testResume")
    click("#testPass")
    click("#testSkip")
    click("#testBack")
    click('[data-check="usb"]')
    click("#testFail")
    page.select_option("#testIssue", "missing")
    click("#testRecord")
    click("#testBack")
    assert page.locator(".taCounts strong").all_text_contents() == ["1", "1", "1"]
    assert not page.evaluate("ops.some(o=>['probe','login','mount','upload','gl','saveJSON','shareTest'].includes(o.op))")
    page.reload()
    assert open_list(page) == ids
    assert page.locator('[data-check="pointer"] .pass').count() == 1
    assert page.locator('[data-check="keyboard"] .skip').count() == 1
    assert page.locator('[data-check="usb"] .fail').count() == 1
    click("#testReview")
    data = preview(page)
    assert data["mode"] == "practice" and data["model"] is None and "diagnostics" not in data
    rows = {r["id"]: r for r in data["results"]}
    assert not any({"setup", "date", "capability"}.intersection(r) for r in data["results"])
    assert set(rows) == ids and rows["usb"]["issue"] == "missing"
    assert rows["video"]["outcome"] == "pending"
    check_export(page, "#testSave", "saveJSON")
    click("#testBack")
    click("#testReset")
    click("#contents button.secondary")
    if not page.query_selector("#testReview"):
        open_list(page)
    assert not page.is_disabled("#testReview")
    click("#testReset")
    click("#contents button.primary")
    assert page.is_disabled("#testReview")
    assert page.evaluate("localStorage.getItem('tests.1.practice')===null")
    page.close()
    print("OK · Offline launch, result chip, pass, skip, issue, persistence, preview and reset")


def hardware(browser):
    page = window(browser, samsung=True, spen=True, biometric=True, pinShortcut=True,
                  multiSession=True, apiLevel=37, shareTest=True)
    click = page.click
    host = "private-comet.invalid"
    legacy = "tests.1.tuning.lan.gl." + host
    connect(page, host)
    page.evaluate("k=>save(k,{version:Journey.version,results:{audio:{outcome:'pass'}}})", legacy)
    ids = open_list(page)
    assert {"connect", "network", "windows", "pen", "dex", "launcher", "unlock", "audio", "microphone"} <= ids
    assert not {"power", "mcp"}.intersection(ids)
    assert page.is_disabled("#testReview")
    click("#testLegacy")
    earlier = preview(page, "cielo-tests-v1")
    assert not any("setup" in r or "capability" in r or r["id"] == "microphone" for r in earlier["results"])
    click("#testBack")
    click("#testSetup")
    assert page.input_value("#testModel") == page.input_value("#testFirmware") == ""
    page.select_option("#testModel", "gl-rm10")
    page.fill("#testFirmware", "private-id")
    click("#testApply")
    assert page.is_visible("#testFirmware")
    page.fill("#testFirmware", "1.10.2")
    page.fill("#testRevision", "1.1")
    click("#testApply")
    click("#testNext")
    click("#testPass")
    click("#testBack")
    key = page.evaluate("Object.keys(localStorage).find(k=>k.startsWith('tests.2.'))")
    assert page.evaluate("key=>get(key).results.connect.outcome", key) == "pass"
    assert page.evaluate("DeviceSupport.context().model") == ""
    click("#testSetup")
    page.fill("#testFirmware", "1.10.3")
    click("#testApply")
    assert page.is_disabled("#testReview")
    click("#testSetup")
    page.fill("#testFirmware", "1.10.2")
    click("#testApply")
    assert not page.is_disabled("#testReview")
    before = page.evaluate("ops.filter(o=>o.op==='gl').length")
    click("#testExtra")
    assert page.is_disabled("#testFeatureNext")
    page.select_option("#testFeatureId", "feature:video.privacy")
    click("#testFeatureNext")
    assert not page.locator("#testTry").count()
    click("#testPass")
    ids.add("feature:video.privacy")
    assert page.evaluate("ops.filter(o=>o.op==='gl').length") == before
    # Corrupted local data and unsupported fields cannot leak through the report.
    page.evaluate("""key=>{
      const data=get(key);
      data.token="private-token";
      data.results.connect.note="private-note";
      data.results.connect.setup.serial="private-serial";
      data.results["feature:private-data"]={outcome:"pass"};
      data.results.mcp={outcome:"pass"};
      data.results.pointer={outcome:"fail",issue:"private-name",capability:"private-capability"};
      data.results.camera={outcome:"private-camera"};
      data.results.audio={outcome:"fail",issue:["private-issue"]};
      save(key,data);
    }""", key)
    click("#testReview")
    report = preview(page)
    assert report["model"] == "gl" and report["mode"] == "hardware" and report["client"] == "android"
    rows = {r["id"]: r for r in report["results"]}
    assert set(rows) == ids and rows["camera"]["outcome"] == "pending"
    assert "setup" not in rows["camera"] and "setup" not in rows["pointer"]
    assert rows["connect"]["capability"] == "connection.direct"
    assert rows["feature:video.privacy"]["capability"] == "video.privacy"
    assert rows["feature:video.privacy"]["outcome"] == "pass"
    assert rows["audio"]["capability"] == "audio.listen"
    assert rows["microphone"]["capability"] == "audio.microphone"
    assert date.fromisoformat(rows["connect"]["date"])
    setup = rows["connect"]["setup"]
    assert setup == {"model": "gl-rm10", "firmware": "1.10.2", "release": version, "client": "apk",
                     "target": page.evaluate("targetOS"), "revision": "1.1", "source": "manual",
                     "extension": "", "systemVersion": ""}
    assert not page.is_checked("#testMetrics") and "diagnostics" not in report
    assert not page.evaluate("ops.some(o=>['saveJSON','shareTest'].includes(o.op))")
    page.check("#testMetrics")
    stats = preview(page)["diagnostics"]
    assert stats["androidApi"] == 37 and stats["network"] == "lan" and stats["state"] == "ready"
    assert stats["roundTripMs"] == 26 and stats["lossPercent"] == 5 and stats["fps"] == 30
    check_export(page, "#testShare", "shareTest")
    page.uncheck("#testMetrics")
    assert preview(page) == report
    check_export(page, "#testSave", "saveJSON")
    click("#close")
    click("#exit")
    click("#contents button.primary")
    connect(page, "private-jet.invalid")
    open_list(page)
    assert page.is_disabled("#testReview")
    click("#testSetup")
    assert page.is_disabled("#testModel") and page.is_disabled("#testFirmware")
    click("#testApply")
    click("#testNext")
    click("#testPass")
    click("#testBack")
    page.evaluate("async()=>{window.fixtureExtension='dc-power'; await DeviceSupport.activeExtension()}")
    click("#testReview")
    jet = preview(page)
    assert jet["model"] == "jet"
    setup = next(r for r in jet["results"] if r["id"] == "connect")["setup"]
    assert setup["model"] == "jet-original" and setup["firmware"] == "0.5.12"
    assert setup["systemVersion"] == "1.0.2" and setup["revision"] == "2"
    assert setup["extension"] == "atx-power" and setup["source"] == "detected"
    click("#testBack")
    click("#testReset")
    click("#contents button.primary")
    assert page.evaluate("key=>get(key).results.connect.outcome", key) == "pass"
    page.evaluate("host=>TestAssistant.forget({host,provider:'gl',network:'lan'})", host)
    assert page.evaluate("keys=>keys.every(k=>localStorage.getItem(k)===null)", [legacy, key])
    page.close()
    print("OK · Samsung, two hardware scopes, corrupted records, opt-in diagnostics and exact share/save payloads")


def desktop(browser):
    page = window(browser, desktop=True)
    connect(page, "private-comet.invalid")
    ids = open_list(page)
    assert {"windows", "mcp"} <= ids
    assert not ids.intersection({"launcher", "pen", "dex", "unlock"})
    page.click('[data-check="mcp"]')
    page.click("#testSkip")
    page.click("#testBack")
    page.click("#testReview")
    assert not page.locator("#testShare").count()
    page.check("#testMetrics")
    report = preview(page)
    assert report["client"] == "desktop" and report["diagnostics"]["platform"] == "linux"
    result = next(r for r in report["results"] if r["id"] == "mcp")
    assert result["outcome"] == "skip" and result["setup"]["client"] == "linux"
    assert result["setup"]["model"] == result["setup"]["firmware"] == ""
    assert result["setup"]["source"] == "partial"
    page.click("#close")
    page.click("#exit")
    page.click("#contents button.primary")
    connect(page, "http://private-jet.invalid")
    assert "mcp" not in open_list(page)
    page.close()
    print("OK · Desktop MCP check only on HTTPS, no Android-only checks or sharing")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or which("chromium"))
    practice(browser)
    hardware(browser)
    desktop(browser)
    browser.close()
    assert not errors, errors
