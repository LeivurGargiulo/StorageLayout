/// <reference lib="webworker" />
import type { ExportCell } from "./cells";
import { writeCells, type SchematicLike } from "./schematic";

interface Req { id: number; name: string; description: string; cells: ExportCell[]; base: string }

let mod: Promise<{ default: () => Promise<unknown>; SchematicWrapper: new () => SchematicLike }> | null = null;

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, name, description, cells, base } = e.data;
  try {
    if (!mod) {
      mod = import(/* @vite-ignore */ `${self.location.origin}${base}nucleation/pkg/nucleation.js`).then(async (m) => {
        await m.default();
        return m;
      });
    }
    const m = await mod;
    const bytes = writeCells(new m.SchematicWrapper(), name, description, cells);
    (self as unknown as Worker).postMessage({ id, bytes }, [bytes.buffer]);
  } catch (err) {
    mod = null;
    (self as unknown as Worker).postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
