"use strict";
// The file format is an allow-list. Never serialize browser storage or the native vault.
const CieloBackup = (() => {
  const maxBytes = 256 * 1024;
  type Device = Omit<SavedDevice,"user"|"unlock">;
  type RawRecord = Record<string, unknown>;
  interface Preferences {
    format: "cielo-settings";
    version: 1;
    devices: Device[];
    options: Record<string,boolean|string>;
    keyboard: Record<string,number[] | PersonalAction[] | KeySequence[]>;
    alignment: Record<string, ReturnType<typeof pointerData>>;
    tuning: Record<string, ReturnType<typeof CieloTuning.clean>>;
  }

  // JSON from disk is unknown until each selected field has been checked.
  // Rebuild every record explicitly, including nested keyboard sequences.
  function check(ok: unknown): asserts ok {
    if (!ok) throw Error(tr("Copia dañada o incompatible."));
  }
  function record(value: unknown): RawRecord {
    check(value && typeof value==="object" && !Array.isArray(value));
    return value as RawRecord;
  }
  function list(value: unknown, max: number): unknown[] {
    check(Array.isArray(value) && value.length <= max);
    return value;
  }
  function label(v: unknown, max: number): string {
    check(typeof v === "string" && v.length <= max && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v));
    return v;
  }
  function model(value: unknown): ProviderChoice {
    check(value==="jet" || value==="gl" || value==="auto");
    return value;
  }
  function device(value: unknown): Device {
    const item=record(value);
    const {network,os} = item;
    check((network==="lan" || network==="tail") && typeof os==="string" && Object.hasOwn(titles,os));
    const host=label(item.host,255);
    check(/^(?:https?:\/\/)?(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?\/?$/i.test(host));
    const peer=item.peer===undefined?{}:{peer:label(item.peer,255)};
    const layout=typeof item.layout==="string" && Keys.layouts.includes(item.layout)?{layout:item.layout}:{};
    return {...peer,...layout,host, name:label(item.name ?? "",48), network, provider:model(item.provider), mode:model(item.mode), os};
  }
  function action(item: unknown): PersonalAction {
    const [title,hint,raw]=list(item,3);
    const codes=label(raw,156);
    const keys=codes.split(" ");
    check(keys.length<=7 && keys.every(k=>/^[A-Za-z][a-zA-Z0-9]{0,22}$/.test(k) && !Object.hasOwn(Object.prototype,k)));
    return [label(title,100),label(hint,128),codes];
  }
  function pointerData(raw: unknown): PointerProfiles {
    const value=record(raw);
    const items=list(value.items,200).map(item=>{
      const v=record(item), axes=list(v.fit,2);
      check(axes.length===2);
      const fit=axes.map(pair=>{
        const {scale, offset}=record(pair);
        check(typeof scale==="number" && Number.isFinite(scale) && scale>=.42 && scale<=1.7
          && typeof offset==="number" && Number.isFinite(offset) && Math.abs(offset)<=.48);
        return {scale,offset};
      });
      return {name:label(v.name,96),fit:[fit[0],fit[1]] as Calibration};
    });
    return {active:label(value.active ?? "",96),items};
  }
  function normalize(raw: unknown): Preferences {
    const data=record(raw);
    check(data.format==="cielo-settings" && data.version===1);
    const devices=list(data.devices,250).map(device);
    for (const d of devices) if (d.peer!==undefined) check(partner(d,devices));
    const settings=record(data.options), shortcuts=record(data.keyboard);
    const options: Preferences["options"]={}, keyboard: Preferences["keyboard"]={};
    for (const key of ["pad","reverse","ctrl","noPreview","noPenHold"])
      if (typeof settings[key]==="boolean") options[key]=settings[key];
    for (const os of Object.keys(titles)) {
      const lk=os==="mac"?"layout":os+"Layout", k=os==="mac"?"shortcuts":os+"Shortcuts";
      const layout=settings[lk];
      if (typeof layout==="string" && Keys.layouts.includes(layout)) options[lk]=layout;
      if (shortcuts[k]) keyboard[k]=list(shortcuts[k],200).map(i=>{
        check(typeof i==="number" && Number.isInteger(i) && i>=0 && i<200);
        return i;
      });
      const custom="custom."+k;
      if (shortcuts[custom]) keyboard[custom]=list(shortcuts[custom],40).map(action);
      const seq="sequences."+os;
      if (shortcuts[seq]) keyboard[seq]=list(shortcuts[seq],100).map(value=>{
        const {name,delay,steps}=record(value);
        check(typeof delay==="number" && [250,500,1000,2000].includes(delay));
        return {name:label(name,44),delay,steps:list(steps,16).map(action)};
      });
    }
    const alignment: Preferences["alignment"]={}, tuning: Preferences["tuning"]={};
    // Derive all allowed storage keys from validated device records.
    const prefixes=new Set(devices.map(d=>"pointer."+d.provider+"."+addressKey(d.host)));
    for (const [key,value] of Object.entries(record(data.alignment ?? {}))) {
      const parts=key.split("@");
      check(parts.length===2 && prefixes.has(parts[0]) && /^(mac|win|linux|ipad|android|bios)\.[1-9]\d{0,4}x[1-9]\d{0,4}$/.test(parts[1]));
      alignment[key]=pointerData(value);
    }
    const profiles=record(data.tuning ?? {});
    for (const d of devices) {
      const key=CieloTuning.storageKey(d);
      if (profiles[key]) tuning[key]=CieloTuning.clean(record(profiles[key]));
    }
    return {format:"cielo-settings",version:1,devices,options,keyboard,alignment,tuning};
  }
  function collect(): Preferences {
    const devices=savedList().map(device);
    const keyboard: RawRecord={}, alignment: RawRecord={}, tuning: RawRecord={};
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
  function encode(data: object): string {
    const text=JSON.stringify(data,null,2);
    check(new TextEncoder().encode(text).length<=maxBytes);
    return text;
  }
  async function write(data: object, report=false): Promise<void> {
    const text=encode(data);
    const result=await request("saveJSON",{text,report});
    if (result?.ok) toast(tr("Archivo guardado."));
  }
  function restore(data: Preferences): void {
    if (online || verified || busy) return;
    const library=savedList();
    const added: SavedDevice[]=[];
    for (const d of data.devices) {
      if ([...library,...added].some(old=>sameEndpoint(old,d))) continue;
      added.push({...d,user:d.provider==="jet"?"":"admin",unlock:false});
    }
    // Never link imported addresses to a locally trusted device by accident.
    for (const d of added) if (!partner(d,added)) delete d.peer;
    library.push(...added);
    const changes={library,opts:{...opts,...data.options},...data.keyboard,...data.alignment,...data.tuning};
    const original=new Map<string,string|null>();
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
    let data: Preferences;
    try {
      check(typeof file.text==="string" && new TextEncoder().encode(file.text).length<=maxBytes);
      data=normalize(JSON.parse(file.text));
    } catch (_) { throw Error(tr("Copia dañada o incompatible.")); }
    const summary=tr("{0} equipos · {1} perfiles de ratón",data.devices.length,Object.keys(data.alignment).length);
    if (await ask(tr("Importar preferencias"),tr("Importa solo archivos de confianza. Cielo mantendrá tus KVM guardados. Los ajustes, atajos y calibraciones de la copia sustituirán a los correspondientes en este dispositivo."),tr("Importar preferencias"),summary))
      restore(data);
  }
  return {collect,normalize,read,write};
})();
