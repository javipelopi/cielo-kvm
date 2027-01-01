"""Exercise clipboard actions through Chromium and Android's physical key bridge."""
from playwright.sync_api import expect


def check_shortcuts(page):
    read = page.evaluate
    pressed = lambda: read("events.filter(([,down])=>down).map(([key])=>key)")
    reads = lambda: read("ops.filter(a=>a.op==='clipboardText').length")

    def native_chord(*codes):
        read("""codes=>{
          for(const code of codes) receive("physical",code,true);
          for(const code of codes.reverse()) receive("physical",code,false);
        }""", list(codes))

    def sent(before):
        expect(page.locator("#shade")).to_be_hidden()
        assert reads() == before + 1
        assert pressed()[-2:] == ["KeyQ","KeyA"] and "KeyV" not in pressed()
        assert read("!writingText && !keys.held.size && !keys.latched.size")

    # The local OS selects shortcuts. The remote OS and layout control typing.
    read("""()=>{
      selectOS("mac",false,true);
      setLayout("FR");
      opts.ctrl=true;
      clipboardValue="aq";
    }""")
    for platform, modifier in [("win32","Control"),("linux","Control"),("darwin","Meta")]:
        read("os=>{window.CieloPlatform=os;translateMarkup();events.length=0}",platform)
        before=reads()
        expect(page.locator("#keyPaste")).to_have_attribute("aria-keyshortcuts",modifier+"+Alt+V")
        expect(page.locator("#keyCopy")).to_have_attribute("aria-keyshortcuts",modifier+"+Alt+C")
        for shortcut in ("Control+c", "Control+v", "Meta+c", "Meta+v", "Control+Shift+v", "Control+Shift+c"):
            page.keyboard.press(shortcut)
        assert pressed().count("KeyC")==3 and pressed().count("KeyV")==3
        assert reads()==before and not read("activeView")
        read("events.length=0")
        page.keyboard.press(modifier+"+Alt+v")
        sent(before)
        read("events.length=0")
        page.keyboard.press(modifier+"+Alt+c")
        expect(page.locator("#ocrPreview")).to_be_visible()
        assert "KeyC" not in pressed() and reads()==before+1
        page.click("#close")
        assert not page.is_visible("#keys")

    # On macOS the user can return from Command+Tab with Command still
    # pressed, then paste twice without lifting either modifier.
    read("events.length=0")
    before=reads()
    page.keyboard.down("Meta")
    read("receive('release')")
    page.keyboard.down("Alt")
    for i in range(2):
        page.keyboard.press("v")
        sent(before+i)
    page.keyboard.up("Alt")
    page.keyboard.up("Meta")
    page.keyboard.press("Meta+Alt+Shift+v")
    page.keyboard.press("Meta+Alt+Control+v")
    assert pressed().count("KeyV")==2 and reads()==before+2

    read("delete window.CieloPlatform;translateMarkup();events.length=0")
    before=reads()
    native_chord("ControlLeft","AltRight","KeyV")
    native_chord("ControlLeft","AltLeft","ShiftLeft","KeyC")
    native_chord("ControlLeft","KeyV")
    assert pressed().count("KeyV")==2 and pressed().count("KeyC")==1
    assert reads()==before and not read("activeView")
    read("receive('physical','ControlLeft',true); receive('physical','AltLeft',true); receive('release')")
    native_chord("KeyV")
    assert reads()==before and pressed()[-1]=="KeyV"
    read("events.length=0")
    native_chord("AltLeft","ControlRight","KeyV")
    sent(before)
    read("""()=>{
      events.length=0;
      save(CieloTuning.storageKey({network:net,provider,host:profiles[profileKey()].host}),{fastKeys:true});
      CieloTuning.start();
    }""")
    native_chord("ControlLeft","AltLeft","KeyV")
    sent(before+1)
    assert pressed()==["KeyQ","KeyA"]
    read("events.length=0")
    native_chord("ControlLeft","AltLeft","KeyC")
    expect(page.locator("#ocrPreview")).to_be_visible()
    assert not pressed()
    page.click("#close")

    # Local editing and physical shortcut recording retain their own key handling.
    read("textPanel()")
    page.focus("#textDraft")
    page.keyboard.press("Control+Alt+v")
    expect(page.locator("#textDraft")).to_be_visible()
    assert reads()==before+2 and not pressed()
    page.click("#close")
    read("shortcutBuilder()")
    page.click("#shortcutCapture")
    page.keyboard.press("Control+Alt+c")
    expect(page.locator("#shortcutKey")).to_have_value("KeyC")
    assert not pressed() and not page.is_visible("#ocrPreview")
    page.click("#close")
    # The JetKVM entry point has a smaller limit. Forward the selected
    # target layout to its own tested report encoder, never a Comet keymap.
    read("""()=>{
      provider="jet";
      window.sentJet=[];
      call.rpc=async()=>({});
      call.paste=async(text,layout,os)=>sentJet.push([text,layout,os]);
      clipboardValue="aq";
    }""")
    native_chord("ControlLeft","AltLeft","KeyV")
    expect(page.locator("#shade")).to_be_hidden()
    assert read("sentJet")==[["aq","FR","mac"]]
    read("clipboardValue='x'.repeat(1025)")
    native_chord("ControlLeft","AltLeft","KeyV")
    expect(page.locator("#textDraft")).to_have_value("")
    assert page.is_disabled("#textSend") and read("sentJet.length")==1
    page.click("#close")
    print("OK · Windows, Linux, macOS and DeX clipboard shortcuts, AltGr and remote key isolation")
