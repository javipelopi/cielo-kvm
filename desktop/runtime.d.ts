// Only the Electron APIs used by Cielo. The packaged runtime is pinned by
// mac/package.py and is not installed during client builds.
interface Preventable { preventDefault(): void }
interface DesktopContents {
  mainFrame: object;
  getURL(): string;
  isDestroyed(): boolean;
  send(channel: "app:event", ...args: MainEvent): void;
  setIgnoreMenuShortcuts(ignore: boolean): void;
  setWindowOpenHandler(handler: () => {action: "deny"}): void;
  on(name: "will-navigate" | "will-attach-webview" | "render-process-gone" | "page-title-updated",
    listener: (event: Preventable) => void): void;
}
interface SenderEvent {sender: DesktopContents; senderFrame: object | null}
interface DesktopWindow {
  webContents: DesktopContents;
  setTitle(title: string): void;
  setFullScreen(visible: boolean): void;
  isVisible(): boolean;
  isFocused(): boolean;
  isMinimized(): boolean;
  isDestroyed(): boolean;
  close(): void;
  destroy(): void;
  show(): void;
  loadURL(url: string): Promise<void>;
  once(name: "ready-to-show", handler: () => void): void;
  on(name: "blur" | "minimize" | "restore" | "leave-full-screen" | "close" | "closed",
    handler: (event: Preventable) => void): void;
}
interface WindowSettings {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  title: string;
  icon: string;
  show: boolean;
  backgroundColor: string;
  autoHideMenuBar: boolean;
  webPreferences: {
    preload: string;
    sandbox: true;
    contextIsolation: true;
    nodeIntegration: false;
    webSecurity: true;
    webviewTag: false;
    devTools: false;
    backgroundThrottling: false;
    spellcheck: false;
  };
}
interface FilePicker {
  title: string;
  filters?: {name: string; extensions: string[]}[];
}
type MenuEntry =
  | {type: "separator"}
  | {label: string; submenu: MenuEntry[]}
  | {label: string; role: "about" | "hide" | "unhide" | "quit" | "undo" | "redo" | "cut" |
      "copy" | "paste" | "selectAll" | "minimize" | "zoom" | "close"}
  | {label: string; click: (item: unknown, window?: DesktopWindow) => void};
interface ElectronMain {
  clipboard: {readText(): Promise<string>};
  BrowserWindow: {
    new(settings: WindowSettings): DesktopWindow;
    fromWebContents(contents: DesktopContents): DesktopWindow | null;
  };
  app: {
    commandLine: {appendSwitch(name: string): void};
    setName(name: string): void;
    setAppUserModelId(id: string): void;
    getPath(name: "userData"): string;
    getLocale(): string;
    whenReady(): Promise<void>;
    quit(): void;
    exit(status: number): void;
    on(name: "window-all-closed", handler: () => void): void;
  };
  Menu: {
    setApplicationMenu(menu: object): void;
    buildFromTemplate(entries: MenuEntry[]): object;
  };
  dialog: {
    showOpenDialog(window: DesktopWindow, options: FilePicker & {properties: ["openFile"]}):
      Promise<{canceled: boolean; filePaths: string[]}>;
    showSaveDialog(window: DesktopWindow, options: FilePicker & {defaultPath: string}):
      Promise<{canceled: boolean; filePath?: string}>;
    showMessageBox(window: DesktopWindow, options: {
      type: "warning"; defaultId: 0; cancelId: 0; buttons: string[];
      message: string; detail: string; signal?: AbortSignal;
    }): Promise<{response: number}>;
    showErrorBox(title: string, message: string): void;
  };
  shell: {openExternal(url: string): Promise<void>};
  systemPreferences: {
    askForMediaAccess(kind: "camera" | "microphone"): Promise<boolean>;
    subscribeLocalNotification(event: string, callback: () => void): number;
  };
  session: {defaultSession: {
    protocol: {handle(scheme: "https", handler: (req: Request) => Promise<Response>): void};
    setPermissionCheckHandler(handler: (wc: DesktopContents | null, permission: string, origin: string,
      details: {isMainFrame: boolean}) => boolean): void;
    setPermissionRequestHandler(handler: (wc: DesktopContents, permission: string, callback: (allowed: boolean) => void,
      details: {mediaTypes?: string[]; isMainFrame: boolean}) => void): void;
    on(event: "will-download", handler: (event: Preventable) => void): void;
  }};
  powerMonitor: {on(event: "suspend" | "resume" | "lock-screen" | "unlock-screen", handler: () => void): void};
  powerSaveBlocker: {start(type: "prevent-display-sleep"): number; stop(id: number): boolean};
  ipcMain: {on<K extends keyof ToMain>(channel: K, handler: (event: SenderEvent, ...args: ToMain[K]) => void): void};
}
interface ElectronPreload {
  contextBridge: {exposeInMainWorld<K extends keyof PreloadExports>(key: K, value: PreloadExports[K]): void};
  ipcRenderer: {
    send<K extends keyof ToMain>(channel: K, ...args: ToMain[K]): void;
    on(channel: "app:event", handler: (event: unknown, ...args: MainEvent) => void): void;
    removeAllListeners(channel: "app:event"): void;
  };
}
interface PreloadExports {CieloDesktop: true; CieloPlatform: NodeJS.Platform; CieloNative: RendererBridge}
