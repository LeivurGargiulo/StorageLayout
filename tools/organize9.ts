/**
/* v9: MIS = one single mis unit; colors as rainbow tables (types in rows, colors across); bulk = two 20x1 walls, no cuts */
/* v8: arms = 8 equal walls, ONE unit each (no cuts); rows are variant types (slab/stairs/block/...), columns are materials; singles dense after the tables */
/* v7: 8 equal walls, filled evenly; variants of a family stay together (orderKey tier 3 for everything); bulk = farm stock copies */
/* v6: "#" plan (v5 + no towers: every aisle column is 5 different items; bulk walls are stock COPIES of farm outputs). Central 29x29 plaza with 4 arms, entrance from the north.
 *   west/east: 2 aisles each (4 walls of height 5, equal length); north: MIS aisle + non-stackable aisle; south: 2 bulk walls (height 1).
 * usage: npx tsx tools/organize9.ts <orig.json> <out.json> <report.md>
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
// copper chests/lanterns/golem statues (all oxidation + waxed variants) live in MIS
for (const i of live) if (/copper_(lantern|chest|golem_statue)$/.test(i.id)) tier.set(i.id, 4);
const key = (i: CatalogItem): (number | string)[] => isNS(i) ? [NS_ORDER.indexOf(nsGroup(i)), ...orderKey(i, 3).slice(1)] : orderKey(i, 3);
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
const AZONES: Zone[] = ["Piedra", "Madera y árboles", "Colores", "Tierra y roca", "Plantas y coral", "Minerales", "Redstone", "Funcional", "Comida", "Mobs y loot", "Herramientas"];
const WZONES: Zone[] = [...AZONES.slice(0, 2), "Vidrio", ...AZONES.slice(2)];
const BULK1: Zone[] = ["Piedra", "Madera y árboles", "Tierra y roca", "Plantas y coral", "Vidrio", "Colores"];
const BULK2: Zone[] = ["Minerales", "Redstone", "Funcional", "Comida", "Mobs y loot", "Herramientas"];
type Col = { t: "T"; id: string } | { t: "S"; ids: string[]; block?: number } | { t: "M"; chests: string[][] } | { t: "B"; id: string } | { t: "gap" };
interface Section { name: string; cols: Col[] }

function singles(items: CatalogItem[], grp: (i: CatalogItem) => string): Col[] {
  const out: Col[] = [];
  for (let a = 0; a < items.length; ) { let b = a; while (b < items.length && grp(items[b]) === grp(items[a])) b++; for (let k = a; k < b; k += ROWS) out.push({ t: "S", ids: items.slice(k, Math.min(k + ROWS, b)).map((i) => i.id) }); a = b; }
  return out;
}
// family = a material: base block + its variants. Wood: one family per wood type.
const SHAPE_RE = /_(stairs|slab|wall|button|pressure_plate|fence_gate|fence|door|trapdoor|shelf|hanging_sign|sign)$/;
const baseOf = (id: string) => id.replace(SHAPE_RE, "").replace(/(brick|tile)s$/, "$1");
const famId = (i: CatalogItem) => (i.cat === "Wood" ? "W:" + i.sub : baseOf(i.id));
function roleOf(id: string): string {
  const m = id.match(/_(stairs|slab|wall|button|pressure_plate|fence_gate|fence|door|trapdoor|shelf|hanging_sign|sign)$/);
  if (m) return m[1];
  if (/^stripped_.*_(log|stem)$/.test(id)) return "stripped_log";
  if (/^stripped_.*_(wood|hyphae)$/.test(id)) return "stripped_wood";
  if (/_(log|stem)$/.test(id)) return "log";
  if (/_(wood|hyphae)$/.test(id)) return "wood";
  return "block";
}
function famSort(items: CatalogItem[]): CatalogItem[] {
  const s = [...items].sort((a, b) => compareKeys(key(a), key(b)));
  const fams = new Map<string, CatalogItem[]>();
  for (const i of s) { const b = famId(i); (fams.get(b) ?? fams.set(b, []).get(b)!).push(i); }
  const list = [...fams.values()];
  // your original order decides the order between families (inside runs of the same sub-category)
  const fr = (f: CatalogItem[]) => Math.min(...f.map((i) => rank.get(i.id) ?? Infinity));
  for (let a = 0; a < list.length; ) {
    let b = a; while (b < list.length && group(list[b][0]) === group(list[a][0])) b++;
    const idx: number[] = []; for (let k = a; k < b; k++) if (fr(list[k]) < Infinity) idx.push(k);
    const pl = idx.map((k) => list[k]).sort((x, y) => fr(x) - fr(y));
    idx.forEach((k, n) => { list[k] = pl[n]; });
    a = b;
  }
  return list.flat();
}
/** Rows (top to bottom) of the variant table of each zone; variants that do not fit go to extra columns of the same material, in EXTRA_ORDER. */
const ROWSPEC: Record<string, string[]> = {
  Piedra: ["slab", "stairs", "block", "wall", "button"],
  "Madera y árboles": ["slab", "stairs", "block", "fence", "fence_gate"],
};
const DEFAULT_ROWS = ["slab", "stairs", "block", "wall", "fence"];
const EXTRA_ORDER = ["log", "wood", "stripped_log", "stripped_wood", "door", "trapdoor", "button", "pressure_plate", "shelf", "sign", "hanging_sign", "wall", "fence", "fence_gate"];
function familyCols(fam: CatalogItem[], spec: string[]): Col[] {
  const cell = new Map<string, string>(), extras: CatalogItem[] = [];
  for (const i of fam) { const r = roleOf(i.id), row = spec.indexOf(r); if (row >= 0 && !cell.has(r)) cell.set(r, i.id); else extras.push(i); }
  extras.sort((a, b) => { const x = EXTRA_ORDER.indexOf(roleOf(a.id)), y = EXTRA_ORDER.indexOf(roleOf(b.id)); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); });
  const cols: Col[] = [];
  if (cell.size) cols.push({ t: "S", ids: spec.map((r) => cell.get(r) ?? "") });
  for (let k = 0; k < extras.length; k += ROWS) { const ids = extras.slice(k, k + ROWS).map((i) => i.id); while (ids.length < ROWS) ids.push(""); cols.push({ t: "S", ids }); }
  return cols;
}
const zoneSection = (z: Zone): Section => {
  const items = famSort([...inZone(z, 2), ...inZone(z, 3)]);
  const fams = new Map<string, CatalogItem[]>();
  for (const i of items) { const f = famId(i); (fams.get(f) ?? fams.set(f, []).get(f)!).push(i); }
  const tables = [...fams.values()].filter((f) => f.length > 1), singles1 = [...fams.values()].filter((f) => f.length === 1).flat();
  const cols: Col[] = [...tables.flatMap((f) => familyCols(f, ROWSPEC[z] ?? DEFAULT_ROWS)), ...singles(singles1, () => "")];
  famNotes.push(`- ${z}: ${tables.length} familias con variantes en tabla (filas: ${(ROWSPEC[z] ?? DEFAULT_ROWS).join(" / ")}), ${singles1.length} ítems sueltos de a 5`);
  return { name: z, cols };
};
const famNotes: string[] = [];
const RAINBOW = ["red", "orange", "yellow", "lime", "green", "cyan", "light_blue", "blue", "purple", "magenta", "pink", "brown", "white", "light_gray", "gray", "black"];
const COLOR_BANDS = [["wool", "carpet", "concrete", "concrete_powder", "terracotta"], ["glazed_terracotta", "stained_glass", "stained_glass_pane", "dye", ""]];
/** Colored blocks + glass: one table per band of 5 types, colors across in rainbow order; each band is kept whole inside one wall. */
function colorSection(): Section {
  const pool = new Set([...inZone("Colores", 2), ...inZone("Colores", 3), ...inZone("Vidrio", 2), ...inZone("Vidrio", 3)].map((i) => i.id));
  const used = new Set<string>(), cols: Col[] = [];
  for (const band of COLOR_BANDS) {
    const bc: Col[] = RAINBOW.map((c) => ({ t: "S", ids: band.map((r) => { const id = r ? `${c}_${r}` : ""; if (id && pool.has(id)) { used.add(id); return id; } return ""; }) }));
    (bc[0] as { block?: number }).block = bc.length;
    cols.push(...bc);
  }
  const rest = sortItems([...pool].filter((id) => !used.has(id)).map((id) => byId.get(id)!));
  cols.push(...singles(rest, () => ""));
  famNotes.push(`- Colores y vidrio: 2 tablas arcoíris (filas: ${COLOR_BANDS.map((b) => b.filter(Boolean).join(" / ")).join(" || ")}; columnas: ${RAINBOW.join(", ")}), ${rest.length} sueltos`);
  return { name: "Colores y vidrio", cols };
}

/** Cuts sections over `walls` walls of length L; sections are separated by an empty column. null = does not fit. */
function pack(sections: Section[], walls: number, L: number, gaps = true): { wall: Col[][]; label: string[][] } | null {
  const wall: Col[][] = Array.from({ length: walls }, () => []), label: string[][] = Array.from({ length: walls }, () => []);
  let w = 0;
  for (const sec of sections) {
    if (gaps && wall[w].length && wall[w].length < L) wall[w].push({ t: "gap" });
    for (const c of sec.cols) {
      const blk = c.t === "S" && c.block ? c.block : 1;
      if (wall[w].length > 0 && wall[w].length + blk > L) { if (blk > 1) while (wall[w].length < L) wall[w].push({ t: "S", ids: ["", "", "", "", ""] }); w++; if (w >= walls) return null; }
      wall[w].push(c);
      if (!label[w].includes(sec.name)) label[w].push(sec.name);
    }
  }
  return { wall, label };
}
/** Fills `walls` walls evenly (same number of columns each, zone sections separated by one empty column). */
function packBalanced(sections: Section[], walls: number, gaps = true): { wall: Col[][]; label: string[][]; T: number } {
  const total = sections.reduce((n, s) => n + s.cols.length, 0) + (gaps ? Math.max(0, sections.length - 1) : 0);
  const T = Math.ceil(total / walls);
  const r = pack(sections, walls, T, gaps);
  if (!r) throw new Error("balanced pack failed");
  return { ...r, T };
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
      else if (c.t === "S") c.ids.forEach((id, r) => { if (id) u.slots[r * n + k] = [id]; });
    });
    units.push(u); a = b;
  }
}

// ---- west / east arms: zones split in two halves of equal column count, in zone order (plaza outwards)
const secs = AZONES.map((z) => (z === "Colores" ? colorSection() : zoneSection(z))).filter((s) => s.cols.length);
const total = secs.reduce((n, s) => n + s.cols.length, 0);
let best = 1, bestD = Infinity, acc = 0;
secs.forEach((s, i) => { acc += s.cols.length; const d = Math.abs(total - 2 * acc); if (d < bestD) { bestD = d; best = i + 1; } });
let L = Math.ceil(total / 8), pkArms = pack(secs, 8, L, false);
while (!pkArms) pkArms = pack(secs, 8, ++L, false);
const P = 2 * PW + G; // plaza side
const notes: string[] = [];
pkArms!.wall.forEach((cols, w) => {
  while (cols.length < L) cols.push({ t: "S", ids: ["", "", "", "", ""] }); // every wing wall is exactly L long
  const side = w < 4 ? "west" : "east", k = w % 4, aisle = Math.floor(k / 2), top = k % 2 === 0, y = aisle * (PW + G) + (top ? 0 : 8);
  const name = `${side === "west" ? "Oeste" : "Este"} ${aisle + 1}${top ? "A" : "B"}`;
  emit(name, cols, ROWS, top ? "south" : "north", false, false, (start, n) => ({ x: side === "west" ? -(start + n) : P + start, y }), side === "west");
  notes.push(`- ${name} (${cols.filter((c) => c.t !== "gap").length}/${L} columnas): ${pkArms!.label[w].join(", ") || "vacía"}`);
});

// ---- north: ONE mis unit with everything MIS (placeholder: no fixed size; each group starts on a new row) + the non-stackable aisle on the right
const MISCOLS = 9;
const misSlots: string[][] = [], chestsReport: string[] = [];
for (const z of [...WZONES, "No stackeables" as Zone]) {
  const l = sortItems(inZone(z, 4));
  if (!l.length) continue;
  const gs = new Map<string, CatalogItem[]>();
  for (const i of l) { const g = misGroup(i); (gs.get(g) ?? gs.set(g, []).get(g)!).push(i); }
  for (const [g, its] of gs) {
    while (misSlots.length % MISCOLS) misSlots.push([]);
    its.forEach((i) => misSlots.push([i.id]));
    chestsReport.push(`- **${z}**: ${g} (${its.length}): ${its.map((x) => x.id).join(", ")}`);
  }
}
const misRows = Math.ceil(misSlots.length / MISCOLS);
{
  const u = mk({ name: "Norte MIS", kind: "mis", wall: false, cols: MISCOLS, rows: misRows, facing: "south", x: 0, y: -misRows - 2 });
  misSlots.forEach((sl, k) => { u.slots[k] = sl; });
  units.push(u);
  notes.push(`- Norte MIS: 1 unidad MIS de ${MISCOLS}x${misRows} (${misSlots.filter((x) => x.length).length} ítems, placeholder)`);
}
const nsAll = sortItems(live.filter((i) => isNS(i)));
const nsSecs: Section[] = NS_ORDER.map((g) => ({ name: g, cols: singles(nsAll.filter((i) => nsGroup(i) === g), group) })).filter((s) => s.cols.length);
const LN = packBalanced(nsSecs, 2).T;
function northAisle(label: string, sections: Section[], xa: number) {
  const pk = packBalanced(sections, 2);
  pk.wall.forEach((cols, w) => {
    const east = w === 0, name = `${label} ${east ? "O" : "E"}`;
    emit(name, cols, ROWS, east ? "east" : "west", false, false, (start, n) => ({ x: xa + (east ? 0 : 8), y: -(start + n) }), true);
    notes.push(`- ${name} (${cols.filter((c) => c.t !== "gap").length}/${LN} columnas): ${pk.label[w].join(", ") || "vacía"}`);
  });
}
northAisle("Norte no stackeables", nsSecs, PW + G);

// ---- south: two bulk walls of height 1 facing each other, centred under the entrance
// stock copies: outputs of technical farms (mob grinder, creeper, enderman, blaze, witch, slime, gold, iron golem, guardian, raid, animals) + a few common building blocks
const FARMS: [string, string[]][][] = [
  [
    ["Mobs", ["rotten_flesh", "bone", "bone_meal", "string", "spider_eye", "gunpowder", "arrow", "ender_pearl", "blaze_rod", "slime_ball", "ghast_tear", "magma_cream", "ink_sac"]],
    ["Animales", ["feather", "leather", "egg", "beef", "porkchop", "chicken", "mutton"]],
    ["Oro y hierro", ["gold_nugget", "gold_ingot", "iron_ingot"]],
  ],
  [
    ["Granjas varias", ["emerald", "iron_nugget", "prismarine_shard", "cod", "glowstone_dust", "redstone", "sugar", "coal"]],
    ["Piedra y tierra", ["cobblestone", "stone", "cobbled_deepslate", "basalt", "obsidian", "netherrack", "dirt", "sand", "gravel"]],
  ],
];
const unknownBulk: string[] = [];
const bs: Section[][] = FARMS.map((secs) => secs.map(([name, ids]) => ({ name, cols: ids.filter((id) => (byId.has(id) || (unknownBulk.push(id), false)) && !ign.has(id)).map((id) => ({ t: "B", id }) as Col) })).filter((x) => x.cols.length));
const bulkAll = bs.flat();
const pkB = packBalanced(bulkAll, 2, false), LB = pkB.T;
if (LB !== 20 || pkB.wall.some((w) => w.length !== 20)) throw new Error(`bulk walls must be 20x1, got ${pkB.wall.map((w) => w.length)}`);
pkB.wall.forEach((cols, w) => {
  const east = w === 0, name = `Bulk ${w + 1}`;
  emit(name, cols, 1, east ? "east" : "west", true, true, (start) => ({ x: east ? 12 : 16, y: P + start }), false);
  notes.push(`- ${name} (${cols.filter((c) => c.t !== "gap").length}/${LB}): ${pkB.label[w].join(", ")}`);
});

const out: Doc = { name: "Layout organizado v9b (#)", ignored, units };

// ---- invariants: every item once in the aisles (normal units); bulk copies once each and always also present in the aisles
const seen = new Map<string, number>(), seenCopy = new Map<string, number>();
for (const u of out.units) for (const sl of u.slots) for (const id of sl) { const m = u.copy ? seenCopy : seen; m.set(id, (m.get(id) ?? 0) + 1); }
const dup = [...seen, ...seenCopy].filter(([, n]) => n > 1), missing = live.filter((i) => !seen.has(i.id));
const orphanCopies = [...seenCopy.keys()].filter((id) => !seen.has(id));
if (dup.length || missing.length || orphanCopies.length) throw new Error(`invariant dup=${JSON.stringify(dup)} missing=${missing.map((m) => m.id)} orphan=${orphanCopies}`);
const ov = out.units.flatMap((a, i) => out.units.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => `${a.name} x ${b.name}`));
if (ov.length) throw new Error("overlaps " + ov.join("; "));
writeFileSync(outPath, JSON.stringify(normalizeDoc(out), null, 1));

const rep = ["# Layout organizado v9: plano en #", "", `Plaza ${P}x${P}; entrada por el norte. Oeste y este: 2 pasillos cada uno, paredes de ${ROWS} de alto y ${L} de largo. Norte: 1 unidad MIS (${MISCOLS}x${misRows}) y pasillo de no stackeables (${LN} de largo). Sur: 2 bulks de ${LB}x1.`, "", "## Familias", "", ...famNotes, "", "## Paredes", "", ...notes, "", "## Bulk (copias de stock; los ítems también están en las alas)", "", ...bs.flatMap((x) => x.map((sec) => `- ${sec.name}: ${sec.cols.map((c) => (c as { id: string }).id).join(", ")}`)), unknownBulk.length ? `\nNo existen en el catálogo: ${unknownBulk.join(", ")}` : "", "", "## MIS", "", ...chestsReport, "", "## Siguen ignorados", "", ignored.join(", "), ""];
writeFileSync(reportPath, rep.join("\n"));
console.log(JSON.stringify({ L, LN, LB, P, units: out.units.length, zones: secs.map((s) => `${s.name}:${s.cols.length}`).join(" ") }));
