import type { CatalogItem } from "./types";
import { withTaxon } from "./taxonomy";

export const TAB_ORDER = [
  "building_blocks",
  "colored_blocks",
  "natural_blocks",
  "functional_blocks",
  "redstone_blocks",
  "tools_and_utilities",
  "combat",
  "food_and_drinks",
  "ingredients",
  "op_blocks",
  "other",
];

export function prettyName(id: string): string {
  return id
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function tabLabel(tab: string): string {
  return prettyName(tab);
}

interface RawItem {
  id: string;
  texturePath: string;
  maxStackSize?: number;
  creativeTabs?: string[];
  registration?: string;
}

export function parseCatalog(raw: { items: RawItem[] }, base = ""): CatalogItem[] {
  return raw.items.map((r) => withTaxon({
    id: r.id,
    name: prettyName(r.id),
    texture: base + r.texturePath,
    maxStackSize: r.maxStackSize ?? 64,
    tab: r.creativeTabs && r.creativeTabs.length > 0 ? r.creativeTabs[0] : "other",
    registration: r.registration,
  }));
}

export async function loadCatalog(): Promise<CatalogItem[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}items/26.3/items.json`);
  if (!res.ok) throw new Error(`Could not load item catalog (${res.status})`);
  return parseCatalog(await res.json(), import.meta.env.BASE_URL.replace(/\/$/, ""));
}

const COLORS = [
  "light_blue", "light_gray", "white", "orange", "magenta", "yellow", "lime", "pink",
  "gray", "cyan", "purple", "blue", "brown", "green", "red", "black",
];
const WOODS = [
  "pale_oak", "dark_oak", "mangrove", "acacia", "spruce", "jungle", "cherry",
  "crimson", "warped", "birch", "oak", "bamboo",
];

/** Splits an id into (family key, variant index) so colors/woods group together. */
export function familyKey(id: string): [string, number] {
  for (let i = 0; i < COLORS.length; i++) {
    if (id.startsWith(COLORS[i] + "_")) return [id.slice(COLORS[i].length + 1), i];
  }
  for (let i = 0; i < WOODS.length; i++) {
    if (id.startsWith(WOODS[i] + "_")) return [id.slice(WOODS[i].length + 1), i];
  }
  return [id, 0];
}
