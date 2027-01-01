// The build prepends the WebAssembly engine and local script models. A worker
// handles just one frame or crop, without access to the app or any URL inputs.
self.onmessage = async ({data}) => {
  try {
    const {width, height, pixels, region} = data;
    if (!(pixels instanceof Uint8Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1 || width * height !== pixels.length || pixels.length > 4000000)
      throw Error();
    const silent = () => {};
    const core = await TesseractCore({TesseractProgress: silent, print: silent, printErr: silent});
    const ptr = core._malloc(pixels.length);
    if (!ptr) throw Error();
    core.HEAPU8.set(pixels, ptr);
    const installed = new Set();
    function engine(names) {
      for (const name of names) {
        if (installed.has(name)) continue;
        installed.add(name);
        const bytes = atob(ocrModels[name]);
        const model = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i++) model[i] = bytes.charCodeAt(i);
        core.FS.writeFile(name + ".traineddata", model);
      }
      const api = new core.TessBaseAPI();
      if (api.Init(".", names.join("+"), 1) !== 0) throw Error();
      api.SetImage(ptr, width, height, 1, width);
      api.SetSourceResolution(150);
      return api;
    }

    // Keep the engine's reading order. Reconstructing lines by sorting x/y
    // alone reverses RTL text and combines independent columns in a terminal.
    const nativeLetter = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
    const {RIL_TEXTLINE: LINE, RIL_WORD: WORD, RIL_SYMBOL: SYMBOL} = core;
    function recognize(api, mode, rect) {
      api.SetPageSegMode(mode);
      if (rect) api.SetRectangle(...rect);
      if (api.Recognize(null) !== 0) throw Error();
      const it = api.GetIterator(), lines = [];
      let count = 0, word, line;
      try {
        do {
          if (it.Empty(SYMBOL)) continue;
          if (++count > 65536) throw Error();
          if (!line || it.IsAtBeginningOf(LINE)) {
            line = {box:it.getBoundingBox(LINE), words:[], confidence:it.Confidence(LINE)};
            lines.push(line);
          }
          if (!word || it.IsAtBeginningOf(WORD)) {
            const {x0,y0,x1,y1} = it.getBoundingBox(WORD);
            const text = it.GetUTF8Text(WORD);
            if (nativeLetter.test(text)) line.script = it.WordRecognitionLanguage();
            word = {text, x:x0/width, y:y0/height, w:(x1-x0)/width, h:(y1-y0)/height, chars:[]};
            if (text && x1>x0 && y1>y0) line.words.push(word);
          }
          const {x0,x1} = it.getBoundingBox(SYMBOL);
          word.chars.push({text:it.GetUTF8Text(SYMBOL), x:x0/width, w:(x1-x0)/width});
        } while (it.Next(SYMBOL));
      } finally {
        core.destroy(it);
      }
      return lines.filter(line=>line.words.length);
    }

    // Sparse detection works for menus and floating labels. On a terminal
    // it can split a single path or address across multiple "lines". Check
    // the layout before decoding and keep dense, adjacent runs in one block.
    function fragmentedRows(api) {
      api.SetPageSegMode(core.PSM_SPARSE_TEXT);
      const page = api.AnalyseLayout();
      if (!core.getPointer(page)) return false;
      core.destroy(page);
      const it = api.GetIterator();
      let prior, fragments=0, total=0;
      try {
        do {
          if (it.Empty(LINE)) continue;
          const box = it.getBoundingBox(LINE);
          if (prior) {
            const h = Math.min(prior.y1-prior.y0,box.y1-box.y0);
            const overlap = Math.min(prior.y1,box.y1)-Math.max(prior.y0,box.y0);
            const gap = Math.max(prior.x0,box.x0)-Math.min(prior.x1,box.x1);
            if (overlap>h/2 && gap>=0 && gap<h*4) fragments++;
          }
          prior=box;
          total++;
        } while (it.Next(LINE));
      } finally {
        core.destroy(it);
      }
      return fragments>=6 && fragments>total/3;
    }

    // A single Latin model reads mixed European languages without choosing
    // a locale. Running every model over every word both slows down dense
    // screens and tends to replace accented letters with ASCII lookalikes.
    const latin = engine(["Latin"]);
    const first = region || fragmentedRows(latin) ? core.PSM_SINGLE_BLOCK : core.PSM_SPARSE_TEXT;
    const full = [0,0,width,height];
    let lines = recognize(latin, first, first===core.PSM_SINGLE_BLOCK ? full : undefined);
    if (!lines.length && first!==core.PSM_SINGLE_BLOCK)
      lines = recognize(latin, core.PSM_SINGLE_BLOCK, full);
    const weak = lines.filter(line=>line.confidence < 75 &&
      (line.confidence < 60 || !line.words.some(w=>/[^\x00-\x7F]/u.test(w.text))));
    if (!lines.length || weak.length) {
      const other = engine(Object.keys(ocrModels).filter(name=>name!=="Latin"));
      if (!lines.length) lines = recognize(other, first);
      let recent, script;
      // Retry only uncertain lines, with a margin for ascenders and accents.
      for (const line of weak) {
        const {x0,y0,x1,y1} = line.box;
        const pad = Math.max(2,Math.round((y1-y0)*0.22));
        const x = Math.max(0,x0-pad), y = Math.max(0,y0-pad);
        const rect = [x,y,Math.min(width,x1+pad)-x,Math.min(height,y1+pad)-y];
        // On a page of similar lines, reuse the last successful script first.
        const single = api=>recognize(api,core.PSM_SINGLE_LINE,rect)[0];
        let alt = recent && single(recent);
        if (!alt?.script || alt.confidence < 80) alt = single(other);
        if (!alt?.script || alt.confidence <= Math.max(35,line.confidence)) continue;
        if (script!==alt.script) {
          if (recent) { recent.End(); core.destroy(recent); }
          script = alt.script;
          recent = engine([script]);
        }
        // A mixed recognizer can mistake an RTL word for a string of digits
        // or return separate pieces in opposite directions.
        if (script==="Hebrew" || script==="Arabic") {
          const rtl = single(recent);
          if (rtl?.script && rtl.confidence>=alt.confidence-5) alt = rtl;
        }
        line.words = alt.words;
      }
    }
    const words = [];
    let length = 0;
    for (const [index,line] of lines.entries()) {
      for (const w of line.words) {
        if ((length+=w.text.length)>65536 || words.length>=8192) throw Error();
        const prev = words.at(-1);
        // Tesseract may return a separate word per glyph. Preserve spaces
        // in Korean and at boundaries between Latin and Asian text.
        if (prev && prev.line===index) {
          const pair = prev.text+w.text;
          if (/[\p{Script=Thai}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(pair)) {
            const threshold = /[\p{Script=Hangul}\p{Script=Latin}]/u.test(pair) ? 0.24 : 0.8;
            w.gap = (w.x-prev.x-prev.w)*width > Math.max(prev.h,w.h)*height*threshold ? " " : "";
          }
        }
        words.push({...w,line:index});
      }
    }
    self.postMessage({words});
  } catch {
    self.postMessage({error:true});
  }
};
