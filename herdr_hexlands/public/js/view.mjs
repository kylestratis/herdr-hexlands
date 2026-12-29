// The isometric view as arithmetic: where a world point lands on the screen, and
// which view shows a set of camps. Pure: no three.js, no DOM.

// Elevation of the true isometric: atan(1/√2) ≈ 35.26°. A unit of ground going
// away from the viewer covers sin(35.26°) of a unit on screen, and a unit of
// height covers cos(35.26°).
export const GROUND_TILT = 1 / Math.sqrt(3);
export const HEIGHT_TILT = Math.sqrt(2 / 3);

/**
 * The horizontal direction the camera looks in, turned `angle` around Y. It
 * mirrors camera.mjs, which places the camera at (1, 1, 1) rotated by that angle.
 */
function forward(angle) {
  const c = Math.cos(angle) * Math.SQRT1_2;
  const s = Math.sin(angle) * Math.SQRT1_2;
  return { x: -(c + s), z: s - c };
}

/** Screen axes of a ground point: `right`, and `back` (away from the viewer). */
export function toView(x, z, angle) {
  const f = forward(angle);
  return { right: x * -f.z + z * f.x, back: x * f.x + z * f.z };
}

/** The inverse of `toView`. */
export function fromView(right, back, angle) {
  const f = forward(angle);
  return { x: right * -f.z + back * f.x, z: right * f.x + back * f.z };
}

// What a camp covers around its center, in screen units: the building and the
// tower to the sides, the villagers waiting at the gate below, and the back row's
// markers above.
const CAMP_SIDE = 4;
const CAMP_BELOW = 2.5;
const CAMP_ABOVE = 3.9;
// Half-height of the closest view: a single camp must not fill the whole screen.
const CLOSEST = 5.5;

/**
 * The view that shows every camp center in `points` ({ x, z }): the ground point
 * to look at and the half-height of the orthographic frustum. `insets` are the
 * pixels the HUD covers at the top and the bottom.
 */
export function fitView(points, angle, { width, height }, insets) {
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const p of points) {
    const v = toView(p.x, p.z, angle);
    const up = v.back * GROUND_TILT;
    left = Math.min(left, v.right - CAMP_SIDE);
    right = Math.max(right, v.right + CAMP_SIDE);
    bottom = Math.min(bottom, up - CAMP_BELOW);
    top = Math.max(top, up + CAMP_ABOVE);
  }
  const free = Math.max(1, height - insets.top - insets.bottom);
  const perPixel = Math.max(
    (right - left) / width, (top - bottom) / free, (2 * CLOSEST) / height,
  );
  // The free area is centered lower than the screen when the top inset is larger.
  const up = (top + bottom) / 2 + ((insets.top - insets.bottom) / 2) * perPixel;
  return {
    ...fromView((left + right) / 2, up / GROUND_TILT, angle),
    halfHeight: (perPixel * height) / 2,
  };
}
