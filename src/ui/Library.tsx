import { memo, useMemo, useRef, useState } from "react";
import { useStore } from "../store";
import { matchesTax, taxOptions, type TaxFilter } from "../taxonomy";
import { sortItems, type SortMode } from "../model/autofill";
import * as D from "../model/doc";
import { beginDrag, wasDrag } from "./drag";
import type { CatalogItem } from "../types";

type Status = "all" | "unplaced" | "placed" | "ignored";

const Tile = memo(function Tile({ item, selected, placed, ignored, onDown, onClick, onDouble, onCtx }: {
  item: CatalogItem; selected: boolean; placed: boolean; ignored: boolean;
  onDown: (e: React.PointerEvent, id: string) => void;
  onClick: (e: React.MouseEvent, id: string) => void;
  onDouble: (id: string) => void;
  onCtx: (e: React.MouseEvent, id: string) => void;
}) {
  return (
    <div
      className={`tile${selected ? " sel" : ""}${placed ? " placed" : ""}${ignored ? " ignored" : ""}`}
      title={`${item.name} · ${item.cat} › ${item.sub} › ${item.tri}${placed ? " (placed)" : ""}${ignored ? " (ignored)" : ""} · stack ${item.maxStackSize}`}
      onPointerDown={(e) => onDown(e, item.id)}
      onClick={(e) => onClick(e, item.id)}
      onDoubleClick={() => onDouble(item.id)}
      onContextMenu={(e) => onCtx(e, item.id)}
    >
      <img src={item.texture} alt="" loading="lazy" draggable={false} />
    </div>
  );
});

export function Library() {
  const catalog = useStore((s) => s.catalog);
  const placed = useStore((s) => s.placed);
  const ignoredList = useStore((s) => s.doc.ignored);
  const sel = useStore((s) => s.selItems);
  const [q, setQ] = useState("");
  const [tax, setTax] = useState<TaxFilter>({});
  const [status, setStatus] = useState<Status>("unplaced");
  const [sort, setSort] = useState<SortMode>("tree");
  const anchor = useRef<string | null>(null);
  const ignored = useMemo(() => new Set(ignoredList), [ignoredList]);

  // items passing status + search (before the category filter) so chip counts are meaningful
  const base = useMemo(() => {
    const ql = q.trim().toLowerCase().replace(/\s+/g, "_");
    return catalog.filter((i) => {
      if (ql && !i.id.includes(ql)) return false;
      const isP = placed.has(i.id);
      const isI = ignored.has(i.id);
      if (status === "unplaced") return !isP && !isI;
      if (status === "placed") return isP;
      if (status === "ignored") return isI;
      return true;
    });
  }, [catalog, q, status, placed, ignored]);

  const list = useMemo(() => sortItems(base.filter((i) => matchesTax(i, tax)), sort), [base, tax, sort]);
  const cats = useMemo(() => taxOptions(base, {}, "cat"), [base]);
  const subs = useMemo(() => (tax.cat ? taxOptions(base, tax, "sub") : []), [base, tax]);
  const tris = useMemo(() => (tax.sub ? taxOptions(base, tax, "tri") : []), [base, tax]);

  const total = catalog.length;
  const nPlaced = placed.size;

  const select = (e: React.MouseEvent, id: string) => {
    if (wasDrag()) return;
    const st = useStore.getState();
    const next = new Set(e.ctrlKey || e.metaKey ? st.selItems : []);
    if (e.shiftKey && anchor.current) {
      const a = list.findIndex((i) => i.id === anchor.current);
      const b = list.findIndex((i) => i.id === id);
      if (a >= 0 && b >= 0) for (let k = Math.min(a, b); k <= Math.max(a, b); k++) next.add(list[k].id);
    } else if ((e.ctrlKey || e.metaKey) && st.selItems.has(id)) {
      next.delete(id);
      anchor.current = id;
    } else {
      next.add(id);
      anchor.current = id;
    }
    st.selectItems(next);
  };

  const onDown = (e: React.PointerEvent, id: string) =>
    beginDrag(e, () => {
      const st = useStore.getState();
      if (!st.selItems.has(id)) st.selectItems(new Set([id]));
      const picked = useStore.getState().selItems;
      const items = list.filter((i) => picked.has(i.id)).map((i) => i.id);
      return { items };
    });

  const placeSel = (id: string) => {
    const st = useStore.getState();
    const ids = st.selItems.has(id) ? list.filter((i) => st.selItems.has(i.id)).map((i) => i.id) : [id];
    st.commit((d) => D.setIgnored(d, new Set(ids), false));
    st.placeAtCursor(ids);
  };

  const selectAll = () => useStore.getState().selectItems(new Set(list.map((i) => i.id)));
  const ignoreSel = (val: boolean) => {
    const st = useStore.getState();
    st.commit((d) => D.setIgnored(d, st.selItems, val));
  };
  const unplaceSel = () => {
    const st = useStore.getState();
    st.commit((d) => D.unplace(d, st.selItems));
  };

  return (
    <aside className="panel library" data-library>
      <div className="panel-head">
        <h2>Items</h2>
        <span className="muted">{nPlaced} / {total} placed · {ignoredList.length} ignored</span>
      </div>
      <div className="progress"><div style={{ width: `${(nPlaced / Math.max(1, total)) * 100}%` }} /></div>
      <input className="search" placeholder="Search items…  (e.g. deepslate)" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="row">
        <select value={status} onChange={(e) => setStatus(e.target.value as Status)} title="Show">
          <option value="unplaced">Unplaced</option>
          <option value="all">All</option>
          <option value="placed">Placed</option>
          <option value="ignored">Ignored</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} title="Sort">
          <option value="tree">Sort: category tree</option>
          <option value="tab">Sort: creative tab</option>
          <option value="family">Sort: material family</option>
          <option value="catalog">Sort: A-Z</option>
          <option value="stack">Sort: stack size</option>
        </select>
      </div>
      <div className="chips">
        <button className={!tax.cat ? "on" : ""} onClick={() => setTax({})}>All</button>
        {cats.map(([c, n]) => (
          <button key={c} className={tax.cat === c ? "on" : ""} onClick={() => setTax(tax.cat === c ? {} : { cat: c })}>{c} <i>{n}</i></button>
        ))}
      </div>
      {subs.length > 0 && (
        <div className="chips sub">
          {subs.map(([c, n]) => (
            <button key={c} className={tax.sub === c ? "on" : ""} onClick={() => setTax({ cat: tax.cat, sub: tax.sub === c ? undefined : c })}>{c} <i>{n}</i></button>
          ))}
        </div>
      )}
      {tris.length > 0 && (
        <div className="chips tri">
          {tris.map(([c, n]) => (
            <button key={c} className={tax.tri === c ? "on" : ""} onClick={() => setTax({ ...tax, tri: tax.tri === c ? undefined : c })}>{c} <i>{n}</i></button>
          ))}
        </div>
      )}
      <div className="row small">
        <button onClick={selectAll}>Select all ({list.length})</button>
        <button onClick={() => useStore.getState().selectItems(new Set())} disabled={!sel.size}>Clear ({sel.size})</button>
      </div>
      <div className="row small">
        <button onClick={() => ignoreSel(true)} disabled={!sel.size}>Ignore</button>
        <button onClick={() => ignoreSel(false)} disabled={!sel.size}>Un-ignore</button>
        <button onClick={unplaceSel} disabled={!sel.size}>Unplace</button>
      </div>
      <div className="grid">
        {list.map((i) => (
          <Tile key={i.id} item={i} selected={sel.has(i.id)} placed={placed.has(i.id)} ignored={ignored.has(i.id)}
            onDown={onDown} onClick={select} onDouble={placeSel}
            onCtx={(e, id) => { e.preventDefault(); placeSel(id); }} />
        ))}
        {list.length === 0 && <div className="empty">Nothing here. Change the filter.</div>}
      </div>
      <p className="hint">Drag items onto slots (or a unit to fill it). Double-click / right-click places at the cursor. Drop placed items back here to unplace.</p>
    </aside>
  );
}
