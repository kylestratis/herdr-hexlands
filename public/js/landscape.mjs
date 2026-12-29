// The land, generated from a seed and a biome pack: where the camps go, the coastline,
// the rivers and what stands on the ground. Pure: no three.js, no DOM. The same seed,
// biome and number of camps give the same landscape in every browser. The camps and
// the coastline are the same in every biome.
//
// Camps never move when the land grows: `campSites` is one endless sequence per
// seed, and a bigger landscape just uses more of it.
import { undrawableReason, waterSidesOf } from "./coast.mjs";
import {
  axialToWorld, DIRECTIONS, distance, key, ORIENTATIONS, parseKey, ring, spiral,
} from "./hex.mjs";
import { INITIAL_VIEW_ANGLE } from "./slot-format.mjs";
import { GROUND_TILT, HEIGHT_TILT, toView } from "./view.mjs";

// Hexes between two camps. MAX_RADIUS in slot-format.mjs follows from it.
export const CAMP_SPACING = 5;
// Land every camp has around it: the camp itself, its building, and the coast.
const CAMP_LAND = 3;
// How far beyond the camps' own land the coast wanders.
const WILDS = 4;
// The land grows in steps of this many camps, not with every new workspace.
const GROWTH = 4;

export function landscapeSize(camps) {
  return Math.max(1, Math.ceil(camps / GROWTH)) * GROWTH;
}

// A number in [0, 1) that depends only on its arguments (murmur3's mixing steps).
function random(seed, salt, a, b) {
  let h = seed | 0;
  for (const v of [salt, a, b]) {
    h = Math.imul(h ^ Math.imul(v, 0xcc9e2d51), 0x1b873593);
    h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
    h ^= h >>> 16;
  }
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

const SALT = { site: 1, coast: 2, relief: 3, river: 4, bearing: 5, growth: 6 };
/** What a feature can follow: two independent patterns over the land. */
export const FIELDS = ["relief", "growth"];

// `random` smoothed over about `scale` hexes, for shapes larger than one hex.
function noise(seed, salt, q, r, scale) {
  const q0 = Math.floor(q / scale);
  const r0 = Math.floor(r / scale);
  const ease = (t) => t * t * (3 - 2 * t);
  const tq = ease(q / scale - q0);
  const tr = ease(r / scale - r0);
  const at = (dq, dr) => random(seed, salt, q0 + dq, r0 + dr);
  return (at(0, 0) * (1 - tq) + at(1, 0) * tq) * (1 - tr)
    + (at(0, 1) * (1 - tq) + at(1, 1) * tq) * tr;
}

function neighborKeys(k) {
  const { q, r } = parseKey(k);
  return DIRECTIONS.map(([dq, dr]) => key(q + dq, r + dr));
}

const place = (h) => axialToWorld(h.q, h.r, 1, ORIENTATIONS.pointy);

/**
 * The first `count` camp sites ({ q, r }) of the seed's endless sequence, from the
 * middle of the land outward.
 */
export function campSites(seed, count) {
  const reach = Math.ceil(Math.sqrt(14 * count)) + 2 * CAMP_SPACING;
  const candidates = spiral(0, 0, reach).map((h) => {
    const { x, z } = place(h);
    return { ...h, cost: Math.hypot(x, z) + 2.5 * random(seed, SALT.site, h.q, h.r) };
  }).sort((a, b) => a.cost - b.cost);
  const sites = [];
  for (const { q, r } of candidates) {
    if (sites.length === count) break;
    if (sites.every((s) => distance(s, { q, r }) >= CAMP_SPACING)) sites.push({ q, r });
  }
  return sites;
}

function coastline(seed, sites) {
  const camps = new Set(
    sites.flatMap((s) => spiral(s.q, s.r, CAMP_LAND)).map((h) => key(h.q, h.r)),
  );
  const land = new Set(camps);
  for (let wild = 1, seen = new Set(camps); wild <= WILDS; wild++) {
    for (const { q, r } of sites.flatMap((s) => ring(s.q, s.r, CAMP_LAND + wild))) {
      const k = key(q, r);
      if (seen.has(k)) continue; // closer to another camp
      seen.add(k);
      if (noise(seed, SALT.coast, q, r, 3.5) > wild / (WILDS + 1)) land.add(k);
    }
  }

  // No piece draws a one-hex spit or isthmus. Where one touches a camp's land, the
  // sea around it is filled in; elsewhere the sea takes it.
  for (let changed = true; changed;) {
    changed = false;
    for (const k of [...land]) {
      const { q, r } = parseKey(k);
      const wet = waterSidesOf((nq, nr) => land.has(key(nq, nr)), q, r);
      if (!undrawableReason(wet)) continue;
      changed = true;
      if (!camps.has(k)) {
        land.delete(k);
        continue;
      }
      for (const n of neighborKeys(k)) {
        land.add(n);
        camps.add(n);
      }
    }
  }

  // Islets with no camp on them go too.
  const connected = new Set();
  const queue = sites.map((s) => key(s.q, s.r));
  for (const k of queue) {
    if (connected.has(k) || !land.has(k)) continue;
    connected.add(k);
    queue.push(...neighborKeys(k));
  }
  return connected;
}

// Hexes around a camp that its fence, building, tower and gate stand on, relative to
// its center (see slot.mjs). Rivers may use the rest of the second ring.
const CAMP_GROUND = [
  ...spiral(0, 0, 1),
  { q: -2, r: 1 }, { q: -1, r: 2 }, { q: 0, r: -2 }, { q: 1, r: -2 }, { q: 2, r: -2 },
];

/** The cheapest way from `from` to every hex of `ground` (hex key -> cost): each
 * reached key with the one before it. */
function cheapestPaths(ground, from) {
  const cost = new Map([[from, 0]]);
  const previous = new Map([[from, null]]);
  const open = new Set([from]);
  while (open.size) {
    let current = null;
    for (const k of open) if (current === null || cost.get(k) < cost.get(current)) current = k;
    open.delete(current);
    for (const n of neighborKeys(current)) {
      if (!ground.has(n)) continue;
      const total = cost.get(current) + ground.get(n);
      if (total >= (cost.get(n) ?? Infinity)) continue;
      cost.set(n, total);
      previous.set(n, current);
      open.add(n);
    }
  }
  return previous;
}

const SHORTEST_RIVER = 5; // without its two mouths
const BEARINGS = 8; // directions tried for a river
const STARTS = 6; // starts tried in each direction

// Rivers run from sea to sea between the camps. The cheapest path never touches
// itself — a shortcut through the touching hexes would be cheaper — which is what
// keeps the river pieces drawable.
function rivers(seed, sites, land, most) {
  const coast = new Set([...land].filter((k) => neighborKeys(k).some((n) => !land.has(n))));
  const ground = new Map([...land].filter((k) => !coast.has(k)).map((k) => {
    const { q, r } = parseKey(k);
    return [k, 1 + 3 * noise(seed, SALT.river, q, r, 2)];
  }));
  for (const s of sites) for (const h of CAMP_GROUND) ground.delete(key(s.q + h.q, s.r + h.r));

  const found = [];
  const wanted = Math.min(most, sites.length < 8 ? 1 : 2);
  const start = random(seed, SALT.bearing, 0, 0);
  for (let attempt = 0; attempt < BEARINGS && found.length < wanted; attempt++) {
    const bearing = (start + attempt / BEARINGS) * Math.PI;
    const along = (k) => {
      const { x, z } = place(parseKey(k));
      return x * Math.cos(bearing) + z * Math.sin(bearing);
    };
    const tips = [...ground.keys()]
      .filter((k) => neighborKeys(k).some((n) => coast.has(n)))
      .map((k) => ({ k, along: along(k) }))
      .sort((a, b) => a.along - b.along)
      .map((t) => t.k);
    const river = riverAcross(tips, ground, coast);
    if (!river) continue;
    found.push(river);
    // The next river keeps away, so that the two never touch without joining.
    for (const k of river) {
      const { q, r } = parseKey(k);
      for (const h of spiral(q, r, 2)) ground.delete(key(h.q, h.r));
    }
  }
  return found;
}

// A river from one of the first `tips` to the farthest one that works.
function riverAcross(tips, ground, coast) {
  for (const from of tips.slice(0, STARTS)) {
    const previous = cheapestPaths(ground, from);
    for (const to of [...tips].reverse()) {
      const path = [];
      for (let k = previous.has(to) ? to : null; k !== null; k = previous.get(k)) path.push(k);
      if (path.length < SHORTEST_RIVER) continue;
      const mouth = mouthOf(path, coast);
      const upstream = mouth && [mouth, ...path].reverse();
      const source = upstream && mouthOf(upstream, coast);
      if (source) return [source, ...upstream];
    }
  }
  return null;
}

// The coast hex next to the first hex of `river` that touches no other hex of it.
function mouthOf([tip, ...rest], coast) {
  const others = rest.map(parseKey);
  return neighborKeys(tip).find((k) =>
    coast.has(k) && others.every((h) => distance(h, parseKey(k)) > 1)) ?? null;
}

// Whether something `height` tall on hex `h` covers part of a camp behind it, seen
// from where the camera starts.
function hides(h, height, site) {
  const world = (hex) => axialToWorld(hex.q, hex.r, 2 / Math.sqrt(3), ORIENTATIONS.pointy);
  const a = world(h);
  const b = world(site);
  const v = toView(b.x - a.x, b.z - a.z, INITIAL_VIEW_ANGLE);
  const frontFence = v.back * GROUND_TILT - 1.8;
  return v.back > 0 && Math.abs(v.right) < 4 && height * HEIGHT_TILT > frontFence;
}

// Each hex takes the first feature of the biome whose field is high enough there and
// that hides no camp.
function placeFeatures(seed, sites, land, rivers, features) {
  const water = new Set(rivers.flat());
  const placed = {};
  for (const k of land) {
    const h = parseKey(k);
    const wet = neighborKeys(k).some((n) => !land.has(n));
    if (wet || water.has(k) || sites.some((s) => distance(s, h) < CAMP_LAND)) continue;
    const level = Object.fromEntries(FIELDS.map((field) => [
      field, noise(seed, SALT[field], h.q, h.r, 3) + 0.25 * random(seed, SALT[field], h.q, h.r),
    ]));
    const feature = features.find(
      (f) => level[f.field] > f.above && !sites.some((s) => hides(h, f.height, s)),
    );
    if (feature) placed[k] = feature.name;
  }
  return placed;
}

/**
 * The landscape of `seed` in `biome` with room for `count` camps:
 * { sites: [{ q, r }], land: Set<key>, rivers: [[key]], features: { key: name } }.
 */
export function generateLandscape(seed, count, biome) {
  const sites = campSites(seed, count);
  const land = coastline(seed, sites);
  const paths = rivers(seed, sites, land, biome.rivers);
  return {
    sites, land, rivers: paths,
    features: placeFeatures(seed, sites, land, paths, biome.features),
  };
}
