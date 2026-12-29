"use strict";
(() => {
  const quick = document.getElementById("quick");
  const showOverflow = () => quick.classList.toggle("has-more",
    quick.scrollWidth - quick.clientWidth - quick.scrollLeft > 1);
  new ResizeObserver(showOverflow).observe(quick);
  new MutationObserver(showOverflow).observe(quick, {childList: true});
  quick.addEventListener("scroll", showOverflow);
  quick.addEventListener("wheel", event => {
    if (event.deltaX || !event.deltaY || quick.scrollWidth <= quick.clientWidth) return;
    event.preventDefault();
    quick.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 30 : 1);
  }, {passive: false});
  for (const id of ["fit", "expand", "exit", "help", "quickLaunch"]) {
    const button = document.getElementById(id);
    button.title = button.getAttribute("aria-label") || "";
  }
  const area = document.getElementById("screen");
  const plane = document.getElementById("plane");
  const video = document.getElementById("remote");
  const buttons = ["left", "middle", "right", "up", "down"];
  let scale = 1, dx = 0, dy = 0, wheelX = 0, wheelY = 0;
  let wheelReset, drag = null, held = null;
  const clamp = (v, max) => Math.max(-max, Math.min(max, v));
  const ready = () => online && !activeView && (demo || !!actual.video) && hid?.status() === "ready";
  const ignore = e => e.target.closest("#flipLens,button");
  function resize(next, x, y) {
    const r = area.getBoundingClientRect();
    next = Math.min(5, Math.max(1, next));
    const k = next / scale;
    dx = clamp(k*dx + (1-k)*(x-r.left-r.width/2), (next-1)*r.width/2);
    dy = clamp(k*dy + (1-k)*(y-r.top-r.height/2), (next-1)*r.height/2);
    scale = next;
    receive("zoom", scale, dx, dy);
  }
  function release() {
    if (held) held.source.button(held.button, false);
    drag = held = null;
  }
  CieloNative.onEvent((type, ...args) => {
    if (type === "desktopReset") {
      scale = 1;
      wheelX = wheelY = dx = dy = 0;
      plane.style.transform = "";
    } else if (type === "desktopExitFull") {
      if (online && full) focusMode(false);
    } else {
      if (["release", "background"].includes(type)) release();
      receive(type, ...args);
    }
  });
  // Mouse events and the rendered video's rectangle use CSS pixels, including
  // local zoom and pan. Preserve the limiting dimension exactly. Recomputing
  // both axes with a scale factor can put the first column outside the image.
  function move(e) {
    if (!ready() || ignore(e)) return false;
    const box = (demo ? plane : video).getBoundingClientRect();
    let w = box.width, h = box.height;
    if (!demo) {
      if (!video.videoWidth || !video.videoHeight) return false;
      if (w * video.videoHeight > h * video.videoWidth) w = h * video.videoWidth / video.videoHeight;
      else h = w * video.videoHeight / video.videoWidth;
    }
    if (!w || !h) return false;
    const x = e.clientX - box.left - (box.width-w)/2;
    const y = e.clientY - box.top - (box.height-h)/2;
    if (!held && (x < -.5 || y < -.5 || x > w+.5 || y > h+.5)) return false;
    const hidCoord = p => Math.round(Math.max(0, Math.min(1, p)) * 65535) - 32768;
    receive("input", "move", hidCoord(x / w), hidCoord(y / h));
    return true;
  }
  area.addEventListener("contextmenu", e => e.preventDefault());
  area.addEventListener("pointerdown", e => {
    if (!ready() || ignore(e) || !buttons[e.button]) return;
    e.preventDefault();
    area.setPointerCapture(e.pointerId);
    if (scale > 1 && e.button === 1) {
      drag = [e.clientX, e.clientY, dx, dy];
      area.classList.add("panning");
      return;
    }
    if (!move(e)) return;
    const button = CieloPlatform === "darwin" && e.button === 0 && e.ctrlKey ? "right" : buttons[e.button];
    held = {source: hid, button};
    receive("input", "button", button, true);
  });
  area.addEventListener("pointermove", e => {
    if (drag) {
      const r = area.getBoundingClientRect();
      dx = clamp(drag[2] + e.clientX - drag[0], (scale-1)*r.width/2);
      dy = clamp(drag[3] + e.clientY - drag[1], (scale-1)*r.height/2);
      receive("zoom", scale, dx, dy);
    } else move(e);
  });
  area.addEventListener("pointerup", e => {
    if (held) move(e);
    release();
  });
  for (const type of ["pointercancel", "lostpointercapture"]) area.addEventListener(type, release);
  addEventListener("blur", release);
  area.addEventListener("lostpointercapture", () => area.classList.remove("panning"));
  area.addEventListener("wheel", e => {
    if (!ready() || ignore(e)) return;
    e.preventDefault();
    if (e.ctrlKey) {
      resize(scale * Math.exp(-e.deltaY * .012), e.clientX, e.clientY);
      return;
    }
    if (!move(e)) return;
    const unit = [1/40, 1, 5][e.deltaMode] || 1;
    const sign = opts.reverse ? -1 : 1;
    wheelX += sign * unit * e.deltaX;
    wheelY -= sign * unit * e.deltaY;
    const x = Math.trunc(wheelX), y = Math.trunc(wheelY);
    wheelX -= x;
    wheelY -= y;
    if (x || y) receive("input", "wheel", clamp(x, 8), clamp(y, 8));
    clearTimeout(wheelReset);
    wheelReset = setTimeout(() => { wheelX = wheelY = 0; }, 200);
  }, {passive: false});
  // Desktop pinching is delivered as Ctrl+wheel. Disable Chromium's page zoom
  // so the bar and the local camera preview always retain their real size.
  addEventListener("wheel", e => { if (e.ctrlKey) e.preventDefault(); }, {passive: false});
  addEventListener("keydown", e => {
    if (e.key === "Escape" && activeView) {
      e.preventDefault();
      receive("back");
    }
  });
  // macOS may suppress keyup for a key released before Command. Clear
  // those keys when Command is lifted, without dropping other modifiers.
  if (CieloPlatform === "darwin") addEventListener("keyup", e => {
    if (!/^Meta(Left|Right)$/.test(e.code) || e.metaKey || !keys?.held) return;
    for (const code of [...keys.held])
      if (!/^(Meta|Control|Shift|Alt)(Left|Right)$/.test(code)) keys.physical(code, false);
  }, true);
  addEventListener("dragover", e => e.preventDefault());
  addEventListener("drop", e => e.preventDefault());
})();
