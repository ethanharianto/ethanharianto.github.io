# Last Train to Astoria Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the homepage with a scroll-driven night train ride from Stanford to Astoria. Seven stops, layered SVG parallax, a live station sign, and fully drafted, current copy.

**Architecture:** Pure logic lives in `lib/ride/*.ts`, free of React and of `@/` imports so `node --test` can run it directly. The pieces are the scroll→scene state machine, sign choreography, weather parsing and the parallax math. `components/ride/*` is a single client component tree that reads one `travel()` result per frame and writes CSS custom properties. `app/page.tsx` stays a server component: it builds the stop list, server-renders it as plain sections, and the client upgrades that into the ride.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind 4, TypeScript 6, Node 26 built-in test runner (native TS type stripping). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-18-last-train-to-astoria-design.md`

## Global Constraints

- No new dependencies. No Three.js, WebGL or GSAP.
- Native scroll is the only input: no wheel handlers, no `scroll-snap`, and no stored "current stop". Everything is derived from `scrollY / (scrollHeight - innerHeight)`.
- `DWELL = 1.15`, `MOVE = 0.85`, `CYC = 2.0`, track height `(SPAN + 1) * 100vh`, index flip at `f < 0.39`.
- Sign cycle `7.8 s`. Weather is dropped when older than `28 h` or invalid. The weather route uses `revalidate = 1800`.
- Palette: canvas `#0b0d0f`, ink `#faf3dd`, line colour = existing `--color-accent` `#00b4d8`, and a new `--color-sodium` `#ffb347` for sign and lamps.
- No MTA logo, no real N/W bullet, no copied MTA signage. The line bullet is a cyan circle containing "E".
- The email stays `eharianto@stanford.edu`. No salary and no manager name anywhere.
- All prose goes in `lib/copy.ts`, `lib/site.ts`, `lib/experience.ts` or `lib/projects.ts`. Components read hero/site/experience/projects through `useSiteContent()`.
- Node in this environment: call `/opt/homebrew/bin/node` directly, because the user's shell `node`/`npx` wrappers are broken by an nvm lazy-loader.

## Review Focus

1. **Reload at depth / back-forward cache:** the page must land on the stop matching the restored scroll, not stop 1. Pinned in Task 1 (`travel` is a pure function of progress) and Task 6 (render on `load` and `pageshow`).
2. **Mobile URL-bar collapse** changes `innerHeight` mid-scroll: progress must normalise by `scrollHeight - innerHeight` every frame. Pinned in Task 6 (`progressFrom()` test).
3. **Weather API down or returning garbage:** the sign must keep showing stop names and status, never `NaN°C` or `undefined`. Pinned in Tasks 3 and 4.
4. **JS disabled / crawlers:** every stop's text and links appear in the server HTML in reading order. Pinned in Task 7 (build-output grep).
5. **Keyboard and screen reader:** off-screen chapters must not be focusable or read aloud. Pinned in Task 6 (`inert` + `visibility: hidden` on non-live chapters).

---

### Task 1: Test harness + `travel()` state machine

**Files:**
- Create: `lib/ride/travel.ts`
- Create: `tests/travel.test.ts`
- Modify: `package.json` (script `"test": "node --test tests/"`)
- Modify: `tsconfig.json` (add `"exclude": ["node_modules", "tests"]`, because test files import with `.ts` extensions)

**Interfaces:**
- Produces:
  - `export const DWELL = 1.15, MOVE = 0.85, CYC = 2.0`
  - `export function span(n: number): number`, which returns `n*DWELL + (n-1)*MOVE`
  - `export interface Travel { i: number; u: number; dw: number; f: number; fe: number; live: number }`
  - `export function travel(progress: number, n: number): Travel`, ported from the skill (`horizontal-scroll-scenes`), with `clamp01` and `sstep` as local helpers. The wipe field `L` is dropped (pan mode).
  - `export function stopProgress(k: number, t: Travel): number`, which returns `1` if `k < t.i`, `t.dw` if `k === t.i`, `0` otherwise (skill rule 3)
  - `export function progressForStop(k: number, n: number): number`: the scroll progress that lands at `k*CYC + DWELL*0.80`, divided by `span(n)`

- [ ] **Step 1: Write failing tests** in `tests/travel.test.ts` (`import { travel, span, stopProgress, progressForStop } from "../lib/ride/travel.ts"`):
  - `travel(0, 7)` → `{ i: 0, dw: 0, f: 0, live: 0 }`
  - `travel(1, 7).i === 6` and `.f === 0` (the last stop has no move)
  - at `u = DWELL + 0.38*MOVE` (stop 0, moving): `live === 0`; at `u = DWELL + 0.40*MOVE`: `live === 1`
  - **Determinism:** for 21 evenly spaced progresses, the result from a forward sweep equals the result from a reverse sweep and from direct calls (`deepStrictEqual`)
  - `stopProgress(2, travel(progressForStop(4,7),7)) === 1`, `stopProgress(5, …) === 0`
  - `travel(progressForStop(k,7),7).i === k` for k = 0..6
- [ ] **Step 2: Run** `/opt/homebrew/bin/node --test tests/`. Expected: FAIL, cannot find module.
- [ ] **Step 3: Implement** `lib/ride/travel.ts` with the signatures above. No imports.
- [ ] **Step 4: Run** `/opt/homebrew/bin/node --test tests/` → PASS, and `/opt/homebrew/bin/node node_modules/typescript/bin/tsc --noEmit` → no errors.
- [ ] **Step 5: Commit** `feat(ride): scroll-derived travel state machine`

### Task 2: Stops data + drafted copy

**Files:**
- Create: `lib/ride/stops.ts`
- Create: `tests/stops.test.ts`
- Modify: `lib/copy.ts` (add `stops`; draft every `todo()`; set `hero.evidence`; remove `hero.phases`)
- Modify: `lib/content/shape.ts:49` (drop `phases`)
- Modify: `lib/site.ts`, `lib/experience.ts`

**Interfaces:**
- Produces:
  - `export type StopKind = "origin" | "project" | "transfer" | "writing" | "terminal"`
  - `export type SceneKind = "suburb" | "transit" | "queens"`
  - `export interface Stop { id: string; name: string; kind: StopKind; scene: SceneKind; caption: string; href?: string }`
  - `export function buildStops(input: { projectSlugs: string[]; projects: { slug: string; title: string; description: string }[]; caption: Record<string, string> }): Stop[]`, which returns exactly 7 stops in the order: `stanford`(origin, suburb) → the 3 projects (project; the first two suburb→transit, the third transit) → `transfer`(transfer, transit) → `writing`(writing, queens) → `astoria`(terminal, queens). A project slug not found in `projects` is skipped, and its place is **not** padded.
  - In `lib/copy.ts`: `export const ride = { projectSlugs: ["pantheon-webrtc", "rl-prompt-compression", "veridian"], captions: { stanford, transfer, writing, astoria }: Record<string,string>, status: "JOINING PERFICIENT 09.28" }`

- [ ] **Step 1: Write failing tests:** `buildStops` with all 3 slugs → length 7, ids in order `["stanford","pantheon-webrtc","rl-prompt-compression","veridian","transfer","writing","astoria"]`. Project stops have `href === "/work/<slug>"`. An unknown slug → length 6 with no `undefined` names. `astoria.kind === "terminal"`.
- [ ] **Step 2: Run** `/opt/homebrew/bin/node --test tests/` → FAIL.
- [ ] **Step 3: Implement** `buildStops` (no `@/` imports; the caller passes data in).
- [ ] **Step 4: Draft copy.** These are drafts in Ethan's blunt, short voice, built only from facts already in `projects.ts`/`experience.ts`. No invented metrics.
  - `site.ts`: `title: "Ethan Harianto — Forward Deployed Engineer"`, `description: "Stanford CS '26. Forward Deployed Engineer at Perficient. New York."`, `location: "New York, NY"`.
  - `experience.ts`: prepend `{ company: "Perficient", title: "Associate Forward Deployed Engineer", location: "New York, NY", period: "Sep 2026 – Present", description: "AI Solutions. Embedded with client teams to get AI systems from demo to production.", achievements: [], technologies: [] }`.
  - `hero.evidence`: `graduated` / `Stanford CS '26`; `joining` / `Perficient — FDE, Sep '26`; `based in` / `Astoria, Queens`.
  - `hero.lede`, `aboutProse`, `layers[].evidence`, `contact.headline`, `contact.body`, `sections.*.title/description`, `ride.captions.*`: written drafts, each ≤ 2 sentences.
  - Remove `hero.phases` and its use in `lib/content/shape.ts`.
- [ ] **Step 5: Run** tests and `tsc --noEmit` → PASS.
- [ ] **Step 6: Commit** `feat(ride): stop list and drafted copy`

> Note for the implementer: `lib/content/resolve.server.ts` reads admin overrides from Vercel Blob, and a saved override wins over `copy.ts`. If production shows old copy after deploy, the override in the admin is the cause, not this code.

### Task 3: Station sign choreography

**Files:**
- Create: `lib/ride/sign.ts`
- Create: `tests/sign.test.ts`

**Interfaces:**
- Produces:
  - `export interface WeatherReport { ts: string; temperature: number; condition: string }`
  - `export function isFresh(r: WeatherReport | null | undefined, now: number): boolean`: true when `ts` parses, the age is in `[-5 min, 28 h)`, and `temperature` is finite
  - `export function signLine(seconds: number, ctx: { atStop: boolean; stopName: string; nextName: string | null; status: string; report: WeatherReport | null; now: number }): { text: string; mix: number }`
    - `atStop` → `text = stopName.toUpperCase()`, `mix = 1`
    - moving: a 7.8 s cycle. Phase `< 2.6` → `NEXT — <NEXT>`; `2.6–5.2` → `NYC <round(t)>°C · <CONDITION>` if fresh, otherwise the status; `≥ 5.2` → `STATUS · <status>`. `mix` uses the skill's ramp so it never drops below `0.15`.
    - `nextName === null` (terminal) → `NEXT —` lines are replaced by the status.

- [ ] **Step 1: Write failing tests:**
  - `atStop` → `"VERIDIAN"`
  - moving at 1 s → `"NEXT — ASTORIA"`
  - moving at 3 s with a fresh report `{temperature: 0}` → `"NYC 0°C · CLOUDY"` (zero is not falsy-dropped)
  - same with a report 29 h old → `"STATUS · JOINING PERFICIENT 09.28"`
  - invalid `ts: "nope"` → the status
  - `temperature: NaN` → the status
  - a condition 40 chars long is cut to ≤ 18 chars
  - `mix >= 0.15` for 100 sampled seconds
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(ride): station sign line logic`

### Task 4: Weather route

**Files:**
- Create: `lib/ride/weather.ts`
- Create: `app/api/weather/route.ts`
- Create: `tests/weather.test.ts`

**Interfaces:**
- Consumes: `WeatherReport` (Task 3)
- Produces:
  - `export function toReport(json: unknown): WeatherReport | null`: reads `current.time`, `current.temperature_2m`, `current.weather_code`, and maps WMO codes to `CLEAR` (0–1), `CLOUDY` (2–3), `FOG` (45,48), `DRIZZLE` (51–57), `RAIN` (61–67, 80–82), `SNOW` (71–77, 85–86), `STORM` (95–99), and anything else to `""`. Returns `null` on any missing or invalid field.
  - `GET /api/weather` → `200 WeatherReport` or `200 null`. `export const revalidate = 1800`. It fetches `https://api.open-meteo.com/v1/forecast?latitude=40.7644&longitude=-73.9235&current=temperature_2m,weather_code&timezone=America%2FNew_York`, and any thrown error returns `null`.

- [ ] **Step 1: Write failing tests:** a valid payload → a report with `condition "CLOUDY"` for code 3. Missing `current` → `null`. A string temperature → `null`. Code 999 → `condition ""`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** both files. **Step 4: Run** → PASS, and `tsc` is clean.
- [ ] **Step 5: Commit** `feat(ride): cached NYC weather route`

### Task 5: Parallax scenery

**Files:**
- Create: `lib/ride/parallax.ts`
- Create: `tests/parallax.test.ts`
- Create: `components/ride/Scenery.tsx`

**Interfaces:**
- Produces:
  - `export const LAYERS = [{ id: "sky", depth: 400 }, { id: "far", depth: 100 }, { id: "mid", depth: 30 }, { id: "near", depth: 10 }] as const`
  - `export function layerShift(travelUnits: number, depth: number, tileWidth: number): number`: the screen shift in px, `= (travelUnits * PX_PER_UNIT * 10 / depth) mod tileWidth`, always in `[0, tileWidth)`. `PX_PER_UNIT = 1600`.
  - `<Scenery />`: a client component, no props. It renders 4 absolutely positioned layers, each holding **two** copies of a 2400px-wide inline SVG tile side by side, with `transform: translate3d(calc(var(--shift-<id>) * -1px),0,0)`. Each layer's tile contains three scene variants (`suburb`, `transit`, `queens`), cross-faded by `--scene-suburb/transit/queens` opacity vars. Art is drawn in code from generic shapes: palms and low roofs; pylons and catenary; the elevated steel trestle, brick walk-ups and a far Manhattan skyline silhouette. Lit windows use `--color-sodium`.

- [ ] **Step 1: Write failing tests:** `layerShift(1, 10, 1e9) / layerShift(1, 100, 1e9) === 10` (the skill's depth check). The result is in `[0, tile)` for large and negative travel. It is continuous across a wrap: `layerShift` at `t` and `t+ε` differ by `< 1px` or by about `tile` (a wrap).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `parallax.ts`, then `Scenery.tsx`. **Step 4: Run** → PASS, and `tsc` is clean.
- [ ] **Step 5: Commit** `feat(ride): layered parallax scenery`

### Task 6: Ride stage (track, chapters, sign, line map)

**Files:**
- Create: `components/ride/Ride.tsx` (client)
- Create: `components/ride/StationSign.tsx`
- Create: `components/ride/LineMap.tsx`
- Create: `components/ride/Chapter.tsx`
- Create: `lib/ride/progress.ts` + `tests/progress.test.ts`
- Modify: `app/globals.css` (add `--color-sodium: #ffb347`, a `.ride-*` block, and `@media (prefers-reduced-motion: reduce)` rules)

**Interfaces:**
- Consumes: `travel`, `span`, `stopProgress`, `progressForStop` (T1); `Stop` (T2); `signLine`, `WeatherReport` (T3); `/api/weather` (T4); `LAYERS`, `layerShift`, `<Scenery/>` (T5)
- Produces:
  - `export function progressFrom(scrollY: number, scrollHeight: number, innerHeight: number): number`, clamped to `[0,1]`. Returns `0` when `scrollHeight <= innerHeight`.
  - `<Ride stops={Stop[]} posts={{ slug: string; title: string; date: string }[]} />`
  - `<StationSign stopName nextName atStop status />`, which fetches `/api/weather` once on mount and runs its own rAF clock calling `signLine`
  - `<LineMap stops current onJump={(k:number)=>void} />`: real `<a href="#stop-<id>">` links with `aria-current="step"` on the current one. Below 768px it shows only the current row as `03 / 07 Veridian`.
  - `<Chapter stop posts? experience? contact? />`, which renders one stop's text

- [ ] **Step 1: Write failing `progressFrom` tests:** `(0, 2000, 1000) → 0`; `(1000, 2000, 1000) → 1`; `(500, 2000, 1000) → 0.5`; URL-bar case `(500, 2000, 900) → 500/1100`; `(0, 800, 1000) → 0`; `(5000, 2000, 1000) → 1`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `progress.ts`. **Step 4: Run** → PASS.
- [ ] **Step 5: Implement `Ride`:**
  - The root renders `<div class="ride" data-ride="static">` holding the chapters as plain stacked `<section>`s. That's the server/no-JS layout.
  - On mount: set `data-ride="live"`, set the track height to `(span(n)+1)*100vh`, and register `render()` on `scroll`, `resize`, `load`, `pageshow` and `document.fonts.ready`, plus a `ResizeObserver` on the stage.
  - `render()`: `t = travel(progressFrom(...), n)`, then a single write of CSS vars on the stage: `--p{k}` per stop, `--shift-<layer>` from `layerShift(t.u, depth, 2400)`, and `--scene-*` from the current stop's `scene` cross-faded by `t.fe`. Chapter `k` is visible when `k === t.live`; every other chapter gets `visibility:hidden` and the `inert` attribute.
  - The polite `aria-live` region announces `Stop k+1 of n: <name>` only when `t.live` changes **and** `t.f === 0`.
  - `onJump(k)`: if `|k - t.live| > 1`, `scrollTo` the stop before the target instantly, then animate a single leg over 2600 ms with `1-(1-x)^2.4`. Otherwise, a single leg of `clamp(700 + |dy|/vh*150, 900, 2400)` ms with cubic in-out. Any `wheel`, `touchstart` or nav `keydown` cancels the glide. `document.hidden` settles the glide at its target.
  - Reduced motion: shifts stay at 0, chapters cross-fade over `f` 0.30→0.70, jumps are an instant `scrollTo`.
  - The terminal chapter (`astoria`) renders contact from `useSiteContent()` (`site.email`, `site.social`, `site.resume`) and `contact.headline/body`. The transfer chapter renders `experience` (company, title, period). The writing chapter renders `posts` as links.
- [ ] **Step 6: Run** `tsc --noEmit` and `node --test tests/` → clean.
- [ ] **Step 7: Commit** `feat(ride): ride stage, station sign, line map`

### Task 7: Homepage wiring + removal of old motif

**Files:**
- Modify: `app/page.tsx` (server: `buildStops(...)` from `projects` + `ride`, `getWriting().slice(0,3)` → `<Ride/>`)
- Modify: `components/chrome/LenisProvider.tsx` (skip Lenis when `usePathname() === "/"`)
- Modify: `app/globals.css` (`html:has(.ride[data-ride="live"]) { scroll-behavior: auto }`)
- Delete: `components/home/{Hero,SelectedWork,AboutBlurb,ExperienceStrip,WritingPreview,ContactBlock}.tsx`, `components/ui/{RewardCurve,CurveRail,CurveStop}.tsx`, and any of `Marquee`/`Reveal` left with zero importers (check with `grep -rn` first)

- [ ] **Step 1:** Rewire `app/page.tsx`. Confirm `grep -rn "components/home\|RewardCurve\|CurveRail\|CurveStop" app components lib` is empty after the deletes.
- [ ] **Step 2:** Run `tsc --noEmit` and `PATH=/opt/homebrew/bin:$PATH /opt/homebrew/bin/node node_modules/next/dist/bin/next build`. Expected: build succeeds and `/` is still static (`○`).
- [ ] **Step 3: No-JS check:** `grep -c` the built `.next/server/app/index.html` for each stop name, `eharianto@stanford.edu` and `/work/veridian`. All must be ≥ 1.
- [ ] **Step 4: Commit** `feat(ride): homepage is the ride; remove reward-curve motif`

### Task 8: Inner pages + `/now`

**Files:**
- Create: `components/ui/LineBullet.tsx` (a cyan circle containing "E", `aria-hidden`)
- Modify: the `<h1>` in `app/{work,writing,cv,now,uses}/page.tsx` and `app/writing/[slug]/page.tsx`: prepend `<LineBullet/>` and add class `sign-type` (Geist Mono, caps, `letter-spacing: 0.18em`, `--color-sodium` text-shadow glow), defined in `globals.css`
- Modify: `app/now/page.tsx` content: NYC move, starting at Perficient on Sep 28, 2026, and what's being worked on (drafted, ≤ 6 short items, facts only from this spec)

- [ ] **Step 1:** Make the edits. **Step 2:** Run `tsc` and the build → clean. **Step 3: Commit** `feat: sign-style headers on inner pages; update /now`

### Task 9: Verification pass

- [ ] **Step 1:** Start the dev server via the browser pane (`.claude/launch.json` with `/opt/homebrew/bin/node node_modules/next/dist/bin/next dev`, port 3000).
- [ ] **Step 2:** At 1440, 768 and 390: scroll forward through all 7 stops, then reverse; reload at stop 4 and confirm stop 4 shows; drag the scrollbar; jump from the line map 1 → 7 (only the final move plays); keyboard `End`/`Home`/`Space`.
- [ ] **Step 3:** Reduced motion (emulate): no parallax shift, chapters cross-fade.
- [ ] **Step 4:** Block `/api/weather` (or return `null`): the sign shows only NEXT/STATUS lines.
- [ ] **Step 5:** Run the `ui/no-ai-design-slop` checklist (`/private/tmp/claude-501/s/971304108236/scratchpad/skills/no-ai-design-slop.md`) over screenshots. Fix what it flags.
- [ ] **Step 6:** Final `node --test tests/`, `tsc`, build. Commit fixes. Push the branch `feat/editorial-tech-overhaul`.
