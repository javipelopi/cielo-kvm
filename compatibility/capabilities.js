"use strict";
const capabilityGroups = {
    connection: ["Connection", "Conexión", "Verbindung", "Connexion"],
    input: ["Mouse and keyboard", "Ratón y teclado", "Maus und Tastatur", "Souris et clavier"],
    video: ["Video and sound", "Vídeo y sonido", "Bild und Ton", "Vidéo et son"],
    display: ["Display and EDID", "Pantalla y EDID", "Anzeige und EDID", "Affichage et EDID"],
    media: ["Virtual media", "Medios virtuales", "Virtuelle Medien", "Supports virtuels"],
    usb: ["USB devices", "Dispositivos USB", "USB-Geräte", "Périphériques USB"],
    power: ["Power", "Encendido", "Stromversorgung", "Alimentation"],
    client: ["App and platform", "Aplicación y plataforma", "App und Plattform", "Application et plateforme"],
    help: ["Diagnostics and management", "Diagnóstico y gestión", "Diagnose und Verwaltung", "Diagnostic et gestion"],
};
function capability(id, labels, gl = true, jet = gl, scope = "device", since = "") {
    const prefix = id.split(".")[0];
    const groupId = (prefix === "audio" ? "video" : prefix === "edid" ? "display" : prefix === "agent" ? "help" : prefix);
    return { id, labels, name: labels[0], groupId, group: capabilityGroups[groupId][0], gl, jet, scope, since };
}
const capabilityCatalog = [
    capability("connection.direct", ["Direct LAN connection", "Conexión por red local", "Direkte LAN-Verbindung", "Connexion au réseau local"], "Select WebRTC (FEC) in the Comet console.", "Complete setup in the JetKVM console."),
    capability("connection.tailscale", ["Connect over Tailscale", "Conexión por Tailscale", "Tailscale-Verbindung", "Connexion par Tailscale"], "Set up routing to the KVM first."),
    capability("connection.detect", ["Automatic identification", "Detección automática", "Automatische Erkennung", "Détection automatique"]),
    capability("connection.https", ["HTTPS and certificate check", "HTTPS y certificado", "HTTPS und Zertifikatsprüfung", "HTTPS et contrôle du certificat"]),
    capability("connection.http", ["Explicit HTTP connection", "Conexión HTTP explícita", "Explizite HTTP-Verbindung", "Connexion HTTP explicite"], false, "Type http:// and confirm the warning. Login and signaling are unencrypted."),
    capability("connection.approval", ["Access approval", "Aprobación de acceso", "Zugriffsfreigabe", "Autorisation d’accès"], "Approve the request on the Comet.", false),
    capability("connection.passwordless", ["Passwordless sign-in", "Acceso sin contraseña", "Anmeldung ohne Passwort", "Accès sans mot de passe"], false, "Enable passwordless local access on the KVM."),
    capability("connection.recovery", ["Automatic reconnection", "Reconexión automática", "Automatisch neu verbinden", "Reconnexion automatique"]),
    capability("connection.linked", ["Choose between linked LAN and Tailscale addresses", "Elegir entre direcciones vinculadas de LAN y Tailscale", "Zwischen verknüpften LAN- und Tailscale-Adressen wählen", "Choix entre adresses LAN et Tailscale associées"], "Verify each HTTPS address separately.", undefined, "client", "0.11.0"),
    capability("connection.guide", ["Guided setup", "Configuración guiada", "Einrichtungsassistent", "Configuration guidée"], true, true, "client"),
    capability("input.pointer", ["Absolute pointer", "Puntero absoluto", "Absoluter Mauszeiger", "Pointeur absolu"]),
    capability("input.relative", ["Relative trackpad", "Panel táctil relativo", "Relatives Touchpad", "Pavé tactile relatif"], "Enable relative input in the console if required.", "Enable the relative mouse in USB settings."),
    capability("input.touch", ["Touch, zoom and drag", "Toques, zoom y arrastre", "Touch, Zoom und Ziehen", "Toucher, zoom et glissement"], true, true, "client"),
    capability("input.scroll", ["Scroll direction and speed", "Dirección y velocidad de desplazamiento", "Scrollrichtung und Tempo", "Sens et vitesse du défilement"], true, true, "client"),
    capability("input.click", ["Right-click and click preference", "Clic derecho y clic preferido", "Rechtsklick und Maustasten", "Clic droit et préférences"], true, true, "client"),
    capability("input.calibration", ["Saved pointer alignment", "Alineación guardada del puntero", "Gespeicherte Zeigerausrichtung", "Alignement du pointeur enregistré"], true, true, "client"),
    capability("input.schedule", ["Scheduled mouse movement", "Movimiento programado", "Geplante Mausbewegung", "Mouvement programmé"], true, true, "client"),
    capability("input.keyboard", ["Physical and on-screen keyboards", "Teclado físico y en pantalla", "Hardware- und Bildschirmtastatur", "Claviers physique et virtuel"]),
    capability("input.layouts", ["Remote keyboard layouts", "Distribuciones de teclado", "Tastaturlayouts", "Dispositions de clavier"], "Match the layout to the remote computer.", undefined, "client"),
    capability("input.liveKeyboard", ["Live Keyboard Translation", "Traducción de teclado en directo", "Tastaturübersetzung in Echtzeit", "Traduction du clavier en direct"], "The selected layout must support each character.", undefined, "client", "0.13.0"),
    capability("input.extended", ["194 searchable layouts", "194 distribuciones con búsqueda", "194 durchsuchbare Layouts", "Recherche parmi 194 dispositions"], "Extended XKB layouts need a matching PC layout.", undefined, "client", "0.8.3-final"),
    capability("input.symbols", ["Special characters and @", "Caracteres especiales y @", "Sonderzeichen und @", "Caractères spéciaux et @"], "Available keys depend on the selected layout.", undefined, "client"),
    capability("input.autotype", ["macOS Auto-Type", "Escritura automática en macOS", "Automatische Eingabe unter macOS", "Saisie automatique sous macOS"], "Match the Mac and target layouts.", undefined, "client"),
    capability("input.shortcuts", ["Custom shortcut bars", "Barras de atajos personalizadas", "Eigene Tastenkürzelleisten", "Barres de raccourcis personnalisées"], true, true, "client"),
    capability("input.sequence", ["Sequences of up to 16 shortcuts", "Secuencias de hasta 16 atajos", "Folgen mit bis zu 16 Kürzeln", "Séquences de 16 raccourcis maximum"], true, true, "client"),
    capability("input.profiles", ["Target OS and BIOS profiles", "Perfiles del sistema remoto y BIOS", "Zielsystem- und BIOS-Profile", "Profils du système distant et du BIOS"], true, true, "client"),
    capability("input.clipboard", ["Paste, preview and cancel local typing", "Pegar, revisar y cancelar la escritura local", "Einfügen, prüfen und lokale Eingabe abbrechen", "Coller, vérifier et annuler la saisie locale"], "The selected layout must support each character.", undefined, "client", "0.11.0"),
    capability("input.quickPaste", ["Paste local text from the keyboard or Shortcuts", "Pegar texto local desde el teclado o Atajos", "Lokalen Text über die Tastatur oder Kurzbefehle einfügen", "Coller du texte local depuis le clavier ou les raccourcis"], "The selected layout must support each character.", undefined, "client", "0.12.0"),
    capability("input.clipboardShortcuts", ["Physical shortcuts for paste and screen OCR", "Atajos físicos para pegar y copiar con OCR", "Tastenkürzel zum Einfügen und zur Texterkennung", "Raccourcis clavier pour coller et lire du texte à l’écran"], "Requires a physical keyboard.", undefined, "client", "0.12.0"),
    capability("input.text", ["Send text as keystrokes", "Enviar texto como pulsaciones", "Text als Tastendrücke senden", "Envoyer du texte par frappes"], "Choose a keymap on the Comet.", "The selected layout must support each character."),
    capability("input.keymap", ["Firmware text keymap", "Mapa de texto del firmware", "Textbelegung der Firmware", "Disposition du micrologiciel"], true, false),
    capability("video.stream", ["Live video", "Vídeo en directo", "Livebild", "Vidéo en direct"], "Use WebRTC (FEC).", true),
    capability("video.meter", ["Bandwidth and stream statistics", "Ancho de banda y estadísticas", "Bandbreite und Statistik", "Débit et statistiques"], true, true, "client"),
    capability("video.bitrate", ["Exact H.264 bitrate", "Tasa de bits H.264 exacta", "H.264-Bitrate", "Débit H.264 précis"], true, false),
    capability("video.fps", ["Frame rate control", "Ajuste de fotogramas por segundo", "Bildrate einstellen", "Réglage de la fréquence vidéo"], true, false),
    capability("video.fec", ["FEC packet control", "Ajuste de paquetes FEC", "FEC-Pakete einstellen", "Réglage des paquets FEC"], true, false),
    capability("video.quality", ["High, medium or low quality", "Calidad alta, media o baja", "Qualität hoch, mittel oder niedrig", "Qualité haute, moyenne ou basse"], false, true),
    capability("video.codec", ["Auto, H.264 or H.265", "Automático, H.264 o H.265", "Automatisch, H.264 oder H.265", "Auto, H.264 ou H.265"], false, "Both firmware and client decoder must support the codec."),
    capability("video.buffer", ["Playout delay", "Latencia de reproducción", "Wiedergabeverzögerung", "Délai de lecture"], "Requires client support for jitter buffer control.", undefined, "client"),
    capability("video.rotation", ["Rotate the remote view", "Girar la vista remota", "Fernansicht drehen", "Rotation de la vue distante"], true, true, "client"),
    capability("video.restart", ["Restart KVM video stream", "Reiniciar la transmisión", "Videostream neu starten", "Relancer le flux vidéo"], true, false),
    capability("video.reconnect", ["Restart video and audio", "Reiniciar vídeo y audio", "Bild und Ton neu starten", "Relancer le son et la vidéo"], true, false),
    capability("video.screenshot", ["PNG screenshots", "Capturas PNG", "PNG-Bildschirmfotos", "Captures PNG"], true, true, "client"),
    capability("video.record", ["Silent WebM clips", "Clips WebM sin sonido", "WebM-Clips ohne Ton", "Clips WebM sans son"], "Requires a VP8 encoder. Up to 30 seconds or 12 MiB.", undefined, "client"),
    capability("audio.listen", ["Listen to the target", "Escuchar el equipo remoto", "Ton des Zielgeräts", "Écouter le son distant"], "Send audio over HDMI.", "Enable USB audio and select it on the target."),
    capability("audio.microphone", ["Forward microphone", "Compartir micrófono", "Mikrofon weiterleiten", "Transmettre le micro"], "Allow microphone access and select the USB microphone on the target."),
    capability("audio.headset", ["Bluetooth call device on Android", "Auriculares Bluetooth para llamadas en Android", "Bluetooth-Headset für Anrufe unter Android", "Casque Bluetooth pour les appels sous Android"], "Requires Android 12 or later and a paired headset that supports calls.", undefined, "android", "0.14.0"),
    capability("audio.devices", ["Separate microphone and speaker selection", "Selección independiente de micro y altavoz", "Mikrofon und Lautsprecher getrennt wählen", "Choix séparé du micro et du haut-parleur"], "Choose from the devices your system makes available.", undefined, "desktop", "0.14.0"),
    capability("audio.tests", ["Test tone and five-second recording", "Tono de prueba y grabación de cinco segundos", "Testton und fünf Sekunden Aufnahme", "Son de test et enregistrement de cinq secondes"], "Allow microphone access to record a sample.", undefined, "client", "0.14.0"),
    capability("audio.levels", ["Audio levels and packet counts", "Niveles de audio y contadores de paquetes", "Audiopegel und Paketanzahl", "Niveaux audio et nombre de paquets"], true, true, "client", "0.14.0"),
    capability("audio.repair", ["Reconnect audio during a call", "Reconectar el audio durante una llamada", "Audio im Gespräch neu verbinden", "Rétablir le son pendant un appel"], "Turn on Audio or Mic first.", undefined, "client", "0.14.0"),
    capability("video.adaptive", ["Automatic streaming and presets", "Transmisión automática y modos predefinidos", "Automatische Übertragung und Voreinstellungen", "Diffusion automatique et préréglages"], "Automatic mode needs live video statistics and permission to change shared quality.", undefined, "device", "0.11.0"),
    capability("video.camera", ["Forward camera", "Compartir cámara", "Kamera weiterleiten", "Transmettre la caméra"], "Requires GL-RM10 firmware 1.10.0 or later and WebRTC (FEC).", "Enable the USB camera. The target selects the MJPEG format."),
    capability("video.lens", ["Camera choice and quality", "Cámara y calidad", "Kamera und Qualität", "Caméra et qualité"], "Grant camera access. Only devices exposed by the client appear."),
    capability("video.orientation", ["Rotate camera with phone", "Girar la cámara con el móvil", "Kamera mit dem Telefon drehen", "Rotation de la caméra avec le téléphone"], "Requires camera forwarding.", "Requires camera forwarding.", "android"),
    capability("video.privacy", ["Hide the local HDMI monitor", "Ocultar el monitor HDMI local", "Lokalen HDMI-Monitor ausblenden", "Masquer l’écran HDMI local"], "Requires a compatible HDMI passthrough output.", false),
    capability("display.localOcr", ["Copy text from a screen selection (offline English OCR)", "Copiar texto de una selección (OCR sin conexión en inglés)", "Text aus Bildausschnitt kopieren (englische Offline-Texterkennung)", "Copier le texte d’une sélection (OCR hors ligne en anglais)"], true, true, "client", "0.11.0"),
    capability("display.selectText", ["Select text directly on a frozen screen (offline multilingual OCR)", "Seleccionar texto en la imagen congelada (OCR multilingüe sin conexión)", "Text im Standbild auswählen (mehrsprachige Offline-Texterkennung)", "Sélectionner du texte sur l’écran figé (OCR multilingue hors ligne)"], true, true, "client", "0.12.0"),
    capability("display.ocr", ["Read on-screen text (OCR)", "Leer texto de la pantalla (OCR)", "Bildschirmtext lesen (OCR)", "Lire le texte à l’écran (OCR)"], "Requires a recognition engine on the KVM.", "console"),
    capability("display.brightness", ["Built-in screen brightness", "Brillo de la pantalla integrada", "Helligkeit des internen Displays", "Luminosité de l’écran intégré"], false, true),
    capability("display.rotation", ["Rotate built-in screen", "Girar la pantalla integrada", "Internes Display drehen", "Rotation de l’écran intégré"], false, true),
    capability("display.idle", ["Virtual display when idle", "Monitor virtual en reposo", "Virtueller Monitor im Leerlauf", "Écran virtuel au repos"], false, true),
    capability("display.sleep", ["HDMI power saving", "Ahorro de energía HDMI", "HDMI-Energiesparen", "Économie d’énergie HDMI"], false, "Requires compatible firmware."),
    capability("edid.edit", ["Edit monitor EDID", "Editar el EDID", "EDID bearbeiten", "Modifier l’EDID"]),
    capability("edid.import", ["Import EDID from file or hex", "Importar EDID de archivo o texto hexadecimal", "EDID aus Datei oder Hex importieren", "Importer un EDID depuis un fichier ou en hexadécimal"]),
    capability("edid.export", ["Export EDID", "Exportar EDID", "EDID exportieren", "Exporter l’EDID"]),
    capability("edid.presets", ["Presets and display matching", "Perfiles y ajuste a la pantalla", "Profile und Displayanpassung", "Profils et adaptation à l’écran"], true, true, "client"),
    capability("edid.restore", ["Restore previous EDID", "Restaurar el EDID anterior", "Vorherige EDID wiederherstellen", "Restaurer l’EDID précédent"], "Requires a valid saved profile."),
    capability("edid.factory", ["Restore factory EDID", "Restaurar el EDID de fábrica", "Werks-EDID wiederherstellen", "Restaurer l’EDID d’usine"], false, true),
    capability("media.upload", ["Upload files or images", "Subir archivos o imágenes", "Dateien oder Abbilder hochladen", "Envoyer des fichiers ou images"]),
    capability("media.resume", ["Resume an upload", "Reanudar una subida", "Upload fortsetzen", "Reprendre un envoi"], false, "Select the same file again."),
    capability("media.read", ["Download files to the client", "Descargar archivos al cliente", "Dateien auf den Client laden", "Télécharger vers le client"], true, false),
    capability("media.delete", ["Delete stored files", "Eliminar archivos guardados", "Gespeicherte Dateien löschen", "Supprimer des fichiers"]),
    capability("media.writable", ["Writable shared drive", "Unidad compartida con escritura", "Beschreibbares Laufwerk", "Lecteur partagé en écriture"], true, false),
    capability("media.mount", ["Mount ISO as CD/DVD", "Montar ISO como CD/DVD", "ISO als CD/DVD einbinden", "Monter une ISO comme CD/DVD"]),
    capability("media.disk", ["Mount an image as a USB disk", "Montar imagen como disco USB", "Abbild als USB-Laufwerk einbinden", "Monter une image comme disque USB"]),
    capability("media.eject", ["Disconnect virtual media", "Desconectar el medio virtual", "Virtuellen Datenträger trennen", "Déconnecter le support virtuel"], "Eject the drive on the target first."),
    capability("media.download", ["Download an image to the KVM from a URL", "Descargar una imagen al KVM desde una URL", "Abbild per URL auf den KVM laden", "Télécharger une image sur le KVM par URL"], "The KVM must be able to reach the server."),
    capability("media.cancel", ["Cancel a URL download", "Cancelar una descarga por URL", "URL-Download abbrechen", "Annuler le téléchargement par URL"], false, true),
    capability("media.direct", ["Mount a URL without saving a copy", "Montar una URL sin guardar una copia", "URL ohne lokale Kopie einbinden", "Monter une URL sans copie"], false, "Keep the server reachable. It must support HTTP byte ranges."),
    capability("usb.camera", ["USB camera switch", "Activar cámara USB", "USB-Kamera aktivieren", "Activer la caméra USB"], "Requires a camera interface and free USB resources."),
    capability("usb.microphone", ["USB microphone switch", "Activar micrófono USB", "USB-Mikrofon aktivieren", "Activer le micro USB"], "Requires a microphone interface and free USB resources."),
    capability("usb.audio", ["USB audio switch", "Activar audio USB", "USB-Audio aktivieren", "Activer le son USB"], false, "Requires free USB resources."),
    capability("usb.relative", ["Relative mouse switch", "Activar ratón relativo", "Relative Maus aktivieren", "Activer la souris relative"], false, true),
    capability("usb.disk", ["Virtual disk switch", "Activar disco virtual", "Virtuelles Laufwerk aktivieren", "Activer le disque virtuel"]),
    capability("usb.cdrom", ["Separate optical drive switch", "Activar por separado el lector óptico", "Optisches Laufwerk separat aktivieren", "Activer séparément le lecteur optique"], true, false),
    capability("usb.resetHid", ["Reset keyboard and mouse", "Reiniciar teclado y ratón", "Tastatur und Maus zurücksetzen", "Réinitialiser clavier et souris"], true, false),
    capability("usb.reset", ["Reconnect USB devices", "Reconectar dispositivos USB", "USB-Geräte neu verbinden", "Reconnecter les périphériques USB"], "Eject mounted drives before you reset USB."),
    capability("power.wol", ["Wake-on-LAN", "Wake-on-LAN", "Wake-on-LAN", "Wake-on-LAN"], "Enable Wake-on-LAN on the target."),
    capability("power.atx", ["ATX power and reset", "Encendido y reinicio ATX", "ATX-Stromversorgung und Reset", "Alimentation et redémarrage ATX"], "Connect an ATX controller.", "Select the ATX power extension."),
    capability("power.fingerbot", ["Fingerbot power button", "Botón de encendido Fingerbot", "Fingerbot-Einschalttaste", "Bouton d’alimentation Fingerbot"], "Connect a Fingerbot.", false),
    capability("power.dc", ["DC power control", "Control de alimentación CC", "Gleichstromversorgung", "Alimentation CC"], false, "Select the DC power extension."),
    capability("power.usbWake", ["Wake over USB", "Activar por USB", "Über USB aufwecken", "Réveil par USB"], false, "Enable USB wake on the target and use compatible firmware."),
    capability("client.devices", ["Saved KVMs and quick connect", "KVM guardados y conexión rápida", "Gespeicherte KVMs und Schnellverbindung", "KVM enregistrés et connexion rapide"], true, true, "client"),
    capability("client.vault", ["Saved passwords", "Contraseñas guardadas", "Gespeicherte Passwörter", "Mots de passe enregistrés"], "Android 11+, strong biometrics and verified HTTPS.", undefined, "android"),
    capability("client.sessions", ["Independent sessions", "Sesiones independientes", "Unabhängige Sitzungen", "Sessions indépendantes"], "The KVM limits simultaneous streams.", undefined, "client"),
    capability("client.launcher", ["Home screen shortcuts", "Accesos en la pantalla de inicio", "Startbildschirm-Verknüpfungen", "Raccourcis sur l’écran d’accueil"], "Requires launcher support.", undefined, "android"),
    capability("client.dex", ["Samsung DeX", "Samsung DeX", "Samsung DeX", "Samsung DeX"], "Requires a Galaxy with DeX.", undefined, "android"),
    capability("client.pen", ["S Pen right-click", "Clic derecho con S Pen", "Rechtsklick mit S Pen", "Clic droit avec le S Pen"], "Requires a compatible Galaxy. Use a long press if One UI intercepts the button.", undefined, "android"),
    capability("client.languages", ["English, Spanish, German and French", "Inglés, español, alemán y francés", "Englisch, Spanisch, Deutsch und Französisch", "Anglais, espagnol, allemand et français"], true, true, "client"),
    capability("client.search", ["Search More and Settings", "Buscar en Más y Ajustes", "Suche in Mehr und Einstellungen", "Recherche dans Plus et Réglages"], true, true, "client", "0.8.3-final"),
    capability("client.backup", ["Transfer settings without passwords", "Transferir ajustes sin contraseñas", "Einstellungen ohne Passwörter übertragen", "Transférer les réglages sans les mots de passe"], true, true, "client"),
    capability("client.advanced", ["Basic and advanced settings", "Ajustes básicos y avanzados", "Grundlegende und erweiterte Einstellungen", "Paramètres de base et avancés"], true, true, "client", "0.11.0"),
    capability("client.update", ["Update from Cielo", "Actualizar desde Cielo", "Aus Cielo aktualisieren", "Mettre à jour depuis Cielo"], true, true, "client", "0.10.0"),
    capability("client.mcp", ["Local MCP access", "Acceso MCP local", "Lokaler MCP-Zugriff", "Accès MCP local"], "Requires an existing HTTPS session and your approval.", undefined, "desktop"),
    capability("help.diagnostics", ["KVM diagnostics", "Diagnóstico del KVM", "KVM-Diagnose", "Diagnostic du KVM"]),
    capability("help.health", ["Troubleshooting and local reports", "Ayuda e informes locales", "Fehlerhilfe und lokale Berichte", "Dépannage et rapports locaux"], true, true, "client"),
    capability("help.practice", ["Offline practice", "Práctica sin conexión", "Offline üben", "Entraînement hors connexion"], true, true, "client"),
    capability("help.assistant", ["Testing assistant and JSON export", "Asistente de pruebas e informes JSON", "Testassistent und JSON-Export", "Assistant de test et export JSON"], true, true, "client"),
    capability("agent.console", ["JetKVM agent console shortcut", "Acceso a la consola de agentes JetKVM", "JetKVM-Agentenkonsole öffnen", "Accès à la console des agents JetKVM"], false, "Requires compatible JetKVM firmware."),
    capability("help.console", ["Open local console", "Abrir la consola local", "Lokale Konsole öffnen", "Ouvrir la console locale"], true, true, "client"),
    capability("help.network", ["Network, Wi-Fi and Tailscale setup", "Red, Wi-Fi y Tailscale", "Netzwerk, WLAN und Tailscale", "Réseau, Wi-Fi et Tailscale"], "console"),
    capability("help.firmware", ["Update KVM firmware", "Actualizar el firmware del KVM", "KVM-Firmware aktualisieren", "Mettre à jour le micrologiciel du KVM"], "console"),
    capability("help.accounts", ["Accounts and certificates", "Cuentas y certificados", "Konten und Zertifikate", "Comptes et certificats"], "console"),
    capability("help.terminal", ["Logs and advanced device tools", "Registros y herramientas avanzadas", "Protokolle und erweiterte Werkzeuge", "Journaux et outils avancés"], "console"),
    capability("help.clipboard", ["Automatic clipboard sync", "Sincronización del portapapeles", "Zwischenablage synchronisieren", "Synchronisation du presse-papiers"], false, undefined, "client"),
    capability("help.forward", ["Physical USB passthrough", "Compartir un dispositivo USB físico", "Physisches USB-Gerät durchreichen", "Redirection d’un périphérique USB physique"], false, undefined, "client"),
    capability("help.adb", ["Direct ADB control", "Control directo por ADB", "Direkte ADB-Steuerung", "Contrôle direct par ADB"], false, false, "client"),
    capability("help.bluetooth", ["Connect to the KVM over Bluetooth", "Conectar al KVM por Bluetooth", "Bluetooth-Verbindung zum KVM", "Connexion au KVM par Bluetooth"], false, false, "client"),
    capability("help.drag", ["Drag-and-drop file transfer", "Transferencia de archivos por arrastre", "Dateien per Drag-and-drop übertragen", "Transfert par glisser-déposer"], false, false, "client"),
    capability("help.services", ["JetKVM OS Services terminal", "Terminal de JetKVM OS Services", "JetKVM OS Services-Terminal", "Terminal JetKVM OS Services"], false, false, "client"),
    capability("help.cloud", ["Vendor cloud sign-in", "Acceso por la nube del fabricante", "Cloud-Anmeldung beim Hersteller", "Connexion au cloud du fabricant"], false, undefined, "client"),
];
const CieloCapabilities = (() => {
    const profiles = [
        { id: "gl-rm10", name: "Comet Pro GL-RM10", provider: "gl", versionLabel: "Firmware", baseline: "1.10.x" },
        { id: "jet-original", name: "Original JetKVM", provider: "jet", versionLabel: "JetKVM app", baseline: "0.5.12" },
        { id: "jet-mini", name: "JetKVM Mini", provider: "jet", versionLabel: "JetKVM app", baseline: "" },
    ];
    const clients = { apk: "Android · GitHub APK", play: "Android · Google Play", managed: "Android · Managed", macos: "macOS", windows: "Windows", linux: "Linux" };
    // Explicit order keeps a final build distinct from the beta with the same version number.
    const releases = ["0.14.2", "0.14.1", "0.14.0", "0.13.2", "0.13.1", "0.13.0", "0.12.0", "0.11.0", "0.10.0", "0.9.0", "0.8.3-final", "0.8.3"];
    const guided = {
        connect: "connection.direct", pointer: "input.pointer", keyboard: "input.keyboard",
        dex: "client.dex", pen: "client.pen", windows: "client.sessions", camera: "video.camera",
        audio: "audio.listen", microphone: "audio.microphone", usb: "media.mount", video: "video.meter",
        schedule: "input.schedule", network: "connection.recovery", unlock: "client.vault",
        launcher: "client.launcher", mcp: "client.mcp", power: null
    };
    const features = capabilityCatalog;
    // Unreleased work is selectable without changing the latest stable release.
    const builds = features.some(f => f.since === "preview") ? [...releases, "preview"] : releases;
    const index = new Map(features.map(f => [f.id, f]));
    const restrictions = [
        { model: "gl-rm10", ids: ["video.camera", "video.lens", "video.orientation", "usb.camera"],
            before: "1.10.0", reason: "Requires Comet Pro firmware 1.10.0 or later." },
    ];
    function earlier(value, limit) {
        if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value))
            return false;
        const b = limit.split(".").map(Number);
        const delta = value.split(".").map((part, i) => Number(part) - b[i]).find(v => v !== 0);
        return delta !== undefined && delta < 0;
    }
    function applies(r, id, ctx) {
        return r.model === ctx.model && r.ids.includes(id) && (!r.revision || ctx.revision === r.revision)
            && (!r.release || r.release === ctx.release) && (!r.client || r.client === ctx.client)
            && (!r.firmware || r.firmware === ctx.firmware) && (!r.before || earlier(ctx.firmware, r.before));
    }
    const evidence = /* reviewed observations */ [];
    const text = (labels, locale) => labels[locale === "es" ? 1 : locale === "de" ? 2 : locale === "fr" ? 3 : 0];
    function matches(profile, fw) {
        if (!fw || !profile.baseline)
            return false;
        if (profile.baseline === fw)
            return true;
        return profile.baseline.endsWith(".x") && /^\d+\.\d+\.(?:0|[1-9]\d{0,2})$/.test(fw) && fw.startsWith(profile.baseline.slice(0, -1));
    }
    function resolve(id, ctx) {
        const f = index.get(id);
        if (!f)
            throw Error("Unknown capability: " + id);
        const profile = profiles.find(p => p.id === ctx.model);
        const provider = ctx.provider || profile?.provider;
        const device = f.scope === "device" || id === "video.orientation";
        const android = ["apk", "play", "managed", "android"].includes(ctx.client);
        const clientKnown = android || ctx.client === "desktop" || Object.hasOwn(clients, ctx.client);
        const preview = ctx.release === "preview" && builds.includes(ctx.release);
        const current = preview ? 0 : releases.indexOf(ctx.release);
        // Comet gained the same local typing option as JetKVM in 0.11.0.
        const localTyping = id === "input.text" && current >= 0 && current <= releases.indexOf("0.11.0");
        const rule = localTyping ? f.jet : provider ? f[provider] : f.gl;
        let status = rule === true ? "supported" : rule === false ? "unavailable" : rule === "console" ? "console" : rule === "unknown" ? "unknown" : "conditional";
        let reason = status === "conditional" ? String(rule) : status === "console" ? "Open More → Local console. Options vary by firmware." : "";
        // Eligibility is limited by driver operations and client build. A response
        // can narrow these, never authorize an operation on a different protocol.
        let enabled = status === "supported" || status === "conditional";
        function reject(message) { reason = message; status = "unavailable"; enabled = false; }
        function unknown(message) { reason = message; status = "unknown"; }
        const block = restrictions.find(r => applies(r, id, ctx));
        if (current < 0 || !clientKnown) {
            unknown("Choose a documented Cielo build and platform.");
        }
        else if (f.since === "preview" && !preview) {
            reject("Available in the development build only.");
        }
        else if (f.since && f.since !== "preview" && current > releases.indexOf(f.since)) {
            reject("Available from Cielo " + f.since + ".");
        }
        else if ((f.scope === "android" && !android) || (f.scope === "desktop" && android) ||
            (id === "input.autotype" && ctx.client !== "macos")) {
            reject(f.scope === "android" ? "Requires Android." : id === "input.autotype" ? "Requires macOS." : "Requires the desktop client.");
        }
        else if (id === "connection.http" && ctx.client === "play") {
            reject("The Play build requires HTTPS.");
        }
        else if (id === "connection.http" && ctx.client === "managed" && provider === "jet") {
            unknown("Your Android installation policy determines whether HTTP is available.");
        }
        else if (id === "client.update" && ctx.client === "managed") {
            reject("Use the installer that manages this copy of Cielo.");
        }
        else if (id === "client.update" && ctx.client === "android") {
            unknown("Check which installer manages this copy of Cielo.");
        }
        else if (id === "client.update" && !android && current > releases.indexOf("0.13.1")) {
            status = "conditional";
            reason = "Install Cielo 0.13.1 or later manually to fix desktop update verification.";
        }
        else if (id === "client.update") {
            reason = ctx.client === "play" ? "Google Play handles installation." : android ? "Android may ask you to confirm installation and reopen Cielo." : "Keep the app in a writable folder to update and restart.";
        }
        else if (block) {
            reject(block.reason);
        }
        else if (device && (!profile || profile.provider !== provider || !profile.baseline)) {
            unknown("Exact model support is unconfirmed.");
        }
        else if (device && profile && !matches(profile, ctx.firmware)) {
            unknown("Outside the documented version. Check the device before relying on this feature.");
        }
        if (device && (!provider || (profile && ctx.provider && profile.provider !== ctx.provider)))
            enabled = false;
        if (status === "unknown" && !ctx.provider)
            enabled = false;
        const seen = ctx.facts?.[id];
        const checked = !!ctx.facts && Object.hasOwn(ctx.facts, id);
        if (seen === false)
            enabled = false;
        const readiness = (!enabled && (status !== "unknown" || seen === false)) ? "unavailable" :
            (checked && seen === undefined) ? "unknown" :
                ctx.configured?.[id] === false ? "setup" :
                    (enabled && (seen === true || status === "supported")) ? "ready" :
                        status === "conditional" ? "setup" : "unknown";
        const observations = evidence.filter(o => o.id === id && o.model === ctx.model && o.firmware === ctx.firmware &&
            o.release === ctx.release && o.client === ctx.client && (!ctx.revision || o.revision === ctx.revision));
        return { status: status, reason, enabled, readiness, evidence: observations };
    }
    return { features, profiles, clients, releases, builds, resolve, text, evidence, guided, restrictions };
})();
