// Removes from the characters' .glb files the animations no pack uses, and the data only
// they needed. The originals are listed in herdr_hexlands/public/models/CREDITS.md.
//
//   node tools/trim-animations.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { STATES } from "../herdr_hexlands/public/js/status.mjs";
import { actionFor } from "../herdr_hexlands/public/js/routine.mjs";
import { VILLAGERS } from "../herdr_hexlands/public/js/packs/index.mjs";

const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const MODELS = new URL("../herdr_hexlands/public/models/", import.meta.url);

const pad = (bytes, filler) =>
  Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, filler)]);

function chunk(type, bytes) {
  const head = Buffer.alloc(8);
  head.writeUInt32LE(bytes.length, 0);
  head.writeUInt32LE(type, 4);
  return Buffer.concat([head, bytes]);
}

/** Keeps the items of `list` that `refs` point at, and points the refs at their new places. */
function keepUsed(list, refs) {
  const used = [...new Set(refs.map(([owner, key]) => owner[key]))].sort((a, b) => a - b);
  const place = new Map(used.map((old, i) => [old, i]));
  for (const [owner, key] of refs) owner[key] = place.get(owner[key]);
  return used.map((i) => list[i]);
}

function trim(glb, clips) {
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength));
  const bin = glb.subarray(28 + jsonLength);

  gltf.animations = gltf.animations.filter((a) => clips.has(a.name));

  const accessorRefs = [
    ...gltf.meshes.flatMap((m) => m.primitives).flatMap((p) => [
      ...Object.keys(p.attributes).map((key) => [p.attributes, key]),
      ...(p.targets ?? []).flatMap((t) => Object.keys(t).map((key) => [t, key])),
      ...(p.indices === undefined ? [] : [[p, "indices"]]),
    ]),
    ...(gltf.skins ?? []).filter((s) => s.inverseBindMatrices !== undefined)
      .map((s) => [s, "inverseBindMatrices"]),
    ...gltf.animations.flatMap((a) => a.samplers).flatMap((s) => [[s, "input"], [s, "output"]]),
  ];
  gltf.accessors = keepUsed(gltf.accessors, accessorRefs);
  if (gltf.accessors.some((a) => a.sparse)) throw new Error("sparse accessors are not supported");

  const viewRefs = [...gltf.accessors, ...(gltf.images ?? [])]
    .filter((x) => x.bufferView !== undefined).map((x) => [x, "bufferView"]);
  gltf.bufferViews = keepUsed(gltf.bufferViews, viewRefs);

  let offset = 0;
  const parts = gltf.bufferViews.map((view) => {
    const start = view.byteOffset ?? 0;
    const bytes = pad(bin.subarray(start, start + view.byteLength), 0);
    view.byteOffset = offset;
    offset += bytes.length;
    return bytes;
  });
  gltf.buffers = [{ byteLength: offset }];

  const body = Buffer.concat([
    chunk(JSON_CHUNK, pad(Buffer.from(JSON.stringify(gltf)), " ")),
    chunk(BIN_CHUNK, Buffer.concat(parts)),
  ]);
  const head = Buffer.from(glb.subarray(0, 12));
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

const clipsOf = new Map(); // file -> names of the animations some pack uses
for (const pack of Object.values(VILLAGERS)) {
  for (const character of pack.characters) {
    if (!character.file?.endsWith(".glb")) continue;
    const clips = character.clips ?? pack.clips;
    const used = clipsOf.get(character.file) ?? new Set();
    clipsOf.set(character.file, used.add(clips.walk));
    for (const state of STATES) {
      const { enter, loop, exit } = actionFor(state, clips);
      for (const name of [enter, ...loop, exit]) if (name) used.add(name);
    }
  }
}

for (const [name, clips] of clipsOf) {
  const file = new URL(name, MODELS);
  const before = readFileSync(file);
  const after = trim(before, clips);
  writeFileSync(file, after);
  console.log(`${name}: ${before.length} -> ${after.length} bytes, ${clips.size} animations`);
}
