"use strict";
type LabelKey =
  | "newSession" | "report" | "backup" | "agents" | "askView" | "askControl" | "risk" | "consent" | "allow" | "input" | "left" | "right" | "middle" | "expired" | "stop" | "minutes" | "view" | "control" | "local" | "use" | "show" | "hide" | "requires" | "failed";
(function (root) {
  const labels: Record<LabelKey, [string, string, string, string]> = {
    newSession:["New session","Nueva sesión","Neue Sitzung","Nouvelle session"],
    report:["Diagnostic report","Informe de diagnóstico","Diagnosebericht","Rapport de diagnostic"],
    backup:["Settings backup","Copia de ajustes","Einstellungssicherung","Sauvegarde des réglages"],
    agents:["Agents and API","Agentes y API","Agenten und API","Agents et API"],
    askView:["Let an agent see the remote screen?","¿Permitir que un agente vea la pantalla remota?","Darf ein Agent den entfernten Bildschirm sehen?","Autoriser un agent à voir l’écran distant ?"],
    askControl:["Let an agent see the remote screen and request clicks and keystrokes?","¿Permitir que un agente vea la pantalla remota y solicite clics y pulsaciones de teclas?","Darf ein Agent den entfernten Bildschirm sehen und Klicks und Tastendrücke anfragen?","Autoriser un agent à voir l’écran distant et à demander des clics et des frappes au clavier ?"],
    risk:["For 15 minutes, anyone who has this token on this device can see the remote screen. Your AI client may send screenshots to its provider. Only connect a client you trust.",
      "Cualquier persona con el token en este dispositivo podrá ver la pantalla remota durante 15 minutos. El cliente de IA puede enviar capturas a su proveedor. Conecta solo clientes de confianza.",
      "Wer auf diesem Gerät den Token hat, kann den entfernten Bildschirm 15 Minuten lang sehen. Dein KI-Client kann Screenshots an seinen Anbieter senden. Verbinde nur vertrauenswürdige Clients.",
      "Quiconque possède le jeton sur cet appareil peut voir l’écran distant pendant 15 minutes. Le client IA peut envoyer des captures à son fournisseur. Choisissez un client de confiance."],
    consent:["Cielo asks you to approve each click or key combination on this computer.","Cielo te pedirá permiso en este equipo para cada clic o combinación de teclas.","Du musst jeden Klick und jede Tastenkombination auf diesem Computer bestätigen.","Cielo vous demande de confirmer chaque clic ou combinaison de touches sur cet ordinateur."],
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
    use:["In your MCP client, select Streamable HTTP and enter the token as a Bearer token. Close this panel to allow requests. Access ends if you minimize the window.",
      "En tu cliente MCP, elige Streamable HTTP e introduce el token como Bearer. Cierra este panel para recibir solicitudes. Si minimizas la ventana, se corta el acceso.",
      "Wähle im MCP-Client Streamable HTTP und gib den Token als Bearer-Token ein. Schließe dieses Menü, um Anfragen zuzulassen. Wenn du das Fenster minimierst, endet der Zugriff.",
      "Dans votre client MCP, sélectionnez Streamable HTTP et saisissez le jeton de type Bearer. Fermez ce panneau pour autoriser les demandes. Si vous réduisez la fenêtre, l’accès prend fin."],
    show:["Show token","Mostrar token","Token anzeigen","Afficher le jeton"],
    hide:["Hide token","Ocultar token","Token ausblenden","Masquer le jeton"],
    requires:["Connect over HTTPS and wait until you can see and control the remote screen.","Conéctate por HTTPS y espera a que puedas ver y controlar el equipo remoto.","Verbinde dich über HTTPS und warte, bis du den entfernten Bildschirm siehst und den Computer steuern kannst.","Connectez-vous en HTTPS et attendez de pouvoir voir et contrôler l’ordinateur distant."],
    failed:["Cielo couldn’t start the local MCP server.","No se pudo iniciar MCP local.","Lokales MCP konnte nicht gestartet werden.","Impossible de lancer MCP en local."],
  };
  const label = (key: LabelKey, language: DesktopLanguage) => labels[key][["en","es","de","fr"].indexOf(language)] ?? labels[key][0];
  if (typeof module !== "undefined") module.exports = label;
  else root.desktopLabel = key => label(key, CieloI18n.language);
})(globalThis);
