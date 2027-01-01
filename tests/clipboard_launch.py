"""Exercise the Shortcuts panel with a live session and the keyboard closed."""
from pathlib import Path

from playwright.sync_api import expect


def check_launch(page):
    read = page.evaluate
    launch = page.locator("#quickLaunch")
    paste = page.locator("#shortcutPaste")
    copy = page.locator("#shortcutCopy")
    reads = lambda: read("ops.filter(a=>a.op==='clipboardText').length")
    expect(launch).to_have_attribute("data-i", "bolt")
    expect(launch).to_have_accessible_name("Shortcuts")
    expect(page.locator("#t-keyboard")).to_have_accessible_name("Keyboard")

    # The header remains usable on small phones, with no clipboard access on open.
    page.set_viewport_size({"width":320,"height":480})
    before = reads()
    launch.tap()
    expect(page.locator("#contents h3").first).to_have_text("Local clipboard")
    assert read("""["sheet","shortcutClipboard","remoteFavorites"].every(id=>
        $(id).scrollWidth<=$(id).clientWidth+1)""")
    page.click("#close")
    assert reads()==before

    # Android in landscape, then desktop using the actual desktop stylesheet.
    # Deliberately use different local and remote shortcut modifiers.
    for desktop, target, local, remote, hint in [
        (False, "mac", "Control", "MetaLeft", "⌘"),
        (True, "win", "Meta", "ControlLeft", "Ctrl"),
    ]:
        if desktop:
            style = page.add_style_tag(path=str(Path(__file__).resolve().parents[1]/"mac/desktop.css"))
            read("window.CieloPlatform='darwin'")
            page.set_viewport_size({"width":1200,"height":740})
        else:
            page.set_viewport_size({"width":568,"height":320})
            expect(page.locator("#quick")).to_be_hidden()
        read("""([target,advanced])=>{
          save("advanced.settings",advanced); save("advanced.tools",advanced);
          selectOS(target,false,true); setLayout("FR"); translateMarkup();
          events.length=0; clipboardValue="aq";
        }""", [target,desktop])
        before = reads()
        if desktop:
            launch.click()
        else:
            launch.tap()
        expect(paste).to_contain_text("Paste to remote")
        expect(copy).to_contain_text("Copy from screen")
        expect(paste).to_have_attribute("aria-keyshortcuts", local+"+Alt+V")
        expect(copy).to_have_attribute("aria-keyshortcuts", local+"+Alt+C")
        assert read("""["shortcutPaste","shortcutCopy"].every(id=>{
          const b=$(id), r=b.getBoundingClientRect();
          return r.width>=32 && r.height>=32 && b.contains(document.elementFromPoint(
            r.left+r.width/2,r.top+r.height/2));
        })""")
        read("$('shortcutCopy').click(); $('shortcutPaste').click()")
        expect(paste).to_be_visible()
        assert reads()==before and not read("events.length")
        paste.click()
        expect(page.locator("#shade")).to_be_hidden()
        assert reads()==before+1 and read("events")==[
            ["KeyQ",True],["KeyQ",False],["KeyA",True],["KeyA",False]]
        assert not page.is_visible("#keys")

        read("events.length=0; clipboardValue='a\\nb'")
        launch.click()
        paste.click()
        expect(page.locator("#contents")).to_contain_text("run a command")
        page.click("#close")
        assert reads()==before+2 and not read("events.length")

        # Remote clipboard shortcuts send only the target's physical chord.
        for key, label in (("C","Remote copy"),("V","Remote paste")):
            launch.click()
            chip = page.locator("#remoteFavorites .chip").filter(has_text=hint+" "+key)
            expect(chip).to_contain_text(label)
            expect(page.locator("#quick button").filter(has_text=hint+" "+key)).to_contain_text(label)
            chip.click()
            assert read("events.splice(0)")==[
                [remote,True],["Key"+key,True],["Key"+key,False],[remote,False]]
            expect(page.locator("#shade")).to_be_hidden()

        # Removing every favorite must not remove the clipboard actions.
        read("favorites=[];shortcuts()")
        launch.click()
        expect(paste).to_be_visible()
        copy.click()
        expect(page.locator("#ocrPreview")).to_be_visible()
        page.click("#close")
        assert reads()==before+2 and not read("events.length") and not page.is_visible("#keys")

    style.evaluate("s=>s.remove()")
    read("""()=>{
      delete window.CieloPlatform;
      localStorage.removeItem('advanced.settings'); localStorage.removeItem('advanced.tools');
      translateMarkup();
    }""")
    print("OK · Shortcuts panel, local clipboard actions and remote Ctrl/Command favorites")
