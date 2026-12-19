"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { X } from "lucide-react";

import { useSiteContent } from "@/components/providers/ContentProvider";
import { room } from "@/lib/copy";
import { step } from "@/lib/room/inspect";
import { LAYERS, layerDefaults, type LayerId } from "@/lib/room/layers";
import { nightness, nycHour } from "@/lib/room/sky";
import { precipitation, isFresh, type WeatherReport } from "@/lib/room/weather";
import type { ObjectId, RoomHandle } from "./scene";
import { Books, Contact, Kicker, Photos, Records, Who, Work } from "./Facets";

const OBJECTS: { id: ObjectId; label: string; hover: string }[] = [
  { id: "corkboard", label: "Corkboard", hover: "Corkboard — who I am" },
  { id: "books", label: "Books", hover: `Books — ${room.books.length}` },
  { id: "records", label: "Records", hover: `Records — ${room.records.length}` },
  ...(room.photos.length ? [{ id: "camera" as const, label: "Camera", hover: "Camera — photographs" }] : []),
  { id: "workbench", label: "Workbench", hover: "Workbench — what I build" },
  { id: "window", label: "Window", hover: "Window — Astoria, right now" },
];
const PANEL_PX = 440;

const nycTime = (ms: number) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(ms);

/** Why the 3D room can't run here, or null if it can. */
function unsupported(): string | null {
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return "low-memory";
  const probe = document.createElement("canvas").getContext("webgl2");
  if (!probe) return "no-webgl2";
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  return null;
}

export function Room({ caseStudies }: { caseStudies: string[] }) {
  const { hero, projects } = useSiteContent();
  const [view, dispatch] = useReducer(step, { mode: "idle" });
  const [mode, setMode] = useState<"loading" | "live" | "still">("loading");
  const [book, setBook] = useState(0);
  const [debug, setDebug] = useState(false);
  const [report, setReport] = useState<WeatherReport | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const debugEl = useRef<HTMLDivElement>(null);
  const statsEl = useRef<HTMLPreElement>(null);
  const graphEl = useRef<HTMLCanvasElement>(null);
  const [layers, setLayers] = useState(layerDefaults);
  const [available, setAvailable] = useState<LayerId[]>([]);
  const label = useRef<HTMLDivElement>(null);
  const handle = useRef<RoomHandle | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const weatherP = useRef<Promise<WeatherReport | null>>(Promise.resolve(null));

  const openId = (view.mode === "going" || view.mode === "open" ? view.id : null) as ObjectId | null;
  const openIdRef = useRef(openId);
  openIdRef.current = openId;

  // weather and clock for the window
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    weatherP.current = fetch("/api/weather")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    weatherP.current.then(setReport);
    return () => clearInterval(t);
  }, []);

  // build the room; weather that takes longer than 600ms shows on the next visit
  useEffect(() => {
    if (now === null) return;
    const why = unsupported();
    if (why) {
      setMode("still");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const scene = import("./scene");
        const late = new Promise<null>((r) => setTimeout(() => r(null), 600));
        const [{ createRoom }, report, assets] = await Promise.all([
          scene,
          Promise.race([weatherP.current, late]),
          scene.then((m) => m.loadAssets()),
          document.fonts.ready,
        ]);
        if (cancelled || !host.current) return;
        const css = getComputedStyle(document.documentElement);
        const picks = ["pantheon-webrtc", "rl-prompt-compression", "veridian"]
          .map((s) => projects.find((p) => p.slug === s))
          .filter((p) => p !== undefined);
        handle.current = createRoom({
          host: host.current,
          assets,
          debug: { root: debugEl.current!, stats: statsEl.current!, graph: graphEl.current! },
          reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
          // ?weather=rain|snow|none previews a sky, for testing
          weather: (new URLSearchParams(location.search).get("weather") as "rain" | "snow" | "none" | null) ?? precipitation(report, Date.now()),
          // ?hour=0..23 previews another time of day, for testing
          night: nightness(Number(new URLSearchParams(location.search).get("hour") ?? nycHour(Date.now()))),
          books: room.books.map((b) => ({ title: b.title, author: b.author, note: b.note.text })),
          records: room.records.map((r) => r.artist),
          projects: picks.map((p) => ({ title: p.title, tags: p.tags })),
          hasCamera: room.photos.length > 0,
          portrait: room.portrait,
          fonts: { serif: css.getPropertyValue("--font-newsreader") || "serif", mono: css.getPropertyValue("--font-geist-mono") || "monospace" },
          on: {
            pick: (id) => (id ? open(id, null) : dispatch({ type: "close" })),
            hover: (id, x, y) => {
              const el = label.current!;
              el.hidden = !id;
              if (!id) return;
              el.textContent = OBJECTS.find((o) => o.id === id)?.hover ?? id;
              el.style.transform = `translate(${x + 14}px, ${y + 18}px)`;
            },
            arrived: () => dispatch({ type: "arrived" }),
          },
        });
        setMode("live");
        setAvailable(handle.current.layers);
        setLayers(layerDefaults());
        if (openIdRef.current) handle.current.focus(openIdRef.current, cover());
      } catch (err) {
        console.error("The room could not be built; showing the still.", err);
        if (!cancelled) setMode("still");
      }
    })();
    return () => {
      cancelled = true;
      handle.current?.dispose();
      handle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now === null]);

  // what the panel hides: a side panel on desktop, a bottom sheet on phones
  function cover() {
    return matchMedia("(min-width: 900px)").matches ? { x: PANEL_PX, y: 0 } : { x: 0, y: panel.current?.offsetHeight ?? 0 };
  }

  function open(id: ObjectId, from: HTMLElement | null) {
    // opened from the canvas: return focus to the matching dock button
    opener.current = from ?? document.querySelector<HTMLElement>(`.room-dock [data-id="${id}"]`);
    dispatch({ type: "open", id });
  }

  // drive the camera from the view state
  useEffect(() => {
    const h = handle.current;
    h?.state(view.mode === "idle" ? "idle" : `${view.mode} ${view.id}`);
    if (view.mode === "going") {
      h?.focus(view.id as ObjectId, cover());
      if (view.id === "books") h?.pickBook(book);
    }
    if (view.mode === "returning") h?.focus(null, { x: 0, y: 0 });
    // no room to tween: settle at once
    if (!h && (view.mode === "going" || view.mode === "returning")) dispatch({ type: "arrived" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // focus into the panel on open, back to the opener on close
  useEffect(() => {
    if (openId) panel.current?.focus();
    else opener.current?.focus?.();
  }, [openId]);

  // Escape closes, D toggles the debug view, arrows turn books
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, [contenteditable]");
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        if (debug) setDebug(false);
        else dispatch({ type: "close" });
      } else if (e.key.toLowerCase() === "d" && mode === "live") setDebug((d) => !d);
      else if (openId === "books" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        const n = room.books.length;
        const k = (book + (e.key === "ArrowRight" ? 1 : n - 1)) % n;
        setBook(k);
        handle.current?.pickBook(k);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [debug, mode, openId, book]);

  useEffect(() => handle.current?.setDebug(debug), [debug]);

  const selectBook = (k: number) => {
    setBook(k);
    handle.current?.pickBook(k);
  };
  const weatherLine =
    report && now !== null && isFresh(report, now) ? `${Math.round(report.temperature)}°C${report.condition ? ` · ${report.condition.toLowerCase()}` : ""}` : null;

  return (
    <section className="room" data-mode={mode} data-open={openId ? "" : undefined} data-debug={debug ? "" : undefined} aria-labelledby="room-name">
      <div className="room-still" aria-hidden>
        <span className="room-needle" />
      </div>
      <div ref={host} className="room-canvas" />
      <div ref={label} className="room-label" hidden aria-hidden />
      <div ref={debugEl} className="room-debug" hidden role="region" aria-label="How this room is rendered" data-lenis-prevent>
        <p className="room-debug-title">How this is made</p>
        <pre ref={statsEl} />
        <canvas ref={graphEl} width={240} height={44} aria-label="Frame times, last two seconds" role="img" />
        <ul className="room-layers">
          {LAYERS.filter((l) => available.includes(l.id)).map((l) => (
            <li key={l.id}>
              <button
                type="button"
                aria-pressed={layers[l.id]}
                onClick={() => {
                  const on = !layers[l.id];
                  setLayers((x) => ({ ...x, [l.id]: on }));
                  handle.current?.setLayer(l.id, on);
                }}
              >
                <span className="room-layer-name">{l.label}</span>
                <span className="room-layer-what">{l.what}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="room-debug-note">Three.js, written by hand. Switch a layer off to see what it adds. D or Esc to close.</p>
      </div>

      <div className="room-overlay">
        <p className="room-where">
          Astoria, Queens{now !== null ? ` · ${nycTime(now)}` : ""}
          {weatherLine ? ` · ${weatherLine}` : ""}
        </p>
        <h1 id="room-name" className="room-name">
          Ethan Harianto
        </h1>
        <p className="room-line">{hero.headline}</p>
        <a href="#plain" className="room-skip">
          Skip the room ↓
        </a>
      </div>

      <nav className="room-dock" aria-label="Things in the room">
        {OBJECTS.map((o) => (
          <button key={o.id} type="button" data-id={o.id} aria-pressed={openId === o.id} onClick={(e) => (openId === o.id ? dispatch({ type: "close" }) : open(o.id, e.currentTarget))}>
            {o.label}
          </button>
        ))}
        {mode === "live" ? (
          <button type="button" className="room-hint" aria-pressed={debug} aria-keyshortcuts="D" onClick={() => setDebug((d) => !d)}>
            D · how it’s made
          </button>
        ) : null}
      </nav>

      {openId ? (
        <div ref={panel} className="room-panel" data-lenis-prevent tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby="room-panel-title">
          <button type="button" className="room-close" onClick={() => dispatch({ type: "close" })} aria-label="Back to the room">
            <X size={18} aria-hidden /> <span>Esc</span>
          </button>
          <div id="room-panel-title" className="sr-only">
            {OBJECTS.find((o) => o.id === openId)?.label}
          </div>
          <PanelBody id={openId} book={book} onBook={selectBook} caseStudies={caseStudies} now={now} weather={weatherLine} />
        </div>
      ) : null}
    </section>
  );
}

function PanelBody({
  id,
  book,
  onBook,
  caseStudies,
  now,
  weather,
}: {
  id: ObjectId;
  book: number;
  onBook: (k: number) => void;
  caseStudies: string[];
  now: number | null;
  weather: string | null;
}) {
  switch (id) {
    case "corkboard":
      return (
        <>
          <Kicker>Corkboard</Kicker>
          <Who />
          <div className="f-gap">
            <Contact heading="h3" />
          </div>
        </>
      );
    case "books":
      return (
        <>
          <Kicker>Books · ← → to browse</Kicker>
          <Books selected={book} onSelect={onBook} />
        </>
      );
    case "records":
      return (
        <>
          <Kicker>Records</Kicker>
          <Records />
        </>
      );
    case "camera":
      return (
        <>
          <Kicker>Camera</Kicker>
          <Photos />
        </>
      );
    case "workbench":
      return (
        <>
          <Kicker>Workbench</Kicker>
          <Work caseStudies={caseStudies} />
        </>
      );
    case "window":
      return (
        <>
          <Kicker>Window</Kicker>
          <h2 className="f-title">
            Astoria, {now !== null ? nycTime(now) : "tonight"}.
          </h2>
          <p className="f-body">
            {weather ? `${weather[0].toUpperCase()}${weather.slice(1)} outside. ` : ""}The N and W run on the elevated tracks over 31st Street, so every few minutes one passes at the height of the window.
          </p>
          <p className="f-tags">Live weather from Open-Meteo, refreshed every 30 minutes. The sky follows the hour in New York.</p>
        </>
      );
  }
}
