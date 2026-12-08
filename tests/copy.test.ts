import { describe, expect, it } from "vitest";
import { addUnit, emptyDoc, makeUnit, normalizeDoc, placeItems, placementMap, setCopy, unplace } from "../src/model/doc";

const mkDoc = () => {
  const a = makeUnit("chest", 0, 0, 3, 1), b = makeUnit("bulk", 0, 5, 3, 1);
  a.slots = [["stone"], ["dirt"], []];
  b.slots = [["stone"], [], []];
  b.copy = true;
  return addUnit(addUnit(emptyDoc(), a), b);
};

describe("stock copies", () => {
  it("normalizeDoc keeps an item in a normal unit and in a copy unit, but not twice in the same scope", () => {
    const d = normalizeDoc(JSON.parse(JSON.stringify(mkDoc())));
    expect(d.units[0].slots[0]).toEqual(["stone"]);
    expect(d.units[1].slots[0]).toEqual(["stone"]);
    const dup = JSON.parse(JSON.stringify(mkDoc()));
    dup.units[1].slots[1] = ["stone"];
    expect(normalizeDoc(dup).units[1].slots[1]).toEqual([]);
  });
  it("copies are not placements", () => {
    const d = mkDoc();
    const pm = placementMap(d);
    expect([...pm.keys()].sort()).toEqual(["dirt", "stone"]);
    expect(pm.get("stone")!.unitId).toBe(d.units[0].id);
  });
  it("moving an item inside normal units leaves the copy alone; placing in a copy leaves the real one", () => {
    const d = mkDoc();
    const r = placeItems(d, ["stone"], d.units[0].id, 2).doc;
    expect(r.units[0].slots[0]).toEqual([]);
    expect(r.units[0].slots[2]).toEqual(["stone"]);
    expect(r.units[1].slots[0]).toEqual(["stone"]);
    const c = placeItems(d, ["dirt"], d.units[1].id, 1).doc;
    expect(c.units[0].slots[1]).toEqual(["dirt"]);
    expect(c.units[1].slots[1]).toEqual(["dirt"]);
  });
  it("unplace respects scope; setCopy(false) drops items already placed elsewhere", () => {
    const d = mkDoc();
    expect(unplace(d, new Set(["stone"]), true).units[0].slots[0]).toEqual(["stone"]);
    expect(unplace(d, new Set(["stone"])).units[1].slots[0]).toEqual(["stone"]);
    const off = setCopy(d, new Set([d.units[1].id]), false);
    expect(off.units[1].copy).toBeUndefined();
    expect(off.units[1].slots[0]).toEqual([]);
  });
});
