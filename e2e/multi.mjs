import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto("http://localhost:4173/");
await p.waitForSelector(".tile");
await p.getByRole("button", { name: "+ Chest", exact: true }).click();
await p.getByLabel(/Items per slot/).fill("4");
console.log("badge:", await p.locator(".unit .badge").first().textContent());
// select 3 library tiles and drag them onto slot 0
await p.locator(".tile").nth(0).click();
await p.locator(".tile").nth(2).click({ modifiers: ["Shift"] });
const t = await p.locator(".tile").nth(1).boundingBox();
const s0 = await p.locator(".slot").first().boundingBox();
await p.mouse.move(t.x + 10, t.y + 10); await p.mouse.down();
await p.mouse.move(s0.x + 15, s0.y + 15, { steps: 10 }); await p.mouse.up();
console.log("multi slot:", await p.locator(".slot.multi").count(), "mini icons:", await p.locator(".slot.multi .mini img").count(), "count badge:", await p.locator(".slot.multi .cnt").textContent());
// drag a 4th single item onto the same slot -> appends
const t4 = await p.locator(".tile").first().boundingBox();
await p.mouse.move(t4.x + 10, t4.y + 10); await p.mouse.down();
await p.mouse.move(s0.x + 15, s0.y + 15, { steps: 10 }); await p.mouse.up();
console.log("after 4th:", await p.locator(".slot.multi .cnt").textContent());
// select slot -> inspector lists items
await p.locator(".slot.multi").click();
console.log("inspector rows:", await p.locator(".slotitem").count());
// single-item slot in same unit
const t5 = await p.locator(".tile").first().boundingBox();
const s1 = await p.locator(".slot").nth(1).boundingBox();
await p.mouse.move(t5.x + 10, t5.y + 10); await p.mouse.down();
await p.mouse.move(s1.x + 15, s1.y + 15, { steps: 10 }); await p.mouse.up();
// export
const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Export/ }).click()]);
await dl.saveAs("/tmp/multi.litematic");
console.log("export bytes:", readFileSync("/tmp/multi.litematic").length);
await p.waitForTimeout(500); await p.reload(); await p.waitForSelector(".slot.multi");
console.log("persisted multi after reload:", await p.locator(".slot.multi").count());
await p.screenshot({ path: "/tmp/sl4.png" });
console.log("errors:", errors);
await b.close();
