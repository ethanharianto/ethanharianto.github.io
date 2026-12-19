# Editorial-tech overhaul — design

## Intent
Ethan's site is stale in both look and content. The content still reads "graduating Stanford '26", leaves the hero lede and "looking for" blank, and never mentions Perficient or NYC. The look rests on a "reward curve" ML motif that has been reverted twice. The site's job is to be proof for big-tech and quant interviews: a recruiter should get who Ethan is and what he has built in about 30 seconds.

## Goals
- Restyle the whole site to the **editorial-tech** direction (MengTo/Skills `web-design/editorial-tech`): asymmetric editorial grid, one display serif headline voice, mono utility labels, fine rules and markers, one restrained accent.
- Add one signature motion: **scroll-scrubbed word reveal** (MengTo/Skills `web-design/scroll-scrubbed-word-reveal`) on a single passage.
- Bring all copy up to date and fill every TODO slot with a draft (Ethan approved drafting).
- Use `ui/no-ai-design-slop` as the review gate before shipping.

## Non-goals
- No WebGL, Three.js, shaders, or new heavy dependencies (no GSAP).
- No new pages and no CMS. The admin panel removal sits in a stash, untouched.
- No new imagery. The only photo is `public/photos/icewalker.jpg`.

## Anti-goals (failure even if it "works")
- A centered SaaS hero with interchangeable cards.
- Neon, HUD chrome, or the accent sprayed everywhere.
- Motion that is bouncy or makes the text slower to read than plain text.
- Copy that reads as AI-generic and not like Ethan.

## Constraints
- Stack stays: Next.js 16, React 19, Tailwind 4, framer-motion, Lenis, Newsreader + Geist Mono.
- Palette stays: dark canvas `#0b0d0f`, ink `#faf3dd`, the single cyan accent `#00b4d8`. These already fit editorial-tech.
- All prose lives in `lib/copy.ts` (plus `site.ts`, `experience.ts`, `projects.ts`). Components keep reading through `useSiteContent()`.
- Accessibility: reduced motion shows all text immediately; the word reveal keeps one readable DOM copy; the text is complete with JS off.

## Approaches considered
- **A: Editorial-tech restyle + word reveal + copy rewrite** — *picked*. Covers both the look and the content. Low risk, since it keeps the fonts and palette.
- B: Word reveal + copy only, keeping the current look. Rejected: Ethan said the look is half the problem.
- C: Full-bleed portfolio chapters. Rejected: it needs strong project media the repo doesn't have.

## Design

### Layout system (`app/globals.css`, `.shell`)
- A 12-column grid utility with visible hairline column traces at low opacity (`--grid-line` already exists) and section rules between blocks.
- Mono labels (`.log`) carry the metadata: index numbers, dates, categories.

### Hero (`components/home/Hero.tsx`)
- Remove `RewardCurve` and the phase axis. Delete `RewardCurve`, `CurveRail`, `CurveStop` and `hero.phases` if nothing else uses them; `Hero.tsx` is the only importer.
- Asymmetric layout: the headline spans columns 1–8, bottom-aligned. Columns 9–12 hold the lede plus a mono metadata cluster (role, base, status).
- Load motion: a masked line-reveal of the headline using the existing framer-motion setup.
- Cinematic band: the existing `Marquee` runs full-bleed under the hero as a typographic band crossing the grid (stack and domain words).

### Signature motion (`components/ui/WordReveal.tsx`, new)
- The dependency-free version from the skill: TreeWalker splitting, an `aria-hidden` visual copy beside an sr-only source, progress from scroll position via rAF, and `--word-progress` driving opacity, blur and offset. Defaults: opacity 0.18, blur 6px, offset 0.14em, span about 160% of the viewport.
- Used once, on the About throughline passage.
- Reduced motion: words render at their final state.

### Sections
- `SectionHeader`: keeps the `01 —— Label` index but goes offset-left; the title sits on the right columns.
- `SelectedWork` / `WorkCard`: editorial rows (mono index | title + summary | year/category) with hover line-brightening, not a card grid.
- `ExperienceStrip`: a timeline with mono date ticks; Perficient as the first entry (upcoming).
- `ContactBlock`: an oversized serif ask, with email, GitHub, LinkedIn and résumé as crisp bordered controls.
- `Nav`/`Footer`: a sparse top bar with muted links and the `Wordmark` framed.
- Inner pages (`/work`, `/writing`, `/cv`, `/now`, `/uses`, case studies) inherit the shared components and tokens. Per-page fixes only where they break.

### Content updates (drafted, for Ethan to edit)
- `site.ts`: title and description become "Forward Deployed Engineer"; location "New York, NY".
- `hero.evidence`: `Stanford CS '26` / `Perficient — Forward Deployed Engineer` / a "looking for" value drafted.
- `hero.lede`, `aboutProse`, `layers[].evidence`, `contact`, and the section titles are all drafted in a blunt, short voice, taken from real projects in `projects.ts` and `experience.ts`.
- `experience.ts`: add Perficient (Associate Forward Deployed Engineer, AI Solutions, New York, Sep 2026 – present).
- `/now`: update to the current state (NYC move, starting at Perficient).
- Headline "Someone has to fix it. Why not me?" stays.

## Calls made by Claude (check these)
- The email stays `eharianto@stanford.edu` until Ethan says otherwise.
- Salary, manager name and Pear/a16z detail stay off the site, apart from the existing Pear line.
- The word reveal goes on About, not the hero, because the hero is already in view at load and there is no scroll to scrub.
- No GSAP: the skill allows dependency-free rAF for a standalone section.

## Left to the builder
- Exact grid breakpoints and spacing values.
- The marquee word list.
- How each inner page adapts.

## Verification
- `npm run typecheck`, `npm run build`.
- Visual check at 390 / 768 / 1440 in the browser pane, with reduced motion on and off.
- A pass with the `no-ai-design-slop` checklist.
