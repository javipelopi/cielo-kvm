"use strict";
// Keep stored 0.5.x indexes stable. A translated name is never an identifier.
function defaultFavorites(): number[] {
  if (android) return [...AndroidTarget.favorites];
  if (windows) return [0,1,2,3,15,6,18];
  if (targetOS === "mac") return [0,1,2,3,4,6,7];
  return [0,1,2,3,4,5,6];
}

function loadFavorites(): number[] {
  const saved: unknown = get(shortcutKey(), null);
  return Array.isArray(saved)
    ? [...new Set(saved.filter((i: unknown): i is number => typeof i === "number" && Number.isInteger(i) && i >= 0 && i < actions.length))]
    : defaultFavorites();
}

// Use pointer capture for both touch and mouse. Only the grip starts a drag,
// leaving the rest of each row available for normal scrolling. Commit on drop.
function makeDraggable(grip: HTMLElement, list: HTMLElement, from: number, move: (a:number,b:number) => void) {
  grip.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const pointer = event.pointerId, sheet = $("sheet");
    const items = Array.from(list.children);
    const row = items[from];
    let to = from, y = event.clientY, frame: number;
    const mark = () => {
      let index = items.findIndex(node => node.getBoundingClientRect().bottom > y);
      if (index === -1) index = items.length - 1;
      if (index === to) return;
      items[to].classList.remove("dropAfter", "dropBefore");
      to = index;
      if (to !== from) items[to].classList.add(to > from ? "dropAfter" : "dropBefore");
    };
    const scroll = () => {
      if (!row.isConnected || !grip.hasPointerCapture(pointer)) return;
      const title = sheet.querySelector(".sheetTitle");
      const top = (title?.getBoundingClientRect().bottom ?? sheet.getBoundingClientRect().top) + 28;
      const bottom = sheet.getBoundingClientRect().bottom - 36;
      const delta = y < top ? Math.max(-12, (y-top)/3) : y > bottom ? Math.min(12, (y-bottom)/3) : 0;
      if (delta) {
        sheet.scrollTop += delta;
        mark();
      }
      frame = requestAnimationFrame(scroll);
    };
    grip.setPointerCapture(pointer);
    row.classList.add("dragging");
    grip.onpointermove = e => {
      if (e.pointerId !== pointer) return;
      y = e.clientY;
      mark();
    };
    grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = e => {
      if (e.pointerId !== pointer) return;
      cancelAnimationFrame(frame);
      grip.onpointermove = grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = null;
      row.classList.remove("dragging");
      items[to].classList.remove("dropAfter", "dropBefore");
      if (e.type === "pointerup" && row.isConnected && from !== to) move(from, to);
    };
    frame = requestAnimationFrame(scroll);
  };
}

function editShortcuts() {
  sheet(tr("Atajos de {0}", osName()), "shortcuts");
  const base = actions.length - personalActions().length;
  const list = el("div", null, "shortcutList"), available = el("div", null, "wrap");
  const announce = el("div", null, "srOnly");
  announce.setAttribute("role", "status");
  list.id = "shortcutList";
  available.id = "availableShortcuts";
  row("plus", tr("Crear combinación"), tr("Elige teclas y modificadores"), shortcutBuilder).id = "newShortcut";
  heading(tr("En la barra"));
  p(tr("Para cambiar el orden, arrastra los atajos por el tirador o usa las flechas. Los que quites de la barra seguirán en la lista de abajo."));
  section.append(list, announce);
  const addHeading = el("h3", tr("Añadir a la barra"));
  section.append(addHeading, available);
  row("reload", tr("Restaurar barra original"), tr("Conserva tus combinaciones en la lista"), () => {
    commit(defaultFavorites());
    $("sheet").scrollTop = 0;
  }).id = "resetShortcuts";
  section.append(btn(tr("Listo"), dismiss, "primary"));

  function commit(order: number[]) {
    save(shortcutKey(), order);
    favorites = order;
    shortcuts();
    render();
  }
  function move(from: number, to: number, focus?: "moveUp" | "moveDown") {
    const order = favorites.slice();
    const [id] = order.splice(from, 1);
    order.splice(to, 0, id);
    commit(order);
    const row = list.children[to];
    if (focus) {
      const control = row.querySelector<HTMLElement>("." + focus + ":enabled") || row.querySelector<HTMLElement>("button:enabled");
      control?.focus({preventScroll:true});
    }
    row.scrollIntoView({block:"nearest"});
    announce.textContent = tr("{0} · posición {1} de {2}", actions[id][0], to + 1, order.length);
  }
  function button(label: string, fn: () => void, cls: string, ic: string, disabled = false) {
    const b = btn("", fn, cls, ic);
    b.title = label;
    b.setAttribute("aria-label", label);
    b.disabled = disabled;
    return b;
  }
  function render() {
    list.replaceChildren();
    available.replaceChildren();
    if (!favorites.length) list.append(el("p", tr("Elige un atajo de la lista.")));
    favorites.forEach((id, index) => {
      const [label, hint] = actions[id];
      const line = el("div", null, "shortcutItem");
      line.dataset.shortcut = String(id);
      const grip = el("div", null, "grip");
      grip.innerHTML = icon("grip");
      grip.title = tr("Arrastrar para mover");
      const title = el("div", label, "grow");
      title.append(el("div", hint, "sub"));
      line.append(grip, title);
      if (id >= base)
        line.append(button(tr("Editar {0}", label), () => shortcutBuilder(id-base), "editCombo", "edit"));
      line.append(
        button(tr("Subir {0}", label), () => move(index, index-1, "moveUp"), "moveUp", "down", !index),
        button(tr("Bajar {0}", label), () => move(index, index+1, "moveDown"), "moveDown", "down", index === favorites.length-1),
        button(tr("Quitar {0} de la barra", label), () => commit(favorites.filter(v => v !== id)), "unpin", "x"),
      );
      makeDraggable(grip, list, index, move);
      list.append(line);
    });
    actions.forEach(([label, hint], id) => {
      if (favorites.includes(id)) return;
      const add = btn(label, () => commit([...favorites, id]), "chip", "plus");
      add.dataset.shortcut = String(id);
      add.append(el("span", hint));
      if (id < base) available.append(add);
      else {
        const group = el("div", null, "customChoice");
        group.append(add, button(tr("Editar {0}", label), () => shortcutBuilder(id-base), "editCombo", "edit"));
        available.append(group);
      }
    });
    addHeading.hidden = !available.childElementCount;
  }
  render();
}
