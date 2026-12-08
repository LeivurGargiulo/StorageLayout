import type { CatalogItem } from "../src/types";

/** Aisle/zone of an item. One aisle never mixes zones. */
export const ZONES = [
  "Piedra", "Madera y árboles", "Vidrio", "Colores", "Tierra y roca", "Plantas y coral", "Minerales",
  "Redstone", "Funcional", "Comida", "Mobs y loot", "Herramientas", "No stackeables",
] as const;
export type Zone = (typeof ZONES)[number];

/** Ignored items Lei wants stored after all (they go to the last zone, "especiales"). */
export const SPECIAL = new Set(["ominous_bottle", "wither_skeleton_skull", "suspicious_sand"]);

const OVERRIDE: Record<string, Zone> = { string: "Mobs y loot", bone_meal: "Mobs y loot", ender_pearl: "No stackeables" };

export function zoneOf(i: CatalogItem): Zone {
  if (OVERRIDE[i.id]) return OVERRIDE[i.id];
  if (i.maxStackSize < 64 || SPECIAL.has(i.id)) return "No stackeables";
  switch (i.cat) {
    case "Stone": return "Piedra";
    case "Wood": return "Madera y árboles";
    case "Glass": return "Vidrio";
    case "Colored": return i.sub === "Stained glass" || i.sub === "Stained glass panes" ? "Vidrio" : "Colores";
    case "Natural":
      if (i.sub === "Trees") return "Madera y árboles";
      if (["Plants", "Flowers", "Fungi", "Crops", "Coral"].includes(i.sub)) return "Plantas y coral";
      return "Tierra y roca";
    case "Metals & gems": return "Minerales";
    case "Redstone": return "Redstone";
    case "Functional": case "Building": return "Funcional";
    case "Food": return "Comida";
    case "Ingredients": return "Mobs y loot";
    default: return "Herramientas";
  }
}
