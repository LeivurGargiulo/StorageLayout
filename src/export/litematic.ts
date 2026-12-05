import type { ExportCell } from "./cells";

let worker: Worker | null = null;
let seq = 0;

export function exportLitematic(name: string, description: string, cells: ExportCell[]): Promise<Uint8Array> {
  if (cells.length === 0) return Promise.reject(new Error("Nothing placed to export yet."));
  worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const w = worker;
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      w.removeEventListener("message", onMsg);
      e.data.error ? reject(new Error(e.data.error)) : resolve(e.data.bytes as Uint8Array);
    };
    w.addEventListener("message", onMsg);
    w.postMessage({ id, name, description, cells, base: import.meta.env.BASE_URL });
  });
}
