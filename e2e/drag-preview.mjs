import { chromium } from "playwright";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
await p.goto("http://localhost:4173/");
await p.waitForSelector(".tile");
await p.getByRole("button", { name: "Single hall" }).click();
await p.getByRole("button", { name: "Fit" }).click();
await p.mouse.click(700, 80); // deselect
const head = p.locator(".unit-head").first();
const before = await p.locator(".unit").first().boundingBox();
const hb = await head.boundingBox();
await p.mouse.move(hb.x + 60, hb.y + 10); await p.mouse.down();
await p.mouse.move(hb.x + 60, hb.y - 80, { steps: 10 });
const during = await p.evaluate(() => String(getSelection()));
await p.mouse.up();
const after = await p.locator(".unit").first().boundingBox();
console.log("moved dy:", Math.round(after.y - before.y), "| selected text while dragging:", JSON.stringify(during));
// library tile drag
const tile = p.locator(".tile").first(), slot = p.locator(".slot").first();
const tb = await tile.boundingBox(), sb = await slot.boundingBox();
await p.mouse.move(tb.x + 10, tb.y + 10); await p.mouse.down();
await p.mouse.move(sb.x + 10, sb.y + 10, { steps: 10 });
const sel2 = await p.evaluate(() => String(getSelection()));
await p.mouse.up();
console.log("filled:", await p.locator(".slot.full").count(), "| selection during tile drag:", JSON.stringify(sel2));
await b.close();
