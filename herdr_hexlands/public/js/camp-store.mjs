// Remembers which site each camp stands on, so a reload does not move the camps that
// stayed when others closed. Pure: the storage comes from outside.

const STORAGE_KEY = "herdr-hexlands:camps";
// Far more than herdr will ever have open; a corrupted index beyond it would make
// the generator build an endless land.
const MAX_SITE = 400;

/** The saved camps of this landscape: Map<camp id, site index>. */
export function loadCamps(storage, seed) {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY));
    if (saved.seed !== seed) return new Map();
    return new Map(Object.entries(saved.sites).filter(
      ([, site]) => Number.isInteger(site) && site >= 0 && site < MAX_SITE,
    ));
  } catch {
    return new Map(); // nothing saved, or unreadable: the camps are placed afresh
  }
}

export function saveCamps(storage, seed, camps) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ seed, sites: Object.fromEntries(camps) }));
  } catch {
    // full or blocked: the camps still stay put until the page closes
  }
}
