"use strict";
(() => {
  const label = globalThis.desktopLabel;
  const video = $("remote");
  type Access = AgentGrant & { epoch: number; hid: SessionInput; call: typeof call };
  let access: Access | null = null;
  let ticker: ReturnType<typeof setInterval> | undefined;
  const live = () => online && !demo && actual.video && video.readyState >= 2 && video.videoWidth &&
    video.videoHeight && hid?.status() === "ready" && !document.hidden;
  const valid = (access: Access | null): access is Access => !!access && access.epoch === epoch && access.hid === hid && access.call === call &&
    Date.now() < access.expires && !!live();
  const badge = btn("", stop, "agentStop");
  badge.hidden = true;
  document.body.append(badge);
  function reset() {
    clearInterval(ticker);
    access = null;
    badge.hidden = true;
    if (activeView === "agents") dismiss();
  }
  function stop() {
    if (!access) return;
    reset();
    post("agentStop");
    toast(label("expired"));
  }
  function tick() {
    if (!valid(access)) return stop();
    const mins = Math.ceil((access.expires - Date.now()) / 60000);
    badge.textContent = "MCP · " + label("stop") + " · " + mins + " " + label("minutes");
    badge.hidden = false;
  }
  async function startGrant(control: boolean) {
    const session = epoch, device = hid;
    if (!live()) return toast(label("requires"));
    let result: AgentResponse;
    try { result = await request("agentStart", {control}); }
    catch { return toast(label("failed")); }
    if ("cancelled" in result) return;
    if ("unavailable" in result) return toast(label("requires"));
    if (session !== epoch || device !== hid || !live() || activeView !== "agents") {
      post("agentStop");
      return;
    }
    access = {...result, epoch:session, hid, call};
    ticker = setInterval(tick, 500);
    tick();
    openAgentSettings();
  }
  function openAgentSettings() {
    if (demo || !online) return;
    sheet(label("agents"),"agents");
    heading(label("local"));
    if (!access) {
      if (!live() || /^http:\/\//i.test($("host").value.trim())) return p(label("requires"));
      p(label("risk"));
      row("eye", label("view"), "", () => startGrant(false)).id = "agentView";
      row("keyboard", label("control"), label("consent"), () => startGrant(true)).id = "agentControl";
      return;
    }
    p(label("use"));
    const endpoint = el("code",access.url,"agentEndpoint");
    const token = el("input");
    token.className = "agentToken";
    token.type = "password";
    token.readOnly = true;
    token.autocomplete = "off";
    token.value = access.token;
    token.setAttribute("aria-label","Bearer");
    token.onclick = () => token.select();
    const reveal = btn(label("show"), b => {
      token.type = token.type === "password" ? "text" : "password";
      b.textContent = label(token.type === "text" ? "hide" : "show");
      token.focus();
      token.select();
    }, "secondary");
    section.append(endpoint,token,reveal,btn(label("stop"),stop,"primary"));
    heading(label(access.control ? "control" : "view"));
    if (access.control) p(label("consent"));
  }
  globalThis.openAgentSettings = openAgentSettings;
  globalThis.agentEvent = (event, [ticket, task, deadline, permit], mouseBusy) => {
    if (event === "agentStopped") {
      if (access) { reset(); toast(label("expired")); }
      return;
    }
    if (!ticket || !task || deadline === undefined || permit === undefined) return;
    let result: AgentResult = false;
    try {
      if (!valid(access) || permit !== access.permit || Date.now() >= deadline || activeView) return;
      if (task.name === "screen") {
        // Only the incoming KVM stream. Never capture this window, the local
        // camera preview, dialogs, clipboard or other connected computers.
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
        canvas.width = Math.max(1,Math.round(video.videoWidth * ratio));
        canvas.height = Math.max(1,Math.round(video.videoHeight * ratio));
        const context = canvas.getContext("2d");
        if (!context) return;
        context.drawImage(video,0,0,canvas.width,canvas.height);
        result = canvas.toDataURL("image/jpeg",0.8).split(",")[1];
      } else if (access.control && !mouseBusy && !keys.held.size && !keys.latched.size && !writingText && !LiveKeyboard.busy) {
        if (task.name === "press") result = keys.combo(task.codes);
        if (task.name === "click") {
          const axis = (n: number) => Math.round(n*65535)-32768;
          if (movePointer(axis(task.x),axis(task.y)) && hid.button(task.button,true)) {
            result = hid.button(task.button,false);
            if (!result) hid.releaseAll();
          }
        }
      }
    } catch { result = false; }
    finally { CieloNative.agentReply(ticket,result); }
  };
  video.addEventListener("emptied", stop);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  window.addEventListener("pagehide",stop);
})();
