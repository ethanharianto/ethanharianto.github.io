import { test } from "node:test";
import assert from "node:assert/strict";
import { TILE, layerShift } from "../lib/ride/parallax.ts";

test("ten times nearer moves ten times as far", () => {
  assert.ok(Math.abs(layerShift(1, 10) / layerShift(1, 100) - 10) < 1e-9);
});
test("stays inside one tile", () => {
  for (const pos of [-3.3, 0, 0.5, 1.5, 6, 999])
    assert.ok(layerShift(pos, 10) >= 0 && layerShift(pos, 10) < TILE);
});
