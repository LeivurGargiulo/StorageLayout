import { useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import { loadCatalog } from "../catalog";
import * as D from "../model/doc";
import { Library } from "./Library";
import { Canvas } from "./Canvas";
import { Inspector } from "./Inspector";
import { Tooltip } from "./Tooltip";
import { EXPORT_MODES, buildExportCells, type ExportMode } from "../export/cells";
import { exportLitematic } from "../export/litematic";
import { renderLayoutPng } from "../export/image";
import type { Doc } from "../types";

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safe = (s: string) => s.trim().replace(/[^\w.-]+/g, "_") || "layout";

function toCsv(doc: Doc, names: Map<string, string>): string {
  const rows = [["unit", "type", "slot", "row", "col", "item_id", "item_name"]];
  for (const u of D.orderedUnits(doc)) {
    u.slots.forEach((ids, i) => {
      for (const id of ids) rows.push([u.name, u.kind, String(i), String(Math.floor(i / u.cols)), String(i % u.cols), id, names.get(id) ?? id]);
    });
  }
  return rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
}

const SHORTCUTS: [string, string][] = [
  ["Drag on background", "Box-select units (Shift/Ctrl adds)"],
  ["Space + drag / middle / right drag", "Pan"],
  ["Wheel", "Zoom at cursor"],
  ["Ctrl+A", "Select all units"],
  ["Ctrl+D", "Duplicate selected units (keeps arrangement, copies start empty)"],
  ["Ctrl+C / Ctrl+V / Ctrl+X", "Copy / paste / cut units (works across tabs and files)"],
  ["Click slot / Ctrl+click / Shift+click", "Select / toggle / select the range from the last clicked slot"],
  ["Delete", "Unplace selected slots/items, or delete selected units"],
  ["Arrow keys (Shift = 5)", "Nudge selected units"],
  ["1 / 2 / 3", "Add Bulk / Chest / MIS unit at view center"],
  ["Ctrl+Z / Ctrl+Y", "Undo / redo"],
  ["F / + / − / Ctrl+0", "Fit / zoom in / zoom out / reset zoom"],
  ["Ctrl+S / Ctrl+E", "Save JSON / export .litematic"],
  ["Esc", "Clear selection"],
  ["Double-click or right-click item", "Place at the green cursor"],
  ["?", "This help"],
];

export function App() {
  const doc = useStore((s) => s.doc);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const toast = useStore((s) => s.toast);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<ExportMode>("containers");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadCatalog().then((c) => useStore.getState().setCatalog(c)).catch((e) => setErr(String(e)));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => useStore.getState().say(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const [help, setHelp] = useState(false);
  useEffect(() => {
    const h = () => setHelp((v) => !v);
    window.addEventListener("toggle-help", h);
    return () => window.removeEventListener("toggle-help", h);
  }, []);

  // keep latest handlers reachable from the key listener
  const actions = useRef({ save: () => {}, exp: () => {} });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const mod = e.ctrlKey || e.metaKey;
      if (t.closest("input,textarea")) return;
      if (t.closest("select") && !mod) return;
      const st = useStore.getState();
      const key = e.key.toLowerCase();
      const cv = (window as unknown as { __canvas?: { fit(): void; addAtCenter(k: "bulk" | "chest" | "mis"): void; zoomBy(k: number): void; resetZoom(): void } }).__canvas;
      if (mod && key === "z") { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); }
      else if (mod && key === "y") { e.preventDefault(); st.redo(); }
      else if (mod && key === "a") { e.preventDefault(); st.selectUnits(new Set(st.doc.units.map((u) => u.id))); st.selectSlots(new Set()); }
      else if (mod && key === "d") { e.preventDefault(); st.duplicateSelected(); }
      else if (mod && key === "s") { e.preventDefault(); actions.current.save(); }
      else if (mod && key === "e") { e.preventDefault(); actions.current.exp(); }
      else if (mod && key === "0") { e.preventDefault(); cv?.resetZoom(); }
      else if (mod) return;
      else if (key === "delete" || key === "backspace") {
        e.preventDefault();
        if (st.selSlots.size || st.selItems.size) st.unplaceSelection();
        else st.removeSelectedUnits();
      }
      else if (key === "escape") { setHelp(false); st.selectItems(new Set()); st.selectSlots(new Set()); st.selectUnits(new Set()); }
      else if (key === "f") cv?.fit();
      else if (key === "?" || (key === "/" && e.shiftKey)) setHelp((v) => !v);
      else if (key === "+" || key === "=") cv?.zoomBy(1.25);
      else if (key === "-") cv?.zoomBy(0.8);
      else if (key === "1") cv?.addAtCenter("bulk");
      else if (key === "2") cv?.addAtCenter("chest");
      else if (key === "3") cv?.addAtCenter("mis");
      else if (key.startsWith("arrow") && st.selUnits.size) {
        e.preventDefault();
        const n = e.shiftKey ? 5 : 1;
        const dx = key === "arrowleft" ? -n : key === "arrowright" ? n : 0;
        const dy = key === "arrowup" ? -n : key === "arrowdown" ? n : 0;
        st.commit((d) => D.moveUnits(d, st.selUnits, dx, dy));
      }
    };
    // copy / cut / paste go through the real clipboard events, so units travel between tabs and files
    const typing = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.("input,textarea,select");
    const onCopy = (e: ClipboardEvent) => {
      if (typing(e) || window.getSelection()?.toString()) return;
      const st = useStore.getState();
      const text = st.copySelected();
      if (text === null) return;
      e.clipboardData?.setData("text/plain", text);
      e.preventDefault();
      if (e.type === "cut") st.removeSelectedUnits();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typing(e)) return;
      const units = D.parseClip(e.clipboardData?.getData("text/plain"));
      const st = useStore.getState();
      if (units) { e.preventDefault(); st.paste(units); }
      else if (st.clip.length) { e.preventDefault(); st.paste(); }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  const doExport = async () => {
    const st = useStore.getState();
    const m = EXPORT_MODES.find((x) => x.mode === mode)!;
    setBusy(true);
    try {
      const cells = buildExportCells(st.doc, mode, st.itemById);
      const bytes = await exportLitematic(st.doc.name, m.description, cells);
      download(`${safe(st.doc.name)}-${m.suffix}.litematic`, bytes as BlobPart, "application/octet-stream");
      st.say(`Exported ${cells.length} blocks`);
    } catch (e) {
      st.say(`Export failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };

  const doImage = async () => {
    const st = useStore.getState();
    setBusy(true);
    try {
      const r = await renderLayoutPng(st.doc, st.itemById);
      download(`${safe(st.doc.name)}.png`, r.blob, "image/png");
      st.say(`Image saved (${r.width}×${r.height}px)`);
    } catch (e) {
      st.say(`Image export failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };

  actions.current = {
    save: () => download(`${safe(doc.name)}.storagelayout.json`, JSON.stringify(doc, null, 1), "application/json"),
    exp: () => { if (!busy) void doExport(); },
  };

  const open = async (f: File | undefined) => {
    if (!f) return;
    try {
      const d = D.normalizeDoc(JSON.parse(await f.text()));
      useStore.getState().loadDoc({ ...d, name: d.name === "Untitled Layout" ? f.name : d.name });
    } catch (e) {
      useStore.getState().say(`Could not open file: ${e instanceof Error ? e.message : e}`);
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  if (err) return <div className="fatal">Failed to load: {err}</div>;

  return (
    <div className="app">
      <header className="topbar">
        <b className="logo">StorageLayout</b>
        <input className="name" value={doc.name} onChange={(e) => useStore.getState().setName(e.target.value)} />
        <button onClick={() => useStore.getState().undo()} disabled={!canUndo} title="Ctrl+Z">Undo</button>
        <button onClick={() => useStore.getState().redo()} disabled={!canRedo} title="Ctrl+Y">Redo</button>
        <span className="sep" />
        <button onClick={() => { if (confirm("Start a new empty layout? (Save first if you need this one.)")) useStore.getState().loadDoc(D.emptyDoc()); }}>New</button>
        <button onClick={() => fileRef.current?.click()}>Open</button>
        <button onClick={() => download(`${safe(doc.name)}.storagelayout.json`, JSON.stringify(doc, null, 1), "application/json")}>Save</button>
        <button onClick={() => download(`${safe(doc.name)}.csv`, toCsv(doc, new Map(useStore.getState().catalog.map((i) => [i.id, i.name]))), "text/csv")}>CSV</button>
        <button onClick={doImage} disabled={busy} title="Export the plan as a PNG image">PNG</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => open(e.target.files?.[0])} />
        <span className="grow" />
        <select value={mode} onChange={(e) => setMode(e.target.value as ExportMode)} title={EXPORT_MODES.find((m) => m.mode === mode)?.description}>
          {EXPORT_MODES.map((m) => <option key={m.mode} value={m.mode}>{m.label}</option>)}
        </select>
        <a className="srclink" href="https://github.com/LeivurGargiulo/StorageLayout" target="_blank" rel="noopener noreferrer" title="Open source (MIT; the bundled Nucleation exporter is AGPL-3.0). Click for the source code.">Source</a>
        <button className="primary" onClick={doExport} disabled={busy}>{busy ? "Exporting…" : "Export .litematic"}</button>
      </header>
      <main className="main">
        <Library />
        <Canvas />
        <Inspector />
      </main>
      <Tooltip />
      {toast && <div className="toast">{toast}</div>}
      {help && (
        <div className="overlay" onClick={() => setHelp(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Shortcuts</h3>
            <table><tbody>
              {SHORTCUTS.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}
            </tbody></table>
            <p className="muted">Click anywhere or press Esc / ? to close.</p>
          </div>
        </div>
      )}
    </div>
  );
}
