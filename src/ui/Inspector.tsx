import { useState } from "react";
import { useStore } from "../store";
import * as D from "../model/doc";
import { UNIT_KINDS, SLOT_PX, MAX_PER_SLOT, type Facing, type UnitKind } from "../types";
import { PRESETS, addGroup, buildPreset, type PresetId } from "../model/presets";
import type { SortMode } from "../model/autofill";
import { beginDrag } from "./drag";
import { taxOptions, type TaxFilter } from "../taxonomy";

const FACINGS: Facing[] = ["north", "east", "south", "west"];

function UnitPanel() {
  const units = useStore((s) => s.doc.units);
  const selUnits = useStore((s) => s.selUnits);
  const sel = units.filter((u) => selUnits.has(u.id));
  const [num, setNum] = useState<{ id: string; v: string } | null>(null);
  if (!sel.length) return null;
  const u = sel[0];
  const one = sel.length === 1;
  const fixed = UNIT_KINDS[u.kind].fixed;
  const st = useStore.getState;
  const patchAll = (p: Parameters<typeof D.patchUnit>[2]) => st().commit((d) => sel.reduce((acc, x) => D.patchUnit(acc, x.id, p), d));
  return (
    <section className="card">
      <h3>{one ? "Unit" : `${sel.length} units`}</h3>
      {one && (
        <label>Name<input value={u.name} onChange={(e) => patchAll({ name: e.target.value })} /></label>
      )}
      <label>Type
        <select value={u.kind} onChange={(e) => patchAll({ kind: e.target.value as UnitKind })}>
          {(Object.keys(UNIT_KINDS) as UnitKind[]).map((k) => <option key={k} value={k}>{UNIT_KINDS[k].label}: {UNIT_KINDS[k].desc}</option>)}
        </select>
      </label>
      <label>Facing
        <select value={u.facing} onChange={(e) => patchAll({ facing: e.target.value as Facing })}>
          {FACINGS.map((f) => <option key={f}>{f}</option>)}
        </select>
      </label>
      {one && !fixed && (
        <div className="row">
          {(["cols", "rows"] as const).map((k) => (
            <label key={k} className="grow">{k === "cols" ? "Columns" : "Rows"}
              <input
                type="number" min={1} max={64}
                value={num && num.id === u.id + k ? num.v : u[k]}
                onChange={(e) => {
                  setNum({ id: u.id + k, v: e.target.value });
                  const n = Number(e.target.value);
                  if (n >= 1) st().commit((d) => D.resizeUnit(d, u.id, k === "cols" ? n : u.cols, k === "rows" ? n : u.rows));
                }}
                onBlur={() => setNum(null)}
              />
            </label>
          ))}
        </div>
      )}
      {one && !fixed && (
        <label className="check">
          <input type="checkbox" checked={u.wall} onChange={(e) => st().commit((d) => D.setWall(d, u.id, e.target.checked))} />
          <span>Wall (front view): rows = height, 1 chest deep, row 1 on top. East/west walls run north-south.</span>
        </label>
      )}
      {one && (
        <label className="check">
          <input type="checkbox" checked={!!u.copy} onChange={(e) => st().commit((d) => D.setCopy(d, new Set([u.id]), e.target.checked))} />
          <span>Stock copy: items here may repeat items stored elsewhere (e.g. a bulk wall). Not counted as placed.</span>
        </label>
      )}
      {one && u.wall && (
        <label>Chests per item (tower height)
          <input type="number" min={1} max={u.rows} value={u.span} onChange={(e) => { const n = Number(e.target.value); if (n >= 1) st().commit((d) => D.setSpan(d, u.id, n)); }} />
          <span className="muted">4 = each item fills a column of 4 stacked chests (rows 1-4); the item goes in the first cell of the column.</span>
        </label>
      )}
      {one && !fixed && (
        <label>Items per slot
          <input type="number" min={1} max={MAX_PER_SLOT} value={u.perSlot} onChange={(e) => { const n = Number(e.target.value); if (n >= 1) st().commit((d) => D.setPerSlot(d, u.id, n)); }} />
          <span className="muted">1 = one full chest per item. More than 1 = MIS-style chests holding several item types (exported one per container slot). Slots with a single item stay full chests.</span>
        </label>
      )}
      {one && <p className="muted">Position {u.x}, {u.y} · {u.cols}×{u.rows} = {u.slots.length} slots</p>}
      <div className="row">
        <button onClick={() => st().duplicateSelected()}>Duplicate (Ctrl+D)</button>
        <button onClick={() => st().commit((d) => D.clearUnits(d, selUnits))}>Clear items</button>
        <button className="danger" onClick={() => st().removeSelectedUnits()}>Delete</button>
      </div>
    </section>
  );
}

function SlotPanel() {
  const selSlots = useStore((s) => s.selSlots);
  const doc = useStore((s) => s.doc);
  const itemById = useStore((s) => s.itemById);
  if (selSlots.size === 0) return null;
  const items = D.itemsInSlots(doc, [...selSlots].map(D.parseSlotKey)).map((id) => itemById.get(id)).filter((i): i is NonNullable<typeof i> => !!i);
  const shown = items.slice(0, 40);
  return (
    <section className="card">
      <h3>{selSlots.size > 1 ? `${selSlots.size} slots` : "Slot"} · {items.length} item{items.length === 1 ? "" : "s"}</h3>
      <div className="slotitems">
        {shown.map((item) => (
          <div key={item.id} className="slotitem" onPointerDown={(e) => beginDrag(e, () => ({ items: [item.id] }))} title="Drag to another slot, or ✕ to remove">
            <img src={item.texture} alt="" draggable={false} />
            <div className="grow"><b>{item.name}</b><div className="muted">{item.cat} › {item.sub} › {item.tri} · stack {item.maxStackSize}</div></div>
            <button onPointerDown={(e) => e.stopPropagation()} onClick={() => useStore.getState().commit((d) => D.unplace(d, new Set([item.id])))}>✕</button>
          </div>
        ))}
        {items.length > shown.length && <div className="muted">…and {items.length - shown.length} more</div>}
      </div>
      <button onClick={() => useStore.getState().unplaceSelection()}>Clear slot{selSlots.size > 1 ? "s" : ""} (Del)</button>
    </section>
  );
}

function AutoFillPanel() {
  const [sort, setSort] = useState<SortMode>("tree");
  const [scope, setScope] = useState<"all" | "selItems">("all");
  const [tax, setTax] = useState<TaxFilter>({});
  const catalog = useStore((s) => s.catalog);
  const [targets, setTargets] = useState<"all" | "selUnits">("all");
  const selItems = useStore((s) => s.selItems);
  const selUnits = useStore((s) => s.selUnits);
  const run = () => {
    const st = useStore.getState();
    st.autoFill({ sort, only: scope === "selItems" ? st.selItems : undefined, tax: tax.cat ? tax : undefined, units: targets === "selUnits" ? st.selUnits : undefined });
  };
  return (
    <section className="card">
      <h3>Auto-fill</h3>
      <p className="muted">Tops up empty slots (and slots with room, if items per slot &gt; 1). Existing placements stay put.</p>
      <label>Order
        <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)}>
          <option value="tree">Category tree (cat › sub › type)</option>
          <option value="tab">Creative tab, then A-Z</option>
          <option value="family">Material family (colors/woods together)</option>
          <option value="catalog">A-Z</option>
          <option value="stack">Stack size (64 → 16 → 1)</option>
        </select>
      </label>
      <label>Items
        <select value={scope} onChange={(e) => setScope(e.target.value as "all" | "selItems")}>
          <option value="all">All unplaced</option>
          <option value="selItems" disabled={!selItems.size}>Selected in library ({selItems.size})</option>
        </select>
      </label>
      <label>Only category
        <select value={tax.cat ?? ""} onChange={(e) => setTax(e.target.value ? { cat: e.target.value } : {})}>
          <option value="">Any</option>
          {taxOptions(catalog, {}, "cat").map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
        </select>
        {tax.cat && (
          <select value={tax.sub ?? ""} onChange={(e) => setTax(e.target.value ? { cat: tax.cat, sub: e.target.value } : { cat: tax.cat })}>
            <option value="">Any subcategory</option>
            {taxOptions(catalog, tax, "sub").map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
          </select>
        )}
        {tax.sub && (
          <select value={tax.tri ?? ""} onChange={(e) => setTax({ ...tax, tri: e.target.value || undefined })}>
            <option value="">Any type</option>
            {taxOptions(catalog, tax, "tri").map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
          </select>
        )}
      </label>
      <label>Into
        <select value={targets} onChange={(e) => setTargets(e.target.value as "all" | "selUnits")}>
          <option value="all">All units (top→bottom, left→right)</option>
          <option value="selUnits" disabled={!selUnits.size}>Selected units ({selUnits.size})</option>
        </select>
      </label>
      <div className="row">
        <button className="primary" onClick={run}>Fill</button>
        <button className="danger" onClick={() => { if (confirm("Remove every item from every unit?")) useStore.getState().commit(D.clearAll); }}>Clear all</button>
      </div>
    </section>
  );
}

function PresetPanel() {
  const [kind, setKind] = useState<UnitKind>("chest");
  const [len, setLen] = useState(16);
  const [depth, setDepth] = useState(3);
  const add = (id: PresetId) => {
    const st = useStore.getState();
    const v = st.view;
    const cx = Math.round((400 - v.x) / (SLOT_PX * v.zoom));
    const cy = Math.round((300 - v.y) / (SLOT_PX * v.zoom));
    const units = buildPreset(id, kind, cx, cy, len, depth);
    st.commit((d) => addGroup(d, units));
    st.selectUnits(new Set(units.map((u) => u.id)));
  };
  return (
    <section className="card">
      <h3>Presets</h3>
      <p className="muted">Starting points. Edit every unit afterwards.</p>
      <div className="row">
        <label className="grow">Type
          <select value={kind} onChange={(e) => setKind(e.target.value as UnitKind)}>
            <option value="chest">Chest</option><option value="bulk">Bulk</option>
          </select>
        </label>
        <label className="grow">Length<input type="number" min={2} max={64} value={len} onChange={(e) => setLen(Math.max(2, Number(e.target.value) || 2))} /></label>
        <label className="grow">Depth<input type="number" min={1} max={16} value={depth} onChange={(e) => setDepth(Math.max(1, Number(e.target.value) || 1))} /></label>
      </div>
      <div className="col">
        {PRESETS.map((p) => <button key={p.id} title={p.desc} onClick={() => add(p.id)}>{p.label}</button>)}
      </div>
    </section>
  );
}

export function Inspector() {
  return (
    <aside className="panel inspector">
      <UnitPanel />
      <SlotPanel />
      <AutoFillPanel />
      <PresetPanel />
    </aside>
  );
}

