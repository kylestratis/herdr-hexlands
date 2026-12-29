// Assembly of the land from the tiles and features of a biome pack.
import * as THREE from "three";
import { axialToWorld, ORIENTATIONS } from "./hex.mjs";
import { buildTiles, placeFeatures } from "./world.mjs";
import { loadPieces } from "./models.mjs";

// Measured straight from accessors[].min/max of POSITION in hex_grass.gltf, not
// guessed: min (-1, -1, -1.1547), max (1, 0, 1.1547) → size X=2, Y=1,
// Z=2.3094 (ratio X/Z = 0.8660 = √3/2). Z > X: pointy top.
// Checked against the regular pointy-top hexagon formulas: width = √3·s = 2.0
// and height = 2·s = 2.3094, both matching the gltf for s = 2/√3.
export const HEX_SIZE = 2 / Math.sqrt(3);
export const HEX_ORIENTATION = ORIENTATIONS.pointy;

/** Loads a biome pack: a function from one of its pieces to what draws it. */
export function loadBiome({ tiles, features, paint }) {
  return loadPieces([...Object.values(tiles), ...features.flatMap((f) => f.pieces)], paint);
}

export function anchorPosition(q, r) {
  const { x, z } = axialToWorld(q, r, HEX_SIZE, HEX_ORIENTATION);
  return new THREE.Vector3(x, 0, z);
}

const TILE_STEP = Math.PI / 3;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * The ground of a landscape (landscape.mjs) in a biome, whose pieces `partsOf`
 * (loadBiome) draws: `{ group, radius, dispose }`, with `radius` the distance from the
 * origin to its farthest tile.
 */
export function buildLand(landscape, biome, partsOf) {
  const group = new THREE.Group();
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);

  function lay(placements, castShadow) {
    const byPiece = new Map();
    for (const p of placements) {
      if (!byPiece.has(p.piece)) byPiece.set(p.piece, []);
      byPiece.get(p.piece).push(p);
    }
    for (const [piece, places] of byPiece) {
      for (const { geometry, material } of partsOf(piece)) {
        const mesh = new THREE.InstancedMesh(geometry, material, places.length);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        places.forEach(({ q, r, rotation }, i) => {
          turn.setFromAxisAngle(UP, rotation * TILE_STEP);
          mesh.setMatrixAt(i, matrix.compose(anchorPosition(q, r), turn, scale));
        });
        group.add(mesh);
      }
    }
  }

  const tiles = buildTiles(landscape);
  lay(tiles.map((t) => ({ ...t, piece: biome.tiles[t.tile] })), false);
  lay(placeFeatures(landscape, biome.features), true);

  // The sea: one water tile stretched far beyond the view, at the height of the water
  // in the coast and river pieces.
  for (const { geometry, material } of partsOf(biome.tiles.hex_water)) {
    const sea = new THREE.Mesh(geometry, material);
    sea.scale.set(400, 1, 400);
    sea.receiveShadow = true;
    group.add(sea);
  }

  return {
    group,
    radius: Math.max(...tiles.map((t) => anchorPosition(t.q, t.r).length())),
    // The instance buffers only: geometries and material serve the next land too.
    dispose() { for (const mesh of group.children) mesh.dispose?.(); },
  };
}
