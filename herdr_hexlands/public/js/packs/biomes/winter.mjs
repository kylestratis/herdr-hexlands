import { HEX_TILES, tiles } from "../kaykit.mjs";

export default {
  label: "winter forest",
  climate: "cold",
  sky: 0xc9d8e4,
  ambient: { sky: 0xe4eefa, ground: 0x9fb0c2, intensity: 1.1 },
  sun: { color: 0xfff4e6, intensity: 1.6 },
  paint: {
    hexagon: {
      "2,0": ["#ffffff", "#b4c8d8"],
      "2,1": ["#e8f1f2", "#3d6a66"],
      "2,2": ["#a3b0bd", "#4d5966"],
      "1,2": ["#8f8a88", "#565256"],
      "2,4": ["#d5dee4", "#98aab8"],
      "1,1": ["#a9d3e4", "#4d87a6"],
    },
  },
  tiles: HEX_TILES,
  rivers: 2,
  features: [
    {
      name: "mountain", field: "relief", above: 0.8, height: 2.2,
      pieces: tiles("mountain_A_grass", "mountain_B_grass", "mountain_C_grass_trees"),
    },
    {
      name: "forest", field: "growth", above: 0.45, height: 1.3,
      pieces: tiles("trees_A_large", "trees_B_large", "trees_A_medium", "trees_B_medium"),
    },
    {
      name: "hill", field: "relief", above: 0.5, height: 1.4,
      pieces: tiles("hills_A_trees", "hills_C_trees"),
    },
  ],
};
