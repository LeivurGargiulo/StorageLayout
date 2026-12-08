import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const doc = readFileSync(process.argv[2], "utf8");
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1700, height: 1000 }, acceptDownloads: true });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.addInitScript((d) => localStorage.setItem("storagelayout.doc.v1", d), doc);
await p.goto("http://127.0.0.1:5199/");
await p.waitForSelector(".unit");
await p.getByRole("button", { name: "Fit" }).click();
console.log("units:", await p.locator(".unit").count(), "| progress:", await p.locator(".panel-head .muted").first().textContent());
await p.screenshot({ path: "/tmp/org-fit.png" });
// zoom into first tower wall
await p.evaluate(() => (window).__canvas.resetZoom());
await p.screenshot({ path: "/tmp/org-zoom.png" });
for (const mode of ["containers", "item_frames"]) {
  await p.locator(".topbar select").selectOption(mode);
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Export/ }).click()]);
  await dl.saveAs(`/tmp/org-${mode}.litematic`);
  console.log(mode, readFileSync(`/tmp/org-${mode}.litematic`).length, "bytes");
}
console.log("errors:", errors);
await b.close();
