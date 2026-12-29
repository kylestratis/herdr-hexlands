// Pure logic: agent status, character class and layout.
// No three.js dependency — runs the same in the browser and under `node --test`.

// herdr's agent states, the ones that need attention first.
export const STATES = ["blocked", "done", "working", "idle", "unknown"];

// Same colors as the icons in index.html. The quiet
// states have none: a crowd of idle villagers must not draw the eye.
export const STATE_COLORS = { blocked: 0xc0392b, done: 0x1e7e45, working: 0x2471a3 };

export function stateOf(raw) {
  return STATES.includes(raw) ? raw : "unknown";
}

// FNV-1a: hash that is stable across sessions, so the same pane always looks the same.
export function hash(str) {
  let h = 0x811c9dc5;
  const text = String(str);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The one of `list` that belongs to `id`, always the same. */
export function pick(list, id) {
  return list[hash(id) % list.length];
}

// The 4 team colors of the KayKit Medieval Hexagon Pack.
export const KINGDOM_COLORS = ["blue", "green", "red", "yellow"];

// With more than 4 workspaces the colors repeat; telling them apart is left to
// the neighborhood of the regions and to the label with the name.
export function kingdomColorFor(index) {
  return KINGDOM_COLORS[((index % KINGDOM_COLORS.length) + KINGDOM_COLORS.length) % KINGDOM_COLORS.length];
}
