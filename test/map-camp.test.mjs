import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_VIEW_ANGLE, layoutProblems } from "../herdr_hexlands/public/js/slot-format.mjs";
import { FENCE_RADIUS, GATE_SIDE, PIECES, POSTS } from "../herdr_hexlands/public/js/slot.mjs";
import { MARKER_SIZES, markerHeight, topMarkerAt } from "../herdr_hexlands/public/js/marker-layout.mjs";
import { ANCHORS } from "../herdr_hexlands/public/js/routine.mjs";
import { STATES } from "../herdr_hexlands/public/js/status.mjs";
import { GROUND_TILT, HEIGHT_TILT, toView } from "../herdr_hexlands/public/js/view.mjs";

const layout = { pieces: PIECES, posts: POSTS, fenceRadius: FENCE_RADIUS, gateSide: GATE_SIDE };
test("the camp drawing follows its own rules", () => {
  assert.deepEqual(layoutProblems(layout), []);
});

test("the rules report a villager inside furniture and a piece across the fence", () => {
  const table = PIECES.find((p) => p.model === "table");
  const posts = { ...POSTS, campfire: [table, ...POSTS.campfire.slice(1)] };
  assert.match(layoutProblems({ ...layout, posts }).join(), /campfire\[0\]: is inside piece table/);
  const pieces = [...PIECES, { model: "crate", x: 2.6, z: 0, turn: 0, hx: 0.3, hz: 0.3 }];
  assert.deepEqual(layoutProblems({ ...layout, pieces }), ["piece crate: crosses the fence"]);
});

test("no marker hides another one in the same camp, whatever the states", () => {
  const pixels = 26; // per world unit, in the default view of a dozen camps
  const markers = STATES.flatMap((state) => POSTS[ANCHORS[state]].map((post, villager) => {
    const { right, back } = toView(post.x, post.z, INITIAL_VIEW_ANGLE);
    const size = MARKER_SIZES[state];
    const y = (back * GROUND_TILT + markerHeight(state) * HEIGHT_TILT) * pixels;
    return { id: `${state}[${villager}]`, villager, x: right * pixels, y: y + size / 2, size };
  }));
  for (const a of markers) {
    for (const b of markers) {
      if (a.villager === b.villager) continue;
      const apart = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      assert.ok(apart > Math.max(a.size, b.size) / 2 + 2, `${a.id} and ${b.id}: ${apart}`);
    }
  }
});

test("a click on overlapping markers picks the most urgent, then the nearest", () => {
  const markers = [
    { id: "idle", x: 100, y: 100, size: 20, order: 1 },
    { id: "blocked", x: 110, y: 100, size: 30, order: 5 },
    { id: "far", x: 125, y: 100, size: 30, order: 5 },
  ];
  assert.equal(topMarkerAt(markers, 100, 95), "blocked");
  assert.equal(topMarkerAt(markers, 92, 95), "idle");
  assert.equal(topMarkerAt(markers, 122, 85), "far");
  assert.equal(topMarkerAt(markers, 100, 101), null);
});
