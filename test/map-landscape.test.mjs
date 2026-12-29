import assert from "node:assert/strict";
import { test } from "node:test";
import { undrawableReason, waterSidesOf } from "../herdr_hexlands/public/js/coast.mjs";
import { DIRECTIONS, distance, key, neighbor, parseKey } from "../herdr_hexlands/public/js/hex.mjs";
import {
  CAMP_SPACING, campSites, generateLandscape, landscapeSize,
} from "../herdr_hexlands/public/js/landscape.mjs";
import { BIOMES } from "../herdr_hexlands/public/js/packs/index.mjs";
import { buildTiles, connectedSides, placeFeatures } from "../herdr_hexlands/public/js/world.mjs";

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 3337 + 1);
const COUNTS = Array.from({ length: 40 }, (_, i) => i + 1);
const cases = SEEDS.map((seed, i) => [seed, COUNTS[i % 40]]);

function problems({ sites, land, rivers, features }) {
  const found = [];
  const isLand = (q, r) => land.has(key(q, r));
  const wet = (k) => waterSidesOf(isLand, parseKey(k).q, parseKey(k).r);

  for (const k of land) if (undrawableReason(wet(k))) found.push(`${k}: ${undrawableReason(wet(k))}`);
  const reached = new Set([key(sites[0].q, sites[0].r)]);
  for (const k of reached) {
    DIRECTIONS.forEach((_, d) => {
      const n = neighbor(parseKey(k).q, parseKey(k).r, d);
      if (isLand(n.q, n.r)) reached.add(key(n.q, n.r));
    });
  }
  if (reached.size !== land.size) found.push("the land is in several parts");

  sites.forEach((s, i) => {
    if (waterSidesOf(isLand, s.q, s.r).length) found.push(`camp ${i} is on the coast`);
    if (sites.some((o, j) => j < i && distance(o, s) < CAMP_SPACING)) found.push(`camp ${i} is too close`);
  });

  const camps = (k) => Math.min(...sites.map((s) => distance(s, parseKey(k))));
  const water = new Map(rivers.flatMap((river, i) => river.map((k, j) => [k, { i, j }])));
  if (water.size !== rivers.flat().length) found.push("a hex has two rivers");
  for (const [k, { i, j }] of water) {
    const end = j === 0 || j === rivers[i].length - 1;
    if (!land.has(k) || (wet(k).length > 0) !== end) found.push(`river ${i}: ${k} is misplaced`);
    if (camps(k) < 2) found.push(`river ${i}: crosses a camp at ${k}`);
    const joined = DIRECTIONS.map((_, d) => neighbor(parseKey(k).q, parseKey(k).r, d))
      .map((n) => water.get(key(n.q, n.r))).filter(Boolean);
    if (joined.length !== (end ? 1 : 2) || joined.some((o) => o.i !== i || Math.abs(o.j - j) !== 1)) {
      found.push(`river ${i}: touches a river at ${k} without joining it`);
    }
  }
  for (const k of Object.keys(features)) {
    if (!land.has(k) || wet(k).length || water.has(k) || camps(k) < 3) found.push(`feature on ${k}`);
  }
  return found;
}

const biomes = Object.entries(BIOMES);

test("every generated landscape can be drawn and has room for its camps", () => {
  for (const [i, [seed, count]] of cases.entries()) {
    const [name, biome] = biomes[i % biomes.length];
    const landscape = generateLandscape(seed, count, biome);
    assert.equal(landscape.sites.length, count);
    assert.deepEqual(problems(landscape), [], `${name}, seed ${seed}, ${count} camps`);
    assert.ok(landscape.rivers.length <= biome.rivers);
  }
});

test("a biome changes what stands on the land, not the camps or the coast", () => {
  const seen = new Set();
  const meadow = generateLandscape(7, 12, BIOMES.meadow);
  for (const [, biome] of biomes) {
    const { sites, land, features } = generateLandscape(7, 12, biome);
    assert.deepEqual([sites, land], [meadow.sites, meadow.land]);
    const placed = placeFeatures({ features }, biome.features);
    assert.equal(placed.length, Object.keys(features).length);
    assert.ok(placed.every((p) => p.piece));
    seen.add(JSON.stringify(placed));
  }
  assert.equal(seen.size, biomes.length);
});

test("every feature of a biome shows up somewhere", () => {
  for (const [name, biome] of biomes) {
    const found = new Set(SEEDS.slice(0, 40).flatMap((s) => Object.values(generateLandscape(s, 12, biome).features)));
    assert.deepEqual([...found].sort(), biome.features.map((f) => f.name).sort(), name);
  }
});

test("tiles: rivers join up to the sea, and coasts face the water", () => {
  for (const [seed, count] of cases.filter((_, i) => i % 5 === 0)) {
    const landscape = generateLandscape(seed, count, BIOMES.meadow);
    const tiles = new Map(buildTiles(landscape).map((t) => [key(t.q, t.r), t]));
    const isLand = (q, r) => landscape.land.has(key(q, r));
    assert.equal(tiles.size, landscape.land.size);
    for (const [k, t] of tiles) {
      const wet = waterSidesOf(isLand, t.q, t.r);
      const open = connectedSides(t.tile, t.rotation);
      assert.equal(t.tile.startsWith("hex_coast"), wet.length > 0 && !open);
      for (const side of open ?? []) {
        const n = neighbor(t.q, t.r, side);
        const other = tiles.get(key(n.q, n.r)); // none: the river reached the sea
        const back = other && connectedSides(other.tile, other.rotation);
        assert.ok(!other || back?.includes((side + 3) % 6), `seed ${seed}: ${k}`);
      }
    }
  }
});

test("the same seed gives the same landscape, another seed a different one", () => {
  assert.deepEqual(generateLandscape(7, 12, BIOMES.meadow), generateLandscape(7, 12, BIOMES.meadow));
  const outlines = new Set(SEEDS.slice(0, 50).map((seed) => [...generateLandscape(seed, 12, BIOMES.meadow).land].sort().join(" ")));
  assert.equal(outlines.size, 50);
});

test("camps keep their site when the land grows", () => {
  for (const seed of SEEDS.slice(0, 50)) {
    const all = campSites(seed, 40);
    for (const count of COUNTS) assert.deepEqual(campSites(seed, count), all.slice(0, count));
  }
  assert.deepEqual([0, 1, 4, 5, 12, 13].map(landscapeSize), [4, 4, 4, 8, 12, 16]);
});

test("landscapes for a dozen camps are compact and have a river and relief", () => {
  for (const seed of SEEDS) {
    const { sites, land, rivers, features } = generateLandscape(seed, 12, BIOMES.meadow);
    assert.ok(Math.max(...sites.map((s) => distance({ q: 0, r: 0 }, s))) <= 14, `seed ${seed}`);
    assert.ok(land.size < 700, `seed ${seed}: ${land.size} hexes`);
    assert.ok(rivers.length > 0, `seed ${seed}: no river`);
    assert.ok(Object.keys(features).length > 10, `seed ${seed}: flat`);
  }
});
