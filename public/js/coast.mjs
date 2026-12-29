// Coast pieces: which one draws a land hex given its water neighborhood.
// Pure: no three.js, no DOM.
import { DIRECTIONS, neighbor } from "./hex.mjs";

/**
 * The sides (DIRECTIONS indices) through which a hex faces water.
 * `isLand(q, r)` decides what counts as land.
 */
export function waterSidesOf(isLand, q, r) {
  const sides = [];
  for (let d = 0; d < DIRECTIONS.length; d++) {
    const n = neighbor(q, r, d);
    if (!isLand(n.q, n.r)) sides.push(d);
  }
  return sides;
}

// Hex sides that are WATER in each coast piece, at rotation 0. Indices follow
// DIRECTIONS from hex.mjs (0..5). Measured by tools/classify-coasts.mjs, which
// rasterizes the top surface of the .gltf files and classifies each side by the
// height sampled just inside the edge (land at y=0, water at y=-0.2) — not
// guessed, and checked against two controls: hex_grass comes out with no water
// side and hex_water with all six.
//
// hex_coast_E IS LEFT OUT on purpose: its water is an inner cove that doesn't
// reach any edge, so it stitches nothing. The file is still in the repository,
// unused.
export const COAST_PIECES = {
  hex_coast_A: [5],
  hex_coast_B: [4, 5],
  hex_coast_C: [0, 4, 5],
  hex_coast_D: [0, 1, 4, 5],
};

// Rotating the piece by k steps of 60° shifts each side by +k (mod 6) — the
// same convention verified for the river pieces in world.mjs.
function rotate(sides, rotation) {
  return sides.map((s) => (s + rotation) % 6).sort((a, b) => a - b);
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

/**
 * True if `sides` forms a single contiguous run on the cycle of 6. The cycle
 * matters: [0, 5] is contiguous (5 and 0 are neighbors), even though it doesn't
 * look like it in numeric order.
 */
export function isContiguousRun(sides) {
  if (sides.length === 0 || sides.length > 6) return false;
  if (sides.length === 6) return true;
  const set = new Set(sides);
  if (set.size !== sides.length) return false;
  // counts how many sides of the run do NOT have their predecessor inside the
  // run: a contiguous run has exactly one beginning.
  let starts = 0;
  for (const s of set) {
    if (!set.has((s + 5) % 6)) starts++;
  }
  return starts === 1;
}

/**
 * Piece and rotation that draw a land hex whose water sides are exactly
 * `waterSides` (DIRECTIONS indices). Returns null when no piece fits —
 * including for the empty list, which is inland and not a coast case.
 */
export function pickCoastPiece(waterSides) {
  const target = [...new Set(waterSides)].sort((a, b) => a - b);
  if (target.length === 0) return null;
  for (const [tile, base] of Object.entries(COAST_PIECES)) {
    for (let rotation = 0; rotation < 6; rotation++) {
      if (sameSet(rotate(base, rotation), target)) return { tile, rotation };
    }
  }
  return null;
}

/**
 * Why this cutout cannot be drawn, in one sentence.
 * Returns null when the hex is drawable (including inland, with no water
 * neighbor at all).
 */
export function undrawableReason(waterSides) {
  const n = new Set(waterSides).size;
  if (n === 0) return null;
  if (n === DIRECTIONS.length) return "one-hex island: surrounded by water on every side";
  if (n === 5) return "one-hex spit: a single land neighbor, and there is no piece for that";
  if (!isContiguousRun(waterSides)) {
    return "one-hex isthmus: water comes in through separate sides, and there is no piece for that";
  }
  return null;
}
