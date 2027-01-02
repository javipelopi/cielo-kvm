"""Exercise live typing with Chromium's IME and both production HID encoders."""
from pathlib import Path

from playwright.sync_api import expect


# Keep the actual Comet and JetKVM keyboard paths. Only the network endpoints
# and the video connection are simulated. Capture the packets on the wire.
TRANSPORTS = """
model => {
  window.framesSent=[];
  const hostPost=CieloNative.post;
  CieloNative.post=raw=>{
    const message=JSON.parse(raw);
    if (message.op==="layout") window.liveSurface=message;
    hostPost(raw);
  };
  Object.defineProperties($("remote"), {videoWidth:{value:1920}, videoHeight:{value:1080}});
  window.CieloSocket=class {
    readyState=1;
    bufferedAmount=0;
    constructor() { queueMicrotask(()=>this.onopen?.({})); }
    send(data) {
      if (data[0]===0) this.onmessage?.({data:new Uint8Array([255])});
      else if (data[0]===1) framesSent.push([...data]);
    }
    close() { this.readyState=3; }
  };
  window.Conference=class {
    constructor(args) { this.args=args; this.peers={}; }
    async configure(s) { this.settings=s; this.args.onState({video:true}); }
    stop() {}
  };
  window.JetSession=class extends JetSession {
    async configure(s) {
      this.settings=s;
      this.link={binary:true,playing:true,hid:{
        readyState:"open", bufferedAmount:0,
        send(data) { if (data[0]===5 || data[0]===2) framesSent.push([...data]); }
      }};
      this.state="ready";
      this.onState({video:true, ready:true});
    }
    async rpc() { return {}; }
  };
  provider=model;
  window.connectTestHost=host=>{
    if (online) closeSession();
    profiles[profileKey()]={host};
    selectOS("win",false,true);
    setLayout("ES");
    start(false);
    window.buttons=[];
    const button=hid.button.bind(hid);
    hid.button=(code,down)=>{buttons.push([code,down]);return button(code,down)};
  };
  connectTestHost("first.local");
}
"""


def check_restored_live_keyboard(page):
    """A saved mode must work before any keyboard control is opened."""
    read = page.evaluate
    for model in ("gl", "jet"):
        for platform in ("darwin", "win32", "linux", ""):
            read("""platform=>{
              localStorage.clear();
              sessionStorage.setItem("liveTestPlatform",platform);
            }""", platform)
            page.reload()
            page.set_viewport_size({"width":1160,"height":740} if platform else {"width":360,"height":700})
            read("""model=>{
              save("tuning."+net+"."+model+"."+addressKey("first.local"),
                   {liveKeyboard:true,liveVisibility:"hidden"});
              // The renderer can finish connecting before its window gets
              // focus. No keyboard menu, resize, or focus event follows.
              document.hasFocus=()=>false;
            }""", model)
            read(TRANSPORTS, model)
            page.wait_for_function("actual.video && hid.status()==='ready'")
            assert read("LiveKeyboard.enabled && $('liveBar').hidden")
            expect(page.locator("#t-keyboard")).to_have_attribute("aria-pressed", "true")
            # Drain the initial bar timer and connection redraws before
            # returning focus without delivering a window focus event.
            page.wait_for_timeout(2000)
            read("delete document.hasFocus")
            expect(page.locator("#liveInput")).to_be_focused()
            page.keyboard.insert_text("@")
            expected = read("""()=>["AltRight","Digit2","Digit2","AltRight"].map((code,i)=>[
                ...(jet() ? CieloInput.jetKey(CieloInput.usage(code),i<2)
                          : CieloInput.glSwitch(true,code,i<2))
            ])""")
            page.wait_for_function("count=>framesSent.length>=count", arg=len(expected))
            assert read("framesSent.splice(0)") == expected, (model, platform)
            assert read("$('liveBar').classList.contains('collapsed')")
            if platform:
                # A toolbar redraw can remove the focused element without
                # changing the connection status. Restore focus for text
                # events that do not have a preceding physical keydown.
                read("$('liveInput').blur()")
                expect(page.locator("#liveInput")).to_be_focused()
                page.keyboard.insert_text("@")
                page.wait_for_function("count=>framesSent.length>=count", arg=len(expected))
                assert read("framesSent.splice(0)") == expected
            # Settings retain local keyboard focus, and an unsaved host
            # starts in direct mode even if the previous host used live.
            page.click("#t-sliders")
            expect(page.locator("#liveInput")).not_to_be_focused()
            page.wait_for_timeout(750)
            assert read("activeView==='settings' && document.activeElement!==$('liveInput')")
            page.click("#close")
            expect(page.locator("#liveInput")).to_be_focused()
            read("connectTestHost('second.local')")
            assert not read("LiveKeyboard.enabled")
            read("closeSession()")


def check_live_keyboard(page):
    read, click = page.evaluate, page.click
    key = page.keyboard
    page.add_init_script("""
      const platform=sessionStorage.getItem("liveTestPlatform");
      if (platform) {
        window.CieloDesktop=true;
        window.CieloPlatform=platform;
      }
    """)
    check_restored_live_keyboard(page)
    for model, platform in [("gl", "darwin"), ("gl", ""), ("jet", "")]:
        read("""platform=>{
          localStorage.clear();
          sessionStorage.setItem("liveTestPlatform",platform);
        }""", platform)
        page.reload()
        page.set_viewport_size({"width":1160,"height":740} if platform else {"width":320,"height":568})
        if platform:
            desktop = Path(__file__).resolve().parents[1] / "mac"
            page.add_style_tag(path=str(desktop / "desktop.css"))
            read("window.CieloNative.onEvent=()=>{}")
            read((desktop / "desktop.js").read_text())
        read(TRANSPORTS, model)
        assert read("actual.video && hid.status()==='ready'")

        def sent(*chords):
            reports = [[code, down] for chord in chords for down in (True, False)
                       for code in (chord.split() if down else reversed(chord.split()))]
            expected = read("""events=>events.map(([code, down])=>[
              ...(jet() ? CieloInput.jetKey(CieloInput.usage(code),down)
                        : CieloInput.glSwitch(true,code,down))
            ])""", reports)
            page.wait_for_function("count=>framesSent.length>=count",arg=len(expected))
            assert read("framesSent.splice(0)") == expected, (model, chords)
            assert read("!keys.held.size && !keys.latched.size && hid.idle()")

        # Physical positions remain the default in existing sessions.
        assert not read("LiveKeyboard.enabled")
        key.press("Shift+Digit2")
        sent("ShiftLeft Digit2")
        click("#t-keyboard")
        click("#liveToggle")
        expect(page.locator("#keys")).to_be_hidden()
        expect(page.locator("#liveInput")).to_be_focused()
        assert read("LiveKeyboard.enabled")
        assert read("""()=> $("t-keyboard").querySelector("svg").isEqualNode(
              $("liveToggle").querySelector("svg"))""")
        if platform:
            # The desktop pointer listener covers the same area as the live
            # bar. Clicking the editor must never click the remote window.
            click("#liveInput")
            assert not read("buttons.length")
            click("#screen")
            assert read("buttons.splice(0)") == [["left", True], ["left", False]]
            key.press("a")
            sent("KeyA")
            page.wait_for_function('()=>$("liveBar").classList.contains("collapsed")')
            expect(page.locator("#liveInput")).to_be_focused()
            key.press("b")
            sent("KeyB")
            assert not read('$("liveBar").classList.contains("collapsed")')

        # Do not race the automatic collapse timer when clicking controls
        # during the remaining checks, especially on slower CI runners.
        click("#t-sliders")
        click("#liveKeyboardRow")
        page.select_option("#liveVisibility", "always")
        click("#close")
        expect(page.locator("#liveInput")).to_be_focused()

        # Chromium emits multiple input and compositionupdate events in one
        # IME edit. Only the final, committed character may reach the KVM.
        ime = page.context.new_cdp_session(page)
        for text in ("~", "n\u0303"):
            ime.send("Input.imeSetComposition", {
                "text":text, "selectionStart":len(text), "selectionEnd":len(text),
            })
            assert not read("framesSent.length")
        key.insert_text("ñ")
        ime.detach()
        key.press("Shift+Digit2")
        key.insert_text("a\u0301")
        key.press("Tab")
        key.press("Enter")
        sent("Semicolon", "AltRight Digit2", "Quote", "KeyA", "Tab", "Enter")
        if not platform:
            # Editing through the browser instead of pressing a physical key
            # reproduces Android's deletion of surrounding text. An empty
            # editor silently ignores that operation, even with a full queue.
            assert read('$("liveInput").getAttribute("autocorrect")==="off"')
            key.insert_text("🎈ab")
            error = page.locator("#liveError")
            expect(error).to_be_visible()
            pending = page.locator("#livePending")
            expect(pending).to_have_text("🎈ab")
            page.locator("#liveInput").tap(position={"x":1,"y":12})
            read("document.execCommand('delete')")
            expect(pending).to_have_text("🎈a")
            assert read('$("liveCount").textContent.endsWith("Pending · 2")')
            # A non-cancelable beforeinput and its input are a single edit.
            read("""()=>{
              const field=$("liveInput"), inputType="deleteContentBackward";
              field.dispatchEvent(new InputEvent("beforeinput",{inputType,bubbles:true}));
              field.value="";
              field.dispatchEvent(new InputEvent("input",{inputType,bubbles:true}));
            }""")
            expect(pending).to_have_text("🎈")
            read("LiveKeyboard.command(['Backspace'])")
            expect(error).to_be_hidden()
            assert not read("framesSent.length || LiveKeyboard.busy")

            # Run the burst in one event loop turn, before the next HID
            # timer. Only the first character should ever leave the client.
            assert read("""()=>{
              document.execCommand("insertText",false,"abcd");
              const state=()=>[$("livePreview").textContent, framesSent.length];
              const results=[state()];
              for (let i=0;i<3;i++) {
                document.execCommand("delete");
                results.push(state());
              }
              return results;
            }""")==[["bcd",2],["bc",2],["b",2],["",2]]
            sent("KeyA")
            read("document.execCommand('delete')")
            sent("Backspace")
            expect(page.locator("#livePreview")).to_have_text("")

            # Android keyboards can send only beforeinput for these edits.
            # A soft backspace removes the blocked character locally.
            key.insert_text("🎈")
            expect(page.locator("#liveError")).to_be_visible()
            assert read("""()=>["deleteContentBackward","insertLineBreak"].every(inputType=>
              !$("liveInput").dispatchEvent(new InputEvent("beforeinput",
                  {bubbles:true,cancelable:true,inputType})))""")
            sent("Enter")

        # Translation acts on remote shortcuts only. The separate paste
        # shortcut must still read the local clipboard once and request review.
        mod = "Meta" if platform else "Control"
        key.press(mod+"+c")
        key.press(mod+"+v")
        sent("ControlLeft KeyC", "ControlLeft KeyV")
        assert not read("ops.some(a=>a.op==='clipboardText')")
        read("clipboardValue='clipboard🎈'")
        if platform=="darwin":
            # The window can gain focus with both modifiers already held.
            key.down("Meta")
            key.down("Alt")
            read("receive('release')")
            key.press("v")
            key.up("Alt")
            key.up("Meta")
        else:
            key.press(mod+"+Alt+v")
        expect(page.locator("#textDraft")).to_have_value("clipboard🎈")
        page.focus("#textDraft")
        key.type("xy")
        assert read("ops.filter(a=>a.op==='clipboardText').length") == 1
        assert not read("framesSent.length")
        click("#close")

        # The user can keep typing while blocked. A correction and a Tab
        # should apply in order, without an extra Delete reaching the target.
        key.insert_text("a🎈")
        error = page.locator("#liveError")
        expect(error).to_be_visible()
        expect(error).to_contain_text("🎈")
        if not platform:
            # The native Android pointer overlay must yield the full bar to
            # the WebView, including the error buttons after it grows.
            page.wait_for_function("""()=>{
              const r=$("liveBar").getBoundingClientRect(), s=window.liveSurface;
              return s?.liveKeyboard && s.show && Math.abs(s.x+s.liveX-r.x)<1 &&
                  Math.abs(s.y+s.liveY-r.y)<1 && Math.abs(r.width-s.liveW)<1 &&
                  Math.abs(r.height-s.liveH)<1;
            }""")
        sent("KeyA")
        # A local paste must not jump ahead of the blocked character.
        read("clipboardValue='zz'")
        key.press(mod+"+Alt+v")
        assert read("!activeView && !writingText && ops.filter(a=>a.op==='clipboardText').length===1")
        key.type("bc")
        key.press("Backspace")
        key.press("Tab")
        key.press("Enter")
        assert not read("framesSent.length")
        click("#liveReplace")
        page.fill("#liveReplacement", "ñ")
        click("#liveApply")
        sent("Semicolon", "KeyB", "Tab", "Enter")
        expect(error).to_be_hidden()

        key.insert_text("🎈")
        expect(error).to_be_visible()
        key.insert_text("abc")
        key.press(mod+"+z")
        key.type("d")
        click("#liveSkip")
        sent("KeyD")
        key.press("Backspace")
        sent("Backspace")

        # A masked preview must not disclose a rejected character either.
        click("#liveMask")
        key.insert_text("🎈never-save-this")
        expect(error).to_be_visible()
        bar = page.locator("#liveBar")
        expect(bar).not_to_contain_text("never-save-this")
        expect(bar).not_to_contain_text("🎈")
        assert not read("JSON.stringify([localStorage,ops]).includes('never-save-this')")
        key.press("Escape")
        expect(error).to_be_hidden()
        key.press("q")
        sent("KeyQ")
        click("#liveMask")

        # A click cannot change destination while a queue is blocked.
        key.insert_text("🎈click")
        expect(error).to_be_visible()
        read("""()=>{
          receive("input","button","left",true);
          receive("input","button","left",false);
        }""")
        assert not read("buttons.some(([,down])=>down)")
        click("#liveCancel")
        expect(error).to_be_hidden()
        read("receive('input','button','left',true);receive('input','button','left',false)")
        assert read("buttons.slice(-2)") == [["left", True], ["left", False]]
        assert not read("framesSent.length")

        # An interrupted send must never auto-replay even if the new socket
        # is ready as soon as the reset callback returns.
        key.insert_text("z"*80)
        page.wait_for_function("()=>framesSent.length>0")
        read("receive('release')")
        expect(page.locator("#liveResume")).to_be_visible()
        count = read("framesSent.length")
        assert 0 < count < 160
        page.wait_for_timeout(120)
        assert read("framesSent.length") == count
        click("#liveCancel")
        read("framesSent.length=0")
        key.press("k")
        sent("KeyK")

        # Do not retain pending text or share enabled state with a new host.
        key.insert_text("🎈discard")
        expect(error).to_be_visible()
        read("connectTestHost('second.local')")
        assert not read("LiveKeyboard.enabled")
        key.press("Shift+Digit2")
        sent("ShiftLeft Digit2")
        read("connectTestHost('first.local')")
        assert read("LiveKeyboard.enabled")
        expect(error).to_be_hidden()
        key.press("Shift+Digit2")
        sent("AltRight Digit2")

        # Hiding the preview leaves the editor active. Incompatible text
        # must still surface the error and a way back to the settings.
        click("#liveSettings")
        page.select_option("#liveVisibility", "hidden")
        click("#close")
        key.press("a")
        sent("KeyA")
        assert read('$("liveBar").classList.contains("collapsed")')
        key.insert_text("🎈")
        expect(error).to_be_visible()
        click("#liveCancel")
        click("#t-keyboard")
        page.select_option("#liveVisibility", "always")
        click("#close")
        if platform:
            page.wait_for_timeout(2000)  # Longer than the automatic collapse timer.
        assert not read('$("liveBar").classList.contains("collapsed")')
        expect(page.locator("#liveSettings")).to_be_visible()

        # PC keyboard navigation and editing map back to macOS.
        read("window.CieloPlatform='win32';selectOS('mac',false,true)")
        key.press("Control+c")
        key.press("Home")
        sent("MetaLeft KeyC", "MetaLeft ArrowLeft")
        click("#liveDirect")
        assert not read("LiveKeyboard.enabled")
        key.press("Shift+Digit2")
        sent("ShiftLeft Digit2")

        # Changing the mode via Settings need not resize the video.
        click("#t-sliders")
        click("#liveKeyboardRow")
        click("#liveEnable")
        expect(page.locator("#liveInput")).to_be_focused()
        click("#liveSettings")
        click("#liveVirtual")
        expect(page.locator("#keys")).to_be_visible()
        assert not read("LiveKeyboard.enabled")
        read("closeSession()")
    print("OK · Live typing, IME, shortcuts, pending edits and resets on Comet and JetKVM")
