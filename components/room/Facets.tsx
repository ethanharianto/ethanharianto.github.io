"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";

import { useSiteContent } from "@/components/providers/ContentProvider";
import { Slot } from "@/components/ui/Slot";
import { LineBullet } from "@/components/ui/LineBullet";
import { room } from "@/lib/copy";

/**
 * The facets of the room. Each renders once as a section of the plain
 * page, and again as the body of its object's panel in the room, so the
 * room never holds a word the plain page doesn't.
 */

export const Out = ({ href, children }: { href: string; children: React.ReactNode }) => {
  const external = /^(https?:|mailto:)/.test(href) || href.endsWith(".pdf");
  const body = (
    <>
      {children} <ArrowUpRight size={14} aria-hidden />
    </>
  );
  return external ? (
    <a href={href} className="f-link" {...(href.startsWith("http") || href.endsWith(".pdf") ? { target: "_blank", rel: "noreferrer" } : {})}>
      {body}
    </a>
  ) : (
    <Link href={href} className="f-link">
      {body}
    </Link>
  );
};

export const Kicker = ({ children }: { children: React.ReactNode }) => (
  <p className="f-meta">
    <LineBullet /> {children}
  </p>
);

export function Who({ heading: H = "h2" }: { heading?: "h2" | "h3" }) {
  const { hero, site } = useSiteContent();
  return (
    <>
      {room.portrait ? (
        <figure className="f-polaroid">
          <Image src={room.portrait} alt="Ethan Harianto" width={360} height={420} />
        </figure>
      ) : null}
      <H className="f-title f-title-hero">{hero.headline}</H>
      <Slot slot={hero.lede} className="f-body" />
      <dl className="f-facts">
        {hero.evidence.map((e) => (
          <div key={e.k}>
            <dt>{e.k}</dt>
            <dd>{e.v}</dd>
          </div>
        ))}
      </dl>
      <div className="f-links">
        <Out href={site.resume}>Résumé</Out>
        <Out href="/cv">CV</Out>
      </div>
    </>
  );
}

export function Books({
  heading: H = "h2",
  selected,
  onSelect,
}: {
  heading?: "h2" | "h3";
  selected?: number;
  onSelect?: (k: number) => void;
}) {
  return (
    <>
      <H className="f-title">On the shelf.</H>
      <ol className="f-shelf">
        {room.books.map((b, k) => (
          <li key={b.id} aria-current={k === selected ? "true" : undefined}>
            {onSelect ? (
              <button type="button" onClick={() => onSelect(k)} aria-pressed={k === selected}>
                <cite>{b.title}</cite> <span>{b.author}</span>
              </button>
            ) : (
              <p>
                <cite>{b.title}</cite> <span>{b.author}</span>
              </p>
            )}
            <Slot slot={b.note} className="f-note" />
          </li>
        ))}
      </ol>
    </>
  );
}

const embed = (url: string) => url.replace("open.spotify.com/", "open.spotify.com/embed/");

export function Records({ heading: H = "h2" }: { heading?: "h2" | "h3" }) {
  return (
    <>
      <H className="f-title">On the turntable.</H>
      <ol className="f-shelf">
        {room.records.map((r) => (
          <li key={r.id}>
            <p>
              <cite>{r.artist}</cite> {r.pick ? <span>{r.pick}</span> : null}
            </p>
            <Slot slot={r.note} className="f-note" />
            {r.spotifyUrl ? (
              <iframe
                title={`${r.artist} on Spotify`}
                src={embed(r.spotifyUrl)}
                width="100%"
                height="152"
                loading="lazy"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                className="f-player"
              />
            ) : null}
          </li>
        ))}
      </ol>
    </>
  );
}

export function Photos({ heading: H = "h2" }: { heading?: "h2" | "h3" }) {
  return (
    <>
      <H className="f-title">New York, through the lens.</H>
      <div className="f-photos">
        {room.photos.map((p) => (
          <figure key={p.src}>
            <Image src={p.src} alt={p.alt} width={800} height={1000} sizes="(max-width: 767px) 100vw, 33vw" />
            {p.caption ? <figcaption>{p.caption}</figcaption> : null}
          </figure>
        ))}
      </div>
    </>
  );
}

export function Work({ heading: H = "h2", caseStudies }: { heading?: "h2" | "h3"; caseStudies: string[] }) {
  const { projects, experience, sections } = useSiteContent();
  const picks = ["pantheon-webrtc", "rl-prompt-compression", "veridian"]
    .map((slug) => projects.find((p) => p.slug === slug))
    .filter((p) => p !== undefined);
  return (
    <>
      <H className="f-title">At the workbench.</H>
      <ul className="f-work">
        {picks.map((p) => (
          <li key={p.slug}>
            <p className="f-kicker">{[p.role, p.year].filter(Boolean).join(" · ")}</p>
            <p className="f-work-title">
              {caseStudies.includes(p.slug) ? <Link href={`/work/${p.slug}`}>{p.title}</Link> : p.title}
            </p>
            <p className="f-body">{p.description}</p>
            <p className="f-tags">{p.tags.slice(0, 5).join(" / ")}</p>
          </li>
        ))}
      </ul>
      <p className="f-kicker f-gap">
        <Slot slot={sections.experience.title} as="span" />
      </p>
      <dl className="f-jobs">
        {experience.map((e) => (
          <div key={e.id}>
            <dt>{e.company}</dt>
            <dd>
              {e.title} <span>{e.period}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="f-links">
        <Out href="/work">All work</Out>
        <Out href="/cv">Full CV</Out>
      </div>
    </>
  );
}

export function Contact({ heading: H = "h2" }: { heading?: "h2" | "h3" }) {
  const { site, contact } = useSiteContent();
  return (
    <>
      <H className="f-title">
        <Slot slot={contact.headline} as="span" />
      </H>
      <Slot slot={contact.body} className="f-body" />
      <div className="f-links">
        <Out href={`mailto:${site.email}`}>{site.email}</Out>
        <Out href={site.social.github}>GitHub</Out>
        <Out href={site.social.linkedin}>LinkedIn</Out>
        <Out href={site.resume}>Résumé</Out>
      </div>
    </>
  );
}

/** The page under the room: everything in it, readable without WebGL or JS. */
export function Plain({ caseStudies }: { caseStudies: string[] }) {
  const sections = [
    { id: "who", label: "Who", body: <Who /> },
    { id: "books", label: "Reading", body: <Books /> },
    { id: "music", label: "Listening", body: <Records /> },
    ...(room.photos.length ? [{ id: "photos", label: "Photographs", body: <Photos /> }] : []),
    { id: "work", label: "Work", body: <Work caseStudies={caseStudies} /> },
    { id: "contact", label: "Contact", body: <Contact /> },
  ];
  return (
    <div id="plain">
      {sections.map((s) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-k`} className="f-chapter">
          <div id={`${s.id}-k`}>
            <Kicker>{s.label}</Kicker>
          </div>
          {s.body}
        </section>
      ))}
    </div>
  );
}
