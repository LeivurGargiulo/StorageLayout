import type { CatalogItem, Doc, Facing, Unit } from "../types";

export type ExportMode = "containers" | "item_frames";

export type ExportCell =
  | { type: "container"; x: number; y?: number; z: number; blockState: string; items: { slot: number; itemId: string; count: number }[] }
  /** y = height of the glass block; the frame sits one block above (multi-item slots stack: y = 0, 2, 4, ...) */
  | { type: "item_frame"; x: number; y: number; z: number; itemId: string; /** 1 = flat on glass below (default); 2 = north, 3 = south: attached to the chest behind it */ face?: 1 | 2 | 3 };

export const EXPORT_MODES: { mode: ExportMode; label: string; description: string; suffix: string }[] = [
  { mode: "containers", label: "Containers", description: "Chests/barrels completely filled with each item (MIS = double chest, one item per slot).", suffix: "containers" },
  { mode: "item_frames", label: "Item frames", description: "A glass block per slot with an item frame showing the item.", suffix: "item-frames" },
];

const mc = (id: string) => (id.includes(":") ? id : `minecraft:${id}`);

/**
 * Double chest geometry. `a` is the cell with the lower coordinate along the pair axis.
 * The "right" half holds container slots 0-26 (matches the original tool).
 */
function doubleChest(facing: Facing): { axis: "x" | "z"; a: "left" | "right"; b: "left" | "right" } {
  switch (facing) {
    case "south": return { axis: "x", a: "right", b: "left" };
    case "north": return { axis: "x", a: "left", b: "right" };
    case "west": return { axis: "z", a: "right", b: "left" };
    case "east": return { axis: "z", a: "left", b: "right" };
  }
}

function chestState(facing: Facing, type: "single" | "left" | "right") {
  return `minecraft:chest[facing=${facing},type=${type},waterlogged=false]`;
}

export function misDoubleChestCells(unit: Unit, ox: number, oz: number, itemById: Map<string, CatalogItem>): ExportCell[] {
  const g = doubleChest(unit.facing);
  const entries = unit.slots
    .map((ids, slot) => ({ id: ids[0] as string | undefined, slot }))
    .filter((e): e is { id: string; slot: number } => !!e.id && itemById.has(e.id));
  if (entries.length === 0) return [];
  const mk = (type: "left" | "right", x: number, z: number): ExportCell => {
    const holdsFirst = type === "right";
    return {
      type: "container",
      x,
      z,
      blockState: chestState(unit.facing, type),
      items: entries
        .filter((e) => (holdsFirst ? e.slot < 27 : e.slot >= 27))
        .map((e) => ({ slot: holdsFirst ? e.slot : e.slot - 27, itemId: e.id, count: 1 })),
    };
  };
  return g.axis === "x"
    ? [mk(g.a, ox, oz), mk(g.b, ox + 1, oz)]
    : [mk(g.a, ox, oz), mk(g.b, ox, oz + 1)];
}

/** Builds block cells (x,z in blocks, y=0) normalised so the min coordinate is 0 (+1 offset reserved for the origin marker). */
function wallCells(u: Unit, mode: ExportMode, itemById: Map<string, CatalogItem>, cells: ExportCell[]) {
  const south = u.facing === "south";
  const z = south ? u.y + u.rows - 1 : u.y; // front plane of the footprint
  const sp = Math.max(1, u.span);
  for (let i = 0; i < u.slots.length; i++) {
    const ids = u.slots[i].filter((id) => itemById.has(id));
    if (ids.length === 0) continue;
    const col = i % u.cols;
    const row = Math.floor(i / u.cols);
    const x = u.x + col;
    for (let k = 0; k < sp && row + k < u.rows; k++) {
      const y = u.rows - 1 - (row + k); // row 0 is the top level
      if (mode === "item_frames") {
        if (k === 0) ids.forEach((id, j) => cells.push({ type: "item_frame", x, y, z: south ? z + 1 + j * 2 : z - 1 - j * 2, itemId: id, face: south ? 3 : 2 }));
        continue;
      }
      const items =
        ids.length === 1
          ? Array.from({ length: 27 }, (_, slot) => ({ slot, itemId: ids[0], count: itemById.get(ids[0])!.maxStackSize }))
          : ids.map((id, slot) => ({ slot, itemId: id, count: 1 }));
      cells.push({
        type: "container",
        x,
        y,
        z,
        blockState: u.kind === "bulk" ? `minecraft:barrel[facing=${u.facing}]` : chestState(u.facing, "single"),
        items,
      });
    }
  }
}

export function buildExportCells(doc: Doc, mode: ExportMode, itemById: Map<string, CatalogItem>): ExportCell[] {
  const cells: ExportCell[] = [];
  for (const u of doc.units) {
    if (u.wall && (u.facing === "south" || u.facing === "north") && u.kind !== "mis") {
      wallCells(u, mode, itemById, cells);
      continue;
    }
    if (u.kind === "mis" && mode === "containers") {
      cells.push(...misDoubleChestCells(u, u.x, u.y, itemById));
      continue;
    }
    for (let i = 0; i < u.slots.length; i++) {
      const ids = u.slots[i].filter((id) => itemById.has(id));
      if (ids.length === 0) continue;
      const x = u.x + (i % u.cols);
      const z = u.y + Math.floor(i / u.cols);
      if (mode === "item_frames") {
        ids.forEach((id, j) => cells.push({ type: "item_frame", x, y: j * 2, z, itemId: id }));
      } else {
        // one item: container full of it. Several items (MIS-style chest): one item per container slot, count 1.
        const items =
          ids.length === 1
            ? Array.from({ length: 27 }, (_, slot) => ({ slot, itemId: ids[0], count: itemById.get(ids[0])!.maxStackSize }))
            : ids.map((id, slot) => ({ slot, itemId: id, count: 1 }));
        cells.push({
          type: "container",
          x,
          z,
          blockState: u.kind === "bulk" ? "minecraft:barrel[facing=up]" : chestState(u.facing, "single"),
          items,
        });
      }
    }
  }
  if (cells.length === 0) return cells;
  const minX = Math.min(...cells.map((c) => c.x));
  const minZ = Math.min(...cells.map((c) => c.z));
  // origin marker sits at (0,0,0); shift everything so nothing lands on it
  return cells.map((c) => ({ ...c, x: c.x - minX + 1, z: c.z - minZ + 1 }));
}

export { mc };
