"use strict";
// Only index public control labels. Opening panels to discover their contents
// could query a KVM, start OCR or expose personal names and device addresses.
const CieloSearch = (() => {
  type MenuRoot = "settings" | "tools";
  type Navigate = () => unknown;
  interface Destination {
    title: string;
    path: string;
    glyph: string;
    navigate: Navigate;
    // true locates by translated title, a selector locates a named control.
    anchor: string | true | null;
    label: string;
    aliases: string;
    parents: string;
  }

  function normalize(text: string) {
    return text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu,"")
      .replace(/ß/g,"ss").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  }

  function destinations(source: MenuRoot) {
    const list: Destination[] = [], more = tr("Más"), prefs = tr("Ajustes");
    const controls = tr("Controles y ancho de banda"), display = tr("Vídeo y pantalla");
    const keyboard = tr("Teclado"), mouse = tr("Ratón"), usb = tr("USB virtual");
    const camera = tr("Cámara y calidad"), privacy = tr("Privacidad y datos");
    const keys = tr("Teclas y atajos"), jiggle = tr("Movimiento programado");
    const root = source === "tools" ? more : prefs;
    // A result opens a panel. For a toggle, command or destructive action,
    // locate the control in that panel without invoking its handler.
    function group(path: string[], open: Navigate, glyph: string) {
      return (title: string, words="", anchor: Destination["anchor"]=null, navigate=open) => {
        list.push({title, path:path.join(" › "), glyph, navigate, anchor,
          label:normalize(title), aliases:normalize(words), parents:normalize(path.join(" "))});
      };
    }
    const tools = group([more],toolbox,"extra");
    const settingsItem = group([prefs],settings,"sliders");
    const openRoot = source === "tools" ? toolbox : settings;
    const shared = group([root],openRoot,"sliders");
    const advanced = tr("Configuración avanzada");
    const device = group([root,advanced],openRoot,"sliders");
    settingsItem(tr("Ajustes básicos"),"basic settings simple","#basicSettings");
    shared(advanced,"advanced settings expert","#advancedToggle");
    tools(tr("Escribir texto"),"type text paste clipboard pegar portapapeles einfügen coller keymap",null,textPanel);
    tools(tr("Copiar texto de una zona"),"OCR local copy screen clipboard Bereich zone", "#localOcrTool");
    tools(keys,"keyboard shortcuts navegación navigation F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 esc caps lock print screen",null,extendedKeys);
    if (DeviceSupport.check("input.relative")) tools(tr("Ratón relativo"),"relative mouse BIOS trackpad",true);
    shared(display,"video display screen hdmi monitor quality calidad qualität qualité " + tr("Ancho de banda y pantalla"),null,videoPanel);
    shared(controls,"controls bandwidth input " + mouse + " " + keyboard,null,CieloTuning.panel);
    tools(tr("Encendido"),demo ? "power" : "power Wake on LAN WOL " +
      (DeviceSupport.check("power.atx") ? "ATX reset " : "") +
      (DeviceSupport.check("power.dc") ? "DC " : "") + (DeviceSupport.check("power.fingerbot") ? "Fingerbot" : ""),null,powerPanel);
    shared(usb,"USB ISO IMG disk image CD DVD mount storage media upload files drive disco montar archivo",
      null,demo ? Practice.disk : DeviceSupport.driver().storage);
    device(tr("Configuración USB"),"USB peripherals " + tr("Periféricos USB"),null,DeviceSupport.driver().peripherals);
    tools(tr("Captura y grabación"),"capture screen screenshot recording clip PNG WebM video",null,capturePanel);
    tools(tr("Secuencias de teclas"),"macro key sequences automation automatización séquence automatisierung",null,macroPanel);
    if (DeviceSupport.check("display.ocr")) tools(tr("Leer texto de la pantalla"),"OCR read screen",true);
    if (!demo && DeviceSupport.check("usb.resetHid")) device(tr("Reiniciar teclado y ratón"),"reset HID keyboard mouse",true);
    if (!demo && DeviceSupport.availableAgent()) device(tr("Agentes y API"),"MCP API AI IA agent token",null,Journey.agents);
    if (demo) shared(tr("Reto del puntero"),"pointer challenge",true);
    else {
      shared(tr("Resolver el problema"),"troubleshoot health report reconnect " + tr("Informe sin identificadores"),null,Journey.health);
      device(tr("Diagnóstico"),"diagnostics WebRTC network statistics audio",null,DeviceSupport.driver().diagnostics);
    }
    tools(tr("Compatibilidad"),"compatibility hardware GLKVM Comet JetKVM",null,compatibility);
    tools(tr("Consola local"),"local console firmware network security admin red seguridad réseau sécurité netzwerk sicherheit", "#consoleTool");

    if (desktopClient || deviceFeatures().multiSession === true)
      settingsItem(tr("Otra sesión"),"new window multi session", "#newSession");
    settingsItem(tr("Asistente de pruebas"),"testing assistant reports checklist",null,TestAssistant.show);
    settingsItem(privacy,"privacy data",null,Journey.privacy);
    settingsItem(tr("Actualizaciones de Cielo"),"app updates version actualizar actualización mise à jour aktualisieren Google Play APK ZIP",null,AppUpdates.show);
    const priv = group([prefs,privacy],Journey.privacy,"shield");
    priv(tr("Exportar preferencias"),"backup preferences JSON " + tr("Copia de preferencias"),"#backup");
    priv(tr("Política de privacidad"),"privacy policy",true);
    if (!desktopClient && !demo && profiles[profileKey()]?.host && matchingItem(profiles[profileKey()].host)?.unlock)
      priv(tr("Borrar contraseña guardada"),"password fingerprint biometric biometria huella",true);
    settingsItem(tr("Reajustar pantalla"),"refit display zoom fit" + (samsung ? " DeX" : ""), "#refreshDisplay");
    if (!demo) settingsItem(tr("Alinear el ratón"),"mouse cursor pointer calibration offset calibrar escala calibración desfase kalibrierung décalage",null,pointerPanel);
    settingsItem(tr("Idioma de la interfaz"),"language locale idioma " + Object.values(CieloI18n.names).join(" "),null,languagePicker);
    settingsItem(tr("Equipo que controlas"),"remote computer target OS macOS Windows Linux Android iPad BIOS", ".targets");
    settingsItem(tr("Teclado remoto"),"keyboard layout distribution distribución de teclado disposition clavier tastaturbelegung",null,showLayoutPicker);
    settingsItem(tr("Atajos de {0}",osName()),"edit shortcuts reorder favorites " + tr("Editar barra de atajos"),null,editShortcuts);
    if (android) settingsItem(tr("Conectar un Android"),"Android HDMI USB",null,androidHelp);
    if (spen()) settingsItem(tr("Clic derecho con el S Pen"),"S Pen SPen stylus right click",true);
    if (!desktopClient) {
      settingsItem(opts.pad ? tr("Usar la pantalla como trackpad") : tr("Toque directo"),"trackpad touch tactile finger",true);
      settingsItem(spen() ? tr("Gestos y S Pen") : tr("Gestos y ratón"),"gestures zoom drag click",null,gestures);
    }
    if (!demo && !jet() && DeviceSupport.check("video.reconnect")) device(tr("Reiniciar vídeo y audio"),"restart video audio",true);
    if (DeviceSupport.media("mic") || DeviceSupport.media("speaker"))
      settingsItem(tr("Sonido y micrófono"),"bluetooth headset headphones speaker microphone sound audio auriculares altavoz micro casque Kopfhörer " + tr("Reparar audio"),null,()=>AudioDevices.panel());
    if (DeviceSupport.media("camera")) {
      settingsItem(camera,"camera quality webcam video HD " + tr("Videoconferencia"),null,cameraSettings);
      const lens = group([prefs,camera],cameraSettings,"camera");
      lens(tr("Vista previa de tu cámara"),"camera preview webcam",true);
      lens(tr("Girar imagen 90°"),"rotate camera orientation",true);
      if (!desktopClient) {
        lens(tr("Frontal"),"front camera selfie",'[data-side="user"]');
        lens(tr("Trasera"),"rear back camera",'[data-side="environment"]');
      }
    }

    const pointer = group([root,controls,mouse],CieloTuning.panel,"mouse");
    pointer(jiggle,"mouse jiggle jiggler wiggle schedule timetable hours días hora horario programar maus zeitplan horaires souris " + tr("Días de inicio"),null,CieloTuning.schedulePanel);
    group([root,controls,jiggle],CieloTuning.schedulePanel,"mouse")(tr("Intervalo de inactividad"),"idle interval", "#jiggleInterval");
    pointer(tr("Mostrar cursor local"),"show local cursor pointer", "#localCursor");
    pointer(tr("Botón principal derecho"),"right click primary button left handed", "#primaryClick");
    pointer(tr("Velocidad de desplazamiento"),"scroll speed rate wheel rueda mausrad molette", "#scrollSpeed");
    pointer(tr("Dirección de desplazamiento"),"scroll direction invert reverse horizontal vertical", "#scrollDirection");
    const typing = group([root,controls,keyboard],CieloTuning.panel,"keyboard");
    typing(tr("Soltar teclas al instante"),"bad link mode repeat release keys", "#fastKeys");
    group([root,controls,keyboard],LiveKeyboard.settings,"liveKeyboard")(tr("Traducción de teclado en directo"),"live translation live keyboard direct directo übersetzung traduction");
    typing(tr("Teclado virtual"),"virtual keyboard on screen",true);
    if (targetOS === "mac") typing(tr("Intercambiar ⌘ y Ctrl"),"swap command ctrl control cmd",true);
    group([keyboard],openSpecialCharacters,"keyboard")(tr("Caracteres"),"caracteres especiales special characters symbols at sign arroba símbolos sonderzeichen symboles caractères spéciaux");
    group([more,keys],shortcutBuilder,"keyboard")(tr("Crear combinación"),"new custom shortcut " + tr("Detectar teclas"));

    const video = group([root,display],videoPanel,"monitor");
    video(tr("Giro de la imagen local"),"video rotation orientation degrees", "#localRotation");
    if (demo) video(tr("Tasa de bits"),"bitrate bandwidth", "#demoRate");
    else {
      if (DeviceSupport.check("video.quality") || (DeviceSupport.check("video.bitrate") && DeviceSupport.check("video.fps")))
        video(tr("Modo de transmisión"),"adaptive streaming quality jitter " + Object.values(CieloStreaming.labels()).join(" "), "#streamMode");
      const displayOptions = group([root,display,advanced],videoPanel,"monitor");
      device(tr("Ajustes avanzados de vídeo"),"advanced video settings",null,advancedVideo);
      const receiver = call?.peers?.video?.pc?.getReceivers?.().find((r: RTCRtpReceiver)=>r.track?.kind==="video");
      if (receiver && "jitterBufferTarget" in receiver)
        displayOptions(tr("Latencia de reproducción"),"latency buffer smooth jitter", "#playout");
      if (DeviceSupport.check("edid.edit")) {
        const edid = tr("EDID del monitor");
        displayOptions(edid,"HDMI EDID eidid monitor resolution resolución auflösung résolution",null,edidPanel);
        const presets = group([root,display,advanced,edid],edidPanel,"monitor");
        presets(tr("Ajustar a mi pantalla"),"match display resolution ultrawide HiDPI Mac ultrapanorámica resolución auflösung résolution " + tr("Perfiles de Cielo"), "#edidChoices");
        presets(tr("Perfil personalizado"),"custom hexadecimal import .bin", "#edidHex");
      }
      if (DeviceSupport.check("display.rotation")) displayOptions(tr("Girar pantalla 180°"),"rotate jetkvm screen",true);
      if (DeviceSupport.check("video.quality")) video(tr("Calidad de imagen"),"quality factor bitrate bandwidth",true);
      if (DeviceSupport.check("video.codec")) displayOptions(tr("Códec remoto"),"codec H264 H265",true);
      if (DeviceSupport.check("display.brightness")) displayOptions(tr("Brillo"),"brightness backlight",true);
      if (DeviceSupport.check("display.idle")) displayOptions(tr("Monitor virtual en reposo"),"virtual display idle",true);
      if (DeviceSupport.check("display.sleep")) displayOptions(tr("Tiempo de reposo"),"sleep timeout",true);
      if (DeviceSupport.check("video.fec")) displayOptions(tr("Paquetes FEC"),"FEC packets forward error correction", "#fecLevel");
      if (DeviceSupport.check("video.bitrate")) video(tr("Tasa de bits"),"bitrate bandwidth H264 kbps mbps", "#glBandwidth");
      if (DeviceSupport.check("video.fps")) video(tr("Fotogramas por segundo"),"fps frame rate", "#glFPS");
      if (DeviceSupport.privacyControl()) video(tr("Privacidad HDMI"),"HDMI screen privacy hide monitor",true);
      if (DeviceSupport.check("video.restart")) displayOptions(tr("Reiniciar transmisión"),"restart stream",true);
      const ports = group([root,advanced,tr("Configuración USB")],DeviceSupport.driver().peripherals,"usb");
      if (DeviceSupport.check("usb.reset")) ports(jet() ? tr("Reconectar USB") : tr("Reiniciar USB"),"USB reset reconnect",true);
      if (DeviceSupport.check("usb.microphone") && typeof (jet() ? jetUSB?.microphone : otg.enable_mic)==="boolean") ports(tr("Micrófono"),"microphone mic audio",true);
      if (DeviceSupport.check("usb.camera") && typeof (jet() ? jetUSB?.camera : otg.enable_camera)==="boolean") ports(tr("Cámara"),"webcam camera",true);
      if (DeviceSupport.check("usb.audio") && typeof jetUSB?.audio==="boolean") ports(tr("Audio"),"sound speaker",true);
      if ((!jet() || jetUSB?.mass_storage !== false) && (DeviceSupport.check("media.download") || DeviceSupport.check("media.direct")))
        group([root,usb],DeviceSupport.driver().storage,"usb")(tr("Imagen desde URL"),"remote ISO download descargar télécharger herunterladen http",true);
    }
    return list;
  }

  function matches(entries: readonly Destination[], query: string): Destination[] {
    const phrase = normalize(query);
    if (!phrase) return entries.filter(e=>e.navigate === openSpecialCharacters);
    const words = phrase.split(" ");
    // Forward a language, country or layout search to the layout browser.
    // Opening a result never sets the layout, even on an exact match.
    const generic = new Set(normalize(tr("Teclado remoto") + " keyboard layout remote").split(" "));
    const specific = words.filter(word=>!generic.has(word)).join(" ");
    const queryForLayouts = specific===phrase ? query : specific;
    // A short tool name like OCR should not match the middle of "Democratic".
    const fragments = specific.split(" ");
    const layout = specific.length > 1 && KeyboardCatalog.find(queryForLayouts,"").find(entry=>
      fragments.every(part=>(" "+entry.terms).includes(" "+part)));
    function score(item: Destination) {
      if (item.label === phrase) return 0;
      if (layout && item.navigate === showLayoutPicker) return 2;
      if (item.label.startsWith(phrase)) return 1;
      if (item.label.includes(phrase)) return 2;
      if (words.every(w=>item.label.includes(w))) return 3;
      if (item.aliases.includes(phrase)) return 4;
      if (words.every(w=>item.label.includes(w) || item.aliases.includes(w))) return 5;
      if (words.every(w=>item.parents.includes(w) || item.label.includes(w) || item.aliases.includes(w))) return 6;
      return Infinity;
    }
    return entries.map(item=>({item,rank:score(item)})).filter(m=>isFinite(m.rank))
      .sort((a,b)=>a.rank-b.rank).map(({item})=>{
        if (!layout || item.navigate !== showLayoutPicker) return item;
        return {...item, title:item.title+" · "+layout.name, navigate:()=>showLayoutPicker(queryForLayouts)};
      });
  }

  function titleHeight(panel: HTMLElement) {
    return panel.querySelector<HTMLElement>(".sheetTitle")?.offsetHeight ?? 0;
  }

  function advancedVideo() {
    return open({navigate:videoPanel, anchor:"#advancedToggle", title:tr("Ajustes avanzados de vídeo")});
  }

  async function open(item: Pick<Destination, "navigate" | "anchor" | "title">) {
    const pending = item.navigate();
    // A late device response must never steal focus from another panel.
    const current = currentPanel();
    await pending;
    if (!current() || !item.anchor) return;
    let target: Element | null;
    if (item.anchor === true) {
      // Match only a control's plain title, never a user value or HTML.
      const label = Array.from(section.querySelectorAll(".item > .grow, h3, select[aria-label]"))
        .find(n=>(n.getAttribute("aria-label") || n.firstChild?.nodeValue) === item.title);
      target = label?.closest(".item") ?? label ?? null;
    } else target = section.querySelector(item.anchor);
    if (!target) return;
    const disclosure = target.closest("details.advancedSettings");
    if (disclosure instanceof HTMLDetailsElement) disclosure.open = true;
    const box = target.closest("label") || target;
    const panel = $("sheet");
    const header = titleHeight(panel) + (section.querySelector<HTMLElement>(".menuSearch")?.offsetHeight || 0);
    const bounds = box.getBoundingClientRect();
    const delta = bounds.top-panel.getBoundingClientRect().top;
    // Leave room below a section heading for the controls it reveals.
    const gap = box.matches("summary, h3#basicSettings") ? 6 : Math.max(6, (panel.clientHeight-header-bounds.height)/2);
    panel.scrollTop += delta - header - gap;
    box.classList.add("menuLocated");
    setTimeout(()=>box.classList.remove("menuLocated"),2500);
  }

  function attach(source: MenuRoot) {
    const panel = $("sheet"), top = el("div",null,"menuSearch");
    const field = el("div",null,"menuSearchField"), input = el("input");
    field.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6.75"/><path d="m15 15 6 6"/></svg>';
    Object.assign(input,{id:"menuSearch",type:"search",placeholder:tr("Buscar herramientas y ajustes"),
      spellcheck:false,autocomplete:"off",autocapitalize:"none",maxLength:96,enterKeyHint:"search"});
    input.setAttribute("autocorrect","off");
    input.setAttribute("aria-label",input.placeholder);
    input.setAttribute("role","combobox");
    input.setAttribute("aria-autocomplete","list");
    input.setAttribute("aria-controls","menuMatches");
    input.setAttribute("aria-expanded","false");
    const clear = btn("",()=>{ input.value=""; search(); input.focus(); },"","x");
    clear.hidden = true;
    clear.setAttribute("aria-label",tr("Borrar búsqueda"));
    field.append(input,clear);
    top.append(field);
    top.style.top = titleHeight(panel)+"px";
    const matchesBox = el("div",null,"menuMatches"), menu = el("div",null,"menuOptions");
    matchesBox.id = "menuMatches";
    matchesBox.hidden = true;
    matchesBox.setAttribute("role","listbox");
    matchesBox.setAttribute("aria-label",tr("Resultados de búsqueda"));
    menu.append(...section.children);
    section.replaceChildren(top,matchesBox,menu);
    menu.style.setProperty("--menuInset",(top.offsetHeight + titleHeight(panel) + 4)+"px");

    let current = -1, buttons: HTMLButtonElement[] = [];
    function select(index: number) {
      buttons[current]?.setAttribute("aria-selected","false");
      current = index;
      const button = buttons[index];
      if (!button) return input.removeAttribute("aria-activedescendant");
      input.setAttribute("aria-activedescendant",button.id);
      button.setAttribute("aria-selected","true");
      const rect = button.getBoundingClientRect(), pane = panel.getBoundingClientRect();
      const y = top.getBoundingClientRect().bottom;
      if (rect.top < y) panel.scrollTop += rect.top - y;
      else if (rect.bottom > pane.bottom) panel.scrollTop += rect.bottom - pane.bottom;
    }
    function search() {
      const query = input.value.trim();
      if (query && !menu.hidden) {
        // Preserve the field's position as the result count changes on mobile.
        matchesBox.style.minHeight = Math.max(0,panel.clientHeight-top.offsetHeight-
          titleHeight(panel)-23)+"px";
      }
      clear.hidden = !input.value;
      menu.hidden = !!query;
      matchesBox.hidden = !query;
      matchesBox.replaceChildren();
      input.setAttribute("aria-expanded", String(!!query));
      panel.scrollTop = 0;
      buttons = [];
      select(-1);
      if (!query) return;
      const entries = destinations(source);
      buttons = matches(entries,query).map((item,i)=>{
        const result = btn("",()=>open(item),"item",item.glyph);
        result.id = "menuMatch"+i;
        result.setAttribute("role","option");
        result.setAttribute("aria-selected","false");
        result.tabIndex = -1;
        const info = el("div",item.title,"grow");
        info.append(el("div",item.path,"sub"));
        result.append(info);
        result.insertAdjacentHTML("beforeend",icon("chevron"));
        return result;
      });
      if (!buttons.length) {
        const empty = el("div",null,"menuEmpty");
        empty.setAttribute("role","status");
        empty.append(el("b",tr("No hay coincidencias")),el("p",tr("Prueba otra palabra o borra la búsqueda para volver al menú.")));
        matchesBox.append(empty);
      } else {
        matchesBox.append(...buttons);
        select(0);
      }
    }
    input.oninput = search;
    input.onkeydown = e=>{
      if (e.isComposing || !input.value) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        clear.click();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!e.repeat) buttons[current]?.click();
      } else if (buttons.length && ["ArrowUp","ArrowDown"].includes(e.key)) {
        e.preventDefault();
        select((current + (e.key==="ArrowUp" ? -1 : 1) + buttons.length)%buttons.length);
      }
    };
  }
  return {attach,advancedVideo};
})();
