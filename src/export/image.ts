import * as D from "../model/doc";
import type { CatalogItem, Doc, Unit } from "../types";

const KIND_COLOR = { bulk: "#8a6d3b", chest: "#3b8a6d", mis: "#8a4fff" } as const;
const MAX_SIDE = 12000; // browsers cap canvas sizes around 16k px
const HEAD = 22, PAD = 40, TITLE = 44;

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
const loadImg = (src: string) => {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise<HTMLImageElement | null>((res) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = src;
    });
    imgCache.set(src, p);
  }
  return p;
};

export interface ImageResult { blob: Blob; width: number; height: number; cell: number }

/** Renders the plan (all units, their slots with item textures, names and counts) to a PNG. */
export async function renderLayoutPng(doc: Doc, itemById: Map<string, CatalogItem>, wantCell = 32): Promise<ImageResult> {
  const units = doc.units;
  if (!units.length) throw new Error("Nothing to render: the layout has no units");
  const x0 = Math.min(...units.map((u) => u.x)), y0 = Math.min(...units.map((u) => u.y));
  const x1 = Math.max(...units.map((u) => u.x + D.planW(u))), y1 = Math.max(...units.map((u) => u.y + D.planH(u)));
  const w = x1 - x0, h = y1 - y0;
  const cell = Math.max(6, Math.min(wantCell, Math.floor((MAX_SIDE - 2 * PAD) / Math.max(w, h + 0))));
  const W = w * cell + 2 * PAD, H = h * cell + 2 * PAD + TITLE + HEAD;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  const ox = (x: number) => PAD + (x - x0) * cell, oy = (y: number) => PAD + TITLE + HEAD + (y - y0) * cell;

  // textures first
  const ids = new Set<string>();
  for (const u of units) for (const sl of u.slots) for (const id of sl) ids.add(id);
  const tex = new Map<string, HTMLImageElement | null>();
  await Promise.all([...ids].map(async (id) => { const it = itemById.get(id); tex.set(id, it ? await loadImg(it.texture) : null); }));

  g.fillStyle = "#0f1117"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#e6e8ee"; g.font = "bold 22px system-ui, sans-serif"; g.textBaseline = "middle";
  g.fillText(doc.name, PAD, PAD / 2 + 10);
  const titleW = g.measureText(doc.name).width;
  const placed = units.reduce((n, u) => n + (u.copy ? 0 : D.itemCount(u)), 0);
  g.fillStyle = "#8b93a7"; g.font = "13px system-ui, sans-serif";
  g.fillText(`${units.length} units · ${placed} items placed`, PAD + titleW + 14, PAD / 2 + 11);

  for (const u of units) drawUnit(g, u, ox(u.x), oy(u.y), cell, tex, itemById);

  const blob = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("PNG encoding failed (image too large?)"))), "image/png"));
  return { blob, width: W, height: H, cell };
}

function drawUnit(g: CanvasRenderingContext2D, u: Unit, px: number, py: number, cell: number, tex: Map<string, HTMLImageElement | null>, itemById: Map<string, CatalogItem>) {
  const bw = D.planW(u) * cell, bh = D.planH(u) * cell, col = KIND_COLOR[u.kind];
  g.fillStyle = "#171a22"; g.fillRect(px, py, bw, bh);
  // slots
  const turn = D.sideWall(u), sp = D.spanOf(u);
  u.slots.forEach((ids, i) => {
    if (!D.isSlotCell(u, i)) return;
    const c = i % u.cols, r = Math.floor(i / u.cols);
    const sx = px + (turn ? r : c) * cell, sy = py + (turn ? c : r) * cell, sw = (turn ? sp : 1) * cell, sh = (turn ? 1 : sp) * cell;
    g.strokeStyle = "#262b38"; g.lineWidth = 1; g.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    const imgs = ids.map((id) => tex.get(id)).filter((t): t is HTMLImageElement => !!t);
    if (imgs.length === 1) { const s = Math.min(sw, sh) - 4; g.drawImage(imgs[0], sx + (sw - s) / 2, sy + (sh - s) / 2, s, s); }
    else if (imgs.length > 1) { const s = (Math.min(sw, sh) - 4) / 2; imgs.slice(0, 4).forEach((im, k) => g.drawImage(im, sx + 2 + (k % 2) * s, sy + 2 + Math.floor(k / 2) * s, s, s)); }
  });
  g.strokeStyle = col; g.lineWidth = 2; if (u.copy) g.setLineDash([6, 4]); g.strokeRect(px - 1, py - 1, bw + 2, bh + 2); g.setLineDash([]);
  // header
  g.fillStyle = "#232733"; g.fillRect(px, py - HEAD, bw, HEAD);
  g.fillStyle = col; g.fillRect(px, py - HEAD, 4, HEAD);
  g.font = "12px system-ui, sans-serif"; g.textBaseline = "middle"; g.fillStyle = "#e6e8ee";
  const label = `${u.name}${u.copy ? " (copy)" : ""}`, cnt = `${D.itemCount(u)}/${D.slotCount(u) * u.perSlot}`;
  g.save(); g.beginPath(); g.rect(px, py - HEAD, bw, HEAD); g.clip();
  g.fillText(label, px + 10, py - HEAD / 2 + 1);
  g.fillStyle = "#8b93a7"; const cw = g.measureText(cnt).width; if (bw > cw + g.measureText(label).width + 24) g.fillText(cnt, px + bw - cw - 6, py - HEAD / 2 + 1);
  g.restore();
  void itemById;
}
