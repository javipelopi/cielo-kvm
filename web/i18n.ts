"use strict";
// Keep translations offline. Only explicit UI strings are looked up. Team names,
// pasted text, credentials and protocol values never pass through a DOM translator.
(() => {
  const names = Object.freeze({en:"English", es:"Español", de:"Deutsch", fr:"Français"});
  const columns = ["en", "de", "fr"];
  const messages = new Map<string, Translation>();
  function systemLanguage() {
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const locale of languages) {
      const tag = String(locale).toLowerCase().split(/[-_]/)[0];
      if (Object.hasOwn(names, tag)) return tag;
    }
    return "en";
  }
  let preference = "auto";
  try {
    const saved = localStorage.getItem("uiLanguage");
    if (saved !== null && Object.hasOwn(names, saved)) preference = saved;
  } catch (_) {}
  let language = preference === "auto" ? systemLanguage() : preference;
  const tr: typeof globalThis.tr = (source, ...values) => {
    if (typeof source !== "string") return source;
    const row = messages.get(source);
    const text = language === "es" || !row ? source : row[columns.indexOf(language)] || row[0] || source;
    return values.length ? text.replace(/\{(\d+)\}/g, (key, n) =>
      n < values.length ? String(values[n]) : key) : text;
  };
  globalThis.tr = tr;
  globalThis.CieloI18n = Object.freeze({
    names, systemLanguage,
    get preference() { return preference; },
    get language() { return language; },
    add(entries: Record<string, Translation>) {
      for (const [source, row] of Object.entries(entries)) messages.set(source, row);
    },
    choose(value: string) {
      if (value !== "auto" && !Object.hasOwn(names, value)) return false;
      try { localStorage.setItem("uiLanguage", value); }
      catch (_) { return false; }
      preference = value;
      language = value === "auto" ? systemLanguage() : value;
      return true;
    },
  });
})();
