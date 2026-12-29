import { CHARACTER_SCALE, CLIPS, SPARE_GEAR } from "../kaykit.mjs";

const FUR = ["#f3f1ea", "#a9a69c"];

const adventurer = (name, coldPaint) => ({
  file: `${name}.glb`, scale: CHARACTER_SCALE, drop: SPARE_GEAR[name], outfits: { cold: coldPaint },
});

export default {
  clips: CLIPS,
  characters: [
    adventurer("Knight", { "1,0": FUR }),
    adventurer("Barbarian", { "0,7": FUR }),
    adventurer("Mage", { "1,2": FUR }),
    adventurer("Rogue", { "1,1": FUR }),
  ],
};
