// Loading of the packs' files, and their static pieces ready to be merged.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { repaint } from "./atlas.mjs";
import { BUILDERS } from "./builders.mjs";

const MODELS_URL = new URL("../models/", import.meta.url).href;
const gltfLoader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();
const files = new Map(); // path -> promise

// A missing file must not stop the map: whatever is made of it is left out.
function load(loader, path) {
  if (!files.has(path)) {
    files.set(path, loader.loadAsync(MODELS_URL + path).catch((error) => {
      console.warn(`could not load ${path}`, error);
      return null;
    }));
  }
  return files.get(path);
}

/** The gltf at `path` under models/, or null. Every pack that uses it gets the same one. */
export const loadModel = (path) => load(gltfLoader, path);
/** The image at `path` under models/ as a texture, or null. */
export const loadTexture = (path) => load(textureLoader, path);

// Files disagree on which attributes they have and how they store them, and only
// geometries that agree can be merged.
function plain(source, colored) {
  const geometry = new THREE.BufferGeometry();
  const { count } = source.attributes.position;
  const wanted = { position: 3, normal: 3, uv: 2, ...(colored ? { color: 3 } : {}) };
  for (const [name, size] of Object.entries(wanted)) {
    const from = source.attributes[name];
    const values = new Float32Array(count * size);
    for (let i = 0; from && i < count; i++) {
      for (let c = 0; c < size; c++) values[i * size + c] = from.getComponent(i, c);
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
  }
  geometry.setIndex(source.index
    ? Array.from(source.index.array)
    : Array.from({ length: count }, (_, i) => i));
  if (!source.attributes.normal) geometry.computeVertexNormals();
  return geometry;
}

/** One { geometry, material } per material among `parts`, whose geometries it frees. */
export function mergeParts(parts) {
  const byMaterial = new Map();
  for (const { geometry, material } of parts) {
    if (!byMaterial.has(material)) byMaterial.set(material, []);
    byMaterial.get(material).push(geometry);
  }
  return [...byMaterial].map(([material, geometries]) => {
    const geometry = mergeGeometries(geometries);
    for (const g of geometries) g.dispose();
    return { geometry, material };
  });
}

/** The meshes of a static model as parts, in the model's own axes. */
export function staticParts(gltf) {
  gltf.scene.updateWorldMatrix(true, true);
  const parts = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geometry = plain(o.geometry, o.material.vertexColors).applyMatrix4(o.matrixWorld);
    parts.push({ geometry, material: o.material });
  });
  return mergeParts(parts);
}

/** The parts of a piece made in code, all of `material`. */
export function builtParts(entry, material) {
  return mergeParts(
    BUILDERS[entry.build](entry).map((g) => ({ geometry: plain(g, false), material })),
  );
}

/**
 * Loads the static pieces of a pack. `entries` are { file, scale?, turn?, atlas? } or
 * { build, atlas, ... }. Entries that name the same `atlas` share one material, with
 * its texture repainted by `paint[atlas]`; the others keep the materials of the file.
 * Returns a function from an entry to its parts, empty if it could not be loaded.
 */
export async function loadPieces(entries, paint) {
  const pieces = new Map();
  const atlases = new Map();
  const id = (entry) => JSON.stringify(entry);

  await Promise.all(entries.filter((e) => e.file).map(async (entry) => {
    const gltf = await loadModel(entry.file);
    if (!gltf) return;
    pieces.set(id(entry), mergeParts(staticParts(gltf).map(({ geometry, material }) => {
      const { atlas, scale = 1, turn = 0 } = entry;
      if (atlas && !atlases.has(atlas)) {
        const shared = material.clone();
        shared.map = repaint(material.map, paint[atlas]);
        atlases.set(atlas, shared);
      }
      return {
        geometry: geometry.scale(scale, scale, scale).rotateY(turn),
        material: atlas ? atlases.get(atlas) : material,
      };
    })));
  }));
  for (const entry of entries.filter((e) => e.build)) {
    const material = atlases.get(entry.atlas);
    if (material) pieces.set(id(entry), builtParts(entry, material));
  }
  return (entry) => pieces.get(id(entry)) ?? [];
}
