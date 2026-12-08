import { useStore } from "../store";
import * as D from "../model/doc";

export interface Payload {
  items: string[];
  /** set when dragging placed slots (so the move frees the source) */
  fromSlots?: D.Placement[];
  /** the slot under the pointer when the drag started: it lands on the drop target, the rest keep their offsets */
  anchor?: D.Placement;
}

let justDragged = false;
/** Call from click handlers: true if the click is the tail of a drag and must be ignored. */
export function wasDrag(): boolean {
  const v = justDragged;
  justDragged = false;
  return v;
}

function ghost(payload: Payload): HTMLDivElement {
  const g = document.createElement("div");
  g.className = "drag-ghost";
  const st = useStore.getState();
  for (const id of payload.items.slice(0, 3)) {
    const it = st.itemById.get(id);
    if (!it) continue;
    const img = document.createElement("img");
    img.src = it.texture;
    g.appendChild(img);
  }
  if (payload.items.length > 1) {
    const b = document.createElement("span");
    b.textContent = String(payload.items.length);
    g.appendChild(b);
  }
  document.body.appendChild(g);
  return g;
}

function applyDrop(payload: Payload, el: Element | null) {
  const s = useStore.getState();
  const slotEl = el?.closest<HTMLElement>("[data-slot]");
  const unitEl = el?.closest<HTMLElement>("[data-unit]");
  let target: D.Placement | null = null;
  if (slotEl) target = D.parseSlotKey(slotEl.dataset.slot!);
  else if (unitEl) target = { unitId: unitEl.dataset.unit!, idx: 0 };

  if (target) {
    const t = target;
    let nextPos: D.Placement | null = null;
    s.commit((d) => {
      const un = D.setIgnored(d, new Set(payload.items), false);
      const res = payload.fromSlots
        ? D.moveSlots(un, payload.fromSlots, t.unitId, t.idx, payload.anchor)
        : D.placeItems(un, payload.items, t.unitId, t.idx);
      nextPos = res.next;
      return res.doc;
    });
    const placed = useStore.getState().placed;
    const left = payload.items.filter((id) => !placed.has(id)).length;
    if (left > 0) s.say(`${left} item${left > 1 ? "s" : ""} didn't fit in that unit and went back to the library`);
    if (!payload.fromSlots) s.selectItems(new Set());
    if (nextPos) s.setCursor(D.nextEmptySlot(useStore.getState().doc, nextPos));
    return;
  }
  if (el?.closest("[data-library]")) {
    s.commit((d) => D.unplace(d, new Set(payload.items), !!payload.fromSlots?.some((f) => d.units.find((u) => u.id === f.unitId)?.copy)));
  }
}

/** Pointer-based drag with a ghost; works under CSS zoom/pan because it hit-tests the DOM. */
export function beginDrag(e: React.PointerEvent, makePayload: () => Payload | null) {
  if (e.button !== 0) return;
  const sx = e.clientX;
  const sy = e.clientY;
  let payload: Payload | null = null;
  let g: HTMLDivElement | null = null;
  let hot: Element | null = null;

  const setHot = (el: Element | null) => {
    const next = el?.closest("[data-slot],[data-unit],[data-library]") ?? null;
    if (next === hot) return;
    hot?.classList.remove("drop-hot");
    next?.classList.add("drop-hot");
    hot = next;
  };

  const move = (ev: PointerEvent) => {
    if (!g) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      payload = makePayload();
      if (!payload || payload.items.length === 0) return cleanup();
      g = ghost(payload);
      document.body.classList.add("dragging");
    }
    g.style.transform = `translate(${ev.clientX + 8}px, ${ev.clientY + 8}px)`;
    g.style.display = "none";
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    g.style.display = "";
    setHot(el);
  };
  const up = (ev: PointerEvent) => {
    if (g && payload) {
      g.style.display = "none";
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      applyDrop(payload, el);
      justDragged = true;
      setTimeout(() => (justDragged = false), 0);
    }
    cleanup();
  };
  const cleanup = () => {
    g?.remove();
    hot?.classList.remove("drop-hot");
    document.body.classList.remove("dragging");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cleanup);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cleanup);
}
