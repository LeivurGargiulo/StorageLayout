import { describe, expect, it } from "vitest";
import { addUnit, duplicateUnits, emptyDoc, makeUnit, moveSlots, normalizeDoc, overlaps, placeItems, setPerSlot, placementMap } from "../src/model/doc";
import { buildPreset, addGroup } from "../src/model/presets";

describe("duplicate", () => {
  it("keeps the group's relative arrangement, names and sizes; copies start empty; no overlaps", () => {
    let doc = addGroup(emptyDoc(), buildPreset("cross", "chest", 10, 10, 6, 2));
    const before = doc.units.length;
    doc = { ...doc, units: doc.units.map((u, i) => (i === 0 ? { ...u, slots: u.slots.map(() => ["stone"]) } : u)) };
    const { doc: out, newIds } = duplicateUnits(doc, new Set(doc.units.map((u) => u.id)));
    expect(newIds.length).toBe(before);
    expect(out.units.length).toBe(before * 2);
    const copies = out.units.filter((u) => newIds.includes(u.id));
    const dy = copies[0].y - doc.units[0].y;
    copies.forEach((c, i) => {
      const o = doc.units[i];
      expect([c.name, c.kind, c.cols, c.rows, c.facing, c.x, c.y - dy]).toEqual([o.name, o.kind, o.cols, o.rows, o.facing, o.x, o.y]);
      expect(c.slots.every((s) => s.length === 0)).toBe(true);
    });
    for (const a of out.units) for (const b of out.units) if (a !== b) expect(overlaps(a, b)).toBe(false);
  });
  it("single unit duplicate keeps x", () => {
    const doc = addUnit(emptyDoc(), makeUnit("chest", 3, 2, 4, 2));
    const { doc: out } = duplicateUnits(doc, new Set([doc.units[0].id]));
    expect(out.units[1].x).toBe(3);
  });
});

describe("multi-item slots", () => {
  const mk = () => {
    const doc = addUnit(emptyDoc(), { ...makeUnit("chest", 0, 0, 3, 1), perSlot: 3 });
    return { doc, id: doc.units[0].id };
  };
  it("single drops append up to capacity, then swap", () => {
    let { doc, id } = mk();
    for (const it of ["a", "b", "c"]) doc = placeItems(doc, [it], id, 0).doc;
    expect(doc.units[0].slots[0]).toEqual(["a", "b", "c"]);
    doc = placeItems(doc, ["d"], id, 0).doc; // full: replaces, displaced go to library
    expect(doc.units[0].slots[0]).toEqual(["d"]);
    expect(placementMap(doc).has("a")).toBe(false);
  });
  it("multi drop fills slots to capacity and skips full ones", () => {
    let { doc, id } = mk();
    doc = placeItems(doc, ["a", "b", "c", "d", "e"], id, 0).doc;
    expect(doc.units[0].slots).toEqual([["a", "b", "c"], ["d", "e"], []]);
  });
  it("moving a slot merges as a group, or swaps groups when full", () => {
    let { doc, id } = mk();
    doc = placeItems(doc, ["a", "b"], id, 0).doc;
    doc = placeItems(doc, ["c"], id, 1).doc;
    const merged = moveSlots(doc, [{ unitId: id, idx: 1 }], id, 0).doc;
    expect(merged.units[0].slots[0]).toEqual(["a", "b", "c"]);
    expect(merged.units[0].slots[1]).toEqual([]);
    const swapped = moveSlots(placeItems(merged, ["x"], id, 2).doc, [{ unitId: id, idx: 2 }], id, 0).doc;
    expect(swapped.units[0].slots[0]).toEqual(["x"]);
    expect(swapped.units[0].slots[2]).toEqual(["a", "b", "c"]);
  });
  it("lowering per-slot returns overflow items", () => {
    let { doc, id } = mk();
    doc = placeItems(doc, ["a", "b", "c"], id, 0).doc;
    doc = setPerSlot(doc, id, 1);
    expect(doc.units[0].slots[0]).toEqual(["a"]);
  });
  it("normalizes old saves (string|null slots)", () => {
    const old = { name: "x", ignored: [], units: [{ id: "u", kind: "chest", name: "c", x: 0, y: 0, cols: 2, rows: 1, facing: "south", slots: ["stone", null] }] };
    const d = normalizeDoc(old);
    expect(d.units[0].slots).toEqual([["stone"], []]);
    expect(d.units[0].perSlot).toBe(1);
  });
});

import { moveSlots as mvSlots } from "../src/model/doc";
describe("move keeps shape", () => {
  const mkDoc = () => {
    const a = makeUnit("chest", 0, 0, 5, 3), b = makeUnit("chest", 10, 0, 6, 4);
    a.slots = a.slots.map(() => []);
    a.slots[0] = ["a"]; a.slots[2] = ["b"]; a.slots[5 + 1] = ["c"]; // (0,0) (0,2) (1,1)
    return addUnit(addUnit(emptyDoc(), a), b);
  };
  it("lands the grabbed slot on the target and keeps offsets", () => {
    const d = mkDoc(), [a, b] = d.units;
    const src = [0, 2, 6].map((idx) => ({ unitId: a.id, idx }));
    const r = mvSlots(d, src, b.id, 1 * 6 + 2, src[0]); // drop anchor (0,0) on (1,2)
    const t = r.doc.units[1];
    expect([t.slots[8], t.slots[10], t.slots[15]]).toEqual([["a"], ["b"], ["c"]]);
    expect(r.doc.units[0].slots.every((s) => s.length === 0)).toBe(true);
  });
  it("nudges the shape back inside the unit", () => {
    const d = mkDoc(), [a, b] = d.units;
    const src = [0, 2, 6].map((idx) => ({ unitId: a.id, idx }));
    const r = mvSlots(d, src, b.id, 3 * 6 + 5, src[0]); // too far right/down
    const t = r.doc.units[1];
    expect(t.slots.filter((s) => s.length).length).toBe(3);
    expect(t.slots[2 * 6 + 3]).toEqual(["a"]); // anchor clamped to row 2, col 3 so the whole shape fits
  });
});
