import type { CatalogItem } from "../src/types";

/** 0 = ignored, 1 = bulk, 2 = tower of 4 chests, 3 = single chest, 4 = MIS (mixed chest) */
export type Tier = 0 | 1 | 2 | 3 | 4;

export const IGNORED = new Set([
  "creeper_head", "dragon_egg", "dragon_head", "heavy_core", "ominous_bottle", "ominous_trial_key", "piglin_head",
  "sculk_shrieker", "skeleton_skull", "suspicious_gravel", "suspicious_sand", "tipped_arrow", "trial_key",
  "wither_skeleton_skull", "zombie_head",
]);

/** Massive stock: mining, mob farms, crops/trees, metals/redstone. Edit this list to move items between tiers. */
export const BULK = new Set([
  // piedra / minado
  "cobblestone", "cobbled_deepslate", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "netherrack",
  "dirt", "sand", "red_sand", "gravel", "blackstone", "basalt", "end_stone", "obsidian", "clay_ball", "flint", "coal", "charcoal",
  // mob farms
  "gunpowder", "bone", "bone_meal", "string", "rotten_flesh", "spider_eye", "arrow", "slime_ball", "ender_pearl", "blaze_rod",
  "glowstone_dust", "ink_sac", "leather", "feather", "ghast_tear",
  // cultivos y árboles
  "wheat", "wheat_seeds", "carrot", "potato", "beetroot", "melon_slice", "pumpkin", "sugar_cane", "bamboo", "kelp", "cactus",
  "sweet_berries", "cocoa_beans", "nether_wart", "apple", "bread", "baked_potato", "cooked_beef", "cooked_porkchop", "cooked_chicken",
  "stick", "oak_log", "spruce_log", "birch_log", "jungle_log", "acacia_log", "dark_oak_log", "oak_planks", "kelp", "dried_kelp_block",
  // metales y redstone
  "iron_ingot", "iron_nugget", "gold_ingot", "gold_nugget", "copper_ingot", "raw_iron", "raw_gold", "raw_copper", "redstone", "lapis_lazuli", "quartz",
]);

const COMMON_WOODS = ["Oak", "Spruce", "Birch", "Dark Oak", "Jungle", "Acacia", "Cherry", "Crimson", "Warped", "Bamboo"];
const CORE_STONES = ["Stone", "Cobblestone", "Andesite", "Diorite", "Granite", "Deepslate", "Tuff", "Sandstone", "Red sandstone", "Bricks", "Nether bricks", "Quartz", "Blackstone", "Prismarine", "End stone"];
const SHAPES = new Set(["Stairs", "Slabs", "Walls", "Fences", "Fence gates", "Doors", "Trapdoors", "Buttons", "Pressure plates", "Signs", "Hanging signs", "Boats", "Shelves"]);
const BLOCK_TRIS = new Set(["Blocks", "Polished", "Chiseled", "Cracked", "Smooth", "Cut", "Mossy", "Planks"]);
const TOWER_COLORED = new Set(["Concrete", "Wool", "Terracotta", "Stained glass"]);
const SINGLE_COLORED = new Set(["Concrete powder", "Carpet", "Dyes", "Stained glass panes", "Glazed terracotta"]);

export function tierOf(i: CatalogItem): Tier {
  if (IGNORED.has(i.id)) return 0;
  if (BULK.has(i.id)) return 1;
  return tierBase(i);
}

/** Tier ignoring the BULK list (used when the bulk only holds stock copies and every item also lives in the aisles). */
export function tierBase(i: CatalogItem): Tier {
  if (IGNORED.has(i.id)) return 0;
  switch (i.cat) {
    case "Wood":
      if (i.tri === "Logs" || i.tri === "Planks") return 2;
      if (SHAPES.has(i.tri)) return COMMON_WOODS.includes(i.sub) ? 3 : 4;
      return 3; // stripped logs, leaves-like, misc wood
    case "Stone": {
      const core = CORE_STONES.includes(i.sub);
      if (SHAPES.has(i.tri)) return core ? 3 : 4;
      return core && BLOCK_TRIS.has(i.tri) && ["Blocks", "Polished", "Smooth", "Bricks"].includes(i.tri) ? 2 : 3;
    }
    case "Glass": return i.id === "glass" ? 2 : 3;
    case "Colored":
      if (TOWER_COLORED.has(i.sub)) return 2;
      if (SINGLE_COLORED.has(i.sub)) return 3;
      return 4; // banners, beds, candles, cushions, shulker boxes, concrete/wool stairs and slabs
    case "Natural":
      if (i.sub === "Coral") return 4;
      if (i.sub === "Soil" || i.sub === "Sand & gravel") return 2;
      return 3;
    case "Metals & gems":
      if (i.sub === "Copper") return /^(copper_ingot|copper_nugget|raw_copper|copper_block|copper_ore|deepslate_copper_ore|raw_copper_block)$/.test(i.id) ? 3 : 4;
      return 3;
    case "Ingredients":
      return i.sub === "Pottery" || i.sub === "Smithing templates" ? 4 : 3;
    default:
      return 3;
  }
}

// ---------- ordering ----------
const THEME: Record<string, number> = {
  Stone: 0, Wood: 1, Glass: 2, Colored: 3, Building: 4, Natural: 5, "Metals & gems": 6, Redstone: 7,
  Functional: 8, Food: 9, Ingredients: 10, Tools: 11, Combat: 12, Other: 13,
};
export const themeName = (cat: string) =>
  ({ Stone: "Construcción", Wood: "Construcción", Glass: "Construcción", Colored: "Construcción", Building: "Construcción", Natural: "Naturaleza", "Metals & gems": "Minerales", Redstone: "Redstone", Functional: "Funcional", Food: "Comida", Ingredients: "Mobs y loot", Tools: "Herramientas", Combat: "Herramientas" } as Record<string, string>)[cat] ?? "Otros";

const MC_COLORS = ["white", "light_gray", "gray", "black", "brown", "red", "orange", "yellow", "lime", "green", "cyan", "light_blue", "blue", "purple", "magenta", "pink"];
const MC_WOODS = ["Oak", "Spruce", "Birch", "Jungle", "Acacia", "Dark Oak", "Mangrove", "Cherry", "Pale Oak", "Poplar", "Bamboo", "Crimson", "Warped"];
const STONE_SUBS = ["Stone", "Cobblestone", "Andesite", "Diorite", "Granite", "Deepslate", "Tuff", "Calcite & dripstone", "Basalt", "Blackstone", "Sandstone", "Red sandstone", "Bricks", "Mud bricks", "Nether bricks", "End stone", "Quartz", "Prismarine", "Purpur", "Resin", "Cinnabar", "Sulfur", "Obsidian", "Sculk"];
const NATURAL_SUBS = ["Soil", "Sand & gravel", "Ice & snow", "Rock", "Ores", "Trees", "Plants", "Flowers", "Fungi", "Crops", "Coral", "Creatures", "Other"];
const TRI_ORDER = ["Blocks", "Polished", "Smooth", "Cut", "Chiseled", "Cracked", "Mossy", "Planks", "Logs", "Stripped logs", "Stairs", "Slabs", "Walls", "Fences", "Fence gates", "Doors", "Trapdoors", "Buttons", "Pressure plates", "Signs", "Hanging signs", "Boats", "Shelves", "Leaves", "Saplings"];
const idx = (a: readonly string[], v: string) => { const k = a.indexOf(v); return k < 0 ? a.length : k; };
const colorIdx = (id: string) => { const k = MC_COLORS.findIndex((c) => id.startsWith(c + "_")); return k < 0 ? 99 : k; };

export function orderKey(i: CatalogItem, tier: Tier): (number | string)[] {
  const theme = THEME[i.cat] ?? 13;
  if (i.cat === "Wood") {
    // towers: all logs/stems, then all wood/hyphae, then all planks (each in wood order); singles: per wood, then per shape
    const kind = /_(wood|hyphae)$/.test(i.id) ? 1 : /planks$/.test(i.id) ? 2 : 0;
    return tier === 2 ? [theme, kind, idx(MC_WOODS, i.sub), i.id] : [theme, idx(MC_WOODS, i.sub), idx(TRI_ORDER, i.tri), i.id];
  }
  if (i.cat === "Stone") return [theme, idx(STONE_SUBS, i.sub), idx(TRI_ORDER, i.tri), i.id];
  if (i.cat === "Colored") {
    const m = i.sub.match(/ (stairs|slabs|walls)$/);
    const shape = m ? idx(TRI_ORDER, m[1].charAt(0).toUpperCase() + m[1].slice(1)) : 0;
    return [theme, i.sub.replace(/ (stairs|slabs|walls)$/, ""), shape, colorIdx(i.id), i.id];
  }
  if (i.cat === "Natural") return [theme, idx(NATURAL_SUBS, i.sub), idx(TRI_ORDER, i.tri), i.id];
  return [theme, i.sub, idx(TRI_ORDER, i.tri), i.id];
}

export function compareKeys(a: (number | string)[], b: (number | string)[]): number {
  for (let k = 0; k < Math.max(a.length, b.length); k++) {
    const x = a[k], y = b[k];
    if (x === y) continue;
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
}

/** MIS chest grouping: by material (cat+sub); copper by oxidation state. */
export function misGroup(i: CatalogItem): string {
  if (i.sub === "Copper") {
    if (i.id.startsWith("waxed_")) return "Copper · waxed";
    const st = ["exposed", "weathered", "oxidized"].find((s) => i.id.startsWith(s + "_"));
    return `Copper · ${st ?? "normal"}`;
  }
  if (i.cat === "Colored") return `Colored · ${i.sub}`;
  return `${i.cat} · ${i.sub}`;
}
