import { HEX_TILES, tiles } from "../kaykit.mjs";

export default {
  label: "meadow",
  sky: 0x8fb6d9,
  ambient: { sky: 0xcfe5ff, ground: 0x5a7a45, intensity: 0.85 },
  sun: { color: 0xfff0d5, intensity: 1.5 },
  paint: {},
  tiles: HEX_TILES,
  rivers: 2,
  features: [
    {
      name: "mountain", field: "relief", above: 0.62, height: 2.2,
      pieces: tiles("mountain_A_grass", "mountain_B_grass", "mountain_C_grass_trees"),
    },
    {
      name: "hill", field: "relief", above: 0.42, height: 1.4,
      pieces: tiles("hills_A_trees", "hills_B", "hills_C_trees"),
    },
    {
      name: "grove", field: "growth", above: 0.85, height: 1.3,
      pieces: tiles("trees_A_medium", "trees_B_medium"),
    },
  ],
};
