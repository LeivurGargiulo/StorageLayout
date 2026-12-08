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

/** Rows per item group: >1 only in wall mode. */
export const spanOf = (u: Pick<Unit, "wall" | "span">) => (u.wall && u.span > 1 ? u.span : 1);

/** Is this cell the first (clickable) cell of its group? Covered cells of a tower are not slots. */
export const isSlotCell = (u: Pick<Unit, "wall" | "span" | "cols">, idx: number) => {
  const sp = spanOf(u);
  return sp === 1 || Math.floor(idx / u.cols) % sp === 0;
};

/** Map any cell index to the first cell of its group. */
export const slotTarget = (u: Pick<Unit, "wall" | "span" | "cols">, idx: number) => {
  const sp = spanOf(u);
  if (sp === 1) return idx;
  const r = Math.floor(idx / u.cols);
  return Math.floor(r / sp) * sp * u.cols + (idx % u.cols);
};

/** Number of real slots (towers count once). */
export const slotCount = (u: Unit) => u.slots.reduce((n, _, i) => n + (isSlotCell(u, i) ? 1 : 0), 0);

export const emptySlots = (n: number): string[][] => Array.from({ length: n }, () => []);

/** Moves items that sit in covered cells of a tower to the group's first cell (extra items beyond capacity are dropped). */
function compactSpan(u: Pick<Unit, "cols" | "wall" | "span">, slots: string[][], perSlot: number): string[][] {
  if (spanOf(u) === 1) return slots;
  const out = slots.map((s, i) => (isSlotCell(u, i) ? [...s] : []));
  slots.forEach((s, i) => {
    if (isSlotCell(u, i)) return;
    const t = slotTarget(u, i);
    for (const id of s) if (out[t].length < perSlot) out[t].push(id);
  });
  return out;
}

/** Accepts older saves (slots as string|null, no perSlot) and fills defaults. */
export function normalizeDoc(raw: unknown): Doc {
  const d = raw as Partial<Doc> | null;
  if (!d || !Array.isArray(d.units)) throw new Error("not a StorageLayout file");
  const seen = new Set<string>(), seenCopy = new Set<string>(); // items are unique per scope: normal units / stock copies
  return {
    name: d.name ?? "Untitled Layout",
    ignored: Array.isArray(d.ignored) ? d.ignored : [],
    units: d.units.map((u) => {
      const cols = Math.max(1, u.cols | 0);
      const rows = Math.max(1, u.rows | 0);
      const fixed = !!UNIT_KINDS[u.kind]?.fixed;
      const perSlot = fixed ? 1 : Math.min(MAX_PER_SLOT, Math.max(1, (u as Partial<Unit>).perSlot ?? 1));
      const wall = !fixed && !!(u as Partial<Unit>).wall;
      const span = wall ? Math.min(rows, Math.max(1, (u as Partial<Unit>).span ?? 1)) : 1;
      const slots = Array.from({ length: cols * rows }, (_, i) => {
        const v = (u.slots as unknown[] | undefined)?.[i];
        const list = Array.isArray(v) ? (v as string[]) : typeof v === "string" ? [v] : [];
        const sc = (u as Partial<Unit>).copy ? seenCopy : seen;
        return list.filter((id) => !sc.has(id) && (sc.add(id), true)).slice(0, perSlot);
      });
      return { ...u, cols, rows, perSlot, wall, span, facing: u.facing ?? "south", slots: compactSpan({ cols, wall, span } as Unit, slots, perSlot) };
    }),
  };
}

/** itemId -> where it is placed */
export function placementMap(doc: Doc): Map<string, Placement> {
  const m = new Map<string, Placement>();
  for (const u of doc.units) {
    if (u.copy) continue; // stock copies are not placements
    u.slots.forEach((ids, idx) => {
      for (const id of ids) m.set(id, { unitId: u.id, idx });
    });
  }
  return m;
}

export const itemCount = (u: Unit) => u.slots.reduce((n, s) => n + s.length, 0);
export const filledSlots = (u: Unit) => u.slots.reduce((n, s) => n + (s.length ? 1 : 0), 0);

/** Plan-view rectangle of a unit. East/west-facing walls run along the north-south axis, so their footprint is rotated (depth = rows, length = cols). */
export type PlanBox = Pick<Unit, "x" | "y" | "cols" | "rows"> & Partial<Pick<Unit, "wall" | "facing">>;
export const sideWall = (u: Partial<Pick<Unit, "wall" | "facing">>): boolean => !!u.wall && (u.facing === "east" || u.facing === "west");
export const planW = (u: PlanBox): number => (sideWall(u) ? u.rows : u.cols);
export const planH = (u: PlanBox): number => (sideWall(u) ? u.cols : u.rows);

export function overlaps(a: PlanBox, b: PlanBox): boolean {
  return a.x < b.x + planW(b) && b.x < a.x + planW(a) && a.y < b.y + planH(b) && b.y < a.y + planH(a);
}

export function isFree(doc: Doc, rect: PlanBox, ignoreIds: ReadonlySet<string> = new Set()): boolean {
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
  return { id: newId(), kind, name: UNIT_KINDS[kind].label, x, y, cols: c, rows: r, facing: "south", wall: false, span: 1, perSlot: 1, slots: emptySlots(c * r) };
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
  const maxY = Math.max(...src.map((u) => u.y + planH(u)));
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

/** System-clipboard payload for units (so a selection can travel to another tab or file). */
export const CLIP_FORMAT = "storagelayout/units@1";
export const serializeUnits = (units: readonly Unit[]): string => JSON.stringify({ format: CLIP_FORMAT, units });
export function parseClip(text: string | undefined | null): Unit[] | null {
  if (!text || text.length > 20_000_000 || !text.includes(CLIP_FORMAT)) return null;
  try {
    const raw = JSON.parse(text) as { format?: string; units?: unknown };
    if (raw.format !== CLIP_FORMAT || !Array.isArray(raw.units) || !raw.units.length) return null;
    return normalizeDoc({ units: raw.units }).units;
  } catch {
    return null;
  }
}

/**
 * Paste units that may come from another document: keeps position when free (else shifts down),
 * keeps items that are still unplaced here, drops the ones already placed or ignored (items are unique).
 */
export function pasteUnits(doc: Doc, src: readonly Unit[]): { doc: Doc; newIds: string[]; kept: number; dropped: number } {
  const taken = new Set<string>([...placementMap(doc).keys(), ...doc.ignored]);
  const takenCopy = new Set<string>(doc.units.filter((u) => u.copy).flatMap((u) => u.slots.flat()));
  let kept = 0, dropped = 0;
  const base = src.map((u) => ({
    ...u,
    id: newId(),
    slots: u.slots.map((cell) => cell.filter((id) => {
      const t = u.copy ? takenCopy : taken;
      if (t.has(id)) { dropped++; return false; }
      t.add(id); kept++; return true;
    })),
  }));
  let dy = 0;
  const at = (d: number): Unit[] => base.map((u) => ({ ...u, y: u.y + d }));
  let group = at(0);
  while (group.some((c) => doc.units.some((o) => overlaps(c, o))) && dy < 2000) group = at(++dy);
  return { doc: produce(doc, (d) => void d.units.push(...group)), newIds: group.map((c) => c.id), kept, dropped };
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
  if (!isFree(doc, { x: u.x, y: u.y, cols, rows, wall: u.wall, facing: u.facing }, new Set([id]))) return doc;
  return produce(doc, (d) => {
    const t = d.units.find((x) => x.id === id)!;
    const slots = emptySlots(cols * rows);
    for (let r = 0; r < Math.min(rows, t.rows); r++)
      for (let c = 0; c < Math.min(cols, t.cols); c++) slots[r * cols + c] = t.slots[r * t.cols + c];
    t.cols = cols;
    t.rows = rows;
    t.span = Math.min(t.span, rows);
    t.slots = compactSpan(t, slots, t.perSlot);
  });
}

/** Wall mode on/off (any facing; east/west walls run along the north-south axis). Items in covered cells are folded into group-first cells. */
export function setWall(doc: Doc, id: string, wall: boolean): Doc {
  const u = doc.units.find((x) => x.id === id);
  if (!u || UNIT_KINDS[u.kind].fixed || u.wall === wall) return doc;
  return produce(doc, (d) => {
    const t = d.units.find((x) => x.id === id)!;
    t.wall = wall;
    if (!wall) t.span = 1;
    t.slots = compactSpan(t, t.slots, t.perSlot);
  });
}

/** Chests per item (tower height) in wall mode. */
export function setSpan(doc: Doc, id: string, n: number): Doc {
  const u = doc.units.find((x) => x.id === id);
  if (!u || !u.wall) return doc;
  n = Math.max(1, Math.min(u.rows, Math.round(n)));
  if (n === u.span) return doc;
  return produce(doc, (d) => {
    const t = d.units.find((x) => x.id === id)!;
    t.span = n;
    t.slots = compactSpan(t, t.slots, t.perSlot);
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

/** Removes the items from the library placement; with `copyScope` it removes only their stock copies instead. */
export function unplace(doc: Doc, itemIds: ReadonlySet<string>, copyScope = false): Doc {
  if (itemIds.size === 0) return doc;
  return produce(doc, (d) => {
    for (const u of d.units) {
      if (!!u.copy !== copyScope) continue;
      for (let i = 0; i < u.slots.length; i++) {
        if (u.slots[i].some((id) => itemIds.has(id))) u.slots[i] = u.slots[i].filter((id) => !itemIds.has(id));
      }
    }
  });
}

/** Marks units as stock copies (or back). Turning it off drops items that are already placed in a normal unit. */
export function setCopy(doc: Doc, ids: ReadonlySet<string>, copy: boolean): Doc {
  const taken = new Set(placementMap(doc).keys());
  return produce(doc, (d) => {
    for (const u of d.units) if (ids.has(u.id)) {
      if (copy) u.copy = true;
      else {
        delete u.copy;
        u.slots = u.slots.map((s) => s.filter((id) => !taken.has(id) && (taken.add(id), true)));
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
  idx = slotTarget(target, idx);
  const moving = new Set(itemIds);
  let next: Placement | null = null;
  const out = produce(doc, (d) => {
    const strip = () => {
      const scope = !!d.units.find((x) => x.id === unitId)?.copy; // moving inside the same scope only: a stock copy never removes the real placement
      for (const u of d.units) if (!!u.copy === scope) for (let i = 0; i < u.slots.length; i++) {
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
      while (cursor < t.slots.length && (t.slots[cursor].length >= cap || !isSlotCell(t, cursor))) cursor++;
      if (cursor >= t.slots.length) break;
      t.slots[cursor].push(id);
    }
    next = { unitId, idx: cursor };
  });
  return { doc: out, next };
}

/**
 * Moves a multi-slot selection keeping its shape: the grabbed slot (`anchor`, default top-left of the selection)
 * lands on (unitId, idx) and every other slot keeps its row/column offset from it. The shape is nudged inside the
 * target unit if it would stick out. Returns null (caller falls back to sequential placement) when the sources span
 * several units, spans differ, the shape is larger than the target, or it would land on slots that hold other items.
 */
function shapeMove(doc: Doc, sources: readonly Placement[], unitId: string, idx: number, anchor?: Placement): { doc: Doc; next: Placement | null } | null {
  const su = doc.units.find((u) => u.id === sources[0].unitId);
  const tu = doc.units.find((u) => u.id === unitId);
  if (!su || !tu || !sources.every((s) => s.unitId === su.id)) return null;
  const sp = spanOf(su);
  if (sp !== spanOf(tu)) return null;
  const rc = (u: Unit, i: number) => ({ r: Math.floor(Math.floor(i / u.cols) / sp), c: i % u.cols });
  const cells = sources.filter((s) => su.slots[s.idx]?.length).map((s) => ({ idx: s.idx, ...rc(su, s.idx) }));
  if (cells.length < 2) return null;
  const topLeft = cells.reduce((m, c) => (c.r < m.r || (c.r === m.r && c.c < m.c) ? c : m));
  const a = anchor && anchor.unitId === su.id && cells.some((c) => c.idx === anchor.idx) ? rc(su, anchor.idx) : topLeft;
  const rel = cells.map((c) => ({ ...c, dr: c.r - a.r, dc: c.c - a.c }));
  const slotRows = Math.ceil(tu.rows / sp);
  const lo = (k: "dr" | "dc") => Math.min(...rel.map((x) => x[k])), hi = (k: "dr" | "dc") => Math.max(...rel.map((x) => x[k]));
  if (hi("dr") - lo("dr") >= slotRows || hi("dc") - lo("dc") >= tu.cols) return null;
  const t = rc(tu, idx);
  const r0 = Math.min(Math.max(t.r, -lo("dr")), slotRows - 1 - hi("dr"));
  const c0 = Math.min(Math.max(t.c, -lo("dc")), tu.cols - 1 - hi("dc"));
  const dest = rel.map((x) => ({ from: x.idx, to: (r0 + x.dr) * sp * tu.cols + (c0 + x.dc) }));
  const moving = new Set(su.id === tu.id ? cells.map((c) => c.idx) : []);
  if (dest.some((d) => tu.slots[d.to].length > 0 && !moving.has(d.to))) return null;
  const out = produce(doc, (d) => {
    const S = d.units.find((u) => u.id === su.id)!, T = d.units.find((u) => u.id === tu.id)!;
    const content = dest.map((x) => [...S.slots[x.from]]);
    for (const x of dest) S.slots[x.from] = [];
    dest.forEach((x, k) => { T.slots[x.to] = content[k]; });
  });
  const aTo = dest[rel.findIndex((x) => x.dr === 0 && x.dc === 0)]?.to ?? idx;
  return { doc: out, next: { unitId, idx: aTo } };
}

/** Move the contents of the given slots so that they land at (unitId, idx). A single slot merges into / swaps with the target as a group. */
export function moveSlots(doc: Doc, sources: readonly Placement[], unitId: string, idx: number, anchor?: Placement): { doc: Doc; next: Placement | null } {
  const ids = itemsInSlots(doc, sources);
  if (ids.length === 0) return { doc, next: null };
  const tu0 = doc.units.find((u) => u.id === unitId);
  if (tu0) idx = slotTarget(tu0, idx);
  if (sources.length > 1) {
    const shaped = shapeMove(doc, sources, unitId, idx, anchor);
    if (shaped) return shaped;
  }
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
    for (let i = k === ui ? start : 0; i < u.slots.length; i++) if (u.slots[i].length === 0 && isSlotCell(u, i)) return { unitId: u.id, idx: i };
  }
  return null;
}

/** Canvas reading order: top-to-bottom, left-to-right. */
export function orderedUnits(doc: Doc, only?: ReadonlySet<string>): Unit[] {
  return [...doc.units].filter((u) => !only || only.has(u.id)).sort((a, b) => a.y - b.y || a.x - b.x);
}
