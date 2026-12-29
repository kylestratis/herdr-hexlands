// The two kinds of villager body, a rigged model or a sprite sheet, behind one
// interface: what adventurer.mjs moves around and animates.
//   { object, play(clip, looping), finished(), update(dt), setDimmed(on), dispose() }
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { repaint } from "./atlas.mjs";
import { builtParts, loadModel, loadTexture, staticParts } from "./models.mjs";

// `unknown` leaves the villager dimmed, as if standing in the shade
const DIMMED = 0x6f7378;

/**
 * Loads a character of a villagers pack, dressed for `climate`: a function that makes
 * one body per villager, or null if its file could not be loaded.
 */
export function loadBody(character, climate) {
  return character.sprite ? loadSprite(character) : loadRig(character, climate);
}

// --- rigged models ---

// Replaces the skinned parts of a character (body, head, arms, legs) with one mesh,
// when they share material and skeleton: a map full of villagers draws several times
// fewer objects.
function mergeSkin(scene) {
  const parts = [];
  scene.traverse((o) => { if (o.isSkinnedMesh) parts.push(o); });
  const [first, ...rest] = parts;
  const matches = (p) => p.material === first.material
    && p.skeleton.bones.length === first.skeleton.bones.length
    && p.skeleton.bones.every((bone, i) => bone === first.skeleton.bones[i]);
  if (rest.length === 0 || !rest.every(matches)) return;
  const geometry = mergeGeometries(parts.map((p) => p.geometry));
  if (!geometry) return;
  const merged = new THREE.SkinnedMesh(geometry, first.material);
  first.parent.add(merged);
  merged.bind(first.skeleton, first.bindMatrix);
  for (const p of parts) p.removeFromParent();
}

async function attach(scene, entry, material) {
  const bone = scene.getObjectByName(entry.bone);
  const gltf = entry.file ? await loadModel(entry.file) : null;
  if (!bone || (entry.file && !gltf)) return;
  const { scale = 1, turn = 0 } = entry;
  for (const part of entry.build ? builtParts(entry, material) : staticParts(gltf)) {
    bone.add(new THREE.Mesh(part.geometry.scale(scale, scale, scale).rotateY(turn), part.material));
  }
}

async function loadRig(character, climate) {
  const gltf = await loadModel(character.file);
  if (!gltf) return null;
  const { animations } = gltf;
  const prototype = cloneSkinned(gltf.scene); // other packs may use the same file
  for (const name of character.drop ?? []) prototype.getObjectByName(name)?.removeFromParent();
  mergeSkin(prototype);

  let skin = null;
  prototype.traverse((o) => { skin ??= o.material ?? null; });
  await Promise.all((character.attach ?? []).map((entry) => attach(prototype, entry, skin)));

  // One lit and one dimmed copy of each material serve every villager.
  const cells = { ...character.paint, ...character.outfits?.[climate] };
  const dressed = new Map();
  const dimmed = new Map();
  prototype.traverse((o) => {
    if (!o.isMesh) return;
    if (!dressed.has(o.material)) {
      const lit = o.material.clone();
      lit.map = repaint(lit.map, cells);
      const dark = lit.clone();
      dark.color.multiply(new THREE.Color(DIMMED));
      dressed.set(o.material, lit);
      dimmed.set(lit, dark);
    }
    o.material = dressed.get(o.material);
    o.castShadow = o.receiveShadow = true;
  });
  prototype.scale.setScalar(character.scale ?? 1);
  prototype.rotation.y = character.turn ?? 0;
  return () => rigBody(prototype, animations, dimmed);
}

function rigBody(prototype, animations, dimmed) {
  const object = cloneSkinned(prototype);
  const mixer = new THREE.AnimationMixer(object);
  const meshes = [];
  object.traverse((o) => { if (o.isMesh) meshes.push({ mesh: o, lit: o.material }); });
  let current = null;

  return {
    object,
    play(name, looping) {
      const clip = THREE.AnimationClip.findByName(animations, name) ?? animations[0];
      if (!clip) return;
      const action = mixer.clipAction(clip);
      if (current === action) return;
      current?.fadeOut(0.25);
      action.reset();
      action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      action.clampWhenFinished = !looping;
      action.fadeIn(0.25).play();
      current = action;
    },
    finished: () => !current || current.time >= current.getClip().duration - 0.02,
    update: (dt) => mixer.update(dt),
    setDimmed(on) {
      for (const { mesh, lit } of meshes) mesh.material = on ? dimmed.get(lit) : lit;
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(object);
      // The skeleton is the only GPU resource that belongs to this villager alone.
      object.traverse((o) => o.skeleton?.dispose());
    },
  };
}

// --- sprite sheets ---

async function loadSprite(character) {
  const sheet = await loadTexture(character.sprite);
  if (!sheet) return null;
  sheet.colorSpace = THREE.SRGBColorSpace;
  if (character.pixelated) sheet.magFilter = THREE.NearestFilter;
  return () => spriteBody(sheet, character);
}

function spriteBody(sheet, { columns, rows, height, animations }) {
  const map = sheet.clone(); // the image is shared; the frame shown is this villager's
  map.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map, alphaTest: 0.5 });
  const object = new THREE.Sprite(material);
  object.center.set(0.5, 0);
  const { width, height: tall } = sheet.image;
  object.scale.set((height * (width / columns)) / (tall / rows), height, 1);

  let animation = Object.values(animations)[0];
  let loops = true;
  let time = 0;
  let mirrored = false;
  const frame = () => Math.floor(time * (animation.fps ?? 8));

  // The sheet shows the villager looking to the right; it is mirrored to look left.
  object.onBeforeRender = (_renderer, _scene, camera) => {
    const turn = object.parent.rotation.y;
    const right = camera.matrixWorld.elements;
    const side = Math.sin(turn) * right[0] + Math.cos(turn) * right[2];
    if (Math.abs(side) > 0.05) mirrored = side < 0;
    const { row, column = 0, frames } = animation;
    const shown = column + (loops ? frame() % frames : Math.min(frame(), frames - 1));
    map.repeat.set((mirrored ? -1 : 1) / columns, 1 / rows);
    map.offset.set((shown + (mirrored ? 1 : 0)) / columns, 1 - (row + 1) / rows);
  };

  return {
    object,
    play(name, looping) {
      const next = animations[name] ?? Object.values(animations)[0];
      if (next === animation && looping === loops) return;
      animation = next;
      loops = looping;
      time = 0;
    },
    finished: () => frame() >= animation.frames,
    update(dt) { time += dt; },
    setDimmed(on) { material.color.setHex(on ? DIMMED : 0xffffff); },
    dispose() {
      material.dispose();
      map.dispose();
    },
  };
}
