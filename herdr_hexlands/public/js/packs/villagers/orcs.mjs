// The Adventurers with green skin, ears and tusks, and no helmet over them.
import { CHARACTER_SCALE, CLIPS, SPARE_GEAR } from "../kaykit.mjs";

const SKIN = ["#a9cf6c", "#648f3d"];
const SCALP = ["#86ab50", "#4f7331"]; // where a human has hair: orcs are bald
const IRON = ["#948c87", "#46403d"];
const LEATHER = ["#96683f", "#4a2f20"];
const HIDE = ["#c2a477", "#6f573b"];
const BONE = ["#f0e8d2", "#c4b48e"];

const orc = (name, paint, helmet = []) => ({
  file: `${name}.glb`,
  scale: CHARACTER_SCALE,
  drop: [...SPARE_GEAR[name], ...helmet],
  attach: [{ build: "orcFace", bone: "head" }],
  paint: { "0,0": SKIN, "0,1": SCALP, "2,0": BONE, ...paint },
});

export default {
  clips: CLIPS,
  characters: [
    orc("Knight", { "0,3": IRON, "1,0": LEATHER, "1,1": HIDE }, ["Knight_Helmet"]),
    orc("Barbarian", { "2,7": SKIN, "0,6": LEATHER, "1,0": HIDE, "1,1": HIDE }),
    orc("Mage", { "2,7": SKIN, "1,0": HIDE, "1,1": LEATHER, "1,2": LEATHER }, ["Mage_Hat"]),
    orc("Rogue", { "1,0": LEATHER, "1,1": HIDE, "2,5": SKIN }),
  ],
};
