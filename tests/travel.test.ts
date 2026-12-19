import { test } from "node:test";
import assert from "node:assert/strict";
import { CYC, DWELL, MOVE, progressForStop, progressFrom, span, travel } from "../lib/ride/travel.ts";

const N = 7;
const at = (u: number) => travel(u / span(N), N);

test("starts parked at the first stop", () => {
  assert.deepEqual(travel(0, N), { i: 0, f: 0, fe: 0, live: 0 });
});
test("ends parked at the last stop", () => {
  const t = travel(1, N);
  assert.equal(t.i, 6);
  assert.equal(t.f, 0);
});
test("the train does not move during a dwell", () => {
  assert.equal(at(CYC + DWELL * 0.99).f, 0);
});
test("the live stop flips at f = 0.39", () => {
  assert.equal(at(DWELL + 0.38 * MOVE).live, 0);
  assert.equal(at(DWELL + 0.4 * MOVE).live, 1);
});
test("jumping to a stop lands parked on it", () => {
  for (let k = 0; k < N; k++) {
    const t = travel(progressForStop(k, N), N);
    assert.deepEqual([t.i, t.f, t.live], [k, 0, k]);
  }
});
test("progress is clamped and follows a changing viewport height", () => {
  assert.equal(progressFrom(0, 2000, 1000), 0);
  assert.equal(progressFrom(500, 2000, 1000), 0.5);
  assert.equal(progressFrom(500, 2000, 900), 500 / 1100);
  assert.equal(progressFrom(5000, 2000, 1000), 1);
  assert.equal(progressFrom(0, 800, 1000), 0);
});
