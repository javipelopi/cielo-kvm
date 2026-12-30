"use strict";
// Run both real input implementations with in-memory sockets and timers.
const fs = require("node:fs"), vm = require("node:vm"), path=require("node:path");
const ts = require("typescript");
const assert=require("node:assert/strict");
const asset="app/src/main/assets/";
if (!process.argv[2]) throw Error("Usage: node tests/upgrade-input.cjs ORIGINAL_CHECKOUT");
const read = (v,n) => fs.readFileSync(path.resolve(v ? "." : process.argv[2], asset, n+".js"), "utf8");
const counts={};
function count(k,n=1){counts[k]=(counts[k]||0)+n;}
const targets=["mac","win","android","linux","ipad","bios"];
const serialize=v=>JSON.stringify(v);
const same=(label,a,b)=>{
  if(serialize(a)!==serialize(b)) {
    console.error("DIFF",label);
    const x=serialize(a),y=serialize(b);let i=0;
    while(i<x.length&&i<y.length&&x[i]===y[i])i++;
    console.error(x.slice(Math.max(i-50,0),i+160),y.slice(Math.max(i-50,0),i+160));process.exit(1);
  }
};
function calls(fn){try{return {result:fn()}}catch(e){return {error:e.message}}}
function load(v){
  const window=new EventTarget(),document=new EventTarget();
  const timers=new Map(); let serial=0; const schedule=(fn,ms)=>{
    if(ms===24){queueMicrotask(fn);return ++serial}
    timers.set(++serial,{fn,ms});return serial;
  };
  const evts=[],channels=[];
  class Socket {
    constructor(path){this.path=path;channels.push(this);this.readyState=0;this.bufferedAmount=0;}
    open(){this.readyState=1;this.onopen?.({})}
    recv(data){this.onmessage?.({data})}
    send(data){evts.push(typeof data==="string"?JSON.parse(data):[...data]);}
    close(){this.readyState=3;this.onclose?.({code:1000})}
  }
  window.CieloSocket=Socket;
  const ctx=vm.createContext({window,document,Date,performance:{now:()=>0},ArrayBuffer,Uint8Array,DataView,
    atob,btoa,TextDecoder,TextEncoder,URL,
    setTimeout:schedule,setInterval:schedule,clearTimeout:i=>timers.delete(i),clearInterval:i=>timers.delete(i),
    requestAnimationFrame:fn=>schedule(fn,16),cancelAnimationFrame:id=>timers.delete(id),
    navigator:{languages:["es"]},localStorage:{getItem:()=>null,setItem:()=>{}},
    get:()=>null,shortcutKey:()=>"shortcuts"});
  const run=(script,filename)=>vm.runInContext(script,ctx,{filename});
  for(const n of ["i18n",...fs.readdirSync(asset).filter(n=>/^messages-.*\.js$/.test(n)).map(n=>n.slice(0,-3)),
             ...(v?["core","input"]:[]),"hid","extra-layouts","keys","android-target","jet"]){
    let src=read(v,n);
    // Expose each build's resolved table for complete enumeration, without rewriting its implementation.
    if(n==="keys")src=src.replace('class Keys {','host.__table = characterTable; class Keys {');
    run(src,n+".js");
  }
  if(!v) ctx.AndroidTarget=window.AndroidTarget;
  for(const [file,names] of [["app",["systemShortcuts"]],["shortcut-bar",["defaultFavorites","loadFavorites"]]]){
    const source=ts.createSourceFile(file+".js",read(v,file),ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS);
    for(const name of names) {
      const fn=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);
      assert.ok(fn,name);
      run(fn.getText(source),file+"-"+name+".js");
    }
  }
  const keys=new window.Keys({key:()=>true,releaseAll(){}});
  const layout=(id,target,mods)=>{
    keys.held.clear();
    for(const key of mods)keys.held.add(key);
    return target==="android"?window.AndroidTarget.layout(keys,id):keys.layout(id,!["mac","ipad"].includes(target));
  };
  const shortcuts=(lang,os)=>{
    ctx.CieloI18n.choose(lang);
    ctx.android=os==="android";ctx.windows=os==="win";ctx.targetOS=os;
    const actions=ctx.actions=ctx.systemShortcuts(), initial=ctx.defaultFavorites();
    const saved=[[1,0,2,2,-1,3.14,"5",null,actions.length-1,actions.length],[0],[],null].map(v=>{
      ctx.get=()=>v;return ctx.loadFavorites()
    });
    return {actions,initial,saved};
  };
  function transport(device,mode){
    let hid;
    if(device==="gl"){
      hid=window.startHID(true);
      const socket=channels.at(-1);
      socket.open();
      if(mode==="json")socket.recv('{"event_type":"pong","event":{}}');
    }else{
      const channel={readyState:"open",bufferedAmount:0,send:Socket.prototype.send};
      hid=new window.JetSession({video:{}});
      hid.state="ready";hid.link={binary:mode==="binary",rpc:channel,hid:channel};
    }
    evts.length=0;
    return {hid,keys:new window.Keys(hid),drain:()=>evts.splice(0)};
  }
  return {ctx,window,layout,Keys:window.Keys,table:window.__table,shortcuts,transport};
}
const [old,next]=[load(0),load(1)];
const layouts=Array.from(old.Keys.layouts);
same("layout codes",layouts,next.Keys.layouts);counts.layouts=layouts.length;
const allCodePoints=new Set(), chords=new Map(), shortcuts=[];
const plans=[];
assert.equal(layouts.length, 194);
for(const id of layouts)for(const os of targets){
  const a=old.table(id,os),b=next.table(id,os);
  same("resolved table "+id+"/"+os,[...a],[...b]);
  same("symbol menu "+id+"/"+os,old.Keys.symbols(id,os),next.Keys.symbols(id,os));
  count("layoutTargets");count("symbols",old.Keys.symbols(id,os).length);
  for(const mods of [[],["ShiftLeft"],["AltLeft"],["AltLeft","ShiftLeft"],["AltRight"],["AltRight","ShiftRight"]]){
    same("legends "+id+"/"+os+" "+mods,old.layout(id,os,mods),next.layout(id,os,mods));count("legendMatrices");
  }
  for(const [char,plan] of a){
    allCodePoints.add(char);
    count("mappedCharacters");
    for(const chord of plan)chords.set(chord.join(" "),Array.from(chord));
    for(const text of new Set([char,char.normalize("NFD")])){
      same("plan "+id+"/"+os+" "+text,calls(()=>old.Keys.textPlan(text,id,os)),calls(()=>next.Keys.textPlan(text,id,os)));
      count("characterPlans");
    }
  }
  for(const text of ["", "\r\n", "\r", "\n", "\t", "A💬Z", "\u0000", "n\u0303", "a\u0301\u0308","☃","x\ufeff"]){
    same("edge plan "+id+"/"+os+" "+text,calls(()=>old.Keys.textPlan(text,id,os)),calls(()=>next.Keys.textPlan(text,id,os)));count("edgePlans");
  }
  plans.push({id,os,chars:[...a.keys()]});
}
counts.uniqueGlyphs=allCodePoints.size;
counts.uniqueChords=chords.size;
for(const id of layouts)for(const os of targets)for(const c of allCodePoints){
  assert.equal(old.Keys.supports(c,id,os),next.Keys.supports(c,id,os),id+"/"+os+" "+c);count("supportFlags");
}
for(const lang of ["en","es","fr","de"])for(const os of targets){
  const a=old.shortcuts(lang,os), b=next.shortcuts(lang,os);
  same("actions and saved favorites "+lang+"/"+os,a,b);
  count("localizedShortcuts",a.actions.length);
  if(lang==="es")shortcuts.push(...a.actions.map(([name,hint,seq])=>seq.split(" ")));
}
counts.shortcuts=shortcuts.length;
console.log("Keyboard parity",counts);
const codes=new Set([...Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ",x=>"Key"+x),...Array.from("1234567890",x=>"Digit"+x),...Array.from("1234567890",x=>"Numpad"+x),
  ...Array.from({length:24},(_,i)=>"F"+(i+1)),
  ..."Enter Escape Backspace Tab Space Minus Equal BracketLeft BracketRight Backslash Semicolon Quote Backquote Comma Period Slash CapsLock PrintScreen ScrollLock Pause Insert Home PageUp Delete End PageDown ArrowRight ArrowLeft ArrowDown ArrowUp NumLock NumpadDivide NumpadMultiply NumpadSubtract NumpadAdd NumpadEnter NumpadDecimal IntlBackslash ContextMenu Power NumpadEqual AudioVolumeMute AudioVolumeUp AudioVolumeDown ControlLeft ShiftLeft AltLeft MetaLeft ControlRight ShiftRight AltRight MetaRight".split(" ")]);
counts.keyCodes=codes.size;
async function check(device,mode){
  const label=device+" "+mode;
  const a=old.transport(device,mode),b=next.transport(device,mode);
  const stats={reports:0};
  function compare(what){
    const x=a.drain(),y=b.drain();same(label+" "+what,x,y);stats.reports+=x.length;
  }
  function call(method,...args){
    const x=a.hid[method](...args),y=b.hid[method](...args);
    if(method!=="flush")assert.equal(x,y,method+" "+args);
  }
  for(const code of [...codes,"bad key","Key☃","F25","A".repeat(33),"KeyA0","Bogus"]){
    for(const down of [true,true,false,false])call("key",code,down);
    compare("physical "+code);
  }
  for(const name of ["left","right","middle","up","down","other"])for(const down of [true,true,false,false]){
    call("button",name,down);compare("click "+name);
  }
  for(const chord of [...shortcuts,...chords.values()]){
    for(const origin of ["plain","latched","physical"]){
      function run(r){
        if(origin==="latched")r.keys.tap("MetaLeft");
        if(origin==="physical")r.keys.physical("ShiftLeft",true);
        const result=r.keys.combo(chord);
        if(origin==="physical")r.keys.physical("ShiftLeft",false);
        return [result,[...r.keys.held],[...r.keys.latched]];
      }
      same("chord "+origin+" "+chord,run(a),run(b));compare("chord "+origin+" "+chord);count("chordTransitions");
    }
  }
  for(const code of ["MetaLeft","ShiftLeft","KeyA","KeyB","KeyC","KeyD","KeyE","KeyF","KeyG","AltRight","ControlRight"])call("key",code,true);
  compare("rollover");call("releaseAll");compare("rollover release");
  function runXY(kind,x,y) {
    call(kind,x,y);
    if(kind==="move")call("flush");
    compare(kind+" "+x+","+y);
    count(kind);
  }
  for(let x=-32768;x<=32767;x++)runXY("move",x,-x-0.5);
  for(let dx=-2048;dx<=2048;dx++){
    runXY("relative",dx,dx*-0.5);
    runXY("relative",dx+0.5,dx%7-0.5);
  }
  for(let w=-130;w<=130;w++)runXY("wheel",w+0.5,-w-0.5);
  for(const x of [-Infinity,-1e100,-65536,-32768.5,-2048.5,-127.5,-2.5,-1.5,-0.5000000000000001,-0.5,-0.49999999999999994,-0,0.49999999999999994,0.5,0.5000000000000001,1.5,127.5,2048.5,32767.5,65536,1e200,Infinity,NaN]){
    for(const method of ["move","relative","wheel"])runXY(method,x,-x);
  }
  call("move",16,-24);call("move",2048,3000);call("button","middle",true);
  call("relative",-2048,2048);call("button","left",true);call("relative",0,0);call("button","left",false);
  call("move",-13003.5,1055);call("releaseAll");compare("drag");
  if(device==="jet"){
    for(const {id,os,chars} of plans){
      // Delimit code points to keep combining marks separate during paste.
      const text=chars.join(" ");
      await Promise.all([a.hid.paste(text,id,os),b.hid.paste(text,id,os)]);
      compare("paste "+id+" "+os);count("fullLayoutPastes");count("pasteGlyphs",chars.length);
    }
  }
  a.hid.stop();b.hid.stop();compare("teardown");
  assert.ok(stats.reports > 100000, label+" must emit reports");
  counts[label]=stats;
  console.log("Wire parity",label,stats);
}
(async()=>{
  for(const device of ["gl","jet"])for(const mode of ["binary","json"])await check(device,mode);
  console.log("RESULT",JSON.stringify(counts));
})().catch(e=>{console.error(e);process.exitCode=1});
