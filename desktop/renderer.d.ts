// The shared page loads first. Only this subset of its API is used on desktop.
interface SessionInput {
  status(): string;
  button(name: DesktopButton, down: boolean): boolean;
  releaseAll(): void;
}
declare const CieloNative: RendererBridge;
declare const CieloPlatform: NodeJS.Platform;
declare const CieloI18n: {language: DesktopLanguage};
declare const LiveKeyboard: {readonly busy: boolean};
declare const CieloTuning: {turned(): boolean; button(name: DesktopButton): DesktopButton};
declare const section: HTMLElement;
declare let online: boolean, demo: boolean, full: boolean, activeView: string, epoch: number;
declare let actual: {video?: boolean}, hid: SessionInput, call: object | undefined, writingText: boolean;
declare let keys: {
  held: Set<string>;
  latched: Set<string>;
  combo(codes: string[]): boolean;
  physical(code: string, down: boolean): void;
};
declare function movePointer(x: number, y: number): boolean;
declare function receive(type: string, ...args: unknown[]): void;
declare function focusMode(enabled: boolean): void;
declare function $(id: "remote"): HTMLVideoElement;
declare function $(id: "host"): HTMLInputElement;
declare function el<K extends keyof HTMLElementTagNameMap>(tag: K, content?: string, cls?: string): HTMLElementTagNameMap[K];
declare function btn(label: string, callback: (button: HTMLButtonElement) => void, cls?: string): HTMLButtonElement;
declare function row(icon: string, title: string, help: string, callback: () => void): HTMLElement;
declare function sheet(title: string, id: string): void;
declare function toast(message: string): void;
declare function heading(title: string): void;
declare function p(text: string): void;
declare function dismiss(): void;
declare function request(op: "agentStart", args: {control: boolean}): Promise<AgentResponse>;
declare function post(op: "agentStop"): void;
declare var desktopLabel: (key: LabelKey) => string;
declare var openAgentSettings: () => void;
declare var agentEvent: (event: "agentTool" | "agentStopped", args: AgentArgs | [], mouseBusy: boolean) => void;
