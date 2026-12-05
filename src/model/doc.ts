import { produce } from "immer";
import { MAX_PER_SLOT, UNIT_KINDS, type Doc, type Facing, type Unit, type UnitKind } from "../types";

export const emptyDoc = (): Doc => ({ name: "Untitled Layout", units: [], ignored: [] });

let counter = 0;
export const newId = () => `u${Date.now().toString(36)}${(counter++).toString(36)}`;

export const slotKey = (unitId: string, idx: number) => `${unitId}:${idx}`;
export function parseSlotKey(key: string): { unitId: string; idx: number } {
  const i = key.lastIndexOf(":");
  return { unitId: key.slice(0, i), idx: Number(key.slice(i + 1)) };
}

export interface Placement {
  unitId: string;
  idx: number;
}

export const emptySlots = (n: number): string[][] => Array.from({ length: n }, () => []);

/** Accepts older saves (slots as string|null, no perSlot) and fills defaults. */
export function normalizeDoc(raw: unknown): Doc {
  const d = raw as Partial<Doc> | null;
  if (!d || !Array.isArray(d.units)) throw new Error("not a StorageLayout file");
  const seen = new Set<string>();
  return {
    name: d.name ?? "Untitled Layout",
    ignored: Array.isArray(d.ignored) ? d.ignored : [],
    units: d.units.map((u) => {
      const cols = Math.max(1, u.cols | 0);
      const rows = Math.max(1, u.rows | 0);
      const perSlot = UNIT_KINDS[u.kind]?.fixed ? 1 : Math.min(MAX_PER_SLOT, Math.max(1, (u as Partial<Unit>).perSlot ?? 1));
      const slots = Array.from({ length: cols * rows }, (_, i) => {
        const v = (u.slots as unknown[] | undefined)?.[i];
        const list = Array.isArray(v) ? (v as string[]) : typeof v === "string" ? [v] : [];
        return list.filter((id) => !seen.has(id) && (seen.add(id), true)).slice(0, perSlot);
      });
      return { ...u, cols, rows, perSlot, facing: u.facing ?? "south", slots };
    }),
  };
}

/** itemId -> where it is placed */
export function placementMap(doc: Doc): Map<string, Placement> {
  const m = new Map<string, Placement>();
  for (const u of doc.units) {
    u.slots.forEach((ids, idx) => {
      for (const id of ids) m.set(id, { unitId: u.id, idx });
    });
  }
  return m;
}

export const itemCount = (u: Unit) => u.slots.reduce((n, s) => n + s.length, 0);
export const filledSlots = (u: Unit) => u.slots.reduce((n, s) => n + (s.length ? 1 : 0), 0);

export function overlaps(a: Pick<Unit, "x" | "y" | "cols" | "rows">, b: Pick<Unit, "x" | "y" | "cols" | "rows">): boolean {
  return a.x < b.x + b.cols && b.x < a.x + a.cols && a.y < b.y + b.rows && b.y < a.y + a.rows;
}

export function isFree(doc: Doc, rect: Pick<Unit, "x" | "y" | "cols" | "rows">, ignoreIds: ReadonlySet<string> = new Set()): boolean {
  return doc.units.every((u) => ignoreIds.has(u.id) || !overlaps(u, rect));
}

/** Find the nearest free spot (spiral scan, row-major near the wanted position). */
export function findFreeSpot(doc: Doc, want: { x: number; y: number; cols: number; rows: number }): { x: number; y: number } {
  for (let r = 0; r < 200; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const rect = { ...want, x: want.x + dx, y: want.y + dy };
        if (isFree(doc, rect)) return { x: rect.x, y: rect.y };
      }
    }
  }
  return { x: want.x, y: want.y };
}

export function makeUnit(kind: UnitKind, x: number, y: number, cols?: number, rows?: number): Unit {
  const fixed = UNIT_KINDS[kind].fixed;
  const c = fixed?.cols ?? cols ?? 8;
  const r = fixed?.rows ?? rows ?? 4;
  return { id: newId(), kind, name: UNIT_KINDS[kind].label, x, y, cols: c, rows: r, facing: "south", perSlot: 1, slots: emptySlots(c * r) };
}

export function addUnit(doc: Doc, unit: Unit): Doc {
  return produce(doc, (d) => {
    const spot = findFreeSpot(doc, unit);
    d.units.push({ ...unit, x: spot.x, y: spot.y });
  });
}

export function removeUnits(doc: Doc, ids: ReadonlySet<string>): Doc {
  return produce(doc, (d) => {
    d.units = d.units.filter((u) => !ids.has(u.id));
  });
}

/** Move units by (dx,dy). Returns same doc if the result would overlap anything. */
export function moveUnits(doc: Doc, ids: ReadonlySet<string>, dx: number, dy: number): Doc {
  if (dx === 0 && dy === 0) return doc;
  if (!canMoveUnits(doc, ids, dx, dy)) return doc;
  return produce(doc, (d) => {
    for (const u of d.units) if (ids.has(u.id)) {
      u.x += dx;
      u.y += dy;
    }
  });
}

export function canMoveUnits(doc: Doc, ids: ReadonlySet<string>, dx: number, dy: number): boolean {
  const others = doc.units.filter((u) => !ids.has(u.id));
  return !doc.units
    .filter((u) => ids.has(u.id))
    .map((u) => ({ ...u, x: u.x + dx, y: u.y + dy }))
    .some((m) => others.some((o) => overlaps(m, o)));
}

/**
 * Places copies of `src` as one group: same names, types, sizes, facing and relative arrangement.
 * The whole group is shifted down by the smallest amount that avoids overlaps. Items are NOT copied
 * (each item can live in only one slot), so copies start empty.
 */
export function placeCopies(doc: Doc, src: readonly Unit[]): { doc: Doc; newIds: string[] } {
  if (src.length === 0) return { doc, newIds: [] };
  const minY = Math.min(...src.map((u) => u.y));
  const maxY = Math.max(...src.map((u) => u.y + u.rows));
  let dy = maxY - minY + 1;
  const copies = (d: number): Unit[] =>
    src.map((u) => ({ ...u, id: newId(), y: u.y + d, slots: emptySlots(u.cols * u.rows) }));
  let group = copies(dy);
  while (group.some((c) => doc.units.some((o) => overlaps(c, o))) && dy < 2000) {
    dy++;
    group = copies(dy);
  }
  return { doc: produce(doc, (d) => void d.units.push(...group)), newIds: group.map((c) => c.id) };
}

export function duplicateUnits(doc: Doc, ids: ReadonlySet<string>): { doc: Doc; newIds: string[] } {
  return placeCopies(doc, doc.units.filter((u) => ids.has(u.id)));
}

export function resizeUnit(doc: Doc, id: string, cols: number, rows: number): Doc {
  const u = doc.units.find((x) => x.id === id);
  if (!u || UNIT_KINDS[u.kind].fixed) return doc;
  cols = Math.max(1, Math.min(64, Math.round(cols)));
  rows = Math.max(1, Math.min(64, Math.round(rows)));
  if (cols === u.cols && rows === u.rows) return doc;
  if (!isFree(doc, { x: u.x, y: u.y, cols, rows }, new Set([id]))) return doc;
  return produce(doc, (d) => {
    const t = d.units.find((x) => x.id === id)!;
    const slots = emptySlots(cols * rows);
    for (let r = 0; r < Math.min(rows, t.rows); r++)
      for (let c = 0; c < Math.min(cols, t.cols); c++) slots[r * cols + c] = t.slots[r * t.cols + c];
    t.cols = cols;
    t.rows = rows;
    t.slots = slots;
  });
}

/** Set items-per-slot. Lowering it sends overflow items back to the library. */
export function setPerSlot(doc: Doc, id: string, n: number): Doc {
  const u = doc.units.find((x) => x.id === id);
  if (!u || UNIT_KINDS[u.kind].fixed) return doc;
  n = Math.max(1, Math.min(MAX_PER_SLOT, Math.round(n)));
  if (n === u.perSlot) return doc;
  return produce(doc, (d) => {
    const t = d.units.find((x) => x.id === id)!;
    t.perSlot = n;
    for (const s of t.slots) if (s.length > n) s.length = n;
  });
}

export function patchUnit(doc: Doc, id: string, patch: Partial<Pick<Unit, "name" | "kind" | "facing">>): Doc {
  return produce(doc, (d) => {
    const u = d.units.find((x) => x.id === id);
    if (!u) return;
    if (patch.name !== undefined) u.name = patch.name;
    if (patch.facing !== undefined) u.facing = patch.facing as Facing;
    if (patch.kind !== undefined && patch.kind !== u.kind) {
      const fixed = UNIT_KINDS[patch.kind].fixed;
      u.kind = patch.kind;
      if (fixed) {
        u.perSlot = 1;
        if (u.cols !== fixed.cols || u.rows !== fixed.rows) {
          u.cols = fixed.cols;
          u.rows = fixed.rows;
          u.slots = emptySlots(fixed.cols * fixed.rows);
        } else for (const s of u.slots) if (s.length > 1) s.length = 1;
      }
    }
  });
}

export function unplace(doc: Doc, itemIds: ReadonlySet<string>): Doc {
  if (itemIds.size === 0) return doc;
  return produce(doc, (d) => {
    for (const u of d.units) {
      for (let i = 0; i < u.slots.length; i++) {
        if (u.slots[i].some((id) => itemIds.has(id))) u.slots[i] = u.slots[i].filter((id) => !itemIds.has(id));
      }
    }
  });
}

export function clearUnits(doc: Doc, ids: ReadonlySet<string>): Doc {
  return produce(doc, (d) => {
    for (const u of d.units) if (ids.has(u.id)) u.slots = emptySlots(u.slots.length);
  });
}

export function clearAll(doc: Doc): Doc {
  return clearUnits(doc, new Set(doc.units.map((u) => u.id)));
}

export function setIgnored(doc: Doc, itemIds: ReadonlySet<string>, ignored: boolean): Doc {
  const set = new Set(doc.ignored);
  for (const id of itemIds) ignored ? set.add(id) : set.delete(id);
  const next = produce(doc, (d) => void (d.ignored = [...set]));
  return ignored ? unplace(next, itemIds) : next;
}

/** Items in the given slots, in unit/slot order. */
export function itemsInSlots(doc: Doc, sources: readonly Placement[]): string[] {
  const ordered = [...sources].sort((a, b) => {
    const ua = doc.units.findIndex((u) => u.id === a.unitId);
    const ub = doc.units.findIndex((u) => u.id === b.unitId);
    return ua - ub || a.idx - b.idx;
  });
  return ordered.flatMap((s) => doc.units.find((u) => u.id === s.unitId)?.slots[s.idx] ?? []);
}

/**
 * Place items starting at (unitId, idx).
 * - One item onto a full slot: swap (the displaced items go to `swapInto` if given and empty, else back to the library).
 * - Otherwise items fill slots from idx onward, each up to the unit's per-slot capacity (slots that are full are skipped).
 * Items already placed elsewhere are moved. Returns the new doc and the position after the last used slot.
 */
export function placeItems(
  doc: Doc,
  itemIds: readonly string[],
  unitId: string,
  idx: number,
  swapInto?: Placement,
): { doc: Doc; next: Placement | null } {
  const target = doc.units.find((u) => u.id === unitId);
  if (!target || itemIds.length === 0) return { doc, next: null };
  const moving = new Set(itemIds);
  let next: Placement | null = null;
  const out = produce(doc, (d) => {
    const strip = () => {
      for (const u of d.units) for (let i = 0; i < u.slots.length; i++) {
        if (u.slots[i].some((id) => moving.has(id))) u.slots[i] = u.slots[i].filter((id) => !moving.has(id));
      }
    };
    const t = d.units.find((u) => u.id === unitId)!;
    const cap = t.perSlot;
    if (itemIds.length === 1) {
      const id = itemIds[0];
      const wasHere = t.slots[idx].includes(id);
      strip();
      const cur = t.slots[idx];
      if (cur.length < cap || wasHere) {
        cur.push(id);
        next = { unitId, idx };
        return;
      }
      const displaced = [...cur];
      t.slots[idx] = [id];
      const su = swapInto && d.units.find((u) => u.id === swapInto.unitId);
      if (su && su.slots[swapInto!.idx].length === 0) su.slots[swapInto!.idx] = displaced.slice(0, su.perSlot);
      next = { unitId, idx: idx + 1 };
      return;
    }
    strip();
    let cursor = idx;
    for (const id of itemIds) {
      while (cursor < t.slots.length && t.slots[cursor].length >= cap) cursor++;
      if (cursor >= t.slots.length) break;
      t.slots[cursor].push(id);
    }
    next = { unitId, idx: cursor };
  });
  return { doc: out, next };
}

/** Move the contents of the given slots so that they land at (unitId, idx). A single slot merges into / swaps with the target as a group. */
export function moveSlots(doc: Doc, sources: readonly Placement[], unitId: string, idx: number): { doc: Doc; next: Placement | null } {
  const ids = itemsInSlots(doc, sources);
  if (ids.length === 0) return { doc, next: null };
  if (sources.length === 1) {
    const src = sources[0];
    if (src.unitId === unitId && src.idx === idx) return { doc, next: { unitId, idx } };
    const tu = doc.units.find((u) => u.id === unitId);
    const su = doc.units.find((u) => u.id === src.unitId);
    if (tu && su) {
      const tgt = tu.slots[idx];
      if (tgt.length + ids.length <= tu.perSlot) {
        return {
          doc: produce(doc, (d) => {
            d.units.find((u) => u.id === src.unitId)!.slots[src.idx] = [];
            d.units.find((u) => u.id === unitId)!.slots[idx].push(...ids);
          }),
          next: { unitId, idx },
        };
      }
      if (tgt.length > 0 && ids.length <= tu.perSlot && tgt.length <= su.perSlot) {
        return {
          doc: produce(doc, (d) => {
            const a = d.units.find((u) => u.id === src.unitId)!;
            const b = d.units.find((u) => u.id === unitId)!;
            const old = [...b.slots[idx]];
            b.slots[idx] = ids;
            a.slots[src.idx] = old;
          }),
          next: { unitId, idx },
        };
      }
    }
  }
  return placeItems(doc, ids, unitId, idx);
}

/** Next slot with no items at/after position (wraps across units in canvas order). */
export function nextEmptySlot(doc: Doc, from: Placement | null): Placement | null {
  const order = orderedUnits(doc);
  let ui = from ? order.findIndex((u) => u.id === from.unitId) : 0;
  const start = from ? from.idx : 0;
  if (ui < 0) ui = 0;
  for (let k = ui; k < order.length; k++) {
    const u = order[k];
    for (let i = k === ui ? start : 0; i < u.slots.length; i++) if (u.slots[i].length === 0) return { unitId: u.id, idx: i };
  }
  return null;
}

/** Canvas reading order: top-to-bottom, left-to-right. */
export function orderedUnits(doc: Doc, only?: ReadonlySet<string>): Unit[] {
  return [...doc.units].filter((u) => !only || only.has(u.id)).sort((a, b) => a.y - b.y || a.x - b.x);
}
