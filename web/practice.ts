"use strict";
// Only local state. Never open a file, establish a device connection or send a command.
const Practice = (() => {
  const corners=[[18,21],[82,21],[82,78],[18,78]];
  let marker: HTMLSpanElement | undefined, badge: HTMLDivElement | undefined;
  let spot=-1, diskName="", powered=true, rate=4;
  function reset(active: boolean) {
    marker?.remove();
    badge?.remove();
    marker=badge=undefined;
    diskName="";
    powered=true;
    rate=4;
    spot=-1;
    if (!active) return;
    marker=el("span",null,"practiceMarker");
    marker.hidden=true;
    badge=el("div",null,"practiceBadge");
    $("pad").append(marker,badge);
    refresh();
  }
  function refresh() {
    if (!badge) return;
    badge.textContent=[tr("Simulación"),powered?rate+" Mb/s":tr("Apagado"),diskName].filter(Boolean).join("  ·  ");
    $("pad").classList.toggle("demoOff",!powered);
  }
  function next() {
    if (!marker || spot<0) return;
    if (spot===corners.length) {
      marker.hidden=true; spot=-1;
      toast(tr("¡Cuatro de cuatro!"));
      return;
    }
    marker.style.left=corners[spot][0]+"%";
    marker.style.top=corners[spot][1]+"%";
    marker.textContent=(spot+1)+"/4";
    marker.hidden=false;
  }
  function challenge() {
    if (!online || !demo) return;
    dismiss(); powered=true; refresh(); spot=0;
    $("testHint").textContent=tr("Pulsa los cuatro objetivos");
    next();
  }
  function hit(button: string) {
    if (!demo || !marker || spot<0 || button!=="left") return;
    const a=marker.getBoundingClientRect(), b=$("cursor").getBoundingClientRect();
    const x=b.left+b.width/2, y=b.top+b.height/2;
    if (x>=a.left && x<=a.right && y>=a.top && y<=a.bottom) {
      spot++;
      next();
    }
  }
  function panel(title: string) {
    sheet(title,"simulation");
    p(tr("La simulación se ejecuta en este dispositivo. Los cambios se pierden al salir de la prueba."));
  }
  function disk() {
    if (!online || !demo) return;
    panel(tr("USB virtual"));
    if (diskName) {
      note(diskName,tr("Unidad conectada al equipo simulado."));
      row("usb",tr("Expulsar unidad"),diskName,()=>{diskName="";refresh();disk();}).id="demoEject";
    } else {
      for (const name of ["Cielo-Live.iso","Rescue.img"]) {
        row("usb",name,tr("Montar en el equipo simulado"),()=>{
          diskName=name; refresh(); disk();
        });
      }
    }
  }
  function video() {
    if (!online || !demo) return;
    panel(tr("Vídeo y pantalla"));
    CieloTuning.display();
    const pick=choices([1,2,4,8,12,16].map(n=>[n+" Mb/s",n]),rate,tr("Tasa de bits"));
    pick.id="demoRate";
    const estimate=el("p");
    const cost=()=>estimate.textContent=tr("Consumo estimado en una hora · {0} GB",(+pick.value*.45).toFixed(2));
    pick.onchange=cost;cost();section.append(estimate);
    const apply=btn(tr("Aplicar calidad"),()=>{rate=+pick.value;refresh();dismiss();},"primary");
    apply.id="demoApply";
    section.append(apply);
  }
  function power() {
    if (!online || !demo) return;
    panel(tr("Encendido"));
    row("power",powered ? tr("Apagar equipo de prueba"):tr("Encender equipo de prueba"),"",()=>{
      powered=!powered;
      refresh();dismiss();
    });
  }
  return {reset,challenge,hit,disk,video,power};
})();
