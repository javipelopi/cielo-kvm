"use strict";
type LabelKey =
  | "newSession" | "report" | "backup" | "agents" | "askView" | "askControl" | "risk" | "consent" | "allow" | "input" | "left" | "right" | "middle" | "expired" | "stop" | "minutes" | "view" | "control" | "local" | "use" | "show" | "hide" | "requires" | "failed";
(function (root) {
  const labels: Record<LabelKey, [string, string, string, string]> = {
    newSession:["New session","Nueva sesión","Neue Sitzung","Nouvelle session"],
    report:["Diagnostic report","Informe de diagnóstico","Diagnosebericht","Rapport de diagnostic"],
    backup:["Settings backup","Copia de ajustes","Einstellungssicherung","Sauvegarde des réglages"],
    agents:["Agents and API","Agentes y API","Agenten und API","Agents et API"],
    askView:["Allow an agent to see this computer?","¿Permitir a un agente ver este equipo?","Darf ein Agent diesen Computer sehen?","Autoriser un agent à voir cet ordinateur ?"],
    askControl:["Allow viewing and input requests?","¿Permitir ver la pantalla y solicitar controles?","Ansicht und Eingabeanfragen erlauben?","Autoriser la consultation et les demandes de contrôle ?"],
    risk:["Anyone with the token on this device can read the remote screen for 15 minutes. Your AI client may send screenshots to its provider. Only connect a client you trust.",
      "Cualquier persona con el token en este dispositivo podrá ver la pantalla remota durante 15 minutos. El cliente de IA puede enviar capturas a su proveedor. Conecta solo clientes de confianza.",
      "Wer auf diesem Gerät den Token hat, kann den entfernten Bildschirm 15 Minuten lang sehen. Dein KI-Client kann Bilder an seinen Anbieter senden. Verbinde nur vertrauenswürdige Clients.",
      "Quiconque possède le jeton sur cet appareil peut voir l’écran distant pendant 15 minutes. Le client IA peut envoyer des captures à son fournisseur. Choisissez un client de confiance."],
    consent:["You must approve each click or key combination on this computer.","Tendrás que autorizar cada clic o combinación de teclas en este equipo.","Du musst jeden Klick und jede Tastenkombination auf diesem Computer bestätigen.","Vous devrez valider chaque clic et combinaison de touches sur cet ordinateur."],
    allow:["Allow","Permitir","Zulassen","Autoriser"],
    input:["Approve this remote action?","¿Autorizar esta acción remota?","Diese Fernaktion zulassen?","Autoriser cette action distante ?"],
    left:["Left click","Clic izquierdo","Linksklick","Clic gauche"],
    right:["Right click","Clic derecho","Rechtsklick","Clic droit"],
    middle:["Middle click","Clic central","Mittelklick","Clic central"],
    expired:["Agent access ended","Acceso del agente finalizado","Agentenzugriff beendet","Accès de l’agent terminé"],
    stop:["Stop access","Detener acceso","Zugriff beenden","Arrêter l’accès"],
    minutes:["min left","min restantes","Min. übrig","min restantes"],
    view:["View only","Solo ver","Nur ansehen","Lecture seule"],
    control:["View and request control","Ver y solicitar control","Ansehen und Steuerung anfragen","Voir et demander le contrôle"],
    local:["Local MCP over HTTP","MCP local por HTTP","Lokales MCP über HTTP","MCP local via HTTP"],
    use:["In your MCP client choose Streamable HTTP. Set the token as a Bearer credential. Close this panel to enable tool requests. Minimizing the window stops access.",
      "En tu cliente MCP elige Streamable HTTP. Configura el token de tipo Bearer. Cierra este panel para habilitar las herramientas. Minimizar la ventana detiene el acceso.",
      "Wähle im MCP-Client Streamable HTTP und verwende den Token als Bearer-Zugangsdaten. Schließe dieses Menü, um Anfragen zu erlauben. Minimieren beendet den Zugriff.",
      "Dans le client MCP, choisissez Streamable HTTP et indiquez le jeton de type Bearer. Fermez ce panneau pour activer les outils. Réduire la fenêtre arrête l’accès."],
    show:["Show token","Mostrar token","Token anzeigen","Afficher le jeton"],
    hide:["Hide token","Ocultar token","Token ausblenden","Masquer le jeton"],
    requires:["Connect over HTTPS and wait for video and controls.","Conéctate por HTTPS y espera al vídeo y los controles.","Verbinde dich über HTTPS und warte auf Video und Steuerung.","Connectez-vous en HTTPS et attendez la vidéo et les commandes."],
    failed:["Could not start local MCP.","No se pudo iniciar MCP local.","Lokales MCP konnte nicht gestartet werden.","Impossible de lancer MCP en local."],
  };
  const label = (key: LabelKey, language: DesktopLanguage) => labels[key][["en","es","de","fr"].indexOf(language)] ?? labels[key][0];
  if (typeof module !== "undefined") module.exports = label;
  else root.desktopLabel = key => label(key, CieloI18n.language);
})(globalThis);
