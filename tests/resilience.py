"""Exercise a shared browser profile across four KVM windows and detect retained resources."""
import argparse
import asyncio
import os
from pathlib import Path
import shutil
import time

from playwright.async_api import async_playwright

assets = Path(__file__).resolve().parents[1] / "app/src/main/assets"
bridge = Path(__file__).with_suffix(".js")
origin = "https://cielo.invalid/"


async def route(req):
    assert req.request.url.startswith(origin)
    path = assets / req.request.url[len(origin):]
    assert path.parent == assets and path.is_file(), path
    await req.fulfill(path=path)


async def retained(cdp):
    await cdp.send("HeapProfiler.collectGarbage")
    dom = await cdp.send("Memory.getDOMCounters")
    heap = await cdp.send("Runtime.getHeapUsage")
    return {"heap": heap["usedSize"], "nodes": dom["nodes"],
            "listeners": dom["jsEventListeners"], "documents": dom["documents"]}


async def run(seconds):
    errors = []
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(
            executable_path=os.getenv("CHROME_BIN") or shutil.which("chromium"),
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required",
                  "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
                  "--disable-backgrounding-occluded-windows"])
        context = await browser.new_context(locale="en", viewport={"width": 440, "height": 840})
        await context.route("**/*", route)
        await context.add_init_script(path=bridge)
        pages = []
        for index in range(4):
            page = await context.new_page()
            page.on("pageerror", lambda err: errors.append(str(err)))
            pages.append(page)

        async def each(expression):
            values = await asyncio.gather(*(page.evaluate(expression) for page in pages))
            assert not errors, errors
            return values

        async def sample():
            return await asyncio.gather(*(retained(session) for session in sessions))

        try:
            await asyncio.gather(*(p.goto(origin+"index.html", timeout=45000) for p in pages))
            await asyncio.gather(*(p.evaluate("i=>lab.connect(i)", i) for i, p in enumerate(pages)))
            sessions = [await context.new_cdp_session(page) for page in pages]
            print("Connected two JetKVM and two Comet windows", flush=True)
            result = await each("lab.impair()")
            print("Recovered all four sessions with", sum(r["lostPongs"] for r in result),
                  "dropped pongs and", sum(r["drops"] for r in result), "lost video packets", flush=True)
            for _ in range(3):
                await each("lab.cycle(true)")
            baseline = await sample()
            start = time.monotonic()
            next_check = start + 60
            cycles = 0
            while cycles < 12 or time.monotonic() - start < seconds:
                # Maintain one uninterrupted stream of each type on a long
                # run and repeatedly rebuild two others. Stress all four in CI.
                if seconds:
                    await asyncio.gather(*(p.evaluate("replace=>lab.cycle(replace)",
                        index >= 2 and cycles % 10 == 0) for index, p in enumerate(pages)))
                    await asyncio.sleep(0.5)
                else:
                    await each("lab.cycle(true)")
                cycles += 1
                now = time.monotonic()
                if now < next_check and (cycles < 12 or now - start < seconds):
                    continue
                next_check = now + 60
                # Compare live sessions after collection, allowing bounded space
                # for runtime warmup. Never average a leaking page into its peers.
                values = await sample()
                for index, (before, after) in enumerate(zip(baseline, values)):
                    for metric, allowance in {"heap": 6*1024*1024, "nodes": 700,
                                             "listeners": 120, "documents": 1}.items():
                        assert after[metric] - before[metric] <= allowance, (index, metric, before, after)
                assert not errors, errors
                print(f"{now-start:.1f}s, {cycles} cycles, retained per window {values}", flush=True)
            result = await each("lab.retire()")
            print("OK · Four isolated sessions, terminal disconnect and cleanup.",
                  sum(r["keysIn"] for r in result), "key presses and",
                  sum(r["clicks"] for r in result), "clicks.")
        except Exception:
            snapshots = await asyncio.gather(
                *(page.evaluate("window.lab?.summary()") for page in pages), return_exceptions=True)
            print("Session snapshots:", snapshots)
            print("Browser errors:", errors[:5])
            raise
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seconds", type=int, default=0,
                        help="Duration of the soak after fault injection. Default runs a short rebuild stress test.")
    args = parser.parse_args()
    if args.seconds < 0:
        parser.error("--seconds must be non-negative")
    asyncio.run(run(args.seconds))
