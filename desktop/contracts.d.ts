// Wire contracts shared by the isolated preload, main process and desktop scripts.
// The renderer may send malformed data. Main validates every argument at runtime.
type DesktopLanguage = "en" | "es" | "de" | "fr";
type DesktopButton = "left" | "right" | "middle" | "up" | "down";
type AgentTask =
  | { name: "screen" }
  | { name: "click"; x: number; y: number; button: "left" | "right" | "middle" }
  | { name: "press"; codes: string[] };
type AgentResult = boolean | string;
interface AgentGrant {
  url: string;
  token: string;
  control: boolean;
  expires: number;
  permit: number;
}
type AgentResponse = AgentGrant | { unavailable: true } | { cancelled: true };
type AgentArgs = [ticket: string, task: AgentTask, deadline: number, permit: number];
type LinkEvent =
  | [event: "progress", written: number, total: number]
  | [event: "socket", id: number, kind: "open" | "text" | "bin" | "close" | "error", detail: number | string];
type MainEvent =
  | LinkEvent
  | [event: "updateRollback"]
  | [event: "updateProgress", written: number, total: number]
  | [event: "reply", id: number, value: unknown, error: string]
  | [event: "agentTool", ...args: AgentArgs]
  | [event: "agentStopped" | "desktopReset" | "desktopExitFull" | "background" | "refit" | "release"];
interface ToMain {
  "app:request": [message: string];
  "app:language": [language: DesktopLanguage];
  "app:agentReply": [ticket: string, result: AgentResult];
  "app:socket": [id: number, route: string];
  "app:drop": [id: number];
  "app:send": [id: number, value: string, binary: boolean];
}
interface RendererBridge {
  firstId(): number;
  setLanguage(...args: ToMain["app:language"]): void;
  post(...args: ToMain["app:request"]): void;
  agentReply(...args: ToMain["app:agentReply"]): void;
  socket(...args: ToMain["app:socket"]): void;
  drop(...args: ToMain["app:drop"]): void;
  send(...args: ToMain["app:send"]): void;
  onEvent(callback: (...args: MainEvent) => void): void;
}

// Each request names an operation, never a local path or a network route.
interface ProbeOptions {
  host: string;
  provider?: "gl" | "jet" | "auto";
  pin?: string;
  allowHttp?: boolean;
}
type GLCommand = {op: "gl"} & (
  | {action: "identity" | "info" | "stream" | "params" | "capability" | "atx" | "finger" | "wol" | "keymaps" |
      "fingerClick" | "edid" | "edidList" | "resetUSB" | "ocr" | "resetVideo" | "resetHid"}
  | {action: "setEdid"; edid: string}
  | {action: "wake"; mac: string}
  | {action: "power"; button: string}
  | {action: "video"; fps: number; kbps: number}
  | {action: "privacy"; value: boolean}
  | {action: "print"; text: string; keymap?: string}
);
type RemoteMedia = {op: "remote"; name: string; url: string; insecure?: boolean};
type Transfer = {op: "upload"} | {op: "download"; name: string} | RemoteMedia;
type Login = {op: "login" | "complete"; user?: string; pass?: string};
type LinkCommand =
  | Login | GLCommand | RemoteMedia
  | {op: "remove"; name: string}
  | {op: "enable"; key: string; value?: boolean}
  | {op: "disc"; name: string; disk?: boolean}
  | {op: "otg" | "fec" | "state" | "mount" | "eject" | "ejectDisc"};
type ExportPayload = {type: "png" | "webm" | "bin"; data: string};
type DesktopCommand = {id?: number} & (
  | LinkCommand | Transfer
  | {op: "updateReady" | "updateInfo" | "checkUpdate" | "downloadUpdate"}
  | {op: "cameraSensor" | "vibrate" | "quit" | "loadJSON" | "newSession" | "agentStop" |
      "active" | "refreshDisplay" | "resetZoom" | "disconnect"}
  | {op: "console"}
  | {op: "clipboardText"}
  | {op: "layout"; show: boolean}
  | {op: "saveJSON"; text: string; report?: boolean}
  | {op: "agentStart"; control?: boolean}
  | {op: "fullscreen"; value: boolean}
  | {op: "forget"; host: string}
  | {op: "route"; host: string; provider: "gl" | "jet"}
  | ({op: "probe"} & ProbeOptions)
  | ({op: "export"} & ExportPayload)
);
