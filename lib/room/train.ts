/** Seconds a train takes to cross the window. */
export const PASS = 9;
const FIRST = 8;

/** Deterministic 0..1 noise for the kth gap. */
const noise = (k: number) => {
  const x = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Where the elevated train is at `t` seconds after the room opened: 0..1 across, or null between trains. */
export function trainAt(t: number): number | null {
  let start = FIRST;
  for (let k = 1; start <= t; k++) {
    if (t < start + PASS) return (t - start) / PASS;
    start += 70 + 50 * noise(k);
  }
  return null;
}
