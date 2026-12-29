import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCamps, saveCamps } from "../herdr_hexlands/public/js/camp-store.mjs";
import { distance } from "../herdr_hexlands/public/js/hex.mjs";
import { campSites } from "../herdr_hexlands/public/js/landscape.mjs";
import { createSettings } from "../herdr_hexlands/public/js/settings.mjs";
import { assignSlots } from "../herdr_hexlands/public/js/world.mjs";

const SEED = 7;
const camp = (id, order = 0) => ({ id: `${id}#${order}`, group: id });
const place = (camps, previous = new Map()) => {
  const highest = Math.max(-1, ...previous.values());
  return assignSlots(camps, previous, campSites(SEED, Math.max(highest + 1, camps.length)));
};
const memory = (items = {}) => ({
  getItem: (k) => items[k] ?? null,
  setItem: (k, v) => { items[k] = v; },
});

test("workspaces that come and go never move the others", () => {
  let open = [];
  let sites = new Map();
  // A fixed shuffle of 40 workspaces opening and closing.
  for (let step = 0; step < 400; step++) {
    const id = `w${(step * 17 + (step * step) % 11) % 40}`;
    open = open.some((c) => c.group === id) ? open.filter((c) => c.group !== id) : [...open, camp(id)];
    const next = place(open, sites);
    assert.equal(new Set(next.values()).size, open.length);
    for (const [k, site] of next) if (sites.has(k)) assert.equal(site, sites.get(k));
    sites = next;
  }
});

test("camps take the innermost free sites, whatever order herdr lists them in", () => {
  const camps = Array.from({ length: 12 }, (_, i) => camp(`w${i}`));
  const sites = place(camps);
  assert.deepEqual([...sites.values()].sort((a, b) => a - b), camps.map((_, i) => i));
  assert.deepEqual(new Map([...place([...camps].reverse())].sort()), new Map([...sites].sort()));
  const closed = sites.get("w3#0");
  sites.delete("w3#0");
  assert.equal(place([...camps.filter((c) => c.group !== "w3"), camp("new")], sites).get("new#0"), closed);
});

test("a workspace's second camp gets the closest free site to its first", () => {
  const camps = [camp("a"), camp("b"), camp("c"), camp("d"), camp("e"), camp("d", 1)];
  const taken = place(camps);
  const sites = campSites(SEED, camps.length);
  const from = (id) => distance(sites[taken.get("d#0")], sites[taken.get(id)]);
  assert.ok(from("d#1") <= from("e#0")); // e chose after it
});

test("a reload keeps every camp where it was", () => {
  const storage = memory();
  const sites = place([camp("a"), camp("b"), camp("c")]);
  sites.delete("a#0"); // closed: a fresh start would move b and c inward
  saveCamps(storage, SEED, sites);
  assert.deepEqual(place([camp("b"), camp("c")], loadCamps(storage, SEED)), sites);
  assert.equal(loadCamps(storage, SEED + 1).size, 0);
});

test("unreadable or absurd saved camps are ignored", () => {
  const key = "herdr-hexlands:camps";
  assert.equal(loadCamps(memory(), SEED).size, 0);
  for (const saved of ["{", "null", "[]", `{"seed":${SEED}}`]) {
    assert.equal(loadCamps(memory({ [key]: saved }), SEED).size, 0);
  }
  const sites = { a: 1e9, b: -1, c: "2", d: 1.5, e: 3 };
  assert.deepEqual(loadCamps(memory({ [key]: JSON.stringify({ seed: SEED, sites }) }), SEED), new Map([["e", 3]]));
});

test("the landscape seed survives a reload and is always a whole number in range", () => {
  const storage = memory();
  createSettings(storage).set("landscape", 4242.4);
  assert.equal(createSettings(storage).get("landscape"), 4242);
  const settings = createSettings(storage);
  for (const [value, kept] of [[0, 1], [1e9, 999999], ["x", 1234]]) {
    settings.set("landscape", value);
    assert.equal(settings.get("landscape"), kept);
  }
});
