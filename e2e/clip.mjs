// copy units in tab A (layout 1), paste into tab B (a different layout) via the real system clipboard
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const URL = process.argv[3] ?? "http://127.0.0.1:5199/";
const docA = readFileSync(process.argv[2], "utf8");
const docB = JSON.stringify({ name: "other", ignored: [], units: [{ id: "u1", kind: "chest", name: "mine", x: 500, y: 500, cols: 3, rows: 2, facing: "south", slots: [[], [], [], [], [], []] }] });
const b = await chromium.launch();
const errors = [];
async function tab(doc) {
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.addInitScript((d) => localStorage.setItem("storagelayout.doc.v1", d), doc);
  await p.goto(URL);
  await p.waitForSelector(".unit");
  await p.getByRole("button", { name: "Fit" }).click();
  return p;
}
const A = await tab(docA), B = await tab(docB);
const nA = await A.locator(".unit").count(), nB0 = await B.locator(".unit").count();
await A.locator(".unit-head").first().click();
await A.keyboard.press("Control+c");
console.log("A toast:", await A.locator(".toast").textContent().catch(() => "(none)"));
await B.bringToFront();
await B.locator(".canvas, .canvas-wrap, main").first().click({ position: { x: 600, y: 300 } }).catch(() => {});
await B.keyboard.press("Control+v");
await B.waitForTimeout(300);
console.log("A units", nA, "| B units before", nB0, "after", await B.locator(".unit").count());
console.log("B toast:", await B.locator(".toast").textContent().catch(() => "(none)"));
console.log("B progress:", await B.locator(".panel-head .muted").first().textContent());
await B.screenshot({ path: "/tmp/clip-B.png" });
console.log("errors:", errors);
await b.close();
