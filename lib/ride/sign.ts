import type { WeatherReport } from "./weather.ts";
import { smoothstep } from "./travel.ts";

const LINE = 2.6;
const HOUR = 3_600_000;

function isFresh(r: WeatherReport, now: number) {
  const age = now - Date.parse(r.ts);
  return age >= -HOUR / 12 && age < 28 * HOUR && Number.isFinite(r.temperature);
}

/** First line of the sign: the stop you're at, or the one ahead while moving. */
export const leadFor = (names: string[], t: { i: number; f: number }) =>
  t.f > 0 ? `Next — ${names[t.i + 1]}` : names[t.i];

/** The sign's three-line loop: where you are, NYC weather, status. `mix` is lamp brightness. */
export function signLine(
  seconds: number,
  { lead, status, report, now }: { lead: string; status: string; report: WeatherReport | null; now: number },
) {
  const phase = seconds % LINE;
  const weather =
    report && isFresh(report, now)
      ? [`NYC ${Math.round(report.temperature)}°C`, report.condition].filter(Boolean).join(" · ")
      : status;
  const text = [lead, weather, status][Math.floor(seconds / LINE) % 3].toUpperCase();
  const mix = 0.15 + 0.85 * smoothstep(0, 0.35, phase) * (1 - smoothstep(LINE - 0.35, LINE, phase));
  return { text, mix };
}
