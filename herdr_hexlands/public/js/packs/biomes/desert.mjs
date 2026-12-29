import { HEX_TILES, tiles } from "../kaykit.mjs";

// Each plant is [x, z, height, turn] on its hex.
const cacti = (...plants) => ({ build: "cactus", atlas: "hexagon", plants });

export default {
  label: "desert",
  sky: 0x9fcbe0,
  ambient: { sky: 0xfff1d8, ground: 0xb08d5c, intensity: 0.95 },
  sun: { color: 0xffedc8, intensity: 1.9 },
  paint: {
    hexagon: {
      "2,0": ["#ecd49c", "#bd9658"],
      "2,1": ["#8fae5e", "#4a6b38"],
      "2,2": ["#c99a6b", "#7d5638"],
      "1,2": ["#b98a58", "#86603a"],
      "2,4": ["#f2e2b6", "#cdb27c"],
      "1,1": ["#63c2bd", "#2b7f8d"],
    },
  },
  tiles: HEX_TILES,
  rivers: 1,
  features: [
    {
      name: "mesa", field: "relief", above: 0.88, height: 2.2,
      pieces: tiles("mountain_A_grass", "mountain_B_grass", "mountain_C_grass"),
    },
    {
      name: "rocks", field: "relief", above: 0.72, height: 1.4,
      pieces: tiles("hills_A", "hills_B", "hills_C"),
    },
    {
      name: "cacti", field: "growth", above: 0.88, height: 1.1,
      pieces: [
        cacti([-0.2, 0.1, 0.95, 0.4], [0.45, -0.35, 0.55, 2]),
        cacti([0.15, -0.2, 0.8, 1.2]),
        cacti([-0.45, -0.3, 0.6, 0], [0.35, 0.3, 0.9, 2.6], [0.1, -0.5, 0.45, 1]),
      ],
    },
    {
      name: "dunes", field: "relief", above: 0.45, height: 0.4,
      pieces: [
        { build: "dunes", atlas: "hexagon", ridges: [[-0.1, 0.3, 0.7, 0.26], [0.2, -0.45, 0.5, 0.18]] },
        { build: "dunes", atlas: "hexagon", ridges: [[0, 0, 0.85, 0.32]] },
      ],
    },
  ],
};
