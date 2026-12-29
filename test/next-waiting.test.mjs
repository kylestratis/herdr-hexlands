import assert from "node:assert/strict";
import { test } from "node:test";
import { createWaitingCycle } from "../herdr_hexlands/public/js/next-waiting.mjs";

const s = (id, status) => ({ id, status });
const visit = (cycle, sessions, times) => Array.from({ length: times }, () => cycle.next(sessions));

test("visits by status order, then list order, then starts again", () => {
  const sessions = [s("i", "idle"), s("d", "done"), s("w", "working"), s("b1", "blocked"), s("b2", "blocked")];
  const cycle = createWaitingCycle(["blocked", "done", "idle"]);
  assert.deepEqual(visit(cycle, sessions, 6), ["b1", "b2", "d", "i", "b1", "b2"]);
});

test("returns null when nothing waits", () => {
  assert.equal(createWaitingCycle(["blocked", "done"]).next([s("i", "idle")]), null);
});

test("a session that becomes blocked is next, even mid-cycle", () => {
  const cycle = createWaitingCycle(["blocked", "done", "idle"]);
  const idle = [s("a", "idle"), s("b", "idle"), s("c", "idle")];
  assert.deepEqual(visit(cycle, idle, 1), ["a"]);
  assert.equal(cycle.next([s("a", "idle"), s("b", "idle"), s("c", "blocked")]), "c");
});

test("a session that worked and finished again counts as new", () => {
  const cycle = createWaitingCycle(["blocked", "done", "idle"]);
  cycle.next([s("a", "done"), s("b", "idle")]);
  cycle.observe([s("a", "working"), s("b", "idle")]);
  assert.equal(cycle.next([s("a", "done"), s("b", "idle")]), "a");
});
