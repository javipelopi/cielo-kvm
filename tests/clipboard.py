"""Exercise local typing, cancellation and the packaged OCR worker offline."""
import os
import shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from clipboard_shortcuts import check_shortcuts

assets = Path(__file__).resolve().parents[1] / "app/src/main/assets"


def check_keyboard(page, language):
    # A button can be inside the viewport but covered by a neighbour or clipped
    # by the toolbar. Check the actual hit targets, including in landscape.
    for w, h in [(320,400), (320,480), (320,568), (360,640), (568,320), (390,844), (1024,600)]:
        page.set_viewport_size({"width":w,"height":h})
        issues = page.evaluate("""() => {
          const issues=[];
          for (const area of [$("keys"), document.querySelector(".keyTools"), $("rows")]) {
            if (area.scrollWidth > area.clientWidth + 1) issues.push(area.id + " overflow");
          }
          for (const id of ["layouts", "quickAt", "symbolKeys", "keyPaste", "keyCopy", "keyOS", "dismissKeys"]) {
            const b=$(id), r=b.getBoundingClientRect();
            if (r.width<24 || r.height<24 || r.left<0 || r.right>innerWidth+1 || r.top<0 || r.bottom>innerHeight+1 ||
                !b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) issues.push(id);
          }
          if ($("screen").clientHeight<100 || $("keys").getBoundingClientRect().bottom>innerHeight+1)
            issues.push("video or keyboard clipped");
          return issues;
        }""")
        assert not issues, (language, w, h, issues)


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
      window.clipboardValue="Hello from a local clipboard";
      window.CieloNative={post(data){
        const a=JSON.parse(data);
        if (!a.id) return;
        ops.push(a);
        const result=a.op==="clipboardText" ? (clipboardValue.length>4096 ? {tooLong:true} : {text:clipboardValue}) :
          a.action==="keymaps" ? {keymaps:{available:["en-us"]}} : {ok:true};
        if (a.op==="clipboardText" && window.delayClipboard) {
          window.completeRead=()=>receive("reply",a.id,result,"");
          return;
        }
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
    click("#close")
    click("#t-keyboard")
    read("setLayout('US-INTL')")
    labels=set()
    for language in ("es","fr","de","en"):
        read("language=>{CieloI18n.choose(language);applyLanguage()}",language)
        check_keyboard(page,language)
        names=tuple(page.get_attribute(selector,"aria-label") for selector in ("#keyPaste","#keyCopy"))
        assert all(names) and names[0]!=names[1]
        labels.add(names)
    assert len(labels)==4
    assert read("ops.filter(a=>a.op==='clipboardText').length")==1
    # Send the typed characters using the target's French AZERTY positions.
    page.set_viewport_size({"width":320,"height":568})
    click("#layouts")
    page.fill("#layoutSearch","AZERTY")
    click('#layoutResults [data-layout="FR"]')
    read("events.length=0; clipboardValue='aq'")
    click("#keyPaste")
    expect(page.locator("#toast")).to_have_text("Text sent.")
    assert read("events") == [["KeyQ",True],["KeyQ",False],["KeyA",True],["KeyA",False]]
    assert read("ops.filter(a=>a.op==='clipboardText').length")==2
    assert page.is_visible("#keys")
    read("events.length=0")
    for value in ("a\nb","a\tb"):
        read("s=>{clipboardValue=s}",value)
        click("#keyPaste")
        expect(page.locator("#contents")).to_contain_text("run a command")
        click("#close")
        assert not read("events.length")
    read("clipboardValue='a🎈b'")
    click("#keyPaste")
    expect(page.locator("#textDraft")).to_have_value("a🎈b")
    expect(page.locator("#textReview")).to_contain_text("🎈")
    assert page.is_disabled("#textSend") and not read("events.length")
    click("#close")
    # A short single-line shell command stays editable until explicitly sent.
    read("clipboardValue='sudo reboot'")
    click("#keyPaste")
    expect(page.locator("#textDraft")).to_have_value("sudo reboot")
    assert not read("events.length")
    click("#close")
    # Long clips require review. Never send a truncated prefix of an overlong clip.
    for size in (257,4097):
        read("n=>{clipboardValue='a'.repeat(n)}",size)
        click("#keyPaste")
        expect(page.locator("#textDraft")).to_have_value("a"*size if size<=4096 else "")
        assert page.is_disabled("#textSend") == (size>4096)
        click("#close")
        assert not read("events.length")
    # Native clipboard access can complete after an interruption. Losing focus
    # or closing the sheet invalidates the original request, even if focus returns.
    read("window.delayClipboard=true; clipboardValue='aq'")
    for dismiss in ("release","close"):
        click("#keyPaste")
        if dismiss=="release":
            read("receive('release')")
        else:
            click("#close")
        read("completeRead()")
        expect(page.locator("#shade")).to_be_hidden()
        assert not read("events.length")
    read("window.delayClipboard=false")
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
    }""")
    click("#symbolKeys")
    click("#keyCopy")
    assert not page.is_visible("#keys")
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
    expect(page.locator("#symbolGrid")).to_be_visible()
    click("#dismissKeys")
    click("#t-extra")
    click("#localOcrTool")
    expect(frame).to_be_visible()
    click("#close")
    assert not page.is_visible("#keys")
    check_shortcuts(page)
    assert not errors, errors
    browser.close()
