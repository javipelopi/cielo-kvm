"""Test in-place language and shortcut changes against the bundled UI."""
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "app/src/main/assets"


def exercise_editor(browser):
    page = browser.new_page(locale="fr-CH", viewport={"width": 390, "height": 820}, has_touch=True)
    page.set_default_timeout(5500)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("**/*", lambda r: r.fulfill(path=ASSETS / r.request.url.split("/")[-1]))
    page.add_init_script("""window.events = []; window.CieloNative = {
      setLanguage: lang => events.push(lang),
      deviceFeatures: () => JSON.stringify({biometric:true}),
      post(data) {
        const {op, id} = JSON.parse(data);
        events.push(op);
        if (id) setTimeout(() => receive('reply', id, {ok:true}, ''), 2);
      }
    };""")
    page.goto("https://cielo.invalid/index.html")
    click = page.click
    js = page.evaluate
    text = page.inner_text
    order = lambda: js("favorites.slice()")
    edit = "#quick button:last-child"
    first = "#shortcutList .shortcutItem:first-child"
    last = "#shortcutList .shortcutItem:last-child"

    def check_home_width():
        for width, height in [(320, 560), (600, 360), (840, 360), (390, 820)]:
            page.set_viewport_size({"width": width, "height": height})
            assert js("""() => document.getElementById("home").scrollWidth <= innerWidth &&
              document.getElementById("language").getBoundingClientRect().right <= innerWidth""")

    assert text("#join") == "Se connecter"
    page.fill("#host", "demo.local")
    assert not page.is_visible("#pass")
    languages = [("en", "Connect"), ("es", "Conectar"), ("de", "Verbinden"),
                 ("auto", "Se connecter"), ("en", "Connect")]
    for lang, label in languages:
        click("#language")
        click(f"[data-language={lang}]")
        assert text("#join") == label
        assert js("document.documentElement.lang") == ("fr" if lang == "auto" else lang)
        assert page.input_value("#host") == "demo.local"
        check_home_width()
    assert js("events") == ["fr", "en", "es", "de", "fr", "en"]
    click("#options summary")
    click("[data-provider=gl]")
    click("#join")
    page.fill("#pass", "Cancelar")
    page.check("#remember")
    for lang, label in [("es", "Iniciar sesión"), ("de", "Anmelden"),
                        ("auto", "Ouvrir la session"), ("en", "Sign in")]:
        click("#language")
        click(f"[data-language={lang}]")
        assert text("#join") == label
        assert js("document.documentElement.lang") == ("fr" if lang == "auto" else lang)
        assert page.input_value("#host") == "demo.local"
        assert page.input_value("#pass") == "Cancelar" and page.is_checked("#remember")
        assert not js("JSON.stringify(localStorage).includes('Cancelar')")
        check_home_width()
    assert not js("events.includes('login')")
    click("#editConnection")
    assert not page.is_visible("#pass") and page.input_value("#pass") == ""
    assert page.input_value("#host") == "demo.local"
    page.reload()
    assert text("#join") == "Connect"
    page.evaluate("start(true)")
    click("#t-keyboard")
    assert text("#symbolKeys")=="Special characters"
    click("#layouts")
    page.fill("#layoutSearch","Swiss")
    click('[data-layout="CH"]')
    click("#dismissKeys")
    click("#t-sliders")
    click("#languageSettings")
    click("[data-language=de]")
    assert text("h2") == "Optionen"
    assert js("online && demo && opts.layout === 'CH' && !events.includes('disconnect')")
    click("#close")
    for width in [320, 360, 390]:
        page.set_viewport_size({"width": width, "height": 820})
        assert js("[...document.querySelectorAll('#tools button')].every(b=>b.scrollWidth<=b.clientWidth+1)")
    click(edit)
    original = order()
    click(first + " .moveDown")
    assert order() == [original[1], original[0], *original[2:]]
    click("#shortcutList .shortcutItem:nth-child(2) .moveUp")
    assert order() == original

    # Move the first shortcut to third place using the grip instead of buttons.
    grip = page.locator(first + " .grip")
    dest = page.locator("#shortcutList .shortcutItem:nth-child(3)")
    grip.drag_to(dest)
    assert order() == [original[1], original[2], original[0], *original[3:]]
    moved = order()
    click("#newShortcut")
    page.fill("#shortcutName", "Copiar")
    click("#shortcutCapture")
    page.keyboard.press("Control+Shift+j")
    assert page.input_value("#shortcutKey") == "KeyJ"
    assert js("document.querySelectorAll('[data-modifier][aria-pressed=true]').length") == 2
    assert text("#lastKey") == "Bewege den Mauszeiger"
    click("#shortcutSave")
    custom = order()[-1]
    assert order() == moved + [custom]
    assert js("actions[favorites.at(-1)][2]") == "ControlLeft ShiftLeft KeyJ"
    click('#quick button:has-text("Copiar")')
    assert text("#lastKey") == "⌃ + ⇧ + J"

    click(edit)
    click(last + " .moveUp")
    click(f'[data-shortcut="{custom}"] .editCombo')
    page.fill("#shortcutName", "Copiar {0}")
    click("#shortcutCapture")
    js("""() => {for (const key of ['MetaLeft','Space']) receive('physical',key,true);
                 for (const key of ['Space','MetaLeft']) receive('physical',key,false)}""")
    click("#shortcutSave")
    assert order()[-2] == custom
    assert js("actions[favorites.at(-2)][2]") == "MetaLeft Space"
    click(f'[data-shortcut="{custom}"] .unpin')
    assert order() == moved
    click(f'#availableShortcuts [data-shortcut="{custom}"]')
    assert order() == moved + [custom]
    click("#close")
    click("#exit")
    click("#language")
    click("[data-language=en]")
    click("#targetPicker")
    click("#sheet [data-os=win]")
    click("#doneTarget")
    page.evaluate("start(true)")
    assert js("!actions.some(a => a[0] === 'Copiar {0}')")
    click("#exit")
    click("#targetPicker")
    click("#sheet [data-os=mac]")
    click("#doneTarget")
    page.reload()
    page.evaluate("start(true)")
    assert order() == moved + [custom]
    assert js("actions[favorites.at(-1)]") == ["Copiar {0}", "⌘ Space", "MetaLeft Space"]
    click(edit)
    click("#resetShortcuts")
    assert order() == original
    click("#availableShortcuts .editCombo")
    click("#shortcutDelete")
    click("#contents .secondary")
    assert page.input_value("#shortcutName") == "Copiar {0}"
    click("#shortcutDelete")
    click("#contents .primary")
    assert js("personalActions().length") == 0
    assert not errors, errors
    page.close()
    print("OK · Live language selection, keyboard isolation, shortcut reordering, recording and editing")
