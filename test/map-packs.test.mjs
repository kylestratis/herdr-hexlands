import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { test } from "node:test";
import { createSettings } from "../herdr_hexlands/public/js/settings.mjs";
import { KINGDOM_COLORS, STATES, STATE_COLORS } from "../herdr_hexlands/public/js/status.mjs";
import { actionFor, planRoutine } from "../herdr_hexlands/public/js/routine.mjs";
import { FIELDS } from "../herdr_hexlands/public/js/landscape.mjs";
import { HEX_TILES } from "../herdr_hexlands/public/js/packs/kaykit.mjs";
import { PIECES } from "../herdr_hexlands/public/js/slot.mjs";
import { BIOMES, VILLAGERS, VILLAGES } from "../herdr_hexlands/public/js/packs/index.mjs";

const CLIENT = new URL("../herdr_hexlands/public/", import.meta.url);
// The page resolves "three" with an import map; node needs to be told.
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (name, context, next) =>
  next(name === "three" ? "${new URL("vendor/three.module.js", CLIENT)}" : name, context);`)}`);
const { BUILDERS } = await import(new URL("js/builders.mjs", CLIENT));

function readGltf(file) {
  const bytes = readFileSync(new URL(`models/${file}`, CLIENT));
  return JSON.parse(file.endsWith(".glb") ? bytes.subarray(20, 20 + bytes.readUInt32LE(12)) : bytes);
}

/** How high a piece reaches above the ground. */
function heightOf(entry) {
  if (entry.build) {
    return Math.max(...BUILDERS[entry.build](entry).map((g) => {
      g.computeBoundingBox();
      return g.boundingBox.max.y;
    }));
  }
  const gltf = readGltf(entry.file);
  return (entry.scale ?? 1) * Math.max(...gltf.meshes.flatMap((m) =>
    m.primitives.map((p) => gltf.accessors[p.attributes.POSITION].max[1])));
}

/** What would keep these pieces from being drawn, one sentence per problem. */
function pieceProblems(entries) {
  const problems = [];
  const atlases = new Set(entries.filter((e) => e?.file).map((e) => e.atlas));
  for (const entry of entries) {
    if (!entry?.file && !entry?.build) problems.push("a piece has neither file nor build");
    else if (entry.build) {
      if (!Object.hasOwn(BUILDERS, entry.build)) problems.push(`no builder called ${entry.build}`);
      if (!atlases.has(entry.atlas)) problems.push(`${entry.build}: no file of the pack loads atlas ${entry.atlas}`);
    } else problems.push(...fileProblems(entry.file));
  }
  return problems;
}

function fileProblems(file) {
  if (!existsSync(new URL(`models/${file}`, CLIENT))) return [`${file} does not exist`];
  const gltf = readGltf(file);
  const base = new URL(`models/${file}`, CLIENT);
  return [
    ...(gltf.extensionsRequired ?? []).filter((e) => /draco|meshopt|basisu/i.test(e))
      .map((e) => `${file} needs a decoder for ${e}: export it uncompressed`),
    ...[...(gltf.buffers ?? []), ...(gltf.images ?? [])]
      .filter((x) => x.uri && !x.uri.startsWith("data:") && !existsSync(new URL(x.uri, base)))
      .map((x) => `${file} refers to ${x.uri}, which does not exist`),
  ];
}

const inEveryColor = (entry) => (entry?.file
  ? KINGDOM_COLORS.map((color) => ({ ...entry, file: entry.file.replaceAll("{color}", color) }))
  : [entry]);

for (const [name, biome] of Object.entries(BIOMES)) {
  test(`biome ${name} is complete`, () => {
    const entries = [...Object.keys(HEX_TILES).map((tile) => biome.tiles[tile]), ...biome.features.flatMap((f) => f.pieces)];
    assert.deepEqual(pieceProblems(entries), []);
    assert.equal(new Set(biome.features.map((f) => f.name)).size, biome.features.length);
    for (const f of biome.features) {
      assert.ok(FIELDS.includes(f.field), `${f.name}: unknown field ${f.field}`);
      const tallest = Math.max(...f.pieces.map(heightOf));
      assert.ok(tallest <= f.height, `${f.name} is ${tallest} tall and would hide camps`);
    }
  });

  test(`the ground of biome ${name} never has the color of a state`, () => {
    const channels = (n) => [n >> 16, (n >> 8) & 255, n & 255];
    for (const cell of ["2,0", "2,4"]) { // grass and beach; absent: the green of the file
      for (const color of biome.paint.hexagon?.[cell] ?? []) {
        for (const [state, stateColor] of Object.entries(STATE_COLORS)) {
          const b = channels(stateColor);
          const apart = Math.hypot(...channels(Number.parseInt(color.slice(1), 16)).map((c, i) => c - b[i]));
          assert.ok(apart > 75, `${color} is too close to ${state} (${apart.toFixed()})`);
        }
      }
    }
  });
}

for (const [name, village] of Object.entries(VILLAGES)) {
  test(`village ${name} is complete`, () => {
    const { pieces, fence } = village;
    const needed = new Set(PIECES.map((p) => p.model).filter((m) => m !== "campfire"));
    assert.deepEqual(new Set(Object.keys(pieces)), needed);
    const entries = [...Object.values(pieces).flat(), ...(fence.build ? [fence] : [fence.side, fence.gate])];
    assert.deepEqual(pieceProblems(entries.flatMap(inEveryColor)), []);
    assert.ok(fence.build || fence.length > 0);
    assert.ok(Object.hasOwn(VILLAGERS, village.villagers), `no villagers called ${village.villagers}`);
  });
}

// GLTFLoader renames nodes like this, because animations refer to them by name.
const nodeName = (name = "") => name.replace(/\s/g, "_").replace(/[[\].:/]/g, "");

for (const [name, pack] of Object.entries(VILLAGERS)) {
  test(`villagers ${name} are complete`, () => {
    assert.ok(pack.characters.length > 0);
    for (const character of pack.characters) {
      const clips = character.clips ?? pack.clips;
      const used = STATES.flatMap((state) => {
        const { enter, loop, exit } = actionFor(state, clips);
        return [enter, ...loop, exit];
      }).concat(clips.walk).filter(Boolean);
      if (character.sprite) {
        assert.ok(existsSync(new URL(`models/${character.sprite}`, CLIENT)), `${character.sprite} does not exist`);
        assert.deepEqual(used.filter((clip) => !character.animations[clip]), [], character.sprite);
        for (const clip of used) {
          const { row, column = 0, frames } = character.animations[clip];
          assert.ok(row < character.rows && column + frames <= character.columns, `${clip} is outside the sheet`);
        }
        continue;
      }
      assert.deepEqual(fileProblems(character.file), []);
      const gltf = readGltf(character.file);
      const animations = new Set(gltf.animations.map((a) => a.name));
      assert.deepEqual(used.filter((clip) => !animations.has(clip)), [], character.file);
      const nodes = new Set(gltf.nodes.map((n) => nodeName(n.name)));
      const wanted = [...(character.drop ?? []), ...(character.attach ?? []).map((a) => a.bone)];
      assert.deepEqual(wanted.filter((n) => !nodes.has(n)), [], character.file);
      for (const { build, file } of character.attach ?? []) {
        if (build) assert.ok(Object.hasOwn(BUILDERS, build), `no builder called ${build}`);
        else assert.deepEqual(fileProblems(file), []);
      }
    }
  });
}

test("a character with only a walk and an idle animation can do everything", () => {
  const clips = { walk: "Walk", unknown: { loop: ["Idle"] } };
  for (const from of [null, ...STATES]) {
    for (const to of STATES) {
      const steps = planRoutine({ from, to, atAnchor: null, clips });
      assert.deepEqual(steps.map((s) => s.clip).filter(Boolean), ["Walk", "Idle"]);
    }
  }
});

test("biome and village are chosen separately, and an unknown one falls back", () => {
  const storage = { getItem: () => JSON.stringify({ biome: "desert", village: "constructor" }), setItem() {} };
  const settings = createSettings(storage);
  assert.deepEqual([settings.get("biome"), settings.get("village")], ["desert", "human"]);
  settings.set("village", "orc");
  assert.deepEqual([settings.get("biome"), settings.get("village")], ["desert", "orc"]);
});
