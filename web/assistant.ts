"use strict";
// Results are observations by the tester. Running a check never supplies an
// outcome or sends input, starts capture or changes a device setting for them.
const TestAssistant = (() => {
  type DeviceRef = Pick<SavedDevice,"network"|"provider"|"host">;
  type Outcome = "pass"|"fail"|"skip";
  type Issue = keyof ReturnType<typeof issues>;
  type Log = Record<string, {outcome: Outcome; issue?: Issue}>;
  interface Check {
    id: string;
    ic: string;
    name: string;
    instruction: string;
    expect: string;
    open?: (() => unknown) | null;
  }
  const live = () => online && !demo;
  const title = () => tr("Asistente de pruebas");
  const scope = () => live() ? (jet() ? "JetKVM" : "Comet") : tr("Práctica sin conexión");
  const status = () => ({pass:tr("Correcto"),fail:tr("Fallo"),skip:tr("Omitido"),pending:tr("Pendiente")});
  const issues = () => ({unexpected:tr("Resultado inesperado"),missing:tr("Función no disponible"),offset:tr("Puntero desalineado"),frozen:tr("Imagen congelada o sin señal"),
    wrongTarget:tr("Entrada enviada al equipo incorrecto"),stuck:tr("Tecla o botón bloqueado"),audio:tr("Problema de sonido"),privacy:tr("La captura o el acceso siguieron activos"),crash:tr("La aplicación se cerró de repente")});
  const prefix = "tests.1.";
  const keyFor = (d: DeviceRef) => prefix+CieloTuning.storageKey(d);
  const storage = () => live() ? keyFor({network:net,provider,host:profiles[profileKey()]?.host || ""}) : prefix+"practice";
  const forget = (item: DeviceRef) => localStorage.removeItem(keyFor(item));
  let current: {id:string; key:string} | null = null;
  function checks() {
    const hardware=live(), f=deviceFeatures();
    const items: Check[]=[];
    const add=(id: string,ic: string,name: string,instruction: string,expect: string,open?: (() => unknown) | null)=>items.push({id,ic,name,instruction,expect,open});
    if (hardware) add("connect","monitor",tr("Identificación del KVM"),tr("Comprueba el modelo de KVM y la pantalla del ordenador al que te has conectado."),tr("El modelo es correcto y ves la pantalla del equipo elegido."));
    add("pointer","pointer",tr("Precisión del puntero"),hardware?tr("Mueve el puntero al centro de la pantalla y luego a cada esquina. Haz una pausa en cada punto."):tr("Toca o pulsa los cuatro círculos numerados en orden."),
      hardware?tr("Al parar, las puntas de los dos punteros coinciden."):tr("Al acertar, pasas al siguiente círculo. Al final verás un mensaje que confirma los cuatro aciertos."),hardware?null:Practice.challenge);
    add("keyboard","keyboard",tr("Pulsaciones y atajos"),hardware?tr("En un editor vacío, escribe Cielo 123. Selecciona el texto, cópialo y pégalo al final."):tr("Abre el teclado virtual. Pulsa A, luego 1 y después la barra espaciadora."),hardware?tr("Ves Cielo 123 dos veces y no queda ninguna tecla pulsada."):tr("El indicador muestra cada tecla al pulsarla."));
    if (samsung) add("dex","monitor","Samsung DeX",tr("Pasa la sesión del móvil al monitor DeX y luego vuelve al móvil."),tr("Cada vez que cambias de pantalla, la imagen vuelve a encajar en la ventana sin recortes ni ampliaciones."));
    if (spen()) add("pen","mouse","S Pen",tr("Mantén pulsado el botón lateral y toca una zona vacía con la punta del S Pen."),tr("Se registra un clic derecho sin abrir el menú de Samsung."));
    if (hardware && (desktopClient || f.multiSession)) add("windows","plus",tr("Aislamiento de sesiones"),tr("Abre una segunda sesión con otro KVM. Abre un documento en blanco en cada equipo. Escribe A en el primero y B en el segundo."),tr("Solo ves la A en el primer equipo y la B en el segundo. Ambas sesiones siguen conectadas."));
    add("camera","camera",tr("Imagen de la cámara"),hardware?tr("En una llamada privada, activa la cámara. Cambia de lente y gira el móvil si es posible. Apaga la cámara."):tr("Activa la cámara de prueba, comprueba la vista previa y apágala."),tr("La imagen aparece bien orientada y la captura se detiene al apagar la cámara."));
    add("audio","mic",tr("Sonido y micrófono"),hardware?tr("En una llamada privada, activa el altavoz y el micro. Intercambia unas palabras con la otra persona. Silencia el micro y vuelve a hablar."):tr("Activa el micrófono, di unas palabras y desactívalo."),hardware?tr("Al principio os oís los dos. Cuando silencias el micro, sigues oyendo a la otra persona, pero ella ya no te oye."):tr("Las barras se mueven al hablar y desaparecen al apagar el micro."));
    add("usb","usb",tr("Montaje y expulsión USB"),hardware?tr("Si nadie está usando la unidad, monta una ISO de prueba en modo de solo lectura. Comprueba su contenido en el ordenador y expúlsala."):tr("Monta Cielo-Live.iso en la simulación. Vuelve a abrir USB y expúlsala."),hardware?tr("El equipo muestra el contenido de la ISO y deja de mostrarlo al expulsarla."):tr("El nombre aparece en la pantalla de prueba y desaparece al expulsar la imagen."),
        hardware ? (jet()?jetStorage:drive) : Practice.disk);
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
    }
    return items;
  }
  // Only values from these closed sets can leave storage. No names, notes,
  // identifiers, diagnostic strings or backup fields are carried through.
  function isIssue(value: unknown): value is Issue {
    return typeof value==="string" && Object.hasOwn(issues(),value);
  }
  function results(items: readonly Check[], key=storage()): Log {
    type StoredResults = {version?: unknown; results?: Record<string,{outcome?: unknown; issue?: unknown}>};
    const saved=get<StoredResults | null>(key,null), out: Log={};
    if (saved?.version!==Journey.version) return out;
    for (const {id} of items) {
      const it=saved.results?.[id];
      if (it?.outcome!=="pass" && it?.outcome!=="fail" && it?.outcome!=="skip") continue;
      out[id]={outcome:it.outcome};
      if (it.outcome==="fail" && isIssue(it.issue))
        out[id].issue=it.issue;
    }
    return out;
  }
  function stop() {
    current=null;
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
  function show() {
    if (busy) return;
    sheet(title(),"testAssistant");
    const items=checks(), log=results(items);
    header(items,log);
    p(live()?tr("Elige qué quieres probar. Puedes saltarte las funciones que no uses. Cielo guarda tu progreso en este dispositivo."):tr("Practica sin conectar un KVM. Para probar el tuyo, conéctate a él y abre el asistente en Ajustes."));
    const pending=current?.key===storage() && items.find(item=>item.id===current?.id);
    const next=pending || items.find(item=>!log[item.id]);
    if (next) {
      const go=btn((pending?tr("Anotar resultado"):Object.keys(log).length?tr("Seguir"):tr("Empezar"))+"  ·  "+next.name,()=>step(next.id),"primary","play");
      go.id="testNext"; section.append(go);
    }
    const reviewButton=btn(tr("Revisar informe"),review,next?"secondary":"primary","clipboard");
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
    if (Object.keys(log).length) {
      const key=storage(), initial=JSON.stringify(log);
      const reset=btn(tr("Borrar resultados"),async()=>{
        const agreed=await ask(tr("Borrar resultados"),tr("Se borrarán solo los resultados de esta lista en este dispositivo."),tr("Borrar resultados"));
        if (key!==storage() || activeView) return;
        if (!agreed) return show();
        if (JSON.stringify(results(items,key))===initial) { localStorage.removeItem(key); stop(); }
        else toast(tr("Los resultados han cambiado en otra ventana."));
        show();
      },"ghost","trash");
      reset.id="testReset"; section.append(reset);
    }
  }
  function step(id: string) {
    const items=checks(), index=items.findIndex(c=>c.id===id);
    if (index<0) return show();
    const item=items[index], key=storage(), log=results(items,key), initial=JSON.stringify(log[id]);
    sheet(title(),"testStep");
    const panel=panelNumber;
    const valid=()=>panelNumber===panel && storage()===key;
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
    const launch=btn(tr("Probar ahora"),run,"primary","play");
    launch.id="testTry"; section.append(launch);
    p(tr("Para volver, pulsa «Anotar resultado» en la barra de atajos o abre el asistente en Ajustes."));
    function record(outcome: Outcome, issue?: string) {
      if (!valid()) return;
      const fresh=results(items,key);
      if (JSON.stringify(fresh[id])!==initial) { toast(tr("Los resultados han cambiado en otra ventana.")); return show(); }
      fresh[id]=outcome==="fail" && isIssue(issue) ? {outcome,issue} : {outcome};
      save(key,{version:Journey.version,results:fresh});
      stop();
      const next=items.slice(index+1).concat(items.slice(0,index)).find(c=>!fresh[c.id]);
      if (!log[id] && next) step(next.id);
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
  async function review() {
    const key=storage(), items=checks(), log=results(items,key);
    if (!Object.keys(log).length) return show();
    sheet(tr("Revisar informe"),"testReview");
    const panel=panelNumber, version=Journey.version;
    const details=live(), info=details?await Journey.report():null;
    if (panelNumber!==panel || key!==storage() || (details && !info)) return;
    header(items,log);
    const output={schema:"cielo-tests-v1",version,client:desktopClient?"desktop":"android",
      mode:details?"hardware":"practice",model:details?(jet()?"jet":"gl"):null,
      results:items.map(({id})=>({id,...(log[id]||{outcome:"pending"})}))};
    const stats: Record<string,unknown>={};
    if (info) {
      for (const k of ["network","state","target","controls","video","resolution","reconnectAttempts","roundTripMs","fps","lossPercent"])
        if (info[k]!==undefined) stats[k]=info[k];
    }
    const api=deviceFeatures().apiLevel;
    if (!desktopClient && Number.isInteger(api)) stats.androidApi=api;
    if (desktopClient && window.CieloPlatform && ["darwin","win32","linux"].includes(window.CieloPlatform)) stats.platform=window.CieloPlatform;
    p(tr("Revisa el informe antes de compartirlo. No incluye nombres, direcciones, contraseñas, imágenes ni registros. Cielo no lo envía automáticamente."));
    for (const item of items) {
      const result=log[item.id];
      if (result?.outcome!=="fail") continue;
      const b=btn("",()=>step(item.id),"item",item.ic);
      const text=el("span",item.name,"grow");
      text.append(el("span",result.issue ? issues()[result.issue] : status().fail,"sub"));
      b.append(text,el("span",status().fail,"taTag fail"));
      section.append(b);
    }
    const check=el("input"); check.type="checkbox"; check.id="testMetrics";
    const label=el("label",null,"taOpt");
    label.append(check,el("span",tr("Incluir diagnóstico actual")));
    if (Object.keys(stats).length) section.append(label);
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
