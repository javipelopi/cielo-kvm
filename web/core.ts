// The packager embeds the Rust module here. Nothing is fetched at runtime.
declare const CIELO_WASM: number[];
const CieloCore = (() => {
  const bytes = new Uint8Array(CIELO_WASM);
  // Adapters can retain this object while an older WebView is compiling Rust.
  // Publish all functions together before enabling input or restoring a task.
  const core = {} as CieloExports;
  function install(instance: WebAssembly.Instance) {
    const api = instance.exports as WebAssembly.Exports & Pick<CieloExports,"cielo_abi"|"cielo_buffer">;
    const memory = api.memory as WebAssembly.Memory;
    if (!(memory instanceof WebAssembly.Memory) || api.cielo_abi?.() !== 1)
      throw Error("Cielo core ABI mismatch");
    const offset = api.cielo_buffer();
    let view: Uint8Array | undefined;
    function buffer() {
      if (!view || view.buffer !== memory.buffer)
        view = new Uint8Array(memory.buffer, offset, 65536);
      return view;
    }
    buffer();
    Object.freeze(Object.assign(core, api, {buffer}));
  }
  if (typeof document !== "undefined" && document.currentScript) {
    // Chromium 113 limits synchronous Wasm compilation on the UI thread.
    const body = document.body;
    body.inert = true;
    core.ready = Promise.resolve().then(() => WebAssembly.instantiate(bytes))
      .then(({instance}) => {
        install(instance);
        body.inert = false;
        return true;
      }).catch(error => {
        const message: Record<string, string> = {
          en: "Cielo KVM could not start. Update your WebView and reopen the app.",
          es: "Cielo KVM no pudo iniciarse. Actualiza WebView y vuelve a abrir la aplicación.",
          de: "Cielo KVM konnte nicht starten. Aktualisiere WebView und öffne die App erneut.",
          fr: "Cielo KVM n’a pas pu démarrer. Mettez à jour WebView et rouvrez l’application.",
        };
        body.replaceChildren(message[CieloI18n.language] || message.en);
        body.inert = false;
        console.error("Cielo KVM startup", error);
        return false;
      });
  } else {
    // Node tools, including the EDID exporter, use synchronous APIs.
    install(new WebAssembly.Instance(new WebAssembly.Module(bytes)));
  }
  return core;
})();
if (typeof module !== "undefined") module.exports = CieloCore;
