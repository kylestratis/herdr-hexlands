// Where a status marker stands, how big it is and which one is under the pointer.
// Pure: no three.js, no DOM.

// Pixels, at any zoom: the more a state needs attention, the bigger its marker.
export const MARKER_SIZES = { blocked: 36, done: 30, working: 26, idle: 17, unknown: 17 };

// Height above the ground of a villager's head, in world units. Idle ones sit on
// the floor, done ones on a chair.
const SITTING = { idle: 1.15, done: 1.3 };
const STANDING = 1.55;

export function markerHeight(state) {
  return SITTING[state] ?? STANDING;
}

/**
 * `markers` is an iterable of { id, x, y, size, order }: the icon is a square of
 * `size` pixels standing on (x, y). Where several overlap, the one drawn on top
 * (highest `order`) wins, and between equals the nearest. Returns its id or null.
 */
export function topMarkerAt(markers, x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const m of markers) {
    const dx = Math.abs(x - m.x);
    const dy = Math.abs(y - (m.y - m.size / 2));
    if (Math.max(dx, dy) > m.size / 2) continue;
    const distance = Math.hypot(dx, dy);
    if (best && (m.order < best.order || (m.order === best.order && distance >= bestDistance))) continue;
    best = m;
    bestDistance = distance;
  }
  return best?.id ?? null;
}
