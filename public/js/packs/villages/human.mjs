import { dungeon, hexagon } from "../kaykit.mjs";

const building = (type) => hexagon(`buildings/{color}/building_${type}_{color}.gltf`, 0.8);

export default {
  label: "human",
  villagers: "humans",
  pieces: {
    building: ["castle", "barracks", "church", "market", "watermill"].map(building),
    tower: building("tower_A"),
    banner: hexagon("props/flag_{color}.gltf", 3.4),
    target: hexagon("props/target.gltf", 3),
    table: dungeon("table_long.gltf.glb", 0.45),
    chair: dungeon("chair.gltf.glb", 0.5),
  },
  // Pieces of this pack run along Z and come offset to x = −1: they are made to be
  // placed at the center of a hexagon and fall onto its edge by themselves.
  fence: {
    side: hexagon("fences/fence_wood_straight.gltf"),
    gate: hexagon("fences/fence_wood_straight_gate.gltf"),
    length: 2 / Math.sqrt(3),
    offset: 1,
  },
  // The red roofs and the red rings of the targets would compete with a blocked
  // villager.
  paint: { hexagon: { "3,1": ["#a884c4", "#4c2c6e"], "2,6": ["#c9a063", "#8a6236"] } },
};
