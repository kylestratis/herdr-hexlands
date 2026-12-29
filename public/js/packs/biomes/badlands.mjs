import { HEX_TILES, tiles } from "../kaykit.mjs";

export default {
  label: "badlands",
  sky: 0x6d5c50,
  ambient: { sky: 0xf0dcc6, ground: 0x6b5546, intensity: 1.2 },
  sun: { color: 0xffdcb0, intensity: 1.9 },
  paint: {
    hexagon: {
      "2,0": ["#c4b27c", "#7a6b48"],
      "2,1": ["#75683f", "#2b2415"],
      "0,6": ["#96683f", "#4a2f20"],
      "2,2": ["#6f6762", "#2c2726"],
      "1,2": ["#7a5a42", "#40291c"],
      "2,4": ["#7d6d57", "#4f4234"],
      "1,1": ["#55686a", "#1f2d31"],
    },
  },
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
  ],
};
