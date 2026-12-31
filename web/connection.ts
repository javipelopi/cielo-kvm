"use strict";
// Only submit a password to the endpoint the native bridge has verified.
// The verification state is valid for one connection attempt and its sign-in retries.
interface VerifiedDevice {host: string; provider: Provider; biometric: boolean}
let verified: VerifiedDevice | null = null, networkChosen = false, manualSignIn = false, modelChosen = false;
let allowHandoff=false;
const modelName = (value: string) => value === "gl" ? "Comet" : value === "jet" ? "JetKVM" : tr("Auto");
const networkName = () => net === "tail" ? "Tailscale" : tr("Red local");
function inferNetwork(host: string): NetworkName {
  const address = addressKey(host).replace(/^http:\/\//,"").replace(/:\d+$/, "");
  const known = savedList().find(item => addressKey(item.host) === addressKey(host));
  if (known) return known.network;
  return /^(?:100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|.+\.ts\.net\.?)$/.test(address) ? "tail" : "lan";
}
function changeNet(network: NetworkName, draft?: string, selection?: SavedDevice) {
  net = network;
  networkChosen = modelChosen = manualSignIn = pickedOS = false;
  const preferred = get("lastProvider." + net, provider);
  const candidates = [preferred, ...providers].filter(p => providers.includes(p));
  provider = candidates.find(p => profiles[savedKey({provider:p,network})]) || candidates[0];
  $("host").value = draft ?? profiles[profileKey()]?.host ?? "";
  mode = "auto";
  const item = selection || matchingItem($("host").value);
  if (item && item.provider !== "auto" && providers.includes(item.provider)) provider = item.provider;
  if (item && item.mode !== "auto" && providers.includes(item.mode)) mode = item.mode;
  currentUser = item?.user || "admin";
  draftLayout=item?.layout;
  selectOS(item?.os || get("os." + profileKey(), get("os", "mac")), false);
  $("options").open = false;
  refreshConnection();
}
function refreshConnection() {
  $("pass").value = "";
  $("pass").type = "password";
  $("addressStep").hidden = !!verified;
  $("authStep").hidden = !verified;
  $("editUser").hidden = jet();
  $("authHost").textContent = verified?.host || "";
  homeLabels();
  updateTransport();
}
function editConnection() {
  if (busy || online || !verified) return;
  post("disconnect");
  verified = null;
  refreshConnection();
  $("host").focus();
}
function homeLabels() {
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-net],[data-provider]")) {
    const selected = b.dataset.net === net || b.dataset.provider === mode;
    b.classList.toggle("chosen", selected);
    b.setAttribute("aria-pressed", String(selected));
  }
  $("family").textContent = !verified && auto() ? "Comet · JetKVM" : modelName(provider).toUpperCase();
  $("host").placeholder = net === "tail" ? tr("100.x.x.x o nombre MagicDNS") : tr("IP, nombre local o MagicDNS");
  $("summary").textContent = modelName(mode) + " · " + networkName();
  $("modelHint").textContent = tr("Si Auto no reconoce el modelo, elige Comet o JetKVM.");
  $("identified").textContent = modelName(provider) + " · " + networkName();
  $("showPass").setAttribute("aria-label", $("pass").type === "password" ? tr("Ver contraseña") : tr("Ocultar contraseña"));
  $("editUser").textContent = currentUser + " ▾";
  $("editUser").title = tr("Usuario local");
  setConnectionStatus(verified ? tr("Iniciar sesión") : tr("Conectar"));
}
function updateTransport(keepSelection = false) {
  const http = /^http:\/\//i.test($("host").value.trim());
  $("transport").textContent = deviceFeatures().httpsOnly ? tr("Esta versión requiere HTTPS.") : http ? tr("HTTP sin cifrar · solo JetKVM") :
    !verified && auto() ? tr("HTTPS · Detección al conectar") : !verified && jet() ? tr("HTTPS por defecto · usa http:// si es necesario") : tr("Conexión directa por HTTPS");
  $("transport").classList.toggle("warn", http);
  if (!keepSelection) $("remember").checked = false;
  updateLibrary();
  $("connectMsg").hidden = true;
  $("troubleshoot").hidden = true;
  $("firstRun").hidden = !!verified || savedList().length > 0;
}
function updateDraft() {
  if (busy || online || verified) return;
  const host = $("host").value.trim();
  if (!networkChosen) net = inferNetwork(host);
  if (!modelChosen) mode = "auto";
  const item = matchingItem(host);
  if (!modelChosen && item && item.mode !== "auto" && providers.includes(item.mode)) mode = item.mode;
  const saved = item?.provider;
  provider = mode !== "auto" ? mode : saved === "jet" ? "jet" : "gl";
  currentUser = item?.user || "admin";
  if (!pickedOS) {
    draftLayout=item?.layout;
    selectOS(item?.os || targetOS, false);
  }
  refreshConnection();
}
function setupConnection() {
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-net],[data-provider]")) b.onclick = () => {
    if (busy || online || verified) return;
    if (b.dataset.net) {
      const selected=matchingItem($("host").value.trim());
      const peer=selected && partner(selected,savedList());
      networkChosen = true;
      net = b.dataset.net === "tail" ? "tail" : "lan";
      if (peer && peer.network===net) $("host").value=peer.host;
    } else {
      modelChosen = true;
      mode = b.dataset.provider === "jet" ? "jet" : b.dataset.provider === "gl" ? "gl" : "auto";
    }
    updateDraft();
  };
  $("connect").addEventListener("keydown", event => {
    if (event.key === "Escape" && verified && !busy && !activeView) {
      event.preventDefault();
      editConnection();
    }
  });
  $("host").oninput = () => {
    manualSignIn = false;
    updateDraft();
  };
  $("compat").onclick = compatibility;
  $("library").onclick = () => { if (!busy && !online && !verified) showLibrary(); };
  $("editConnection").onclick = editConnection;
  $("editUser").onclick = editUser;
  $("showPass").onclick = togglePassword;
  $("connect").onsubmit = connect;
}
function editUser() {
  if (busy) return;
  sheet(tr("Usuario local"));
  p(tr("Escribe el nombre de usuario local del KVM. Suele ser admin."));
  const box = el("div", null, "field"),
    input = el("input");
  input.setAttribute("aria-label", tr("Usuario local"));
  input.value = currentUser;
  input.maxLength = 50;
  input.autocapitalize = "none";
  box.append(input);
  section.append(
    box,
    btn(
      tr("Guardar"),
      () => {
        currentUser = input.value.trim() || "admin";
        $("pass").value = "";
        $("pass").type = "password";
        $("remember").checked = false;
        homeLabels();
        updateLibrary();
        dismiss();
      },
      "primary",
    ),
  );
}
function togglePassword() {
  $("pass").type = $("pass").type === "text" ? "password" : "text";
  homeLabels();
}
function setConnectionStatus(title: string) {
  const label = $("join").firstElementChild;
  if (label) label.textContent = title;
}
async function identify(host: string): Promise<VerifiedDevice | null> {
  const allowHttp = (auto() || jet()) && /^http:\/\//i.test(host);
  if (deviceFeatures().httpsOnly && /^http:\/\//i.test(host)) throw Error(tr("Esta versión requiere HTTPS."));
  if (allowHttp && !await ask(tr("JetKVM sin HTTPS"),
    tr("HTTP no cifra tu contraseña ni las órdenes que envías. Usa la dirección de Tailscale de tu JetKVM o una red local de confianza. Comprueba la dirección antes de continuar."),
    tr("Conectar por HTTP"), host)) return null;
  setConnectionStatus(auto() ? tr("Detectando KVM…") : tr("Verificando {0}…", family()));
  const params = {host, provider:mode, allowHttp};
  const previous = savedAddress(host);
  const changed = () => Error(tr("El modelo ha cambiado. Comprueba la dirección y vuelve a conectar."));
  const modelId = (model?: ProviderChoice) => model === "gl" ? 1 : model === "jet" ? 2 : model === "auto" || !model ? 0 : -1;
  const saved = modelId(previous?.provider);
  const selected = modelId(params.provider);
  if (selected && saved && saved !== selected) throw changed();
  let check = await request("probe", params);
  const seen = modelId(check.provider);
  const resolve = (confirmed: number) =>
    CieloCore.session_provider(selected, saved, seen, confirmed, Number(allowHttp));
  const match = resolve(0);
  if (match === -1) throw changed();
  if (!match) throw Error(tr("No se reconoce este KVM. Comprueba la dirección o elige el modelo."));
  const detected: Provider = match === 1 ? "gl" : "jet";
  if (check.verify) {
    const groups = check.verify.match(/.{1,4}/g);
    if (!groups) throw Error(tr("No se pudo verificar la identidad del equipo."));
    if (!await ask(tr("Verificar equipo"),
      tr("Abre el certificado de {0} en un dispositivo de confianza y compara su huella SHA-256 con esta. Si la huella cambia, Cielo bloqueará la conexión.", check.host),
      tr("Confiar en {0}", modelName(detected)), groups.join(" "))) return null;
    check = await request("probe", { ...params, pin:check.verify });
  }
  if ((!selected && !check.provider) || resolve(modelId(check.provider)) !== match) throw changed();
  if (!check.ok) throw Error(tr("No se pudo verificar la identidad del equipo."));
  provider = detected;
  return {host, provider, biometric:canUnlock() && !allowHttp};
}
async function signIn(unlock: boolean) {
  if (!verified || verified.provider !== provider || verified.host !== $("host").value.trim())
    throw Error(tr("No se pudo verificar la identidad del equipo."));
  const {host, biometric} = verified;
  const account = jet() ? "" : currentUser;
  const remember = biometric && $("remember").checked && !!$("pass").value;
  setConnectionStatus(unlock ? tr("Confirma tu identidad…") : tr("Conectando a {0}…",modelName(provider)));
  const login: SignIn = unlock ? {user:account, usePassword:true} : {user:account,pass:$("pass").value};
  if (remember) login.savePassword = true;
  $("pass").value = "";
  let r = await request("login", login);
  const deadline = Date.now() + 90000;
  while (r.pending) {
    if (Date.now() > deadline) throw Error(tr("La autorización ha caducado."));
    setConnectionStatus(tr("Confirma en el Comet…"));
    await sleep(1750);
    r = await request("complete");
  }
  if (!r.ok) throw Error(tr("Sesión rechazada."));
  save("provider", provider);
  save("network", net);
  save("lastProvider." + net, provider);
  const key = profileKey(), previous = matchingItem(host);
  save("os." + key, targetOS);
  profiles[key] = jet() ? {host} : {host, user:account};
  save("profiles", profiles);
  verified = null;
  manualSignIn = modelChosen = networkChosen = pickedOS = false;
  $("options").open = false;
  $("remember").checked = false;
  saveItem(host,provider,account,undefined,biometric && (unlock || r.saved === true ||
    (!remember && previous?.unlock === true && previous.user === account && previous.provider === provider)));
  start(false);
  if (remember && !r.saved) toast(tr("Has iniciado sesión, pero no se ha guardado la contraseña."));
}
// Route checks run in isolated native clients. Only the selected origin
// enters identify(), which still performs the complete trust and model check.
async function routeAvailable(item: SavedDevice) {
  if (!secureAddress(item) || item.provider==="auto") return false;
  try {
    return await Promise.race([request("route",{host:item.host,provider:item.provider}),
      sleep(4000).then(()=>false)])===true;
  } catch { return false; }
}
async function chooseRoute(item: SavedDevice, other: SavedDevice) {
  setConnectionStatus(tr("Comprobando LAN y Tailscale…"));
  const winner=await Promise.any([item,other].map(async endpoint=>{
    if (await routeAvailable(endpoint)) return endpoint;
    throw Error();
  })).catch(()=>item);
  const list=savedList();
  const current=list.find(d=>sameEndpoint(d,item));
  const peer=current && partner(current,list);
  if (!current || !peer || !sameEndpoint(peer,other) || current.provider!==item.provider)
    throw Error(tr("Este KVM ya no figura en Mis KVM."));
  if (winner===other) {
    const os=targetOS, keep=pickedOS, layout=draftLayout;
    changeNet(peer.network,peer.host,peer);
    if (keep) { selectOS(os,true); draftLayout=layout; renderTarget(); }
  }
}
async function connect(e: SubmitEvent) {
  e.preventDefault();
  let host = $("host").value.trim();
  if (busy || online || activeView || !host) return;
  busy = true;
  $("troubleshoot").hidden = true;
  $("connectMsg").hidden = true;
  const fields = [...$("connect").querySelectorAll<HTMLInputElement | HTMLButtonElement>("input,button"),$("language"),$("help")];
  for (const t of fields) t.disabled = true;
  let focusModel = false;
  $("pass").type = "password";
  try {
    if (verified) {
      await signIn(false);
    } else {
      const selected=matchingItem(host);
      const peer=selected && !networkChosen && !modelChosen && !manualSignIn && partner(selected,savedList());
      allowHandoff=!!peer;
      if (selected && peer) {
        await chooseRoute(selected,peer);
        host=$("host").value.trim();
      }
      verified = await identify(host);
      if (!verified) { post("disconnect"); return; }
      const item = matchingItem(host), user = jet() ? "" : currentUser;
      const known = item?.unlock && item.provider === provider && item.user === user;
      if (verified.biometric && known && !manualSignIn &&
        (await request("credential", {action:"status",user})).saved === true) {
        await signIn(true);
      } else refreshConnection();
    }
  } catch (err) {
    if (!verified || verified.host !== host || verified.provider !== provider) {
      verified = null;
      post("disconnect");
      if (auto()) {
        $("options").open = true;
        focusModel = true;
      }
    }
    refreshConnection();
    const message = errorText(err);
    Journey.failed(message, !!verified);
    $("connectMsg").textContent = message;
    $("connectMsg").hidden = false;
  } finally {
    busy = false;
    for (const t of fields) t.disabled = false;
    homeLabels();
    if (verified) $("pass").focus();
    else if (focusModel) q("#providers .chosen")?.focus();
  }
}
