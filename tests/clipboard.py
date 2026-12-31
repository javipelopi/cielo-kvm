"""Exercise local typing, cancellation and the packaged OCR worker offline."""
import os
import shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

assets = Path(__file__).resolve().parents[1] / "app/src/main/assets"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"),
        args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(locale="en-US", viewport={"width":360,"height":700})
    errors = []
    page.set_default_timeout(5000)
    page.on("pageerror", lambda e: errors.append(str(e)))

    def route(r):
        assert r.request.url.startswith("https://cielo.invalid/"), r.request.url
        asset = assets / r.request.url.split("/")[-1]
        assert asset.is_file() and asset.parent == assets, asset
        r.fulfill(path=asset)
    page.route("**/*",route)
    page.add_init_script("""
      window.ops=[];
      window.CieloNative={post(data){
        const a=JSON.parse(data);
        if (!a.id) return;
        ops.push(a);
        const result=a.op==="clipboardText" ? {text:"Hello from a local clipboard"} :
          a.action==="keymaps" ? {keymaps:{available:["en-us"]}} : {ok:true};
        setTimeout(()=>receive("reply",a.id,result,""),1);
      }};
    """)
    page.goto("https://cielo.invalid/index.html")
    page.evaluate("""()=>{
      window.events=[];
      window.startHID=()=>({...testHID(),key(k,d){events.push([k,d]);return true;}});
      window.Conference=class {
        constructor(args){this.args=args;this.peers={};}
        async configure(s){this.settings=s;this.args.onState({video:true})}
        stop(){}
      };
      profiles.lan={host:"demo.local"};
      start(false);
    }""")
    read = page.evaluate
    click = page.click
    click("#t-extra")
    click("#textTool")
    assert not read("ops.some(a=>a.op==='clipboardText')")
    click("#pasteLocal")
    expect(page.locator("#textDraft")).to_have_value("Hello from a local clipboard")
    assert not read("events.length")
    page.fill("#textDraft","abc🎈")
    expect(page.locator("#textReview")).to_contain_text("🎈")
    assert page.is_disabled("#textSend")
    page.fill("#textDraft","a"*4097)
    assert page.is_disabled("#textSend")
    page.fill("#textDraft","hi\nthere")
    click("#textSend")
    expect(page.locator("#contents")).to_contain_text("run a command")
    assert not read("events.length")
    click("#close")
    read("textPanel()")
    page.fill("#textDraft","a"*100)
    page.select_option("#textSpeed","100")
    click("#textSend")
    page.wait_for_selector("#typingProgress")
    click("#contents .secondary")
    count=read("events.length")
    page.wait_for_timeout(250)
    assert 0 < count < 200 and count == read("events.length")
    assert read("events.at(-1)[1]===false && !writingText")
    read("textPanel()")
    page.fill("#textDraft","ab")
    click("#textSend")
    page.wait_for_selector("#typingProgress",state="detached")
    assert read("events.slice(-4)") == [["KeyA",True],["KeyA",False],["KeyB",True],["KeyB",False]]
    assert not read("ops.some(a=>a.action==='print')")
    # A transient loss of focus cancels the job even if focus returns before
    # the next key. Nothing is replayed on the new control channel.
    read("textPanel()")
    page.fill("#textDraft","b"*80)
    page.select_option("#textSpeed","100")
    click("#textSend")
    count=read("receive('release'); events.length")
    page.wait_for_selector("#typingProgress",state="detached")
    assert count==read("events.length") and count>0
    # The existing Comet firmware mapping path stays explicit and independent.
    read("textPanel()")
    page.fill("#textDraft","abc")
    page.select_option("#typingOptions select:not(#textSpeed)","en-us")
    assert page.is_disabled("#textSpeed")
    click("#textSend")
    page.wait_for_selector("#typingProgress",state="detached")
    assert read("ops.some(a=>a.action==='print' && a.text==='abc' && a.keymap==='en-us')")
    assert not read("JSON.stringify(localStorage).includes('Hello from a local clipboard')")
    for language in ("es","fr","de","en"):
        page.set_viewport_size({"width":320,"height":580})
        read("language=>{CieloI18n.choose(language);textPanel()}",language)
        assert read("$('sheet').scrollWidth<=$('sheet').clientWidth+1")
    page.set_viewport_size({"width":360,"height":700})
    # Only a frozen, selected portion of the live video goes into the local worker.
    page.evaluate("""async ()=>{
      const src=document.createElement("canvas"), ctx=src.getContext("2d");
      src.width=800;src.height=300;
      ctx.fillStyle="#112233";ctx.fillRect(0,0,800,300);
      ctx.fillStyle="#ffffff";ctx.font="48px sans-serif";
      ctx.fillText("Hello World",70,110);
      ctx.fillText("Hidden area",70,245);
      const v=$("remote");
      v.srcObject=src.captureStream(5);
      await v.play();
      localOcrPanel();
    }""")
    frame=page.locator("#ocrPreview")
    page.wait_for_timeout(400)
    frame.wait_for()
    pos=frame.bounding_box()
    x,y,w,h=[pos[k] for k in ("x","y","width","height")]
    page.mouse.move(x+w*0.8,y+h*0.55)
    page.mouse.down()
    page.mouse.move(x+w*0.03,y+h*0.1)
    page.mouse.up()
    expect(page.locator("#ocrScan")).to_have_text("Read selection")
    click("#ocrScan")
    expect(page.locator("#ocrText")).to_have_value("Hello World",timeout=15000)
    read("""() => {
      const field=$("ocrText");
      field.setSelectionRange(6,11);
      document.execCommand=command=>{
        if(command==="copy") window.copied=field.value.slice(field.selectionStart,field.selectionEnd);
        return true;
      };
    }""")
    click("#ocrText + button")
    assert read("copied")=="World"
    assert not read("ops.some(a=>a.action==='ocr')")
    assert not read("stopReading")
    click("#ocrScan")
    click("#close")
    assert not read("stopReading")
    assert not errors, errors
    browser.close()
