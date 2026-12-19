import { test } from "node:test";
import assert from "node:assert/strict";
import { signLine } from "../lib/ride/sign.ts";
import { toReport } from "../lib/ride/weather.ts";

const now = Date.parse("2026-12-19T12:00:00Z");
const report = { ts: "2026-12-19T11:45:00Z", temperature: 0, condition: "CLOUDY" };
const line = (s: number, r: Parameters<typeof signLine>[1]["report"]) =>
  signLine(s, { lead: "Next — Astoria", status: "FDE at Perficient", report: r, now }).text;

test("leads with the stop, then weather, then status, then repeats", () => {
  assert.equal(line(1, report), "NEXT — ASTORIA");
  assert.equal(line(3, report), "NYC 0°C · CLOUDY");
  assert.equal(line(6, report), "FDE AT PERFICIENT");
  assert.equal(line(8.8, report), "NEXT — ASTORIA");
});
test("shows the status instead of weather it cannot trust", () => {
  const bad = [
    null,
    { ...report, ts: "nope" },
    { ...report, temperature: NaN },
    { ...report, ts: "2026-12-18T07:00:00Z" },
    { ...report, ts: "2026-12-19T13:00:00Z" },
  ];
  for (const r of bad) assert.equal(line(3, r), "FDE AT PERFICIENT");
});
test("omits an unknown condition", () => {
  assert.equal(line(3, { ...report, temperature: -0.3, condition: "" }), "NYC 0°C");
});
test("the lamp never goes fully dark", () => {
  for (let s = 0; s < 100; s += 0.1) {
    const { mix } = signLine(s, { lead: "x", status: "y", report, now });
    assert.ok(mix >= 0.15 && mix <= 1);
  }
});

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

import { leadFor } from "../lib/ride/sign.ts";
test("names the stop ahead while moving, the current one while parked", () => {
  const names = ["Stanford", "Pantheon", "Astoria"];
  assert.equal(leadFor(names, { i: 0, f: 0 }), "Stanford");
  assert.equal(leadFor(names, { i: 0, f: 0.1 }), "Next — Pantheon");
  assert.equal(leadFor(names, { i: 0, f: 0.8 }), "Next — Pantheon");
  assert.equal(leadFor(names, { i: 2, f: 0 }), "Astoria");
});
