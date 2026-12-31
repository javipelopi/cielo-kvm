"""Exercise the shared provider UI with Comet and JetKVM adapters."""
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / 'app/src/main/assets'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('chromium'),
                                 args=['--no-sandbox'])
    errors = []
    page = browser.new_page(locale='es-ES', viewport={'width': 384, 'height': 803})
    page.set_default_timeout(4500)
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.route('**/*', lambda route: route.fulfill(path=assets/route.request.url.split('/')[-1]))
    page.add_init_script("""
    window.ops=[];window.remoteCalls=[];
    window.CieloNative={
      deviceFeatures(){return localStorage.getItem('hardware')||'{}'},
      post(data){
        const a=JSON.parse(data);
        if (!a.id) return;
        ops.push(a);let result={ok:true};
        if (a.op==='probe' && a.provider==='auto') result.provider='gl';
        if (a.action==='identity') result={model:'rm10',version:'1.10.3'};
        if (a.action==='params') result=window.noPrivacy ? {} : {privacy_enable:false};
        if (a.action==='stream') result={params:{desired_fps:30,h264_bitrate:4000}};
        if (a.action==='finger') result={exist:true};
        if (a.action==='ocr') result={text:'<em>plain</em>'};
        setTimeout(()=>receive('reply',a.id,result,''),2);
      },
      socket(){}, send(){}, drop(){}
    };
    """)
    page.goto("https://cielo.invalid/index.html")
    def click(selector):
        page.locator(selector).first.click()
    def tap(label):
        page.locator('#contents button').filter(has_text=label).first.click()
    def value(expr):
        return page.evaluate(expr)
    def wait_for_state(expression):
        # Poll from the test runner without changing the WebView script policy.
        for _ in range(100):
            if value(expression):
                return
            page.wait_for_timeout(50)
        raise AssertionError("Timed out waiting for " + expression)
    def select_provider(model):
        if not page.is_visible('#providers'):
            click('#options summary')
        click('#providers [data-provider='+model+']')
    for w,h in [(320,560),(360,740),(412,845),(840,360),(1280,800),(1920,1080)]:
        page.set_viewport_size({'width': w, 'height': h})
        assert value("document.querySelector('#home').scrollWidth<=innerWidth")
        assert value("document.querySelector('#help').getBoundingClientRect().right<=innerWidth")
    page.set_viewport_size({'width':384,'height':803})
    assert not page.is_visible('#providers') and not page.is_visible('#pass')
    click('#options summary')
    assert value("document.querySelector('#providers [aria-pressed=true]').dataset.provider") == 'auto'
    assert value("document.querySelector('#net [aria-pressed=true]').dataset.net") == 'lan'
    for width in (320, 384):
        page.set_viewport_size({'width':width,'height':803})
        assert value("""[...document.querySelectorAll('#options button,#targetPicker')].every(button=>{
          const rect=button.getBoundingClientRect();
          return rect.left>=0 && rect.right<=innerWidth && button.scrollWidth<=button.clientWidth+1;
        })""")
    click('#compat')
    assert page.locator('#contents .info').count()==2
    click('#contents .info')
    assert page.locator('#contents .callout').first.is_visible()
    click('#close')
    for os_id in ['linux','ipad','bios','android']:
        click('#targetPicker')
        click('#sheet [data-os='+os_id+']')
        click('#doneTarget')
        page.evaluate("start(true)")
        click('#quick button')
        assert value('targetOS') == os_id
        assert page.inner_text('#lastKey') != 'Mueve el cursor'
        click('#t-sliders')
        assert 'S Pen' not in page.inner_text('#contents') and 'DeX' not in page.inner_text('#contents')
        click('#close')
        click('#exit')
    value("""localStorage.setItem("hardware",JSON.stringify({samsung:true,spen:true}))""")
    page.reload()
    page.evaluate("start(true)")
    assert value('targetOS') == 'android'
    click('#target')
    assert page.get_attribute('#sheet [data-os=android]', 'aria-pressed') == 'true'
    click('#doneTarget')
    click('#t-sliders')
    assert 'S Pen' in page.inner_text('#contents') and 'DeX' in page.inner_text('#contents')
    click('#close')
    click('#t-extra');tap('Ratón relativo')
    click('#track button:has-text("Der.")')
    assert page.inner_text('#lastKey') == 'Clic derecho'
    click('#track .round')
    click('#t-keyboard')
    click('[data-code=MetaLeft]');click('[data-code=KeyH]')
    assert page.inner_text('#lastKey') == 'Meta + H'
    click('#dismissKeys')
    click('#quick button:last-child')
    tap('Crear combinación')
    page.fill('#contents input','Test combo')
    tap('Ctrl')
    page.select_option('select', 'KeyJ')
    tap('Guardar en la barra')
    click('#quick button:has-text("Test combo")')
    assert page.inner_text('#lastKey') == 'Ctrl + J'
    click('#exit')
    page.evaluate("""()=>{
      window.startHID=()=>testHID();
      window.Conference=class {configure(){return Promise.resolve()} stop(){}};
      window.JetSession=class {
        constructor(args){this.args=args;this.peers={};this.settings={};this.devices={camera:false,audio:true,microphone:true,mass_storage:true}}
        status(){return 'ready'}
        releaseAll(){}
        stop(){window.stopped=(window.stopped||0)+1}
        async configure(options){this.settings={...options};this.args.onState({...this.settings,ready:true,video:true})}
        async rpc(method,params) {
          remoteCalls.push([method,params]);
          switch(method){
            case 'getUsbDevices':return this.devices;
            case 'getLocalVersion':return {appVersion:'0.5.12',systemVersion:'1.2.3'};
            case 'checkUsbDevices':return {fits:true};
            case 'setUsbDevices':this.devices=params.devices;return true;
            case 'getVirtualMediaState':return this.mounted || null;
            case 'listStorageFiles':return {files:[{filename:'live.iso',size:1024},{filename:'img.bin.incomplete',size:300}]};
            case 'mountWithStorage':this.mounted=params;return true;
            case 'unmountImage':this.mounted=null;return true;
            case 'getStreamQualityFactor':return 1;
            case 'getSupportedVideoCodecs':return ['h264','h265'];
            case 'getVideoCodecPreference':return 'h264';
            case 'getActiveExtension':return 'atx-power';
            case 'getATXState':return {power:true};
          }
        }
      }
    }""")
    page.fill('#host','glkvm.local')
    click('#join')
    page.wait_for_selector('#pass')
    assert value("ops.filter(a=>a.op==='probe').map(a=>a.provider)") == ['auto']
    assert page.inner_text('#authHost') == 'glkvm.local'
    assert page.is_visible('#editUser')
    assert not value("ops.some(a=>a.op==='login' || 'pass' in a)")
    click('#join')
    wait_for_state("DeviceSupport.privacyControl() && DeviceSupport.context().model==='gl-rm10'")
    click('#t-extra')
    before=value("ops.length")
    page.fill('#menuSearch','Privacidad HDMI')
    page.wait_for_selector('#menuMatch0')
    assert value("ops.length") == before
    click('#menuMatch0')
    tap('Ocultar monitor local')
    tap('Cancelar')
    assert not value("ops.some(a=>a.action==='privacy')")
    # A successful read without the switch removes both paths to this command.
    value("window.noPrivacy=true")
    click('#t-extra');click('#videoTool')
    page.wait_for_selector('#advancedToggle')
    assert not page.is_visible('#edidTool')
    click('#advancedToggle')
    page.wait_for_selector('#edidTool')
    assert not page.locator('#contents button').filter(has_text='Ocultar monitor local').count()
    click('#close')
    click('#t-extra')
    page.fill('#menuSearch','Privacidad HDMI')
    assert not page.locator('#menuMatch0').count()
    click('#close')
    value("compatibility()")
    page.wait_for_selector('#capabilities [data-feature="video.privacy"]')
    assert value("DeviceSupport.context().facts['video.privacy']===false")
    page.select_option('#capabilityGroup','power')
    assert page.locator('#capabilities [data-feature="power.atx"]').count()==1
    assert not page.locator('#capabilities [data-feature="video.privacy"]').count()
    page.fill('#contents input[type="search"]','power.atx')
    assert page.locator('#capabilities [data-feature]').count()==1
    page.select_option('#capabilityModel','jet-original')
    assert value("provider==='gl' && DeviceSupport.context().model==='gl-rm10'")
    click('#close')
    click('#t-extra');tap('Leer texto de la pantalla')
    assert page.locator('#contents textarea').input_value()=='<em>plain</em>'
    click('#close')
    click('#exit');click('#contents .primary')
    select_provider('jet')
    assert page.input_value('#host') == 'glkvm.local'
    page.fill('#host','http://jetkvm.local')
    value('ops.length=0')
    click('#join');tap('Cancelar')
    assert value('ops.length') == 0
    click('#join');tap('Conectar por HTTP')
    page.wait_for_selector('#pass')
    assert not page.is_visible('#editUser')
    assert value('ops[0].provider==="jet" && ops[0].allowHttp===true')
    assert not value("ops.some(a=>a.op==='login' || 'pass' in a)")
    page.fill('#pass','test-not-persisted')
    click('#join')
    page.wait_for_selector('#t-camera')
    wait_for_state("DeviceSupport.context().firmware==='0.5.12'")
    assert value("DeviceSupport.context().model==='' && DeviceSupport.details().systemVersion==='1.2.3'")
    assert value("!DeviceSupport.privacyControl() && !DeviceSupport.check('display.ocr')")
    assert value("DeviceSupport.context().configured['video.camera']===false")
    assert value("ops.filter(a=>a.op==='login' && a.pass==='test-not-persisted').length===1")
    assert not value("JSON.stringify(localStorage).includes('test-not-persisted')")
    # The same saved video disclosure applies across KVMs, but the controls
    # and search index are always rebuilt for the current hardware.
    click('#t-sliders');click('#videoTool')
    page.wait_for_selector('#edidTool')
    assert page.is_visible('select[aria-label="Códec remoto"]')
    assert not page.locator('#fecLevel').count()
    click('#advancedToggle')
    click('#close')
    click('#t-extra')
    before=value('remoteCalls.length')
    page.fill('#menuSearch','Códec remoto')
    assert 'Configuración avanzada' in page.inner_text('#menuMatch0 .sub')
    assert value('remoteCalls.length') == before
    click('#menuMatch0')
    page.wait_for_selector('select.menuLocated[aria-label="Códec remoto"]')
    assert page.input_value('select.menuLocated') == 'h264'
    assert not value("remoteCalls.some(x=>x[0]==='setVideoCodecPreference')")
    click('#close')
    click('#t-camera')
    assert not value('want.camera')
    tap('Cambiar USB')
    wait_for_state('actual.camera')
    value("receive('background')")
    assert not value('actual.camera')
    click('#t-extra');click('#powerTool')
    tap('Pulsación larga');tap('Cancelar')
    assert not value('remoteCalls.some(x=>x[0]==="setATXPowerAction")')
    click('#t-usb')
    tap('live.iso');tap('CD/DVD');tap('Montar')
    tap('Desconectar');tap('Ya la he expulsado')
    page.wait_for_selector('button:has-text("Subir imagen")')
    assert not page.locator('button:has-text("img.bin.incomplete")').count()
    assert value('remoteCalls.some(x=>x[0]==="mountWithStorage" && x[1].mode==="CDROM")')
    assert not value("ops.some(a=>['gl','state','otg','enable'].includes(a.op))")
    click('#close')
    click('#exit');click('#contents .primary')
    assert value('window.stopped') == 1
    select_provider('gl')
    assert page.input_value('#host')=='http://jetkvm.local'
    assert value("profiles.lan.host==='glkvm.local' && profiles['jet.lan'].host==='http://jetkvm.local'")
    assert not errors,errors
    print("OK • hardware feature visibility, 6 targets, custom keys, provider isolation, USB, media, power & HTTP consent")
    from language_shortcuts import exercise_editor
    exercise_editor(browser)
    browser.close()
