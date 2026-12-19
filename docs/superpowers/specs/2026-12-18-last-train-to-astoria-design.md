# Last Train to Astoria — design

## Intent
Ethan's site is stale in both look and content: it still reads "graduating Stanford '26", the hero lede and "looking for" are blank, and Perficient and NYC appear nowhere. The current look, a "reward curve" ML motif, has been reverted twice. Ethan asked for something imaginative, not a restyle.

The homepage becomes **a night train ride from Stanford to Astoria**. Scrolling down moves the train sideways across a city drawn in code. Each stop is a chapter: the projects, the jobs, and the last stop, New York and Perficient. A lit station sign above the stage names each stop and, between stops, shows live NYC weather and Ethan's status. It says *a real person, mid-move, who has shipped things along the way*. It still has to show technical depth inside 30 seconds of a recruiter's attention.

## Goals
- The homepage is a scroll-driven ride with discrete stops, using the `horizontal-scroll-scenes` state machine (MengTo/Skills).
- Layered parallax scenery where depth sets speed (`endless-riding-parallax`).
- A station sign with honest live data (`animate-a-station-sign`), rebuilt in DOM/CSS rather than Three.js.
- All copy up to date and every TODO slot drafted.
- `ui/no-ai-design-slop` as the review gate.

## Non-goals
- No Three.js, WebGL, GSAP or any new dependency. The skill's own demo is vanilla DOM, CSS and inline SVG, and that is enough.
- The inner pages (`/work`, `/writing`, `/cv`, `/now`, `/uses`, case studies) don't get the ride. They get the sign typography and line marker only.
- No real MTA branding: no MTA logo, no real N/W bullet, no copied signage system. The line is Ethan's own.
- The stashed admin/CMS work stays untouched.

## Anti-goals
- A gimmick that hides the facts. Every stop's text must be readable at rest, without hunting.
- Scroll-jacking. Native scroll is the only input (skill rules 1–2).
- A trip that breaks on reload, a scrollbar drag, the back button or keyboard.
- Copy that sounds like a template.

## Approaches considered
- **3: Last Train to Astoria** — *picked by Ethan*.
- 1: Cross-Section, the four layers as a core sample. Not picked.
- 2: Field Report, incident reports with a scan beam. Not picked.
- Within 3: Three.js scenery vs DOM/SVG. **DOM/SVG**: no new dependency, much lighter, and the skill's state machine is renderer-agnostic.

## Design

### The ride (`components/ride/*`, new; replaces the homepage sections)
- **Track:** a native-scroll div, `(SPAN + 1) * 100vh` tall. **Stage:** `position: fixed`, full viewport.
- **State:** one pure `travel(scrollProgress)` → `{i, dwell, move}`, ported from the skill as-is (`DWELL 1.15`, `MOVE 0.85`). Everything on screen is written from that triple: no stored "current stop", and it renders on `scroll`, `resize`, `load`, `pageshow` and `fonts.ready`.
- **View:** from inside the car, looking out the window. A dark window frame and seat-back silhouette sit in the foreground. Behind the glass, 4 SVG layers: near track pylons and platform (fast), mid-rise buildings, a far skyline (slow), and sky with stars. During a *move*, the layers translate at depth-scaled speeds with a little motion blur on the near layer. During a *dwell*, the train sits at a platform, the platform sign is lit, and the chapter text is on the window glass as a reflection-style panel.
- **Scenery changes along the line:** the first stops are low and suburban (Palo Alto palms, low roofs). The middle stops are abstract and in transit. The last stops show the elevated track over Queens and the Manhattan skyline across the river. All of it is drawn in code from generic shapes, with a seeded tile reuse per the parallax skill.
- **Transition:** pan mode (skill rule 5 alternative), because a train pulling away *is* a pan. No burn wipe.
- **Line map index** along the bottom: dots per stop, the current one lit, `aria-current="step"`, real links that glide (skill rule 9: fast-skip plays only the last move). On mobile, only the current row shows: `03 / 07 Veridian`.

### Stops (draft order)
1. **Stanford** — origin. Headline "Someone has to fix it. Why not me?", lede, and the résumé link.
2. **Pantheon Conversational Stack** — WebRTC STT→LLM→TTS→lip-sync, Hong Kong.
3. **RL Prompt Compression**.
4. **Veridian**.
5. **Transfer: experience** — Pantheon Lab, Develop for Good, and the Stanford PinCS Lab as transfer lines on one platform.
6. **Writing** — the three latest posts as posters on the platform wall.
7. **Astoria** — terminal. Perficient, Associate Forward Deployed Engineer, from Sep 28, 2026, plus contact (email, GitHub, LinkedIn).

Each stop links out to its full page (`/work/[slug]`, `/cv`, `/writing`).

### Station sign (`components/ride/StationSign.tsx`)
- A lightbox housing at the top of the stage: dark back, a recessed luminous panel, a dot-matrix text mask (a CSS radial-gradient dot grid over the glyphs), a soft halo and spill.
- At a dwell it shows the stop name. While moving it shows `NEXT — <stop>`, then cycles to `NYC 4°C · CLOUDY`, then `STATUS · JOINING PERFICIENT 09.28`. Choreography comes from the skill's `sign()` clock: a 7.8 s cycle with a row wipe and an emission floor above zero.
- **Data:** a `app/api/weather/route.ts` handler fetches Open-Meteo for Astoria (no key), `revalidate = 1800`, and returns `{ts, temperature, condition}`. The sign drops weather if the record is older than 28 h, or invalid, and falls back to the two-part message.
- Reduced motion: whole lines swap with no sweep.

### Accessibility and fallbacks
- Server-rendered, the page is the stops as plain sections in reading order, so it is complete with JS off and for crawlers. JS upgrades it into the ride.
- Hidden chapters get `visibility: hidden` + `inert`. A polite live region announces a stop once on arrival.
- `prefers-reduced-motion`: no parallax travel. Stops cross-fade (skill values), glides become instant.
- `html { scroll-behavior: auto }` on the homepage (skill rule 11). Lenis is disabled on `/`, since it smooths scroll and fights the derived state.

### Look
- Night palette from the existing tokens: canvas `#0b0d0f`, ink `#faf3dd`. Sodium amber (new token) for sign glow and platform lamps. The existing cyan accent becomes the line colour (bullet, map line, current dot).
- Type: Newsreader for chapter text; Geist Mono, set wide in caps, for the sign and map.
- The inner pages keep their current layout, with the sign-style page header and line bullet added.

### Content updates (drafted, Ethan edits)
- `site.ts`: title and description become "Forward Deployed Engineer", location "New York, NY".
- `experience.ts`: add Perficient (Associate Forward Deployed Engineer, AI Solutions, New York, Sep 2026 – present).
- `copy.ts`: a lede, evidence values, about prose, layer evidence, the contact ask and section titles, all drafted from real projects. Plus a one-line caption for each stop.
- `/now`: the NYC move and starting at Perficient.

### Removed
- `RewardCurve`, `CurveRail`, `CurveStop`, `hero.phases`, and the old `Hero`/`SelectedWork`/`AboutBlurb`/`ExperienceStrip`/`WritingPreview`/`ContactBlock`, if the ride fully replaces them (check other importers first).

## Calls made by Claude (check these)
- The stop list and order above, with 3 projects (the current selected work).
- DOM/SVG rather than Three.js.
- The email stays `eharianto@stanford.edu`.
- Salary and manager name stay off the site.
- Lenis is off on the homepage only.

## Left to the builder
- SVG scenery detail and the layer speeds.
- Exact sign dimensions and glow values.
- Chapter-panel layout per breakpoint.

## Verification
- `npm run typecheck`, `npm run build`.
- In the browser pane at 390 / 768 / 1440: forward, reverse, reload at depth, a scrollbar drag, line-map jumps, keyboard (Space, PageDown, End), reduced motion, and JS off.
- A unit check of `travel()` per skill rule 1 (forward = reverse = jump = reload signature).
- A weather route check: fresh, stale (>28 h), and fetch failure.
- A pass with the `no-ai-design-slop` checklist.
