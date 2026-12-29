// A region: the piece of land that represents a herdr workspace — a building in the
// kingdom's color, a tower and the fenced camp, assembled from the drawing in
// slot.mjs. This file imports `three` and no test loads it; the arithmetic lives in
// slot-format.mjs, which node --test opens.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadPieces, mergeParts } from "./models.mjs";
import { createLabel } from "./hud-labels.mjs";
import { KINGDOM_COLORS, pick, STATE_COLORS } from "./status.mjs";
import { PIECES, POSTS, FENCE_RADIUS, GATE_SIDE } from "./slot.mjs";
import { fencePieces, INITIAL_VIEW_ANGLE } from "./slot-format.mjs";
import { fromView } from "./view.mjs";

const inColor = (entry, color) =>
  entry.file ? { ...entry, file: entry.file.replaceAll("{color}", color) } : entry;

/** Loads a village pack: `campParts(kingdomId, color)` gives what a camp is drawn with. */
export async function loadVillage({ pieces, fence, paint }) {
  const { building, ...rest } = pieces;
  const entries = [...building, ...Object.values(rest), ...(fence.build ? [fence] : [fence.side, fence.gate])];
  const partsOf = await loadPieces(
    KINGDOM_COLORS.flatMap((color) => entries.map((e) => inColor(e, color))), paint,
  );

  // Merged by material, once per type of building and color: a camp of KayKit pieces
  // is two meshes.
  const camps = new Map();
  function campParts(kingdomId, color) {
    // The same for every camp of a workspace, so they read as a single kingdom.
    const type = pick(building, kingdomId);
    const id = `${building.indexOf(type)}:${color}`;
    if (!camps.has(id)) {
      const models = { ...rest, building: type };
      const parts = (entry) => partsOf(inColor(entry, color));
      camps.set(id, mergeParts([
        ...PIECES.filter((p) => p.model in models).flatMap((p) => placed(parts(models[p.model]), p)),
        ...(fence.build
          ? placed(parts(fence), { x: 0, z: 0, turn: 0 })
          : fencePieces(FENCE_RADIUS, GATE_SIDE, fence).flatMap(
            (f) => placed(parts(f.gate ? fence.gate : fence.side), f),
          )),
      ]));
    }
    return camps.get(id);
  }
  return { campParts };
}

const ROUNDING = 1e-3;

/** Copies of `parts` where the drawing puts them, shrunk to the room it gives them. */
function placed(parts, { x, z, turn, scaleZ = 1, hx = Infinity, hz = Infinity }) {
  const box = new THREE.Box3();
  for (const { geometry } of parts) {
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
  }
  const { min, max } = box;
  const excess = Math.max(1, Math.max(max.x, -min.x) / (hx + ROUNDING), Math.max(max.z, -min.z) / (hz + ROUNDING));
  const scale = 1 / excess;
  return parts.map(({ geometry, material }) => ({
    geometry: geometry.clone().scale(scale, scale, scale * scaleZ).rotateY(turn).translate(x, 0, z),
    material,
  }));
}

/**
 * The post of index `index` of an anchor, in world coordinates: where the villager
 * stands and which way it looks.
 */
export function anchorPost(region, name, index) {
  const { x, z, turn } = POSTS[name][index];
  return { pos: new THREE.Vector3(x, 0, z).add(region.group.position), turn };
}

/** `village` comes from loadVillage. */
export function createRegion({ village, kingdomId, label, color, position }) {
  const group = new THREE.Group();
  group.position.copy(position);

  for (const { geometry, material } of village.campParts(kingdomId, color)) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  const ground = new THREE.Mesh(GROUND, GROUND_MATERIAL);
  ground.receiveShadow = true;
  const campfire = createCampfire();
  // Lights up the whole camp when somebody in it needs the user.
  const glow = new THREE.Mesh(GLOW);
  glow.visible = false;
  group.add(ground, campfire.group, glow);

  // The label hangs below the camp's front, clear of the villagers and markers.
  // It is born hidden; main.mjs decides when to show it.
  const front = fromView(0, -3.3, INITIAL_VIEW_ANGLE);
  const label_ = createLabel(label);
  label_.setAnchor(new THREE.Vector3(front.x, 0, front.z).add(position));

  return {
    group,
    setLabel: label_.setText,
    setLabelVisible: label_.setVisible,
    /** `state` is "blocked", "done" or null. */
    setAlert(state) {
      glow.visible = state !== null;
      if (state) glow.material = GLOW_MATERIALS[state];
    },
    update: campfire.update,
    // Geometries and materials are shared by every camp: only the label is its own.
    dispose: label_.dispose,
  };
}

function flat(geometry, color, y) {
  geometry.rotateX(-Math.PI / 2).translate(0, y, 0);
  const { count } = geometry.attributes.position;
  const { r, g, b } = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  return geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

// What each activity stands on: packed dirt in the training yard, ash around the
// fire and boards under the table.
const GROUND = (() => {
  const strip = (right, back, width, depth, color) => {
    const { x, z } = fromView(right, back, INITIAL_VIEW_ANGLE);
    return flat(new THREE.PlaneGeometry(width, depth), color, 0.012)
      .rotateY(Math.PI / 4).translate(x, 0, z);
  };
  const fire = PIECES.find((p) => p.model === "campfire");
  return mergeGeometries([
    strip(0, -0.95, 4.9, 0.8, 0xc9a26b),
    strip(0, 1.75, 2.9, 1.35, 0x9a6b45),
    flat(new THREE.CircleGeometry(0.95, 24), 0x6d6353, 0.01).translate(fire.x, 0, fire.z),
  ]);
})();
const GROUND_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });

// A hexagonal band just inside the fence.
const GLOW = new THREE.RingGeometry(2.2, FENCE_RADIUS - 0.1, 6)
  .rotateX(-Math.PI / 2).translate(0, 0.016, 0);
const GLOW_MATERIALS = Object.fromEntries(["blocked", "done"].map((state) => [
  state, new THREE.MeshBasicMaterial({ color: STATE_COLORS[state] }),
]));

// Procedural: KayKit has no campfire. It glows by color alone — a point
// light per camp would be computed for every pixel of the map.
const LOGS = new THREE.CylinderGeometry(0.55, 0.65, 0.28, 7).translate(0, 0.14, 0);
const FLAME = new THREE.ConeGeometry(0.42, 1, 7).translate(0, 0.72, 0);
const LOGS_MATERIAL = new THREE.MeshLambertMaterial({ color: 0x4a3524 });
const FLAME_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xff9a3c });

function createCampfire() {
  const { x, z, scale } = PIECES.find((p) => p.model === "campfire");
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  const flame = new THREE.Mesh(FLAME, FLAME_MATERIAL);
  group.add(new THREE.Mesh(LOGS, LOGS_MATERIAL), flame);
  return {
    group,
    update(t) {
      const p = 1 + Math.sin(t * 9) * 0.14;
      flame.scale.set(p, 1 + Math.sin(t * 7) * 0.2, p);
    },
  };
}
