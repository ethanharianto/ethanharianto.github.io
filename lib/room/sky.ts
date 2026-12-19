const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "numeric", hourCycle: "h23" });

/** Hour of day in New York, fractional (2:30am → 2.5). */
export function nycHour(ms: number): number {
  const parts = fmt.formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return get("hour") + get("minute") / 60;
}

const ramp = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** 1 = full night (9pm–5am), 0 = full day (8am–5pm). */
export const nightness = (hour: number) => Math.max(ramp(17, 21, hour), 1 - ramp(5, 8, hour));
