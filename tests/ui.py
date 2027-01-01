"""Exercise the actual UI document, local controls and simulated native API responses."""
import os
import shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
assets=Path(__file__).resolve().parents[1]/'app/src/main/assets'
def bridge(route):
    src=assets/route.request.url.split('/')[-1]
    if src.parent==assets and src.is_file():
        route.fulfill(path=src)
    else:
        raise AssertionError('Unexpected resource '+str(src))


def check_keyboard_fit(page):
    # Body overflow is hidden. A crowded toolbar can still scroll on its own,
    # taking the layout picker or the dismiss button out of reach.
    problems = page.evaluate("""() => {
      const issues = [];
      for (const selector of ['#keys', '.keyTools', '#layouts', '#rows']) {
        const area = document.querySelector(selector);
        if (area.scrollWidth > area.clientWidth + 1) issues.push(selector + ' scrolls');
      }
      for (const id of ['quickAt','symbolKeys']) {
        const r = document.getElementById(id).getBoundingClientRect();
        if (r.width < 24 || r.height < 24) issues.push(id + ' is too small');
      }
      for (const b of document.querySelectorAll('.keyTools button, #rows [data-symbol]')) {
        const r = b.getBoundingClientRect();
        if (r.left < -1 || r.right > innerWidth + 1 || !r.width || !r.height)
          issues.push((b.id || b.textContent) + ' is clipped');
      }
      return issues;
    }""")
    assert not problems, (page.viewport_size, problems)


def check_character(page, selector, expected):
    page.locator(selector).click()
    expect(page.locator('#lastKey')).to_have_text(expected)
    page.wait_for_function('() => !keys.held.size && !keys.latched.size && hid.idle()')


with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('chromium'),
        args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
    p=b.new_page(locale='es-ES', viewport={'width':412,'height':845})
    errors=[]
    p.set_default_timeout(4500)
    p.on("pageerror",lambda e:errors.append(str(e)))
    p.route('**/*',bridge)
    p.add_init_script("""window.observed=[];window.frames=[];
    window.unit={online:true,drive_partition:{connected:false},drive:{connected:false},storage:{images:{'mac.iso':{size:1000},'a + b.txt':{size:17}}}};
    window.CieloNative={
      post(data){
        const {op,id,host,pin,provider}=JSON.parse(data);observed.push(op);
        let r={ok:true};
        if(op==='probe'&&!pin) r={verify:'b'.repeat(64),host};
        if(op==='probe' && provider==='auto')r.provider='gl';
        if(op==='state')r=unit;
        if(op==='mount'||op==='eject')unit.drive_partition.connected=op==='mount';
        if(op==='disc'||op==='ejectDisc')unit.drive.connected=op==='disc';
        if(op==='otg')r={enable_camera:true,enable_mic:true,start_flash:true};
        if(id)setTimeout(()=>receive('reply',id,r,''),4);
      },
      send(id,value,binary){frames.push([value,binary])},
      socket(id,path){setTimeout(()=>receive('socket',id,'open',''),2)},drop(id){}
    };""")
    p.goto('https://cielo.invalid/index.html')
    def click(selector):p.locator(selector).first.click()
    assert p.locator('#practice').count() == 0
    def pick(code, query=None):
        click('#layouts')
        p.fill('#layoutSearch',query or code)
        click(f'#layoutResults [data-layout="{code}"]')
        assert p.inner_text('#layouts') == code
    for w,h in [(320,560),(360,650),(412,845),(840,360),(1200,720),(1920,1080)]:
        p.set_viewport_size(dict(width=w,height=h))
        assert p.evaluate("()=>document.body.scrollWidth<=innerWidth")
        p.evaluate("start(true)")
        p.evaluate("()=>receive('input','button','right',true)")
        assert p.inner_text('#lastKey')=='Clic derecho'
        p.evaluate("()=>receive('input','button','right',false)")
        click('#t-keyboard')
        click('[data-code=MetaLeft]')
        click('[data-code=KeyC]')
        assert p.inner_text('#lastKey')=='⌘ + C'
        pick('CH')
        assert p.inner_text('[data-code=KeyY]')=='z'
        check_keyboard_fit(p)
        if w == 320:
            check_character(p, '#quickAt', '⌥ + G')
        click('#symbolKeys')
        p.wait_for_selector('#rows [data-symbol="@"]')
        check_keyboard_fit(p)
        if w == 320:
            check_character(p, '#rows [data-symbol="#"]', '⌥ + 3')
            check_character(p, '#rows [data-symbol="@"]', '⌥ + G')
            check_character(p, '#rows [data-symbol="["]', '⌥ + 5')
        click('#symbolKeys')
        assert p.inner_text('#rows [data-code=KeyY]') == 'z'
        if w == 320:
            pick('US')
            check_character(p, '#quickAt', '⇧ + 2')
            assert p.inner_text('#symbolKeys') == 'Caracteres'
            pick('FR','AZERTY')
            assert p.inner_text('[data-code=KeyQ]') == 'a'
            pick('DE','aleman')
            assert p.inner_text('[data-code=KeyZ]') == 'y'
            pick('RU','русский')
            assert p.is_disabled('#quickAt')
            pick('US-INTL','us intl')
            check_keyboard_fit(p)
            click('#symbolKeys')
            p.wait_for_selector('#symbolGrid [data-symbol]')
            assert p.locator('#symbolGrid button').count() > 45
            p.locator('.symbolArrows button').last.click()
            p.wait_for_function('() => $("symbolGrid").scrollTop > 0')
            click('#symbolKeys')
            pick('CH')
        click('#dismissKeys')
        click('#expand')
        p.evaluate("()=>receive('back')")
        assert p.is_visible('#bar')
        click('#exit')
    p.set_viewport_size(dict(width=412,height=845))
    click('#targetPicker')
    click('#sheet [data-os=win]')
    click('#targetLayout')
    click('#sheet [data-layout=US]')
    click('#targetLayout')
    assert p.get_attribute('#sheet [data-layout=US]', 'aria-pressed') == 'true'
    click('#sheet [data-layout=ES]')
    click('#doneTarget')
    assert p.inner_text('#device')=='PC'
    assert p.inner_text('#selectedTarget')=='Windows · ES'
    p.evaluate("start(true)")
    click('#quick button:has-text("Copiar")')
    assert p.inner_text('#lastKey')=='Ctrl + C'
    click('#t-keyboard')
    assert p.inner_text('[data-code=MetaLeft]')=='Win'
    click('[data-code=ShiftLeft]')
    assert p.inner_text('[data-code=Digit2]') == '"'
    check_character(p, '#quickAt', 'AltGr + 2')
    assert p.inner_text('[data-code=Digit2]') == '2'
    click('[data-code=AltRight]'); assert p.inner_text('[data-code=Digit2]')=='@'
    click('#keyOS')
    click('#sheet [data-os=mac]')
    click('#targetLayout')
    assert p.get_attribute('#sheet [data-layout=CH]', 'aria-pressed') == 'true'
    click('#doneTarget')
    assert 'macOS' in p.inner_text('#target')
    assert p.inner_text('[data-code=MetaLeft]')=='⌘' and p.inner_text('[data-code=KeyY]')=='z'
    assert not p.evaluate("()=>keys.latched.size")
    click('#t-sliders')
    click('#sheet [data-os=win]')
    click('#close')
    click('#dismissKeys')
    click('#exit')
    p.reload()
    assert p.inner_text('#device')=='PC'
    p.evaluate("start(true)")
    # The chevrons open the picker without toggling a live channel.
    click('#pick-camera')
    p.wait_for_selector('[data-side=user]')
    assert not p.evaluate("want.camera || testStreams.camera")
    click('#close')
    click('#pick-speaker')
    click('#testSpeaker')
    p.wait_for_function("()=>!document.getElementById('testMic').disabled")
    assert not p.evaluate("want.mic || want.speaker || testStreams.mic")
    click('#close')
    click('#t-camera')
    p.wait_for_function("()=>document.getElementById('self').videoWidth>0")
    assert p.is_visible('#flipLens')
    click('#flipLens')
    p.wait_for_function("()=>want.facing==='environment' && actual.camera && !!testStreams.camera")
    p.evaluate("()=>receive('orientation',1,0)")
    p.wait_for_function("()=>{const v=document.querySelector('#self');return v.videoHeight>v.videoWidth && v.videoWidth>0}")
    p.evaluate("()=>receive('orientation',1,3)")
    p.wait_for_function("()=>{const v=document.querySelector('#self');return v.videoWidth>v.videoHeight}")
    click('#flipLens')
    p.wait_for_function("()=>want.facing==='user' && actual.camera && !!testStreams.camera")
    click('#t-sliders');click('#cameraSettings')
    p.wait_for_selector('.lens')
    p.evaluate("()=>window.firstCam=testStreams.camera.getVideoTracks()[0]")
    click('[data-quality=eco]')
    p.wait_for_function("()=>firstCam.readyState==='ended' && actual.camera && want.quality==='eco' && !!testStreams.camera")
    click('[data-side=environment]')
    p.wait_for_function("()=>want.facing==='environment' && !!testStreams.camera && !!document.querySelector('.lens')")
    click('.lens')
    p.wait_for_function("()=>want.device && testStreams.camera?.getVideoTracks()[0].getSettings().deviceId===want.device")
    click('[data-quality=hd]')
    p.wait_for_function("()=>want.quality==='hd' && !!testStreams.camera && document.querySelector('#cameraStats').textContent.includes('sin envío')")
    assert p.evaluate("()=>cameraConstraints(want).width.ideal===1920")
    click('#close')
    click('#t-mic')
    p.wait_for_function("()=>actual.camera&&actual.mic")
    p.evaluate("()=>{window.oldCam=testStreams.camera; window.oldMic=testStreams.mic; receive('release')}")
    assert p.evaluate("()=>want.camera && want.mic && [...oldCam.getTracks(),...oldMic.getTracks()].every(t=>t.readyState==='live')")
    click('#pick-mic')
    click('#testMic')
    p.wait_for_function("()=>document.getElementById('testSpeaker').disabled")
    click('#close')
    assert p.evaluate("()=>oldMic===testStreams.mic && oldMic.getAudioTracks()[0].readyState==='live'")
    p.evaluate("()=>receive('background')")
    assert p.evaluate("()=>[...oldCam.getTracks(),...oldMic.getTracks()].every(t=>t.readyState==='ended')")
    assert not p.is_visible('#flipLens')
    click('#exit')
    click('#options summary')
    click('[data-net=tail]')
    p.fill('#host','100.101.102.103')
    assert not p.is_visible('#pass')
    click('#join')
    p.wait_for_selector('code')
    assert p.evaluate("()=>detachDisplay()===-1")
    assert p.evaluate("()=>!observed.includes('login')")
    click('#sheet .primary')
    p.wait_for_selector('#pass')
    assert p.evaluate("()=>observed.filter(op=>op==='probe').length===2 && !observed.includes('login')")
    p.fill('#pass','fixture-password')
    click('#join')
    p.wait_for_function("()=>online && hid.status()==='ready'")
    assert p.evaluate("()=>!JSON.stringify(localStorage).includes('fixture-password')")
    state=p.evaluate("()=>{observed.length=0;want.speaker=true;return detachDisplay()}")
    assert state==9 and p.evaluate("()=>sockets.size===0 && !observed.includes('disconnect')")
    p.reload()
    p.evaluate("s=>receive('resumeDisplay',s)",state)
    p.wait_for_function("()=>online && hid.status()==='ready' && want.speaker && !want.mic && !want.camera")
    assert p.evaluate("()=>!observed.includes('login')")
    # Media negotiation is tested separately. No actions until desktop is visible.
    click('#t-usb')
    click('#contents .primary')
    click('#contents .primary')
    click('button:has-text("Ya la he expulsado")')
    click('button:has-text("Montar como CD/DVD")')
    click('button:has-text("Ya la he expulsado")')
    p.wait_for_function("()=>observed.includes('ejectDisc') && !usbBusy")
    click('#close');click('#exit');click('#contents .primary')
    assert p.evaluate("()=>!online && sockets.size===0 && observed.includes('disconnect')")
    # Same session, four display changes with a previously zoomed desktop.
    p.evaluate("start(true)")
    click('#expand')
    cdp=p.context.new_cdp_session(p)
    for w,h,d in [(1536,824,1.25),(412,842,3.5),(1920,1060,1),(360,710,3)]:
        state=p.evaluate("()=>{receive('zoom',3,120,50);return detachDisplay()}")
        assert state==6
        cdp.send("Emulation.setDeviceMetricsOverride",dict(width=w,height=h,deviceScaleFactor=d,mobile=True))
        p.reload()
        p.evaluate("s=>receive('resumeDisplay',s)",state)
        p.wait_for_function("()=>online && full && !document.querySelector('#plane').style.transform")
        assert p.evaluate("""()=>{const r=document.querySelector('#screen').getBoundingClientRect();
            return r.x===0 && r.y===document.getElementById("handle").offsetHeight && Math.abs(r.width-innerWidth)<1 && Math.abs(r.bottom-innerHeight)<1}""")
        assert p.evaluate("()=>[innerWidth,innerHeight,devicePixelRatio]")==[w,h,d]
    p.evaluate("()=>receive('zoom',2,45,55)")
    cdp.send("Emulation.setDeviceMetricsOverride",dict(width=855,height=410,deviceScaleFactor=3,mobile=True))
    p.wait_for_function("()=>innerWidth===855 && !document.querySelector('#plane').style.transform")
    p.evaluate("()=>receive('back')")
    click('#t-sliders');click('#refreshDisplay')
    assert p.evaluate("()=>observed.includes('refreshDisplay')")
    assert not errors,errors
    print("OK • 6 viewports, quick @, symbol keys, background camera / mic release, TLS confirmation, USB and ISO, exit")
    b.close()
