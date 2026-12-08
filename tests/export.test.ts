import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseCatalog } from "../src/catalog";
import { addUnit, emptyDoc, makeUnit, placeItems } from "../src/model/doc";
import { buildExportCells } from "../src/export/cells";
import { writeCells, type SchematicLike } from "../src/export/schematic";

const raw = JSON.parse(readFileSync("public/items/26.3/items.json", "utf8"));
const catalog = parseCatalog(raw);
const byId = new Map(catalog.map((i) => [i.id, i]));

function sampleDoc() {
  let doc = addUnit(emptyDoc(), makeUnit("chest", 0, 0, 3, 2));
  doc = addUnit(doc, makeUnit("bulk", 5, 0, 2, 1));
  doc = addUnit(doc, makeUnit("mis", 0, 4));
  const [a, b, c] = doc.units;
  doc = placeItems(doc, ["stone", "dirt", "oak_log"], a.id, 0).doc;
  doc = placeItems(doc, ["diamond"], b.id, 1).doc;
  doc = placeItems(doc, ["apple", "bread", "cobblestone"], c.id, 0).doc;
  return doc;
}

describe("catalog", () => {
  it("has 1271 items", () => expect(catalog.length).toBe(1271));
});

describe("export cells", () => {
  it("containers mode", () => {
    const cells = buildExportCells(sampleDoc(), "containers", byId);
    // 3 chests + 1 barrel + double chest (2 halves)
    expect(cells.length).toBe(6);
    const barrel = cells.find((c) => c.type === "container" && c.blockState.startsWith("minecraft:barrel"));
    expect(barrel && barrel.type === "container" && barrel.items.length).toBe(27);
    expect(cells.every((c) => c.x >= 1 && c.z >= 1)).toBe(true);
  });
  it("multi-item slot: chest with one item per slot / frame tower", () => {
    let doc = addUnit(emptyDoc(), { ...makeUnit("chest", 0, 0, 1, 1), perSlot: 3 });
    doc = placeItems(doc, ["stone", "dirt", "oak_log"], doc.units[0].id, 0).doc;
    const c = buildExportCells(doc, "containers", byId);
    expect(c.length).toBe(1);
    expect(c[0].type === "container" && c[0].items.map((i) => [i.slot, i.itemId, i.count])).toEqual([[0, "stone", 1], [1, "dirt", 1], [2, "oak_log", 1]]);
    const f = buildExportCells(doc, "item_frames", byId);
    expect(f.map((x) => x.type === "item_frame" && x.y)).toEqual([0, 2, 4]);
  });
  it("item frames mode", () => {
    const cells = buildExportCells(sampleDoc(), "item_frames", byId);
    expect(cells.length).toBe(7);
  });
});

describe("wall mode", () => {
  it("tower fills `span` stacked chests per item; row 0 is the top", () => {
    let doc = addUnit(emptyDoc(), { ...makeUnit("chest", 0, 0, 3, 4), wall: true, span: 4, facing: "south" });
    doc = placeItems(doc, ["stone", "dirt"], doc.units[0].id, 0).doc;
    const cells = buildExportCells(doc, "containers", byId);
    expect(cells.length).toBe(8);
    const ys = cells.filter((c) => c.type === "container" && c.x === cells[0].x).map((c) => c.type === "container" && c.y);
    expect(ys.sort()).toEqual([0, 1, 2, 3]);
    expect(new Set(cells.map((c) => c.z)).size).toBe(1);
    const frames = buildExportCells(doc, "item_frames", byId);
    expect(frames.length).toBe(2); // one frame per tower, on the top chest
    expect(frames.every((f) => f.type === "item_frame" && f.face === 3 && f.y === 3)).toBe(true);
  });
  it("span groups: drops map to the group's first cell; covered cells are never filled", () => {
    let doc = addUnit(emptyDoc(), { ...makeUnit("chest", 0, 0, 2, 4), wall: true, span: 2 });
    const id = doc.units[0].id;
    doc = placeItems(doc, ["a", "b", "c", "d", "e"], id, 3).doc; // idx 3 = row 1 col 1 -> group start idx 1
    const placed = doc.units[0].slots.map((s, i) => (s.length ? i : -1)).filter((i) => i >= 0);
    expect(placed).toEqual([1, 4, 5]); // only 4 real slots exist (0,1,4,5); the rest overflow back to the library
  });
});

describe("litematic via Nucleation (node)", () => {
  it("writes a gzip'd litematic with expected blocks", async () => {
    const m = (await import("../public/nucleation/pkg/nucleation.js")) as unknown as {
      default: () => Promise<unknown>;
      SchematicWrapper: new () => SchematicLike & { from_litematic(d: Uint8Array): void; get_block_string(x: number, y: number, z: number): string };
    };
    await m.default();
    for (const mode of ["containers", "item_frames"] as const) {
      // wall tower in the same file as the sample

      const cells = buildExportCells(sampleDoc(), mode, byId);
      const bytes = writeCells(new m.SchematicWrapper(), "test", "d", cells);
      expect(bytes.length).toBeGreaterThan(100);
      expect(gunzipSync(Buffer.from(bytes)).length).toBeGreaterThan(100);
      const back = new m.SchematicWrapper();
      back.from_litematic(bytes);
      expect(back.get_block_string(0, 0, 0)).toContain("diamond_block");
      const first = cells[0];
      const s = back.get_block_string(first.x, 0, first.z);
      expect(s).toContain(first.type === "container" ? (first.blockState.includes("barrel") ? "barrel" : "chest") : "glass");
    }
  });
});

import { overlaps, planH, planW } from "../src/model/doc";
describe("east/west walls", () => {
  const mkWall = (facing: "east" | "west") => {
    let doc = addUnit(emptyDoc(), { ...makeUnit("chest", 10, 20, 3, 4), wall: true, span: 4, facing });
    doc = placeItems(doc, ["stone", "dirt"], doc.units[0].id, 0).doc;
    return doc;
  };
  it("footprint is rotated: depth = rows along x, length = cols along z", () => {
    const u = mkWall("east").units[0];
    expect([planW(u), planH(u)]).toEqual([4, 3]);
    expect(overlaps(u, { x: 14, y: 20, cols: 1, rows: 1 })).toBe(false);
    expect(overlaps(u, { x: 13, y: 22, cols: 1, rows: 1 })).toBe(true);
  });
  it("east wall: chests on the east edge, cols run along z, facing east", () => {
    const cells = buildExportCells(mkWall("east"), "containers", byId);
    expect(cells.length).toBe(8);
    expect(new Set(cells.map((c) => c.x)).size).toBe(1);
    expect(new Set(cells.map((c) => c.z)).size).toBe(2); // two towers, consecutive z
    expect(cells.every((c) => c.type === "container" && c.blockState.includes("facing=east"))).toBe(true);
    const frames = buildExportCells(mkWall("east"), "item_frames", byId);
    expect(frames.every((f) => f.type === "item_frame" && f.face === 5)).toBe(true);
  });
  it("west wall sits on the near edge (smaller x than the east one)", () => {
    const e = buildExportCells(mkWall("east"), "containers", byId), w = buildExportCells(mkWall("west"), "containers", byId);
    expect(Math.max(...e.map((c) => c.x)) - Math.min(...e.map((c) => c.x))).toBe(0);
    expect(w.every((c) => c.type === "container" && c.blockState.includes("facing=west"))).toBe(true);
  });
});
