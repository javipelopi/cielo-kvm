"use strict";

// Keep the keyboard's physical layout independent of Cielo's UI language.
const KeyboardCatalog = (() => {
  const core = {
    ES:["es","Spanish ISO","Español ISO","QWERTY Spain España"],
    CH:["de","Swiss German","Suizo alemán","QWERTZ Schweizerdeutsch Deutsch Schweiz Swiss DE-CH"],
    US:["en","US English","Inglés de EE. UU.","QWERTY USA ANSI United States"],
    GB:["en","UK English","Inglés británico","QWERTY UK Britain British United Kingdom"],
    DE:["de","German","Alemán","QWERTZ Deutsch Deutschland"],
    FR:["fr","French","Francés","AZERTY Français France"],
    IT:["it","Italian","Italiano","QWERTY Italia"],
    PT:["pt","Portuguese (Portugal)","Portugués de Portugal","QWERTY Português"],
    "CH-FR":["fr","Swiss French","Suizo francés","QWERTZ Français Suisse FR-CH"],
    SE:["sv","Swedish","Sueco","QWERTY Svenska Sverige Nordic"],
    FI:["fi","Finnish","Finés","QWERTY Suomi Nordic"],
    DK:["da","Danish","Danés","QWERTY Dansk Danmark Nordic"],
    NO:["no","Norwegian","Noruego","QWERTY Norsk Norge Nordic"],
    LATAM:["es","Latin American Spanish","Español latinoamericano","QWERTY México Mexico Argentina Colombia Chile Perú Latinoamérica"],
    PL:["pl","Polish (programmers)","Polaco (programadores)","QWERTY Polski Polska"],
    DVORAK:["en","Dvorak","Dvorak","US American"],
    COLEMAK:["en","Colemak","Colemak","US American"],
  };
  const normalize = s => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"")
    .replace(/ß/g,"ss").replace(/ø/g,"o").replace(/ł/g,"l")
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const dictionaries = new Map();
  function display(locale,type,code) {
    if (!code) return "";
    const key = locale + "." + type;
    try {
      if (!dictionaries.has(key)) dictionaries.set(key,new Intl.DisplayNames(locale,{type,fallback:"none"}));
      return dictionaries.get(key).of(code) || "";
    } catch (_) { return ""; }
  }
  let language, catalog;
  function all() {
    const ui = CieloI18n.language;
    if (ui === language) return catalog;
    const collator = new Intl.Collator(ui,{sensitivity:"base"});
    catalog = Keys.layouts.map(code => {
      const extra = window.CieloExtraLayouts?.[code], spec = core[code];
      const lang = spec?.[0] || extra?.lang;
      const country = /^[A-Z]{2}(?:-|$)/.test(code) ? code.slice(0,2) : "";
      const English = spec?.[1] || extra?.name || code;
      const local = display(ui,"language",lang);
      const name = spec ? tr(spec[2]) : English;
      const family = spec?.[3]?.split(" ")[0] || (extra && [...extra.plain].slice(13,19).join("").toUpperCase());
      const details = [extra ? "XKB" : "", family && /^(QWERTY|QWERTZ|AZERTY)$/.test(family) ? family : "",
        extra && local && !normalize(name).includes(normalize(local)) ? local : ""].filter(Boolean).join(" · ");
      const terms = [name, English, details, spec?.[3], code, lang, display(lang,"language",lang),
        display(lang,"region",country), ...["en","de","fr","es"].flatMap(locale =>
          [display(locale,"region",country), display(locale,"language",lang)])].filter(Boolean);
      return {name,code,extra:!!extra,details,terms:normalize(terms.join(" ")),id:normalize(code)};
    }).sort((a,b)=>Number(a.extra)-Number(b.extra) || collator.compare(a.name,b.name));
    language = ui;
    return catalog;
  }
  function find(text,selected) {
    const query = normalize(text), words = query.split(" ");
    const rank = entry => query ? entry.id===query ? -3 : normalize(entry.name)===query ? -2
      : entry.id.startsWith(query+" ") ? -1 : 0 : entry.code===selected ? -1 : 0;
    return all().filter(entry=>words.every(word=>entry.terms.includes(word)))
      .sort((a,b)=>rank(a)-rank(b));
  }
  return {all,find};
})();

function layoutOptions() {
  return KeyboardCatalog.all().map(r=>[r.name+" · "+r.code,r.code]);
}
function layoutName(code=opts[layoutKey()] || "ES") {
  return KeyboardCatalog.all().find(r=>r.code===code)?.name || code;
}

// Reuse the same search in setup, target selection, Settings and the live keyboard.
// The query stays inside the current sheet and never enters the HID stream.
function layoutList(parent,selected,onPick,query="") {
  const search = el("input",null,"toolInput");
  search.id="layoutSearch";
  search.type="search";
  search.value=query;
  search.placeholder=tr("Buscar por idioma, país o distribución");
  search.setAttribute("aria-label",search.placeholder);
  Object.assign(search,{maxLength:80,autocomplete:"off",autocapitalize:"off",spellcheck:false});
  search.setAttribute("autocorrect","off");
  const results=el("div",null,"layoutList"), count=el("div",null,"layoutCount");
  results.id="layoutResults";
  count.setAttribute("role","status");
  search.setAttribute("aria-controls",results.id);
  const hint=el("p",tr("Los mapas XKB requieren la misma distribución en el equipo remoto. Algunas teclas pueden variar según el sistema."),"layoutHint");
  parent.append(search,count,results,hint);
  function filter() {
    const rows=KeyboardCatalog.find(search.value,selected);
    count.textContent=rows.length ? tr("Distribuciones disponibles · {0}",rows.length) : tr("No se encontró ninguna distribución.");
    results.replaceChildren(...rows.map(({code,name,details})=>{
      const chosen=code===selected, item=btn("",()=>onPick(code),"layoutOption");
      item.dataset.layout=code;
      item.setAttribute("aria-pressed",String(chosen));
      const caption=el("span",name,"grow");
      if (details) caption.append(el("span",details,"sub"));
      item.append(el("span",code,"layoutCode"),caption);
      if (chosen) item.insertAdjacentHTML("beforeend",icon("check"));
      return item;
    }));
    results.scrollTop=0;
    hint.hidden=!rows.some(r=>r.extra);
  }
  search.oninput=filter;
  parent.onkeydown=event=>{
    if (event.isComposing) return;
    if (event.key==="Enter" && event.target===search) {
      event.preventDefault();
      if (!event.repeat) results.firstElementChild?.click();
    } else if (event.key==="ArrowDown" || event.key==="ArrowUp") {
      event.preventDefault();
      const next=event.key==="ArrowDown" ? event.target===search ? results.firstElementChild :
        event.target.nextElementSibling : event.target===search ? null : event.target.previousElementSibling || search;
      next?.focus();
    }
  };
  filter();
  if (desktopClient) search.focus({preventScroll:true});
}
function layoutPicker(initial=opts[layoutKey()] || "ES",pick=setLayout) {
  let code=initial;
  const host=el("div",null,"layoutChooser");
  const toggle=row("keyboard",tr("Teclado remoto"),"",expand);
  toggle.id="targetLayout";
  toggle.setAttribute("aria-controls","layoutChooser");
  host.id="layoutChooser";
  section.append(host);
  const detail=el("div",null,"sub");
  toggle.querySelector(".grow").append(detail);
  function update(value) {
    code=value;
    detail.textContent=layoutName(code)+" · "+code;
    toggle.dataset.current=code;
    toggle.setAttribute("aria-expanded","false");
    host.hidden=true;
    host.onkeydown=null;
    host.replaceChildren();
  }
  function expand() {
    if (!host.hidden) return update(code);
    host.hidden=false;
    toggle.setAttribute("aria-expanded","true");
    layoutList(host,code,value=>{
      pick(value);
      update(value);
      toggle.focus({preventScroll:true});
      toggle.scrollIntoView({block:"nearest"});
    });
    toggle.scrollIntoView({block:"start"});
  }
  update(initial);
  return update;
}
function showLayoutPicker(query="") {
  sheet(tr("Teclado remoto"),"layouts");
  const box=el("div",null,"layoutChooser");
  section.append(box);
  layoutList(box,opts[layoutKey()] || "ES",code=>{
    setLayout(code);
    dismiss();
    toast(layoutName(code)+tr(" · usa la misma distribución en el ordenador"));
  },typeof query==="string" ? query : "");
}

function openSpecialCharacters() {
  if (!online || !keys) return;
  dismiss();
  if (full) focusMode(false);
  keys.clearLatches();
  symbolMode=true;
  keyboard(true);
}
function specialCharacterPanel(layout) {
  const glyphs=Keys.symbols(layout,targetOS);
  const panel=el("div",null,"symbolPanel"), grid=el("div",null,"symbolGrid");
  grid.id="symbolGrid";
  grid.setAttribute("role","group");
  grid.setAttribute("aria-label",tr("Caracteres especiales"));
  for (const c of glyphs) {
    const key=btn(c,()=>typeSymbol(c),"key");
    key.dataset.symbol=c;
    grid.append(key);
  }
  const arrows=el("div",null,"symbolArrows");
  function scrollButton(name,dir) {
    const b=btn(dir<0?"↑":"↓",()=>grid.scrollBy({top:dir*(grid.clientHeight+4)}),"key");
    b.setAttribute("aria-label",name);
    b.setAttribute("aria-controls",grid.id);
    arrows.append(b);
    return b;
  }
  const up=scrollButton(tr("Caracteres anteriores"),-1),down=scrollButton(tr("Más caracteres"),1);
  const update=()=>{
    up.disabled=grid.scrollTop<1;
    down.disabled=grid.scrollTop+grid.clientHeight>=grid.scrollHeight-1;
  };
  grid.onscroll=update;
  symbolSize.observe(grid);
  panel.append(grid,arrows);
  return panel;
}
const symbolSize=new ResizeObserver(entries=>entries.forEach(({target})=>target.onscroll?.()));
