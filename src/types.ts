export type UnitKind = "bulk" | "chest" | "mis";
export type Facing = "north" | "south" | "east" | "west";

export interface CatalogItem {
  id: string;
  name: string;
  texture: string;
  maxStackSize: number;
  tab: string; // first creative tab, or "other"
  registration?: string;
  cat: string;
  sub: string;
  tri: string;
}

/** A rectangular block of storage cells placed on the canvas (coordinates in cells). */
export interface Unit {
  id: string;
  kind: UnitKind;
  name: string;
  x: number;
  y: number;
  cols: number;
  rows: number;
  facing: Facing;
  /** Wall mode (Bulk/Chest, facing north/south only): rows are vertical levels (row 0 = top), chests lie in the front plane of the unit */
  wall: boolean;
  /** Wall mode: chests stacked per item (a tower). The item sits in the first cell of each group of `span` rows. */
  span: number;
  /** max items per slot (Bulk/Chest only; MIS is always 1). >1 turns a slot into an MIS-style multi-item chest */
  perSlot: number;
  /** row-major, length cols*rows; each slot is a list of item ids (empty = empty slot) */
  slots: string[][];
  /** Stock copy: items here are duplicates of items stored in another (non-copy) unit, e.g. bulk walls. Does not count as a placement. */
  copy?: boolean;
}

export interface Doc {
  name: string;
  units: Unit[];
  ignored: string[];
}

export const UNIT_KINDS: Record<UnitKind, { label: string; desc: string; fixed?: { cols: number; rows: number } }> = {
  bulk: { label: "Bulk", desc: "Barrel per item, full of that item" },
  chest: { label: "Chest", desc: "Chest per item, full of that item" },
  mis: { label: "MIS", desc: "Double chest with one item per slot (54 types)", fixed: { cols: 9, rows: 6 } },
};

export const SLOT_PX = 38;

export const MAX_PER_SLOT = 27;
