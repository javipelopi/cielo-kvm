"use strict";
// Optional smoke test in the actual Electron runtime. The fake sources
// exercise permission handling without opening a physical camera or mic.
const {app} = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cielo-smoke-"));
app.setPath("userData", profile);
app.commandLine.appendSwitch("use-fake-device-for-media-stream");

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const timer = setTimeout(() => { console.error("Desktop smoke test timed out."); app.exit(1); }, 30000);
const errors = [];
app.on("quit", () => {
  clearTimeout(timer);
  fs.rmSync(profile, {recursive: true, force: true});
});
app.once("browser-window-created", (_event, win) => {
  const wc = win.webContents;
  const run = js => wc.executeJavaScript(js, true);
  wc.on("console-message", event => {
    if (event.level === "error") errors.push(event.message);
  });
  wc.once("did-finish-load", async () => {
    try {
      assert.equal(await run("window.CieloDesktop"), true);
      assert.equal(await run("window.CieloPlatform"), process.platform);
      assert.equal(await run("typeof require"), "undefined");
      assert.equal(await run("typeof process"), "undefined");
      for (const [lang, label] of [["en","Connect"],["de","Verbinden"],["fr","Se connecter"],["es","Conectar"]]) {
        await run("document.getElementById('language').click()");
        await run(`document.querySelector('[data-language="${lang}"]').click()`);
        assert.equal(await run("document.getElementById('join').innerText"), label);
      }
      assert.match(await run('request("probe", {host:"192.0.2.10",provider:"gl"}).catch(e=>e.message)'), /privada/);
      await run('document.getElementById("practice").click()');
      await delay(400);
      const rect = await run('document.getElementById("screen").getBoundingClientRect().toJSON()');
      const pos = {x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2)};
      for (const type of ["mouseMove", "mouseDown", "mouseUp"])
        wc.sendInputEvent({type, ...pos, button: "right", clickCount: 1});
      await delay(200);
      assert.equal(await run('document.getElementById("lastKey").innerText'), "Clic derecho");
      assert.ok(Math.abs(await run('parseFloat(document.getElementById("cursor").style.left)') - 50) < 1);
      for (const type of ["keyDown", "keyUp"]) wc.sendInputEvent({type, keyCode: "A"});
      await delay(150);
      assert.equal(await run('document.getElementById("lastKey").innerText'), "A");
      await run('document.getElementById("screen").dispatchEvent(new WheelEvent("wheel",{ctrlKey:true,deltaY:-100,clientX:300,clientY:200}))');
      assert.ok(await run('document.getElementById("plane").getBoundingClientRect().width > innerWidth'));
      await run('document.getElementById("fit").click()');
      await delay(200);
      assert.equal(await run('document.getElementById("plane").style.transform'), "");
      if (process.platform === "linux") {
        const kinds = await run('(async () => { const s = await navigator.mediaDevices.getUserMedia({audio:true,video:true}); const tracks = s.getTracks(); tracks.forEach(t => t.stop()); return tracks.map(t=>t.kind).sort() })()');
        assert.deepEqual(kinds, ["audio", "video"]);
      }
      assert.equal(await run("typeof window.openAgentSettings"), "function");
      const opened = new Promise(resolve => app.once("browser-window-created", (_e,other) => {
        other.webContents.once("did-finish-load", () => resolve(other));
      }));
      await run('document.getElementById("t-sliders").click();document.getElementById("newSession").click()');
      const second = await opened;
      assert.notEqual(second.webContents.id,wc.id);
      assert.equal(await second.webContents.executeJavaScript("online"),false);
      assert.equal(await run("online && demo"),true);
      await second.webContents.executeJavaScript('document.getElementById("practice").click()');
      assert.equal(await second.webContents.executeJavaScript("online && demo"),true);
      const closed = new Promise(resolve => second.once("closed", resolve));
      second.close();
      await closed;
      assert.equal(await run("online && demo"),true);
      assert.deepEqual(errors, []);
      console.log("OK · Electron · " + process.platform + " · IPC, language switching, pointer, keyboard, zoom, fit and concurrent windows.");
      win.close();
    } catch (err) {
      console.error(err, errors);
      app.exit(1);
    }
  });
});
require("../main.cjs");
