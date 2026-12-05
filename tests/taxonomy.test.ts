import { it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { parseCatalog } from "../src/catalog";

it("prints taxonomy summary", () => {
  const c = parseCatalog(JSON.parse(readFileSync("public/items/26.3/items.json", "utf8")));
  const out: string[] = [];
  const t = new Map<string, Map<string, number>>();
  for (const i of c) {
    const m = t.get(i.cat) ?? new Map();
    m.set(i.sub, (m.get(i.sub) ?? 0) + 1);
    t.set(i.cat, m);
  }
  for (const [k, m] of t) out.push(k + ": " + [...m.entries()].map(([s, n]) => `${s}:${n}`).join(" | "));
  for (const sub of ["Other"]) out.push("OTHER " + sub + ": " + c.filter((i) => i.sub === sub).map((i) => `${i.cat}/${i.id}`).join(" "));
  writeFileSync("/tmp/tax.txt", out.join("\n"));
});
