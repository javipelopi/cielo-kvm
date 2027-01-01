"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const {createRequire} = require("node:module");
const vm = require("node:vm");
const {openAgent} = require("../agents.cjs");

const view = {name:"screen",arguments:{}};
const click = {name:"click",arguments:{x:.2,y:.7}};
const press = {name:"press",arguments:{codes:["ControlLeft","KeyA"]}};
const fakeImage = "/9j/AAAA";
async function rpc(access, method, params={}, fields={}) {
  const response = await fetch(access.url,{
    method:"POST",
    headers:{
      "Content-Type":"application/json",Accept:"application/json, text/event-stream",
      Authorization:"Bearer "+access.token, ...fields,
    },
    body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),
  });
  if (response.status !== 200) return response.status;
  const payload = await response.json();
  assert.equal(payload.id,1);
  return payload.error || payload.result;
}

test("MCP is private to this grant and has view-only defaults",async t=>{
  let calls = 0;
  const a = await openAgent({invoke:async task=>{
    calls++;
    assert.equal(task.name,"screen");
    return fakeImage;
  }});
  t.after(a.close);
  assert.match(a.url,/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  assert.equal(await rpc(a,"tools/list",{},{Authorization:""}),401);
  assert.equal(await rpc(a,"tools/list",{},{Origin:"https://example.com"}),403);
  assert.equal(await rpc(a,"ping",{},{"MCP-Protocol-Version":"invalid"}),400);
  assert.equal((await rpc(a,"initialize",{protocolVersion:"2025-06-18"})).protocolVersion,"2025-06-18");
  assert.deepEqual((await rpc(a,"tools/list")).tools.map(t=>t.name),["screen"]);
  for (const tool of [click,press,{name:"screen",arguments:{host:"another"}}])
    assert.equal((await rpc(a,"tools/call",tool)).code,-32602);
  assert.equal(calls,0);
  assert.equal((await rpc(a,"tools/call",view)).content[0].data,fakeImage);
  assert.equal(calls,1);
  const ack=await fetch(a.url,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+a.token},
    body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})});
  assert.equal(ack.status,202);
  a.close();
  await assert.rejects(rpc(a,"ping"));
});

test("Control accepts only bounded physical input and refuses overlapping tasks",async t=>{
  let begin, complete;
  const started = new Promise(done=>{begin=done;});
  const calls=[];
  const a = await openAgent({control:true, invoke:task=>{
    calls.push(task);
    if (task.name==="press") return false;
    begin();
    return new Promise(done=>{complete=done;});
  }});
  t.after(a.close);
  for (const action of [
    {name:"click",arguments:{x:2,y:.3}},
    {name:"click",arguments:{x:.5,y:.3,button:"other"}},
    {name:"press",arguments:{codes:["Unknown"]}},
    {name:"press",arguments:{codes:[]}},
    {name:"press",arguments:{codes:["KeyA","KeyA"]}},
    {name:"type",arguments:{text:"abc"}},
  ]) assert.equal((await rpc(a,"tools/call",action)).code,-32602);
  assert.equal(calls.length,0);
  assert.equal((await rpc(a,"tools/call",press)).isError,true);
  const clicked = rpc(a,"tools/call",click);
  await started;
  assert.equal((await rpc(a,"tools/call",press)).code,-32000);
  complete(true);
  assert.equal((await clicked).content[0].text,"Input sent.");
  assert.deepEqual(calls[1],{name:"click",x:.2,y:.7,button:"left"});
});

test("Two windows with identical IPC IDs isolate connections, approvals and grant revocation",async t=>{
  const handlers={}, base=path.resolve(__dirname,".."), file=path.join(base,"main.cjs");
  const load=createRequire(file);
  let approve=false;
  const dialogs=[];
  const electron={
    app:{commandLine:{appendSwitch(){}},whenReady:()=>new Promise(()=>{}), setName(){}, setAppUserModelId(){}},
    ipcMain:{on(name,handler){ handlers[name]=handler; }},
    dialog:{async showMessageBox(win,args){dialogs.push([win.id,args]); return {response:approve?1:0};}},
  };
  const context = vm.createContext({
    __dirname:base,process,Buffer,AbortController,AbortSignal,setTimeout,clearTimeout,
    require:name=>name==="electron"?electron:load(name),
  });
  vm.runInContext(fs.readFileSync(file,"utf8")+"\ninstallBridge();",context);
  const mapping = vm.runInContext("sessions",context);
  const create = vm.runInContext("createSession",context);
  function session(id) {
    const replies=[], actions=[], sockets=[];
    let closed=false;
    const sender={
      isDestroyed:()=>false,mainFrame:{},getURL:()=>"https://cielo.invalid/index.html",
      send:(_channel,op,...args)=>{
        if (op==="reply") replies.push(args);
        if (op==="agentTool") {
          const [ticket,task] =args;
          actions.push(task.name);
          handlers["app:agentReply"](event,ticket,task.name==="screen"?fakeImage:true);
        }
      },
    };
    const event={sender,senderFrame:sender.mainFrame};
    const link={
      secure:true, token:"",verified:true,origin:"https://"+id+".local",
      open:(id,route)=>sockets.push([id,route]),
      command:async()=>id, close:async()=>{closed=true;},
    };
    const instance=create({id,webContents:sender,isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false},link);
    mapping.set(sender,instance);
    t.after(()=>instance.close());
    return {event,actions,sockets,link,instance,closed:()=>closed,
      async request(op,control=false) {
        await handlers["app:request"](event,JSON.stringify({op,id:12,control}));
        const [id,result,error]=replies.shift();
        assert.equal(id,12);
        assert.equal(error,"");
        return result;
      },
    };
  }
  const a=session("alpha"), b=session("beta");
  assert.deepEqual(await Promise.all([a.request("state"), b.request("state")]),["alpha","beta"]);
  handlers["app:socket"](a.event,5,"A");
  handlers["app:socket"](b.event,5,"B");
  handlers["app:socket"]({...a.event,senderFrame:{}},6,"invalid");
  assert.deepEqual(a.sockets,[[5,"A"]]);
  assert.deepEqual(b.sockets,[[5,"B"]]);
  b.link.secure=false;
  assert.equal((await b.request("agentStart")).unavailable,true);
  b.link.secure=true;
  assert.equal((await a.request("agentStart",true)).cancelled,true);
  approve=true;
  const aa=await a.request("agentStart",true), bb=await b.request("agentStart");
  assert.notEqual(aa.token,bb.token);
  assert.equal(await rpc({...bb,token:aa.token},"tools/call",view),401);
  approve=false;
  assert.equal((await rpc(aa,"tools/call",press)).isError,true);
  assert.deepEqual(a.actions,[]);
  approve=true;
  assert.equal((await rpc(aa,"tools/call",press)).content[0].type,"text");
  assert.deepEqual(a.actions,["press"]);
  assert.deepEqual(b.actions,[]);
  assert.match(dialogs.at(-1)[1].detail,/alpha.local/);
  assert.match(dialogs.at(-1)[1].detail,/ControlLeft \+ KeyA/);
  assert.equal(dialogs.at(-1)[1].defaultId,0);
  let waiting, approveLate;
  const prompted = new Promise(start=>{ waiting=start; });
  electron.dialog.showMessageBox = () => new Promise(finish=>{ approveLate=finish; waiting(); });
  const lateCall = assert.rejects(rpc(aa,"tools/call",click));
  await prompted;
  await a.request("disconnect");
  approveLate({response:1});
  await lateCall;
  assert.deepEqual(a.actions,["press"]);
  assert(a.closed());
  assert(!b.closed());
  await assert.rejects(rpc(aa,"ping"));
  assert.equal((await rpc(bb,"tools/call",view)).content[0].data,fakeImage);
  assert.deepEqual(b.actions,["screen"]);
  b.instance.background();
  await assert.rejects(rpc(bb,"ping"));
});

test("Only the current remote frame is shared and the renderer rejects stale or conflicting actions", async () => {
  let imageSource, activeTick;
  const input=[], replies=[], sent=[], rows = new Map();
  const remote={readyState:4,videoWidth:1920,videoHeight:1080,addEventListener(){}};
  const badge={};
  const socket={
    status:()=>"ready",
    button:(name,down)=>{input.push([name,down]);return true;},
  };
  const context = vm.createContext({
    $:id=>id==="remote"?remote:{value:"https://office.local"},
    desktopLabel:key=>key, CieloNative:{agentReply:(key,answer)=>replies.push([key,answer])},
    hid:socket,epoch:11,call:{},activeView:"",online:true,demo:false,actual:{video:true},
    keys:{held:new Set(),latched:new Set(),combo:codes=>{input.push(codes);return true;}},
    movePointer:(x,y)=>{input.push([x,y]);return true;}, writingText:false, LiveKeyboard:{busy:false},
    sheet:(_,name)=>{context.activeView=name;},heading(){},p(){},toast(){},
    row:(icon,title,description,fn)=>{rows.set(title,fn);return {};},
    request:async (_op,{control})=>({url:"http://127.0.0.1:12345/mcp",token:"fixture",control,expires:Date.now()+60000,permit:7}),
    post:command=>sent.push(command),
    setInterval:fn=>{activeTick=fn;},clearInterval(){},
    el:()=>({setAttribute(){}}),btn:()=>({}),section:{append(){}},
    window:{addEventListener(){}},document:{
      hidden:false, addEventListener(){},body:{append:element=>Object.assign(badge,{element})},
      createElement:tag=>{
        assert.equal(tag,"canvas");
        return {getContext:()=>({drawImage:source=>{imageSource=source;}}),toDataURL:()=>"data:image/jpeg;base64,"+fakeImage};
      },
    },
  });
  const file=path.resolve(__dirname,"../agents.js");
  vm.runInContext(fs.readFileSync(file,"utf8"),context);
  const run=(task,busy=false,permit=7) => {
    context.agentEvent("agentTool",["ticket",task,Date.now()+3000,permit],busy);
    return replies.pop()[1];
  };
  context.openAgentSettings();
  await rows.get("control")();
  assert.equal(badge.element.hidden,false);
  assert.equal(run({name:"screen"}),false);
  context.activeView="";
  assert.equal(run({name:"screen"}),fakeImage);
  assert.equal(imageSource,remote);
  const action={name:"click",x:.5,y:1,button:"right"};
  assert.equal(run(action,true),false);
  assert.equal(run(action,false,1),false);
  assert.equal(run(action),true);
  assert.deepEqual(input,[[0,32767],["right",true],["right",false]]);
  context.keys.held.add("ControlLeft");
  assert.equal(run({name:"press",codes:["KeyA"]}),false);
  context.keys.held.clear();
  context.LiveKeyboard.busy=true;
  assert.equal(run(action),false);
  assert.equal(run({name:"press",codes:["KeyA"]}),false);
  context.LiveKeyboard.busy=false;
  assert.equal(run({name:"press",codes:["KeyA"]}),true);
  context.epoch++;
  assert.equal(run(action),false);
  assert.equal(run({name:"screen"}),false);
  activeTick();
  assert.equal(badge.element.hidden,true);
  assert.deepEqual(sent,["agentStop"]);
});

test("The default grant expires after exactly 15 minutes and revokes its listener once", async t => {
  // Advance only the grant's timers. Restore the real clock before socket checks.
  const now=Date.now();
  t.mock.timers.enable({apis:["setTimeout","Date"],now});
  let stopped=0;
  const grant=await openAgent({invoke:async()=>fakeImage,stop:()=>stopped++});
  t.after(grant.close);
  const ttl=15*60*1000;
  assert.equal(grant.expires,now+ttl);
  t.mock.timers.tick(ttl-1);
  assert.equal(stopped,0);
  t.mock.timers.tick(1);
  t.mock.timers.reset();
  assert.equal(stopped,1);
  await assert.rejects(rpc(grant,"tools/call",view));
  grant.close();
  assert.equal(stopped,1);
});
