"""Compare real Chromium screenshots with versioned RGB samples, never user screens."""
import argparse
from base64 import b64decode, b64encode
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import zlib

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'app/src/main/assets'
REFERENCES = ROOT / 'tests/visual'
OUTPUT = ROOT / 'build/screenshots'
ORIGIN = 'https://cielo.invalid/'
SIZES = [(320, 568), (412, 892), (844, 390), (1280, 800)]
LANGUAGES = ['en', 'es', 'de', 'fr']


def serve(route):
    assert route.request.url.startswith(ORIGIN)
    name = route.request.url[len(ORIGIN):]
    path = ROOT/'mac/desktop.css' if name == 'desktop.css' else ASSETS/name
    assert path.name == name and path.is_file(), name
    route.fulfill(path=path)


def sample(png):
    # Average each cell of the actual screenshot. A small amount of glyph
    # antialiasing variation across Chromium versions is expected.
    with Image.open(BytesIO(png)) as img:
        return img.convert('RGB').resize((40, 48), Image.Resampling.BOX).tobytes()


def compare(actual, reference):
    baseline = zlib.decompress(b64decode(reference))
    assert len(actual) == len(baseline) == 40*48*3
    delta = [abs(a-b) for a, b in zip(actual, baseline)]
    average = sum(delta)/len(delta)
    changed = sum(max(delta[i:i+3]) > 20 for i in range(0, len(delta), 3))
    if average > 3.0 or changed > 44:
        return f"mean error {average:.2f}, {changed} changed cells"


def inspect_keyboard(page, lang, width):
    # These are synthetic views using the in-memory practice session only.
    def review(name):
        assert page.evaluate("""() => ['sheet','layouts','keys','symbolKeys','rows','layoutResults','menuMatches']
            .map(id=>document.getElementById(id)).filter(node=>node?.offsetWidth)
            .every(node=>node.scrollWidth<=node.clientWidth+1)"""), (lang, width, name)
        page.screenshot(path=OUTPUT/f'{lang}-{width}-{name}.png', animations='disabled')

    page.click('#targetPicker')
    page.click('#targetLayout')
    page.fill('#layoutSearch','Swiss')
    assert page.is_visible('[data-layout="CH-FR"]')
    review('layout-search')
    page.click('#close')
    page.evaluate("start(true)")
    page.click('#t-keyboard')
    review('keyboard')
    page.click('#symbolKeys')
    review('special-characters')
    page.click('#dismissKeys')
    page.click('#t-sliders')
    page.fill('#menuSearch','scroll')
    assert page.is_visible('#menuMatch0')
    review('menu-search')
    page.click('#close')
    page.click('#exit')


def run(update):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    failures = []
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('chromium'),
            args=['--no-sandbox', '--force-color-profile=srgb', '--font-render-hinting=none'])
        for lang in LANGUAGES:
            file = REFERENCES / (lang+'.json')
            expected = {} if update else json.loads(file.read_text())
            samples = {}
            page = browser.new_page(locale=lang, reduced_motion="reduce")
            page.set_default_timeout(30000)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.route('**/*', serve)
            page.add_init_script("""window.CieloNative={post(){},deviceFeatures(){return JSON.stringify({
                multiSession:true,httpsOnly:true,pinShortcut:true,samsung:true,spen:true,apiLevel:36})}};
                if (innerWidth>=1000) {window.CieloDesktop=true; window.CieloPlatform='linux'}""")
            for w, h in SIZES:
                page.set_viewport_size({'width':w,'height':h})
                page.goto(ORIGIN+'index.html')
                if w >= 1000:
                    page.add_style_tag(url=ORIGIN+'desktop.css')
                page.add_style_tag(content='*{animation:none!important;transition:none!important;caret-color:transparent!important}')
                page.evaluate('document.fonts.ready')
                assert page.evaluate('CieloI18n.language') == lang
                def capture(view):
                    name = f'{w}x{h}-{view}'
                    png = page.screenshot(path=OUTPUT/f'{lang}-{name}.png', animations='disabled')
                    overflow = page.evaluate("""() => ['home','sheet','contents','testList','testNext','testTry',
                        'testReview','testFail','testSkip','testPass'].filter(id=>{
                        const node=document.getElementById(id);
                        return node && node.offsetWidth && node.scrollWidth>node.clientWidth+2;
                    })""")
                    if overflow:
                        failures.append((lang, name, 'horizontal overflow', overflow))
                    values = sample(png)
                    samples[name] = b64encode(zlib.compress(values, 9)).decode('ascii')
                    if not update:
                        problem = compare(values, expected[name])
                        if problem:
                            failures.append((lang, name, problem))
                capture('home')
                page.click('#hub')
                page.click('#testAssistant')
                page.mouse.move(0,0)
                capture('checklist')
                page.click('#testNext')
                page.mouse.move(0,0)
                capture('step')
                page.click('#close')
                if w in (320, 412):
                    inspect_keyboard(page, lang, w)
                assert not errors, errors
            page.close()
            print(lang, len(samples), "screens", flush=True)
            if update:
                REFERENCES.mkdir(exist_ok=True)
                file.write_text(json.dumps(samples, indent=2)+'\n')
            else:
                assert expected.keys() == samples.keys()
                # Ensure that a blank frame could never pass this comparison.
                assert compare(bytes(40*48*3), next(iter(expected.values())))
        browser.close()
    assert not failures, failures
    print('OK · 48 screenshots across four viewport sizes and four languages')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--update', action='store_true', help='Replace the local reference samples for review')
    args = parser.parse_args()
    if args.update and os.getenv('CI'):
        parser.error('Reference updates are local only')
    run(args.update)
