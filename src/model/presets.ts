import { produce } from "immer";
import type { Doc, Unit, UnitKind } from "../types";
import { makeUnit, overlaps } from "./doc";

export type PresetId = "single" | "double" | "cross";

export const PRESETS: { id: PresetId; label: string; desc: string }[] = [
  { id: "single", label: "Single hall", desc: "Two facing rows of storage with a 1-block aisle" },
  { id: "double", label: "Double hall", desc: "Two parallel halls" },
  { id: "cross", label: "Cross", desc: "Four halls around a central core" },
];

function hall(kind: UnitKind, x: number, y: number, len: number, depth: number, vertical: boolean, name: string): Unit[] {
  if (!vertical) {
    const a = makeUnit(kind, x, y, len, depth);
    const b = makeUnit(kind, x, y + depth + 1, len, depth);
    return [{ ...a, facing: "south", name: `${name} A` }, { ...b, facing: "north", name: `${name} B` }];
  }
  const a = makeUnit(kind, x, y, depth, len);
  const b = makeUnit(kind, x + depth + 1, y, depth, len);
  return [{ ...a, facing: "east", name: `${name} A` }, { ...b, facing: "west", name: `${name} B` }];
}

export function buildPreset(id: PresetId, kind: UnitKind, x: number, y: number, len: number, depth: number): Unit[] {
  const W = depth * 2 + 1;
  if (id === "single") return hall(kind, x, y, len, depth, false, "Hall");
  if (id === "double") return [...hall(kind, x, y, len, depth, false, "Hall 1"), ...hall(kind, x, y + W + 2, len, depth, false, "Hall 2")];
  return [
    ...hall(kind, x, y - len, len, depth, true, "North"),
    ...hall(kind, x + W, y, len, depth, false, "East"),
    ...hall(kind, x, y + W, len, depth, true, "South"),
    ...hall(kind, x - len, y, len, depth, false, "West"),
  ];
}

/** Adds a group of units, nudging the whole group down until nothing overlaps. */
export function addGroup(doc: Doc, units: Unit[]): Doc {
  let dy = 0;
  while (units.some((u) => doc.units.some((o) => overlaps({ ...u, y: u.y + dy }, o))) && dy < 500) dy++;
  return produce(doc, (d) => {
    for (const u of units) d.units.push({ ...u, y: u.y + dy });
  });
}
