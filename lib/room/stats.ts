/** Frame times over a sliding window, for the debug view. */
export class FrameStats {
  private ms: number[] = [];
  private size: number;
  constructor(size = 120) {
    this.size = size;
  }
  push(ms: number) {
    this.ms.push(ms);
    if (this.ms.length > this.size) this.ms.shift();
  }
  private pct(p: number) {
    const s = [...this.ms].sort((a, b) => a - b);
    return s[Math.max(0, Math.ceil(p * s.length) - 1)] ?? 0;
  }
  /** The samples in the window, oldest first. */
  get recent(): readonly number[] { return this.ms; }
  get p50() { return this.pct(0.5); }
  get p95() { return this.pct(0.95); }
  get fps() { return this.ms.length ? 1000 / (this.ms.reduce((a, b) => a + b, 0) / this.ms.length) : 0; }
}
