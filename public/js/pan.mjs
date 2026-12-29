// Camera pan arithmetic. Pure: no three.js, no DOM — the sign of a drag is
// exactly the kind of thing that gets flipped by accident, and here it stays
// under test.
//
// The convention for both axes is the same as camera.mjs: `forward` is the
// direction the camera looks at, flattened onto the ground plane; `left` is the
// camera's left. Both values are how much to MOVE along those axes.

export const PAN_KEYS = new Set(["w", "a", "s", "d"]);

/**
 * Offset of a drag of `dx`,`dy` pixels.
 *
 * The default is to MOVE THE CAMERA: pulling the pointer to the right takes the
 * camera to the right, and the world slides to the left. `grabMap` flips BOTH
 * axes, making the continent follow the pointer. This is not "going back" to any
 * single previous behavior: camera.mjs before this change was inconsistent
 * between the axes — the horizontal one grabbed the map, but the vertical one
 * moved the camera — and it was that inconsistency the user felt as an
 * "inverted mouse". There is no regression on the vertical axis here; it is the
 * old horizontal axis that became the reference for both.
 */
export function dragOffset(dx, dy, scale, grabMap) {
  const sign = grabMap ? 1 : -1;
  return {
    // going right on screen means moving in the negative direction of `left`
    // (sign is already -1 by default, so `dx` is NOT negated again here —
    // negating twice is the classic sign bug this module exists to prevent).
    // The `|| 0` turns a -0 (when dx is 0 and sign is -1) into 0: without it,
    // `assert.equal` complains because -0 and 0 don't pass Object.is.
    left: (sign * dx * scale) || 0,
    // going down on screen means moving in the negative direction of `forward`
    forward: (sign * dy * scale) || 0,
  };
}

/**
 * Offset of the pan keys over `dt` seconds.
 *
 * Normalizes the diagonal: without it, W+A would move √2 times faster than W
 * alone, the classic "faster diagonal" you can feel while playing.
 */
export function keyboardOffset(keys, dt, unitsPerSecond) {
  let forward = 0;
  let left = 0;
  if (keys.has("w")) forward += 1;
  if (keys.has("s")) forward -= 1;
  if (keys.has("a")) left += 1;
  if (keys.has("d")) left -= 1;

  const magnitude = Math.hypot(forward, left);
  if (magnitude === 0) return { forward: 0, left: 0 };

  const step = (unitsPerSecond * dt) / magnitude;
  return { forward: forward * step, left: left * step };
}
