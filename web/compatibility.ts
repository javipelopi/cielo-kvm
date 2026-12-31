"use strict";
// Browsing a profile never changes the connected driver or any saved device.
function capabilityPanel() {
  const catalog=CieloCapabilities, live=online && !demo, generation=epoch, panel=panelNumber;
  const local=(labels:CapabilityText)=>catalog.text(labels,CieloI18n.language);
  const panelTitle=local(["Check features","Consultar funciones","Funktionen prüfen","Vérifier les fonctions"]);
  const summary=el("p"), content=el("div");
  content.id="capabilities";
  const session=local(["This session","Esta sesión","Diese Sitzung","Cette session"]);
  const modes:Choice[]=catalog.profiles.map(profile=>[profile.name,profile.id]);
  if (live) modes.unshift([session,"live"]);
  heading(panelTitle);
  const select=choices(modes,live?"live":catalog.profiles.find(p=>p.provider===provider)?.id || modes[0][1],panelTitle);
  select.id="capabilityModel";
  const fw=el("input",null,"toolInput");
  fw.type="text"; fw.maxLength=32; fw.autocomplete="off"; fw.spellcheck=false;
  const filter=el("input",null,"toolInput");
  filter.type="search";
  filter.placeholder=local(["Find a feature","Buscar una función","Funktion suchen","Rechercher une fonction"]);
  filter.setAttribute("aria-label",filter.placeholder);
  const refresh=btn(local(["Check again","Volver a comprobar","Erneut prüfen","Vérifier à nouveau"]),read,"secondary");
  const statuses:Record<CapabilityStatus,CapabilityText>={
    supported:["Supported","Compatible","Unterstützt","Pris en charge"],
    conditional:["Requires setup","Requiere configuración","Einrichtung erforderlich","Configuration requise"],
    unavailable:["Unavailable","No disponible","Nicht verfügbar","Indisponible"],
    unknown:["Unconfirmed","Sin confirmar","Unbestätigt","À confirmer"],
    console:["Local console","Consola local","Lokale Konsole","Console locale"],
  };
  const hints:Partial<Record<CapabilityId,CapabilityText>>={
    "video.camera":["Use WebRTC (FEC) on GL-RM10 with firmware 1.10.0 or later.","Usa WebRTC (FEC) en GL-RM10 con firmware 1.10.0 o posterior.","WebRTC (FEC) auf GL-RM10 ab Firmware 1.10.0 verwenden.","Utilisez WebRTC (FEC) sur GL-RM10 à partir du micrologiciel 1.10.0."],
    "video.privacy":["Requires HDMI passthrough.","Requiere salida HDMI de paso.","Erfordert HDMI-Durchschleifung.","Nécessite une sortie HDMI de transit."],
    "media.direct":["The server must support byte ranges.","El servidor debe admitir descargas por rangos.","Der Server muss Bytebereiche unterstützen.","Le serveur doit accepter les plages d’octets."],
    "power.atx":["Connect the ATX controller.","Conecta el controlador ATX.","ATX-Steuerung anschließen.","Branchez le contrôleur ATX."],
    "client.vault":["Android 11+, strong biometrics and verified HTTPS.","Android 11 o posterior, biometría fuerte y HTTPS verificado.","Ab Android 11 mit starker Biometrie und geprüftem HTTPS.","Android 11 ou supérieur, biométrie forte et HTTPS vérifié."],
    "display.ocr":["Requires an OCR engine.","Requiere un motor de OCR.","Erfordert eine OCR-Engine.","Nécessite un moteur OCR."],
  };
  const usb:CapabilityText=["Check USB settings.","Revisa los ajustes USB.","USB-Einstellungen prüfen.","Vérifiez les réglages USB."];
  const current=()=>generation===epoch && panel===panelNumber && activeView==="compat";
  function draw() {
    if (!current()) return;
    const profile=catalog.profiles.find(p=>p.id===select.value);
    const actual=DeviceSupport.context();
    const ctx:CapabilityContext=profile ? {model:profile.id,firmware:fw.value.trim(),release:actual.release,client:actual.client} : actual;
    const name=profile?.name || catalog.profiles.find(p=>p.id===ctx.model)?.name || family();
    summary.textContent=[name,ctx.firmware||local(["Version unknown","Versión desconocida","Version unbekannt","Version inconnue"]),
      "Cielo "+ctx.release,catalog.clients[ctx.client as keyof typeof catalog.clients] || (desktopClient?"Desktop":"Android")].join(" · ");
    content.replaceChildren();
    const query=filter.value.trim().toLowerCase();
    let group="";
    for (const f of catalog.features) {
      const title=local(f.labels);
      if (query && ![title,f.id,f.name].some(t=>t.toLowerCase().includes(query))) continue;
      const result=catalog.resolve(f.id,ctx);
      if (group!==f.group) {
        group=f.group;
        content.append(el("h3",local(capabilityGroups[f.groupId])));
      }
      const item=el("div",null,"featureNote");
      item.dataset.feature=f.id;
      const seen=ctx.facts?.[f.id], disabled=ctx.configured?.[f.id]===false;
      let label=local(statuses[result.status]);
      if (!profile && ctx.facts && Object.hasOwn(ctx.facts,f.id)) {
        if (seen===undefined) label=local(["Could not check. Try again.","No se pudo comprobar. Vuelve a intentarlo.","Prüfung fehlgeschlagen. Erneut versuchen.","Vérification impossible. Réessayez."]);
        else if (!result.enabled) label=local(["Unavailable in this session","No disponible en esta sesión","In dieser Sitzung nicht verfügbar","Indisponible dans cette session"]);
        else if (result.readiness==="ready") label=local(["Detected in this session","Detectado en esta sesión","In dieser Sitzung erkannt","Détecté dans cette session"]);
        else if (disabled) label=local(statuses.conditional);
      }
      const hint=f.id==="video.camera" && (profile?.provider || ctx.provider)==="jet"?usb:hints[f.id];
      if (disabled && result.enabled) label+=" · "+local(usb);
      else if (result.status==="conditional" && seen!==false && result.readiness!=="ready" && (hint || CieloI18n.language==="en"))
        label+=" · "+(hint?local(hint):result.reason);
      item.append(el("b",title),el("p",label));
      for (const e of result.evidence) {
        const source=e.source==="community"?local(["Community","Comunidad","Community","Communauté"]):
          e.source==="maintainer"?local(["Maintainer","Responsable","Betreuer","Responsable"]):local(["Simulation","Simulación","Simulation","Simulation"]);
        item.append(el("p",[source,e.outcome==="pass"?"✓":"✗",e.date,"#"+e.issue].join(" · ")));
      }
      content.append(item);
    }
    if (!content.childElementCount) content.append(el("p",local(["No matches","Sin resultados","Keine Treffer","Aucun résultat"])));
  }
  function choose() {
    const profile=catalog.profiles.find(p=>p.id===select.value);
    refresh.hidden=!!profile;
    fw.hidden=!profile;
    fw.value=profile?.baseline || "";
    fw.placeholder=profile?.provider==="jet"?"JetKVM · App":"Firmware";
    fw.setAttribute("aria-label",fw.placeholder);
    draw();
  }
  async function read() {
    if (!live || !current()) return;
    refresh.disabled=true;
    try { await DeviceSupport.refresh(); } finally {
      if (current()) { refresh.disabled=false; draw(); }
    }
  }
  select.onchange=choose;
  filter.oninput=fw.oninput=draw;
  section.append(fw,summary,refresh,filter,content);
  if (live) {
    row("monitor",tr("Controlar un Android"),tr("Salida HDMI y datos USB"),androidHelp);
    row("external",tr("Consola local"),"",localConsole);
    row("extra",tr("Herramientas de {0}",family()),"",toolbox);
  }
  choose();
  if (live) void read().catch(()=>{});
}
