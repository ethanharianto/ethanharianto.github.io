export interface WeatherReport {
  ts: string;
  temperature: number;
  condition: string;
}

/** WMO weather codes, as ranges. */
const CONDITIONS: [from: number, to: number, label: string][] = [
  [0, 1, "CLEAR"],
  [2, 3, "CLOUDY"],
  [45, 48, "FOG"],
  [51, 57, "DRIZZLE"],
  [61, 67, "RAIN"],
  [71, 77, "SNOW"],
  [80, 82, "RAIN"],
  [85, 86, "SNOW"],
  [95, 99, "STORM"],
];

/** Open-Meteo `current` block (unixtime) to a report, or null if any field is off. */
export function toReport(json: unknown): WeatherReport | null {
  const current = (json as { current?: Record<string, unknown> } | null)?.current;
  const { time, temperature_2m: temperature, weather_code: code } = current ?? {};
  if (typeof time !== "number" || typeof temperature !== "number" || typeof code !== "number") return null;
  const date = new Date(time * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return {
    ts: date.toISOString(),
    temperature,
    condition: CONDITIONS.find(([from, to]) => code >= from && code <= to)?.[2] ?? "",
  };
}

const HOUR = 3_600_000;

/** A report under 28h old with a real temperature; anything else is not shown. */
export function isFresh(r: WeatherReport, now: number) {
  const age = now - Date.parse(r.ts);
  return age >= -HOUR / 12 && age < 28 * HOUR && Number.isFinite(r.temperature);
}

/** What the window shows. Untrusted or stale weather is a dry night. */
export function precipitation(r: WeatherReport | null, now: number): "rain" | "snow" | "none" {
  if (!r || !isFresh(r, now)) return "none";
  if (r.condition === "SNOW") return "snow";
  return ["RAIN", "DRIZZLE", "STORM"].includes(r.condition) ? "rain" : "none";
}
