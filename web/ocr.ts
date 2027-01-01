"use strict";

// Capture from the incoming video only. Freeze the source before selection so
// motion, zoom, the local camera preview and tool overlays cannot alter the crop.
let stopReading: (()=>void) | undefined;
function localOcrPanel() {
  sheet(tr("Copiar texto de una zona"),"local-ocr");
  if (previewOnly()) return;
  const video=$("remote"), visible=currentPanel();
  if (!actual.video || !video.videoWidth || !video.videoHeight || video.readyState<2)
    return p(tr("Espera a que el KVM reciba vídeo."));
  const frame=el("canvas");
  const scale=Math.min(1,4096/Math.max(video.videoWidth,video.videoHeight),
    Math.sqrt(8400000/(video.videoWidth*video.videoHeight)));
  const width=Math.max(1,Math.floor(video.videoWidth*scale));
  const height=Math.max(1,Math.floor(video.videoHeight*scale));
  frame.width=CieloTuning.turned() ? height : width;
  frame.height=CieloTuning.turned() ? width : height;
  const context=frame.getContext("2d");
  if (!context) return p(tr("Vídeo no disponible."));
  context.translate(frame.width/2,frame.height/2);
  context.rotate(CieloTuning.angle*Math.PI/180);
  context.drawImage(video,-width/2,-height/2,width,height);
  frame.id="ocrPreview";
  frame.setAttribute("aria-label",tr("Copiar texto de una zona"));
  const viewport=el("div"), holder=el("div"), layer=el("div"), box=el("div");
  viewport.id="ocrViewport";
  holder.id="ocrRegion";
  layer.id="ocrLayer";
  layer.setAttribute("role","group");
  layer.setAttribute("aria-label",tr("Texto de la pantalla"));
  box.id="ocrBox";
  box.hidden=true;
  holder.append(frame,layer,box);
  viewport.append(holder);

  const status=el("div"), text=el("textarea",null,"toolInput");
  status.id="ocrStatus";
  status.setAttribute("role","status");
  text.id="ocrText";
  text.setAttribute("aria-label",tr("Editar texto"));
  text.setAttribute("autocorrect","off");
  Object.assign(text,{spellcheck:false,autocomplete:"off",autocapitalize:"none",dir:"auto",hidden:true});
  const commands=el("div"), actions=el("div");
  commands.id="ocrTools";
  actions.id="ocrActions";
  const zoom=(label:string,symbol:string,step:number)=>{
    const b=btn("",()=>scaleTo(mag*step),"",symbol);
    b.id=step>1 ? "ocrPlus" : "ocrMinus";
    b.setAttribute("aria-label",label);
    b.title=label;
    return b;
  };
  const minus=zoom(tr("Alejar imagen"),"minus",1/1.5);
  const plus=zoom(tr("Acercar imagen"),"plus",1.5);
  const retry=btn(tr("Leer zona"),()=>areaMode(!drawing),"","area");
  retry.id="ocrArea";
  retry.setAttribute("aria-pressed","false");
  const reset=btn(tr("Toda la imagen"),restore);
  reset.id="ocrReset";
  reset.hidden=true;
  commands.append(minus,plus,retry,reset);
  const all=btn(tr("Seleccionar todo"),selectAll);
  all.id="ocrAll";
  const edit=btn(tr("Editar texto"),()=>editor(!editing),"","edit");
  edit.id="ocrEdit";
  const copy=btn(tr("Copiar"),copySelected,"primary","clipboard");
  copy.id="ocrCopy";
  actions.append(all,edit,copy);
  section.append(commands,viewport,text,status,actions);

  type Word=OcrSelection.Word;
  type Rect={x:number;y:number;w:number;h:number};
  const full:Rect={x:0,y:0,w:frame.width,h:frame.height};
  let original:Word[]|undefined, current:Word[]=[], selected="", editing=false, drawing=false;
  let selection:ReturnType<typeof OcrSelection.mount>|undefined, worker:Worker|undefined;
  let timer:number|undefined, mag=1;
  const controller=new AbortController(), options={signal:controller.signal};
  const observer=new ResizeObserver(()=>scaleTo(mag));
  observer.observe(viewport);
  const cleanup=()=>{
    controller.abort();
    observer.disconnect();
    cancel();
    selection?.destroy();
    text.value="";
    frame.width=frame.height=0;
    if (stopReading===cleanup) stopReading=undefined;
  };
  stopReading=cleanup;

  function update() {
    all.disabled=editing ? !text.value : drawing || !current.length;
    edit.disabled=!editing && (drawing || !selected);
    copy.disabled=editing ? !text.value : drawing || !selected;
    if (editing) status.textContent=tr("Comprueba el texto antes de copiarlo.");
    else if (drawing) status.textContent=tr("Arrastra un recuadro para volver a leer esa zona.");
    else if (worker) status.textContent=tr("Leyendo texto…");
    else if (!current.length) status.textContent=tr("No se ha reconocido texto.");
    else status.textContent=selected || tr("Toca una palabra o arrastra para seleccionar texto.");
    status.dir=selected && !editing && !drawing ? "auto" : "";
    status.classList.toggle("hasText",!!selected && !editing && !drawing);
  }
  function selectAll() {
    if (editing) { text.focus(); text.select(); }
    else if (!drawing) { selection?.selectAll(); layer.focus({preventScroll:true}); }
  }
  function editor(value:boolean) {
    editing=value;
    text.hidden=!value;
    viewport.hidden=value;
    plus.disabled=minus.disabled=value;
    edit.replaceChildren(document.createTextNode(value ? tr("Atrás") : tr("Editar texto")));
    if (value) {
      text.value=selected;
      text.focus();
      text.setSelectionRange(text.value.length,text.value.length);
    } else {
      text.value="";
      scaleTo(mag);
    }
    update();
  }
  text.oninput=update;
  async function copySelected() {
    if (copy.disabled || !visible()) return;
    // execCommand is supported by the Android WebView even when the async
    // Clipboard API is unavailable. Don't open the IME for a direct copy.
    const direct=!editing;
    if (direct) {
      text.value=selected;
      text.readOnly=true;
      text.classList.add("copySource");
      text.hidden=false;
    }
    text.focus({preventScroll:true});
    if (direct || text.selectionStart===text.selectionEnd) text.select();
    const value=text.value.slice(text.selectionStart,text.selectionEnd);
    let done=false;
    try { done=document.execCommand("copy"); } catch {}
    if (direct) {
      text.hidden=true;
      text.classList.remove("copySource");
      text.readOnly=false;
      text.value="";
      layer.focus({preventScroll:true});
    }
    if (!done) {
      try { await navigator.clipboard.writeText(value); }
      catch {
        if (visible()) {
          if (direct) { editor(true); text.select(); }
          toast(tr("Selecciona el texto que quieras copiar."));
        }
        return;
      }
    }
    if (visible()) toast(tr("Texto copiado."));
  }
  document.addEventListener("keydown",e=>{
    if (!visible() || e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || editing ||
        !(e.ctrlKey || e.metaKey)) return;
    if (e.code==="KeyA") { e.preventDefault(); selectAll(); }
    if (e.code==="KeyC") { e.preventDefault(); if (!e.repeat && e.isTrusted) void copySelected(); }
  },options);
  document.addEventListener("copy",event=>{
    if (!visible() || editing || !selected || drawing || !event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain",selected);
  },options);

  function show(words:Word[], select=false) {
    selection?.destroy();
    selected="";
    current=words;
    selection=words.length ? OcrSelection.mount(layer,words,value=>{ selected=value; update(); }) : undefined;
    if (select) selection?.selectAll();
    update();
  }

  // Pan the zoomed frame from a blank spot or pinch with two fingers.
  // The canvas and selection layer always share a single coordinate space.
  function scaleTo(value:number, cx?:number, cy?:number) {
    const w=viewport.clientWidth,h=viewport.clientHeight;
    if (!w || !h || editing) return;
    const view=viewport.getBoundingClientRect(), old=holder.getBoundingClientRect();
    const x=cx ?? view.left+w/2, y=cy ?? view.top+h/2;
    const u=old.width ? (x-old.left)/old.width : .5;
    const v=old.height ? (y-old.top)/old.height : .5;
    mag=Math.min(6,Math.max(1,value));
    const ratio=mag*Math.min(w/frame.width,h/frame.height);
    holder.style.width=ratio*frame.width+"px";
    holder.style.height=ratio*frame.height+"px";
    viewport.scrollLeft=u*holder.offsetWidth-(x-view.left);
    viewport.scrollTop=v*holder.offsetHeight-(y-view.top);
    plus.disabled=mag>=6;
    minus.disabled=mag<=1;
  }
  const touches=new Map<number,{x:number;y:number}>();
  let distance=0;
  const span=()=>{
    const [a,b]=touches.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  viewport.onpointerdown=e=>{
    if (drawing || e.button!==0 || touches.size>=2 || (mag===1 && e.pointerType!=="touch")) return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (touches.size===2) {
      distance=span();
      for (const id of touches.keys()) viewport.setPointerCapture(id);
    } else if (!e.defaultPrevented && mag>1) viewport.setPointerCapture(e.pointerId);
  };
  viewport.onpointermove=e=>{
    const p=touches.get(e.pointerId);
    if (!p) return;
    const dx=p.x-e.clientX,dy=p.y-e.clientY;
    p.x=e.clientX; p.y=e.clientY;
    if (touches.size===2) {
      const [a,b]=touches.values(), next=span();
      if (distance>0) scaleTo(mag*next/distance,(a.x+b.x)/2,(a.y+b.y)/2);
      distance=next;
    } else if (viewport.hasPointerCapture(e.pointerId)) viewport.scrollBy(dx,dy);
  };
  viewport.onpointerup=viewport.onpointercancel=e=>{touches.delete(e.pointerId);};

  let start:{x:number;y:number;id:number}|undefined;
  function areaMode(value:boolean) {
    if (editing) editor(false);
    drawing=value;
    start=undefined;
    touches.clear();
    box.hidden=true;
    layer.hidden=value;
    retry.setAttribute("aria-pressed",String(value));
    holder.classList.toggle("drawing",value);
    update();
  }
  function point(e:PointerEvent) {
    const r=holder.getBoundingClientRect();
    return {id:e.pointerId,x:Math.round(frame.width*Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))),
      y:Math.round(frame.height*Math.max(0,Math.min(1,(e.clientY-r.top)/r.height)))};
  }
  holder.onpointerdown=e=>{
    if (!drawing || e.button!==0 || !e.isPrimary) return;
    holder.setPointerCapture(e.pointerId);
    start=point(e);
  };
  function rectangle(e:PointerEvent) {
    if (start?.id!==e.pointerId) return;
    const {x,y}=point(e);
    const r={x:Math.min(x,start.x),y:Math.min(y,start.y),w:Math.abs(start.x-x),h:Math.abs(start.y-y)};
    Object.assign(box.style,{left:100*r.x/frame.width+"%",top:100*r.y/frame.height+"%",
      width:100*r.w/frame.width+"%",height:100*r.h/frame.height+"%"});
    box.hidden=false;
    return r;
  }
  holder.onpointermove=rectangle;
  holder.onpointercancel=holder.onlostpointercapture=()=>{if (start) {start=undefined;box.hidden=true;}};
  holder.onpointerup=e=>{
    const r=rectangle(e);
    if (!r) return;
    start=undefined;
    if (r.w<5 || r.h<5) {box.hidden=true;return;}
    areaMode(false);
    reset.hidden=false;
    scan(r);
  };
  function restore() {
    cancel();
    areaMode(false);
    reset.hidden=true;
    scaleTo(1);
    if (original) show(original);
    else scan(full);
  }

  function cancel() {
    clearTimeout(timer);
    worker?.terminate();
    worker=undefined;
  }
  function scan(area:Rect) {
    cancel();
    show([]);
    try {
      const pixels=recognitionImage(frame,area);
      const job=new Worker("ocr-worker.js");
      worker=job;
      update();
      function fail() {
        if (job!==worker) return;
        cancel();
        if (visible()) status.textContent=tr("No se pudo leer la imagen. Selecciona una zona más pequeña.");
      }
      timer=window.setTimeout(fail,45000);
      job.onerror=job.onmessageerror=fail;
      job.onmessage=({data})=>{
        if (job!==worker || !visible()) return;
        if (!Array.isArray(data?.words)) return fail();
        cancel();
        const words:Word[]=data.words;
        // Map crop-relative coordinates back to the unchanged frozen frame.
        if (area!==full) {
          for (const word of words) {
            word.x=(area.x+word.x*area.w)/frame.width;
            word.y=(area.y+word.y*area.h)/frame.height;
            word.w*=area.w/frame.width;
            word.h*=area.h/frame.height;
            for (const c of word.chars || []) {
              c.x=(area.x+c.x*area.w)/frame.width;
              c.w*=area.w/frame.width;
            }
          }
        } else original=words;
        show(words,area!==full);
      };
      job.postMessage({...pixels,region:area!==full},[pixels.pixels.buffer]);
    } catch {
      cancel();
      status.textContent=tr("No se pudo leer la imagen. Selecciona una zona más pequeña.");
    }
  }
  scaleTo(1);
  scan(full);
}

// Preserve fine print on high-resolution monitors. Scale small regions up
// and invert dark terminals, with a hard limit on worker input memory.
function recognitionImage(frame:HTMLCanvasElement,area:{x:number;y:number;w:number;h:number}) {
  const {x,y,w,h}=area;
  const factor=Math.min(2,4096/Math.max(w,h),Math.sqrt(4000000/(w*h)));
  const crop=el("canvas");
  const width=crop.width=Math.max(1,Math.floor(w*factor));
  const height=crop.height=Math.max(1,Math.floor(h*factor));
  const ctx=crop.getContext("2d");
  if (!ctx) throw Error();
  ctx.drawImage(frame,x,y,w,h,0,0,width,height);
  const rgba=ctx.getImageData(0,0,width,height).data;
  const pixels=new Uint8Array(width*height);
  let sum=0;
  for (let i=0;i<pixels.length;i++)
    sum+=pixels[i]=(rgba[i*4]*77+rgba[i*4+1]*150+rgba[i*4+2]*29)>>8;
  if (sum<128*pixels.length) for (let i=0;i<pixels.length;i++) pixels[i]=255-pixels[i];
  return {pixels,width,height};
}
