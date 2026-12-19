"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";

import { useSiteContent } from "@/components/providers/ContentProvider";
import { Slot } from "@/components/ui/Slot";
import { LineBullet } from "@/components/ui/LineBullet";
import { ride } from "@/lib/copy";
import { LAYERS, layerShift } from "@/lib/ride/parallax";
import { leadFor } from "@/lib/ride/sign";
import { buildStops, type SceneKind, type Stop } from "@/lib/ride/stops";
import { progressForStop, progressFrom, smoothstep, travel } from "@/lib/ride/travel";
import { Scenery } from "./Scenery";
import { StationSign } from "./StationSign";

/** Must match the live-layout media query in globals.css. */
const LIVE = "(scripting: enabled) and (min-height: 560px)";
const SCENES: SceneKind[] = ["suburb", "transit", "queens"];

interface Post {
  slug: string;
  title: string;
  date: string;
}

export function Ride({ posts, caseStudies }: { posts: Post[]; caseStudies: string[] }) {
  const { projects } = useSiteContent();
  const stops = buildStops(projects, ride.projectSlugs, posts.length > 0);
  const n = stops.length;

  const track = useRef<HTMLDivElement>(null);
  const jumpTo = useRef<(k: number) => void>(() => {});
  const [live, setLive] = useState(0);
  const [lead, setLead] = useState(stops[0].name);
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    const el = track.current!;
    const liveLayout = matchMedia(LIVE);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const room = () => el.offsetHeight - innerHeight;
    const topFor = (k: number) => el.offsetTop + progressForStop(k, n) * room();
    let frame = 0;
    let announced = -1;

    const render = () => {
      frame = 0;
      if (!liveLayout.matches) return;
      const t = travel(progressFrom(scrollY - el.offsetTop, el.offsetHeight, innerHeight), n);
      const blend = reduced.matches ? smoothstep(0.3, 0.7, t.f) : t.fe;
      const pos = reduced.matches ? t.live : t.i + blend;
      const vars: Record<string, string | number> = { "--pos": pos };
      for (const [layer, depth] of Object.entries(LAYERS))
        vars[`--shift-${layer}`] = reduced.matches ? "0px" : `${-layerShift(pos, depth)}px`;
      for (const scene of SCENES)
        vars[`--scene-${scene}`] =
          (stops[t.i].scene === scene ? 1 - blend : 0) + (stops[t.i + 1]?.scene === scene ? blend : 0);
      const [outA, outB, inA, inB] = reduced.matches ? [0.3, 0.5, 0.5, 0.7] : [0.05, 0.34, 0.5, 0.95];
      stops.forEach((_, k) => {
        vars[`--o${k}`] = k === t.i ? 1 - smoothstep(outA, outB, t.f) : k === t.i + 1 ? smoothstep(inA, inB, t.f) : 0;
      });
      const window = el.querySelector<HTMLElement>(".ride-window");
      if (window) vars["--sc"] = Math.min(1, Math.max(0.45, window.offsetHeight / 760));
      for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, String(v));

      setLive(t.live);
      setLead(leadFor(stops.map((s) => s.name), t));
      if (t.f === 0 && t.i !== announced) {
        // The first stop is the page itself: nothing to announce on load.
        if (announced !== -1) setAnnounce(`Stop ${t.i + 1} of ${n}: ${stops[t.i].name}`);
        announced = t.i;
      }
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(render);
    };

    /* ── Gliding between stops ─────────────────────────────────── */
    let glide = 0;
    let glideTarget = 0;
    const stopGlide = () => {
      cancelAnimationFrame(glide);
      glide = 0;
    };
    const instant = (top: number) => scrollTo({ top, behavior: "instant" });
    const leg = (to: number, ms: number, ease: (x: number) => number) => {
      const from = scrollY;
      const start = performance.now();
      glideTarget = to;
      const step = (now: number) => {
        const x = Math.min(1, (now - start) / ms);
        instant(from + (to - from) * ease(x));
        glide = x < 1 ? requestAnimationFrame(step) : 0;
      };
      glide = requestAnimationFrame(step);
    };
    jumpTo.current = (k: number) => {
      stopGlide();
      if (reduced.matches || !liveLayout.matches) return instant(topFor(k));
      const here = travel(progressFrom(scrollY - el.offsetTop, el.offsetHeight, innerHeight), n).live;
      if (Math.abs(k - here) > 1) {
        // A long jump plays only the last leg, so the stops in between never flash past.
        instant(topFor(k > here ? k - 1 : k + 1));
        leg(topFor(k), 2600, (x) => 1 - (1 - x) ** 2.4);
      } else {
        const dy = Math.abs(topFor(k) - scrollY);
        const ms = Math.min(2400, Math.max(900, 700 + (dy / innerHeight) * 150));
        leg(topFor(k), ms, (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2));
      }
    };
    const onHand = () => glide && stopGlide();
    const onHidden = () => {
      if (document.hidden && glide) {
        stopGlide();
        instant(glideTarget);
      }
    };

    /* ── Anchors: /about, /experience and /contact redirect here ── */
    const fromHash = () => {
      const k = stops.findIndex((s) => `#${s.id}` === location.hash);
      // In the stacked layout the browser's own anchor scroll is already right.
      if (k < 0 || !liveLayout.matches) return;
      instant(topFor(k));
      // Drop the hash so back/forward restore the scroll position instead of re-jumping.
      history.replaceState(history.state, "", location.pathname + location.search);
    };

    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    const listeners: [EventTarget, string, EventListener][] = [
      [window, "scroll", schedule],
      [window, "resize", schedule],
      [window, "load", schedule],
      [window, "pageshow", schedule],
      [window, "hashchange", fromHash],
      [window, "wheel", onHand],
      [window, "touchstart", onHand],
      [window, "keydown", onHand],
      [document, "visibilitychange", onHidden],
      [liveLayout, "change", schedule],
      [reduced, "change", schedule],
    ];
    for (const [target, type, fn] of listeners) target.addEventListener(type, fn, { passive: true });
    document.fonts?.ready.then(schedule);
    fromHash();
    render();

    return () => {
      ro.disconnect();
      for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
      cancelAnimationFrame(frame);
      stopGlide();
    };
    // Stops only change on a content edit, which reloads the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  const initial: Record<string, string | number> = {
    "--span-screens": n * 1.15 + (n - 1) * 0.85 + 1,
    "--pos": 0,
    "--n": n,
    ...Object.fromEntries(SCENES.map((s) => [`--scene-${s}`, s === stops[0].scene ? 1 : 0])),
    ...Object.fromEntries(stops.map((_, k) => [`--o${k}`, k === 0 ? 1 : 0])),
  };

  return (
    <div ref={track} className="ride" style={initial as CSSProperties}>
      <div className="ride-stage">
        <StationSign lead={lead} status={ride.status} />
        <div className="ride-window" aria-hidden>
          <Scenery />
          <div className="ride-platforms">
            {stops.map((s, k) => (
              <div key={s.id} className="ride-platform" style={{ "--k": k } as CSSProperties}>
                <span className="ride-board">{s.name}</span>
              </div>
            ))}
          </div>
          <div className="ride-scrim" />
        </div>
        <div className="ride-pole" aria-hidden />

        <div className="ride-chapters">
          {stops.map((s, k) => (
            <section
              key={s.id}
              id={s.id}
              aria-label={s.name}
              className="ride-chapter"
              data-live={k === live ? "" : undefined}
              style={{ "--o": `var(--o${k})` } as CSSProperties}
            >
              <p className="ride-meta">
                <LineBullet /> {String(k + 1).padStart(2, "0")} / {String(n).padStart(2, "0")} · {s.name}
              </p>
              <Chapter stop={s} posts={posts} caseStudies={caseStudies} />
            </section>
          ))}
        </div>

        <LineMap stops={stops} live={live} onJump={(k) => jumpTo.current(k)} />
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>
      </div>
    </div>
  );
}

function LineMap({ stops, live, onJump }: { stops: Stop[]; live: number; onJump: (k: number) => void }) {
  return (
    <nav className="ride-map" aria-label="Stops">
      <ol>
        {stops.map((s, k) => (
          <li key={s.id} aria-current={k === live ? "step" : undefined}>
            <a
              href={`#${s.id}`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onJump(k);
              }}
            >
              <span className="ride-dot" aria-hidden />
              <span className="ride-map-count" aria-hidden>
                {String(k + 1).padStart(2, "0")} / {String(stops.length).padStart(2, "0")}{" "}
              </span>
              {s.name}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => {
  const external = /^(https?:|mailto:)/.test(href) || href.endsWith(".pdf");
  const className = "ride-link";
  const body = (
    <>
      {children} <ArrowUpRight size={14} aria-hidden />
    </>
  );
  return external ? (
    <a href={href} className={className} {...(href.startsWith("http") || href.endsWith(".pdf") ? { target: "_blank", rel: "noreferrer" } : {})}>
      {body}
    </a>
  ) : (
    <Link href={href} className={className}>
      {body}
    </Link>
  );
};

function Chapter({ stop, posts, caseStudies }: { stop: Stop; posts: Post[]; caseStudies: string[] }) {
  const { hero, site, projects, experience, sections, contact } = useSiteContent();

  switch (stop.kind) {
    case "origin":
      return (
        <>
          <h1 className="ride-title ride-title-hero">{hero.headline}</h1>
          <Slot slot={hero.lede} className="ride-body" />
          <dl className="ride-facts">
            {hero.evidence.map((e) => (
              <div key={e.k}>
                <dt>{e.k}</dt>
                <dd>{e.v}</dd>
              </div>
            ))}
          </dl>
          <div className="ride-links">
            <Out href={site.resume}>Résumé</Out>
            <Out href="/work">All work</Out>
          </div>
        </>
      );
    case "project": {
      const p = projects.find((x) => x.slug === stop.id)!;
      return (
        <>
          <p className="ride-kicker">{[p.role, p.year].filter(Boolean).join(" · ")}</p>
          <h2 className="ride-title">{p.title}</h2>
          <p className="ride-body">{p.description}</p>
          <p className="ride-tags">{p.tags.slice(0, 5).join(" / ")}</p>
          <div className="ride-links">
            {caseStudies.includes(p.slug) ? <Out href={`/work/${p.slug}`}>Case study</Out> : null}
            {p.github ? <Out href={p.github}>Code</Out> : null}
            {p.demoUrl ? <Out href={p.demoUrl}>Live</Out> : null}
            <Out href="/work">All work</Out>
          </div>
        </>
      );
    }
    case "transfer":
      return (
        <>
          <h2 className="ride-title">
            <Slot slot={sections.experience.title} as="span" />
          </h2>
          <dl className="ride-jobs">
            {experience.map((e) => (
              <div key={e.id}>
                <dt>{e.company}</dt>
                <dd>
                  {e.title} <span>{e.period}</span>
                </dd>
              </div>
            ))}
          </dl>
          <div className="ride-links">
            <Out href="/cv">Full CV</Out>
          </div>
        </>
      );
    case "writing":
      return (
        <>
          <h2 className="ride-title">
            <Slot slot={sections.writing.title} as="span" />
          </h2>
          <ul className="ride-jobs">
            {posts.map((p) => (
              <li key={p.slug}>
                <Link href={`/writing/${p.slug}`} className="ride-link">
                  {p.title}
                </Link>
              </li>
            ))}
          </ul>
          <div className="ride-links">
            <Out href="/writing">All writing</Out>
          </div>
        </>
      );
    case "terminal": {
      const now = experience[0];
      return (
        <>
          <p className="ride-kicker">
            {now.title} · {now.company} · {now.period}
          </p>
          <h2 className="ride-title">
            <Slot slot={contact.headline} as="span" />
          </h2>
          <Slot slot={contact.body} className="ride-body" />
          <div className="ride-links">
            <Out href={`mailto:${site.email}`}>{site.email}</Out>
            <Out href={site.social.github}>GitHub</Out>
            <Out href={site.social.linkedin}>LinkedIn</Out>
            <Out href={site.resume}>Résumé</Out>
          </div>
        </>
      );
    }
  }
}
