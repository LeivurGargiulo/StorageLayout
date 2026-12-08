import { memo, useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import { SLOT_PX, UNIT_KINDS, type Unit, type UnitKind } from "../types";
import * as D from "../model/doc";
import { beginDrag, wasDrag } from "./drag";

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 3;

const Slot = memo(function Slot({ uid, idx, itemIds, cap, col, row, span, turn, copy }: { uid: string; idx: number; itemIds: string[]; cap: number; col: number; row: number; span: number; turn: boolean; copy: boolean }) {
  const key = D.slotKey(uid, idx);
  const selected = useStore((s) => s.selSlots.has(key));
  const isCursor = useStore((s) => s.cursor?.unitId === uid && s.cursor.idx === idx);
  const itemById = useStore((s) => s.itemById);
  const items = itemIds.map((id) => itemById.get(id)).filter((i): i is NonNullable<typeof i> => !!i);
  const has = items.length > 0;

  const onDown = (e: React.PointerEvent) => {
    if (!has) return;
    e.stopPropagation();
    beginDrag(e, () => {
      const st = useStore.getState();
      let keys = st.selSlots;
      if (!keys.has(key)) {
        keys = new Set([key]);
        st.selectSlots(keys);
      }
      const from = [...keys].map(D.parseSlotKey);
      return { items: D.itemsInSlots(st.doc, from), fromSlots: from, anchor: D.parseSlotKey(key) };
    });
  };

  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (wasDrag()) return;
    const st = useStore.getState();
    st.selectUnits(new Set());
    st.selectItems(new Set());
    const anchor = st.slotAnchor;
    if (e.shiftKey && anchor && anchor.unitId === uid) {
      // range: rectangle of filled slots between the anchor and this slot (Ctrl+Shift adds to the current selection)
      const u = st.doc.units.find((x) => x.id === uid);
      if (u) {
        const next = new Set(e.ctrlKey || e.metaKey ? st.selSlots : []);
        const [r0, r1] = [Math.floor(anchor.idx / u.cols), Math.floor(idx / u.cols)].sort((a, b) => a - b);
        const [c0, c1] = [anchor.idx % u.cols, idx % u.cols].sort((a, b) => a - b);
        for (let r = r0; r <= r1; r++)
          for (let c = c0; c <= c1; c++) if (u.slots[r * u.cols + c].length) next.add(D.slotKey(uid, r * u.cols + c));
        st.selectSlots(next);
      }
    } else if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const next = new Set(st.selSlots);
      next.has(key) ? next.delete(key) : next.add(key);
      st.selectSlots(next);
      st.setSlotAnchor({ unitId: uid, idx });
    } else {
      st.selectSlots(has ? new Set([key]) : new Set());
      st.setSlotAnchor({ unitId: uid, idx });
    }
    if (!has) st.setCursor({ unitId: uid, idx });
  };

  const onCtx = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!has) return;
    useStore.getState().commit((d) => D.unplace(d, new Set(itemIds), copy));
  };

  const tip = has
    ? `${items.map((i) => i.name).join("\n")}${cap > 1 ? `\n(${items.length}/${cap})` : ""}\nRight-click to clear`
    : cap > 1 ? `Empty (up to ${cap} items)` : "Empty";

  return (
    <div
      className={`slot${has ? " full" : ""}${items.length > 1 ? " multi" : ""}${selected ? " sel" : ""}${isCursor ? " cursor" : ""}`}
      data-slot={key}
      style={turn ? { gridColumn: `${row + 1} / span ${span}`, gridRow: col + 1 } : { gridColumn: col + 1, gridRow: `${row + 1} / span ${span}` }}
      title={tip}
      onPointerDown={onDown}
      onClick={onClick}
      onContextMenu={onCtx}
    >
      {items.length === 1 && <img src={items[0].texture} alt={items[0].name} draggable={false} />}
      {items.length > 1 && (
        <div className="mini">
          {items.slice(0, 4).map((i) => <img key={i.id} src={i.texture} alt="" draggable={false} />)}
        </div>
      )}
      {cap > 1 && has && <span className="cnt">{items.length}</span>}
    </div>
  );
});

interface Moving { dx: number; dy: number; valid: boolean }
interface Resizing { id: string; cols: number; rows: number; valid: boolean }

const UnitView = memo(function UnitView({ unit, selected, moving, resizing, onHeaderDown, onResizeDown }: {
  unit: Unit; selected: boolean; moving: Moving | null; resizing: Resizing | null;
  onHeaderDown: (e: React.PointerEvent, u: Unit) => void;
  onResizeDown: (e: React.PointerEvent, u: Unit) => void;
}) {
  const count = D.itemCount(unit);
  const capacity = D.slotCount(unit) * unit.perSlot;
  const dx = moving ? moving.dx * SLOT_PX : 0;
  const dy = moving ? moving.dy * SLOT_PX : 0;
  const fixed = !!UNIT_KINDS[unit.kind].fixed;
  return (
    <div
      className={`unit k-${unit.kind}${selected ? " sel" : ""}${moving && !moving.valid ? " bad" : ""}${moving ? " moving" : ""}`}
      data-unit={unit.id}
      style={{ left: unit.x * SLOT_PX + dx, top: unit.y * SLOT_PX + dy, width: D.planW(unit) * SLOT_PX, height: D.planH(unit) * SLOT_PX }}
    >
      <div className="unit-head" onPointerDown={(e) => onHeaderDown(e, unit)}>
        <span className="badge">{UNIT_KINDS[unit.kind].label}{unit.wall ? ` wall${unit.span > 1 ? ` ↕${unit.span}` : ""}` : ""}{unit.perSlot > 1 ? ` ×${unit.perSlot}` : ""}{unit.copy ? " · copy" : ""}</span>
        <span className="uname">{unit.name}</span>
        <span className="ucount">{count}/{capacity}</span>
      </div>
      <div className="slots" style={{ gridTemplateColumns: `repeat(${D.planW(unit)}, ${SLOT_PX}px)`, gridAutoRows: `${SLOT_PX}px` }}>
        {unit.slots.map((ids, i) => D.isSlotCell(unit, i) && (
          <Slot key={i} uid={unit.id} idx={i} itemIds={ids} cap={unit.perSlot} col={i % unit.cols} row={Math.floor(i / unit.cols)} span={D.spanOf(unit)} turn={D.sideWall(unit)} copy={!!unit.copy} />
        ))}
      </div>
      {!fixed && <div className="resize" title="Drag to resize" onPointerDown={(e) => onResizeDown(e, unit)} />}
      {resizing && resizing.id === unit.id && (
        <div className={`resize-ghost${resizing.valid ? "" : " bad"}`} style={{ width: D.planW({ ...unit, cols: resizing.cols, rows: resizing.rows }) * SLOT_PX, height: D.planH({ ...unit, cols: resizing.cols, rows: resizing.rows }) * SLOT_PX }} />
      )}
    </div>
  );
});

export function Canvas() {
  const units = useStore((s) => s.doc.units);
  const selUnits = useStore((s) => s.selUnits);
  const view = useStore((s) => s.view);
  const vp = useRef<HTMLDivElement>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [resizing, setResizing] = useState<Resizing | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  // wheel zoom around the cursor (non-passive so we can preventDefault)
  useEffect(() => {
    const el = vp.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = useStore.getState();
      const v = st.view;
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      if (!e.shiftKey) {
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * Math.exp(-e.deltaY * 0.0015)));
        const k = zoom / v.zoom;
        st.setView({ zoom, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k });
      } else {
        st.setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const spaceDown = useRef(false);
  useEffect(() => {
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement).closest("input,textarea,select");
    const dn = (e: KeyboardEvent) => { if (e.code === "Space" && !typing(e)) { spaceDown.current = true; vp.current?.classList.add("pan-ready"); e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { spaceDown.current = false; vp.current?.classList.remove("pan-ready"); } };
    window.addEventListener("keydown", dn);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", dn); window.removeEventListener("keyup", up); };
  }, []);

  const onBgDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".unit")) return;
    const st = useStore.getState();
    const r = vp.current!.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    const panning = e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown.current);
    if (e.button === 0 && !panning) {
      // plain drag on the background = box-select units (Shift/Ctrl adds to the selection)
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const base = additive ? new Set(st.selUnits) : new Set<string>();
      let moved = false;
      const toWorld = (cx: number, cy: number) => {
        const v = useStore.getState().view;
        return { x: (cx - r.left - v.x) / v.zoom, y: (cy - r.top - v.y) / v.zoom };
      };
      const move = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        moved = true;
        setMarquee({ x0: sx - r.left, y0: sy - r.top, x1: ev.clientX - r.left, y1: ev.clientY - r.top });
        const a = toWorld(sx, sy);
        const b = toWorld(ev.clientX, ev.clientY);
        const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
        const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
        const hit = new Set(base);
        for (const u of useStore.getState().doc.units) {
          if (u.x * SLOT_PX < x1 && (u.x + D.planW(u)) * SLOT_PX > x0 && (u.y * SLOT_PX - 22) < y1 && (u.y + D.planH(u)) * SLOT_PX > y0) hit.add(u.id);
        }
        const s2 = useStore.getState();
        s2.selectUnits(hit);
        s2.selectSlots(new Set());
        s2.selectItems(new Set());
      };
      const up = () => {
        setMarquee(null);
        if (!moved && !additive) {
          const s2 = useStore.getState();
          s2.selectUnits(new Set());
          s2.selectSlots(new Set());
          s2.selectItems(new Set());
        }
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    if (!panning) return;
    e.preventDefault();
    const v0 = st.view;
    const move = (ev: PointerEvent) => useStore.getState().setView({ ...v0, x: v0.x + ev.clientX - sx, y: v0.y + ev.clientY - sy });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onHeaderDown = (e: React.PointerEvent, u: Unit) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const st = useStore.getState();
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      const next = new Set(st.selUnits);
      next.has(u.id) ? next.delete(u.id) : next.add(u.id);
      st.selectUnits(next);
      return;
    }
    if (!st.selUnits.has(u.id)) st.selectUnits(new Set([u.id]));
    st.selectSlots(new Set());
    const ids = new Set(useStore.getState().selUnits);
    const sx = e.clientX;
    const sy = e.clientY;
    let last: Moving | null = null;
    const move = (ev: PointerEvent) => {
      const z = useStore.getState().view.zoom;
      const dx = Math.round((ev.clientX - sx) / (SLOT_PX * z));
      const dy = Math.round((ev.clientY - sy) / (SLOT_PX * z));
      last = { dx, dy, valid: D.canMoveUnits(useStore.getState().doc, ids, dx, dy) };
      setMoving(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setMoving(null);
      if (last && last.valid && (last.dx || last.dy)) {
        const m = last;
        useStore.getState().commit((d) => D.moveUnits(d, ids, m.dx, m.dy));
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onResizeDown = (e: React.PointerEvent, u: Unit) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    let last: Resizing | null = null;
    const move = (ev: PointerEvent) => {
      const z = useStore.getState().view.zoom;
      const ddx = Math.round((ev.clientX - sx) / (SLOT_PX * z)), ddy = Math.round((ev.clientY - sy) / (SLOT_PX * z));
      const turn = D.sideWall(u); // east/west walls: the screen's vertical axis is the length (cols)
      const cols = Math.max(1, Math.min(64, u.cols + (turn ? ddy : ddx)));
      const rows = Math.max(1, Math.min(64, u.rows + (turn ? ddx : ddy)));
      const valid = D.isFree(useStore.getState().doc, { x: u.x, y: u.y, cols, rows, wall: u.wall, facing: u.facing }, new Set([u.id]));
      last = { id: u.id, cols, rows, valid };
      setResizing(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setResizing(null);
      if (last && last.valid) {
        const r = last;
        useStore.getState().commit((d) => D.resizeUnit(d, r.id, r.cols, r.rows));
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const addAtCenter = (kind: UnitKind) => {
    const r = vp.current!.getBoundingClientRect();
    const v = useStore.getState().view;
    const cx = Math.floor((r.width / 2 - v.x) / (SLOT_PX * v.zoom));
    const cy = Math.floor((r.height / 2 - v.y) / (SLOT_PX * v.zoom));
    useStore.getState().addUnit(kind, cx, cy);
  };

  const fit = () => {
    const r = vp.current!.getBoundingClientRect();
    const us = useStore.getState().doc.units;
    if (!us.length) return useStore.getState().setView({ x: 80, y: 80, zoom: 1 });
    const x0 = Math.min(...us.map((u) => u.x)) * SLOT_PX;
    const y0 = Math.min(...us.map((u) => u.y)) * SLOT_PX - 24;
    const x1 = Math.max(...us.map((u) => u.x + D.planW(u))) * SLOT_PX;
    const y1 = Math.max(...us.map((u) => u.y + D.planH(u))) * SLOT_PX;
    const zoom = Math.min(1.5, Math.max(MIN_ZOOM, Math.min((r.width - 80) / (x1 - x0), (r.height - 80) / (y1 - y0))));
    useStore.getState().setView({ zoom, x: (r.width - (x1 - x0) * zoom) / 2 - x0 * zoom, y: (r.height - (y1 - y0) * zoom) / 2 - y0 * zoom });
  };

  // expose helpers for keyboard shortcuts
  useEffect(() => {
    (window as unknown as { __canvas: object }).__canvas = { fit, addAtCenter, zoomBy: (k: number) => { const v = useStore.getState().view; useStore.getState().setView({ ...v, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * k)) }); }, resetZoom: () => { const v = useStore.getState().view; useStore.getState().setView({ ...v, zoom: 1 }); } };
  });

  const cell = SLOT_PX * view.zoom;
  return (
    <section className="canvas-wrap">
      <div className="canvas-tools">
        {(Object.keys(UNIT_KINDS) as UnitKind[]).map((k) => (
          <button key={k} onClick={() => addAtCenter(k)} title={UNIT_KINDS[k].desc}>+ {UNIT_KINDS[k].label}</button>
        ))}
        <span className="sep" />
        <button onClick={() => useStore.getState().setView({ ...view, zoom: Math.max(MIN_ZOOM, view.zoom / 1.25) })}>−</button>
        <span className="muted">{Math.round(view.zoom * 100)}%</span>
        <button onClick={() => useStore.getState().setView({ ...view, zoom: Math.min(MAX_ZOOM, view.zoom * 1.25) })}>+</button>
        <button onClick={fit} title="Fit all units (F)">Fit</button>
        <span className="sep" />
        <button onClick={() => useStore.getState().duplicateSelected()} disabled={!selUnits.size} title="Duplicate selected units (Ctrl+D)">Duplicate</button>
        <button onClick={() => useStore.getState().selectUnits(new Set(units.map((u) => u.id)))} disabled={!units.length} title="Ctrl+A">Select all</button>
        <button onClick={() => window.dispatchEvent(new Event("toggle-help"))} title="Keyboard shortcuts (?)">?</button>
      </div>
      <div
        ref={vp}
        className="viewport"
        onPointerDown={onBgDown}
        onContextMenu={(e) => e.preventDefault()}
        style={{ backgroundSize: `${cell}px ${cell}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      >
        <div className="world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          {units.map((u) => (
            <UnitView
              key={u.id}
              unit={u}
              selected={selUnits.has(u.id)}
              moving={moving && selUnits.has(u.id) ? moving : null}
              resizing={resizing && resizing.id === u.id ? resizing : null}
              onHeaderDown={onHeaderDown}
              onResizeDown={onResizeDown}
            />
          ))}
        </div>
        {marquee && (
          <div className="marquee" style={{ left: Math.min(marquee.x0, marquee.x1), top: Math.min(marquee.y0, marquee.y1), width: Math.abs(marquee.x1 - marquee.x0), height: Math.abs(marquee.y1 - marquee.y0) }} />
        )}
        {units.length === 0 && (
          <div className="onboard">
            <h3>Start your storage room</h3>
            <p>Add units with the buttons above, or load a preset.</p>
            <div className="row center">
              <button onClick={() => addAtCenter("chest")}>+ Chest unit</button>
              <button onClick={() => addAtCenter("mis")}>+ MIS unit</button>
            </div>
          </div>
        )}
        <div className="help">Drag = box-select units · Space/middle/right-drag = pan · wheel = zoom · Ctrl+D duplicate · ? = shortcuts</div>
      </div>
    </section>
  );
}
