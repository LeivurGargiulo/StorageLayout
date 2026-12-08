import { produce } from "immer";
import { familyKey, TAB_ORDER } from "../catalog";
import type { CatalogItem, Doc } from "../types";
import { compareTaxon, matchesTax, type TaxFilter } from "../taxonomy";
import { isSlotCell, orderedUnits, placementMap } from "./doc";

export type SortMode = "tree" | "catalog" | "tab" | "family" | "stack";

export interface AutoFillOptions {
  sort: SortMode;
  /** restrict to these items (e.g. the current library selection); undefined = all unplaced */
  only?: ReadonlySet<string>;
  /** restrict to a category / subcategory / tri-category */
  tax?: TaxFilter;
  /** restrict target units; undefined = all units */
  units?: ReadonlySet<string>;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function sortItems(items: CatalogItem[], mode: SortMode): CatalogItem[] {
  const tabIdx = (t: string) => {
    const i = TAB_ORDER.indexOf(t);
    return i < 0 ? TAB_ORDER.length : i;
  };
  const copy = [...items];
  switch (mode) {
    case "tree":
      return copy.sort(compareTaxon);
    case "catalog":
      return copy.sort((a, b) => cmp(a.id, b.id));
    case "tab":
      return copy.sort((a, b) => tabIdx(a.tab) - tabIdx(b.tab) || cmp(a.id, b.id));
    case "family":
      return copy.sort((a, b) => {
        const [fa, va] = familyKey(a.id);
        const [fb, vb] = familyKey(b.id);
        return tabIdx(a.tab) - tabIdx(b.tab) || cmp(fa, fb) || va - vb || cmp(a.id, b.id);
      });
    case "stack":
      return copy.sort((a, b) => b.maxStackSize - a.maxStackSize || tabIdx(a.tab) - tabIdx(b.tab) || cmp(a.id, b.id));
  }
}

/** Tops up slots to their per-slot capacity (existing placements are untouched). */
export function autoFill(doc: Doc, catalog: CatalogItem[], opts: AutoFillOptions): { doc: Doc; placed: number } {
  const placed = placementMap(doc);
  const ignored = new Set(doc.ignored);
  let pool = catalog.filter((i) => !placed.has(i.id) && !ignored.has(i.id));
  if (opts.only) pool = pool.filter((i) => opts.only!.has(i.id));
  if (opts.tax) pool = pool.filter((i) => matchesTax(i, opts.tax!));
  const queue = sortItems(pool, opts.sort).map((i) => i.id);
  let n = 0;
  const targets = orderedUnits(doc, opts.units).map((u) => u.id);
  const out = produce(doc, (d) => {
    for (const uid of targets) {
      const u = d.units.find((x) => x.id === uid)!;
      for (let i = 0; i < u.slots.length && n < queue.length; i++) {
        if (!isSlotCell(u, i)) continue;
        while (u.slots[i].length < u.perSlot && n < queue.length) u.slots[i].push(queue[n++]);
      }
      if (n >= queue.length) break;
    }
  });
  return { doc: out, placed: n };
}
