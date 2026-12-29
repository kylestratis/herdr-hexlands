// The rules a slot layout (slot.mjs) has to satisfy, and what is derived from it.
// Pure: no three.js, no DOM, so node --test covers it.

// Everything a slot draws has to fit within this radius from its center. Slots
// are at least 5 hexes apart; the closest such pair does not sit on a grid axis,
// so its centers are √76 apart and each slot gets half of that, √19.
export const MAX_RADIUS = Math.sqrt(19);

// Radius of a villager on the ground (a KayKit character of native radius 0.25, at
// CHARACTER_SCALE = 0.6). Two posts need a diameter between them so
// two characters don't interpenetrate.
export const CHARACTER_RADIUS = 0.15;

// How many adventurers a slot holds. Whoever needs it to slice panes into slots
// (world.mjs) imports it from here, so the 4 has a single owner.
export const POSTS_PER_ANCHOR = 4;

// The anchors routine.mjs knows how to ask for.
export const ANCHOR_NAMES = ["alarm", "training", "campfire", "table", "gate"];

// At which 90° step the camera is BORN. It lives here, and not in camera.mjs,
// because it is not a camera setting: the slot's drawing is fixed in the world and
// assumes this point of view — building at the back, blocked villagers in front.
// Changing one without the other puts the building between the viewer and the
// villagers.
export const INITIAL_CAMERA_QUARTER = 2;
export const INITIAL_VIEW_ANGLE = (INITIAL_CAMERA_QUARTER * Math.PI) / 2;

// How far a post may be from the center of a `usable` piece and still count as
// "sitting on it".
const SEAT_TOLERANCE = CHARACTER_RADIUS;

// The building and the tower lean on the fence on purpose, and the coordinates are
// rounded to four decimals: without this slack, rounding alone would decide.
const LEAN_TOLERANCE = 1e-3;

// How far a perimeter piece may sit from the fence and still lean on it: narrower
// than a character, so nobody walks between the two.
const MAX_LEAN_GAP = 2 * CHARACTER_RADIUS;

// The bearing of the middle of side `side` of the hexagon, which is also that
// side's normal: 0 = southeast, 1 = south, 2 = southwest, 3 = northwest,
// 4 = north, 5 = northeast.
export function sideAngle(side) {
  return (side * Math.PI) / 3 + Math.PI / 6;
}

// The distance from the center to the middle of a side, against `radius`, which is
// the distance to a vertex.
export function fenceInradius(radius) {
  return radius * Math.cos(Math.PI / 6);
}

function sideNormal(side) {
  const a = sideAngle(side);
  return { x: Math.cos(a), z: Math.sin(a) };
}

// A regular hexagon is the intersection of three bands, one per pair of opposite
// sides, so three normals and an absolute value cover the six sides.
const FENCE_NORMALS = [0, 1, 2].map(sideNormal);

// World vector (x, z) in the axes of a piece turned `turn` around Y.
function toPiece(x, z, turn) {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return { x: x * c - z * s, z: x * s + z * c };
}

// Half the width of a piece's footprint along the direction `n`.
function halfWidthAlong(piece, n) {
  const local = toPiece(n.x, n.z, piece.turn);
  return piece.hx * Math.abs(local.x) + piece.hz * Math.abs(local.z);
}

/**
 * Everything wrong with this layout, one sentence per problem. An empty list means
 * a valid layout.
 *
 * `layout` is { pieces, posts, fenceRadius, gateSide }:
 *   pieces: [{ model, x, z, turn, hx, hz, usable?, perimeter? }]
 *           `hx`/`hz` are how far the piece reaches from its own origin along its
 *           own X and Z axes, before `turn`.
 *           `usable` marks a seat: the post drawn on it is not a collision.
 *           `perimeter` marks a piece that stands entirely outside the fence and
 *           leans on it.
 *   posts:  { <anchor>: [{ x, z, turn, outside? }] }
 *           `outside` marks a post in front of the gate, outside the fence.
 */
export function layoutProblems({ pieces, posts, fenceRadius, gateSide }) {
  const problems = [];
  const inradius = fenceInradius(fenceRadius);
  const gate = sideNormal(gateSide);

  for (const p of pieces) {
    const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => {
      const c = toPiece(i * p.hx, j * p.hz, -p.turn);
      return Math.hypot(p.x + c.x, p.z + c.z);
    });
    if (Math.max(...corners) > MAX_RADIUS) {
      problems.push(`piece ${p.model}: goes past the slot's radius`);
    }

    const along = FENCE_NORMALS.map((n) => ({
      center: Math.abs(p.x * n.x + p.z * n.z), half: halfWidthAlong(p, n),
    }));
    if (p.perimeter) {
      // Beyond one of the three bands is already outside the whole hexagon.
      const gap = Math.max(...along.map((a) => a.center - a.half)) - inradius;
      if (gap < -LEAN_TOLERANCE) problems.push(`piece ${p.model}: is not outside the fence`);
      if (gap > MAX_LEAN_GAP) problems.push(`piece ${p.model}: does not lean on the fence`);
      if (p.x * gate.x + p.z * gate.z > inradius) {
        problems.push(`piece ${p.model}: stands in front of the gate`);
      }
    } else if (along.some((a) => a.center + a.half > inradius)) {
      problems.push(`piece ${p.model}: crosses the fence`);
    }
  }

  for (const name of new Set([...Object.keys(posts), ...ANCHOR_NAMES])) {
    if (!ANCHOR_NAMES.includes(name)) problems.push(`anchor ${name}: unknown`);
    else if (posts[name]?.length !== POSTS_PER_ANCHOR) {
      problems.push(`anchor ${name}: needs ${POSTS_PER_ANCHOR} posts`);
    }
  }

  const all = Object.entries(posts).flatMap(([name, list]) =>
    list.map((post, index) => ({ name: `post ${name}[${index}]`, anchor: name, post })));
  for (const { name, post } of all) {
    if (Math.hypot(post.x, post.z) + CHARACTER_RADIUS > MAX_RADIUS) {
      problems.push(`${name}: goes past the slot's radius`);
    }
    for (const p of pieces) {
      const d = toPiece(post.x - p.x, post.z - p.z, p.turn);
      if (p.usable && Math.hypot(d.x, d.z) <= SEAT_TOLERANCE) continue;
      if (Math.max(Math.abs(d.x) - p.hx, Math.abs(d.z) - p.hz) < CHARACTER_RADIUS) {
        problems.push(`${name}: is inside piece ${p.model}`);
      }
    }
    if (post.outside) {
      if (post.x * gate.x + post.z * gate.z < inradius + CHARACTER_RADIUS) {
        problems.push(`${name}: is not outside the gate`);
      }
    } else if (FENCE_NORMALS.some(
      (n) => Math.abs(post.x * n.x + post.z * n.z) + CHARACTER_RADIUS > inradius,
    )) {
      problems.push(`${name}: is outside the fence`);
    }
  }
  // Post i of every anchor belongs to the same villager, so only posts with
  // different indices can be taken at the same time.
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      if (posts[a.anchor].indexOf(a.post) === posts[b.anchor].indexOf(b.post)) continue;
      if (Math.hypot(a.post.x - b.post.x, a.post.z - b.post.z) < 2 * CHARACTER_RADIUS) {
        problems.push(`${a.name}: collides with ${b.name}`);
      }
    }
  }
  return problems;
}

// --- the fence, derived from the hexagon's radius ---

/**
 * Where each piece of a fence goes: `{ gate, x, z, turn, scaleZ }` — whether it is the
 * gate, the position of the object, the turn in `rotation.y` and the scale of the only
 * axis that is stretched. The pieces run along their Z axis: `length` is how long they
 * are, and `offset` how far toward −X from their origin.
 */
export function fencePieces(radius, gateSide, { length, offset = 0 }) {
  const distance = fenceInradius(radius) - offset;
  return [0, 1, 2, 3, 4, 5].map((side) => {
    const angle = sideAngle(side);
    return {
      gate: side === gateSide,
      x: Math.cos(angle) * distance,
      z: Math.sin(angle) * distance,
      // Takes the piece's −X to the side's own bearing, outward.
      turn: Math.PI - angle,
      scaleZ: radius / length,
    };
  });
}
