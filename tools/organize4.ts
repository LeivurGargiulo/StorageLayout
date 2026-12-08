/**
 * v4: 8 equal-length aisles on Lei's hall grid, 2 bulks (12x4) at the north, MIS + aisle of tools/non-stackables at the south.
 * usage: L=20 npx tsx tools/organize4.ts <orig.json> <out.json> <report.md>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseCatalog } from "../src/catalog";
import { emptySlots, newId, normalizeDoc } from "../src/model/doc";
import type { CatalogItem, Doc, Unit } from "../src/types";
import { compareKeys, IGNORED, misGroup, orderKey, tierOf, type Tier } from "./tiers";
import { SPECIAL, zoneOf, type Zone } from "./zones";

const [, , inPath, outPath, reportPath] = process.argv;
const L = Number(process.env.L ?? 20), ROWS = 4, BW = 12;
const catalog = parseCatalog(JSON.parse(readFileSync("public/items/26.3/items.json", "utf8")));
const ignored = catalog.filter((i) => IGNORED.has(i.id) && !SPECIAL.has(i.id)).map((i) => i.id);
const ign = new Set(ignored);
const live = catalog.filter((i) => !ign.has(i.id));

// ---- original order
const orig = JSON.parse(readFileSync(inPath, "utf8")) as Doc;
const rank = new Map<string, number>();
for (const u of [...orig.units].sort((a, b) => a.y - b.y || a.x - b.x)) for (const sl of u.slots) for (const id of sl) if (!rank.has(id)) rank.set(id, rank.size);

// ---- effective tiers (mutable: promotions/demotions)
const NS_ORDER = ["Carteles", "Carteles colgantes", "Banners", "Varios", "Especiales"];
const nsGroup = (i: CatalogItem) => SPECIAL.has(i.id) ? "Especiales" : i.tri === "Signs" ? "Carteles" : i.tri === "Hanging signs" ? "Carteles colgantes" : i.sub === "Banners" ? "Banners" : "Varios";
const isNS = (i: CatalogItem) => zoneOf(i) === "No stackeables";
const tier = new Map<string, Tier>(live.map((i) => [i.id, isNS(i) ? 3 : tierOf(i)]));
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

// ---- aisle plan
const AISLES: Zone[][] = [["Piedra"], ["Madera y árboles"], ["Colores"], ["Vidrio", "Tierra y roca"], ["Plantas y coral", "Minerales"], ["Redstone", "Funcional"], ["Comida", "Mobs y loot"], ["Herramientas", "No stackeables"]];
const cap = new Map<Zone, number>();
for (const a of AISLES) for (const z of a) cap.set(z, a.length === 1 ? 2 * L : L);
const BULK1: Zone[] = ["Piedra", "Madera y árboles", "Tierra y roca", "Plantas y coral", "Vidrio", "Colores"];
const BULK2: Zone[] = ["Minerales", "Redstone", "Funcional", "Comida", "Mobs y loot", "Herramientas", "No stackeables"];
const t1count = (zs: Zone[]) => zs.reduce((n, z) => n + inZone(z, 1).length, 0);
let spare1 = BW * ROWS - t1count(BULK1);

const demoteScore = (i: CatalogItem) => ["Buttons", "Pressure plates"].includes(i.tri) ? 5 : ["Fence gates", "Walls", "Trapdoors", "Doors", "Fences"].includes(i.tri) ? 4 : ["Signs", "Hanging signs", "Boats", "Shelves"].includes(i.tri) ? 3 : ["Stairs", "Slabs"].includes(i.tri) ? 2 : 0;
const CORE = ["Stone", "Cobblestone", "Andesite", "Diorite", "Granite", "Deepslate"], WOODS = ["Oak", "Spruce", "Birch", "Dark Oak", "Jungle", "Acacia"];
const promoScore = (i: CatalogItem) => i.cat === "Stone" && CORE.includes(i.sub) ? CORE.indexOf(i.sub) : i.cat === "Wood" && WOODS.includes(i.sub) ? 10 + WOODS.indexOf(i.sub) : i.cat === "Natural" && (i.sub === "Soil" || i.sub === "Sand & gravel") ? 20 : 99;
const log = { toBulk: [] as string[], toSingle: [] as string[], toMis: [] as string[] };
const tailOf = (l: CatalogItem[]) => sortItems(l).reverse();
for (const a of AISLES) for (const z of a) {
  const C = cap.get(z)!;
  while (cols(z) > C) {
    const t2 = inZone(z, 2), t3 = inZone(z, 3);
    const promo = BULK1.includes(z) && spare1 > 0 ? t2.filter((i) => promoScore(i) < 99).sort((x, y) => promoScore(x) - promoScore(y))[0] : undefined;
    const rare = tailOf(t3).filter((i) => demoteScore(i) >= 2 && !isNS(i)).sort((x, y) => demoteScore(y) - demoteScore(x))[0];
    if (promo) { tier.set(promo.id, 1); spare1--; log.toBulk.push(promo.id); }
    else if (rare) { tier.set(rare.id, 4); log.toMis.push(rare.id); }
    else if (t2.length) { const x = tailOf(t2)[0]; tier.set(x.id, 3); log.toSingle.push(x.id); }
    else { const x = tailOf(t3.filter((i) => !isNS(i)))[0]; if (!x) throw new Error("cannot fit " + z); tier.set(x.id, 4); log.toMis.push(x.id); }
  }
}

const units: Unit[] = [];
const mk = (p: Partial<Unit> & Pick<Unit, "name" | "cols" | "rows">): Unit => ({ id: newId(), kind: "chest", x: 0, y: 0, facing: "south", wall: false, span: 1, perSlot: 1, slots: emptySlots(p.cols * p.rows), ...p } as Unit);

// ---- walls: a column stream is cut into units (towers vs single chests) per wall
type Col = { t: "T"; id: string } | { t: "S"; ids: string[] };
function zoneCols(z: Zone): Col[] {
  const out: Col[] = inZone(z, 2).length ? sortItems(inZone(z, 2)).map((i) => ({ t: "T", id: i.id }) as Col) : [];
  const s = sortItems(inZone(z, 3));
  for (let a = 0; a < s.length; ) { let b = a; while (b < s.length && group(s[b]) === group(s[a])) b++; for (let k = a; k < b; k += ROWS) out.push({ t: "S", ids: s.slice(k, Math.min(k + ROWS, b)).map((i) => i.id) }); a = b; }
  return out;
}
function fillWall(name: string, stream: Col[], x0: number, y: number, facing: "south" | "north"): Col[] {
  const take = stream.slice(0, L), rest = stream.slice(L);
  for (let a = 0; a < take.length; ) {
    let b = a; while (b < take.length && take[b].t === take[a].t) b++;
    const tower = take[a].t === "T", n = b - a;
    const u = mk({ name: `${name} · ${tower ? "torres" : "cofres"}`, cols: n, rows: ROWS, wall: true, span: tower ? ROWS : 1, x: x0 + a, y, facing });
    take.slice(a, b).forEach((c, k) => { if (c.t === "T") u.slots[k] = [c.id]; else c.ids.forEach((id, r) => { u.slots[r * n + k] = [id]; }); });
    units.push(u); a = b;
  }
  return rest;
}
const Y0 = -5, PAIR = 16, XS = [-17 + 7, 21 + 7];
const aisleNotes: string[] = [];
AISLES.forEach((zs, k) => {
  const row = Math.floor(k / 2), x0 = XS[k % 2], y = Y0 + PAIR * row, name = zs.join(" + ");
  if (zs.length === 1) {
    const rest = fillWall(zs[0], zoneCols(zs[0]), x0, y, "south");
    if (fillWall(zs[0], rest, x0, y + 7, "north").length) throw new Error("overflow " + zs[0]);
  } else {
    zs.forEach((z, w) => { const c = zoneCols(z); if (c.length > L) throw new Error("overflow " + z); fillWall(z, c, x0, y + 7 * w, w ? "north" : "south"); });
  }
  aisleNotes.push(`- Pasillo ${k + 1} (${k % 2 ? "derecha" : "izquierda"}, fila ${row + 1}, x=${x0}, y=${y}, largo ${L}): ${zs.map((z) => `${z} (${cols(z)} columnas)`).join(" | ")}`);
});

// ---- bulks 12x4 at the north
function bulkUnit(name: string, zs: Zone[], x: number): Unit {
  const lists = zs.map((z) => sortItems(inZone(z, 1)));
  const aligned = lists.reduce((n, l) => n + Math.ceil(l.length / BW), 0) <= ROWS;
  const u = mk({ kind: "bulk", name, cols: BW, rows: ROWS, x, y: -14 });
  let p = 0;
  for (const l of lists) { if (aligned && p % BW) p += BW - (p % BW); for (const it of l) u.slots[p++] = [it.id]; }
  if (p > BW * ROWS) throw new Error("bulk overflow " + name);
  return u;
}
const bulk = [bulkUnit("Bulk 1 · construcción", BULK1, 6), bulkUnit("Bulk 2 · resto", BULK2, 20)];

// ---- MIS at the south (per zone, grouped by material)
const mis: Unit[] = [];
const chestsReport: string[] = [];
const ZALL: Zone[] = [...BULK1, ...BULK2];
for (const z of ZALL) {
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
  const nU = Math.ceil(chests.length / 20);
  for (let n = 0; n < nU; n++) {
    const u = mk({ name: `MIS · ${z}${nU > 1 ? " " + (n + 1) : ""}`, cols: 4, rows: 5, perSlot: 27 });
    chests.slice(n * 20, n * 20 + 20).forEach((c, k) => { u.slots[k] = c.items.map((x) => x.id); });
    mis.push(u);
  }
  chests.forEach((c) => chestsReport.push(`- **${z}**: ${c.label} (${c.items.length}): ${c.items.map((x) => x.id).join(", ")}`));
}
const lastBottom = Y0 + PAIR * 3 + 7;
mis.forEach((u, k) => { u.x = -17 + 5 * k; u.y = lastBottom + 5; });

const out: Doc = { name: "Layout organizado v4", ignored, units: [...bulk, ...units, ...mis] };

// ---- invariants
const seen = new Map<string, number>();
for (const u of out.units) for (const s of u.slots) for (const id of s) seen.set(id, (seen.get(id) ?? 0) + 1);
const dup = [...seen].filter(([, n]) => n > 1), missing = live.filter((i) => !seen.has(i.id));
if (dup.length || missing.length) throw new Error(`invariant dup=${JSON.stringify(dup)} missing=${missing.map((m) => m.id)}`);
const r = out.units.map((u) => [u.x, u.y, u.x + u.cols, u.y + u.rows, u.name] as const);
const ov = r.flatMap((a, i) => r.slice(i + 1).filter((b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]).map((b) => `${a[4]} x ${b[4]}`));
if (ov.length) throw new Error("overlaps " + ov.join("; "));
writeFileSync(outPath, JSON.stringify(normalizeDoc(out), null, 1));

const rep = ["# Layout organizado v4", "", `8 pasillos de largo ${L}, 2 bulks 12x4 al norte, MIS al sur.`, "", "## Pasillos", "", ...aisleNotes, "",
  "## Cambios de tier para que entre", "", `- A bulk (${log.toBulk.length}): ${log.toBulk.join(", ")}`, `- Torre a cofre suelto (${log.toSingle.length}): ${log.toSingle.join(", ")}`, `- A MIS (${log.toMis.length}): ${log.toMis.join(", ")}`, "",
  "## Bulk", "", ...bulk.map((u) => `- ${u.name}: ${u.slots.flat().join(", ")}`), "", "## MIS", "", ...chestsReport, "", "## Siguen ignorados", "", ignored.join(", "), ""];
writeFileSync(reportPath, rep.join("\n"));
console.log(JSON.stringify({ L, units: out.units.length, bulk: bulk.map((b) => b.slots.filter((s) => s.length).length), mis: mis.length, ...Object.fromEntries(Object.entries(log).map(([k, v]) => [k, v.length])) }));
