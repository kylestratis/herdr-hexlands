// Every look the map can take. A new pack is a file next to its siblings and a line
// here; README.md explains what goes in it. Pure data: no three.js, no DOM.
import meadow from "./biomes/meadow.mjs";
import winter from "./biomes/winter.mjs";
import desert from "./biomes/desert.mjs";
import badlands from "./biomes/badlands.mjs";
import human from "./villages/human.mjs";
import orc from "./villages/orc.mjs";
import humans from "./villagers/humans.mjs";
import orcs from "./villagers/orcs.mjs";

export const BIOMES = { meadow, winter, desert, badlands };
export const VILLAGES = { human, orc };
export const VILLAGERS = { humans, orcs }; // chosen by a village, not by the user
