"""Exercise the staged comparison as a visitor would, without contacting a KVM or the website."""
import os
from pathlib import Path
import shutil
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

pages = Path(__file__).resolve().parents[1] / "build/pages"
url = "https://cielo.invalid/compatibility/"


def serve(route):
    path = urlsplit(route.request.url).path
    if path == "/compatibility/":
        path += "index.html"
    file = pages / path.lstrip("/")
    if file.is_file():
        route.fulfill(path=file)
    elif path.startswith("/assets/") or path == "/style.css":
        # Shared homepage assets live on gh-pages and may be absent in a PR build.
        route.fulfill(status=204)
    else:
        route.abort()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"),
                                         args=["--no-sandbox"])
    page = browser.new_page(locale="en-US")
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://cielo.invalid/**", serve)
    page.goto(url)
    page.wait_for_selector("#explorer")
    assert page.is_hidden("#fallback")
    total = page.evaluate("CieloCapabilities.features.length")
    assert page.locator("tr.feature").count() == total
    assert page.locator("tr.feature td").count() == total * 2

    def check_width():
        for width in [320, 390, 640, 740, 1024, 1440]:
            page.set_viewport_size({"width": width, "height": 780})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), width

    check_width()
    page.click("#single")
    assert page.is_hidden("#right") and page.is_hidden("#diff-label")
    assert page.locator("tr.feature td").count() == total
    check_width()
    first, second = page.locator("#setups fieldset").all()
    first.locator("[name=model]").select_option("gl-rm10")
    page.fill("#query", "video.camera")
    assert page.locator("tr.feature").count() == 1
    first.locator("[name=firmware]").fill("1.9.9")
    assert page.is_visible("td .unavailable")
    first.locator("[name=firmware]").fill("")
    assert page.is_visible("td .unknown")
    first.locator("[name=firmware]").fill("1.10.0")
    assert page.is_visible("td .conditional")
    first.locator("summary").click()
    first.locator("[name=revision]").fill("1.1")
    first.locator("[name=client]").select_option("play")
    page.click("#compare")
    second.locator("[name=model]").select_option("jet-original")
    second.locator("[name=release]").select_option("0.9.0")
    page.check("#diff")
    page.fill("#query", "client.update")
    assert page.is_visible("td .supported") and page.is_visible("td .unavailable")
    params = parse_qs(urlsplit(page.url).fragment)
    assert params["revision"] == ["1.1"] and params["client"] == ["play"] and params["diff"] == ["1"]
    page.reload()
    assert page.is_checked("#diff")
    assert page.input_value("#query") == "client.update"
    assert page.locator("tr.feature").count() == 1
    assert page.is_visible("td .supported") and page.is_visible("td .unavailable")

    first.locator("[name=release]").select_option("0.11.0")
    second.locator("[name=release]").select_option("0.10.0")
    page.fill("#query", "display.localOcr")
    assert page.is_visible("td .supported") and page.is_visible("td .unavailable")
    page.reload()
    assert first.locator("[name=release]").input_value()=="0.11.0"

    first.locator("[name=release]").select_option("0.12.0")
    second.locator("[name=release]").select_option("0.11.0")
    for feature, status in [("display.selectText","supported"), ("input.quickPaste","conditional"),
                            ("input.clipboardShortcuts","conditional")]:
        page.fill("#query", feature)
        assert page.locator("tr.feature").count() == 1
        assert page.is_visible("td ." + status) and page.is_visible("td .unavailable")

    first.locator("[name=release]").select_option("0.13.0")
    second.locator("[name=release]").select_option("0.12.0")
    page.fill("#query", "input.liveKeyboard")
    assert page.locator("tr.feature").count() == 1
    assert page.is_visible("td .conditional") and page.is_visible("td .unavailable")

    page.fill("#query", "no matches expected")
    assert page.is_visible("#empty")
    page.click("#clear")
    assert page.locator("tr.feature").count() == total
    page.select_option("#status", "console")
    assert 0 < page.locator("tr.feature").count() < total
    page.click("#clear")
    second.locator("[name=model]").select_option("jet-mini")
    assert second.locator("[name=firmware]").input_value() == ""
    assert page.locator("#rows .unknown").count() > 0
    assert not errors, errors

    plain = browser.new_page(java_script_enabled=False)
    plain.route("https://cielo.invalid/**", serve)
    plain.goto(url)
    assert plain.is_visible("#fallback a") and plain.is_hidden("#explorer")
    browser.close()
