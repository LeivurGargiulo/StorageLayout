import { mc, type ExportCell } from "./cells";

/** Subset of the Nucleation SchematicWrapper API we use. */
export interface SchematicLike {
  setName(name: string): void;
  setAuthor(author: string): void;
  setDescription(description: string): void;
  set_block_from_string(x: number, y: number, z: number, block: string): void;
  addBlockEntity(id: string, x: number, y: number, z: number, nbt: unknown): void;
  addItemFrameEntity(itemId: string, sx: number, sy: number, sz: number, facing: number, rotation: number, fixed: boolean): void;
  to_litematic(): Uint8Array;
}

function blockId(blockState: string): string {
  const end = blockState.indexOf("[");
  return mc(end >= 0 ? blockState.slice(0, end) : blockState);
}

/** Writes cells into a schematic (shared by the worker and tests). Block/NBT calls mirror the original tool's exporter. */
export function writeCells(s: SchematicLike, name: string, description: string, cells: ExportCell[]): Uint8Array {
  s.setName(name.trim() || "Untitled Layout");
  s.setAuthor("StorageLayout");
  s.setDescription(description);
  s.set_block_from_string(0, 0, 0, "minecraft:diamond_block");
  s.set_block_from_string(0, 1, 0, "minecraft:torch");
  for (const c of cells) {
    if (c.type === "container") {
      const y = c.y ?? 0;
      s.set_block_from_string(c.x, y, c.z, c.blockState);
      s.addBlockEntity(blockId(c.blockState), c.x, y, c.z, {
        Items: c.items.map((i) => ({ id: mc(i.itemId), Count: i.count, Slot: i.slot })),
      });
    } else {
      if ((c.face ?? 1) === 1) {
        s.set_block_from_string(c.x, c.y, c.z, "minecraft:light_gray_stained_glass");
        s.addItemFrameEntity(mc(c.itemId), c.x, c.y + 1, c.z, 1, 0, true);
      } else {
        // wall frame: a glass block behind it (where the chest would be) and the frame in front, facing outward
        const f = c.face!;
        const [gx, gz] = f === 3 ? [c.x, c.z - 1] : f === 2 ? [c.x, c.z + 1] : f === 5 ? [c.x - 1, c.z] : [c.x + 1, c.z];
        s.set_block_from_string(gx, c.y, gz, "minecraft:light_gray_stained_glass");
        s.addItemFrameEntity(mc(c.itemId), c.x, c.y, c.z, c.face!, 0, true);
      }
    }
  }
  return s.to_litematic();
}
