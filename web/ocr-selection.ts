"use strict";

namespace OcrSelection {
  // Coordinates are fractions of the original frame, independent of zoom.
  // Words and their symbols arrive in logical reading order, including RTL.
  export interface Word {
    text:string; x:number; y:number; w:number; h:number; line:number;
    gap?:string;
    chars?:{text:string; x:number; w:number}[];
  }

  const ideograph=/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}、。！？]/u;
  function gap(prev:Word|undefined, word:Word) {
    if (!prev) return "";
    if (word.line!==prev.line) return "\n";
    if (word.gap!==undefined && /^[ \t]*$/.test(word.gap)) return word.gap;
    return ideograph.test(prev.text) && ideograph.test(word.text) ? "" : " ";
  }

  export function mount(layer:HTMLElement, words:Word[], onChange:(text:string)=>void) {
    const controller=new AbortController(), options={signal:controller.signal};
    const fragment=document.createDocumentFragment();
    const percent=(v:number)=>100*v+"%";
    function span(name:string) {
      const s=document.createElement("span");
      s.className=name;
      fragment.append(s);
      return s;
    }

    // Index the selection by graphemes. Keep UTF-16 offsets only for slicing
    // the final string, so a handle cannot split an accent or surrogate pair.
    const segmenter=new Intl.Segmenter(undefined,{granularity:"grapheme"});
    const glyphs:{before:number; after:number; start:number; end:number; word:number}[]=[];
    const ranges:{word:Word; first:number; last:number; mark:HTMLElement}[]=[];
    let text="";
    for (const word of words) {
      if (!word.text || !(word.w>0 && word.h>0)) continue;
      const space=gap(ranges.at(-1)?.word,word);
      text+=space;
      const first=glyphs.length;
      const parts=Array.from(segmenter.segment(word.text),p=>p.segment);
      const actual=word.chars?.length===parts.length &&
        word.chars.every((c,i)=>c.text===parts[i] && c.w>0 && Number.isFinite(c.x+c.w)) ? word.chars : undefined;
      const rtl=/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(word.text.match(/\p{L}/u)?.[0] ?? "");
      for (let i=0;i<parts.length;i++) {
        const w=actual?.[i].w ?? word.w/parts.length;
        const x=actual?.[i].x ?? word.x+(rtl ? parts.length-1-i : i)*w;
        const start=text.length;
        text+=parts[i];
        glyphs.push({before:rtl ? x+w : x,after:rtl ? x : x+w,start,end:text.length,word:ranges.length});
      }
      const label=span("ocrWord");
      label.textContent=space+word.text;
      Object.assign(label.style,{left:percent(word.x),top:percent(word.y),width:percent(word.w),height:percent(word.h)});
      const mark=span("ocrMark");
      mark.hidden=true;
      mark.style.top=label.style.top;
      mark.style.height=label.style.height;
      ranges.push({word,first,last:glyphs.length-1,mark});
    }
    const start=span("ocrHandle ocrStart"), end=span("ocrHandle ocrEnd");
    start.hidden=end.hidden=true;
    layer.replaceChildren(fragment);
    layer.tabIndex=0;

    // Anchor and focus retain direction for Shift+Arrow and reverse dragging.
    let anchor=-1, focus=-1;
    function show(a:number,b:number,force=false) {
      if (controller.signal.aborted || (!force && anchor===a && focus===b)) return;
      const oldLo=Math.min(anchor,focus), oldHi=Math.max(anchor,focus);
      anchor=a;
      focus=b;
      const lo=Math.min(a,b), hi=Math.max(a,b);
      for (const {first,last,mark} of ranges) {
        // Avoid repainting every word in a large terminal on each drag.
        if (first>=lo && first>=oldLo && last<=hi && last<=oldHi) continue;
        if (first>hi || last<lo) {
          if (first<=oldHi && last>=oldLo) mark.hidden=true;
          continue;
        }
        const left=glyphs[Math.max(lo,first)].before, right=glyphs[Math.min(hi,last)].after;
        mark.style.left=percent(Math.min(left,right));
        mark.style.width=percent(Math.abs(right-left));
        mark.hidden=false;
      }
      start.hidden=end.hidden=lo<0;
      if (lo<0) return onChange("");
      function place(handle:HTMLElement,x:number,y:number,offset:number) {
        handle.style.left="clamp(10px, "+percent(x)+", 100% - 10px)";
        handle.style.top="clamp(10px, "+percent(y)+" + "+offset+"px, 100% - 10px)";
      }
      const first=ranges[glyphs[lo].word].word, last=ranges[glyphs[hi].word].word;
      place(start,glyphs[lo].before,first.y,-10);
      place(end,glyphs[hi].after,last.y+last.h,10);
      onChange(text.slice(glyphs[lo].start,glyphs[hi].end));
    }
    function selectAll() { if (glyphs.length) show(0,glyphs.length-1,true); }
    function clear() { show(-1,-1,true); }

    function nearest(x:number,y:number,rect:DOMRect,limit=Infinity) {
      let result=-1, best=limit*limit;
      for (let i=0;i<ranges.length;i++) {
        const w=ranges[i].word;
        const dx=Math.max(w.x-x,0,x-w.x-w.w)*rect.width;
        const dy=Math.max(w.y-y,0,y-w.y-w.h)*rect.height;
        const d=dx*dx+dy*dy;
        if (d<best) {
          result=i;
          best=d;
          if (!d) break;
        }
      }
      return result;
    }

    function letter(index:number,x:number,edge?:"before"|"after") {
      const {first,last}=ranges[index];
      function distance(i:number) {
        const glyph=glyphs[i];
        return Math.abs(x-(edge ? glyph[edge] : (glyph.before+glyph.after)/2));
      }
      let at=first;
      for (let i=first+1;i<=last;i++)
        if (distance(i)<distance(at)) at=i;
      return at;
    }

    type Drag={id:number; index:number; handle:"before"|"after"|null; dx:number; dy:number;
      x:number; y:number; a:number; b:number};
    let drag:Drag|undefined;
    function cancel() {
      if (!drag) return;
      const {id,a,b}=drag;
      drag=undefined;
      if (layer.hasPointerCapture(id)) layer.releasePointerCapture(id);
      show(a,b);
    }
    layer.addEventListener("pointerdown",e=>{
      if (!e.isPrimary) return cancel();
      if (e.button!==0 || (drag && (drag.handle || drag.index>=0))) return;
      const rect=layer.getBoundingClientRect();
      const x=(e.clientX-rect.left)/rect.width, y=(e.clientY-rect.top)/rect.height;
      const handle=e.target===start ? "before" : e.target===end ? "after" : null;
      const index=nearest(x,y,rect,e.pointerType==="touch" ? 8 : 3);
      drag={id:e.pointerId,index,handle,dx:0,dy:0,x:e.clientX,y:e.clientY,a:anchor,b:focus};
      // Leave blank space available to the surrounding viewport for panning.
      if (index<0 && !handle) return;
      e.preventDefault();
      layer.setPointerCapture(e.pointerId);
      layer.focus({preventScroll:true});
      if (handle) {
        const glyph=glyphs[handle==="before" ? Math.min(anchor,focus) : Math.max(anchor,focus)];
        const w=ranges[glyph.word].word;
        drag.dx=glyph[handle]-x;
        drag.dy=w.y+w.h/2-y;
      } else show(ranges[index].first,ranges[index].last,true);
    },options);

    function move(e:PointerEvent) {
      if (!drag || drag.id!==e.pointerId) return;
      const {index,handle,dx,dy,a,b}=drag;
      if (index<0 && !handle) {
        if (Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5) drag=undefined;
        return;
      }
      e.preventDefault();
      const rect=layer.getBoundingClientRect();
      const x=(e.clientX-rect.left)/rect.width+dx, y=(e.clientY-rect.top)/rect.height+dy;
      const hit=nearest(x,y,rect);
      if (hit<0) return;
      const {first,last}=ranges[hit];
      if (!handle) {
        // Mouse and pen can select a substring directly. Coarser touch
        // gestures select words, with both handles available for trimming.
        if (hit===index && e.pointerType!=="touch" && Math.abs(e.clientX-drag.x)>4) {
          const origin=(drag.x-rect.left)/rect.width;
          show(letter(hit,origin),letter(hit,x));
          return;
        }
        if (hit<index) show(ranges[index].last,first);
        else show(ranges[index].first,last);
        return;
      }
      const at=letter(hit,x,handle);
      if (handle==="before") show(Math.max(a,b),Math.min(at,Math.max(a,b)));
      else show(Math.min(a,b),Math.max(at,Math.min(a,b)));
    }
    layer.addEventListener("pointermove",move,options);
    layer.addEventListener("pointerup",e=>{
      move(e);
      if (drag?.id!==e.pointerId) return;
      if (!drag.handle && drag.index<0) clear();
      drag=undefined;
    },options);
    for (const event of ["pointercancel","lostpointercapture"] as const)
      layer.addEventListener(event,e=>{if (e.pointerId===drag?.id) cancel();},options);

    layer.addEventListener("keydown",e=>{
      if (e.altKey || e.isComposing || !ranges.length) return;
      if ((e.ctrlKey || e.metaKey) && (e.code==="KeyA" || e.key.toLowerCase()==="a")) {
        e.preventDefault();
        return selectAll();
      }
      if (e.ctrlKey || e.metaKey || !["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) return;
      e.preventDefault();
      const rtl=focus>=0 && glyphs[focus].before>glyphs[focus].after;
      const dir=(e.key==="ArrowLeft")!==rtl ? -1 : 1;
      const clamp=(n:number,max:number)=>Math.max(0,Math.min(n,max));
      if (e.shiftKey && focus>=0) {
        show(anchor,e.key==="Home" ? 0 : e.key==="End" ? glyphs.length-1 : clamp(focus+dir,glyphs.length-1));
      } else {
        const at=e.key==="Home" ? 0 : e.key==="End" ? ranges.length-1 :
          clamp((glyphs[focus]?.word ?? -1)+dir,ranges.length-1);
        show(ranges[at].first,ranges[at].last);
      }
    },options);
    return {selectAll,clear,destroy() {
      controller.abort();
      cancel();
      layer.replaceChildren();
      layer.removeAttribute("tabindex");
    }};
  }
}
