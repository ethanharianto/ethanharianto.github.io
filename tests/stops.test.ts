import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStops } from "../lib/ride/stops.ts";

const projects = [
  { slug: "a", title: "A" },
  { slug: "b", title: "B" },
  { slug: "c", title: "C" },
];

test("runs Stanford to Astoria in the order the slugs are given", () => {
  const stops = buildStops(projects, ["c", "a", "b"], true);
  assert.deepEqual(stops.map((s) => s.id), ["about", "c", "a", "b", "experience", "writing", "contact"]);
  assert.equal(stops[0].name, "Stanford");
  assert.equal(stops.at(-1)?.name, "Astoria");
});
test("skips a project that does not exist", () => {
  const stops = buildStops(projects, ["a", "nope"], true);
  assert.deepEqual(stops.map((s) => s.name), ["Stanford", "A", "Transfer", "Writing", "Astoria"]);
});
test("has no writing stop when nothing is published", () => {
  assert.ok(!buildStops(projects, ["a"], false).some((s) => s.id === "writing"));
});
