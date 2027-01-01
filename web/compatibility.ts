"use strict";
// Use the catalog's reason as the English string and lookup key. The coverage
// test walks every profile and release, including restrictions and unknowns.
const capabilityReasons: Readonly<Record<string,readonly [es:string,de:string,fr:string]>> = {
  "Requires Android 12 or later and a paired headset that supports calls.": [
    "Requiere Android 12 o posterior y auriculares emparejados que admitan llamadas.",
    "Erfordert Android 12 oder neuer und ein gekoppeltes Headset mit Anruffunktion.",
    "Nécessite Android 12 ou une version ultérieure et un casque associé compatible avec les appels."],
  "Choose from the devices your system makes available.": [
    "Elige entre los dispositivos que ofrece el sistema.","Wähle eines der vom System angebotenen Geräte.","Choisissez parmi les appareils proposés par le système."],
  "Allow microphone access to record a sample.": [
    "Permite el acceso al micro para grabar una prueba.","Erlaube für die Testaufnahme den Zugriff auf das Mikrofon.","Autorisez l’accès au micro pour enregistrer un essai."],
  "Turn on Audio or Mic first.": [
    "Activa primero Audio o Micro.","Schalte zuerst Audio oder Mikrofon ein.","Activez d’abord Audio ou Micro."],
  "Requires a physical keyboard.": [
    "Necesitas un teclado físico.","Du brauchst eine physische Tastatur.","Un clavier physique est nécessaire."],
  "Verify each HTTPS address separately.": [
    "Verifica cada dirección HTTPS por separado.","Prüfe jede HTTPS-Adresse einzeln.","Vérifiez chaque adresse HTTPS séparément."],
  "Automatic mode needs live video statistics and permission to change shared quality.": [
    "El modo automático necesita estadísticas de vídeo en directo y permiso para cambiar la calidad compartida.",
    "Der automatische Modus benötigt Live-Videostatistiken und die Erlaubnis, die gemeinsame Bildqualität zu ändern.",
    "Le mode automatique nécessite des statistiques vidéo en direct et votre accord pour modifier la qualité partagée."],
  "Available in the development build only.": [
    "Solo disponible en la versión de desarrollo.","Nur in der Entwicklungsversion verfügbar.","Disponible uniquement dans la version de développement."],
  "Select WebRTC (FEC) in the Comet console.": [
    "Selecciona WebRTC (FEC) en la consola del Comet.",
    "Wähle WebRTC (FEC) in der Comet-Konsole.",
    "Sélectionnez WebRTC (FEC) dans la console du Comet."],
  "Complete setup in the JetKVM console.": [
    "Termina la configuración en la consola del JetKVM.",
    "Schließe die Einrichtung in der JetKVM-Konsole ab.",
    "Terminez la configuration dans la console JetKVM."],
  "Set up routing to the KVM first.": [
    "Configura primero la ruta de red al KVM.",
    "Richte zuerst die Netzwerkroute zum KVM ein.",
    "Configurez d’abord le routage vers le KVM."],
  "Type http:// and confirm the warning. Login and signaling are unencrypted.": [
    "Escribe http:// y confirma el aviso. El inicio de sesión y la señalización no están cifrados.",
    "Gib http:// ein und bestätige die Warnung. Anmeldung und Signalisierung sind unverschlüsselt.",
    "Saisissez http:// et confirmez l’avertissement. L’authentification et la signalisation ne sont pas chiffrées."],
  "Approve the request on the Comet.": [
    "Aprueba la solicitud en el Comet.",
    "Bestätige die Anfrage am Comet.",
    "Approuvez la demande sur le Comet."],
  "Enable passwordless local access on the KVM.": [
    "Activa el acceso local sin contraseña en el KVM.",
    "Aktiviere den lokalen Zugriff ohne Passwort am KVM.",
    "Activez l’accès local sans mot de passe sur le KVM."],
  "Enable relative input in the console if required.": [
    "Si hace falta, activa el modo relativo en la consola.",
    "Aktiviere bei Bedarf den relativen Mausmodus in der Konsole.",
    "Si nécessaire, activez le mode relatif dans la console."],
  "Enable the relative mouse in USB settings.": [
    "Activa el ratón relativo en Configuración USB.",
    "Aktiviere die relative Maus in den USB-Einstellungen.",
    "Activez la souris relative dans les réglages USB."],
  "Match the layout to the remote computer.": [
    "Elige la misma distribución de teclado que en el equipo remoto.",
    "Wähle dasselbe Tastaturlayout wie auf dem entfernten Computer.",
    "Choisissez la même disposition de clavier que sur l’ordinateur distant."],
  "Extended XKB layouts need a matching PC layout.": [
    "Las distribuciones XKB ampliadas requieren la misma distribución en el PC.",
    "Erweiterte XKB-Layouts erfordern das passende Tastaturlayout auf dem PC.",
    "Les dispositions XKB étendues nécessitent la même disposition sur le PC."],
  "Available keys depend on the selected layout.": [
    "Las teclas disponibles dependen de la distribución elegida.",
    "Die verfügbaren Tasten hängen vom gewählten Layout ab.",
    "Les touches disponibles dépendent de la disposition choisie."],
  "Match the Mac and target layouts.": [
    "Usa la misma distribución de teclado en el Mac y en el equipo remoto.",
    "Verwende dasselbe Tastaturlayout auf dem Mac und dem Zielgerät.",
    "Utilisez la même disposition de clavier sur le Mac et l’ordinateur distant."],
  "Choose a keymap on the Comet.": [
    "Elige una distribución de teclado en el Comet.",
    "Wähle eine Tastaturbelegung am Comet.",
    "Choisissez une disposition de clavier sur le Comet."],
  "The selected layout must support each character.": [
    "La distribución elegida debe admitir todos los caracteres.",
    "Das gewählte Layout muss alle Zeichen unterstützen.",
    "La disposition choisie doit prendre en charge chaque caractère."],
  "Use WebRTC (FEC).": [
    "Usa WebRTC (FEC).","Verwende WebRTC (FEC).","Utilisez WebRTC (FEC)."],
  "Both firmware and client decoder must support the codec.": [
    "El firmware y el decodificador del cliente deben admitir el códec.",
    "Firmware und Decoder des Clients müssen den Codec unterstützen.",
    "Le micrologiciel et le décodeur du client doivent prendre en charge le codec."],
  "Requires client support for jitter buffer control.": [
    "El cliente debe permitir ajustar el búfer de reproducción.",
    "Der Client muss die Einstellung des Jitter-Puffers unterstützen.",
    "Le client doit permettre le réglage du tampon de gigue."],
  "Requires a VP8 encoder. Up to 30 seconds or 12 MiB.": [
    "Necesitas un codificador VP8. El límite es de 30 segundos o 12 MiB.",
    "Ein VP8-Encoder ist erforderlich. Höchstens 30 Sekunden oder 12 MiB.",
    "Un encodeur VP8 est nécessaire. Limite de 30 secondes ou 12 Mio."],
  "Send audio over HDMI.": [
    "Envía el sonido por HDMI.","Übertrage den Ton per HDMI.","Envoyez le son par HDMI."],
  "Enable USB audio and select it on the target.": [
    "Activa el audio USB y selecciónalo en el equipo remoto.",
    "Aktiviere USB-Audio und wähle es am Zielgerät aus.",
    "Activez l’audio USB et sélectionnez-le sur l’ordinateur distant."],
  "Allow microphone access and select the USB microphone on the target.": [
    "Permite el acceso al micrófono y selecciona el micrófono USB en el equipo remoto.",
    "Erlaube den Mikrofonzugriff und wähle das USB-Mikrofon am Zielgerät.",
    "Autorisez l’accès au micro et sélectionnez le micro USB sur l’ordinateur distant."],
  "Requires GL-RM10 firmware 1.10.0 or later and WebRTC (FEC).": [
    "Usa WebRTC (FEC) en el GL-RM10 con firmware 1.10.0 o posterior.",
    "Verwende WebRTC (FEC) auf dem GL-RM10 mit Firmware ab 1.10.0.",
    "Utilisez WebRTC (FEC) sur le GL-RM10 avec le micrologiciel 1.10.0 ou ultérieur."],
  "Enable the USB camera. The target selects the MJPEG format.": [
    "Activa la cámara USB. El equipo remoto elige el formato MJPEG.",
    "Aktiviere die USB-Kamera. Das Zielgerät wählt das MJPEG-Format.",
    "Activez la caméra USB. L’ordinateur distant choisit le format MJPEG."],
  "Grant camera access. Only devices exposed by the client appear.": [
    "Permite el acceso a la cámara. Solo aparecen las cámaras que comparte el cliente.",
    "Erlaube den Kamerazugriff. Nur vom Client freigegebene Kameras werden angezeigt.",
    "Autorisez l’accès à la caméra. Seules les caméras accessibles au client s’affichent."],
  "Requires camera forwarding.": [
    "Requiere compartir la cámara.","Erfordert Kamerafreigabe.","Le partage de la caméra est nécessaire."],
  "Requires a compatible HDMI passthrough output.": [
    "Necesitas una salida HDMI de paso compatible.",
    "Ein kompatibler HDMI-Durchschleifausgang ist erforderlich.",
    "Une sortie HDMI compatible avec la transmission directe est nécessaire."],
  "Requires a recognition engine on the KVM.": [
    "El KVM debe tener un motor de reconocimiento de texto.",
    "Der KVM benötigt eine Texterkennung.",
    "Le KVM doit disposer d’un moteur de reconnaissance de texte."],
  "Requires compatible firmware.": [
    "Requiere firmware compatible.","Kompatible Firmware erforderlich.","Un micrologiciel compatible est nécessaire."],
  "Requires a valid saved profile.": [
    "Necesitas un perfil válido guardado.",
    "Ein gültiges gespeichertes Profil ist erforderlich.",
    "Un profil valide enregistré est nécessaire."],
  "Select the same file again.": [
    "Vuelve a elegir el mismo archivo.","Wähle dieselbe Datei erneut.","Sélectionnez à nouveau le même fichier."],
  "Eject the drive on the target first.": [
    "Expulsa primero la unidad en el equipo remoto.",
    "Wirf zuerst das Laufwerk am Zielgerät aus.",
    "Éjectez d’abord le lecteur sur l’ordinateur distant."],
  "The KVM must be able to reach the server.": [
    "El KVM debe poder acceder al servidor.",
    "Der Server muss für den KVM erreichbar sein.",
    "Le KVM doit pouvoir accéder au serveur."],
  "Keep the server reachable. It must support HTTP byte ranges.": [
    "Mantén el servidor accesible. Debe admitir solicitudes HTTP por rangos de bytes.",
    "Der Server muss erreichbar bleiben und HTTP-Anfragen für Bytebereiche unterstützen.",
    "Le serveur doit rester accessible et accepter les requêtes HTTP par plages d’octets."],
  "Requires a camera interface and free USB resources.": [
    "Necesitas una interfaz de cámara y recursos USB libres.",
    "Eine Kameraschnittstelle und freie USB-Ressourcen sind erforderlich.",
    "Une interface caméra et des ressources USB libres sont nécessaires."],
  "Requires a microphone interface and free USB resources.": [
    "Necesitas una interfaz de micrófono y recursos USB libres.",
    "Eine Mikrofonschnittstelle und freie USB-Ressourcen sind erforderlich.",
    "Une interface micro et des ressources USB libres sont nécessaires."],
  "Requires free USB resources.": [
    "Necesitas recursos USB libres.","Freie USB-Ressourcen sind erforderlich.","Des ressources USB libres sont nécessaires."],
  "Eject mounted drives before you reset USB.": [
    "Expulsa las unidades montadas antes de reiniciar el USB.",
    "Wirf vor dem USB-Neustart alle eingebundenen Laufwerke aus.",
    "Éjectez les lecteurs montés avant de réinitialiser l’USB."],
  "Enable Wake-on-LAN on the target.": [
    "Activa Wake-on-LAN en el equipo remoto.",
    "Aktiviere Wake-on-LAN am Zielgerät.",
    "Activez Wake-on-LAN sur l’ordinateur distant."],
  "Connect an ATX controller.": [
    "Conecta un controlador ATX.","Schließe einen ATX-Controller an.","Branchez un contrôleur ATX."],
  "Select the ATX power extension.": [
    "Selecciona la extensión de alimentación ATX.",
    "Wähle die ATX-Stromversorgungserweiterung.",
    "Sélectionnez l’extension d’alimentation ATX."],
  "Connect a Fingerbot.": [
    "Conecta un Fingerbot.","Schließe einen Fingerbot an.","Branchez un Fingerbot."],
  "Select the DC power extension.": [
    "Selecciona la extensión de alimentación de corriente continua.",
    "Wähle die Erweiterung für Gleichstromversorgung.",
    "Sélectionnez l’extension d’alimentation en courant continu."],
  "Enable USB wake on the target and use compatible firmware.": [
    "Activa la reactivación por USB en el equipo remoto y usa un firmware compatible.",
    "Aktiviere das Aufwecken per USB am Zielgerät und verwende kompatible Firmware.",
    "Activez le réveil USB sur l’ordinateur distant et utilisez un micrologiciel compatible."],
  "Android 11+, strong biometrics and verified HTTPS.": [
    "Necesitas Android 11 o posterior, biometría fuerte y HTTPS verificado.",
    "Android ab Version 11, starke Biometrie und verifiziertes HTTPS sind erforderlich.",
    "Android 11 ou ultérieur, biométrie forte et HTTPS vérifié sont nécessaires."],
  "The KVM limits simultaneous streams.": [
    "El KVM limita las transmisiones simultáneas.",
    "Der KVM begrenzt die Anzahl gleichzeitiger Streams.",
    "Le KVM limite le nombre de flux simultanés."],
  "Requires launcher support.": [
    "El lanzador de Android debe admitir esta función.",
    "Der Android-Launcher muss diese Funktion unterstützen.",
    "Le lanceur Android doit prendre en charge cette fonction."],
  "Requires a Galaxy with DeX.": [
    "Necesitas un Galaxy con DeX.","Ein Galaxy mit DeX ist erforderlich.","Un Galaxy avec DeX est nécessaire."],
  "Requires a compatible Galaxy. Use a long press if One UI intercepts the button.": [
    "Necesitas un Galaxy compatible. Si One UI intercepta el botón, mantén la punta apoyada.",
    "Du brauchst ein kompatibles Galaxy. Falls One UI die Taste abfängt, halte die Stiftspitze auf dem Bildschirm.",
    "Un Galaxy compatible est nécessaire. Si One UI intercepte le bouton, maintenez la pointe sur l’écran."],
  "Requires an existing HTTPS session and your approval.": [
    "Necesitas una sesión HTTPS abierta y debes aprobar el acceso.",
    "Eine aktive HTTPS-Sitzung und deine Zustimmung sind erforderlich.",
    "Une session HTTPS active et votre autorisation sont nécessaires."],
  "Requires compatible JetKVM firmware.": [
    "Requiere firmware compatible de JetKVM.",
    "Kompatible JetKVM-Firmware erforderlich.",
    "Un micrologiciel JetKVM compatible est nécessaire."],
  "Open More → Local console. Options vary by firmware.": [
    "Abre Más → Consola local. Las opciones dependen del firmware.",
    "Öffne Mehr → Lokale Konsole. Die Optionen hängen von der Firmware ab.",
    "Ouvrez Plus → Console locale. Les options dépendent du micrologiciel."],
  "Choose a documented Cielo build and platform.": [
    "Elige una versión de Cielo y una plataforma documentadas.",
    "Wähle eine dokumentierte Cielo-Version und Plattform.",
    "Choisissez une version de Cielo et une plateforme documentées."],
  "Requires Android.": ["Requiere Android.","Android erforderlich.","Android est nécessaire."],
  "Requires macOS.": ["Requiere macOS.","macOS erforderlich.","macOS est nécessaire."],
  "Requires the desktop client.": [
    "Necesitas el cliente de escritorio.","Desktop-Client erforderlich.","Le client de bureau est nécessaire."],
  "The Play build requires HTTPS.": [
    "La versión de Google Play requiere HTTPS.",
    "Die Version aus Google Play erfordert HTTPS.",
    "La version Google Play nécessite HTTPS."],
  "Your Android installation policy determines whether HTTP is available.": [
    "La política de instalación de Android determina si puedes usar HTTP.",
    "Deine Android-Installationsrichtlinie legt fest, ob HTTP verfügbar ist.",
    "La politique d’installation Android détermine si HTTP est disponible."],
  "Use the installer that manages this copy of Cielo.": [
    "Usa el instalador que gestiona esta copia de Cielo.",
    "Verwende das Installationsprogramm, das diese Kopie von Cielo verwaltet.",
    "Utilisez le programme d’installation qui gère cette copie de Cielo."],
  "Check which installer manages this copy of Cielo.": [
    "Comprueba qué instalador gestiona esta copia de Cielo.",
    "Prüfe, welches Installationsprogramm diese Kopie von Cielo verwaltet.",
    "Vérifiez quel programme d’installation gère cette copie de Cielo."],
  "Google Play handles installation.": [
    "Google Play se encarga de la instalación.","Google Play übernimmt die Installation.","Google Play gère l’installation."],
  "Android may ask you to confirm installation and reopen Cielo.": [
    "Android puede pedirte que confirmes la instalación y vuelvas a abrir Cielo.",
    "Android fordert dich eventuell auf, die Installation zu bestätigen und Cielo erneut zu öffnen.",
    "Android peut vous demander de confirmer l’installation et de rouvrir Cielo."],
  "Install Cielo 0.13.1 or later manually to fix desktop update verification.": [
    "Instala manualmente Cielo 0.13.1 o posterior para corregir la verificación de las actualizaciones de escritorio.",
    "Installiere Cielo 0.13.1 oder neuer manuell, damit die Desktop-App Updates korrekt prüfen kann.",
    "Installez Cielo 0.13.1 ou une version ultérieure manuellement pour corriger la vérification des mises à jour sur ordinateur."],
  "Keep the app in a writable folder to update and restart.": [
    "Guarda la aplicación en una carpeta con permisos de escritura para actualizarla y reiniciarla.",
    "Lege die App zum Aktualisieren und Neustarten in einem Ordner mit Schreibzugriff ab.",
    "Placez l’application dans un dossier accessible en écriture pour la mettre à jour et la redémarrer."],
  "Requires Comet Pro firmware 1.10.0 or later.": [
    "Necesitas el firmware 1.10.0 o posterior del Comet Pro.",
    "Comet Pro mit Firmware ab Version 1.10.0 erforderlich.",
    "Le Comet Pro doit utiliser le micrologiciel 1.10.0 ou ultérieur."],
  "Exact model support is unconfirmed.": [
    "La compatibilidad de este modelo concreto está sin confirmar.",
    "Die Unterstützung für dieses Modell ist noch unbestätigt.",
    "La compatibilité de ce modèle précis reste à confirmer."],
  "Outside the documented version. Check the device before relying on this feature.": [
    "Esta versión queda fuera del intervalo documentado. Prueba la función en tu KVM antes de usarla.",
    "Diese Version ist nicht dokumentiert. Teste die Funktion auf deinem KVM, bevor du dich darauf verlässt.",
    "Cette version n’est pas documentée. Testez la fonction sur votre KVM avant de vous y fier."],
};

function capabilityReason(reason:string, language:string) {
  const since=/^Available from Cielo (\d+\.\d+\.\d+(?:-final)?)\.$/.exec(reason);
  if (since) {
    const version=since[1];
    return CieloCapabilities.text([reason,"Disponible a partir de Cielo "+version+".",
      "Verfügbar ab Cielo "+version+".","Disponible à partir de Cielo "+version+"."],language);
  }
  const translation=capabilityReasons[reason];
  return translation ? CieloCapabilities.text([reason,...translation],language) : reason;
}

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
  const all=local(["All categories","Todas las categorías","Alle Kategorien","Toutes les catégories"]);
  const groups=choices([[all,""],...Object.entries(capabilityGroups).map(([id,name]):Choice=>[local(name),id])],"",all);
  groups.id="capabilityGroup";
  const statuses:Record<CapabilityStatus,CapabilityText>={
    supported:["Supported","Compatible","Unterstützt","Pris en charge"],
    conditional:["Requires setup","Requiere configuración","Einrichtung erforderlich","Configuration requise"],
    unavailable:["Unavailable","No disponible","Nicht verfügbar","Indisponible"],
    unknown:["Unconfirmed","Sin confirmar","Unbestätigt","À confirmer"],
    console:["Local console","Consola local","Lokale Konsole","Console locale"],
  };
  const usb:CapabilityText=["Check USB settings.","Revisa los ajustes USB.","USB-Einstellungen prüfen.","Vérifiez les réglages USB."];
  const current=()=>generation===epoch && panel===panelNumber && activeView==="compat";
  function draw() {
    if (!current()) return;
    const profile=catalog.profiles.find(p=>p.id===select.value);
    const actual=DeviceSupport.context();
    if (catalog.builds.includes("preview")) actual.release="preview";
    const ctx:CapabilityContext=profile ? {model:profile.id,firmware:fw.value.trim(),release:actual.release,client:actual.client} : actual;
    const name=profile?.name || catalog.profiles.find(p=>p.id===ctx.model)?.name || family();
    summary.textContent=[name,ctx.firmware||local(["Version unknown","Versión desconocida","Version unbekannt","Version inconnue"]),
      "Cielo "+ctx.release,catalog.clients[ctx.client as keyof typeof catalog.clients] || (desktopClient?"Desktop":"Android")].join(" · ");
    content.replaceChildren();
    const query=filter.value.trim().toLowerCase();
    let group="";
    for (const f of catalog.features) {
      if (groups.value && f.groupId!==groups.value) continue;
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
      if (disabled && result.enabled) label+=" · "+local(usb);
      else if (result.reason && (result.status==="unavailable" ||
               (!Object.hasOwn(ctx.facts || {},f.id) || (seen===true && result.readiness!=="ready"))))
        label+=" · "+capabilityReason(result.reason,CieloI18n.language);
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
  groups.onchange=draw;
  section.append(fw,summary,refresh,groups,filter,content);
  if (live) {
    row("monitor",tr("Controlar un Android"),tr("Salida HDMI y datos USB"),androidHelp);
    row("external",tr("Consola local"),"",localConsole);
    row("extra",tr("Herramientas de {0}",family()),"",toolbox);
  }
  choose();
  if (live) void read().catch(()=>{});
}
