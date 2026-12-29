// What the packs made of KayKit files share.
//
// Every KayKit texture is a grid of 8×4 swatches, each a vertical gradient. A pack's
// `paint` recolors swatches: `[top, bottom]` by "row,column". What they cover:
//   hexagon, land   2,0 grass · 2,1 trees · 0,6 trunks · 2,2 rock
//                   1,2 earth of the hills · 2,4 beach · 1,1 water
//   hexagon, camps  0,2 and 0,3 stone · 0,5 and 0,6 wood · 2,6 paint
//                   3,0 to 3,3 the kingdoms' blue, red, yellow and green
//   dungeon         0,4 wood
//   characters      0,0 skin · 0,1 hair; the rest differs per character
// Biomes and villages paint their own copy of the hexagon texture.

/** A piece of the Medieval Hexagon Pack. */
export const hexagon = (file, scale = 1) => ({ file: `world/${file}`, scale, atlas: "hexagon" });
/** A piece of Dungeon Remastered. */
export const dungeon = (file, scale = 1) => ({ file: `world/dungeon/${file}`, scale, atlas: "dungeon" });

// The tiles the generator lays (world.mjs and coast.mjs), by the name it gives them.
// hex_coast_E is not included: its water is an inner cove, it doesn't reach any
// edge, so no neighborhood ever picks it.
export const HEX_TILES = Object.fromEntries([
  "hex_grass", "hex_water",
  "hex_coast_A", "hex_coast_B", "hex_coast_C", "hex_coast_D",
  "hex_river_A", "hex_river_B", "hex_river_C",
].map((name) => [name, hexagon(`tiles/${name}.gltf`)]));

export const tiles = (...names) => names.map((name) => hexagon(`tiles/${name}.gltf`));

// The Character Pack delivers a chibi ~2.3 tall while the Hexagon Pack is "map
// scale": a building is 1.64 tall. 0.6 makes a villager as tall as a house on
// purpose: the villagers are what the map is read for.
export const CHARACTER_SCALE = 0.6;

export const CLIPS = {
  walk: "Walking_A",
  working: {
    loop: [
      "1H_Melee_Attack_Chop",
      "1H_Melee_Attack_Slice_Diagonal",
      "1H_Melee_Attack_Slice_Horizontal",
      "1H_Melee_Attack_Stab",
    ],
  },
  idle: { enter: "Sit_Floor_Down", loop: ["Sit_Floor_Idle"], exit: "Sit_Floor_StandUp" },
  done: { enter: "Sit_Chair_Down", loop: ["Sit_Chair_Idle"], exit: "Sit_Chair_StandUp" },
  blocked: { loop: ["Cheer"] }, // both arms up: it is calling for the user
  unknown: { loop: ["Idle"] },
};

// The files carry every weapon and shield of the class at once; these are the ones
// CLIPS has no use for.
export const SPARE_GEAR = {
  Knight: ["1H_Sword_Offhand", "Badge_Shield", "Round_Shield", "Spike_Shield", "2H_Sword"],
  Barbarian: ["1H_Axe_Offhand", "2H_Axe", "Mug"],
  Mage: ["Spellbook", "Spellbook_open", "1H_Wand"],
  Rogue: ["Knife_Offhand", "1H_Crossbow", "2H_Crossbow", "Throwable"],
};
