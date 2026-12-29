// User settings: values, ranges and persistence. No three.js and no DOM in the
// logic — the default instance touches `localStorage`, but `createSettings`
// accepts any storage, which is what makes this testable under Node.

import { BIOMES, VILLAGES } from "./packs/index.mjs";

const STORAGE_KEY = "herdr-hexlands:settings";

const labels = (packs) =>
  Object.fromEntries(Object.entries(packs).map(([name, pack]) => [name, pack.label]));

/**
 * Each setting declares everything the panel needs to draw itself: adding a
 * setting here makes the control appear without touching the HTML.
 */
export const SETTINGS = {
  fontSize: {
    kind: "range", label: "font size",
    min: 10, max: 24, step: 1, default: 13, suffix: "px",
  },
  dragGrabsMap: {
    kind: "toggle", label: "dragging grabs the map", default: false,
  },
  panSpeed: {
    kind: "range", label: "WASD speed",
    min: 0.5, max: 3, step: 0.1, default: 1, suffix: "×",
  },
  zoomSpeed: {
    kind: "range", label: "zoom speed",
    min: 0.5, max: 2, step: 0.1, default: 1, suffix: "×",
  },
  alwaysShowLabels: {
    kind: "toggle", label: "labels always visible", default: false,
  },
  biome: { kind: "choice", label: "biome", default: "meadow", options: labels(BIOMES) },
  village: { kind: "choice", label: "village", default: "human", options: labels(VILLAGES) },
  landscape: {
    kind: "seed", label: "landscape", min: 1, max: 999999, default: 1234,
  },
};

function normalize(key, value) {
  const s = SETTINGS[key];
  if (!s) return undefined;
  if (s.kind === "toggle") return value === true;
  if (s.kind === "choice") return Object.hasOwn(s.options, value) ? value : s.default;
  const n = Number(value);
  if (!Number.isFinite(n)) return s.default;
  const inRange = Math.min(s.max, Math.max(s.min, n));
  return s.kind === "seed" ? Math.round(inRange) : inRange;
}

export function createSettings(storage) {
  const values = {};
  for (const [key, s] of Object.entries(SETTINGS)) values[key] = s.default;

  // Corrupted storage, or storage from an earlier version, must not stop the app
  // from starting: whatever cannot be read simply stays at its default.
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null");
    if (saved && typeof saved === "object") {
      for (const [key, value] of Object.entries(saved)) {
        const v = normalize(key, value);
        if (v !== undefined) values[key] = v;
      }
    }
  } catch {
    // stays at the defaults
  }

  const listeners = new Set();

  function persist() {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(values));
    } catch {
      // localStorage full or blocked: the session goes on, it just isn't persisted
    }
  }

  return {
    read: () => ({ ...values }),
    get: (key) => values[key],
    set(key, value) {
      const v = normalize(key, value);
      if (v === undefined || v === values[key]) return;
      values[key] = v;
      persist();
      for (const fn of listeners) fn(key, v);
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// Storage that keeps nothing: the app runs the same, it just doesn't persist.
const NULL_STORAGE = { getItem: () => null, setItem: () => {} };

// GETTING localStorage needs the try/catch, not just getItem and setItem: with
// "block all cookies" in Chrome, reading window.localStorage throws
// SecurityError — and since that happens while this module is being evaluated,
// main.mjs never got to run and the page stayed stuck on "loading the
// adventurers…" forever. `typeof` alone only guards against the undeclared
// binding, which is the Node case, not against the getter that throws.
function browserStorage() {
  try {
    if (typeof localStorage === "undefined" || !localStorage) return NULL_STORAGE;
    return localStorage;
  } catch {
    return NULL_STORAGE;
  }
}

export const storage = browserStorage();
export const settings = createSettings(storage);
