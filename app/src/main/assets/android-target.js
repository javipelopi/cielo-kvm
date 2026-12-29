// Android as the USB keyboard's destination, independent of the client OS.
// Shortcut reference: AOSP SystemUI keyboard/shortcut/data/source/SystemShortcutsSource.kt.
// Character maps: AOSP InputDevices/res/raw/keyboard_layout_{spanish,swiss_german}.kcm.
(function (host) {
  "use strict";
  // Favorites are stored by index. Keep the order stable when adding actions.
  const actions = [
    ["Atrás", "Meta Esc", "MetaLeft Escape"],
    ["Inicio", "Meta H", "MetaLeft KeyH"],
    ["Recientes", "Meta Tab", "MetaLeft Tab"],
    ["Notificaciones", "Meta N", "MetaLeft KeyN"],
    ["Cambiar", "Alt Tab", "AltLeft Tab"],
    ["Copiar", "Ctrl C", "ControlLeft KeyC"],
    ["Pegar", "Ctrl V", "ControlLeft KeyV"],
    ["Ajustes", "Meta I", "MetaLeft KeyI"],
    ["Atrás con flecha", "Meta ←", "MetaLeft ArrowLeft"],
    ["Aplicación anterior", "⇧ Alt Tab", "ShiftLeft AltLeft Tab"],
    ["Captura", "Meta Ctrl S", "MetaLeft ControlLeft KeyS"],
    ["Atajos del sistema", "Meta /", "MetaLeft Slash"],
    ["Bloquear", "Meta L", "MetaLeft KeyL"],
    ["Asistente", "Meta A", "MetaLeft KeyA"],
    ["Seleccionar todo", "Ctrl A", "ControlLeft KeyA"],
    ["Cortar", "Ctrl X", "ControlLeft KeyX"],
    ["Deshacer", "Ctrl Z", "ControlLeft KeyZ"],
    ["Rehacer", "Ctrl ⇧ Z", "ControlLeft ShiftLeft KeyZ"],
    ["Buscar", "Ctrl F", "ControlLeft KeyF"],
    ["Siguiente elemento", "Tab", "Tab"],
    ["Elemento anterior", "⇧ Tab", "ShiftLeft Tab"],
    ["Aceptar", "↵", "Enter"],
    ["Cancelar", "Esc", "Escape"],
    ["Izquierda", "←", "ArrowLeft"],
    ["Arriba", "↑", "ArrowUp"],
    ["Abajo", "↓", "ArrowDown"],
    ["Derecha", "→", "ArrowRight"],
  ].map(Object.freeze);
  const labels = Object.freeze({
    MetaLeft: "Meta", MetaRight: "Meta", ControlLeft: "Ctrl", ControlRight: "Ctrl",
    ShiftLeft: "⇧", ShiftRight: "⇧", AltLeft: "Alt", AltRight: "AltGr",
    Escape: "Esc", Space: "Espacio", ArrowLeft: "←", ArrowRight: "→",
    ArrowUp: "↑", ArrowDown: "↓", Enter: "↵", Slash: "/",
  });
  const altGr = {
    ES: { Digit5: "€", Digit6: "¬" },
    CH: { Digit1: "¦", Digit4: "°", Digit5: "§", Digit6: "¬", Digit8: "¢", Minus: "´" },
  };

  function layout(keys, lang) {
    const hints = keys.active("AltRight") && !keys.active("ShiftLeft") && !keys.active("ShiftRight")
      ? altGr[lang] : null;
    return keys.layout(lang, true).map((row) => row.map(([code, legend, width]) => {
      if (code === "MetaLeft") return [code, labels[code], 1.7];
      return [code, hints?.[code] || legend, width];
    }));
  }

  host.AndroidTarget = Object.freeze({
    actions: Object.freeze(actions),
    favorites: Object.freeze([0, 1, 2, 3, 4, 5, 6, 7]),
    labels,
    layout,
    help: "Conecta el HDMI y el cable USB de datos del KVM a un adaptador USB-C del Android de destino. Necesita salida de vídeo y USB en modo host. Elige duplicar pantalla o DeX si está disponible. Meta es la tecla Windows o ⌘. Los atajos dependen de la versión de Android y del fabricante.",
  });
})(window);
