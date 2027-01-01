interface CieloExports {
  buffer(): Uint8Array;
  ready?: Promise<boolean>;
  cielo_abi?(): number;
  cielo_buffer(): number;
}

declare const module: { exports: unknown };
declare function require(path: "./core.js"): CieloExports;
declare var tr: (source: string, ...args: unknown[]) => string;
type Translation = readonly [english: string, german: string, french: string];
interface Locale {
  readonly names: Readonly<Record<string, string>>;
  readonly language: string;
  readonly preference: string;
  systemLanguage(): string;
  add(entries: Record<string, Translation>): void;
  choose(value: string): boolean;
}
declare var CieloI18n: Locale;
interface NativeHost {
  post(data: string): void;
  socket(id: number, path: string): void;
  send(id: number, data: string, binary: boolean): void;
  drop(id: number): void;
  deviceFeatures?(): string;
  displayPixels?(): string | null;
  firstId?(): number;
  setLanguage?(language: string): void;
  keepDisplay(state: string): void;
  takeDisplay(): string | null;
  takeShortcut(): string | null;
}
interface CameraOptions { quality?: string; device?: string; facing?: string }
interface CameraFeed {
  output: MediaStream;
  canvas?: HTMLCanvasElement;
  source?(stream: MediaStream, opts: CameraOptions): void;
  close(): void;
}
declare var cameraFeed: (stream: MediaStream, opts: CameraOptions) => CameraFeed;
declare var cameraConstraints: (opts: CameraOptions) => MediaTrackConstraints;
declare var cameraTrim: (turns: number) => void;
declare var cameraAngle: (phone: number, screen: number) => void;
declare var CieloSocket: typeof NativeSocket;
interface Window {
  CieloNative?: NativeHost;
  CieloDesktop?: boolean;
  CieloPlatform?: string;
  CieloSocket: typeof NativeSocket;
  receive(type: string, ...args: unknown[]): void;
  detachDisplay(): number;
  detachAndroidDisplay(): number;
  restoreAndroidDisplay(flags: number): void;
  suspendAndroidInput(): void;
  openAgentSettings?(): void;
  cameraConstraints: typeof cameraConstraints;
  cameraFeed: typeof cameraFeed;
  cameraAngle: typeof cameraAngle;
  cameraTrim: typeof cameraTrim;
}
interface DeviceFeatures {
  audioRoutes?: boolean;
  apiLevel?: number; spen?: boolean; samsung?: boolean; shareTest?: boolean;
  httpsOnly?: boolean; multiSession?: boolean; biometric?: boolean; pinShortcut?: boolean;
}
interface Navigator { connection?: EventTarget }
interface HTMLButtonElement {
  readKey?: (event: PhysicalKey, down: boolean) => void;
}
declare var remoteMedia: () => Promise<void>;
declare var jetDownloadStatus: (initial?: DownloadState) => Promise<void> | undefined;
declare var jetDeleteAction: (item: StorageFile) => HTMLButtonElement | undefined;
interface Window {
  remoteMedia: typeof remoteMedia;
  jetDownloadStatus: typeof jetDownloadStatus;
  jetDeleteAction: typeof jetDeleteAction;
}
interface CieloExports {
  session_provider(selected: number, saved: number, observed: number, confirmed: number, http: number): number;
  session_resume(flags: number): number;
  session_retry(attempts: number, downMs: number, sinceRetryMs: number): number;
  session_scheduled(days: number, start: number, end: number, day: number, now: number): number;
  pointer_position(unit: number): number;
  pointer_fit(first: number, second: number): number;
  pointer_map(position: number, offset: number, scale: number): number;
  pointer_rotate(angle: number, x: number, y: number): number;
}
interface ConferenceSession {
  readonly peers: Partial<Record<MediaKind, {pc?: RTCPeerConnection; track?: MediaStreamTrack}>>;
}
type PhysicalKey = Pick<KeyboardEvent, "code" | "preventDefault"> & Partial<KeyboardEvent>;
type DriveCommand = "mount" | "upload" | "eject" | "ejectDisc" | "disc" | "download";
interface LensOptions extends CameraOptions {lensName?: string}
interface ClientOptions extends LensOptions {
  layout: string;
  [layout: `${string}Layout`]: string;
  pad: boolean;
  reverse: boolean;
  ctrl: boolean;
  noPenHold?: boolean;
  noPreview?: boolean;
  trim?: number;
  lenses?: Record<string, {device: string; lensName: string}>;
}
