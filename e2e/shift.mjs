import { chromium } from "playwright";
const b = await chromium.launch();
const p = await (await b.newPage({ viewport: { width: 1500, height: 900 } }));
await p.goto("http://localhost:4173/");
await p.waitForSelector(".tile");
await p.getByRole("button", { name: "+ Chest", exact: true }).click();
await p.locator(".tile").first().click();
await p.getByRole("button", { name: "Fill", exact: true }).click(); // fill whole unit
const slots = p.locator(".slot");
await slots.nth(1).click();
await slots.nth(18).click({ modifiers: ["Shift"] }); // cols=8: slot 1 (r0,c1) -> 18 (r2,c2): 3 rows x 2 cols
console.log("shift range selected:", await p.locator(".slot.sel").count(), "(expect 6)");
await slots.nth(31).click({ modifiers: ["Control"] });
console.log("ctrl adds one:", await p.locator(".slot.sel").count(), "(expect 7)");
await slots.nth(1).click(); await slots.nth(3).click({ modifiers: ["Shift"] });
console.log("shift replaces:", await p.locator(".slot.sel").count(), "(expect 3)");
await b.close();
