// Android as the USB keyboard's destination, independent of the client OS.
// Shortcut reference: AOSP SystemUI keyboard/shortcut/data/source/SystemShortcutsSource.kt.
// Character maps: AOSP InputDevices/res/raw/keyboard_layout_*.kcm.
const AndroidTarget = (() => {
  type AndroidAction = readonly [label: string, hint: string, sequence: string];
  const tr = globalThis.tr || (text => text);
  // Favorites are stored by index. Keep the order stable when adding actions.
  const getActions = (): readonly AndroidAction[] => Object.freeze(([
    [tr("Atrás"), "Meta Esc", "MetaLeft Escape"],
    [tr("Pantalla de inicio"), "Meta H", "MetaLeft KeyH"],
    [tr("Recientes"), "Meta Tab", "MetaLeft Tab"],
    [tr("Notificaciones"), "Meta N", "MetaLeft KeyN"],
    [tr("Cambiar"), "Alt Tab", "AltLeft Tab"],
    [tr("Copiar"), "Ctrl C", "ControlLeft KeyC"],
    [tr("Pegar"), "Ctrl V", "ControlLeft KeyV"],
    [tr("Ajustes del sistema"), "Meta I", "MetaLeft KeyI"],
    [tr("Atrás con flecha"), "Meta ←", "MetaLeft ArrowLeft"],
    [tr("Aplicación anterior"), "⇧ Alt Tab", "ShiftLeft AltLeft Tab"],
    [tr("Captura"), "Meta Ctrl S", "MetaLeft ControlLeft KeyS"],
    [tr("Atajos del sistema"), "Meta /", "MetaLeft Slash"],
    [tr("Bloquear"), "Meta L", "MetaLeft KeyL"],
    [tr("Asistente"), "Meta A", "MetaLeft KeyA"],
    [tr("Seleccionar todo"), "Ctrl A", "ControlLeft KeyA"],
    [tr("Cortar"), "Ctrl X", "ControlLeft KeyX"],
    [tr("Deshacer"), "Ctrl Z", "ControlLeft KeyZ"],
    [tr("Rehacer"), "Ctrl ⇧ Z", "ControlLeft ShiftLeft KeyZ"],
    [tr("Buscar"), "Ctrl F", "ControlLeft KeyF"],
    [tr("Siguiente elemento"), "Tab", "Tab"],
    [tr("Elemento anterior"), "⇧ Tab", "ShiftLeft Tab"],
    [tr("Aceptar"), "↵", "Enter"],
    [tr("Cancelar"), "Esc", "Escape"],
    [tr("Izquierda"), "←", "ArrowLeft"],
    [tr("Arriba"), "↑", "ArrowUp"],
    [tr("Abajo"), "↓", "ArrowDown"],
    [tr("Derecha"), "→", "ArrowRight"],
  ] satisfies AndroidAction[]).map(action => Object.freeze(action)));
  const labels: KeyMapping = Object.freeze({
    MetaLeft: "Meta", MetaRight: "Meta", ControlLeft: "Ctrl", ControlRight: "Ctrl",
    ShiftLeft: "⇧", ShiftRight: "⇧", AltLeft: "Alt", AltRight: "AltGr",
    Escape: "Esc", get Space() { return tr("Espacio"); }, ArrowLeft: "←", ArrowRight: "→",
    ArrowUp: "↑", ArrowDown: "↓", Enter: "↵", Slash: "/",
  });
  // Android physical keyboard maps add their own AltGr combinations.
  // Resolve once for both the virtual keyboard and the character sender.
  function nordic(letters: string): AndroidOverlay {
    const alt = {KeyQ:"â",KeyT:"ŧ",KeyI:"ï",KeyO:"õ",KeyA:"á",KeyS:"š",KeyD:"đ",KeyF:"ǥ",KeyG:"ǧ",
      KeyH:"ȟ",KeyK:"ǩ",KeyZ:"ž",KeyC:"č",KeyV:"ǯ",KeyB:"ʒ",KeyN:"ŋ",Semicolon:letters[0],Quote:letters[1]};
    const altShift = Object.fromEntries(Object.entries(alt).map(([k,v])=>[k,v.toUpperCase()]));
    return {alt,altShift};
  }
  const overlays: Readonly<Record<string,AndroidOverlay>> = {
    SE:nordic("øæ"), FI:nordic("øæ"), NO:nordic("öä"), DK:nordic("äö"),
    PT:{alt:{Digit5:"",IntlBackslash:"\\"}},
    PL:{alt:{KeyU:""}},
    LATAM:{shift:{Backquote:"º"},alt:{BracketLeft:"["},dead:[null,null,"~^`"]},
    GB:{alt:{KeyY:"ý",KeyC:"ç",KeyW:"ẃ",Digit2:"¨",Digit6:"^",Quote:"´",Backslash:"~"},
        altShift:{KeyY:"Ý",KeyC:"Ç",KeyW:"Ẃ",Quote:"`",Backslash:"\\"},
        dead:["`","","¨^´~",""]},
  };

  function layout(keys: SessionKeys, lang: string): KeyCap[][] {
    return keys.layout(lang,true,true).map(row => row.map((entry): KeyCap =>
      entry[0] === "MetaLeft" ? ["MetaLeft",labels.MetaLeft,1.7] : entry));
  }

  return Object.freeze({
    get actions() { return getActions(); },
    favorites: Object.freeze([0, 1, 2, 3, 4, 5, 6, 7]),
    labels,
    overlays,
    layout,
    get help() {
      return tr("Conecta el HDMI y el cable USB de datos del KVM a un adaptador USB-C del Android de destino. Necesita salida de vídeo y USB en modo host. Elige duplicar pantalla o el modo escritorio si está disponible. Meta es la tecla Windows o ⌘. Los atajos dependen de la versión de Android y del fabricante.");
    },
  });
})();
window.AndroidTarget = AndroidTarget;
