// A fence made in code: a palisade of sharpened logs, with a gate between two tall
// posts, in the wood of the hexagon texture. Low enough to see the villagers behind it.
import * as THREE from "three";
import { useSwatch } from "./atlas.mjs";
import { fenceInradius, sideAngle } from "./slot-format.mjs";

const WOOD = "0,6";
const CUT_WOOD = "0,5";
const LOG_RADIUS = 0.13;
const LOG_HEIGHT = 0.55;
const POINT = 0.3;
const GATE_WIDTH = 1.3;

function log(x, z, height, radius) {
  return [
    useSwatch(new THREE.CylinderGeometry(radius, radius, height, 6), WOOD, 0.35)
      .translate(x, height / 2, z),
    useSwatch(new THREE.ConeGeometry(radius, POINT, 6), CUT_WOOD, 0.3)
      .translate(x, height + POINT / 2, z),
  ];
}

/** The geometries of the palisade around a camp, for a hexagon of this circumradius. */
export function palisade(radius, gateSide) {
  const inradius = fenceInradius(radius);
  const parts = [];
  for (let side = 0; side < 6; side++) {
    const a = sideAngle(side);
    const at = (along) => [
      Math.cos(a) * inradius - Math.sin(a) * along,
      Math.sin(a) * inradius + Math.cos(a) * along,
    ];
    // A side is as long as the circumradius. The tall log at each corner is its first.
    const count = Math.round(radius / (2 * LOG_RADIUS));
    for (let i = 0; i < count; i++) {
      const along = (i / count - 0.5) * radius;
      if (side === gateSide && Math.abs(along) < GATE_WIDTH / 2) continue;
      parts.push(...(i === 0
        ? log(...at(along), LOG_HEIGHT * 2, LOG_RADIUS * 1.5)
        : log(...at(along), LOG_HEIGHT * (i % 2 ? 1 : 1.2), LOG_RADIUS)));
    }
    if (side !== gateSide) continue;
    for (const along of [-GATE_WIDTH / 2, GATE_WIDTH / 2]) {
      parts.push(...log(...at(along), 1.25, LOG_RADIUS * 1.4));
    }
  }
  return parts;
}
