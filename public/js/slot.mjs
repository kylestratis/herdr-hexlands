// The drawing of a slot: the camp pieces and the villagers' posts. region.mjs
// assembles what is written here; the rules it must satisfy live in
// slot-format.mjs and run under node --test.
//
// The drawing is FIXED IN THE WORLD and made for the point of view the camera is
// born with (INITIAL_VIEW_ANGLE). Positions are therefore written as the viewer
// sees them: `right`, and `back` (away from the viewer). From front to back, one
// row per activity: blocked, working, idle, done.
//
// Post i of every row belongs to the same villager, so the posts are drawn in four
// columns: two villagers of one camp never stand in the same column, whatever
// their states, and their markers do not cover each other.
import { INITIAL_VIEW_ANGLE } from "./slot-format.mjs";
import { fromView } from "./view.mjs";

const at = (right, back) => fromView(right, back, INITIAL_VIEW_ANGLE);

// `rotation.y` that makes a model, which looks along its own +Z, look that way.
function facing(right, back) {
  const { x, z } = at(right, back);
  return Math.atan2(x, z);
}
const TO_VIEWER = facing(0, -1);
const TO_RIGHT = facing(1, 0);
const TO_LEFT = facing(-1, 0);

// Circumradius of the fence hexagon.
export const FENCE_RADIUS = 2.99;

// Hex side of the little gate: north, on the viewer's left. Villagers whose state
// herdr does not know wait outside it.
export const GATE_SIDE = 4;

const FIRE = at(0, 0.05);
const TABLE = at(0, 1.5);
const TARGETS = [at(-1.5, -0.95), at(1.5, -0.95)];

// `model` is what stands there; which file draws it is up to the village pack. `hx`/`hz`
// is the room it has: region.mjs shrinks a model that reaches farther.
export const PIECES = [
  // Outside the fence and leaning on it. The castle is the largest building type.
  { model: "building", x: 0, z: 3.3794, turn: Math.PI / 2, hx: 0.7903, hz: 0.9025, perimeter: true },
  { model: "tower", x: -2.6443, z: 1.5267, turn: Math.atan2(2.6443, -1.5267), hx: 0.398, hz: 0.464, perimeter: true },
  { model: "banner", ...at(1.95, 0.6), turn: TO_VIEWER, hx: 0.1, hz: 0.83 },
  { model: "target", ...TARGETS[0], turn: TO_VIEWER, hx: 0.36, hz: 0.3 },
  { model: "target", ...TARGETS[1], turn: TO_VIEWER, hx: 0.36, hz: 0.3 },
  { model: "campfire", ...FIRE, turn: 0, scale: 0.42, hx: 0.28, hz: 0.28 },
  { model: "table", ...TABLE, turn: TO_RIGHT, hx: 0.45, hz: 0.9 },
  { model: "chair", ...at(-1.3, 1.5), turn: TO_RIGHT, hx: 0.19, hz: 0.19, usable: true },
  { model: "chair", ...at(-0.45, 2.17), turn: TO_VIEWER, hx: 0.19, hz: 0.19, usable: true },
  { model: "chair", ...at(0.45, 2.17), turn: TO_VIEWER, hx: 0.19, hz: 0.19, usable: true },
  { model: "chair", ...at(1.3, 1.5), turn: TO_LEFT, hx: 0.19, hz: 0.19, usable: true },
];

export const POSTS = {
  // Blocked: the front row, looking at the viewer.
  alarm: [-1.45, -0.45, 0.45, 1.45].map((right) => ({ ...at(right, -1.95), turn: TO_VIEWER })),
  // Working: one on each side of each target, in profile.
  training: [
    { ...at(-2.15, -0.95), turn: TO_RIGHT },
    { ...at(-0.6, -0.95), turn: TO_LEFT },
    { ...at(0.6, -0.95), turn: TO_RIGHT },
    { ...at(2.15, -0.95), turn: TO_LEFT },
  ],
  // Idle: around the fire.
  campfire: [
    { ...at(-1.45, 0.2), turn: TO_RIGHT },
    { ...at(-0.4, 0.6), turn: facing(0.4, -0.55) },
    { ...at(0.4, -0.5), turn: facing(-0.4, 0.55) },
    { ...at(1.45, 0.2), turn: TO_LEFT },
  ],
  // Done: on the four chairs.
  table: [
    { ...at(-1.3, 1.5), turn: TO_RIGHT },
    { ...at(-0.45, 2.17), turn: TO_VIEWER },
    { ...at(0.45, 2.17), turn: TO_VIEWER },
    { ...at(1.3, 1.5), turn: TO_LEFT },
  ],
  // Unknown: outside the gate, looking in.
  gate: [1.5, 0.5, -0.5, -1.5].map((x) => ({ x, z: -3.4, turn: 0, outside: true })),
};
