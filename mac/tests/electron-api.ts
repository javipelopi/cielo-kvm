// Check the narrow desktop bindings against the exact Electron release we ship.
// Compare method names and whether callers must await their results. Keep
// Cielo's stricter IPC payloads and menu options out of this comparison.
type Calls<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => infer R
    ? R extends PromiseLike<unknown> ? "async" : "sync"
    : Calls<T[K]>
};
type Matches<Expected, Actual extends Calls<Expected>> = Actual;
type MainAndPreload = Matches<ElectronMain & ElectronPreload, Calls<typeof import("electron")>>;
type WindowCalls = Matches<DesktopWindow, Calls<Electron.BrowserWindow>>;
type ContentCalls = Matches<DesktopContents, Calls<Electron.WebContents>>;
type ClipboardResult = ReturnType<typeof import("electron").clipboard.readText>;
declare const clipboardText: ClipboardResult;
const expectedText: ReturnType<ElectronMain["clipboard"]["readText"]> = clipboardText;
