// Axial hex coordinates (q,r) and conversion to three.js' XZ plane.
// Formulas from https://www.redblobgames.com/grids/hexagons/ — no three.js here.

const SQRT3 = Math.sqrt(3);

export const ORIENTATIONS = {
  // pointy top
  pointy: {
    f0: SQRT3, f1: SQRT3 / 2, f2: 0, f3: 3 / 2,
    b0: SQRT3 / 3, b1: -1 / 3, b2: 0, b3: 2 / 3,
    startAngle: 0.5,
  },
  // flat top
  flat: {
    f0: 3 / 2, f1: 0, f2: SQRT3 / 2, f3: SQRT3,
    b0: 2 / 3, b1: 0, b2: -1 / 3, b3: SQRT3 / 3,
    startAngle: 0,
  },
};

export const DIRECTIONS = [
  [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1],
];

export function key(q, r) {
  return `${q},${r}`;
}

/** The inverse of `key`. */
export function parseKey(k) {
  const [q, r] = k.split(",").map(Number);
  return { q, r };
}

export function axialToWorld(q, r, size, orientation) {
  return {
    x: (orientation.f0 * q + orientation.f1 * r) * size,
    z: (orientation.f2 * q + orientation.f3 * r) * size,
  };
}

// Rounding in cube coordinates: the axis with the largest error is the one recomputed.
function roundAxial(q, r) {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // normalize -0 to 0, otherwise deepEqual complains
  return { q: rq + 0, r: rr + 0 };
}

export function worldToAxial(x, z, size, orientation) {
  const px = x / size;
  const pz = z / size;
  return roundAxial(
    orientation.b0 * px + orientation.b1 * pz,
    orientation.b2 * px + orientation.b3 * pz,
  );
}

export function neighbor(q, r, dir) {
  const [dq, dr] = DIRECTIONS[((dir % 6) + 6) % 6];
  return { q: q + dq, r: r + dr };
}

export function distance(a, b) {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

export function ring(q, r, radius) {
  if (radius <= 0) return [{ q, r }];
  const out = [];
  // starts at the neighbor in direction 4, walking `radius` steps
  let current = { q: q + DIRECTIONS[4][0] * radius, r: r + DIRECTIONS[4][1] * radius };
  for (let d = 0; d < 6; d++) {
    for (let step = 0; step < radius; step++) {
      out.push({ q: current.q, r: current.r });
      current = neighbor(current.q, current.r, d);
    }
  }
  return out;
}

export function spiral(q, r, radius) {
  const out = [{ q, r }];
  for (let k = 1; k <= radius; k++) out.push(...ring(q, r, k));
  return out;
}
