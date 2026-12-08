import { describe, expect, it } from "vitest";
import { addUnit, emptyDoc, makeUnit, parseClip, pasteUnits, placementMap, serializeUnits } from "../src/model/doc";

const withItems = (ids: string[]) => {
  const u = makeUnit("chest", 0, 0, 4, 1);
  u.slots = ids.map((i) => [i]);
  return addUnit(emptyDoc(), u);
};

describe("cross-document clipboard", () => {
  it("round-trips through text and keeps position + items in an empty doc", () => {
    const a = withItems(["stone", "dirt", "sand", "gravel"]);
    const units = parseClip(serializeUnits(a.units))!;
    const r = pasteUnits(emptyDoc(), units);
    expect(r.doc.units).toHaveLength(1);
    expect([r.doc.units[0].x, r.doc.units[0].y]).toEqual([0, 0]);
    expect(r.kept).toBe(4);
    expect(r.dropped).toBe(0);
    expect(r.doc.units[0].id).not.toBe(a.units[0].id);
  });
  it("drops items already placed in the target, shifts when the spot is taken", () => {
    const a = withItems(["stone", "dirt", "sand", "gravel"]);
    const b = withItems(["dirt", "oak_log"]);
    const r = pasteUnits(b, parseClip(serializeUnits(a.units))!);
    expect(r.dropped).toBe(1);
    expect(r.kept).toBe(3);
    expect(r.doc.units[1].y).toBeGreaterThan(0);
    const pm = placementMap(r.doc);
    expect(pm.size).toBe(5);
  });
  it("rejects foreign text", () => {
    expect(parseClip("hello")).toBeNull();
    expect(parseClip('{"format":"other","units":[]}')).toBeNull();
    expect(parseClip("{broken storagelayout/units@1")).toBeNull();
  });
});
