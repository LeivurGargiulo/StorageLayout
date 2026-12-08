/**
 * Organizes the 1271 items into aisles per zone (never mixing zones in an aisle).
 * usage: npx tsx tools/organize2.ts <out.json> <report.md>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseCatalog } from "../src/catalog";
import { emptySlots, newId, normalizeDoc } from "../src/model/doc";
import type { CatalogItem, Doc, Unit } from "../src/types";
import { compareKeys, IGNORED, misGroup, orderKey, tierOf, type Tier } from "./tiers";
import { SPECIAL, ZONES, zoneOf, type Zone } from "./zones";

const [, , inPath, outPath, reportPath] = process.argv;
const LMAX = Number(process.env.LMAX ?? 24), LMIN = 6, ROWS = 4;
const catalog = parseCatalog(JSON.parse(readFileSync("public/items/26.3/items.json", "utf8")));
const byId = new Map(catalog.map((i) => [i.id, i]));
const ignored = catalog.filter((i) => IGNORED.has(i.id) && !SPECIAL.has(i.id)).map((i) => i.id);
const ignoredSet = new Set(ignored);

const NS_ORDER = ["Carteles", "Carteles colgantes", "Banners", "Varios", "Especiales"];
function nsGroup(i: CatalogItem) {
  if (SPECIAL.has(i.id)) return "Especiales";
  if (i.tri === "Signs") return "Carteles";
  if (i.tri === "Hanging signs") return "Carteles colgantes";
  if (i.sub === "Banners") return "Banners";
  return "Varios";
}
const tierFor = (i: CatalogItem): Tier => (zoneOf(i) === "No stackeables" ? 3 : tierOf(i));
const key = (i: CatalogItem): (number | string)[] =>
  zoneOf(i) === "No stackeables"
    ? [NS_ORDER.indexOf(nsGroup(i)), ...orderKey(i, 3).slice(1)]
    : orderKey(i, tierFor(i));
// original order: units by (y,x), slots in order; placed items keep their relative order inside each family run
const orig = JSON.parse(readFileSync(inPath, "utf8")) as Doc;
const rank = new Map<string, number>();
for (const u of [...orig.units].sort((a, b) => a.y - b.y || a.x - b.x)) for (const sl of u.slots) for (const id of sl) if (!rank.has(id)) rank.set(id, rank.size);
const sortItems = (l: CatalogItem[]) => {
  const s = [...l].sort((a, b) => compareKeys(key(a), key(b)));
  for (let a = 0; a < s.length; ) {
    let b = a; while (b < s.length && group(s[b]) === group(s[a])) b++;
    const idx = []; for (let k = a; k < b; k++) if (rank.has(s[k].id)) idx.push(k);
    const pl = idx.map((k) => s[k]).sort((x, y) => rank.get(x.id)! - rank.get(y.id)!);
    idx.forEach((k, n) => { s[k] = pl[n]; });
    a = b;
  }
  return s;
};
/** contiguous group inside a zone: singles never share a column across groups */
const group = (i: CatalogItem) => (zoneOf(i) === "No stackeables" ? nsGroup(i) : i.cat === "Natural" ? `${i.sub}/${i.tri}` : i.sub);

const live = catalog.filter((i) => !ignoredSet.has(i.id));
const zones = new Map<Zone, { t1: CatalogItem[]; t2: CatalogItem[]; t3: CatalogItem[]; t4: CatalogItem[] }>();
for (const z of ZONES) zones.set(z, { t1: [], t2: [], t3: [], t4: [] });
for (const i of live) zones.get(zoneOf(i))![`t${tierFor(i)}` as "t1"].push(i);

const units: Unit[] = [];
const mk = (p: Partial<Unit> & Pick<Unit, "name" | "cols" | "rows">): Unit => ({ id: newId(), kind: "chest", x: 0, y: 0, facing: "south", wall: false, span: 1, perSlot: 1, slots: emptySlots(p.cols * p.rows), ...p } as Unit);

// ---------- aisles ----------
interface Aisle { zone: Zone; idx: number; L: number; a: Unit; b?: Unit }
const aisles: Aisle[] = [];
const notes: string[] = [];

for (const z of ZONES) {
  const { t2, t3 } = zones.get(z)!;
  const towers = sortItems(t2), singles = sortItems(t3);
  // singles: columns of 4, groups start on a new column
  const groups: { name: string; items: CatalogItem[] }[] = [];
  for (const i of singles) { const g = group(i); const last = groups[groups.length - 1]; if (last && last.name === g) last.items.push(i); else groups.push({ name: g, items: [i] }); }
  const N2 = towers.length, N3 = groups.reduce((n, g) => n + Math.ceil(g.items.length / ROWS), 0);
  if (!N2 && !N3) continue;
  let best: { a: number; nT: number; nS: number; L: number } | null = null;
  for (let a = 1; a <= 6 && !best; a++) {
    let cand: typeof best = null;
    for (let nT = N2 ? 1 : 0; nT <= 2 * a - (N3 ? 1 : 0); nT++) {
      const nS = 2 * a - nT;
      if (N3 && !nS) continue;
      const L = Math.max(N2 ? Math.ceil(N2 / nT) : 0, N3 ? Math.ceil(N3 / nS) : 0, LMIN);
      if (!cand || L < cand.L) cand = { a, nT, nS, L };
    }
    if (cand && cand.L <= LMAX) best = cand;
  }
  if (!best) throw new Error("zone too big: " + z);
  const { a, nT, nS, L } = best;
  const walls: Unit[] = [];
  // towers (balanced across nT walls)
  const perT = nT ? Math.ceil(N2 / nT) : 0;
  for (let w = 0; w < nT; w++) {
    const u = mk({ name: `${z} · torres`, cols: L, rows: ROWS, wall: true, span: ROWS });
    towers.slice(w * perT, (w + 1) * perT).forEach((it, c) => { u.slots[c] = [it.id]; }); // row 0 = first cell of the tower group
    walls.push(u);
  }
  // singles: column-major, new group => new column
  const sw: Unit[] = Array.from({ length: nS }, () => mk({ name: `${z} · cofres`, cols: L, rows: ROWS, wall: true, span: 1 }));
  const perS = nS ? Math.ceil(N3 / nS) : 0;
  let col = 0, wi = 0;
  for (const g of groups) {
    for (let k = 0; k < g.items.length; k += ROWS) {
      if (col >= Math.max(perS, 1) && wi < nS - 1) { wi++; col = 0; }
      g.items.slice(k, k + ROWS).forEach((it, r) => { sw[wi].slots[r * L + col] = [it.id]; });
      col++;
    }
  }
  walls.push(...sw);
  for (let k = 0; k < a; k++) {
    const A = walls[2 * k], B = walls[2 * k + 1];
    aisles.push({ zone: z, idx: k + 1, L, a: A, b: B });
  }
  notes.push(`${z}: ${a} pasillo(s) de ${L} de largo: ${nT} pared(es) de torres (${N2} torres) + ${nS} de cofres sueltos (${singles.length} ítems en ${N3} columnas)`);
}

// ---------- bulk (south, original place) ----------
const bulk: Unit[] = [];
for (const z of ZONES) {
  const l = sortItems(zones.get(z)!.t1);
  if (!l.length) continue;
  const u = mk({ kind: "bulk", name: `Bulk · ${z}`, cols: 8, rows: Math.ceil(l.length / 8) });
  l.forEach((it, i) => { u.slots[i] = [it.id]; });
  bulk.push(u);
}

// ---------- MIS (back), per zone ----------
const mis: Unit[] = [];
const chestsReport: string[] = [];
for (const z of ZONES) {
  const l = sortItems(zones.get(z)!.t4);
  if (!l.length) continue;
  const gs = new Map<string, CatalogItem[]>();
  for (const i of l) { const g = misGroup(i); (gs.get(g) ?? gs.set(g, []).get(g)!).push(i); }
  const chests: { label: string; items: CatalogItem[] }[] = [];
  let cur: { label: string; items: CatalogItem[] } | null = null;
  for (const [g, its] of gs) for (let k = 0; k < its.length; k += 27) {
    const part = its.slice(k, k + 27);
    if (cur && cur.items.length + part.length <= 27 && part.length < 27) { cur.items.push(...part); cur.label += " + " + g.split(" · ")[1]; }
    else { cur = { label: g, items: part }; chests.push(cur); }
  }
  const nUnits = Math.ceil(chests.length / 20);
  for (let n = 0; n < nUnits; n++) {
    const u = mk({ name: `MIS · ${z}${nUnits > 1 ? " " + (n + 1) : ""}`, cols: 4, rows: 5, perSlot: 27 });
    chests.slice(n * 20, n * 20 + 20).forEach((c, k) => { u.slots[k] = c.items.map((x) => x.id); });
    mis.push(u);
  }
  chests.forEach((c) => chestsReport.push(`- **${z}**: ${c.label} (${c.items.length}): ${c.items.map((x) => x.id).join(", ")}`));
}

// ---------- positions: Lei's hall grid (left strip x=-17..17 facing south, right strip x=21..55), row pairs every 16 ----------
const CAP = 34, GAP = 2, STRIP_X = { L: -17, R: 21 }, Y0 = -5, PAIR = 16;
interface Pos { used: number; zone?: Zone; n: number }
const poss: Pos[] = [];
const aisleY: string[] = [];
for (const A of aisles) {
  let i = 0;
  for (;; i++) {
    const p = (poss[i] ??= { used: 0, n: 0 });
    const need = p.n ? (p.zone === A.zone ? 0 : GAP) + A.L : A.L;
    if (p.used + need <= CAP) { var off = p.used + (need - A.L); p.used += need; p.zone = A.zone; p.n++; break; }
  }
  const side = i % 2 ? "R" : "L", row = Math.floor(i / 2), x = STRIP_X[side as "L" | "R"] + off, y = Y0 + PAIR * row;
  A.a.x = x; A.a.y = y; A.a.facing = "south";
  if (A.b) { A.b.x = x; A.b.y = y + 7; A.b.facing = "north"; }
  A.a.name = `${A.zone} ${A.idx} · A`; if (A.b) A.b.name = `${A.zone} ${A.idx} · B`;
  aisleY.push(`${A.zone} ${A.idx}: ${side === "L" ? "izquierda" : "derecha"}, fila ${row + 1}, x=${x} y=${y} largo=${A.L}`);
}
const rowsUsed = Math.ceil(poss.length / 2), lastBottom = Y0 + PAIR * (rowsUsed - 1) + 7;
// bulk: row at the south end (like the original, y = last wall + 5)
{ let bx = -17; for (const u of bulk) { u.x = bx; u.y = lastBottom + 5; bx += u.cols + 1; } }
// MIS: original 4x5 slots, left column x=-22 then right column x=56, y = -2, 14, 30, 46...
const misSlots: [number, number][] = [];
for (const x of [-22, 56]) for (let r = 0; r < Math.max(4, rowsUsed); r++) misSlots.push([x, -2 + 16 * r]);
mis.forEach((u, k) => { [u.x, u.y] = misSlots[k]; });

const all = [...bulk, ...aisles.flatMap((A) => (A.b ? [A.a, A.b] : [A.a])), ...mis];
const out: Doc = { name: "Layout organizado v3", ignored, units: all };

// ---------- invariants ----------
const seen = new Map<string, number>();
for (const u of out.units) for (const s of u.slots) for (const id of s) seen.set(id, (seen.get(id) ?? 0) + 1);
const dup = [...seen].filter(([, n]) => n > 1);
const missing = catalog.filter((i) => !seen.has(i.id) && !ignoredSet.has(i.id));
if (dup.length || missing.length) throw new Error(`invariant: dup=${JSON.stringify(dup)} missing=${missing.map((m) => m.id)}`);
writeFileSync(outPath, JSON.stringify(normalizeDoc(out), null, 1));

// ---------- report ----------
const L: string[] = ["# Layout organizado v3: pasillos por zona", "", `Pasillos de 4 de alto: **${aisles.length}**. Cada pasillo = 2 paredes enfrentadas, de una sola zona.`, "", "## Orden desde la entrada (norte) hacia el fondo", "", "1. **Pasillos** en tu grilla (izquierda x=-17..17, derecha x=21..55, pares de filas cada 16), orden de zona de arriba hacia abajo.", "2. **Bulk (tier 1)** al sur, donde estaban tus bulks, una unidad por zona.", "3. **MIS (tier 4)** en las posiciones 4x5 de los costados (x=-22 y x=56), una unidad por zona.", ""];
L.push("## Pasillos", "", ...notes.map((n) => "- " + n), "", "### Posición (x, y del canvas)", "", ...aisleY.map((n) => "- " + n), "");
L.push("## Bulk", "", ...bulk.map((u) => `- ${u.name}: ${u.slots.flat().join(", ")}`), "");
L.push("## MIS: contenido de cada cofre mezclado", "", ...chestsReport, "");
L.push("## No stackeables y especiales", "", "- Zona con carteles, carteles colgantes, banners y varios (stack 16) más los especiales que antes estaban ignorados: " + [...SPECIAL].join(", "), "");
L.push("## Siguen ignorados", "", ignored.join(", "), "");
writeFileSync(reportPath, L.join("\n"));
console.log(JSON.stringify({ aisles: aisles.length, byZone: Object.fromEntries(ZONES.map((z) => [z, aisles.filter((a) => a.zone === z).length])), bulkUnits: bulk.length, misUnits: mis.length, ignored: ignored.length, total: catalog.length }, null, 1));
