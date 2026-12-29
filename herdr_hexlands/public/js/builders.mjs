// Pieces made in code instead of loaded, by the name a pack gives in `build`. Each
// takes the pack's entry and returns geometries, colored with swatches of the
// entry's texture (see useSwatch).
import * as THREE from "three";
import { useSwatch } from "./atlas.mjs";
import { palisade } from "./palisade.mjs";
import { FENCE_RADIUS, GATE_SIDE } from "./slot.mjs";

const GROUND = "2,0";
const PLANT = "2,1";

// Ears and tusks, in the axes of the head bone: the face looks along +Z.
function orcFace() {
  return [-1, 1].flatMap((side) => [
    useSwatch(new THREE.ConeGeometry(0.15, 0.5, 5), "0,0", 0.55)
      .scale(1, 1, 0.5).rotateZ(-side * 1.25).translate(side * 0.68, 0.55, 0),
    useSwatch(new THREE.ConeGeometry(0.07, 0.26, 6), "2,0", 0.2)
      .rotateZ(-side * 0.2).translate(side * 0.2, 0.2, 0.5),
  ]);
}

function cactus({ plants }) {
  return plants.flatMap(([x, z, height, turn]) => {
    const radius = 0.05 + height * 0.06;
    const limb = (length, r, shade) =>
      useSwatch(new THREE.CapsuleGeometry(r, length, 3, 7), PLANT, shade);
    const arm = (side, from, rise) => [
      limb(radius * 1.6, radius * 0.65, 0.5)
        .rotateZ(Math.PI / 2).translate(side * radius * 1.8, height * from, 0),
      limb(height * rise, radius * 0.65, 0.35)
        .translate(side * radius * 2.8, height * (from + rise / 2), 0),
    ];
    return [
      limb(height - radius * 2, radius, 0.4).translate(0, height / 2, 0),
      ...arm(-1, 0.4, 0.3),
      ...(height > 0.7 ? arm(1, 0.55, 0.22) : []),
    ].map((g) => g.rotateY(turn).translate(x, 0, z));
  });
}

/** Each ridge is [x, z, half its length, height]: a crescent, steep on its inner side. */
function dunes({ ridges }) {
  return ridges.map(([x, z, reach, height]) => {
    // Three rows of vertices along X: the outer edge, the crest and the inner edge.
    const strip = new THREE.PlaneGeometry(2, 1, 8, 2).rotateX(-Math.PI / 2);
    const at = strip.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const along = at.getX(i);
      const row = Math.sign(at.getZ(i));
      const swell = 1 - along ** 2; // the tips lie flat on the ground
      const across = 0.45 * along ** 2 + swell * [-0.55, 0, 0.22][row + 1] - 0.1;
      at.setXYZ(i, along * reach + x, row === 0 ? height * swell : 0, across * reach + z);
    }
    const faceted = strip.toNonIndexed();
    faceted.computeVertexNormals();
    return useSwatch(faceted, GROUND, 0.3);
  });
}

export const BUILDERS = {
  cactus, dunes, orcFace,
  palisade: () => palisade(FENCE_RADIUS, GATE_SIDE),
};
