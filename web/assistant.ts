"use strict";
// Results are observations by the tester. Running a check never supplies an
// outcome or sends input, starts capture or changes a device setting for them.
const TestAssistant = (() => {
  type DeviceRef = Pick<SavedDevice,"network"|"provider"|"host">;
  type Outcome = "pass"|"fail"|"skip";
  type Issue = keyof ReturnType<typeof issues>;
  // Practice uses the original checklist, but cannot supply hardware evidence.
  const capability = CieloCapabilities.guided;
  type CheckId = keyof typeof capability | `feature:${CapabilityId}`;
  const guided = new Set<CapabilityId | null>([...Object.values(capability),"connection.tailscale"]);
  type Log = Record<string, {outcome: Outcome; issue?: Issue; date?: string; setup?: Setup; capability?: CapabilityId}>;
  interface Check {
    id: CheckId;
    ic: string;
    name: string;
    instruction: string;
    expect: string;
    feature: CapabilityId | null;
    manual?: boolean;
    open?: (() => unknown) | null;
  }
  const live = () => online && !demo;
  const title = () => tr("Asistente de pruebas");
  const scope = () => live() ? (jet() ? "JetKVM" : "Comet") : tr("Práctica sin conexión");
  const status = () => ({pass:tr("Correcto"),fail:tr("Fallo"),skip:tr("Omitido"),pending:tr("Pendiente")});
  const issues = () => ({unexpected:tr("Resultado inesperado"),missing:tr("Función no disponible"),offset:tr("Puntero desalineado"),frozen:tr("Imagen congelada o sin señal"),
    wrongTarget:tr("Entrada enviada al equipo incorrecto"),stuck:tr("Tecla o botón bloqueado"),audio:tr("Problema de sonido"),privacy:tr("La captura o el acceso siguieron activos"),crash:tr("La aplicación se cerró de repente")});
  const version = (value: unknown) => typeof value==="string" && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value) ? value : "";
  const revision = (value: unknown) => typeof value==="string" && /^\d{1,3}(?:\.\d{1,3}){0,2}$/.test(value) ? value : "";
  const models = () => CieloCapabilities.profiles.filter(item=>item.provider===provider);
  const knownModel = (value: unknown) => models().find(item=>item.id===value)?.id || "";
  let manual: {session:number; model:string; firmware:string; revision:string} | null = null;
  function setup(detectedOnly=false) {
    const ctx=DeviceSupport.context(), details=DeviceSupport.details();
    const override=!detectedOnly && manual?.session===epoch ? manual : null;
    const model=knownModel(ctx.model) || knownModel(override?.model);
    const firmware=version(ctx.firmware) || version(override?.firmware);
    const client=["apk","play","managed","android","desktop","macos","windows","linux"].find(v=>v===ctx.client) || (desktopClient?"desktop":"android");
    return {
      model, firmware, release:ctx.release===Journey.version+"-final" ? ctx.release : Journey.version, client,
      target:Object.hasOwn(titles,targetOS) ? targetOS : "other",
      revision:revision(details.revision) || revision(override?.revision),
      extension:["atx-power","dc-power"].find(v=>v===details.extension) || "",
      systemVersion:version(details.systemVersion),
      source:!model || !firmware ? "partial" : override ? "manual" : "detected"
    };
  }
  type Setup = ReturnType<typeof setup>;
  // Source and attached accessories can vary between checks in one list.
  const scopeId = ({model,firmware,release,client,target,revision,systemVersion}: Setup) =>
    JSON.stringify([model,firmware,release,client,target,revision,systemVersion]);
  const device = () => ({network:net,provider,host:profiles[profileKey()]?.host || ""});
  const prefix = (item: DeviceRef) => "tests.2."+JSON.stringify(CieloTuning.storageKey(item))+"@";
  const legacyKey = (item: DeviceRef) => "tests.1."+CieloTuning.storageKey(item);
  const storage = () => live() ? prefix(device())+scopeId(setup()) : "tests.1.practice";
  function forget(item: DeviceRef) {
    localStorage.removeItem(legacyKey(item));
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix(item))) localStorage.removeItem(key);
  }
  let current: {id:string; key:string} | null = null;
  function extraFeatures() {
    return CieloCapabilities.features.filter(f=>!guided.has(f.id) && f.id!=="help.practice" &&
      f[provider]!==false && f.scope!==(desktopClient?"android":"desktop"));
  }
  function checks(selected?: string) {
    const hardware=live(), f=deviceFeatures();
    const items: Check[]=[];
    const add=(id: keyof typeof capability,ic: string,name: string,instruction: string,expect: string,open?: (() => unknown) | null)=>
      items.push({id,ic,name,instruction,expect,open,feature:id==="connect" && net==="tail" ? "connection.tailscale" : capability[id]});
    if (hardware) add("connect","monitor",tr("Identificación del KVM"),tr("Comprueba el modelo de KVM y la pantalla del ordenador al que te has conectado."),tr("El modelo es correcto y ves la pantalla del equipo elegido."));
    add("pointer","pointer",tr("Precisión del puntero"),hardware?tr("Mueve el puntero al centro de la pantalla y luego a cada esquina. Haz una pausa en cada punto."):tr("Toca o pulsa los cuatro círculos numerados en orden."),
      hardware?tr("Al parar, las puntas de los dos punteros coinciden."):tr("Cada toque avanza al siguiente círculo. Al final aparece la confirmación de cuatro aciertos."),hardware?null:Practice.challenge);
    add("keyboard","keyboard",tr("Pulsaciones y atajos"),hardware?tr("En un editor vacío, escribe Cielo 123. Selecciona el texto, cópialo y pégalo al final."):tr("Abre el teclado virtual. Pulsa A, luego 1 y después la barra espaciadora."),hardware?tr("Ves Cielo 123 dos veces y no queda ninguna tecla pulsada."):tr("El indicador muestra cada tecla al pulsarla."));
    if (samsung) add("dex","monitor","Samsung DeX",tr("Pasa la sesión del móvil al monitor DeX y luego vuelve al móvil."),tr("Cada vez que cambias de pantalla, la imagen vuelve a encajar en la ventana sin recortes ni ampliaciones."));
    if (spen()) add("pen","mouse","S Pen",tr("Mantén pulsado el botón lateral y toca una zona vacía con la punta del S Pen."),tr("Se registra un clic derecho sin abrir el menú de Samsung."));
    if (hardware && (desktopClient || f.multiSession)) add("windows","plus",tr("Aislamiento de sesiones"),tr("Abre una segunda sesión con otro KVM. Abre un documento en blanco en cada equipo. Escribe A en el primero y B en el segundo."),tr("Solo ves la A en el primer equipo y la B en el segundo. Ambas sesiones siguen conectadas."));
    add("camera","camera",tr("Imagen de la cámara"),hardware?tr("En una llamada privada, activa la cámara. Cambia de lente y gira el móvil si es posible. Apaga la cámara."):tr("Activa la cámara de prueba, comprueba la vista previa y apágala."),tr("La imagen aparece bien orientada y la captura se detiene al apagar la cámara."));
    if (hardware) {
      add("audio","mic",tr("Sonido del ordenador"),tr("Reproduce un sonido en el ordenador remoto y activa el altavoz de Cielo."),tr("Oyes el sonido y se corta al desactivar el altavoz."));
      add("microphone","mic",tr("Micrófono USB"),tr("En una llamada privada, elige el micrófono del KVM. Activa el micro en Cielo, habla y siléncialo."),tr("La otra persona te oye hasta que silencias el micro."));
    } else add("audio","mic",tr("Sonido y micrófono"),tr("Activa el micrófono, di unas palabras y desactívalo."),tr("Las barras se mueven al hablar y desaparecen al apagar el micro."));
    add("usb","usb",tr("Montaje y expulsión USB"),hardware?tr("Si nadie está usando la unidad, monta una ISO de prueba en modo de solo lectura. Comprueba su contenido en el ordenador y expúlsala."):tr("Monta Cielo-Live.iso en la simulación. Vuelve a abrir USB y expúlsala."),hardware?tr("El equipo muestra el contenido de la ISO y deja de mostrarlo al expulsarla."):tr("El nombre aparece en la pantalla de prueba y desaparece al expulsar la imagen."),
        hardware ? DeviceSupport.driver().storage : Practice.disk);
    add("video","activity",tr("Consumo de vídeo"),hardware?tr("Observa la tasa de bits mientras se mueve la imagen. Baja la calidad y vuelve al ajuste original."):tr("Elige 8 Mb/s en la simulación. Comprueba la estimación y aplica el cambio."),hardware?tr("El medidor se actualiza y el vídeo sigue funcionando tras cada cambio."):tr("La estimación es de 3,6 GB por hora y el indicador muestra 8 Mb/s."),videoPanel);
    if (!hardware) add("power","power",tr("Encendido simulado"),tr("Apaga el equipo simulado. Abre de nuevo el menú de encendido y vuelve a encenderlo."),tr("La pantalla de prueba se atenúa y recupera el brillo al volver a encender el equipo."),Practice.power);
    add("schedule","mouse",tr("Horario del ratón"),tr("Programa el movimiento del ratón para la hora actual con 30 s de inactividad. Mueve el puntero y espera sin salir de la ventana. Después desactiva el movimiento programado."),tr("El puntero se desplaza ligeramente y vuelve al mismo punto sin hacer clic."), CieloTuning.schedulePanel);
    if (hardware) {
      add("network","reload",tr("Recuperación de la conexión"),tr("Espera a que terminen las transferencias. Desconéctate de la red unos segundos y vuelve a conectarte. Si hace falta, pulsa Reconectar ahora."),tr("El vídeo y los controles vuelven al mismo equipo. Tras una reconexión completa, el micro y la cámara quedan apagados."));
      if (canUnlock() && !/^http:\/\//i.test(profiles[profileKey()]?.host || ""))
        add("unlock","lock",tr("Acceso con biometría"),tr("En Mis KVM, elige un KVM con contraseña guardada y vuelve a conectarte. Cancela la verificación y repítela con tu huella."),tr("Si cancelas, no se inicia la sesión. Al confirmar tu identidad, te conectas al equipo correcto."));
      if (f.pinShortcut) add("launcher","plus",tr("Acceso desde el inicio"),tr("Desde Mis KVM, añade un acceso a la pantalla de inicio. Ábrelo y comprueba el equipo elegido."),tr("Se abre otra ventana con el KVM correcto y la verificación habitual."));
      if (desktopClient && !/^http:\/\//i.test(profiles[profileKey()]?.host || ""))
        add("mcp","shield",tr("Permisos del agente MCP"),tr("Elige una pantalla sin datos privados. Da acceso de solo lectura a un cliente local de confianza. Pídele una captura de pantalla y un clic. Después retírale el acceso."),tr("La captura muestra esta sesión y Cielo rechaza el clic. Al retirar el acceso, el cliente ya no puede hacer capturas."));
      // Keep the guided list short. Only add extra rows after an explicit
      // selection, always using the bundled catalog for IDs and labels.
      const stored=get<{results?:Log}|null>(storage(),null)?.results;
      for (const f of extraFeatures()) {
        const id=`feature:${f.id}` as const;
        if (id!==selected && !["pass","fail","skip"].includes(stored?.[id]?.outcome || "")) continue;
        items.push({id,feature:f.id,manual:true,ic:"clipboard",name:CieloCapabilities.text(f.labels,CieloI18n.language),
          instruction:tr("Anota solo lo que ya hayas probado en este KVM. Este paso no ejecuta ninguna acción."),
          expect:tr("Marca «Correcto» solo si has comprobado que la función ha dado el resultado esperado.")});
      }
    }
    return items;
  }
  // Only values from these closed sets can leave storage. No names, notes,
  // identifiers, diagnostic strings or backup fields are carried through.
  function isIssue(value: unknown): value is Issue {
    return typeof value==="string" && Object.hasOwn(issues(),value);
  }
  function results(items: readonly Check[], key=storage()): Log {
    type StoredResults = {version?: unknown; results?: Log};
    const saved=get<StoredResults | null>(key,null), out: Log={};
    if (saved?.version!==Journey.version) return out;
    const expected=live() && key===storage() ? setup() : null;
    for (const {id,feature} of items) {
      const it=saved.results?.[id];
      if (it?.outcome!=="pass" && it?.outcome!=="fail" && it?.outcome!=="skip") continue;
      out[id]={outcome:it.outcome};
      if (it.outcome==="fail" && isIssue(it.issue))
        out[id].issue=it.issue;
      // Never backfill old or damaged records from today's session.
      if (feature && it.capability===feature && expected && it.setup && scopeId(it.setup)===scopeId(expected) &&
          typeof it.date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(it.date) &&
          ["partial","manual","detected"].includes(it.setup.source) &&
          ["","atx-power","dc-power"].includes(it.setup.extension)) {
        out[id].capability=feature;
        out[id].date=it.date;
        out[id].setup={...expected,source:it.setup.source,extension:it.setup.extension};
      }
    }
    return out;
  }
  function stop() {
    current=null;
    if (!live()) manual=null;
    $("testResume")?.remove();
  }
  function resumeChip() {
    $("testResume")?.remove();
    if (!current || !online || current.key!==storage()) return;
    const item = checks().find(c=>c.id===current?.id);
    if (!item) return;
    const chip=btn(tr("Anotar resultado"),()=>step(item.id),"","clipboard");
    chip.id="testResume";
    chip.title=item.name;
    $("quick").prepend(chip);
    $("quick").scrollLeft=0;
  }
  function entry() {
    const items=checks(), n=Object.keys(results(items)).length;
    row("clipboard",title(),n ? tr("{0} de {1} · {2}",n,items.length,scope()) : tr("Pruebas guiadas e informe local"),show).id="testAssistant";
  }
  function header(items: readonly Check[], log: Log) {
    const done=Object.keys(log).length;
    const hero=el("div",null,"taHeader");
    const label=el("div",null,"taMeta");
    label.append(el("b",scope()),el("span",tr("{0} de {1}",done,items.length)));
    hero.append(label);
    const meter=el("div",null,"taMeter");
    for (const i of items) meter.append(el("i",null,log[i.id]?.outcome || "pending"));
    hero.append(meter);
    const summary=el("div",null,"taCounts");
    for (const k of ["pass","fail","skip"] as const) {
      const n=Object.values(log).filter(item=>item.outcome===k).length;
      const tag=el("span",null,k);
      tag.append(el("strong",n),el("span",status()[k]));
      summary.append(tag);
    }
    hero.append(summary);
    section.append(hero);
  }
  function editSetup() {
    if (!live()) return;
    sheet(tr("Modelo y versiones del KVM"),"testSetup");
    const valid=currentPanel(), initial=storage(), fixed=setup(true), value=setup();
    p(tr("Rellena solo lo que conozcas. Estos datos sirven para el informe de esta sesión y no cambian los controles. Cada configuración tiene su propia lista."));
    heading(tr("Dispositivo KVM"));
    const model=choices([[tr("Sin especificar"),""],...models().map<Choice>(item=>[item.name,item.id])],value.model,tr("Dispositivo KVM"));
    model.id="testModel";
    model.disabled=!!fixed.model;
    const label=jet() ? tr("Versión de la aplicación del JetKVM") : tr("Versión del firmware del Comet");
    heading(label);
    const firmware=inputBox(label,11);
    firmware.id="testFirmware";
    firmware.value=value.firmware;
    firmware.disabled=!!fixed.firmware;
    heading(tr("Revisión del hardware"));
    const hardware=inputBox(tr("Revisión del hardware"),11);
    hardware.id="testRevision";
    hardware.value=value.revision;
    hardware.disabled=!!fixed.revision;
    const apply=btn(tr("Aplicar"),()=>{
      if (!valid()) return;
      if (initial!==storage()) return show();
      const fw=firmware.value.trim(), rev=hardware.value.trim();
      if (fw!==version(fw) || rev!==revision(rev)) {
        (fw!==version(fw) ? firmware : hardware).focus();
        return toast(tr("Usa tres números separados por puntos para la versión y de uno a tres para la revisión. Puedes dejar los campos vacíos."));
      }
      const entry={session:epoch, model:fixed.model?"":knownModel(model.value), firmware:fixed.firmware?"":fw, revision:fixed.revision?"":rev};
      manual=entry.model || entry.firmware || entry.revision ? entry : null;
      if (initial!==storage()) stop();
      show();
    },"primary");
    apply.id="testApply";
    section.append(apply,btn(tr("Ver todas las pruebas"),show,"ghost"));
  }
  function chooseFeature() {
    if (!live()) return;
    sheet(tr("Anotar otra función"),"testFeature");
    const ctx=setup();
    const choicesByName=extraFeatures().filter(f=>CieloCapabilities.resolve(f.id,ctx).status!=="unavailable").map<Choice>(f=>[CieloCapabilities.text(f.labels,CieloI18n.language),"feature:"+f.id])
      .sort(([a],[b])=>a.localeCompare(b,CieloI18n.language));
    const select=choices([[tr("Elige una función"),""],...choicesByName],"",tr("Elige una función"));
    select.id="testFeatureId";
    const next=btn(tr("Anotar resultado"),()=>step(select.value),"primary");
    next.disabled=true;
    next.id="testFeatureNext";
    select.onchange=()=>{next.disabled=!select.value;};
    section.append(next,btn(tr("Ver todas las pruebas"),show,"ghost"));
  }
  function show() {
    if (busy) return;
    sheet(title(),"testAssistant");
    const items=checks(), log=results(items);
    header(items,log);
    p(live()?tr("Elige qué quieres probar. Puedes saltarte las funciones que no uses. Cielo guarda tu progreso en este dispositivo."):tr("Practica sin conectar un KVM. Para probar el tuyo, conéctate a él y abre el asistente en Ajustes."));
    if (live()) {
      const s=setup(), name=models().find(item=>item.id===s.model)?.name;
      row("info",tr("Modelo y versiones del KVM"),[name || scope(),s.firmware || tr("Sin especificar"),s.revision,osName()].filter(Boolean).join(" · "),editSetup).id="testSetup";
    }
    const pending=current?.key===storage() && items.find(item=>item.id===current?.id);
    const next=pending || items.find(item=>!log[item.id]);
    if (next) {
      const go=btn((pending?tr("Anotar resultado"):Object.keys(log).length?tr("Seguir"):tr("Empezar"))+"  ·  "+next.name,()=>step(next.id),"primary","play");
      go.id="testNext"; section.append(go);
    }
    const reviewButton=btn(tr("Revisar informe"),()=>review(),next?"secondary":"primary","clipboard");
    reviewButton.id="testReview";
    reviewButton.disabled=!Object.keys(log).length;
    section.append(reviewButton);
    const list=el("div");
    list.id="testList";
    for (const item of items) {
      const r=log[item.id], state=r?.outcome || "pending";
      const b=btn("",()=>step(item.id),"item",item.ic);
      b.dataset.check=item.id;
      b.append(el("span",item.name,"grow"),el("span",status()[state],"taTag "+state));
      list.append(b);
    }
    section.append(list);
    if (live()) row("plus",tr("Anotar otra función"),"",chooseFeature).id="testExtra";
    if (live() && Object.keys(results(items,legacyKey(device()))).length)
      row("clipboard",tr("Revisar resultados anteriores"),tr("Estas pruebas no indican qué versión del KVM usaste."),()=>review(true)).id="testLegacy";
    if (Object.keys(log).length) {
      const key=storage(), initial=JSON.stringify(log);
      const reset=btn(tr("Borrar resultados"),async()=>{
        const agreed=await ask(tr("Borrar resultados"),tr("Se borrarán solo los resultados de esta lista en este dispositivo."),tr("Borrar resultados"));
        if (key!==storage() || activeView) return;
        if (!agreed) return show();
        if (JSON.stringify(results(checks(),key))===initial) { localStorage.removeItem(key); stop(); }
        else toast(tr("Los resultados han cambiado en otra ventana."));
        show();
      },"ghost","trash");
      reset.id="testReset"; section.append(reset);
    }
  }
  function step(id: string) {
    const items=checks(id), index=items.findIndex(c=>c.id===id);
    if (index<0) return show();
    const item=items[index], key=storage(), log=results(items,key), initial=JSON.stringify(log[id]);
    sheet(title(),"testStep");
    const panel=panelNumber;
    const valid=()=>{
      if (panelNumber!==panel) return false;
      if (storage()===key) return true;
      show();
      toast(tr("Ha cambiado la configuración. Vuelve a elegir la prueba."));
      return false;
    };
    const box=el("div",null,"taHeader");
    box.append(el("div",scope()+"  ·  "+tr("{0} de {1}",index+1,items.length),"taMeta"),el("h3",item.name));
    section.append(box);
    p(item.instruction);
    const expected=el("div",null,"taExpect");
    expected.append(el("b",tr("Qué deberías ver")),el("p",item.expect));
    section.append(expected);
    async function run() {
      if (!valid() || busy) return;
      if (!online && verified) return toast(tr("Vuelve al campo de dirección antes de empezar la práctica."));
      dismiss();
      if (!online) start(true);
      if (!online || key!==storage()) return;
      current={id,key};
      resumeChip();
      if (item.open) await item.open();
    }
    if (!item.manual) {
      const launch=btn(tr("Probar ahora"),run,"primary","play");
      launch.id="testTry"; section.append(launch);
      p(tr("Vuelve con «Anotar resultado» en la barra de atajos o desde Ajustes."));
    }
    function record(outcome: Outcome, issue?: string) {
      if (!valid()) return;
      const fresh=results(checks(id),key);
      if (JSON.stringify(fresh[id])!==initial) { toast(tr("Los resultados han cambiado en otra ventana.")); return show(); }
      fresh[id]=outcome==="fail" && isIssue(issue) ? {outcome,issue} : {outcome};
      if (live() && item.feature) {
        fresh[id].capability=item.feature;
        fresh[id].setup=setup();
        fresh[id].date=new Date().toISOString().slice(0,10);
      }
      save(key,{version:Journey.version,results:fresh});
      stop();
      const next=items.slice(index+1).concat(items.slice(0,index)).find(c=>!fresh[c.id]);
      if (!item.manual && !log[id] && next) step(next.id);
      else show();
    }
    const bar=el("div",null,"taOptions");
    const fail=btn(tr("Fallo"),()=>{details.hidden=false; details.scrollIntoView({block:"nearest"});},"fail");
    fail.id="testFail";
    const pass=btn(tr("Correcto"),()=>record("pass"),"pass","check"); pass.id="testPass";
    const skip=btn(tr("Omitir prueba"),()=>record("skip")); skip.id="testSkip";
    bar.append(pass,fail,skip);
    section.append(bar);
    const details=el("div",null,"taIssues"); details.hidden=true;
    details.append(el("h3",tr("¿Qué pasó?")));
    const issue=choices(Object.entries(issues()).map(([k,v])=>[v,k]),log[id]?.issue || "unexpected",tr("¿Qué pasó?"));
    issue.id="testIssue"; details.append(issue);
    const confirm=btn(tr("Guardar fallo"),()=>record("fail",issue.value),"secondary");
    confirm.id="testRecord"; details.append(confirm); section.append(details);
    const back=btn(tr("Ver todas las pruebas"),show,"ghost","clipboard"); back.id="testBack"; section.append(back);
  }
  async function review(legacy=false) {
    const key=storage(), items=checks().filter(item=>!legacy || !item.manual && item.id!=="microphone");
    const log=results(items,legacy?legacyKey(device()):key);
    if (!Object.keys(log).length) return show();
    sheet(tr("Revisar informe"),"testReview");
    const panel=panelNumber, version=Journey.version;
    const details=live(), info=details && !legacy ? await Journey.report() : null;
    if (panelNumber!==panel) return;
    if (key!==storage() || (details && !legacy && !info)) return show();
    header(items,log);
    const output={schema:legacy?"cielo-tests-v1":"cielo-tests-v2",version,client:desktopClient?"desktop":"android",
      mode:details?"hardware":"practice",model:details?(jet()?"jet":"gl"):null,
      results:items.map(({id,feature})=>({
        id,capability:details && !legacy ? feature : undefined,
        ...(log[id]||{outcome:"pending"})
      }))};
    const stats: Record<string,unknown>={};
    if (info) {
      for (const k of ["network","state","target","controls","video","resolution","reconnectAttempts","roundTripMs","fps","lossPercent"])
        if (info[k]!==undefined) stats[k]=info[k];
    }
    const api=deviceFeatures().apiLevel;
    if (!desktopClient && Number.isInteger(api)) stats.androidApi=api;
    if (desktopClient && window.CieloPlatform && ["darwin","win32","linux"].includes(window.CieloPlatform)) stats.platform=window.CieloPlatform;
    p(tr("Revisa el informe antes de compartirlo. No incluye nombres, direcciones, contraseñas, imágenes ni registros. Cielo no lo envía automáticamente."));
    if (legacy) p(tr("Estas pruebas no indican qué versión del KVM usaste."));
    for (const item of items) {
      const result=log[item.id];
      if (legacy || result?.outcome!=="fail") continue;
      const b=btn("",()=>step(item.id),"item",item.ic);
      const text=el("span",item.name,"grow");
      text.append(el("span",result.issue ? issues()[result.issue] : status().fail,"sub"));
      b.append(text,el("span",status().fail,"taTag fail"));
      section.append(b);
    }
    const check=el("input"); check.type="checkbox"; check.id="testMetrics";
    const label=el("label",null,"taOpt");
    label.append(check,el("span",tr("Incluir diagnóstico actual")));
    if (!legacy && Object.keys(stats).length) section.append(label);
    const json=el("code"); json.id="testJSON"; json.tabIndex=0;
    let report: typeof output & {diagnostics?: Record<string,unknown>} = output;
    const renderReport=()=>{
      report=check.checked ? {...output,diagnostics:stats} : output;
      json.textContent=JSON.stringify(report,null,2);
      json.scrollTop=0;
    };
    check.onchange=renderReport;
    renderReport();
    section.append(json);
    const saveReport=btn(tr("Guardar informe JSON"),()=>CieloBackup.write(report,true),"primary","download");
    saveReport.id="testSave"; section.append(saveReport);
    if (!desktopClient && deviceFeatures().shareTest) {
      const share=btn(tr("Compartir informe"),()=>request("shareTest",{text:JSON.stringify(report,null,2)}),"secondary","external");
      share.id="testShare"; section.append(share);
    }
    const back=btn(tr("Ver todas las pruebas"),show,"ghost","clipboard"); back.id="testBack"; section.append(back);
  }
  return {entry,show,stop,forget,resumeChip};
})();
