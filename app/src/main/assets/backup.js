"use strict";
// The file format is an allow-list. Never serialize browser storage or the native vault.
const CieloBackup = (() => {
  const maxBytes = 256 * 1024;
  const check = ok => { if (!ok) throw Error(tr("Copia dañada o incompatible.")); };
  const list = (v, max) => { check(Array.isArray(v) && v.length <= max); return v; };
  function label(v, max) {
    check(typeof v === "string" && v.length <= max && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v));
    return v;
  }
  function device(item) {
    check(item && ["lan","tail"].includes(item.network) && ["auto","jet","gl"].includes(item.provider)
      && ["auto","jet","gl"].includes(item.mode) && Object.hasOwn(titles,item.os));
    const host=label(item.host,255);
    check(/^(?:https?:\/\/)?(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?\/?$/i.test(host));
    return {host, name:label(item.name || "",48), network:item.network, provider:item.provider, mode:item.mode, os:item.os};
  }
  function action(item) {
    const [title,hint,codes]=list(item,3);
    const keys=label(codes,156).split(" ");
    check(keys.length<=7 && keys.every(k=>/^[A-Za-z][a-zA-Z0-9]{0,22}$/.test(k) && !Object.hasOwn(Object.prototype,k)));
    return [label(title,100),label(hint,128),codes];
  }
  function pointerData(value) {
    check(value && typeof value==="object");
    const items=list(value.items,100).map(v=>{
      check(v && list(v.fit,2).length===2);
      const fit=v.fit.map(pair=>{
        check(pair && Number.isFinite(pair.scale) && pair.scale>=.42 && pair.scale<=1.7
          && Number.isFinite(pair.offset) && Math.abs(pair.offset)<=.48);
        return {scale:pair.scale,offset:pair.offset};
      });
      return {name:label(v.name,96),fit};
    });
    return {active:label(value.active || "",96),items};
  }
  function normalize(data) {
    check(data?.format==="cielo-settings" && data.version===1 && data.options && data.keyboard);
    const options={}, keyboard={}, devices=list(data.devices,250).map(device);
    for (const key of ["pad","reverse","ctrl","noPreview","noPenHold"])
      if (typeof data.options[key]==="boolean") options[key]=data.options[key];
    for (const os of Object.keys(titles)) {
      const lk=os==="mac"?"layout":os+"Layout", k=os==="mac"?"shortcuts":os+"Shortcuts";
      if (["US","ES","CH"].includes(data.options[lk])) options[lk]=data.options[lk];
      if (data.keyboard[k]) {
        const val=data.keyboard[k];
        keyboard[k]=list(val,200).map(i=>{check(Number.isInteger(i)&&i>=0&&i<200);return i;});
      }
      if (data.keyboard["custom."+k]) keyboard["custom."+k]=list(data.keyboard["custom."+k],40).map(action);
      const seq="sequences."+os;
      if (data.keyboard[seq]) keyboard[seq]=list(data.keyboard[seq],100).map(s=>{
        check(s && [250,500,1000,2000].includes(s.delay));
        return {name:label(s.name,44),delay:s.delay,steps:list(s.steps,16).map(action)};
      });
    }
    const alignment={}, tuning={};
    // Derive all allowed storage keys from validated device records.
    const prefixes=new Set(devices.map(d=>"pointer."+d.provider+"."+addressKey(d.host)));
    for (const [key,value] of Object.entries(data.alignment || {})) {
      const parts=key.split("@");
      check(parts.length===2 && prefixes.has(parts[0]) && /^(mac|win|linux|ipad|android|bios)\.[1-9]\d{0,4}x[1-9]\d{0,4}$/.test(parts[1]));
      alignment[key]=pointerData(value);
    }
    for (const d of devices) {
      const key=CieloTuning.storageKey(d);
      if (data.tuning?.[key]) tuning[key]=CieloTuning.clean(data.tuning[key]);
    }
    return {format:"cielo-settings",version:1,devices,options,keyboard,alignment,tuning};
  }
  function collect() {
    const devices=savedList().map(device), keyboard={}, alignment={}, tuning={};
    for (const os of Object.keys(titles)) {
      const k=os==="mac"?"shortcuts":os+"Shortcuts";
      for (const name of [k,"custom."+k,"sequences."+os]) {
        const value=get(name,null);
        if (value!==null) keyboard[name]=value;
      }
    }
    for (const d of devices) {
      const key=CieloTuning.storageKey(d);
      if (get(key,null)) tuning[key]=get(key,null);
      const prefix="pointer."+d.provider+"."+addressKey(d.host)+"@";
      for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) alignment[k]=get(k,null);
    }
    return normalize({format:"cielo-settings",version:1,devices,options:opts,keyboard,alignment,tuning});
  }
  function encode(data) {
    const text=JSON.stringify(data,null,2);
    check(new TextEncoder().encode(text).length<=maxBytes);
    return text;
  }
  async function write(data,report=false) {
    const text=encode(data);
    const result=await request("saveJSON",{text,report});
    if (result?.ok) toast(tr("Archivo guardado."));
  }
  function restore(data) {
    if (online || verified || busy) return;
    const library=savedList();
    for (const d of data.devices) {
      if (library.some(old=>old.network===d.network && addressKey(old.host)===addressKey(d.host))) continue;
      library.push({...d,user:d.provider==="jet"?"":"admin",unlock:false});
    }
    const changes={library,opts:{...opts,...data.options},...data.keyboard,...data.alignment,...data.tuning};
    const original=new Map();
    try {
      for (const [key,value] of Object.entries(changes)) {
        original.set(key,localStorage.getItem(key));
        save(key,value);
      }
    } catch (error) {
      for (const [key,v] of [...original].reverse()) {
        if (v===null) localStorage.removeItem(key); else localStorage.setItem(key,v);
      }
      throw error;
    }
    Object.assign(opts,data.options);
    pointerCache=null;
    selectOS(targetOS,false,true);
    updateLibrary();
    refreshConnection();
    dismiss();
    toast(tr("Preferencias importadas."));
  }
  async function read() {
    if (online || verified || busy) return;
    const panel=panelNumber;
    const file=await request("loadJSON");
    if (file?.cancelled || panel!==panelNumber || online || busy || verified) return;
    let data;
    try {
      check(typeof file.text==="string" && new TextEncoder().encode(file.text).length<=maxBytes);
      data=normalize(JSON.parse(file.text));
    } catch (_) { throw Error(tr("Copia dañada o incompatible.")); }
    const summary=tr("{0} equipos · {1} perfiles de ratón",data.devices.length,Object.keys(data.alignment).length);
    if (await ask(tr("Importar preferencias"),tr("Se conservarán los accesos existentes. Se sustituirán los ajustes, los atajos y las calibraciones incluidos en la copia. Usa solo archivos de confianza."),tr("Importar preferencias"),summary))
      restore(data);
  }
  return {collect,normalize,read,write};
})();
