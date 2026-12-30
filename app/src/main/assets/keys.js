/* Cielo • Physical HID positions with legends for Mac and Windows.
 * Select the same input source on the remote machine. The KVM is a physical
 * keyboard to the host: changing legends here does not change OS settings.
 */
(function (host) {
  "use strict";
  const tr = globalThis.tr || (text => text);
  const isModifier = (key) => /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(key);
  const valid = (key) => typeof key === "string" && /^[a-zA-Z][a-zA-Z0-9]{0,31}$/.test(key);

  // Layers follow physical USB positions, independent of the characters printed
  // on the client's keyboard. Spaces in a layer stand for unmapped positions.
  // Primary variants use standard Windows and Apple input sources such as
  // French AZERTY, Italian Pro and Swedish Pro. Reference key positions:
  // Unicode CLDR 42 keyboards/{windows,osx} and VS Code keyboardLayouts.
  // Backquote and IntlBackslash are the physical positions on an ISO board.
  const digits = "1234567890";
  const codes = [
    "Backquote", ...Array.from(digits, n => "Digit"+n), "Minus", "Equal",
    ...Array.from("QWERTYUIOP", c => "Key"+c), "BracketLeft", "BracketRight",
    ...Array.from("ASDFGHJKL", c => "Key"+c), "Semicolon", "Quote", "Backslash",
    "IntlBackslash", ...Array.from("ZXCVBNM", c => "Key"+c), "Comma", "Period", "Slash",
  ];
  const qwerty = "qwertyuiopasdfghjklzxcvbnm", qwertz = "qwertzuiopasdfghjklyxcvbnm";
  const azerty = "azertyuiopqsdfghjklwxcvbn,";
  // Group punctuation separately to make variants with shared letter rows compact.
  function layer(marks, numbers, letters) {
    return marks[0]+numbers+marks.slice(1,3)+letters.slice(0,10)+marks.slice(3,5)+
      letters.slice(10,19)+marks.slice(5,9)+letters.slice(19)+marks.slice(9);
  }
  const profile = (plain, upper, numbers, opts = {}) => ({
    plain:layer(plain,opts.digits || digits,opts.letters || qwerty),
    shift:layer(upper,numbers,opts.upper || (opts.letters || qwerty).toUpperCase()),
    ...opts
  });
  const intl = '!"#$%&/()=', usShift = '!@#$%^&*()', accentKeys = "´\u0060¨^~";
  const braces = {Digit7:"{",Digit8:"[",Digit9:"]",Digit0:"}"};
  const macBraces = {Digit5:"[",Digit6:"]",Digit7:"|",Digit8:"{",Digit9:"}"};
  const euro = {KeyE:"€"}, currency = {...euro,Digit2:"@",Digit3:"£",Digit5:"€"};
  const accented = {KeyA:"á",KeyE:"é",KeyI:"í",KeyO:"ó",KeyU:"ú"};
  const upper = map => Object.fromEntries(Object.entries(map).map(([k,v])=>[k,v.toUpperCase()]));
  const macIntl = {KeyC:"ç",KeyO:"ø",KeyA:"å",KeyR:"®",KeyG:"©",KeyM:"µ",KeyB:"∫",
    KeyV:"√",KeyD:"∂",KeyF:"ƒ",KeyP:"π",Period:"≥",Comma:"≤",Slash:"÷",Equal:"≠"};
  const macUS = {alt:{...macIntl,KeyW:"∑",KeyQ:"œ",KeyE:"´",KeyU:"¨",KeyI:"^",KeyN:"~",
    Backquote:"\u0060",KeyS:"ß",Quote:"æ",KeyY:"¥",Semicolon:"…",Minus:"–",KeyX:"≈",KeyL:"¬",
    Digit1:"¡",Digit2:"™",Digit3:"£",Digit4:"¢",Digit5:"∞",Digit6:"§",Digit7:"¶",Digit8:"•",
    Digit9:"ª",Digit0:"º",BracketLeft:"“",BracketRight:"‘",Backslash:"«",KeyZ:"Ω"},
    altShift:{Digit2:"€",Digit8:"°",Minus:"—",Equal:"±",KeyQ:"Œ",KeyO:"Ø",KeyA:"Å",KeyC:"Ç",
      Quote:"Æ",BracketLeft:"”",BracketRight:"’",Backslash:"»",Slash:"¿"},altDead:accentKeys};
  const us = profile("\u0060-=[];'\\ ,./",'~_+{}:"| <>?',usShift,{iso:false,mac:macUS});
  const swiss = (plain, shifted) => profile(plain,shifted,'+"*ç%&/()=',{
    letters:qwertz, dead:accentKeys,
    alt:{...euro,Digit1:"¦",Digit2:"@",Digit3:"#",Digit4:"°",Digit5:"§",Digit6:"¬",Digit7:"|",
      Digit8:"¢",Minus:"´",BracketLeft:"[",BracketRight:"]",Quote:"{",Backslash:"}",Equal:"~",IntlBackslash:"\\"},
    mac:{alt:{...euro,...macBraces,Digit1:"±",Digit3:"#",Digit4:"Ç",Digit0:"≠",KeyG:"@",KeyN:"~",
      KeyQ:"œ",KeyO:"ø",KeyA:"å",KeyS:"ß",KeyP:"π",KeyC:"©",KeyV:"√",KeyM:"µ",KeyR:"®",
      Quote:"æ",KeyX:"≈",Minus:"¿",Equal:"´",Comma:"«",Period:"…",Slash:"–"},
      altShift:{Digit7:"\\",KeyQ:"Œ",KeyO:"Ø",KeyA:"Å",Quote:"Æ",Comma:"»",Period:"÷",Slash:"—"}}
  });
  const nordicPC = {...currency,...braces,Digit4:"$",KeyM:"µ",BracketRight:"~"};
  const nordicApple = {Digit3:"£",Digit7:"|",Digit8:"[",Digit9:"]",Digit5:"∞",Digit6:"§",Digit1:"©",
    BracketRight:"~",KeyE:"é",KeyU:"ü",KeyC:"ç",KeyO:"œ",KeyS:"ß",KeyR:"®",KeyP:"π",Period:"…",Slash:"–"};
  const nordicShift = {Digit7:"\\",Digit8:"{",Digit9:"}",KeyE:"É",KeyU:"Ü",KeyC:"Ç",KeyO:"Œ",Slash:"—"};
  const nordic = (plain,upper,alt,mac) => profile(plain,upper,'!"#¤%&/()=',{
    dead:accentKeys,alt:{...nordicPC,...alt},mac
  });
  const swedish = nordic("§+´å¨öä'<,.-","½?\u0060Å^ÖÄ*>;:_",{Minus:"\\",IntlBackslash:"|"},{
    ...profile("§+´å¨öä'<,.-","°?\u0060Å^ÖÄ*>;:_",'!"#€%&/()='),
    alt:{...nordicApple,Digit2:"@",Digit4:"$",Semicolon:"ø",Quote:"æ"},
    altShift:{...nordicShift,Semicolon:"Ø",Quote:"Æ"}
  });
  const polish = {KeyA:"ą",KeyC:"ć",KeyE:"ę",KeyL:"ł",KeyN:"ń",KeyO:"ó",KeyS:"ś",KeyX:"ź",KeyZ:"ż"};
  function remapUS(letters,marks,upper,shifted) {
    const variant=profile(marks,shifted,usShift,{letters,upper,iso:false});
    const move = map=>Object.fromEntries(Object.entries(map).map(([code,c]) =>
      [codes[variant.plain.indexOf(us.plain[codes.indexOf(code)])],c]));
    variant.mac={...macUS,alt:move(macUS.alt),altShift:move(macUS.altShift)};
    return variant;
  }
  const layouts = {
    ES:profile("º'¡\u0060+ñ´ç<,.-","ª?¿^*Ñ¨Ç>;:_",'!"·$%&/()=',{
      dead:accentKeys,
      alt:{...euro,Digit1:"|",Digit2:"@",Digit3:"#",Digit4:"~",Digit5:"€",Digit6:"¬",Backquote:"\\",
        BracketLeft:"[",BracketRight:"]",Quote:"{",Backslash:"}"},
      mac:{alt:{...euro,Digit1:"|",Digit2:"@",Digit3:"#",Digit4:"¢",Digit5:"∞",Digit6:"¬",Digit7:"÷",
        Digit8:"“",Digit9:"”",Digit0:"≠",Backquote:"\\",BracketLeft:"[",BracketRight:"]",Semicolon:"~",
        Quote:"{",Backslash:"}",KeyQ:"œ",KeyW:"æ",KeyR:"®",KeyY:"¥",KeyO:"ø",KeyP:"π",KeyA:"å",KeyC:"©",
        KeyV:"√",KeyB:"ß",KeyM:"µ",KeyJ:"§",KeyH:"™",KeyD:"∂",Period:"…",Slash:"–"},
        altShift:{Digit4:"£",Digit5:"‰",Digit8:"‘",Digit9:"’",Digit0:"≈",KeyQ:"Œ",KeyW:"Æ",KeyO:"Ø",
          KeyA:"Å",Quote:"«",Backslash:"»",Backquote:"°",Slash:"—"}}
    }),
    CH:swiss("§'^ü¨öä$<,.-","°?\u0060è!éà£>;:_"),
    US:us,
    GB:profile("\u0060-=[];'#\\,./","¬_+{}:@~|<>?",'!"£$%^&*()',{
      alt:{...accented,Digit4:"€",Backquote:"¦"},altShift:upper(accented),
      mac:{...profile("§-=[];'\\\u0060,./",'±_+{}:"|~<>?','!@£$%^&*()'),
        alt:{...macUS.alt,Digit2:"€",Digit3:"#",Backquote:"",IntlBackslash:"\u0060"},
        altShift:{...macUS.altShift,Digit2:"™"},altDead:accentKeys}
    }),
    DE:profile("^ß´ü+öä#<,.-","°?\u0060Ü*ÖÄ'>;:_",'!"§$%&/()=',{
      letters:qwertz,dead:"^\u0060´",
      alt:{...euro,...braces,KeyQ:"@",Digit2:"²",Digit3:"³",Minus:"\\",BracketRight:"~",IntlBackslash:"|",KeyM:"µ"},
      altShift:{Minus:"ẞ"},
      mac:{alt:{...euro,...macBraces,KeyL:"@",KeyU:"¨",KeyN:"~",KeyS:"‚",KeyQ:"«",KeyW:"∑",KeyR:"®",
        KeyO:"ø",KeyP:"π",KeyA:"å",KeyG:"©",KeyX:"≈",KeyC:"ç",KeyV:"√",KeyM:"µ",Semicolon:"œ",Quote:"æ",
        Digit1:"¡",Digit2:"“",Digit3:"¶",Digit4:"¢",Digit0:"≠",Period:"…",Slash:"–"},
        altShift:{Digit7:"\\",Digit4:"£",Digit2:"”",KeyQ:"»",KeyO:"Ø",KeyA:"Å",KeyC:"Ç",
          Semicolon:"Œ",Quote:"Æ",Period:"÷",Slash:"—"},dead:accentKeys}
    }),
    FR:profile("²)=^$mù*<;:!"," °+¨£M%µ>./§",digits,{
      letters:azerty,upper:"AZERTYUIOPQSDFGHJKLWXCVBN?",digits:"&é\"'(-è_çà",dead:"^¨",altDead:"~\u0060",
      alt:{...euro,Digit2:"~",Digit3:"#",Digit4:"{",Digit5:"[",Digit6:"|",Digit7:"\u0060",
        Digit8:"\\",Digit9:"^",Digit0:"@",Minus:"]",Equal:"}",BracketRight:"¤"},
      mac:{...profile("@)-^$mù\u0060<;:=","#°_¨*M%£>./+",digits,{
        letters:azerty,upper:"AZERTYUIOPQSDFGHJKLWXCVBN?",digits:"&é\"'(§è!çà"}),
        dead:accentKeys,altDead:accentKeys,
        alt:{Digit2:"ë",Digit5:"{",Digit6:"¶",Digit7:"«",Digit8:"¡",Digit9:"Ç",Digit0:"ø",
          KeyQ:"æ",KeyO:"œ",KeyE:"ê",KeyR:"®",KeyN:"~",KeyB:"ß",KeyC:"©",KeyM:"∞",
          Minus:"}",BracketRight:"€",Semicolon:"µ",Quote:"Ù",Comma:"…",Period:"÷",Slash:"≠"},
        altShift:{Digit1:"´",Digit5:"[",Minus:"]",Digit7:"»",KeyL:"|",Period:"\\",KeyQ:"Æ",KeyO:"Œ",Slash:"±"}}
    }),
    IT:profile("\\'ìè+òàù<,.-","|?^é*ç°§>;:_",'!"£$%&/()=',{
      alt:{...euro,Digit5:"€",BracketLeft:"[",BracketRight:"]",Semicolon:"@",Quote:"#"},
      altShift:{BracketLeft:"{",BracketRight:"}"},
      mac:{alt:{...euro,Digit1:"«",Digit5:"~",Digit7:"÷",Digit8:"´",Digit9:"\u0060",Digit0:"≠",
        BracketLeft:"[",BracketRight:"]",Semicolon:"@",Quote:"#",KeyU:"¨",KeyO:"ø",KeyA:"å",
        KeyS:"ß",KeyR:"®",KeyC:"©",KeyY:"æ",Comma:"…",Period:"•",Slash:"–"},
        altShift:{Digit1:"»",Digit5:"‰",BracketLeft:"{",BracketRight:"}",KeyW:"À",KeyE:"È",KeyR:"Ì",
          KeyT:"Ò",KeyY:"Æ",KeyU:"Ù",KeyO:"Ø",KeyA:"Å",Slash:"—"},altDead:"¨´\u0060"}
    }),
    PT:profile("\\'«+´çº~<,.-","|?»*\u0060Çª^>;:_",intl,{
      dead:accentKeys,alt:{...currency,...braces,Digit4:"§",BracketLeft:"¨"},
      mac:{...profile("§'+º´ç~\\<,.-","±?*ª\u0060Ç^|>;:_",intl),
        alt:{Digit2:"@",Digit3:"€",Digit4:"£",Digit5:"‰",Digit7:"÷",Digit8:"[",Digit9:"]",KeyE:"æ",
          KeyQ:"œ",KeyR:"®",KeyC:"©",KeyS:"ß",KeyA:"å",KeyO:"ø",BracketRight:"¨",Period:"…"},
        altShift:{Digit8:"{",Digit9:"}",KeyE:"Æ",KeyQ:"Œ",KeyA:"Å",KeyO:"Ø"}}
    }),
    "CH-FR":swiss("§'^è¨éà$<,.-","°?\u0060ü!öä£>;:_"),
    SE:swedish, FI:swedish,
    DK:nordic("½+´å¨æø'<,.-","§?\u0060Å^ÆØ*>;:_",{Equal:"|",IntlBackslash:"\\"},{
      ...profile("$+´å¨æø'<,.-","§?\u0060Å^ÆØ*>;:_",'!"#€%&/()='),
      alt:{Backslash:"@",KeyI:"|",KeyE:"é",KeyU:"ü",KeyR:"®",KeyG:"©",KeyC:"ç",KeyN:"ñ",KeyS:"ß",
        Semicolon:"ä",Quote:"ö",Digit3:"§",Digit4:"£",Digit8:"[",Digit9:"]",BracketRight:"~"},
      altShift:{...nordicShift,Semicolon:"Ä",Quote:"Ö",KeyN:"Ñ"}
    }),
    NO:nordic("|+\\å¨øæ'<,.-","§?\u0060Å^ØÆ*>;:_",{Equal:"´"},{
      ...profile("'+´å¨øæ@<,.-","§?\u0060Å^ØÆ*>;:_",intl),
      alt:{...nordicApple,Digit4:"€",Semicolon:"ö",Quote:"ä"},
      altShift:{...nordicShift,Semicolon:"Ö",Quote:"Ä"}
    }),
    LATAM:profile("|'¿´+ñ{}<,.-","°?¡¨*Ñ[]>;:_",intl,{
      dead:"´¨\u0060^",alt:{KeyQ:"@",Backquote:"¬",Minus:"\\",BracketRight:"~",Quote:"^",Backslash:"\u0060"},
      mac:{...profile("§'*{}ñ´¿<,.-","±?+[]Ñ¨¡>;:_",intl),
        alt:{KeyQ:"@",KeyE:"€",KeyN:"~",KeyI:"^",Backquote:"\\",Digit1:"|"},dead:accentKeys}
    }),
    PL:{...us,alt:{...polish,KeyU:"€"},altShift:upper(polish),
      mac:{alt:{...polish,Digit3:"€",KeyR:"®",KeyG:"©",KeyU:"¨",KeyI:"^",Backquote:"\u0060",
        KeyW:"∑",Period:"≥",Comma:"≤",Slash:"÷",Equal:"≠",Minus:"–",Semicolon:"…"},
        altShift:{...upper(polish),Digit8:"°",Minus:"—"},altDead:accentKeys}},
    DVORAK:remapUS("',.pyfgcrlaoeuidhtn;qjkxbm","\u0060[]/=s-\\ wvz",'"<>PYFGCRLAOEUIDHTN:QJKXBM',"~{}?+S_| WVZ"),
    COLEMAK:remapUS("qwfpgjluy;arstdhneizxcvbkm","\u0060-=[]o'\\ ,./","QWFPGJLUY:ARSTDHNEIZXCVBKM",'~_+{}O"| <>?'),
  };

  const extras = host.CieloExtraLayouts || {};
  const available = Object.freeze([...new Set([...Object.keys(layouts),...Object.keys(extras)])]);
  const layers = ["plain","shift","alt","altShift"];
  const accents = { "´":"\u0301", "\u0060":"\u0300", "¨":"\u0308", "^":"\u0302", "~":"\u0303",
    "ˇ":"\u030c", "˚":"\u030a", "˘":"\u0306", "¸":"\u0327", "˛":"\u0328", "˙":"\u0307", "˝":"\u030b" };
  const profiles = new Map(), tables = new Map();
  function resolve(name, apple, android = false) {
    if (!available.includes(name)) throw Error(tr("Comprueba el texto y la distribución de teclado."));
    const id = name + (apple ? "-apple" : android ? "-android" : "-pc");
    if (!profiles.has(id)) {
      const builtIn = Object.hasOwn(layouts,name);
      const base = builtIn ? layouts[name] : extras[name];
      const source = apple && base.mac ? {...base,alt:null,altShift:null,...base.mac} : base;
      const rows = layers.map(layer => typeof source[layer] === "string"
        ? Array.from(source[layer]) : codes.map(code=>source[layer]?.[code]));
      const overlay = android && host.AndroidTarget?.overlays?.[name];
      if (overlay) layers.forEach((layer,i) => {
        for (const [code,c] of Object.entries(overlay[layer] || {})) rows[i][codes.indexOf(code)]=c;
      });
      const dead = new Set(source.deadPositions);
      if (!source.deadPositions) rows.forEach((row,i)=>{
        const marks = overlay?.dead?.[i] ?? (i>1 ? source.altDead ?? source.dead : source.dead);
        if (marks) row.forEach((c,j)=>{ if (c && marks.includes(c)) dead.add(48*i+j); });
      });
      profiles.set(id,{rows,dead,iso:source.iso!==false,extra:!builtIn,
        option:!!(apple && base.mac),alt:rows.slice(2).some(row=>row.some(c=>c && c!==" "))});
    }
    return profiles.get(id);
  }

  // Keep only layout data. An input sequence never becomes part of this cache.
  function characterTable(layout,target) {
    const apple = target === "mac" || target === "ipad";
    const android = target === "android" && !!host.AndroidTarget;
    const name = layout + (apple ? "-apple" : android ? "-android" : target === "linux" ? "-linux" : "-pc");
    if (tables.has(name)) return tables.get(name);
    const profile = resolve(layout,apple,android);
    const map = new Map([[" ", [["Space"]]], ["\n", [["Enter"]]], ["\t", [["Tab"]]]]);
    const dead = new Map(), spacing = new Map();
    const alt = profile.option ? "AltLeft" : "AltRight";
    const modifiers = [[],["ShiftLeft"],[alt],[alt,"ShiftLeft"]];
    const compose = target==="linux" || profile.extra;
    profile.rows.forEach((row,i) => row.forEach((c,j) => {
      const code = codes[j];
      if (!c || c === " " || !code || (code==="IntlBackslash" && !profile.iso)) return;
      const chord = [...modifiers[i],code];
      if (profile.dead.has(i*48+j)) {
        if (accents[c] && !dead.has(accents[c])) dead.set(accents[c],chord);
        const literal = compose && c==="˚" ? "°" : c;
        if (!spacing.has(literal)) {
          const quote = compose && (c==="´" ? "'" : c==="¨" ? '"' : "");
          spacing.set(literal,[chord,quote ? chord : ["Space"]]);
          if (quote) spacing.set(quote,[chord,["Space"]]);
        }
      } else if (!map.has(c)) map.set(c,[chord]);
    }));
    for (const [c,chords] of spacing) if (!map.has(c)) map.set(c,chords);
    // Offer only predictable accent combinations. Composing arbitrary Unicode
    // with an unsupported dead key can output two characters instead of one.
    const pairs = compose
      ? {"´":"aceilnorsuyz","\u0060":"aeiou","¨":"aeiouy","^":"aeiou","~":"ano",
          "ˇ":"cdelnrstz","˚":"au","˘":"agu","¸":"cst","˛":"aeiu","˙":"cegz","˝":"ou"}
      : {"´":"aeiouy","\u0060":"aeiou","¨":"aeiouy","^":"aeiou","~":"ano"};
    for (const [mark,bases] of Object.entries(pairs)) {
      const chord = dead.get(accents[mark]);
      if (!chord) continue;
      for (const base of bases+bases.toUpperCase()) {
        const c=(base+accents[mark]).normalize("NFC");
        if (c.length===1 && !map.has(c) && map.has(base)) map.set(c,[chord,...map.get(base)]);
      }
    }
    tables.set(name,map);
    return map;
  }
  class Keys {
    constructor(hid) {
      this.hid = hid;
      this.held = new Set();
      this.latched = new Set();
      this.onChange = null;
      hid.onReset = () => this.reset();
    }

    active(code) {
      return this.held.has(code) || this.latched.has(code);
    }
    changed() {
      if (typeof this.onChange === "function") this.onChange();
    }

    reset() {
      const changed = this.held.size || this.latched.size;
      this.held.clear();
      this.latched.clear();
      if (changed) this.changed();
    }

    releaseAll() {
      this.hid.releaseAll();
      this.reset();
    }

    clearLatches() {
      if (!this.latched.size) return;
      const keys = Array.from(this.latched).reverse();
      this.latched.clear();
      for (const key of keys) if (!this.held.has(key)) this.hid.key(key, false);
      this.changed();
    }

    physical(code, down) {
      if (!valid(code)) return false;
      if (this.held.has(code) === !!down) return true;
      if (down) {
        if (!this.latched.has(code) && this.hid.key(code, true) === false) return false;
        this.held.add(code);
      } else {
        this.held.delete(code);
        if (!this.latched.has(code)) this.hid.key(code, false);
        if (!isModifier(code)) this.clearLatches();
      }
      if (isModifier(code)) this.changed();
      return true;
    }

    tap(code) {
      if (!valid(code)) return false;
      if (!isModifier(code)) return this.chord([code]);
      if (this.latched.has(code)) {
        this.latched.delete(code);
        if (!this.held.has(code)) this.hid.key(code, false);
      } else {
        if (!this.held.has(code) && this.hid.key(code, true) === false) return false;
        this.latched.add(code);
      }
      this.changed();
      return true;
    }

    combo(codes) {
      if (!Array.isArray(codes) || !codes.length || !codes.every(valid)) return false;
      // A preset shortcut is explicit. Remove unrelated sticky modifiers first.
      if (Array.from(this.latched).some((code) => !codes.includes(code))) this.clearLatches();
      return this.chord(codes);
    }

    chord(codes) {
      const pressed = [];
      let ok = true;
      try {
        for (const code of new Set(codes)) {
          if (this.active(code)) continue;
          if (this.hid.key(code, true) === false) {
            ok = false;
            break;
          }
          pressed.push(code);
        }
      } finally {
        for (const code of pressed.reverse()) if (this.hid.key(code, false) === false) ok = false;
        this.clearLatches();
      }
      return ok;
    }

    static get layouts() { return available; }

    static supports(c,layout,target) {
      return available.includes(layout) && characterTable(layout,target).has(c);
    }

    // Every character is planned before any JetKVM text is sent. A missing key
    // must never silently substitute a glyph from another input source.
    static textPlan(text, layout, target) {
      if (typeof text !== "string") throw Error(tr("Comprueba el texto y la distribución de teclado."));
      const map = characterTable(layout,target);
      const plan = [];
      // Retain directly mapped characters, including a Greek numeral sign or
      // Indic letters whose canonical representation uses other code points.
      for (const [group] of text.replace(/\r\n?/g,"\n").matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
        const composed = group.normalize("NFC");
        for (const c of !map.has(group) && map.has(composed) ? composed : group) {
          if (!map.has(c)) throw Error(tr("El texto contiene caracteres que este teclado no puede escribir."));
          plan.push(...map.get(c).map(chord=>chord.slice()));
        }
      }
      return plan;
    }

    static symbols(layout, target) {
      const map = characterTable(layout,target);
      const order = "@#_-.+:/\\|!?$%&*()[]{}<>=,;'\"~^\u0060€£¥¢§°©®™±×÷";
      return [...new Set([...order,...map.keys()])].filter(c => map.has(c) && !/[a-zA-Z0-9\s]/.test(c));
    }

    character(c, layout, target) {
      if (this.held.size) throw Error(tr("Suelta las teclas físicas para enviar un símbolo."));
      if (typeof c !== "string" || [...c].length !== 1 || /[\u0000-\u001f\u007f]/.test(c)) return false;
      return Keys.textPlan(c,layout,target).every(chord => this.combo(chord));
    }

    layout(name, windows = false, android = false) {
      const {rows,iso,option,alt} = resolve(available.includes(name) ? name : "ES",!windows,android);
      const shift = this.active("ShiftLeft") || this.active("ShiftRight");
      const third = (option && this.active("AltLeft")) || this.active("AltRight");
      const layer = (third ? 2 : 0) + (shift ? 1 : 0);
      const key = (code,label,width=1)=>[code,label,width];
      const keys = (start,end) => codes.slice(start,end).map((code,k) => {
        const j=start+k;
        const label = rows[layer][j];
        const fallback = rows[shift ? 1 : 0][j];
        return key(code,label && label!==" " ? label : fallback && fallback!==" " ? fallback : rows[0][j]);
      });
      const altGr = !option && alt;
      return [
        [...keys(0,13),key("Backspace","⌫",1.55)],
        [key("Tab","⇥",1.35),...keys(13,25),...(!iso ? keys(36,37) : [])],
        [...keys(25,iso ? 37 : 36),key("Enter","↵",1.85)],
        [key("ShiftLeft","⇧",1.6),...keys(iso ? 37 : 38,48),key("Delete","⌦",1.4)],
        [
          key("Escape","esc",1.28),
          key("ControlLeft",windows ? "Ctrl" : "⌃",1.35),
          ...(windows
            ? [key("MetaLeft","Win",1.45),key("AltLeft","Alt",1.2)]
            : [key("AltLeft","⌥",1.16),key("MetaLeft","⌘",1.35)]),
          key("Space",altGr ? "␣" : tr("espacio"),altGr ? 2.1 : 4.2),
          ...(altGr ? [key("AltRight","AltGr",1.65)] : []),
          key("ArrowLeft","←"),
          key("ArrowUp","↑"),
          key("ArrowDown","↓"),
          key("ArrowRight","→"),
        ],
      ];
    }
  }
  host.Keys = Keys;
})(window);
