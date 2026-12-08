/**
 * Organizes a StorageLayout file into 4 tiers. Never overwrites the input.
 * usage: npx tsx tools/organize.ts <input.json> <output.json> <report.md>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseCatalog } from "../src/catalog";
import { emptySlots, isSlotCell, newId, normalizeDoc, slotCount } from "../src/model/doc";
import type { CatalogItem, Doc, Unit } from "../src/types";
import { compareKeys, misGroup, orderKey, themeName, tierOf, type Tier } from "./tiers";

const [, , inPath, outPath, reportPath] = process.argv;
const catalog = parseCatalog(JSON.parse(readFileSync("public/items/26.3/items.json", "utf8")));
const byId = new Map(catalog.map((i) => [i.id, i]));
const tier = new Map(catalog.map((i) => [i.id, tierOf(i)]));
const key = (id: string) => orderKey(byId.get(id)!, tier.get(id)!);
const cmp = (a: string, b: string) => compareKeys(key(a), key(b));
const fam = (id: string) => `${byId.get(id)!.cat}|${byId.get(id)!.sub}`;

const doc0: Doc = normalizeDoc(JSON.parse(readFileSync(inPath, "utf8")));
const log: string[] = [];

// ---------- 1. classify existing units ----------
type Role = "wall2" | "wall3" | "mis" | "empty";
interface U { u: Unit; role: Role }
const kept: U[] = [];
const moved: string[] = [];
const pool = new Set(catalog.filter((i) => tier.get(i.id) !== 0).map((i) => i.id));
const fixedPlaced = new Set<string>();

for (const src of doc0.units) {
  const u: Unit = structuredClone(src);
  const items = u.slots.flat().filter((id) => byId.has(id));
  if (u.kind === "bulk") { kept.push({ u, role: "empty" }); continue; }
  if (u.perSlot > 1) { // side multi-item chests: keep exactly as the user left them
    for (const id of items) { fixedPlaced.add(id); pool.delete(id); }
    kept.push({ u, role: items.length ? "mis" : "empty" });
    continue;
  }
  if (items.length === 0) { kept.push({ u, role: "empty" }); continue; }
  const votes = new Map<Tier, number>();
  for (const id of items) votes.set(tier.get(id)!, (votes.get(tier.get(id)!) ?? 0) + 1);
  const t2 = votes.get(2) ?? 0, t3 = votes.get(3) ?? 0;
  const role: Role = t2 > t3 ? "wall2" : "wall3";
  const want = role === "wall2" ? 2 : 3;
  u.wall = true;
  u.span = role === "wall2" ? 4 : 1;
  // move out items of the wrong tier (T1 -> bulk, ignored -> ignored pool, other tiers -> their zone)
  u.slots = u.slots.map((s, i) => s.filter((id) => {
    const ok = byId.has(id) && tier.get(id) === want && (role === "wall3" || isFirstCellTower(u, i));
    if (!ok) moved.push(id);
    return ok;
  }));
  // towers: fold items that sit in covered cells into the group's first cell
  if (role === "wall2") {
    const out = emptySlots(u.slots.length);
    u.slots.forEach((s, i) => { const r = Math.floor(i / u.cols); const t = Math.floor(r / 4) * 4 * u.cols + (i % u.cols); out[t].push(...s); });
    u.slots = out.map((s) => s.slice(0, 1));
  }
  for (const id of u.slots.flat()) { fixedPlaced.add(id); pool.delete(id); }
  kept.push({ u, role });
}
function isFirstCellTower(_u: Unit, _i: number) { return true; }

// items moved out of units go back to the pool (unless ignored)
for (const id of moved) if (byId.has(id) && tier.get(id) !== 0) pool.add(id);

// ---------- 2. complete families inside kept walls (same cat+sub, same tier) ----------
const sortedPool = (t: Tier) => [...pool].filter((id) => tier.get(id) === t).sort(cmp);
for (const k of kept.filter((k) => k.role === "wall2" || k.role === "wall3")) {
  const t: Tier = k.role === "wall2" ? 2 : 3;
  const families = new Set(k.u.slots.flat().map(fam));
  for (let i = 0; i < k.u.slots.length; i++) {
    if (!isSlotCell(k.u, i) || k.u.slots[i].length) continue;
    const next = sortedPool(t).find((id) => families.has(fam(id)));
    if (!next) break;
    k.u.slots[i] = [next];
    pool.delete(next);
  }
}

// ---------- 3. units to fill ----------
const emptyWalls = kept.filter((k) => k.role === "empty" && k.u.kind === "chest" && k.u.perSlot === 1);
const bulkUnits = kept.filter((k) => k.u.kind === "bulk");
const misUnits = kept.filter((k) => k.role === "mis" || (k.u.perSlot > 1 && k.role === "empty"));
const walls: U[] = kept.filter((k) => k.role === "wall2" || k.role === "wall3");
const reusable = [...emptyWalls];

function wallUnit(role: "wall2" | "wall3"): U {
  const re = reusable.shift();
  const u: Unit = re ? re.u : { id: newId(), kind: "chest", name: "Chest", x: 0, y: 0, cols: 17, rows: 4, facing: "south", wall: true, span: 1, perSlot: 1, slots: emptySlots(68) };
  u.cols = 17; u.rows = 4; u.wall = true; u.span = role === "wall2" ? 4 : 1; u.perSlot = 1; u.slots = emptySlots(68);
  const w = { u, role };
  walls.push(w);
  return w;
}

function fillWalls(role: "wall2" | "wall3", ids: string[]) {
  const t = role === "wall2" ? 2 : 3;
  const roleWalls = () => walls.filter((w) => w.role === role);
  let free = roleWalls().reduce((n, w) => n + w.u.slots.reduce((c, s, i) => c + (isSlotCell(w.u, i) && !s.length ? 1 : 0), 0), 0);
  const total = roleWalls().reduce((n, w) => n + slotCount(w.u), 0);
  // keep ~15% free for growth
  while (free < ids.length + Math.ceil((total + ids.length) * 0.15) && free < ids.length + 400) {
    const w = wallUnit(role);
    free += slotCount(w.u);
    if (free >= ids.length + 8 && (free - ids.length) / (total + slotCount(w.u) + ids.length) >= 0.15) break;
  }
  const queue = [...ids];
  for (const w of roleWalls()) {
    for (let i = 0; i < w.u.slots.length && queue.length; i++) {
      if (isSlotCell(w.u, i) && !w.u.slots[i].length) w.u.slots[i] = [queue.shift()!];
    }
  }
  if (queue.length) throw new Error("walls overflow " + t);
}

// ---------- 4. tier 1: bulk ----------
const bulkIds = sortedPool(1);
bulkUnits.forEach((b) => { b.u.slots = emptySlots(b.u.cols * b.u.rows); b.u.wall = false; b.u.span = 1; });
const bulkQueue = [...bulkIds];
const addBulk = (): U => { const u: Unit = { id: newId(), kind: "bulk", name: "Bulk", x: 0, y: 0, cols: 8, rows: 6, facing: "south", wall: false, span: 1, perSlot: 1, slots: emptySlots(48) }; const k = { u, role: "empty" as Role }; bulkUnits.push(k); return k; };
while (bulkQueue.length > bulkUnits.reduce((n, b) => n + b.u.slots.length, 0)) addBulk();
for (const b of bulkUnits) for (let i = 0; i < b.u.slots.length && bulkQueue.length; i++) b.u.slots[i] = [bulkQueue.shift()!];
for (const id of bulkIds) pool.delete(id);

// ---------- 5. tiers 2 and 3 ----------
const t2 = sortedPool(2), t3 = sortedPool(3);
for (const id of [...t2, ...t3]) pool.delete(id);
fillWalls("wall2", t2);
fillWalls("wall3", t3);

// ---------- 6. tier 4: MIS chests by material ----------
const t4 = sortedPool(4);
const groups = new Map<string, string[]>();
for (const id of t4) { const g = misGroup(byId.get(id)!); (groups.get(g) ?? groups.set(g, []).get(g)!).push(id); }
const chests: { label: string; items: string[] }[] = [];
let cur: { label: string; items: string[] } | null = null;
const CAP = 27;
for (const [g, ids] of groups) {
  for (let i = 0; i < ids.length; i += CAP) {
    const part = ids.slice(i, i + CAP);
    if (cur && cur.items.length + part.length <= CAP && cur.label.split(" · ")[0] === g.split(" · ")[0] && part.length < CAP) { cur.items.push(...part); cur.label += " + " + g.split(" · ")[1]; }
    else { cur = { label: g, items: part }; chests.push(cur); }
  }
}
// free chests in kept MIS units, then new MIS units
const freeChests: { u: Unit; i: number }[] = [];
for (const m of misUnits) m.u.slots.forEach((s, i) => { if (!s.length) freeChests.push({ u: m.u, i }); });
const need = chests.length;
while (freeChests.length < need) {
  const u: Unit = { id: newId(), kind: "chest", name: "Chest", x: 0, y: 0, cols: 4, rows: 5, facing: "south", wall: false, span: 1, perSlot: 27, slots: emptySlots(20) };
  misUnits.push({ u, role: "mis" });
  u.slots.forEach((_, i) => freeChests.push({ u, i }));
}
chests.forEach((c, k) => { const f = freeChests[k]; f.u.slots[f.i] = c.items; });
for (const id of t4) pool.delete(id);

// ---------- 7. layout ----------
const COLS = [-17, 0, 21, 38];
const rankOf = (w: U) => { const ids = w.u.slots.flat().filter(Boolean); return ids.length ? key(ids[0]) : [999]; };
walls.sort((a, b) => (a.role === b.role ? compareKeys(rankOf(a), rankOf(b)) : a.role === "wall2" ? -1 : 1));
const pairs = Math.max(3, Math.ceil(walls.length / 8));
walls.forEach((w, n) => {
  const p = Math.floor(n / 8), r = n % 8, c = Math.floor(r / 2), bottom = r % 2 === 1;
  w.u.x = COLS[c]; w.u.y = -5 + 16 * p + (bottom ? 7 : 0); w.u.facing = bottom ? "north" : "south";
  const prefix = w.role === "wall2" ? "Torres" : "Cofres";
  w.u.name = `${prefix} ${n + 1}`;
});
const frontY = -5 + 16 * (pairs - 1) + 11 + 5; // below the last hall + cross corridor
bulkUnits.forEach((b, n) => { b.u.x = 9 + 12 * (n % 2); b.u.y = frontY + 8 * Math.floor(n / 2); b.u.name = `Bulk ${n + 1}`; });
const misY = frontY + 8 * Math.ceil(bulkUnits.length / 2) + 2;
const usedMis = misUnits.filter((m) => m.u.slots.some((s) => s.length));
usedMis.forEach((m, n) => { m.u.x = -17 + 5 * (n % 10); m.u.y = misY + 6 * Math.floor(n / 10); m.u.facing = "south"; m.u.name = `MIS ${n + 1}`; });

const finalUnits = [...walls, ...bulkUnits, ...usedMis].map((k) => k.u);
const out: Doc = { name: "Layout organizado", ignored: [...catalog.filter((i) => tier.get(i.id) === 0).map((i) => i.id)], units: finalUnits };

// ---------- 8. invariants ----------
const seen = new Map<string, number>();
for (const u of out.units) for (const s of u.slots) for (const id of s) seen.set(id, (seen.get(id) ?? 0) + 1);
const dup = [...seen].filter(([, n]) => n > 1);
const missing = catalog.filter((i) => !seen.has(i.id) && !out.ignored.includes(i.id));
if (dup.length || missing.length || pool.size) throw new Error(`invariant: dup=${dup.length} missing=${missing.map((m) => m.id).join(",")} pool=${[...pool].join(",")}`);
writeFileSync(outPath, JSON.stringify(normalizeDoc(out), null, 1));

// ---------- 9. report ----------
const lines: string[] = ["# Layout organizado: revisión por tier", ""];
const tierName: Record<number, string> = { 1: "Tier 1: Bulk (barriles/cofres con mucha cantidad)", 2: "Tier 2: Torres de 4 cofres apilados", 3: "Tier 3: Un cofre por ítem", 4: "Tier 4: MIS (varios ítems mezclados por cofre)" };
for (const t of [1, 2, 3, 4] as const) {
  const ids = catalog.filter((i) => tier.get(i.id) === t).map((i) => i.id);
  lines.push(`## ${tierName[t]} (${ids.length} ítems)`, "");
  const byTheme = new Map<string, string[]>();
  for (const id of ids.sort(cmp)) { const th = themeName(byId.get(id)!.cat); (byTheme.get(th) ?? byTheme.set(th, []).get(th)!).push(id); }
  for (const [th, l] of byTheme) lines.push(`- **${th}** (${l.length}): ${l.join(", ")}`);
  lines.push("");
}
lines.push("## MIS: contenido de cada cofre mezclado", "");
chests.forEach((c, n) => lines.push(`${n + 1}. ${c.label} (${c.items.length}): ${c.items.join(", ")}`));
lines.push("", "## Ignorados", "", [...catalog.filter((i) => tier.get(i.id) === 0).map((i) => i.id)].join(", "), "");
lines.push("## Movido desde tus unidades por pertenecer a otro tier", "", [...new Set(moved)].sort().join(", ") || "(nada)", "");
writeFileSync(reportPath, lines.join("\n"));

const cnt = (r: Role) => walls.filter((w) => w.role === r).length;
console.log(JSON.stringify({
  items: catalog.length, ignored: out.ignored.length,
  tiers: Object.fromEntries([1, 2, 3, 4].map((t) => [t, catalog.filter((i) => tier.get(i.id) === t).length])),
  wallsTower: cnt("wall2"), wallsSingle: cnt("wall3"), bulkUnits: bulkUnits.length, misUnitsUsed: usedMis.length, misChests: chests.length,
  halls: pairs, movedOut: new Set(moved).size, keptFixedItems: fixedPlaced.size,
}, null, 1));
