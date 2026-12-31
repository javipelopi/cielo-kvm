"""Exercise display tools, pointer alignment and desktop typing with fake KVMs."""
import base64
import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ASSETS = Path(__file__).resolve().parents[1] / 'app/src/main/assets'


def edid(name, extension=False):
    """Independent EDID fixture with a monitor name and 1920 × 1080 preferred timing."""
    data = bytearray(256 if extension else 128)
    data[:8] = bytes.fromhex('00 FF FF FF FF FF FF 00')
    data[18:20] = bytes([1, 4])
    data[54:72] = bytes.fromhex('023a801871382d40582c450000000000001e')
    data[75] = 0xfc
    data[77:90] = name.encode().ljust(13)
    if extension:
        data[126] = 1
        data[128:131] = bytes([2, 3, 4])
    for start in range(0, len(data), 128):
        data[start + 127] = -sum(data[start:start + 127]) % 256
    return data.hex().upper()


ORIGINAL = edid('Original')
CUSTOM = edid('Custom', extension=True)
PRESET = edid('Preset')

# The GL native bridge and Jet RPC channel intentionally have different envelopes.
# Delay a read on demand to simulate a late response after closing a panel/session.
MOCKS = """
([current,preset]) => {
  const k = window.kvm = {current, writes:[], moves:[], buttons:[], keys:[]};
  const presets = [{name:'Modelo HDMI', edid:preset}];
  async function read() {
    const value = k.current;
    if (k.delay) {
      k.delay = false;
      await new Promise(resolve => k.resume = resolve);
      k.resume = null;
    }
    return value;
  }
  function write(method, value) {
    k.writes.push([method,value]);
    k.current = value || preset;
    return true;
  }
  CieloNative.post = async raw => {
    const a = JSON.parse(raw);
    if (!a.id) return;
    let result = {ok:true};
    if (a.op === 'export') k.file = {type:a.type, data:a.data};
    if (a.op === 'gl') {
      if (a.action === 'edid') result = {edid:await read()};
      if (a.action === 'edidList') result = {entries:presets};
      if (a.action === 'setEdid') write(a.action,a.edid);
    }
    receive('reply',a.id,result,'');
  };
  class Session {
    constructor(args) { this.args = args; this.peers = {}; }
    status() { return 'ready'; }
    releaseAll() {}
    key(code,down) { k.keys.push([code,down]); return true; }
    button(key,down) { k.buttons.push([key,down]); return true; }
    move(x,y) {
      k.moves.push([x,y]);
      // The simulated host scales X by .8 and Y by .9 and shifts both axes.
      const u=(x+32768)/65535, v=(y+32768)/65535;
      k.cursor = k.second ? [.16+.79*u,.04+.76*v] : [.09+.8*u,.08+.9*v];
      return true;
    }
    async configure(settings) {
      this.settings = settings;
      const canvas = k.canvas = document.createElement('canvas');
      canvas.width = 1280; canvas.height = 720;
      const ctx = canvas.getContext('2d');
      const video = this.args.video;
      video.srcObject = this.stream = canvas.captureStream(20);
      this.clock = setInterval(()=>{
        ctx.fillStyle='#345';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        if (k.cursor) {
          ctx.fillStyle='white';
          ctx.fillRect(canvas.width*k.cursor[0], canvas.height*k.cursor[1], 12, 12);
        }
      },50);
      await video.play();
      this.args.onState({video:true,ready:true});
    }
    stop() {
      clearInterval(this.clock);
      this.stream?.getTracks().forEach(track=>track.stop());
    }
    async rpc(method, params) {
      if (method === 'getEDID') return read();
      if (method === 'getEDIDPresets') return presets;
      if (method === 'setEDID') return write(method,params.edid);
    }
  }
  window.startHID = () => new Session();
  window.Conference = window.JetSession = Session;
}
"""


def action(page, text):
    return page.locator('#contents button').filter(has_text=text)


def open_editor(page):
    page.locator('#t-extra').click()
    page.locator('#videoTool').click()
    page.wait_for_selector('#advancedToggle')
    if not page.locator('details.advancedSettings[open]').count():
        page.locator('#advancedToggle').click()
    page.locator('#edidTool').click()


def import_file(page, name, data):
    with page.expect_file_chooser() as event:
        action(page, 'Importar .bin').click()
    chooser = event.value
    assert not chooser.is_multiple()
    chooser.set_files({'name': name, 'mimeType': 'application/octet-stream', 'buffer': data})


def connect(page, host, provider):
    page.locator('#options summary').click()
    page.locator(f'#providers [data-provider={provider}]').click()
    page.fill('#host', host)
    page.locator('#join').click()
    page.wait_for_selector('#pass')
    page.locator('#join').click()
    page.wait_for_function('() => online && actual.video && $("remote").videoWidth===1280')


def check_mac_autotype(page):
    # macOS Unicode events can carry the same physical KeyA position for
    # each character. Use a mixed synthetic sample with no clipboard access.
    assert page.evaluate("desktopClient && CieloPlatform==='darwin' && targetOS==='mac'")
    page.evaluate("setLayout('ES')")

    def autotype(sample):
        page.evaluate("""s => {
          for (const key of s) {
            for (const type of ['keydown','keyup']) {
              document.activeElement.dispatchEvent(new KeyboardEvent(type, {
                code:'KeyA', key, bubbles:true, cancelable:true
              }));
            }
          }
        }""", sample)

    def chord(*codes):
        return [[c, True] for c in codes] + [[c, False] for c in reversed(codes)]

    autotype('aB7@.z')
    page.keyboard.press('Tab')
    page.keyboard.press('Enter')
    page.keyboard.press('Control+a')
    assert page.evaluate('kvm.keys.splice(0)') == (
        chord('KeyA') + chord('ShiftLeft', 'KeyB') + chord('Digit7') +
        chord('AltLeft', 'Digit2') + chord('Period') + chord('KeyZ') +
        chord('Tab') + chord('Enter') + chord('ControlLeft', 'KeyA')
    )
    assert page.evaluate('!keys.held.size && !keys.latched.size')
    page.evaluate("setLayout('FR')")
    autotype('aq')
    assert page.evaluate('kvm.keys.splice(0)') == chord('KeyQ') + chord('KeyA')
    page.evaluate("setLayout('ES')")

    open_editor(page)
    page.locator('#edidHex').focus()
    autotype('B@a')
    assert page.evaluate('kvm.keys') == []
    page.locator('#close').click()
    autotype('漢')
    assert page.evaluate('kvm.keys') == []
    expect(page.locator('#toast')).to_be_visible()
    expect(page.locator('#toast')).not_to_contain_text('漢')
    page.keyboard.press('Tab')
    page.keyboard.press('Enter')
    autotype('B@a')
    assert page.evaluate("activeView==='inputPaused' && kvm.keys.length===0")
    assert '漢' not in page.locator('#contents').inner_text()
    page.locator('#close').click()
    autotype('z')
    assert page.evaluate('kvm.keys.splice(0)') == chord('KeyZ')


def check_display_profiles(page, provider):
    # The client monitor, the 412-pixel window and the incoming 720p picture
    # are intentionally different. Moving the window must never change HDMI.
    def monitor(width, height):
        page.evaluate("""([width,height]) => {
          Object.defineProperties(window.screen, {
            width:{value:width,configurable:true}, height:{value:height,configurable:true}
          });
          window.dispatchEvent(new Event('resize'));
        }""", [width, height])

    match = page.locator('#edidMatch')
    choices = page.locator('#edidChoices')
    field = page.locator('#edidHex')

    def load():
        page.locator('#edidLoad').click()
        # Decode the preferred timing independently of Cielo's preview.
        data = bytes.fromhex(field.input_value())
        assert len(data) in (128, 256) and data[126] == len(data) // 128 - 1
        assert all(sum(data[i:i + 128]) % 256 == 0 for i in range(0, len(data), 128))
        expect(action(page, 'Aplicar perfil personalizado')).to_be_enabled()
        return data[56] + ((data[58] & 0xf0) << 4), data[59] + ((data[61] & 0xf0) << 4)

    monitor(2880, 1800)
    open_editor(page)
    expect(choices).to_have_value('auto')
    expect(match).to_contain_text('1440 × 900')
    expect(field).to_have_value('')
    expect(choices.locator('option[value="3440x1440"]')).to_have_count(int(provider == 'gl'))
    assert load() == (1440, 900)
    first = field.input_value()
    monitor(3840, 2160)
    width, height = (1920, 1080) if provider == 'jet' else (3840, 2160)
    expect(match).to_contain_text(f'{width} × {height}')
    expect(field).to_have_value(first)
    assert load() == (width, height)

    # Explicit ultrawide modes must stay opt-in, including on an ultrawide monitor.
    monitor(3440, 1440)
    expect(choices).to_have_value('auto')
    alternative = page.locator('#edidAlternative')
    expected = '1720 × 720' if provider == 'jet' else '3440 × 1440'
    expect(alternative).to_contain_text(expected)
    width, height = load()
    assert width < 2 * height
    second = field.input_value()
    alternative.click()
    expect(match).to_contain_text(expected)
    expect(field).to_have_value(second)
    choices.select_option('1920x800')
    expect(field).to_have_value(second)
    assert load() == (1920, 800)
    action(page, 'Aplicar perfil personalizado').click()
    expect(page.locator('#contents code')).to_contain_text('1920 × 800')
    expect(page.locator('#contents')).to_contain_text('Experimental')
    assert page.evaluate('kvm.writes.length===0 && get(editorKey(),null)===null')
    action(page, 'Cancelar').click()
    assert page.evaluate('kvm.writes.length===0 && get(editorKey(),null)===null')
    page.evaluate('() => {delete screen.width; delete screen.height}')


def check_editor(page, provider):
    write_method = 'setEDID' if provider == 'jet' else 'setEdid'
    status = page.locator('#contents [role=status]')
    custom = action(page, 'Aplicar perfil personalizado')
    confirm = action(page, 'Aplicar EDID')
    factory = action(page, 'Restaurar EDID de fábrica')
    field = page.locator('#edidHex')
    open_editor(page)
    expect(page.locator('#contents')).to_contain_text('Original · 1920 × 1080')
    expect(factory).to_have_count(int(provider == 'jet'))
    action(page, 'Guardar EDID actual').click()
    page.wait_for_function("() => kvm.file?.type==='bin'")
    assert base64.b64decode(page.evaluate('kvm.file.data')) == bytes.fromhex(ORIGINAL)
    action(page, 'Editar el actual').click()
    expect(field).to_have_value(ORIGINAL)
    expect(custom).to_be_disabled()
    # An invalid second block must clear a previously valid candidate.
    field.fill(CUSTOM)
    expect(custom).to_be_enabled()
    corrupt = bytearray.fromhex(CUSTOM)
    corrupt[-1] ^= 1
    import_file(page, 'bad.bin', bytes(corrupt))
    expect(status).to_contain_text('incorrecta en el bloque 2')
    expect(field).to_have_value('')
    expect(custom).to_be_disabled()
    import_file(page, 'large.edid', b'0' * 4097)
    expect(status).to_contain_text('demasiado grande')
    import_file(page, 'monitor.bin', bytes.fromhex(CUSTOM))
    expect(status).to_contain_text('256 bytes · Verificado')
    expect(field).to_have_value(CUSTOM)
    custom.click()
    expect(page.locator('#contents code')).to_contain_text('Custom')
    action(page, 'Cancelar').click()
    assert page.evaluate('kvm.writes.length===0 && get(editorKey(),null)===null')

    open_editor(page)
    wrapped = '\n'.join(CUSTOM[i:i+32].lower() for i in range(0,len(CUSTOM),32))
    import_file(page, 'monitor.txt', wrapped.encode())
    expect(field).to_have_value(CUSTOM)
    custom.click()
    confirm.click()
    expect(page.locator('#toast')).to_have_text('El KVM ha confirmado el EDID.')
    writes = [[write_method, CUSTOM]]
    assert page.evaluate('kvm.writes') == writes
    assert page.evaluate('get(editorKey(),null)') == ORIGINAL
    open_editor(page)
    action(page, 'Recuperar perfil anterior').click()
    expect(page.locator('#contents code')).to_contain_text('Original')
    confirm.click()
    writes.append([write_method, ORIGINAL])
    assert page.evaluate('kvm.writes') == writes
    assert page.evaluate('get(editorKey(),null)') == CUSTOM

    # A second user changes the EDID while the confirmation is on screen.
    open_editor(page)
    action(page, 'Modelo HDMI').click()
    page.evaluate('v => kvm.current=v', CUSTOM)
    confirm.click()
    expect(page.locator('#toast')).to_contain_text('otra sesión')
    assert page.evaluate('kvm.writes') == writes
    assert page.evaluate('get(editorKey(),null)') == CUSTOM
    if provider == 'jet':
        open_editor(page)
        factory.click()
        expect(page.locator('#contents code')).to_have_text('Perfil de fábrica')
        confirm.click()
        writes.append([write_method, ''])
        assert page.evaluate('kvm.writes') == writes

    # Reads resolving after the user leaves the editor must not reopen it.
    page.evaluate('kvm.delay=true')
    open_editor(page)
    page.wait_for_function('() => !!kvm.resume')
    page.locator('#close').click()
    page.evaluate('kvm.resume()')
    expect(field).to_have_count(0)
    # A pending write blocks manual exit and screen handover. Simulate a forced
    # generation change while awaiting the last read before writing to the KVM.
    open_editor(page)
    field.fill(ORIGINAL)
    custom.click()
    page.evaluate('kvm.delay=true')
    confirm.click()
    page.wait_for_function('() => !!kvm.resume')
    page.locator('#exit').click()
    expect(page.locator('#toast')).to_contain_text('Espera')
    assert page.evaluate('detachDisplay()') == -1
    page.evaluate('++epoch; kvm.resume()')
    page.wait_for_function('() => !changingEDID')
    assert page.evaluate('kvm.writes') == writes
    page.locator('#exit').click()
    action(page, 'Cerrar sesión').click()
    connect(page, 'other.local', provider)
    assert page.evaluate('get(editorKey(),null)') is None


def open_alignment(page):
    page.locator('#t-sliders').click()
    page.locator('#alignPointer').click()


def calibrate(page, name):
    open_alignment(page)
    action(page, 'Iniciar calibración').click()
    for step in (1, 2):
        expect(page.locator('h2')).to_contain_text(f'{step} de 2')
        preview = page.locator('.cursorPreview')
        page.wait_for_function("() => document.querySelector('.cursorPreview')?.videoWidth===1280")
        assert preview.evaluate("v => v.srcObject === $('remote').srcObject")
        # Wait through the app's 650 ms cursor settling interval before tapping.
        page.wait_for_timeout(700)
        x, y = page.evaluate('kvm.cursor')
        rect = preview.bounding_box()
        preview.tap(position={'x': rect['width'] * x, 'y': rect['height'] * y})
    assert page.locator('#profileName').input_value()
    page.fill('#profileName', name)
    action(page, 'Guardar').click()
    expect(page.locator('#toast')).to_contain_text('Alineación guardada')
    assert page.evaluate('get(pointerKey(),null).active') == name
    assert page.evaluate('kvm.moves.slice(-2)') == [[-19661,-19661],[19660,19660]]
    assert page.evaluate('kvm.buttons') == []


def check_pointer(page):
    def switch_os(target):
        page.locator('#t-sliders').click()
        page.locator(f'#contents [data-os={target}]').click()
        page.locator('#close').click()
        assert page.evaluate('targetOS') == target

    # Send a native absolute move to the observed image position. It should
    # place the real host cursor at that spot, within touch rounding error.
    def move(corrected=True):
        page.evaluate("receive('input','move',6553,-11797)")  # normalized 60%, 32%
        if corrected:
            x, y = page.evaluate('kvm.cursor')
            assert abs(x - .60) < .01 and abs(y - .32) < .01, (x, y)
        else:
            assert page.evaluate('kvm.moves.at(-1)') == [6553,-11797]

    calibrate(page, 'Equipo A')
    move()
    page.evaluate('kvm.canvas.width=960')
    page.wait_for_function('() => $("remote").videoWidth===960')
    move(False)
    page.evaluate('kvm.canvas.width=1280')
    page.wait_for_function('() => $("remote").videoWidth===1280')
    move()
    switch_os('win')
    move(False)
    switch_os('mac')
    move()
    page.evaluate('kvm.second=true')
    calibrate(page, 'Equipo B')
    move()
    assert page.evaluate('get(pointerKey(),null).items.length') == 2
    page.evaluate('kvm.second=false')
    open_alignment(page)
    action(page, 'Equipo A').click()
    move()
    open_alignment(page)
    action(page, 'Sin corrección').click()
    move(False)
    open_alignment(page)
    page.locator('[aria-label="Eliminar Equipo B"]').click()
    action(page, 'Eliminar').click()
    expect(page.locator('[aria-label="Eliminar Equipo B"]')).to_have_count(0)
    expect(page.locator('[aria-label="Eliminar Equipo A"]')).to_be_visible()
    page.locator('#close').click()
    assert page.evaluate('kvm.buttons') == []


def session_page(browser, provider, errors, desktop=False):
    page = browser.new_page(locale='es-ES', viewport={'width': 412, 'height': 850}, has_touch=not desktop)
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.set_default_timeout(5000)
    page.route('**/*', lambda r: r.fulfill(path=ASSETS/r.request.url.split('/')[-1]))
    page.add_init_script('window.CieloNative={post(){}}')
    if desktop:
        page.add_init_script("window.CieloDesktop=true; window.CieloPlatform='darwin'")
    page.goto('https://cielo.invalid/index.html')
    page.evaluate(MOCKS, [ORIGINAL, PRESET])
    connect(page, provider + '.local', provider)
    return page


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('chromium'),
                                     args=['--no-sandbox'])
        for provider in ('gl', 'jet'):
            errors = []
            page = session_page(browser, provider, errors)
            check_display_profiles(page, provider)
            check_editor(page, provider)
            check_pointer(page)
            assert not errors, errors
            page.close()
            print(f'OK • {provider} EDID matching, import, restore, cancellation, stale sessions and pointer alignment')
            desktop = session_page(browser, provider, errors, desktop=True)
            check_mac_autotype(desktop)
            assert not errors, errors
            desktop.close()
            print(f'OK • {provider} simulated macOS Unicode Auto-Type, physical shortcuts and local dialog isolation')
        browser.close()
