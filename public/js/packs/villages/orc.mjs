import human from "./human.mjs";
import { hexagon } from "../kaykit.mjs";

const LEATHER = ["#96683f", "#4a2f20"];

export default {
  ...human,
  label: "orc",
  villagers: "orcs",
  pieces: {
    ...human.pieces,
    building: ["castle", "barracks"].map(
      (type) => hexagon(`buildings/{color}/building_${type}_{color}.gltf`, 0.8),
    ),
  },
  fence: { build: "palisade", atlas: "hexagon" },
  paint: {
    hexagon: {
      "0,2": ["#948c87", "#46403d"],
      "0,3": ["#3a3230", "#171312"],
      "0,5": ["#c2a477", "#6f573b"],
      "0,6": LEATHER,
      "2,6": ["#f0e8d2", "#c4b48e"],
      "3,0": ["#5b7f93", "#1f3340"],
      "3,1": ["#8a6a94", "#3c2446"],
      "3,2": ["#c79a4a", "#6b4517"],
      "3,3": ["#6f8a5c", "#2c3d24"],
    },
    dungeon: { "0,4": LEATHER },
  },
};
