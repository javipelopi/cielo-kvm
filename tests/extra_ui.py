"""Exercise the capture and shortcut panels without a KVM, camera or microphone.

Run CHROME_BIN=/path/to/chromium python tests/extra_ui.py.
"""
import os
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

ASSETS = Path(__file__).resolve().parents[1] / "app/src/main/assets"
ORIGIN = "https://cielo.invalid/"
LIMIT = 12 * 1024 * 1024

# Intercept the same bridge as providers.py. Keep exported bytes in the browser
# for real image and video decoding, never on disk.
BRIDGE = """
window.test = {files:[], keys:[], settings:[], captures:0, recorders:[], tracks:[], chunks:0, layout:null};
window.CieloNative = {
  deviceFeatures(){return "{}"},
  post(data) {
    const a=JSON.parse(data);
    if (a.op==="layout") test.layout=a;
    if (!a.id) return;
    let result={ok:true};
    if (a.op==="probe" && a.provider==="auto") result.provider="gl";
    if (a.op==="export") {
      const raw=atob(a.data);
      test.files.push({type:a.type,size:raw.length,raw:raw.length<1024*1024 ? raw : ""});
    }
    setTimeout(()=>receive("reply",a.id,result,""),2);
  },
  socket(){},send(){},drop(){}
};
for (const method of ["getUserMedia","getDisplayMedia"]) {
  navigator.mediaDevices[method]=async ()=>{
    test.captures++;
    throw Error("Unexpected capture of a local device");
  };
}
const Recorder=window.MediaRecorder;
window.MediaRecorder=class extends Recorder {
  constructor(source,options) {
    super(source,options);
    test.recorders.push(this);
    test.tracks.push(source.getTracks().map(t=>[t.kind,t.id]));
    this.addEventListener("dataavailable",e=>{ if(e.data.size) ++test.chunks; });
  }
};
"""

MEDIA = """
() => {
  function canvasStream(color) {
    const canvas=document.createElement("canvas");
    canvas.width=320; canvas.height=180;
    const ctx=canvas.getContext("2d");
    let i=0;
    const paint=()=>{
      ctx.fillStyle=color;
      ctx.fillRect(0,0,320,180);
      ctx.fillStyle="white";
      ctx.fillRect(++i%300,4,12,8);
    };
    paint();
    setInterval(paint,50);
    return canvas.captureStream(20);
  }
  // Distinct colours and track ids make accidental mixing detectable.
  test.remote=canvasStream("#20bd65");
  test.local=canvasStream("#ee1015");
  test.audioContext=new AudioContext();
  test.local.addTrack(test.audioContext.createMediaStreamDestination().stream.getAudioTracks()[0]);
  window.startHID=()=>({
    status:()=>"ready", stop(){}, releaseAll(){}, move(){return true},
    key(code,down){test.keys.push([code,down]);return true}
  });
  window.Conference=class {
    constructor(args){this.args=args; this.settings={}; this.peers={};}
    async configure(options) {
      test.settings.push(options);
      this.settings=options;
      this.args.video.srcObject=test.remote;
      this.args.preview.srcObject=test.local;
      const rendered=new Promise(resolve=>this.args.video.requestVideoFrameCallback(resolve));
      await Promise.all([this.args.video.play(), rendered]);
      this.args.onState({...options,video:true,ready:true});
    }
    stop(){}
  };
}
"""

DECODE = """
async type => {
  const item=test.files.find(f=>f.type===type);
  const data=Uint8Array.from(item.raw,c=>c.charCodeAt(0));
  const blob=new Blob([data],{type:type==="png"?"image/png":"video/webm"});
  let source, url, stream, audio=0;
  if (type==="png") source=await createImageBitmap(blob);
  else {
    source=document.createElement("video");
    source.muted=true;
    source.playsInline=true;
    source.loop=true;
    source.style.cssText="position:fixed;left:0;top:0;width:32px;height:18px;pointer-events:none";
    document.body.append(source);
    source.src=url=URL.createObjectURL(blob);
    // play() can resolve before a frame is available to drawImage in a
    // loaded CI browser. Wait for an actual frame submitted for display.
    stream=source.captureStream();
    const rendered=new Promise((resolve,reject)=>{
      const deadline=setTimeout(()=>reject(Error("No decoded WebM frame in 10s")),10000);
      function frame() {
        if (source.readyState>=2 && source.videoWidth && stream.getVideoTracks().length) {
          clearTimeout(deadline);
          resolve();
        } else source.requestVideoFrameCallback(frame);
      }
      source.requestVideoFrameCallback(frame);
    });
    await Promise.all([source.play(),rendered]);
    audio=stream.getAudioTracks().length;
  }
  const canvas=document.createElement("canvas");
  canvas.width=source.videoWidth||source.width;
  canvas.height=source.videoHeight||source.height;
  const ctx=canvas.getContext("2d");
  ctx.drawImage(source,0,0);
  const rgb=Array.from(ctx.getImageData(270,150,1,1).data);
  if (url) {
    source.pause();
    stream.getTracks().forEach(t=>t.stop());
    source.remove();
    URL.revokeObjectURL(url);
  } else source.close();
  return [canvas.width,canvas.height,audio,...rgb];
}
"""


def serve(route):
    url = route.request.url
    assert url.startswith(ORIGIN), url
    if url == ORIGIN + "favicon.ico":
        route.fulfill(status=204)
        return
    file = ASSETS / url[len(ORIGIN):]
    assert file.parent == ASSETS and file.is_file(), file
    route.fulfill(path=file)


def run(page):
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(12000)
    page.route("**/*", serve)
    page.add_init_script(BRIDGE)
    page.goto(ORIGIN + "index.html")
    page.evaluate(MEDIA)
    click = page.click
    js = page.evaluate
    wait = page.wait_for_function

    def tap(text):
        page.locator("#contents button").filter(has_text=text).first.click()

    def panel(label):
        if page.is_visible("#close"):
            click("#close")
        click("#t-extra")
        tap(label)

    def start_recording():
        panel("Captura y grabación")
        tap("Grabar un clip")
        click("#contents .primary")
        page.wait_for_selector("#recording")
        assert js('test.recorders.at(-1).state==="recording"')

    def check_file(kind):
        wait("kind=>test.files.some(f=>f.type===kind)", arg=kind)
        size = js("kind=>test.files.find(f=>f.type===kind).size", kind)
        assert 0 < size < LIMIT
        w, h, audio, red, green, blue, alpha = js(DECODE, kind)
        assert (w, h, audio, alpha) == (320, 180, 0, 255), (kind, size, w, h, audio, alpha)
        assert green > 150 and red < 80 and blue < 140, (kind, red, green, blue)

    def recording_layout(label):
        # MainActivity overlays the native input surface on the posted CSS
        # rectangle. DOM hit testing alone cannot detect that obstruction.
        wait("""() => {
          const r=document.getElementById("screen").getBoundingClientRect(), l=test.layout;
          return l?.show && l.width===innerWidth && l.height===innerHeight &&
            Math.abs(l.y-r.top)<.5 && Math.abs(l.h-r.height)<.5;
        }""")
        return js("""label => {
          const b=document.getElementById("recording").getBoundingClientRect(), l=test.layout;
          const overlap=Math.max(0,Math.min(b.bottom,l.y+l.h)-Math.max(b.top,l.y));
          const visible=b.width>0 && b.height>0 && b.top>=0 && b.bottom<=innerHeight;
          return {label,top:b.top,bottom:b.bottom,surface:l.y,visible,overlap};
        }""", label)

    click("#targetPicker")
    click("#sheet [data-os=mac]")
    click("#doneTarget")
    page.fill("#host", "glkvm.local")
    click("#join")
    page.wait_for_selector("#pass")
    click("#join")
    wait('()=>online && actual.video && document.getElementById("remote").readyState>=2')
    panel("Captura y grabación")
    tap("Guardar captura PNG")
    check_file("png")
    tap("Grabar un clip")
    tap("Cancelar")
    assert js("test.recorders.length") == 0

    start_recording()
    geometry = [recording_layout("portrait")]
    page.set_viewport_size({"width": 840, "height": 360})
    geometry.append(recording_layout("landscape"))
    click("#t-keyboard")
    geometry.append(recording_layout("keyboard"))
    click("#dismissKeys")
    click("#expand")
    geometry.append(recording_layout("fullscreen"))
    js("receive('back')")
    page.set_viewport_size({"width": 390, "height": 820})
    wait("()=>test.chunks>0")
    click("#recording")
    check_file("webm")
    wait("()=>!clip")
    assert js("test.files.map(f=>f.type)") == ["png", "webm"]

    # Backgrounding discards a live clip and keeps the original HDMI track alive.
    start_recording()
    js("receive('background')")
    wait('()=>!clip && !document.getElementById("recording")')
    assert js('test.recorders.every(r=>r.state==="inactive")')
    assert js('test.remote.getVideoTracks()[0].readyState==="live"')
    assert js("test.files.length") == 2

    # Force an oversized recorder chunk to test the discard branch quickly.
    start_recording()
    js("""limit => test.recorders.at(-1).dispatchEvent(new BlobEvent("dataavailable",{
      data:new Blob([new Uint8Array(limit+1)])
    }))""", LIMIT)
    wait('()=>!clip && !document.getElementById("recording")')
    assert js("test.files.length") == 2
    assert js("""test.tracks.every(t=>t.length===1 && t[0][0]==="video" &&
        t[0][1]===test.remote.getVideoTracks()[0].id)""")
    assert js("test.captures") == 0 and js("test.settings.every(s=>!s.mic&&!s.camera)")

    # Check the byte boundary separately from the browser encoder.
    result = js("""async limit=>{
      const send=n=>exportBlob(new Blob([new Uint8Array(n)]),"webm");
      await send(limit);
      const errors=[];
      for(const size of [0,limit+1]) {
        try { await send(size); } catch(e) { errors.push(e.message); }
      }
      return [test.files.length,test.files.at(-1).size,errors];
    }""", LIMIT)
    assert result[:2] == [3, LIMIT] and len(result[2]) == 2
    assert all("12 MiB" in message for message in result[2])

    panel("Secuencias de teclas")
    tap("Crear secuencia")
    page.fill("#contents input", "Dos pasos")
    for label in ("Copiar · ⌘ C", "Pegar · ⌘ V"):
        page.select_option("#contents select[aria-label=Atajo]", label=label)
        tap("Añadir paso")
    page.select_option("#contents select[aria-label=Pausa]", "500")
    tap("Guardar secuencia")
    tap("Dos pasos")
    assert js("test.keys") == []
    tap("Ejecutar una vez")
    wait("()=>!writingText && !activeView")
    first = [["MetaLeft", True], ["KeyC", True], ["KeyC", False], ["MetaLeft", False]]
    second = [["MetaLeft", True], ["KeyV", True], ["KeyV", False], ["MetaLeft", False]]
    assert js("test.keys") == first + second
    js("test.keys.length=0")
    panel("Secuencias de teclas")
    tap("Dos pasos")
    tap("Ejecutar una vez")
    wait("()=>test.keys.length>=4")
    js("receive('background')")
    wait("()=>!writingText")
    assert js("test.keys") == first
    panel("Secuencias de teclas")
    tap("Dos pasos")
    tap("Eliminar secuencia")
    click("#contents .primary")
    wait('()=>activeView==="macros"')
    assert not page.locator("#contents button").filter(has_text="Dos pasos").count()
    assert not errors, errors
    assert all(item["visible"] and item["overlap"] <= .5 for item in geometry), geometry
    print("OK: PNG and VP8 WebM remote-only, save limits, recording controls, shortcut sequences and background stops")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"),
                                     args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
        try:
            run(browser.new_page(locale='es-ES', viewport={"width": 390, "height": 820}))
        finally:
            browser.close()
