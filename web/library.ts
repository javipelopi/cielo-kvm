"use strict";
// Public connection preferences only. Secrets and trust decisions belong to the native client.
interface SavedDevice {host: string; network: NetworkName; provider: ProviderChoice; mode: ProviderChoice; os: string; user: string; name: string; unlock?: boolean; peer?:string; layout?:string}
const canUnlock = () => !desktopClient && deviceFeatures().biometric === true;
const addressKey = (host: string) => host.trim().toLowerCase().replace(/^https:\/\//, "").replace(/\/$/, "");
const savedModel = (item: SavedDevice) => modelName(item.provider);
const savedKey = (item: Pick<SavedDevice, "network" | "provider">) => (item.provider === "jet" ? "jet." : "") + item.network;
function savedList(): SavedDevice[] {
  const list = get("library", null);
  if (Array.isArray(list)) return list;
  const migrated: SavedDevice[] = [];
  for (const network of ["lan","tail"] as const) for (const provider of providers) {
    const key = savedKey({network,provider}), old = profiles[key];
    if (old?.host) migrated.push({network, provider, host: old.host, mode:"auto",
      user: old.user || "admin", os:get("os."+key, get("os","mac")), name:""});
  }
  save("library", migrated);
  return migrated;
}
// The pair is reciprocal and explicit. Matching names, subnets and models
// alone never authorize a second address. Keep native identity per origin.
type PublicAddress = Pick<SavedDevice,"host"|"network"|"provider"|"peer">;
const secureAddress = (d: PublicAddress) => !/^http:\/\//i.test(d.host);
const sameEndpoint = (a: PublicAddress,b: PublicAddress) =>
  a.network===b.network && addressKey(a.host)===addressKey(b.host);
function partner<T extends PublicAddress>(item: PublicAddress, list: T[]): T | undefined {
  if (!item.peer || item.provider==="auto" || !secureAddress(item)) return;
  return list.find(d=>d.network!==item.network && d.provider===item.provider && secureAddress(d)
    && addressKey(d.host)!==addressKey(item.host) && addressKey(d.host)===item.peer && d.peer===addressKey(item.host));
}
function devices(list: SavedDevice[]) {
  const seen = new Set<SavedDevice>();
  return list.filter(item=>{
    if (seen.has(item)) return false;
    const other=partner(item,list);
    if (other) seen.add(other);
    return true;
  });
}
const routeLabel = (item: SavedDevice) => item.network==="lan" ? "LAN" : "Tailscale";
const pointerPrefix = (d: PublicAddress) => "pointer."+d.provider+"."+addressKey(d.host)+"@";
function savePointerProfiles(key: string, value: PointerProfiles) {
  const item=matchingItem(profiles[profileKey()].host);
  const other=item && partner(item,savedList());
  save(key,value);
  if (item && other && key.startsWith(pointerPrefix(item)))
    save(pointerPrefix(other)+key.slice(pointerPrefix(item).length),value);
}
function mergeCalibration(a: SavedDevice,b: SavedDevice) {
  const left=pointerPrefix(a), right=pointerPrefix(b);
  const suffixes=new Set<string>();
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(left)) suffixes.add(key.slice(left.length));
    if (key.startsWith(right)) suffixes.add(key.slice(right.length));
  }
  for (const suffix of suffixes) {
    const one=readAlignments(left+suffix), two=readAlignments(right+suffix);
    const items=[...one.items];
    for (const entry of two.items) {
      if (items.some(d=>d.name===entry.name && JSON.stringify(d.fit)===JSON.stringify(entry.fit))) continue;
      let name=entry.name,index=1;
      while (items.some(d=>d.name===name)) name=entry.name.slice(0,80)+" "+routeLabel(b)+" "+(++index);
      items.push({...entry,name});
    }
    const data={items,active:localStorage.getItem(left+suffix)!==null ? one.active : two.active};
    save(left+suffix,data);
    save(right+suffix,data);
  }
  pointerCache=null;
}
function linkAddress(source: SavedDevice) {
  const network=source.network==="lan"?"tail":"lan";
  const label=network==="tail"?"Tailscale":"LAN";
  sheet(tr("Vincular otra dirección"),"link-address");
  p(tr("Usa la dirección de {0} del mismo KVM. Verifica el certificado e inicia sesión por separado en cada dirección.",label));
  const box=inputBox(network==="tail"?"100.80.70.60":"192.168.1.20",255);
  box.id="peerHost";
  const suitable=(d: SavedDevice)=>d.network===network && !d.peer && secureAddress(d)
    && addressKey(d.host)!==addressKey(source.host) && (d.provider===source.provider || d.provider==="auto");
  async function link(host: string) {
    const key=addressKey(host);
    const list=savedList(), original=list.find(d=>sameEndpoint(d,source));
    const found=list.find(d=>addressKey(d.host)===key);
    if (!original || original.peer || original.provider!==source.provider || !key || host.length>255 ||
        !/^(?:https:\/\/)?(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?\/?$/i.test(host) ||
        key===addressKey(source.host) || (found && !suitable(found)))
      throw Error(tr("Elige otra dirección HTTPS del mismo modelo y de la otra red."));
    const other=found || {network,host,provider:original.provider,mode:"auto",os:original.os,
      name:"",user:original.provider==="jet"?"":"admin",unlock:false} as SavedDevice;
    const before=JSON.stringify(list);
    if (!await ask(tr("Vincular direcciones"),tr("Se usarán el nombre y el sistema del primer equipo. Se combinarán las calibraciones. Cielo probará ambas direcciones verificadas al conectar."),tr("Vincular direcciones"),
      original.host+"\n"+other.host)) return;
    if (before!==JSON.stringify(savedList()) || busy || verified || online) return showLibrary();
    if (!found) list.push(other);
    original.peer=addressKey(other.host);
    other.peer=addressKey(original.host);
    other.provider=original.provider;
    other.os=original.os;
    other.layout=original.layout;
    other.name=original.name=original.name || other.name || original.host.slice(0,48);
    mergeCalibration(original,other);
    if (get(CieloTuning.storageKey(original),null)) CieloTuning.shareInput(original,other);
    else CieloTuning.shareInput(other,original);
    save("library",list);
    if (net===other.network && addressKey($("host").value)===key) changeNet(net,other.host,other);
    updateLibrary();
    editItem(original);
    if (!found) $("only-"+network).focus();
  }
  section.append(btn(tr("Vincular direcciones"),()=>link(box.value.trim()),"primary"));
  for (const d of savedList().filter(suitable))
    row(network,d.name||d.host,d.name?d.host:label,()=>link(d.host));
}
function addressRows(item: SavedDevice) {
  const list=savedList(), other=partner(item,list);
  if (!other) {
    if (secureAddress(item) && item.provider!=="auto")
      row("plus",tr("Vincular otra dirección"),item.network==="lan"?"Tailscale":"LAN",()=>linkAddress(item)).id="linkAddress";
    return;
  }
  heading(tr("LAN y Tailscale"));
  p(tr("Al conectar, Cielo usa la primera dirección verificada que responda. Elige una para conectarte solo por esa red."));
  for (const d of [item,other]) {
    row(d.network,routeLabel(d),d.host,()=>chooseItem(d,true,true)).id="only-"+d.network;
  }
  const test=btn(tr("Probar ambas direcciones"),async ()=>{
    test.disabled=true;
    const start=performance.now();
    await Promise.all([item,other].map(async d=>{
      const detail=$("only-"+d.network).querySelector(".sub")!;
      detail.textContent=d.host+" · …";
      const ok=await routeAvailable(d);
      detail.textContent=d.host+" · "+(ok ? Math.round(performance.now()-start)+" ms" : tr("Sin respuesta verificada"));
    }));
    test.disabled=false;
  },"secondary");
  test.id="testRoutes";
  section.append(test);
  row("switch",tr("Separar direcciones"),tr("Conservar ambos accesos y sus calibraciones"),()=>{
    const current=savedList(), a=current.find(d=>sameEndpoint(d,item)), b=a && partner(a,current);
    if (a && b && sameEndpoint(b,other)) {
      delete a.peer;
      delete b.peer;
      save("library",current);
      updateLibrary();
    }
    showLibrary();
  }).id="unlinkAddress";
}
function savedAddress(host: string) {
  return savedList().find(d => d.network === net && addressKey(d.host) === addressKey(host));
}
function matchingItem(host: string) {
  const item = savedAddress(host);
  return auto() || item?.provider === "auto" || item?.provider === mode ? item : undefined;
}
function saveItem(host: string, resolved: ProviderChoice, user: string, name?: string, unlock?: boolean) {
  const old = matchingItem(host);
  const item: SavedDevice = {host, network:net, provider:resolved, mode, os:targetOS, user:resolved === "jet" ? "" : user,
    name:(name ?? old?.name ?? "").trim().slice(0,48), unlock:unlock ?? old?.unlock ?? false};
  const list = savedList().filter(d => !(net === d.network && addressKey(d.host) === addressKey(host)));
  item.layout=activeLayout();
  const peer=old && partner(old,list);
  if (peer && peer.provider===resolved) {
    item.peer=old?.peer;
    peer.name=item.name;
    peer.os=item.os;
    peer.layout=item.layout;
  }
  save("library",[item,...list]);
  updateLibrary();
}
function updateLibrary() {
  const all = savedList(), list=devices(all), count = list.length;
  // A single saved device is already in the address field. With several,
  // offer the two most recently saved or used profiles as direct actions.
  $("recent").hidden = count < 2;
  if (count >= 2) {
    $("recentList").replaceChildren(...list.slice(0,2).map(item => {
      const title = item.name || item.host;
      const detail = [savedModel(item), titles[item.os], partner(item,all) ? "LAN + Tailscale" : routeLabel(item)].join(" · ");
      const button = btn("", () => chooseItem(item, true));
      button.append(el("b", title), el("small", detail));
      button.title = item.host + " · " + detail;
      button.setAttribute("aria-label", tr("Conectar a {0}", title) + " · " + detail);
      return button;
    }));
  }

  $("library").textContent = count ? tr("Mis KVM · {0}", count) : tr("Mis KVM");
  const host = $("host").value.trim(), secure = !/^http:\/\//i.test(host);
  const available = verified?.biometric && secure, item = matchingItem(host);
  $("savedHint").hidden = !item;
  $("savedHint").textContent = item ? [item.name || tr("Mis KVM"), savedModel(item),
    partner(item,all) && !networkChosen && !modelChosen && !manualSignIn ? "LAN + Tailscale" : "",
    item.unlock && canUnlock() ? tr("Biometría") : ""].filter(Boolean).join(" · ") : "";
  $("rememberLine").hidden = !available;
  if (!available) $("remember").checked = false;
  $("pass").placeholder = jet() ? tr("Contraseña local, si la usas") : tr("Contraseña");
  $("rememberText").textContent = item?.unlock && item.user === (jet() ? "" : currentUser)
    ? tr("Actualizar la clave con biometría") : tr("Guardar contraseña con biometría");
}
function chooseItem(item: SavedDevice, connect: boolean, only=false) {
  if (busy || online || verified) return;
  dismiss();
  changeNet(item.network, item.host, item);
  manualSignIn = !connect;
  networkChosen=only || !connect;
  updateLibrary();
  if (connect) $("connect").requestSubmit();
  else $("host").focus();
}
async function removeItem(item: SavedDevice) {
  if (busy || online || !await ask(tr("Olvidar equipo"),
      tr("Cielo borrará este acceso, sus perfiles de ratón, el EDID anterior, la huella del certificado y las contraseñas guardadas para esta dirección. Tendrás que volver a verificar los demás accesos a la misma dirección."),
      tr("Olvidar"),item.host)) return;
  busy = true;
  try {
    await request("forget",{provider:item.provider,host:item.host});
    const same = (d: {host: string}) => addressKey(item.host) === addressKey(d.host);
    const remaining = savedList().filter(d=> !(d.network===item.network && same(d)));
    const peer=partner(item,remaining);
    if (peer) delete peer.peer;
    remaining.forEach(d=>{if (same(d)) d.unlock=false;});
    save("library", remaining);
    for (const [key,profile] of Object.entries(profiles)) {
      if (!same(profile) || !key.endsWith(item.network)) continue;
      delete profiles[key];
      localStorage.removeItem("os."+key);
      const next = remaining.find(d=>savedKey(d)===key);
      if (next) {
        profiles[key] = {host:next.host,user:next.user};
        save("os."+key,next.os);
      }
    }
    save("profiles",profiles);
    for (const type of ["gl","jet"]) localStorage.removeItem("edid."+type+"."+addressKey(item.host));
    const prefix = "pointer."+item.provider+"."+addressKey(item.host)+"@";
    Object.keys(localStorage).filter(key=>key.startsWith(prefix)).forEach(key=>localStorage.removeItem(key));
    localStorage.removeItem(CieloTuning.storageKey(item));
    TestAssistant.forget(item);
    pointerCache=null;
    changeNet(net);
    showLibrary();
  } finally { busy=false; }
}
function editItem(item: SavedDevice) {
  sheet(tr("Editar acceso"),"item");
  p(item.host + " · " + savedModel(item) + " · " + (item.network === "lan" ? tr("Red local") : "Tailscale"));
  const name = inputBox(tr("Nombre del equipo"),48);
  name.value = item.name;
  const os = choices(Object.entries(titles).map(([value,title])=>[title,value]),item.os,tr("Sistema de destino"));
  section.append(btn(tr("Guardar cambios"),()=>{
    const list = savedList();
    const current = list.find(d=>d.host===item.host && d.network===item.network);
    if (!current) return;
    current.name = name.value.trim();
    if (current.os!==os.value) delete current.layout;
    current.os = os.value;
    const other=partner(current,list);
    if (other) { other.name=current.name; other.os=current.os; other.layout=current.layout; }
    save("library",list);
    for (const entry of [current,other]) {
      if (!entry) continue;
      if (profiles[savedKey(entry)]?.host===entry.host) save("os."+savedKey(entry),entry.os);
      if (net===entry.network && addressKey($("host").value)===addressKey(entry.host)) {
        draftLayout=entry.layout;
        selectOS(entry.os,false);
      }
    }
    updateLibrary();
    showLibrary();
  },"primary"));
  addressRows(item);
  row("monitor",tr("Abrir en el formulario"),tr("Editar la dirección o escribir otra clave"),()=>chooseItem(item,false));
  if (!desktopClient) androidShortcutRow(item);
  row("lock",item.peer?tr("Olvidar esta dirección"):tr("Olvidar equipo"),item.peer?item.host:tr("Borrar acceso y datos de conexión"),()=>removeItem(item)).id="forget";
}
function showLibrary() {
  sheet(tr("Mis KVM"),"library");
  const items=savedList(), host=$("host").value.trim();
  if (!items.length) p(tr("Al conectarte, Cielo guarda en este dispositivo la dirección, la red y el sistema del equipo remoto."));
  if (host && !savedAddress(host)) {
    heading(tr("Añadir este equipo"));
    p(host);
    const name=inputBox(tr("Nombre del equipo"),48);
    section.append(btn(tr("Guardar dirección"),()=>{
      if (/[\s@?#\\]/.test(host) || host.length>255 || !/^(?:https?:\/\/)?(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?\/?$/i.test(host))
        throw Error(tr("Usa solo la IP o el nombre del KVM y su puerto."));
      saveItem(host,mode,currentUser,name.value,false);
      showLibrary();
    },"secondary"));
  }
  if (items.length) heading(tr("Toca un equipo para conectar"));
  for (const item of devices(items)) {
    const line=el("div",null,"savedRow");
    const detail=[item.name && !item.peer ? item.host : "",savedModel(item),partner(item,items) ? "LAN + Tailscale" : item.network === "lan" ? tr("Local") : "Tailscale",
      titles[item.os],item.unlock && canUnlock() ? tr("Biometría") : ""].filter(Boolean).join(" · ");
    const open=row("monitor",item.name||item.host,detail,()=>chooseItem(item,true));
    const edit=btn("•••",()=>editItem(item),"round");
    edit.setAttribute("aria-label",tr("Editar {0}", item.name||item.host));
    line.append(open,edit);
    section.append(line);
  }
  if (items.length) row("plus",tr("Nuevo equipo"),tr("Escribir otra dirección"),()=>{
    dismiss();
    changeNet("lan", "");
    $("host").dispatchEvent(new Event("input"));
    $("host").focus();
  });
}
