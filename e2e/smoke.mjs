import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push("PAGEERR " + e.message));
p.on("console", (m) => m.type() === "error" && errors.push("CONSOLE " + m.text()));
await p.goto("http://127.0.0.1:5199/");
await p.waitForSelector(".tile");
console.log("tiles(unplaced):", await p.locator(".tile").count());
// add a preset (single hall, chest)
await p.getByRole("button", { name: "Single hall" }).click();
console.log("units:", await p.locator(".unit").count());
await p.getByRole("button", { name: "Fit" }).click();
await p.screenshot({ path: "/tmp/sl1.png" });
// drag first library tile to first empty slot
const tile = p.locator(".tile").first();
const slot = p.locator(".slot").first();
const tb = await tile.boundingBox(), sb = await slot.boundingBox();
await p.mouse.move(tb.x + 10, tb.y + 10); await p.mouse.down();
await p.mouse.move(tb.x + 30, tb.y + 30, { steps: 3 });
await p.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2, { steps: 8 });
await p.mouse.up();
console.log("after drag full slots:", await p.locator(".slot.full").count());
// multi-select via shift + drag onto unit
await p.locator(".tile").nth(0).click();
await p.locator(".tile").nth(9).click({ modifiers: ["Shift"] });
const t2 = await p.locator(".tile").nth(3).boundingBox();
const s2 = await p.locator(".slot").nth(10).boundingBox();
await p.mouse.move(t2.x + 10, t2.y + 10); await p.mouse.down();
await p.mouse.move(t2.x + 40, t2.y + 40, { steps: 3 });
await p.mouse.move(s2.x + 15, s2.y + 15, { steps: 8 });
await p.mouse.up();
console.log("after multi drag full:", await p.locator(".slot.full").count());
// undo / redo
await p.keyboard.press("Control+z");
console.log("after undo full:", await p.locator(".slot.full").count());
await p.keyboard.press("Control+y");
console.log("after redo full:", await p.locator(".slot.full").count());
// autofill
await p.getByRole("button", { name: "Fill", exact: true }).click();
console.log("after autofill full:", await p.locator(".slot.full").count(), "progress:", await p.locator(".panel-head .muted").first().textContent());
await p.screenshot({ path: "/tmp/sl2.png" });
// export
for (const mode of ["containers", "item_frames"]) {
  await p.locator(".topbar select").selectOption(mode);
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Export/ }).click()]);
  const path = "/tmp/sl-" + mode + ".litematic";
  await dl.saveAs(path);
  console.log(mode, "->", dl.suggestedFilename(), readFileSync(path).length, "bytes");
}
// reload persistence
await p.waitForTimeout(500);
await p.reload(); await p.waitForSelector(".slot.full");
console.log("after reload full:", await p.locator(".slot.full").count());
// --- taxonomy chips
await p.getByRole("button", { name: /^All$/ }).first().click();
await p.locator(".chips").first().getByRole("button", { name: /^Stone/ }).click();
console.log("sub chips:", await p.locator(".chips.sub button").count());
await p.locator(".chips.sub").getByRole("button", { name: /^Stone / }).first().click();
console.log("tri chips:", (await p.locator(".chips.tri button").allTextContents()).join(" | "));
await p.locator(".chips.tri").getByRole("button", { name: /^Stairs/ }).click();
console.log("stone stairs tiles:", await p.locator(".grid .tile").count());
// --- box select + ctrl+d
await p.getByRole("button", { name: "Fit" }).click();
const before = await p.locator(".unit").count();
const vp = await p.locator(".viewport").boundingBox();
await p.mouse.move(vp.x + 5, vp.y + 5); await p.mouse.down();
await p.mouse.move(vp.x + vp.width - 5, vp.y + vp.height - 5, { steps: 6 });
await p.mouse.up();
console.log("selected units:", await p.locator(".unit.sel").count());
await p.keyboard.press("Control+d");
console.log("units before/after ctrl+d:", before, await p.locator(".unit").count(), "selected now:", await p.locator(".unit.sel").count());
await p.keyboard.press("Control+c"); await p.keyboard.press("Control+v");
console.log("after copy/paste:", await p.locator(".unit").count());
await p.keyboard.press("Control+z"); await p.keyboard.press("Control+z");
console.log("after 2 undo:", await p.locator(".unit").count());
await p.keyboard.press("?"); console.log("help open:", await p.locator(".sheet").count());
await p.screenshot({ path: "/tmp/sl3.png" });
console.log("errors:", errors);
await b.close();
