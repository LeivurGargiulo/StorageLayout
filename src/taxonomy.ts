import type { CatalogItem } from "./types";

export interface Taxon { cat: string; sub: string; tri: string }

const title = (s: string) => s.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

const COLORS = ["light_blue", "light_gray", "white", "orange", "magenta", "yellow", "lime", "pink", "gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];
const WOODS = ["poplar", "pale_oak", "dark_oak", "mangrove", "acacia", "spruce", "jungle", "cherry", "crimson", "warped", "birch", "oak", "bamboo"];

/** Ordered: first match wins. [regex on id, tri label] */
const SHAPES: [RegExp, string][] = [
  [/_stairs$/, "Stairs"], [/_slab$/, "Slabs"], [/_wall$/, "Walls"], [/_fence_gate$/, "Fence gates"], [/_fence$/, "Fences"],
  [/_trapdoor$/, "Trapdoors"], [/_door$/, "Doors"], [/_button$/, "Buttons"], [/_pressure_plate$/, "Pressure plates"],
  [/_shelf$/, "Shelves"], [/golem_statue$/, "Statues"], [/lightning_rod$/, "Lightning rods"], [/_hanging_sign$/, "Hanging signs"], [/_sign$/, "Signs"], [/_chest_boat$/, "Boats"], [/_boat$/, "Boats"], [/_raft$/, "Boats"], [/_chest_raft$/, "Boats"],
  [/^stripped_.*_(log|wood|stem|hyphae)$/, "Stripped logs"], [/_(log|stem|wood|hyphae)$/, "Logs"], [/_planks$/, "Planks"],
  [/_leaves$/, "Leaves"], [/_sapling$|_propagule$/, "Saplings"],
  [/^chiseled_/, "Chiseled"], [/^polished_/, "Polished"], [/^cracked_/, "Cracked"], [/^smooth_/, "Smooth"], [/^cut_/, "Cut"],
  [/^mossy_/, "Mossy"],
];

function shape(id: string): string | null {
  for (const [re, label] of SHAPES) if (re.test(id)) return label;
  return null;
}

const STONES: [RegExp, string][] = [
  [/deepslate/, "Deepslate"], [/blackstone/, "Blackstone"], [/tuff/, "Tuff"], [/andesite/, "Andesite"], [/diorite/, "Diorite"], [/granite/, "Granite"],
  [/prismarine/, "Prismarine"], [/purpur/, "Purpur"], [/quartz/, "Quartz"], [/red_sandstone/, "Red sandstone"], [/sandstone/, "Sandstone"],
  [/mud_brick|^mud$|packed_mud/, "Mud bricks"], [/cinnabar/, "Cinnabar"], [/sulfur/, "Sulfur"], [/resin/, "Resin"], [/nether_brick|nether_bricks/, "Nether bricks"], [/end_stone/, "End stone"],
  [/basalt/, "Basalt"], [/calcite|dripstone/, "Calcite & dripstone"], [/mossy_cobblestone|cobblestone/, "Cobblestone"],
  [/stone_brick|stone$|^stone_|^smooth_stone|^stone$/, "Stone"], [/^bricks?$|^brick_/, "Bricks"], [/obsidian/, "Obsidian"], [/sculk/, "Sculk"],
];

const COLORED: [RegExp, string][] = [
  [/concrete_powder$/, "Concrete powder"], [/concrete(_slab|_stairs|_wall)?$/, "Concrete"], [/glazed_terracotta$/, "Glazed terracotta"], [/terracotta(_slab|_stairs|_wall)?$/, "Terracotta"],
  [/_wool(_slab|_stairs)?$/, "Wool"], [/_cushion$/, "Cushions"], [/_carpet$/, "Carpet"], [/stained_glass_pane$/, "Stained glass panes"], [/stained_glass$/, "Stained glass"],
  [/_bed$/, "Beds"], [/_banner$/, "Banners"], [/shulker_box$/, "Shulker boxes"], [/_candle$/, "Candles"], [/_dye$/, "Dyes"], [/_bundle$/, "Bundles"],
  [/_harness$/, "Harnesses"], [/_candle_cake$/, "Candles"],
];

const METALS: [RegExp, string][] = [
  [/copper/, "Copper"], [/iron/, "Iron"], [/gold/, "Gold"], [/netherite|ancient_debris/, "Netherite"], [/diamond/, "Diamond"], [/emerald/, "Emerald"],
  [/lapis/, "Lapis"], [/redstone/, "Redstone"], [/coal/, "Coal"], [/amethyst/, "Amethyst"],
];

const NATURAL: [RegExp, string][] = [
  [/_ore$|raw_|^ancient_debris/, "Ores"], [/^(dirt|coarse_dirt|rooted_dirt|grass_block|podzol|mycelium|farmland|dirt_path|mud|clay|moss_block|muddy_mangrove_roots|pale_moss_block|paleoak_moss)/, "Soil"],
  [/sand$|gravel|suspicious/, "Sand & gravel"], [/ice|snow|powder_snow/, "Ice & snow"],
  [/coral/, "Coral"], [/mushroom|fungus|shroomlight|nylium|roots|wart/, "Fungi"],
  [/flower|tulip|orchid|allium|azure|bluet|daisy|poppy|dandelion|cornflower|lily|rose|peony|lilac|sunflower|torchflower|pitcher|eyeblossom|wildflowers|petals/, "Flowers"],
  [/grass|fern|vine|bush|dead_|cactus|bamboo|kelp|seagrass|sugar_cane|azalea|moss|dripleaf|tall|sprouts|lichen|cattail|leaf_litter|hanging_roots|spore/, "Plants"],
  [/seeds|wheat|beetroot|carrot|potato|melon|pumpkin|cocoa|nether_wart/, "Crops"],
  [/egg|sponge|bee|honey|turtle|frogspawn|sniffer|nest|spawner/, "Creatures"],
  [/stone|netherrack|bedrock|end_|obsidian|magma|glowstone|soul_|basalt|tuff|calcite|dripstone|blackstone|deepslate/, "Rock"],
];

export function classify(id: string, tab: string, registration?: string): Taxon {
  const sh = shape(id);
  const isItem = registration !== undefined && registration !== "block";

  // Wood family
  for (const w of WOODS) {
    if (id.startsWith(w + "_") || id.startsWith("stripped_" + w + "_")) {
      if (/_(leaves|sapling|propagule)$/.test(id)) return { cat: "Natural", sub: "Trees", tri: sh ?? "Other" };
      if (tab === "functional_blocks" && !/sign|door|fence|button|plate|boat|raft|shelf/.test(id)) break;
      return { cat: "Wood", sub: title(w), tri: sh ?? (isItem ? "Items" : "Other") };
    }
  }
  if (/^(stripped_)?bamboo_(block|mosaic)/.test(id) || id === "bamboo_planks") return { cat: "Wood", sub: "Bamboo", tri: sh ?? "Other" };

  // Colored
  for (const [re, label] of COLORED) {
    if (re.test(id)) {
      const color = COLORS.find((c) => id.startsWith(c + "_"));
      const part = sh && /Stairs|Slabs|Walls/.test(sh) ? ` ${sh.toLowerCase()}` : "";
      return { cat: "Colored", sub: label + part, tri: color ? title(color) : "Plain" };
    }
  }
  if (/^(terracotta|shulker_box)$/.test(id)) return { cat: "Colored", sub: id === "terracotta" ? "Terracotta" : "Shulker boxes", tri: "Plain" };

  // Stone family (only building-ish blocks)
  if (tab === "building_blocks" || tab === "natural_blocks") {
    for (const [re, label] of STONES) {
      if (re.test(id) && !/_ore$|^raw_/.test(id)) return { cat: "Stone", sub: label, tri: sh ?? "Blocks" };
    }
  }
  if (/glass/.test(id)) return { cat: "Glass", sub: /pane/.test(id) ? "Panes" : "Blocks", tri: "Clear" };

  // Metals & gems
  if (tab === "building_blocks" || tab === "redstone_blocks" || tab === "tools_and_utilities" || tab === "natural_blocks" || tab === "ingredients") {
    for (const [re, label] of METALS) {
      if (re.test(id)) {
        const t = /_ore$/.test(id) ? "Ores" : /^raw_/.test(id) ? "Raw" : /_block$|^block_/.test(id) ? "Blocks" : sh ?? (/_(ingot|nugget|shard|scrap|crystals?|dust)$|^(diamond|emerald|lapis_lazuli|redstone|coal|charcoal|quartz|amethyst_shard|echo_shard)$/.test(id) ? "Materials" : isItem ? "Items" : "Blocks");
        if (/_(pickaxe|axe|sword|shovel|hoe|helmet|chestplate|leggings|boots|horse_armor|nautilus_armor)$/.test(id)) break;
        return { cat: "Metals & gems", sub: label, tri: t };
      }
    }
  }

  switch (tab) {
    case "natural_blocks": {
      for (const [re, label] of NATURAL) if (re.test(id)) return { cat: "Natural", sub: label, tri: sh ?? "Blocks" };
      return { cat: "Natural", sub: "Other", tri: sh ?? "Blocks" };
    }
    case "building_blocks": {
      for (const [re, label] of NATURAL) if (re.test(id)) return { cat: "Natural", sub: label, tri: sh ?? "Blocks" };
      return { cat: "Building", sub: "Other", tri: sh ?? "Blocks" };
    }
    case "colored_blocks": return { cat: "Colored", sub: "Other", tri: sh ?? "Blocks" };
    case "functional_blocks": return { cat: "Functional", sub: functionalSub(id), tri: sh ?? "Blocks" };
    case "redstone_blocks": return { cat: "Redstone", sub: redstoneSub(id), tri: sh ?? "Blocks" };
    case "tools_and_utilities": return { cat: "Tools", sub: toolSub(id), tri: toolMaterial(id) };
    case "combat": return { cat: "Combat", sub: combatSub(id), tri: toolMaterial(id) };
    case "food_and_drinks": return { cat: "Food", sub: foodSub(id), tri: "Items" };
    case "ingredients": return { cat: "Ingredients", sub: ingredientSub(id), tri: "Items" };
    case "op_blocks": return { cat: "Functional", sub: "Operator", tri: "Blocks" };
  }
  for (const [re, label] of NATURAL) if (re.test(id)) return { cat: "Natural", sub: label, tri: sh ?? "Blocks" };
  return { cat: "Other", sub: "Other", tri: sh ?? "Items" };
}

const toolMaterial = (id: string) => {
  const m = id.match(/^(wooden|stone|iron|golden|diamond|netherite|copper|leather|chainmail|turtle)_/);
  return m ? title(m[1]) : "Other";
};
function toolSub(id: string) {
  if (/_pickaxe$/.test(id)) return "Pickaxes"; if (/_axe$/.test(id)) return "Axes"; if (/_shovel$/.test(id)) return "Shovels"; if (/_hoe$/.test(id)) return "Hoes";
  if (/bucket/.test(id)) return "Buckets"; if (/minecart|rail/.test(id)) return "Transport"; if (/boat|raft/.test(id)) return "Boats";
  if (/compass|clock|map|spyglass|lead|name_tag|saddle|brush|shears|flint|fishing|carrot_on|warped_fungus_on|elytra|totem|bundle/.test(id)) return "Utility";
  return "Other";
}
function combatSub(id: string) {
  if (/sword$/.test(id)) return "Swords"; if (/axe$/.test(id)) return "Axes"; if (/bow$|arrow|crossbow/.test(id)) return "Ranged"; if (/trident|mace|spear/.test(id)) return "Melee";
  if (/helmet|chestplate|leggings|boots|armor|shield|saddle/.test(id)) return "Armor"; return "Other";
}
function foodSub(id: string) {
  if (/potion|bottle|milk|honey_bottle|stew|soup/.test(id)) return "Drinks & stews"; if (/apple|berries|melon|carrot|potato|beetroot|kelp|chorus/.test(id)) return "Plant food";
  if (/beef|pork|mutton|chicken|rabbit|cod|salmon|fish|rotten/.test(id)) return "Meat & fish"; if (/cake|cookie|pie|bread|pumpkin/.test(id)) return "Baked"; return "Other";
}
function ingredientSub(id: string) {
  if (/_ingot$|nugget|scrap|diamond|emerald|lapis|quartz|coal|charcoal|amethyst|netherite|copper|iron|gold|redstone/.test(id)) return "Minerals";
  if (/_dye$|ink_sac|bone_meal/.test(id)) return "Dyes"; if (/pottery|sherd/.test(id)) return "Pottery";
  if (/template/.test(id)) return "Smithing templates"; if (/banner_pattern/.test(id)) return "Banner patterns";
  if (/string|feather|leather|paper|book|stick|slime|gunpowder|blaze|ghast|ender|nautilus|shell|scute|phantom|prismarine|rabbit|spider|fermented|sugar|egg|honeycomb|glow_ink|echo|breeze|wind|heavy_core/.test(id)) return "Mob drops & crafting";
  return "Other";
}
function functionalSub(id: string) {
  if (/torch|lantern|campfire|candle|glowstone|sea_pickle|froglight|shroomlight|redstone_lamp|jack_o/.test(id)) return "Lighting";
  if (/bed$|banner|sign|head|skull|painting|frame|pot$|flower_pot|armor_stand|bookshelf|carpet/.test(id)) return "Decoration";
  if (/chest|barrel|shulker|ender_chest|hopper|dispenser|dropper|crafter/.test(id)) return "Storage";
  if (/table|furnace|smoker|blast|anvil|grindstone|loom|stonecutter|cartography|smithing|enchanting|brewing|cauldron|composter|lectern|jukebox|beacon|conduit|respawn|lodestone|bell/.test(id)) return "Workstations";
  if (/ladder|scaffolding|chain|bars|web|vine|rail/.test(id)) return "Utility blocks";
  return "Other";
}
function redstoneSub(id: string) {
  if (/rail/.test(id)) return "Rails"; if (/piston|slime|honey|observer|dispenser|dropper|hopper|crafter|tnt|target|sculk_sensor|daylight|lightning/.test(id)) return "Mechanisms";
  if (/button|lever|plate|tripwire|repeater|comparator|redstone/.test(id)) return "Components"; if (/door|trapdoor|fence_gate|note_block|bell/.test(id)) return "Doors & gates";
  return "Other";
}

export function withTaxon(item: Omit<CatalogItem, "cat" | "sub" | "tri">): CatalogItem {
  return { ...item, ...classify(item.id, item.tab, item.registration) };
}

export const CAT_ORDER = ["Natural", "Stone", "Wood", "Colored", "Glass", "Metals & gems", "Building", "Functional", "Redstone", "Tools", "Combat", "Food", "Ingredients", "Other"];

const catRank = (c: string) => {
  const i = CAT_ORDER.indexOf(c);
  return i < 0 ? CAT_ORDER.length : i;
};
const named = (a: string, b: string) => (a === "Other" ? 1 : b === "Other" ? -1 : a < b ? -1 : a > b ? 1 : 0);

export function compareTaxon(a: CatalogItem, b: CatalogItem): number {
  return catRank(a.cat) - catRank(b.cat) || named(a.sub, b.sub) || named(a.tri, b.tri) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export interface TaxFilter { cat?: string; sub?: string; tri?: string }

export const matchesTax = (i: CatalogItem, f: TaxFilter) =>
  (!f.cat || i.cat === f.cat) && (!f.sub || i.sub === f.sub) && (!f.tri || i.tri === f.tri);

/** Distinct values with counts at the next level below the given filter, in display order. */
export function taxOptions(items: CatalogItem[], f: TaxFilter, level: "cat" | "sub" | "tri"): [string, number][] {
  const m = new Map<string, number>();
  for (const i of items) {
    if (level !== "cat" && f.cat && i.cat !== f.cat) continue;
    if (level === "tri" && f.sub && i.sub !== f.sub) continue;
    m.set(i[level], (m.get(i[level]) ?? 0) + 1);
  }
  return [...m.entries()].sort(([a], [b]) => (level === "cat" ? catRank(a) - catRank(b) : named(a, b)));
}
