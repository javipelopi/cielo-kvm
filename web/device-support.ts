"use strict";
// Keep observations in this renderer only. Never reuse a previous KVM's
// responses, infer a model from its protocol, or query hardware during search.
const DeviceSupport = (() => {
  // Each driver provides the same entry points to menus, search and shortcuts.
  // Resolve handlers lazily so scripts can be loaded independently.
  const drivers = {
    gl:{storage:()=>drive(),peripherals:()=>glDevices(),diagnostics:()=>diagnostics()},
    jet:{storage:()=>jetStorage(),peripherals:()=>jetDevices(),diagnostics:()=>jetDiagnostics()},
  } satisfies Record<Provider,Record<"storage"|"peripherals"|"diagnostics",()=>unknown>>;
  const driver = () => drivers[provider];
  type Facts = Partial<Record<CapabilityId,boolean | undefined>>;
  let model="", firmware="", revision="", systemVersion="", extension="";
  let release="", buildClient="";
  let facts: Facts = {};
  let currentRead = new Map<string,symbol>();
  const mediaIds: Record<JetMediaKind,CapabilityId> = {
    speaker:"audio.listen", mic:"audio.microphone", camera:"video.camera",
  };
  const jetPorts: Record<string,CapabilityId[]> = {
    camera:["usb.camera","video.camera"], microphone:["usb.microphone","audio.microphone"],
    audio:["usb.audio","audio.listen"], mass_storage:["usb.disk"], relative_mouse:["usb.relative","input.relative"],
  };
  const glPorts: Record<string,CapabilityId[]> = {
    enable_camera:["usb.camera","video.camera"], enable_mic:["usb.microphone","audio.microphone"],
    start_flash:["usb.disk","media.writable"], start_cdrom:["usb.cdrom"],
  };

  function reset() {
    model=firmware=revision=systemVersion=extension="";
    facts={};
    currentRead=new Map();
    jetUSB=null;
  }
  const live = () => online && !demo;
  const details = () => ({revision,systemVersion,extension});
  function context(): CapabilityContext {
    const configured: Facts = {}, observed = {...facts};
    const client = desktopClient ? (window.CieloPlatform==="darwin" ? "macos" :
      window.CieloPlatform==="win32" ? "windows" : window.CieloPlatform==="linux" ? "linux" : "desktop") :
      buildClient || (typeof deviceFeatures==="function" && deviceFeatures().httpsOnly ? "play" : "android");
    if (live()) {
      const ports = jet() ? jetUSB : otg;
      const jetList=jet() && ports && Object.values(ports).some(v=>typeof v==="boolean");
      for (const [key,ids] of Object.entries(jet() ? jetPorts : glPorts)) {
        const state=ports?.[key];
        for (const id of ids) {
          // A disabled peripheral still exists. Keep the setup action.
          if (typeof state==="boolean") {
            observed[id]=true;
            configured[id]=state;
          } else if (jetList && ports && !Object.hasOwn(ports,key)) {
            observed[id]=false;
          }
        }
      }
    }
    return {provider,model,firmware,revision,release:release || Journey.version,client,facts:observed,configured};
  }

  function check(id: CapabilityId) {
    return CieloCapabilities.resolve(id,context()).enabled;
  }
  function availableAgent() {
    return (desktopClient && check("client.mcp")) || check("agent.console");
  }
  function privacyControl() {
    return facts["video.privacy"]===true && check("video.privacy");
  }
  function media(k: JetMediaKind) {
    // A user must always be able to stop capture if a USB event removes
    // the port while a microphone or camera is active.
    if (demo || want[k]) return true;
    return (!jet() || typeof jetUSB?.[jetPort[k]]==="boolean") && check(mediaIds[k]);
  }
  function usb(key: string) {
    const ids=(jet() ? jetPorts : glPorts)[key];
    return !ids || ids.every(check);
  }
  function set(id: CapabilityId, value: boolean | undefined) {
    if (live()) facts[id]=value;
  }
  function version(v: unknown) {
    return typeof v==="string" ? /^v?(\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(v.trim())?.[1] || "" : "";
  }
  function identity(data: CometResponses["identity"] & JetResponses["getLocalVersion"]) {
    const sku=typeof data.model==="string" ? data.model.trim().toLowerCase() : "";
    const recognized = jet() ? (sku==="jetkvm mini" || sku==="jet-mini" ? "jet-mini" :
      sku==="jet-original" || sku==="jetkvm original" ? "jet-original" : "") :
      /^(?:gl-)?rm10$/.test(sku) ? "gl-rm10" : "";
    if (recognized) model=recognized;
    firmware=version(jet() ? data.appVersion : data.version) || firmware;
    if (jet()) systemVersion=version(data.systemVersion) || systemVersion;
    if (typeof data.revision==="string" && /^\d{1,3}(?:\.\d{1,3}){0,2}$/.test(data.revision))
      revision=data.revision;
  }
  function accessory(ext: unknown) {
    if (typeof ext!=="string") {
      extension="";
      set("power.atx",undefined);
      set("power.dc",undefined);
      return;
    }
    extension = ext==="atx-power" || ext==="dc-power" ? ext : "";
    set("power.atx",ext==="atx-power");
    set("power.dc",ext==="dc-power");
  }
  // Race-safe, read-only probes. Old windows can finish after reconnect.
  async function read<T>(key:string, task:Promise<T>, apply:(value:T|undefined)=>void) {
    const token=Symbol();
    currentRead.set(key,token);
    const value=await optional(task);
    if (live() && currentRead.get(key)===token) apply(value);
    return value;
  }

  function privacy() {
    return read("params",gl("params"),params=>{
      // Both true and false mean that the privacy switch exists. A failed
      // request is inconclusive. A successful list without it lacks a switch.
      const valid=params && typeof params==="object" && !Array.isArray(params);
      set("video.privacy",!valid ? undefined : typeof params.privacy_enable==="boolean" ? true :
        Object.hasOwn(params,"privacy_enable") ? undefined : false);
    });
  }
  function currentVersion() {
    return read("version",rpc("getLocalVersion"),data=>{if (data) identity(data);});
  }
  function activeExtension() {
    return read("extension",rpc("getActiveExtension"),accessory);
  }
  function jetVideo() {
    return Promise.all([
      probe("video.quality",rpc("getStreamQualityFactor"),Number.isFinite),
      probe("display.rotation",rpc("getDisplayRotation"),v=>!!v.rotation),
      probe("display.brightness",rpc("getBacklightSettings"),v=>typeof v.max_brightness==="number"),
      probe("display.idle",rpc("getHostDisplayIdleMode"),v=>typeof v.enabled==="boolean"),
      probe("display.sleep",rpc("getVideoSleepMode"),v=>v.supported===true),
      probe("video.codec",rpc("getSupportedVideoCodecs"),v=>Array.isArray(v) && v.includes("h264")),
      optional(rpc("getVideoCodecPreference")),
    ]);
  }
  function cometVideo() {
    return read("stream",gl("stream"),data=>{
      const valid=data?.params ? Number.isFinite(data.params.h264_bitrate) : undefined;
      set("video.bitrate",valid);
      set("video.fps",valid);
    });
  }
  // A live compatibility check may read the same state as opening the
  // individual panels. At sign-in, fetch only identity and the search hints.
  async function refresh(full=true) {
    if (!live()) return;
    const nativeInfo=read("build",request("updateInfo"),info=>{
      if (info?.installed===Journey.version || info?.installed===Journey.version+"-final") release=info.installed;
      if (info?.channel==="play" || info?.channel==="apk" || info?.channel==="managed") buildClient=info.channel;
    });
    if (full) {
      const features=deviceFeatures();
      if (!desktopClient) {
        set("client.pen",features.samsung===true && features.spen===true);
        set("client.launcher",features.pinShortcut===true);
        if (features.samsung===false) set("client.dex",false);
        if (features.biometric===false || (features.apiLevel!=null && features.apiLevel<30)) set("client.vault",false);
        if (features.httpsOnly) set("connection.http",false);
      }
      set("client.sessions",desktopClient || features.multiSession===true);
      set("video.record",!!window.MediaRecorder?.isTypeSupported("video/webm;codecs=vp8"));
      const receiver=call?.peers?.video?.pc?.getReceivers?.().find(r=>r.track?.kind==="video");
      if (receiver) set("video.buffer","jitterBufferTarget" in receiver);
    }
    if (jet()) {
      await Promise.all([nativeInfo,currentVersion(),activeExtension(),full && jetVideo(),
        full && isJetCall(call) && optional(refreshJetUSB(call))]);
    } else {
      await Promise.all([nativeInfo,privacy(),full && cometVideo(),
        full && probe("power.fingerbot",gl("finger"),f=>f.exist===true),
        full && probe("power.atx",gl("atx"),state=>!!state.enabled),
        full && read("otg",request("otg"),ports=>{if (ports) otg=ports;}),
        read("identity",gl("identity"),data=>{if (data) identity(data);})]);
    }
  }
  // The renderer checks feature availability just before a write as well
  // as when the corresponding row is built. Native allowlists stay in force.
  const glActions: Partial<Record<keyof CometResponses,CapabilityId>> = {
    resetHid:"usb.resetHid", resetUSB:"usb.reset", resetVideo:"video.restart",
    ocr:"display.ocr", print:"input.text", wake:"power.wol", power:"power.atx",
    fingerClick:"power.fingerbot", privacy:"video.privacy", video:"video.bitrate", setEdid:"edid.edit",
  };
  const jetActions: Partial<Record<keyof JetResponses,CapabilityId>> = {
    wakeHost:"power.usbWake", sendWOLMagicPacket:"power.wol", setATXPowerAction:"power.atx",
    setDCPowerState:"power.dc", setEDID:"edid.edit", setStreamQualityFactor:"video.quality",
    setDisplayRotation:"display.rotation", setBacklightSettings:"display.brightness",
    setHostDisplayIdleMode:"display.idle", setVideoSleepMode:"display.sleep",
    setVideoCodecPreference:"video.codec",
  };
  function glAllowed(action:keyof CometResponses) {
    const id=glActions[action];
    return !id || (action==="privacy" ? privacyControl() :
      check(id) && (action!=="video" || check("video.fps")));
  }
  function jetAllowed(method:keyof JetResponses, params:Record<string,unknown>) {
    if (method==="mountWithStorage") return check(params.mode==="Disk"?"media.disk":"media.mount");
    const id=jetActions[method];
    return !id || check(id);
  }
  // Record explicit "method not found" separately from transport errors.
  async function probe<T>(id:CapabilityId, task:Promise<T>, predicate:(value:T)=>boolean) {
    const token=Symbol();
    currentRead.set(id,token);
    try {
      const result=await task;
      if (currentRead.get(id)===token) set(id,result==null ? undefined : predicate(result));
      return result;
    } catch (error) {
      if (currentRead.get(id)===token)
        set(id,typeof error==="object" && error && "code" in error && error.code===-32601 ? false : undefined);
      return undefined;
    }
  }
  return {driver,reset,context,details,check,media,usb,set,refresh,privacy,currentVersion,activeExtension,
    privacyControl,availableAgent,glAllowed,jetAllowed,probe,jetVideo,cometVideo};
})();
