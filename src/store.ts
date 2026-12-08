import { create } from "zustand";
import type { CatalogItem, Doc, Unit, UnitKind } from "./types";
import { UNIT_KINDS } from "./types";
import * as D from "./model/doc";
import { autoFill, type AutoFillOptions } from "./model/autofill";

const STORAGE_KEY = "storagelayout.doc.v1";
const HISTORY_LIMIT = 200;

export interface View { x: number; y: number; zoom: number }

interface State {
  catalog: CatalogItem[];
  itemById: Map<string, CatalogItem>;
  doc: Doc;
  past: Doc[];
  future: Doc[];
  placed: Map<string, D.Placement>;
  // selection
  selItems: Set<string>;
  selSlots: Set<string>; // slotKey
  selUnits: Set<string>;
  cursor: D.Placement | null;
  view: View;
  toast: string | null;
  clip: Unit[];
  slotAnchor: D.Placement | null;

  setCatalog(items: CatalogItem[]): void;
  /** apply a pure doc transform as one undo step */
  commit(fn: (d: Doc) => Doc): void;
  undo(): void;
  redo(): void;
  loadDoc(d: Doc): void;
  setName(n: string): void;
  setView(v: View): void;
  say(msg: string | null): void;

  selectItems(ids: Set<string>): void;
  selectSlots(keys: Set<string>): void;
  selectUnits(ids: Set<string>): void;
  setCursor(p: D.Placement | null): void;
  setSlotAnchor(p: D.Placement | null): void;

  addUnit(kind: UnitKind, x: number, y: number): void;
  removeSelectedUnits(): void;
  unplaceSelection(): void;
  placeAtCursor(ids: string[]): void;
  autoFill(o: AutoFillOptions): void;
  duplicateSelected(): void;
  /** Copies the selected units; returns the clipboard text to put on the system clipboard (or null). */
  copySelected(): string | null;
  paste(units?: Unit[]): void;
}

function loadSaved(): Doc {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return D.normalizeDoc(JSON.parse(raw));
  } catch { /* ignore corrupt save */ }
  return D.emptyDoc();
}

const initial = typeof localStorage !== "undefined" ? loadSaved() : D.emptyDoc();

export const useStore = create<State>((set, get) => {
  const apply = (doc: Doc, extra: Partial<State> = {}) =>
    set({ doc, placed: D.placementMap(doc), ...extra });

  return {
    catalog: [],
    itemById: new Map(),
    doc: initial,
    past: [],
    future: [],
    placed: D.placementMap(initial),
    selItems: new Set(),
    selSlots: new Set(),
    selUnits: new Set(),
    cursor: null,
    view: { x: 80, y: 80, zoom: 1 },
    toast: null,
    clip: [],
    slotAnchor: null,

    setCatalog: (items) => set({ catalog: items, itemById: new Map(items.map((i) => [i.id, i])) }),

    commit: (fn) => {
      const { doc, past } = get();
      const next = fn(doc);
      if (next === doc) return;
      apply(next, { past: [...past.slice(-HISTORY_LIMIT), doc], future: [] });
    },
    undo: () => {
      const { past, doc, future } = get();
      if (!past.length) return;
      apply(past[past.length - 1], { past: past.slice(0, -1), future: [doc, ...future] });
    },
    redo: () => {
      const { past, doc, future } = get();
      if (!future.length) return;
      apply(future[0], { past: [...past, doc], future: future.slice(1) });
    },
    loadDoc: (d) => apply(d, { past: [], future: [], selItems: new Set(), selSlots: new Set(), selUnits: new Set(), cursor: null }),
    setName: (n) => get().commit((d) => (d.name === n ? d : { ...d, name: n })),
    setView: (view) => set({ view }),
    say: (toast) => set({ toast }),

    selectItems: (selItems) => set({ selItems }),
    selectSlots: (selSlots) => set({ selSlots }),
    selectUnits: (selUnits) => set({ selUnits }),
    setCursor: (cursor) => set({ cursor }),
    setSlotAnchor: (slotAnchor) => set({ slotAnchor }),

    addUnit: (kind, x, y) => {
      const u = D.makeUnit(kind, x, y);
      const before = get().doc.units.length;
      get().commit((d) => D.addUnit(d, u));
      const added = get().doc.units[before];
      if (added) set({ selUnits: new Set([added.id]), selSlots: new Set() });
    },
    removeSelectedUnits: () => {
      const ids = get().selUnits;
      if (!ids.size) return;
      get().commit((d) => D.removeUnits(d, ids));
      set({ selUnits: new Set(), selSlots: new Set() });
    },
    unplaceSelection: () => {
      const { selSlots, selItems, doc } = get();
      const ids = new Set<string>(), copies = new Set<string>();
      for (const k of selSlots) {
        const { unitId, idx } = D.parseSlotKey(k);
        const u = doc.units.find((x) => x.id === unitId);
        for (const id of u?.slots[idx] ?? []) (u?.copy ? copies : ids).add(id);
      }
      for (const id of selItems) if (get().placed.has(id)) ids.add(id);
      get().commit((d) => D.unplace(D.unplace(d, ids), copies, true));
      set({ selSlots: new Set() });
    },
    placeAtCursor: (ids) => {
      const { doc, cursor } = get();
      const start = D.nextEmptySlot(doc, cursor);
      if (!start) return get().say("No empty slot left. Add a unit or pick a slot.");
      const res = D.placeItems(doc, ids, start.unitId, start.idx);
      get().commit(() => res.doc);
      set({ cursor: res.next ? D.nextEmptySlot(res.doc, res.next) : null });
    },
    duplicateSelected: () => {
      const { selUnits, doc } = get();
      if (!selUnits.size) return get().say("Select one or more units first (drag a box around them)");
      const r = D.duplicateUnits(doc, selUnits);
      get().commit(() => r.doc);
      set({ selUnits: new Set(r.newIds), selSlots: new Set() });
    },
    copySelected: () => {
      const { selUnits, doc } = get();
      if (!selUnits.size) return null;
      const units = doc.units.filter((u) => selUnits.has(u.id));
      set({ clip: units });
      get().say(`Copied ${units.length} unit${units.length > 1 ? "s" : ""} (also on the system clipboard: paste in another tab)`);
      return D.serializeUnits(units);
    },
    paste: (units) => {
      const src = units ?? get().clip;
      if (!src.length) return get().say("Nothing copied yet (Ctrl+C on selected units)");
      const r = D.pasteUnits(get().doc, src);
      get().commit(() => r.doc);
      set({ selUnits: new Set(r.newIds), selSlots: new Set() });
      get().say(`Pasted ${src.length} unit${src.length > 1 ? "s" : ""} with ${r.kept} items` + (r.dropped ? ` (${r.dropped} skipped: already placed here)` : ""));
    },
    autoFill: (o) => {
      const { doc, catalog } = get();
      const res = autoFill(doc, catalog, o);
      get().commit(() => res.doc);
      get().say(res.placed ? `Placed ${res.placed} items` : "Nothing to place (no free slots or no matching items)");
    },
  };
});

// autosave (debounced)
let t: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe((s, p) => {
  if (s.doc === p.doc) return;
  clearTimeout(t);
  t = setTimeout(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s.doc)); } catch { /* quota */ }
  }, 300);
});

export const kindLabel = (k: UnitKind) => UNIT_KINDS[k].label;
