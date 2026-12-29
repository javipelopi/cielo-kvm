// Android as the USB keyboard's destination, independent of the client OS.
// Shortcut reference: AOSP SystemUI keyboard/shortcut/data/source/SystemShortcutsSource.kt.
// Character maps: AOSP InputDevices/res/raw/keyboard_layout_{spanish,swiss_german}.kcm.
(function (host) {
  "use strict";
  const tr = globalThis.tr || (text => text);
  // Favorites are stored by index. Keep the order stable when adding actions.
  const getActions = () => Object.freeze([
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
  ].map(Object.freeze));
  const labels = Object.freeze({
    MetaLeft: "Meta", MetaRight: "Meta", ControlLeft: "Ctrl", ControlRight: "Ctrl",
    ShiftLeft: "⇧", ShiftRight: "⇧", AltLeft: "Alt", AltRight: "AltGr",
    Escape: "Esc", get Space() { return tr("Espacio"); }, ArrowLeft: "←", ArrowRight: "→",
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
    get actions() { return getActions(); },
    favorites: Object.freeze([0, 1, 2, 3, 4, 5, 6, 7]),
    labels,
    layout,
    get help() {
      return tr("Conecta el HDMI y el cable USB de datos del KVM a un adaptador USB-C del Android de destino. Necesita salida de vídeo y USB en modo host. Elige duplicar pantalla o el modo escritorio si está disponible. Meta es la tecla Windows o ⌘. Los atajos dependen de la versión de Android y del fabricante.");
    },
  });
})(window);
