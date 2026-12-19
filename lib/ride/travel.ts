/** Screens of scroll spent parked at a stop, and spent moving to the next. */
export const DWELL = 1.15;
export const MOVE = 0.85;
export const CYC = DWELL + MOVE;

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Total screens of scroll for n stops. The last stop has no move. */
export const span = (n: number) => n * DWELL + (n - 1) * MOVE;

export interface Travel {
  /** Stop the train is at, or has just left. */
  i: number;
  /** Progress towards the next stop, linear and eased. */
  f: number;
  fe: number;
  /** Stop whose text is showing. */
  live: number;
}

/** Scroll position is the only state, so reload, reverse and jumps all agree. */
export function travel(progress: number, n: number): Travel {
  const u = Math.min(span(n) - 1e-5, clamp01(progress) * span(n));
  const i = Math.min(n - 1, Math.floor(u / CYC));
  const f = i === n - 1 ? 0 : clamp01((u - i * CYC - DWELL) / MOVE);
  return { i, f, fe: smoothstep(0, 1, f), live: f < 0.39 ? i : i + 1 };
}

export const progressForStop = (k: number, n: number) =>
  k === 0 ? 0 : (k * CYC + DWELL * 0.8) / span(n);

/** Recomputed from live heights each frame: a phone's URL bar changes them mid-scroll. */
export const progressFrom = (scrollY: number, trackHeight: number, viewport: number) =>
  trackHeight <= viewport ? 0 : clamp01(scrollY / (trackHeight - viewport));
