"""Exercise offline screen selection with live video and the packaged OCR engine."""
from playwright.sync_api import expect


def check_ocr(page):
    read = page.evaluate
    click = page.click
    lines = ["Hello World", "España mañana", "Français café", "Herzliche Grüße", "Привет друзья"]
    # The KVM feeds a sideways monitor. Match the display rotation in Cielo.
    # The user has chosen a French keyboard and English UI. Neither should
    # restrict which characters can be recognized in the incoming pixels.
    read("""async lines=>{
      save(CieloTuning.storageKey({network:net,provider,host:profiles[profileKey()].host}),{angle:90});
      CieloTuning.start();
      const src=document.createElement("canvas"), ctx=src.getContext("2d");
      src.width=496;src.height=760;
      ctx.translate(0,760);
      ctx.rotate(-Math.PI/2);
      ctx.fillStyle="#112233";ctx.fillRect(0,0,760,496);
      ctx.fillStyle="white";ctx.font="48px DejaVu Sans, sans-serif";
      lines.forEach((text,i)=>ctx.fillText(text,60,80+95*i));
      const v=$("remote");
      v.srcObject=src.captureStream(15);
      await v.play();
      window.changeFrame=()=>{ctx.fillStyle="white";ctx.fillRect(0,0,760,496)};
      window.copied=[];
      document.execCommand=command=>{
        if (command!=="copy" || window.denyCopy) return false;
        const field=document.activeElement;
        copied.push(field.value.slice(field.selectionStart,field.selectionEnd));
        return true;
      };
      navigator.clipboard.writeText=async value=>{
        if (window.denyCopy) throw new DOMException("Clipboard unavailable", "NotAllowedError");
        copied.push(value);
      };
    }""", lines)

    frame=page.locator("#ocrPreview")
    words=page.locator("#ocrLayer .ocrWord")

    def resize(w,h):
        page.set_viewport_size({"width":w,"height":h})
        # The browser may expose the new viewport before ResizeObserver
        # refits the image. Measure pointer targets after that layout pass.
        read("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
        assert read("""()=>{
          const v=$("ocrViewport"), f=$("ocrPreview");
          const scale=Math.min(v.clientWidth/f.width,v.clientHeight/f.height);
          return Math.abs(f.clientWidth-f.width*scale)<=1 &&
            Math.abs(f.clientHeight-f.height*scale)<=1;
        }"""), (w,h)

    def point(element, x=.5, y=.5):
        bounds=element.bounding_box()
        return bounds["x"] + x*bounds["width"], bounds["y"] + y*bounds["height"]

    def drag(start,end):
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(*end,steps=8)
        page.mouse.up()

    def copy():
        read("copied.length=0")
        click("#ocrCopy")
        result=read("copied")
        assert len(result)==1, result
        return result[0]

    click("#symbolKeys")
    click("#keyCopy")
    expect(page.locator("#keys")).to_be_hidden()
    expect(frame).to_be_visible()
    assert frame.evaluate("c=>[c.width,c.height]")==[760,496]
    # Changing the live video must not change either the recognized words or
    # the pixels used for a later retry. No scan or language selection is needed.
    read("changeFrame()")
    expected=" ".join(lines).split()
    expect(words).to_have_text(expected,timeout=25000)
    assert not read("copied.length")
    assert read("$('sheet').scrollWidth<=$('sheet').clientWidth+1")
    expect(page.locator("#ocrText")).to_be_hidden()

    # The glyphs remain aligned on a 320px screen. Tap the actual location
    # of the first word in the source, independently of the returned boxes.
    page.touchscreen.tap(*point(frame,125/760,62/496))
    expect(page.locator(".ocrMark").first).to_be_visible()
    assert copy()=="Hello"
    click("#ocrPlus")
    page.mouse.dblclick(*point(words.nth(1)))
    assert copy()=="World"
    click("#ocrMinus")

    resize(1024,700)
    drag(point(words.nth(0)),point(words.nth(3)))
    copied=copy()
    assert copied=="\n".join(lines[:2]), copied
    # Trim part of a word, keeping the rest of the selection intact.
    handle=page.locator(".ocrHandle.ocrEnd")
    expect(handle).to_be_visible()
    x,y=point(handle)
    drag((x,y),(x-words.nth(3).bounding_box()["width"]*.5,y))
    trimmed=copy()
    assert trimmed in {"Hello World\nEspaña " + "mañana"[:n] for n in range(1,6)}, trimmed
    # Physical shortcuts affect the local selection only while the panel
    # owns focus. Shift+Arrow should trim a character, including a Latin accent.
    page.mouse.click(*point(words.nth(5)))
    page.keyboard.press("Control+c")
    assert read("copied.at(-1)")=="café"
    page.keyboard.press("Shift+ArrowLeft")
    page.keyboard.press("Control+c")
    assert read("copied.at(-1)")=="caf"
    page.keyboard.press("Control+a")
    page.keyboard.press("Meta+c")
    assert read("copied.at(-1)")=="\n".join(lines)
    assert not read("events.length")
    click("#ocrAll")
    assert copy()=="\n".join(lines)
    click("#ocrEdit")
    field=page.locator("#ocrText")
    expect(field).to_have_value("\n".join(lines))
    field.fill("Corrected: Zürich")
    field.evaluate("t=>t.setSelectionRange(11,17)")
    assert copy()=="Zürich"

    # Retry only the first line, dragging the rectangle backwards. The
    # underlying remote frame is now white, so a second video grab would fail.
    click("#ocrArea")
    drag(point(frame,.83,.22), point(frame,.03,.02))
    expect(words).to_have_text(["Hello","World"],timeout=20000)
    click("#ocrAll")
    assert copy()=="Hello World"
    # A crop adds a fourth tool in the header. Keep it clear of the title
    # even on short phones where all controls compete for the same row.
    for w,h in [(320,568),(360,640),(470,320),(480,320),(568,320),(700,400),(1024,700)]:
        resize(w,h)
        assert read("""()=>{
          const title=document.querySelector("#sheet h2").getBoundingClientRect();
          const controls=$("ocrTools").getBoundingClientRect();
          return (title.right<=controls.left || title.bottom<=controls.top) &&
            $("sheet").scrollWidth<=$("sheet").clientWidth+1 &&
            $("ocrViewport").clientHeight>=100 && $("ocrReset").offsetWidth>=32;
        }"""), (w,h)
    click("#ocrReset")
    expect(words).to_have_text(expected)
    # If WebView and Clipboard API copies are both denied, keep the user's
    # selection editable, with its text highlighted for a manual copy.
    page.mouse.click(*point(words.nth(2)))
    read("window.denyCopy=true; copied.length=0")
    click("#ocrCopy")
    expect(field).to_be_visible()
    expect(field).to_have_value("España")
    assert field.evaluate("t=>t.selectionStart===0 && t.selectionEnd===t.value.length")
    assert not read("copied.length")
    read("window.denyCopy=false")
    click("#close")
    assert not read("stopReading")
    expect(page.locator("#symbolGrid")).to_be_visible()
    click("#dismissKeys")

    # More opens the same tool without changing keyboard state. Cancel an
    # in-flight read and make sure the worker cannot repopulate the sheet.
    read("""()=>{
      window.realWorker=Worker;
      window.Worker=class {
        postMessage(){window.pendingWorker=this}
        terminate(){this.stopped=true}
      };
    }""")
    click("#t-extra")
    click("#localOcrTool")
    expect(frame).to_be_visible()
    click("#close")
    assert read("pendingWorker.stopped && !stopReading")
    read("""()=>{
      window.Worker=realWorker;
      pendingWorker.onmessage?.({data:{words:[{text:"late",x:0,y:0,w:1,h:1,line:0}]}});
    }""")
    expect(words).to_have_count(0)
    assert not page.is_visible("#keys")
    assert not read("events.length || ops.some(a=>a.action==='ocr')")
    assert not read("JSON.stringify([localStorage,sessionStorage,ops]).includes('mañana')")
    check_terminal(page)
    print("OK · Frozen multilingual text, rotation, touch, mouse, handles, local copy and area retry")


def check_terminal(page):
    # Sparse layout detection tends to read each column of a shell prompt
    # as separate lines, splitting filenames, addresses and port numbers.
    command="user@demo:~/Documents $ ls -la /usr/share/fonts/ 192.168.0.1:443"
    copied=page.evaluate("""async command=>{
      const c=document.createElement("canvas"),ctx=c.getContext("2d");
      c.width=1100;c.height=370;
      ctx.fillStyle="#131e28";ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle="white";ctx.font="22px DejaVu Sans Mono, monospace";
      for (let i=0;i<10;i++) ctx.fillText("0"+i+"  "+command,15,38+i*30);
      const worker=new Worker("ocr-worker.js");
      const img=recognitionImage(c,{x:0,y:0,w:c.width,h:c.height});
      try {
        const words=await new Promise((resolve,reject)=>{
          worker.onmessage=({data})=>resolve(data.words);
          worker.onerror=reject;
          worker.postMessage(img,[img.pixels.buffer]);
          setTimeout(()=>reject(Error("Terminal OCR timeout")),20000);
        });
        const layer=document.createElement("div");
        let text="";
        const selection=OcrSelection.mount(layer,words,value=>text=value);
        selection.selectAll();
        selection.destroy();
        return text;
      } finally {worker.terminate();}
    }""",command)
    rows=copied.splitlines()
    assert len(rows)==10 and sum(command in row for row in rows)>=8, rows
