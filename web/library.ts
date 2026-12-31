"use strict";
// Public connection preferences only. Secrets and trust decisions belong to the native client.
interface SavedDevice {host: string; network: NetworkName; provider: ProviderChoice; mode: ProviderChoice; os: string; user: string; name: string; unlock?: boolean}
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
function savedAddress(host: string) {
  return savedList().find(d => d.network === net && addressKey(d.host) === addressKey(host));
}
function matchingItem(host: string) {
  const item = savedAddress(host);
  return auto() || item?.provider === "auto" || item?.provider === mode ? item : undefined;
}
function saveItem(host: string, resolved: ProviderChoice, user: string, name?: string, unlock?: boolean) {
  const old = matchingItem(host);
  const item = {host, network:net, provider:resolved, mode, os:targetOS, user:resolved === "jet" ? "" : user,
    name:(name ?? old?.name ?? "").trim().slice(0,48), unlock:unlock ?? old?.unlock ?? false};
  const list = savedList().filter(d => !(net === d.network && addressKey(d.host) === addressKey(host)));
  save("library",[item,...list]);
  updateLibrary();
}
function updateLibrary() {
  const list = savedList(), count = list.length;
  // A single saved device is already in the address field. With several,
  // offer the two most recently saved or used profiles as direct actions.
  $("recent").hidden = count < 2;
  if (count >= 2) {
    $("recentList").replaceChildren(...list.slice(0,2).map(item => {
      const title = item.name || item.host;
      const detail = [savedModel(item), titles[item.os], item.network === "tail" ? "Tailscale" : "LAN"].join(" · ");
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
    item.unlock && canUnlock() ? tr("Biometría") : ""].filter(Boolean).join(" · ") : "";
  $("rememberLine").hidden = !available;
  if (!available) $("remember").checked = false;
  $("pass").placeholder = jet() ? tr("Contraseña local, si la usas") : tr("Contraseña");
  $("rememberText").textContent = item?.unlock && item.user === (jet() ? "" : currentUser)
    ? tr("Actualizar la clave con biometría") : tr("Guardar contraseña con biometría");
}
function chooseItem(item: SavedDevice, connect: boolean) {
  if (busy || online || verified) return;
  dismiss();
  changeNet(item.network, item.host, item);
  manualSignIn = !connect;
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
    current.os = os.value;
    save("library",list);
    if (profiles[savedKey(current)]?.host === current.host) save("os."+savedKey(current),current.os);
    if (net === current.network && $("host").value.trim() === current.host) selectOS(current.os,false);
    updateLibrary();
    showLibrary();
  },"primary"));
  row("monitor",tr("Abrir en el formulario"),tr("Editar la dirección o escribir otra clave"),()=>chooseItem(item,false));
  if (!desktopClient) androidShortcutRow(item);
  row("lock",tr("Olvidar equipo"),tr("Borrar acceso y datos de conexión"),()=>removeItem(item)).id="forget";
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
  for (const item of items) {
    const line=el("div",null,"savedRow");
    const detail=[item.name ? item.host : "",savedModel(item),item.network === "lan" ? tr("Local") : "Tailscale",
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
