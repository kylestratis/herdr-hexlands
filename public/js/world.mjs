// Turns a landscape into tiles, and workspaces into camps. Pure: no three.js, no DOM.
import { neighbor, distance, key, parseKey, DIRECTIONS } from "./hex.mjs";
import { hash, pick } from "./status.mjs";
import { pickCoastPiece, waterSidesOf } from "./coast.mjs";
import { POSTS_PER_ANCHOR } from "./slot-format.mjs";

// Hex sides touched by the water of each river piece, at rotation 0.
// Indices follow DIRECTIONS from hex.mjs (0..5). Found by inspecting the .gltf
// vertices (the water sits at a Y level distinct from the terrain) and confirmed
// visually by rendering the three pieces seen from above:
//   hex_river_A: straight, opposite sides (0 and 3)
//   hex_river_B: wide bend, sides 2 steps apart (1 and 3)
//   hex_river_C: tight bend, adjacent sides (2 and 3)
// Rotating the piece by k steps of 60° (t.rotation = k) shifts both sides by
// +k (mod 6) — see terrain.mjs, which rotates around Y by t.rotation * 60°;
// confirmed that this positive rotation takes side 0 to the position of side 1.
const RIVER_PIECES = {
  hex_river_A: [0, 3],
  hex_river_B: [1, 3],
  hex_river_C: [2, 3],
};

/**
 * The sides (DIRECTIONS indices) that the river piece `tile` connects when
 * rotated by `rotation` steps of 60°. Returns null if `tile` is not a river
 * piece.
 */
export function connectedSides(tile, rotation) {
  const pair = RIVER_PIECES[tile];
  if (!pair) return null;
  return pair.map((side) => (side + rotation) % 6);
}

/**
 * Picks the river piece and the rotation that connect the entry side to the exit
 * side of a hex. `entry` and `exit` are DIRECTIONS indices (0..5) and must be
 * different — no piece links a side to itself. Returns null if no
 * piece+rotation combination fits (shouldn't happen: the three pieces cover,
 * together, all 15 possible pairs of distinct sides).
 */
export function pickRiverPiece(entry, exit) {
  if (entry === exit) return null;
  for (const [tile, [a, b]] of Object.entries(RIVER_PIECES)) {
    for (let rotation = 0; rotation < 6; rotation++) {
      const sideA = (a + rotation) % 6;
      const sideB = (b + rotation) % 6;
      if (
        (sideA === entry && sideB === exit) ||
        (sideA === exit && sideB === entry)
      ) {
        return { tile, rotation };
      }
    }
  }
  return null;
}

/**
 * What stands on the land: { q, r, piece, rotation }, with `piece` one of those of the
 * feature. Which one lands on each hex comes from a stable hash of the key.
 *
 * Piece and turn need two independent values from the same key: without the `:turn`
 * suffix, a given mountain would always show up in the same orientation.
 */
export function placeFeatures({ features: placed }, features) {
  const pieces = new Map(features.map((f) => [f.name, f.pieces]));
  return Object.entries(placed).map(([k, name]) => ({
    ...parseKey(k),
    piece: pick(pieces.get(name), k),
    rotation: hash(`${k}:turn`) % 6,
  }));
}

// The DIRECTIONS index that goes from `from` to `to`, or null if they are not
// neighbors. This is what translates a step of the drawn path into the side
// through which water leaves one hex and enters the other.
function sideTo(from, to) {
  for (let d = 0; d < 6; d++) {
    const n = neighbor(from.q, from.r, d);
    if (n.q === to.q && n.r === to.r) return d;
  }
  return null;
}

/**
 * The tiles ({ q, r, tile, rotation }) of a landscape from landscape.mjs, by the name
 * they have in a biome pack. The sea around them is not made of tiles.
 */
export function buildTiles({ land, rivers }) {
  const map = new Map();
  const isLand = (q, r) => land.has(key(q, r));
  const put = (k, { tile, rotation }) => Object.assign(map.get(k), { tile, rotation });

  // 1. grass and beach
  for (const k of land) {
    const { q, r } = parseKey(k);
    map.set(k, { q, r, tile: "hex_grass", rotation: 0, ...pickCoastPiece(waterSidesOf(isLand, q, r)) });
  }

  // 2. rivers: the entry side of each hex comes from the previous one in the path
  // and the exit side from the next one. The two ends lie on the coast. No piece in
  // the pack is a mouth, so there a river piece replaces the beach, leading to the
  // sea as straight as it can.
  for (const river of rivers) {
    const course = river.map(parseKey);
    for (const [i, h] of course.entries()) {
      const sides = [course[i - 1], course[i + 1]].filter(Boolean).map((n) => sideTo(h, n));
      if (sides.length === 1) {
        const turn = (side) => Math.abs(3 - ((side - sides[0] + 6) % 6));
        sides.push(waterSidesOf(isLand, h.q, h.r).sort((x, y) => turn(x) - turn(y))[0]);
      }
      put(river[i], pickRiverPiece(...sides));
    }
  }

  return [...map.values()];
}

/**
 * Gives each pane a global index inside the workspace. Index `i` means slot
 * `Math.floor(i / POSTS_PER_ANCHOR)`, post `i % POSTS_PER_ANCHOR`.
 *
 * The index is STICKY: whoever already had one keeps it. That is what makes a new
 * colleague (or one leaving) not push everyone else out of their chair — the
 * adventurer always trains at the same target and always sits on the same chair
 * for as long as it exists.
 *
 * The exception is shrinking to the point of leaving an empty slot: then the
 * indices are recompacted, preserving relative order, so the extra slot can be
 * torn down. Moving once, when the slot disappears, is better than keeping a
 * whole camp standing for a single adventurer.
 */
export function distributePanes(panes, previous) {
  const needed = Math.max(1, Math.ceil(panes.length / POSTS_PER_ANCHOR));
  const limit = needed * POSTS_PER_ANCHOR;

  const next = new Map();
  const taken = new Set();

  // 1. whoever already had an index and still fits in the needed slots keeps it
  for (const p of panes) {
    const before = previous.get(p.pane_id);
    if (before === undefined || before >= limit || taken.has(before)) continue;
    next.set(p.pane_id, before);
    taken.add(before);
  }

  // 2. whoever is left takes the lowest free index, in the order they arrived —
  // which is the stable order slotsOfWorkspace built (tab, then pane within the tab)
  let free = 0;
  for (const p of panes) {
    if (next.has(p.pane_id)) continue;
    while (taken.has(free)) free++;
    next.set(p.pane_id, free);
    taken.add(free);
  }

  return next;
}

/**
 * The slots of a workspace: one every POSTS_PER_ANCHOR panes, always at least
 * one (a workspace with no panes at all is a camp standing empty).
 *
 * `panes` already comes flattened in stable order — tab number, then the order of
 * the pane within it. Flattening is the caller's job (main.mjs), because only it
 * knows the tree of Herdr's state.
 */
export function slotsOfWorkspace(workspaceId, panes, previous) {
  const indices = distributePanes(panes, previous);
  const highest = panes.length ? Math.max(...indices.values()) : 0;
  const howMany = Math.floor(highest / POSTS_PER_ANCHOR) + 1;

  const slots = [];
  for (let order = 0; order < howMany; order++) {
    slots.push({
      slot_id: `${workspaceId}#${order}`,
      workspace_id: workspaceId,
      order,
      panes: [],
    });
  }
  for (const p of panes) {
    const i = indices.get(p.pane_id);
    slots[Math.floor(i / POSTS_PER_ANCHOR)].panes.push({
      pane: p,
      post: i % POSTS_PER_ANCHOR,
    });
  }
  return slots;
}

/**
 * Gives each camp a site, preserving whoever already has one. A new camp prefers the
 * free site closest to its siblings (same `group`); with no siblings on the map, the
 * first free one of the sequence, which is the closest to the middle of the land.
 *
 * `items` is [{ id, group }], `previous` and the result are Map<id, index into
 * `sites`>. Only the first `items.length` sites are given out, so the land stays as
 * small as the number of camps allows.
 */
export function assignSlots(items, previous, sites) {
  const next = new Map();
  const taken = new Set();

  // 1. whoever already had a site keeps it
  for (const t of items) {
    const before = previous.get(t.id);
    if (before === undefined || taken.has(before)) continue;
    next.set(t.id, before);
    taken.add(before);
  }

  // 2. the new ones choose, in stable id order
  const pending = items
    .filter((t) => !next.has(t.id))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  for (const t of pending) {
    const siblings = items
      .filter((o) => o.group === t.group && next.has(o.id))
      .map((o) => sites[next.get(o.id)]);

    let best = null;
    let bestDistance = Infinity;
    for (let i = 0; i < items.length; i++) {
      if (taken.has(i)) continue;
      const d = siblings.length ? Math.min(...siblings.map((s) => distance(s, sites[i]))) : 0;
      if (d >= bestDistance) continue;
      bestDistance = d;
      best = i;
    }
    next.set(t.id, best);
    taken.add(best);
  }

  return next;
}
