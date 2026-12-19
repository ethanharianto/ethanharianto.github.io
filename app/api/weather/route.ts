import { NextResponse } from "next/server";

import { toReport } from "@/lib/room/weather";

export const revalidate = 1800;

const ASTORIA =
  "https://api.open-meteo.com/v1/forecast?latitude=40.7644&longitude=-73.9235&current=temperature_2m,weather_code&timeformat=unixtime";

export async function GET() {
  try {
    const res = await fetch(ASTORIA, { signal: AbortSignal.timeout(5000) });
    return NextResponse.json(res.ok ? toReport(await res.json()) : null);
  } catch {
    // The sign falls back to the status line.
    return NextResponse.json(null);
  }
}
