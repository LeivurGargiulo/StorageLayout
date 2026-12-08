/**
 * v6: "#" plan (v5 + no towers: every aisle column is 5 different items; bulk walls are stock COPIES of farm outputs). Central 29x29 plaza with 4 arms, entrance from the north.
 *   west/east: 2 aisles each (4 walls of height 5, equal length); north: MIS aisle + non-stackable aisle; south: 2 bulk walls (height 1).
 * usage: npx tsx tools/organize6.ts <orig.json> <out.json> <report.md>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseCatalog } from "../src/catalog";
import { emptySlots, newId, normalizeDoc, overlaps } from "../src/model/doc";
import type { CatalogItem, Doc, Facing, Unit } from "../src/types";
import { compareKeys, IGNORED, misGroup, orderKey, tierBase, type Tier } from "./tiers";
import { SPECIAL, zoneOf, type Zone } from "./zones";

const [, , inPath, outPath, reportPath] = process.argv;
const ROWS = 5, G = 3, PW = 13; // wall height, gap between the two aisle blocks of an arm, one aisle block = wall box 5 + aisle 3 + wall box 5
const catalog = parseCatalog(JSON.parse(readFileSync("public/items/26.3/items.json", "utf8")));
const ignored = catalog.filter((i) => IGNORED.has(i.id) && !SPECIAL.has(i.id)).map((i) => i.id);
const ign = new Set(ignored);
const byId = new Map(catalog.map((i) => [i.id, i]));
const live = catalog.filter((i) => !ign.has(i.id));

// ---- original order
const orig = JSON.parse(readFileSync(inPath, "utf8")) as Doc;
const rank = new Map<string, number>();
for (const u of [...orig.units].sort((a, b) => a.y - b.y || a.x - b.x)) for (const sl of u.slots) for (const id of sl) if (!rank.has(id)) rank.set(id, rank.size);

// ---- effective tiers (mutable: promotions/demotions)
const NS_ORDER = ["Carteles", "Carteles colgantes", "Banners", "Varios", "Especiales"];
const nsGroup = (i: CatalogItem) => SPECIAL.has(i.id) ? "Especiales" : i.tri === "Signs" ? "Carteles" : i.tri === "Hanging signs" ? "Carteles colgantes" : i.sub === "Banners" ? "Banners" : "Varios";
const isNS = (i: CatalogItem) => zoneOf(i) === "No stackeables";
const tier = new Map<string, Tier>(live.map((i) => [i.id, isNS(i) ? 3 : tierBase(i)]));
const key = (i: CatalogItem): (number | string)[] => isNS(i) ? [NS_ORDER.indexOf(nsGroup(i)), ...orderKey(i, 3).slice(1)] : orderKey(i, tier.get(i.id)!);
const group = (i: CatalogItem) => isNS(i) ? nsGroup(i) : i.cat === "Natural" ? `${i.sub}/${i.tri}` : i.sub;
function sortItems(l: CatalogItem[]) {
  const s = [...l].sort((a, b) => compareKeys(key(a), key(b)));
  for (let a = 0; a < s.length; ) {
    let b = a; while (b < s.length && group(s[b]) === group(s[a])) b++;
    const idx: number[] = []; for (let k = a; k < b; k++) if (rank.has(s[k].id)) idx.push(k);
    const pl = idx.map((k) => s[k]).sort((x, y) => rank.get(x.id)! - rank.get(y.id)!);
    idx.forEach((k, n) => { s[k] = pl[n]; });
    a = b;
  }
  return s;
}
const inZone = (z: Zone, t: Tier) => live.filter((i) => zoneOf(i) === z && tier.get(i.id) === t);
const singleCols = (items: CatalogItem[]) => { let n = 0; for (let a = 0, s = sortItems(items); a < s.length; ) { let b = a; while (b < s.length && group(s[b]) === group(s[a])) b++; n += Math.ceil((b - a) / ROWS); a = b; } return n; };
const cols = (z: Zone) => inZone(z, 2).length + singleCols(inZone(z, 3));

// ---- sections
const WZONES: Zone[] = ["Piedra", "Madera y árboles", "Vidrio", "Colores", "Tierra y roca", "Plantas y coral", "Minerales", "Redstone", "Funcional", "Comida", "Mobs y loot", "Herramientas"];
const BULK1: Zone[] = ["Piedra", "Madera y árboles", "Tierra y roca", "Plantas y coral", "Vidrio", "Colores"];
const BULK2: Zone[] = ["Minerales", "Redstone", "Funcional", "Comida", "Mobs y loot", "Herramientas"];
type Col = { t: "T"; id: string } | { t: "S"; ids: string[] } | { t: "M"; chests: string[][] } | { t: "B"; id: string } | { t: "gap" };
interface Section { name: string; cols: Col[] }

function singles(items: CatalogItem[], grp: (i: CatalogItem) => string): Col[] {
  const out: Col[] = [];
  for (let a = 0; a < items.length; ) { let b = a; while (b < items.length && grp(items[b]) === grp(items[a])) b++; for (let k = a; k < b; k += ROWS) out.push({ t: "S", ids: items.slice(k, Math.min(k + ROWS, b)).map((i) => i.id) }); a = b; }
  return out;
}
const kind2 = (i: CatalogItem) => (i.cat === "Wood" ? (/_(wood|hyphae)$/.test(i.id) ? "wood" : /planks$/.test(i.id) ? "planks" : "logs") : i.sub);
const zoneSection = (z: Zone): Section => ({ name: z, cols: [...singles(sortItems(inZone(z, 2)), kind2), ...singles(sortItems(inZone(z, 3)), group)] });

/** Cuts sections over `walls` walls of length L; sections are separated by an empty column. null = does not fit. */
function pack(sections: Section[], walls: number, L: number): { wall: Col[][]; label: string[][] } | null {
  const wall: Col[][] = Array.from({ length: walls }, () => []), label: string[][] = Array.from({ length: walls }, () => []);
  let w = 0;
  for (const sec of sections) {
    if (wall[w].length && wall[w].length < L) wall[w].push({ t: "gap" });
    for (const c of sec.cols) {
      if (wall[w].length >= L) { w++; if (w >= walls) return null; }
      wall[w].push(c);
      if (!label[w].includes(sec.name)) label[w].push(sec.name);
    }
  }
  return { wall, label };
}
const minLength = (sections: Section[], walls: number) => { for (let L = 1; L < 400; L++) if (pack(sections, walls, L)) return L; throw new Error("no fit"); };

const units: Unit[] = [];
const mk = (p: Partial<Unit> & Pick<Unit, "name" | "cols" | "rows">): Unit => ({ id: newId(), kind: "chest", x: 0, y: 0, facing: "south", wall: true, span: 1, perSlot: 1, slots: emptySlots(p.cols * p.rows), ...p } as Unit);

/** Cuts a wall's columns into units by column kind. `at(start, n)` gives the unit origin; `reverse` writes the first column at the highest index (the arm grows towards lower coordinates). */
function emit(name: string, cols: Col[], height: number, facing: Facing, bulkKind: boolean, copy: boolean, at: (start: number, n: number) => { x: number; y: number }, reverse: boolean) {
  for (let a = 0; a < cols.length; ) {
    if (cols[a].t === "gap") { a++; continue; }
    let b = a; while (b < cols.length && cols[b].t === cols[a].t) b++;
    const n = b - a, t0 = cols[a].t;
    const u = mk({ name: `${name} · ${t0 === "T" ? "torres" : t0 === "M" ? "MIS" : t0 === "B" ? "bulk" : "cofres"}`, kind: bulkKind ? "bulk" : "chest", cols: n, rows: height, span: t0 === "T" ? height : 1, perSlot: t0 === "M" ? 27 : 1, facing, ...(copy ? { copy: true } : {}), ...at(a, n) });
    cols.slice(a, b).forEach((c, k0) => {
      const k = reverse ? n - 1 - k0 : k0;
      if (c.t === "T" || c.t === "B") u.slots[k] = [c.id];
      else if (c.t === "M") c.chests.forEach((ch, r) => { u.slots[r * n + k] = ch; });
      else if (c.t === "S") c.ids.forEach((id, r) => { u.slots[r * n + k] = [id]; });
    });
    units.push(u); a = b;
  }
}

// ---- west / east arms: zones split in two halves of equal column count, in zone order (plaza outwards)
const secs = WZONES.map(zoneSection).filter((s) => s.cols.length);
const total = secs.reduce((n, s) => n + s.cols.length, 0);
let best = 1, bestD = Infinity, acc = 0;
secs.forEach((s, i) => { acc += s.cols.length; const d = Math.abs(total - 2 * acc); if (d < bestD) { bestD = d; best = i + 1; } });
const westSecs = secs.slice(0, best), eastSecs = secs.slice(best);
const L = Math.max(minLength(westSecs, 4), minLength(eastSecs, 4));
const P = 2 * PW + G; // plaza side
const notes: string[] = [];
function arm(side: "west" | "east", sections: Section[]) {
  const pk = pack(sections, 4, L)!;
  pk.wall.forEach((cols, w) => {
    const aisle = Math.floor(w / 2), top = w % 2 === 0, y = aisle * (PW + G) + (top ? 0 : 8);
    const name = `${side === "west" ? "Oeste" : "Este"} ${aisle + 1}${top ? "A" : "B"}`;
    emit(name, cols, ROWS, top ? "south" : "north", false, false, (start, n) => ({ x: side === "west" ? -(start + n) : P + start, y }), side === "west");
    notes.push(`- ${name} (${cols.filter((c) => c.t !== "gap").length}/${L} columnas): ${pk.label[w].join(", ") || "vacía"}`);
  });
}
arm("west", westSecs); arm("east", eastSecs);

// ---- north: MIS aisle (left of the entrance) and non-stackable aisle (right)
const misSecs: Section[] = [];
const chestsReport: string[] = [];
for (const z of [...WZONES, "No stackeables" as Zone]) {
  const l = sortItems(inZone(z, 4));
  if (!l.length) continue;
  const gs = new Map<string, CatalogItem[]>();
  for (const i of l) { const g = misGroup(i); (gs.get(g) ?? gs.set(g, []).get(g)!).push(i); }
  const chests: { label: string; items: CatalogItem[] }[] = [];
  let cur: (typeof chests)[number] | null = null;
  for (const [g, its] of gs) for (let k = 0; k < its.length; k += 27) {
    const part = its.slice(k, k + 27);
    if (cur && cur.items.length + part.length <= 27 && part.length < 27) { cur.items.push(...part); cur.label += " + " + g.split(" · ")[1]; }
    else { cur = { label: g, items: part }; chests.push(cur); }
  }
  const cols: Col[] = [];
  for (let k = 0; k < chests.length; k += ROWS) cols.push({ t: "M", chests: chests.slice(k, k + ROWS).map((c) => c.items.map((x) => x.id)) });
  misSecs.push({ name: z, cols });
  chests.forEach((c) => chestsReport.push(`- **${z}**: ${c.label} (${c.items.length}): ${c.items.map((x) => x.id).join(", ")}`));
}
const nsAll = sortItems(live.filter((i) => isNS(i)));
const nsSecs: Section[] = NS_ORDER.map((g) => ({ name: g, cols: singles(nsAll.filter((i) => nsGroup(i) === g), group) })).filter((s) => s.cols.length);
const LN = Math.max(minLength(misSecs, 2), minLength(nsSecs, 2));
function northAisle(label: string, sections: Section[], xa: number) {
  const pk = pack(sections, 2, LN)!;
  pk.wall.forEach((cols, w) => {
    const east = w === 0, name = `${label} ${east ? "O" : "E"}`;
    emit(name, cols, ROWS, east ? "east" : "west", false, false, (start, n) => ({ x: xa + (east ? 0 : 8), y: -(start + n) }), true);
    notes.push(`- ${name} (${cols.filter((c) => c.t !== "gap").length}/${LN} columnas): ${pk.label[w].join(", ") || "vacía"}`);
  });
}
northAisle("Norte MIS", misSecs, 0);
northAisle("Norte no stackeables", nsSecs, PW + G);

// ---- south: two bulk walls of height 1 facing each other, centred under the entrance
// stock copies: outputs of technical farms (mob grinder, creeper, enderman, blaze, witch, slime, gold, iron golem, guardian, raid, animals) + a few common building blocks
const FARMS: [string, string[]][][] = [
  [
    ["Mobs", ["rotten_flesh", "bone", "bone_meal", "string", "spider_eye", "gunpowder", "arrow", "ender_pearl", "blaze_rod", "slime_ball", "ghast_tear", "magma_cream", "ink_sac", "glow_ink_sac", "shulker_shell", "snowball"]],
    ["Animales", ["feather", "leather", "egg"]],
    ["Oro y hierro", ["gold_nugget", "gold_ingot", "iron_ingot", "poppy"]],
  ],
  [
    ["Granjas varias", ["emerald", "totem_of_undying", "prismarine_shard", "prismarine_crystals", "cod", "glowstone_dust", "redstone", "sugar", "stick", "glass_bottle", "coal", "tnt"]],
    ["Piedra y tierra", ["cobblestone", "stone", "cobbled_deepslate", "basalt", "obsidian", "netherrack", "dirt", "sand", "red_sand", "gravel"]],
  ],
];
const unknownBulk: string[] = [];
const bs: Section[][] = FARMS.map((secs) => secs.map(([name, ids]) => ({ name, cols: ids.filter((id) => (byId.has(id) || (unknownBulk.push(id), false)) && !ign.has(id)).map((id) => ({ t: "B", id }) as Col) })).filter((x) => x.cols.length));
const LB = Math.max(...bs.map((x) => minLength(x, 1)));
bs.forEach((sections, w) => {
  const pk = pack(sections, 1, LB)!, east = w === 0, name = `Bulk ${w + 1}`;
  emit(name, pk.wall[0], 1, east ? "east" : "west", true, true, (start) => ({ x: east ? 12 : 16, y: P + start }), false);
  notes.push(`- ${name} (${pk.wall[0].filter((c) => c.t !== "gap").length}/${LB}): ${pk.label[0].join(", ")}`);
});

const out: Doc = { name: "Layout organizado v6 (#)", ignored, units };

// ---- invariants: every item once in the aisles (normal units); bulk copies once each and always also present in the aisles
const seen = new Map<string, number>(), seenCopy = new Map<string, number>();
for (const u of out.units) for (const sl of u.slots) for (const id of sl) { const m = u.copy ? seenCopy : seen; m.set(id, (m.get(id) ?? 0) + 1); }
const dup = [...seen, ...seenCopy].filter(([, n]) => n > 1), missing = live.filter((i) => !seen.has(i.id));
const orphanCopies = [...seenCopy.keys()].filter((id) => !seen.has(id));
if (dup.length || missing.length || orphanCopies.length) throw new Error(`invariant dup=${JSON.stringify(dup)} missing=${missing.map((m) => m.id)} orphan=${orphanCopies}`);
const ov = out.units.flatMap((a, i) => out.units.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => `${a.name} x ${b.name}`));
if (ov.length) throw new Error("overlaps " + ov.join("; "));
writeFileSync(outPath, JSON.stringify(normalizeDoc(out), null, 1));

const rep = ["# Layout organizado v6: plano en #", "", `Plaza ${P}x${P}; entrada por el norte. Oeste y este: 2 pasillos cada uno, paredes de ${ROWS} de alto y ${L} de largo. Norte: MIS y no stackeables (${LN} de largo). Sur: 2 bulks de 1 de alto (${LB} de largo).`, "", "## Paredes", "", ...notes, "", "## Bulk (copias de stock; los ítems también están en las alas)", "", ...bs.flatMap((x, w) => x.map((sec) => `- Bulk ${w + 1} · ${sec.name}: ${sec.cols.map((c) => (c as { id: string }).id).join(", ")}`)), unknownBulk.length ? `\nNo existen en el catálogo: ${unknownBulk.join(", ")}` : "", "", "## MIS", "", ...chestsReport, "", "## Siguen ignorados", "", ignored.join(", "), ""];
writeFileSync(reportPath, rep.join("\n"));
console.log(JSON.stringify({ L, LN, LB, P, units: out.units.length, west: westSecs.map((s) => s.name), east: eastSecs.map((s) => s.name), total }));
