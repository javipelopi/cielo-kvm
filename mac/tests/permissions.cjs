"use strict";
// Exercise the actual main process, sandboxed preload, renderer, streamable
// HTTP transport and two windows. Only hardware and operator choices are fake.
const {app, dialog} = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {once} = require("node:events");
const {setTimeout:delay} = require("node:timers/promises");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cielo-permissions-"));
app.setPath("userData",profile);
const timeout = setTimeout(() => { console.error("MCP integration timed out"); app.exit(1); },45000);
app.on("quit", () => {
  clearTimeout(timeout);
  fs.rmSync(profile,{recursive:true,force:true});
});

// No physical KVM, local files, account, password, external AI or real camera.
require("../net.cjs").Link = class Fixture {
  constructor({host}) {
    assert.ok(["alpha.invalid","beta.invalid"].includes(host));
    this.url = new URL("https://" + host);
    this.origin = this.url.origin;
    this.secure = this.verified = true;
    this.token = null;
  }
  probe() { return {ok:true,provider:"gl"}; }
  command({op}) {
    if (op === "login") this.token = "";
    else assert.equal(op,"otg");
    return {ok:true};
  }
  close() { this.closed = true; }
};

let answer = 0;
const prompts = [];
dialog.showMessageBox = async (win,options) => {
  prompts.push({win,options});
  return {response:answer};
};
function verifyConsent(win,host,action) {
  assert.equal(prompts.length,1);
  const prompt = prompts.pop();
  assert.equal(prompt.win,win);
  assert.equal(prompt.options.defaultId,0);
  assert.equal(prompt.options.cancelId,0);
  assert.ok(prompt.options.detail.includes("https://" + host));
  if (action) assert.match(prompt.options.detail,action);
}
const run = (win,script) => win.webContents.executeJavaScript(script,true);
async function until(win,expression) {
  for (let i=0; i<150; i++) {
    if (await run(win,expression)) return;
    await delay(40);
  }
  throw Error("Timed out waiting for " + expression);
}
async function connect(win,host,fill) {
  await until(win,"!document.hidden");
  await run(win,`(async () => {
    window.hidFixture = [];
    window.startHID = () => {
      const fake = testHID();
      for (const op of ["move","button","key"]) {
        fake[op] = (...args) => {hidFixture.push([op,...args]); return true;};
      }
      return fake;
    };
    window.Conference = class {
      constructor({video,onState}) {this.video=video; this.onState=onState; this.peers={};}
      async configure(settings) {
        this.settings=settings;
        if (this.video.srcObject) return;
        const source=document.createElement("canvas");
        source.width=320; source.height=240;
        const ctx=source.getContext("2d");
        ctx.fillStyle=${JSON.stringify(fill)};
        this.video.srcObject=source.captureStream(10);
        ctx.fillRect(0,0,320,240);
        await this.video.play();
        this.onState({video:true});
      }
      stop(){this.video.srcObject?.getTracks().forEach(t=>t.stop());}
    };
    $("host").value=${JSON.stringify(host)};
    verified=await identify($("host").value);
    await signIn(false);
  })()`);
  await until(win,'actual.video && $("remote").readyState>=2 && !document.hidden');
  assert.equal(await run(win,"document.querySelector('.agentStop').hidden"),true);
}
async function grant(win,control,allow) {
  answer = allow ? 1 : 0;
  await run(win,`(async () => {
    if (!activeView) {
      await $("t-extra").onclick();
      await $("agents").onclick();
      await document.querySelector("#contents button.item").onclick();
    }
    await $("${control ? "agentControl":"agentView"}").onclick();
  })()`);
  if (!allow) {
    assert.equal(await run(win,'!!document.querySelector(".agentEndpoint,.agentToken")'),false);
    return;
  }
  return run(win,`(() => {
    const field=document.querySelector(".agentToken");
    if (!field.readOnly || field.type!=="password" || field.autocomplete!=="off")
      throw Error("Missing credential protection");
    return {url:document.querySelector(".agentEndpoint").textContent,token:field.value};
  })()`);
}
async function call(access,name,args={}) {
  assert.match(access.url,/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  const response = await fetch(access.url,{
    method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+access.token},
    body:JSON.stringify({jsonrpc:"2.0",id:4,method:"tools/call",params:{name,arguments:args}}),
    signal:AbortSignal.timeout(8000),
  });
  if (response.status!==200) return response.status;
  const msg=await response.json();
  return msg.result || msg.error;
}
async function frame(access) {
  const image=(await call(access,"screen")).content[0];
  assert.equal(image.mimeType,"image/jpeg");
  assert.ok(image.data.startsWith("/9j/"));
  return image.data;
}

app.once("browser-window-created", (_event,a) => {
  a.webContents.once("did-finish-load",async () => {
    try {
      // Keep both test windows visible on a hosted Mac's small display.
      if (process.platform === "darwin") a.setBounds({x:0,y:40,width:690,height:505});
      await connect(a,"alpha.invalid","#00f");
      // Use only the CI runner's headless clipboard. Never replace a developer's text.
      if (process.env.GITHUB_ACTIONS==="true" && process.platform==="linux" &&
          app.commandLine.getSwitchValue("ozone-platform")==="headless") {
        const {clipboard}=require("electron");
        a.focus();
        await until(a,"document.hasFocus()");
        await clipboard.writeText("Cielo paste test");
        const result=await run(a,'request("clipboardText")');
        assert.equal(result.text,"Cielo paste test");
        await clipboard.writeText("x".repeat(4097));
        assert.deepEqual(await run(a,'request("clipboardText")'),{tooLong:true});
        await clipboard.clear();
        console.log("OK · Electron clipboard round trip and length limit");
      }
      await grant(a,true,false);
      verifyConsent(a,"alpha.invalid");
      const control = await grant(a,true,true);
      verifyConsent(a,"alpha.invalid");
      assert.equal((await call(control,"screen")).isError,true); // panel open
      await run(a,"dismiss()");
      const opened = once(app,"browser-window-created");
      await run(a,'request("newSession")');
      const [,b] = await opened;
      if (process.platform === "darwin") b.setBounds({x:225,y:110,width:690,height:505});
      await connect(b,"beta.invalid","#f00");
      const view = await grant(b,false,true);
      verifyConsent(b,"beta.invalid");
      await run(b,"dismiss()");
      assert.equal(await call({...view,token:control.token},"screen"),401);
      const images = await Promise.all([frame(control),frame(view)]);
      assert.ok(images[0]!==images[1]);
      const key = {codes:["ShiftLeft","KeyA"]};
      const click = {x:0.5,y:0.25,button:"right"};
      assert.equal((await call(view,"press",key)).code,-32602);
      assert.equal((await call(view,"click",click)).code,-32602);
      assert.equal(prompts.length,0);
      answer=0;
      assert.equal((await call(control,"click",click)).isError,true);
      verifyConsent(a,"alpha.invalid",/50\.00%.*25\.00%/);
      assert.deepEqual(await run(a,"hidFixture"),[]);
      answer=1;
      assert.equal((await call(control,"press",key)).content[0].type,"text");
      verifyConsent(a,"alpha.invalid",/ShiftLeft \+ KeyA/);
      assert.equal((await call(control,"click",click)).content[0].type,"text");
      verifyConsent(a,"alpha.invalid",/50\.00%.*25\.00%/);
      assert.deepEqual(await run(a,"hidFixture"),[
        ["key","ShiftLeft",true],["key","KeyA",true],["key","KeyA",false],["key","ShiftLeft",false],
        ["move",0,-16384],["button","right",true],["button","right",false],
      ]);
      assert.deepEqual(await run(b,"hidFixture"),[]);
      answer=2; // Stop from the next approval dialog cancels that command.
      await assert.rejects(call(control,"press",key),/fetch failed/);
      verifyConsent(a,"alpha.invalid",/ShiftLeft \+ KeyA/);
      await until(a,'document.querySelector(".agentStop").hidden');
      assert.equal(await run(a,"hidFixture.length"),7);
      await assert.rejects(call(control,"screen"),/fetch failed/);
      await frame(view);
      b.emit("minimize"); // Headless has no window manager. Exercise the real handler.
      await until(b,'document.querySelector(".agentStop").hidden');
      await assert.rejects(call(view,"screen"),/fetch failed/);
      assert.equal(prompts.length,0);
      console.log("OK · Electron MCP · isolated video, consent, view-only, input, stop and minimize");
      b.close(); a.close();
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  });
});
require("../main.cjs");
