import { test } from "node:test";
import assert from "node:assert/strict";
import { toReport, precipitation } from "../lib/room/weather.ts";
import { nycHour, nightness } from "../lib/room/sky.ts";
import { trainAt, PASS } from "../lib/room/train.ts";
import { step, type View } from "../lib/room/inspect.ts";
import { FrameStats } from "../lib/room/stats.ts";

const payload = (time: unknown, temperature_2m: unknown, weather_code: unknown) => ({
  current: { time, temperature_2m, weather_code },
});
test("reads an Open-Meteo response", () => {
  assert.deepEqual(toReport(payload(1797683400, -0.3, 3)), {
    ts: new Date(1797683400000).toISOString(),
    temperature: -0.3,
    condition: "CLOUDY",
  });
  assert.equal(toReport(payload(1797683400, 4, 999))?.condition, "");
});
test("rejects malformed weather", () => {
  for (const bad of [null, "x", {}, payload(1797683400, "4", 3), payload("x", 4, 3), payload(1e20, 4, 3), payload(1, 4, null)])
    assert.equal(toReport(bad), null);
});

const now = Date.parse("2026-12-19T12:00:00Z");
const at = (condition: string, ts = "2026-12-19T11:45:00Z") => ({ ts, temperature: 1, condition });
test("rain, drizzle and storms put water on the glass; snow falls outside", () => {
  for (const c of ["RAIN", "DRIZZLE", "STORM"]) assert.equal(precipitation(at(c), now), "rain");
  assert.equal(precipitation(at("SNOW"), now), "snow");
  assert.equal(precipitation(at("CLOUDY"), now), "none");
});
test("stale or missing weather shows a dry night", () => {
  assert.equal(precipitation(null, now), "none");
  assert.equal(precipitation(at("RAIN", "2026-12-17T00:00:00Z"), now), "none");
  assert.equal(precipitation({ ...at("RAIN"), temperature: NaN }, now), "none");
});

test("reads the hour in New York, across DST", () => {
  assert.equal(nycHour(Date.parse("2026-12-19T07:30:00Z")), 2.5); // EST, UTC-5
  assert.equal(nycHour(Date.parse("2026-07-01T06:00:00Z")), 2); // EDT, UTC-4
});
test("full night from 9pm to 5am, full day 8am to 5pm, ramps between", () => {
  assert.equal(nightness(2), 1);
  assert.equal(nightness(22), 1);
  assert.equal(nightness(12), 0);
  const dusk = nightness(19);
  assert.ok(dusk > 0 && dusk < 1);
  assert.ok(nightness(6.5) > 0 && nightness(6.5) < 1);
});

test("the first train comes early, then every 70 to 120 seconds", () => {
  assert.equal(trainAt(0), null);
  const starts: number[] = [];
  for (let t = 0; t < 900; t += 0.25) {
    const x = trainAt(t);
    if (x !== null && trainAt(t - 0.25) === null) starts.push(t);
  }
  assert.ok(starts[0] >= 6 && starts[0] <= 12, `first at ${starts[0]}`);
  for (let k = 1; k < starts.length; k++) {
    const gap = starts[k] - starts[k - 1];
    assert.ok(gap >= 70 && gap <= 120.5, `gap ${gap}`);
  }
});
test("a pass runs from 0 to 1 and is the same on every call", () => {
  const first = Array.from({ length: 4000 }, (_, k) => k / 4).find((t) => trainAt(t) !== null)!;
  assert.ok(trainAt(first)! < 0.05);
  assert.ok(Math.abs(trainAt(first + PASS / 2)! - 0.5) < 0.05);
  assert.equal(trainAt(first + PASS + 0.1), null);
  assert.equal(trainAt(first + 3), trainAt(first + 3));
});

test("inspecting: go, arrive, return, settle", () => {
  let v: View = { mode: "idle" };
  v = step(v, { type: "open", id: "books" });
  assert.deepEqual(v, { mode: "going", id: "books" });
  v = step(v, { type: "arrived" });
  assert.deepEqual(v, { mode: "open", id: "books" });
  v = step(v, { type: "close" });
  assert.deepEqual(v, { mode: "returning", id: "books" });
  v = step(v, { type: "arrived" });
  assert.deepEqual(v, { mode: "idle" });
});
test("opening another object mid-flight retargets; closing at rest does nothing", () => {
  assert.deepEqual(step({ mode: "going", id: "books" }, { type: "open", id: "records" }), { mode: "going", id: "records" });
  assert.deepEqual(step({ mode: "returning", id: "books" }, { type: "open", id: "books" }), { mode: "going", id: "books" });
  assert.deepEqual(step({ mode: "idle" }, { type: "close" }), { mode: "idle" });
  assert.deepEqual(step({ mode: "open", id: "books" }, { type: "open", id: "books" }), { mode: "open", id: "books" });
  assert.deepEqual(step({ mode: "going", id: "books" }, { type: "close" }), { mode: "returning", id: "books" });
});

test("frame stats report fps and percentiles over the window", () => {
  const s = new FrameStats(10);
  for (const ms of [10, 10, 10, 10, 10, 10, 10, 10, 20, 40]) s.push(ms);
  assert.equal(s.p50, 10);
  assert.equal(s.p95, 40);
  assert.equal(Math.round(s.fps), 71);
  for (let k = 0; k < 10; k++) s.push(16);
  assert.equal(s.p95, 16);
});
test("opening the object already on its way there does not restart the move", () => {
  const v: View = { mode: "going", id: "books" };
  assert.equal(step(v, { type: "open", id: "books" }), v);
});

test("FrameStats.recent keeps the last N samples, oldest first", () => {
  const s = new FrameStats(3);
  for (const ms of [10, 20, 30, 40]) s.push(ms);
  assert.deepEqual([...s.recent], [20, 30, 40]);
});

test("debug layers start with everything on except the wireframe", async () => {
  const { LAYERS, layerDefaults } = await import("../lib/room/layers.ts");
  const d = layerDefaults();
  assert.equal(Object.keys(d).length, LAYERS.length);
  assert.equal(d.wireframe, false);
  assert.ok(LAYERS.filter((l) => l.id !== "wireframe").every((l) => d[l.id]));
});
