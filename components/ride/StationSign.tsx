"use client";

import { useEffect, useRef, useState } from "react";

import { signLine } from "@/lib/ride/sign";
import type { WeatherReport } from "@/lib/ride/weather";

/** The lit sign over the window. Decorative: every word on it is also in the page. */
export function StationSign({ lead, status }: { lead: string; status: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState<WeatherReport | null>(null);
  const [text, setText] = useState(lead.toUpperCase());

  useEffect(() => {
    fetch("/api/weather")
      .then((r) => (r.ok ? r.json() : null))
      .then(setReport)
      .catch(() => setReport(null));
  }, []);

  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let id = 0;
    const tick = (now: number) => {
      const line = signLine((now - start) / 1000, { lead, status, report, now: Date.now() });
      setText(line.text);
      ref.current?.style.setProperty("--lamp", String(still ? 1 : line.mix));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [lead, status, report]);

  return (
    <div ref={ref} className="ride-sign" aria-hidden>
      {text}
    </div>
  );
}
