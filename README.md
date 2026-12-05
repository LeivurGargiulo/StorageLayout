# StorageLayout

Drag-and-drop planner that sorts all 1271 Minecraft 26.3 items into a storage room and exports a `.litematic`.
A faster, free-form take on https://layout.storagecatalog.org.

## Run
```sh
npm install
npm run dev      # http://localhost:5173
npm test         # model + export round-trip (Nucleation in Node)
node e2e/smoke.mjs   # needs dev server on :5199 and `npx playwright install chromium`
```

## Use
- **Units** (Bulk = barrels, Chest = chests, MIS = 9x6 double chest, one item per slot) are free-form blocks on a grid canvas. Drag the header to move, drag the corner to resize, arrow keys nudge.
- Drag items from the library onto a slot (or onto a unit to fill it). Multi-select with Ctrl/Shift. Drag placed items to move or swap, drop them on the library to unplace. Double-click / right-click an item places it at the green cursor.
- **Auto-fill** only fills empty slots (creative tab, material family, A-Z, stack size).
- Ctrl+Z / Ctrl+Y, autosave in the browser, Save/Open JSON, CSV, Export `.litematic` (Containers or Item frames).

## Hosting
`deploy/` has a hardened Caddy container that serves `dist/` on `127.0.0.1:8484`, meant to sit behind a Cloudflare Tunnel (no inbound ports):
```sh
npm run build
docker compose -f deploy/compose.yaml up -d     # first time; later builds are picked up live
```

## Third-party
- Own code: MIT (`LICENSE`).
- Item catalog, textures and the schematic block/NBT approach: [Storage-Catalog/item-layout-tool](https://github.com/Storage-Catalog/item-layout-tool), MIT (`ORIGINAL_LICENSE_item-layout-tool`).
- `public/nucleation/pkg`: [Nucleation](https://github.com/Schem-at/Nucleation), **AGPL-3.0-only** (license in that folder). Because this app is served to other people over the network, the source of this app and of Nucleation must stay available: this repository is that source, and the app links to it.
