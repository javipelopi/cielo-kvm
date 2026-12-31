// The client build prepends the pinned LSTM-only Tesseract core and English
// model. This one-shot worker has no bridge, URL inputs or external assets.
// The renderer terminates it after every result, cancellation or timeout.
self.onmessage = async ({data}) => {
  try {
    const {width, height, pixels} = data;
    if (!(pixels instanceof Uint8Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1 || width * height !== pixels.length || pixels.length > 4000000)
      throw Error();
    const silent = () => {};
    const core = await TesseractCore({TesseractProgress: silent, print: silent, printErr: silent});
    const bytes = atob(englishModel);
    const model = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) model[i] = bytes.charCodeAt(i);
    core.FS.writeFile("eng.traineddata", model);
    const api = new core.TessBaseAPI();
    if (api.Init(".", "eng", 1) !== 0) throw Error();
    const ptr = core._malloc(pixels.length);
    if (!ptr) throw Error();
    core.HEAPU8.set(pixels, ptr);
    api.SetImage(ptr, width, height, 1, width);
    api.SetSourceResolution(150);
    api.SetPageSegMode(6); // A user-selected block, including a single line.
    const text = api.GetUTF8Text();
    if (typeof text !== "string" || text.length > 65536) throw Error();
    self.postMessage({text: text.replace(/\n$/, "")});
  } catch {
    self.postMessage({error: true});
  }
};
