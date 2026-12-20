# The Room — design

## Intent
The site should be about Ethan, not his projects. In his words he's multifaceted: well-read, the photographer friend, the one who carries the weight without complaining as long as the work gets done. He loves New York, reading, photography and music. His touchstones are New York, Iron Man and Spider-Man. He wants it **visually impressive, with the technical skill showing**.

The homepage becomes **Ethan's Astoria apartment at 2am**, a real-time 3D room. Every object is a facet of him. The projects are one corner of it, the workbench, not the whole thing. The craft of the room *is* the technical proof, and a debug view lets engineers look underneath.

## Goals
- A real-time Three.js room that reads as a lived-in New York apartment at night. One window looks onto the city, with the elevated train passing at eye level.
- Interactive objects, each opening one facet:
  - **Bookshelf:** *Golden Son*, *Speaker for the Dead* and *The House of Hades*. Pull one out and read Ethan's note on it.
  - **Record player:** Dominic Fike, Twenty One Pilots, Fred again.., Kota the Friend, Jean Dawson. Drop the needle and a Spotify embed plays.
  - **Camera:** Ethan's NYC photographs.
  - **Corkboard:** a Polaroid of Ethan, plus who he is now (Perficient, FDE, Astoria).
  - **Workbench:** the projects, as holograms, linking to `/work`.
  - **Window:** live NYC time and weather (rain or snow on the glass when it's happening), and the passing train.
- The `D` key opens a debug view: wireframe, fps, frame ms, draw calls, triangles, and the object under the pointer.
- A plain HTML version of the same content, always present: server-rendered, complete with JS off, and one click from the room ("Skip the room").

## Non-goals
- No Marvel characters, suits, logos or names. Their *themes* (the engineer's late-night workshop, the young photographer in New York, carrying the weight quietly) inform the mood only.
- No book covers, album art, song files or passages from the books. Spines show plain set titles. Records are plain sleeves in colours of our choosing. Music plays only through Spotify's official embed.
- ~~No Blender or GLB asset pipeline: all geometry and materials are built in code.~~ Superseded 2026-12-19, see Revision 1.
- No walking around. The visitor sits at a fixed vantage point with limited look-around, and inspects objects.
- No changes to inner pages beyond what the room needs.

## Anti-goals
- A tech demo with no person in it. The room must feel like *his*.
- A slow page: no blank canvas for seconds, no laptop fans spinning.
- Content that only exists inside WebGL, invisible to recruiters, crawlers or screen readers.
- Words put in Ethan's mouth about why a book or song matters. Those are his to write.

## Constraints
- Stack: Next.js 16, React 19, Tailwind 4. **One new dependency: `three`.** No react-three-fiber, no postprocessing library; the few passes needed are hand-built.
- Palette continues: canvas `#0b0d0f`, ink `#faf3dd`, sodium `#ffb347` (lamp, streetlights), cyan `#00b4d8` (hologram, debug, accents).
- Content lives in `lib/copy.ts` and is read through `useSiteContent()` where the admin covers it.
- The weather route `app/api/weather` and `lib/ride/weather.ts` are reused (moved to `lib/room/weather.ts`).
- Performance budget on a 2020 MacBook Air: first room frame ≤ 2.5 s after navigation on a warm cache, ≥ 50 fps idle, ≤ 150 draw calls, DPR capped at 1.75. Three.js loads lazily, after the HTML is on screen.

## Approaches considered
- **Real-time Three.js, all geometry and lighting in code** — *picked by Ethan*. One dependency, no asset pipeline, fully iterable, and the code is part of the showpiece. Stylised and moody rather than photoreal.
- Blender-modelled scene with baked lighting, loaded as GLB. The most realistic, but it needs an asset pipeline Ethan would have to maintain, adds several MB, and makes iteration slow.
- 2.5D layered illustration with WebGL effects. Cheapest and fastest, but flat; it loses the sense of a room you are inside.

## Design

### Page structure (`app/page.tsx`)
1. **The room:** a full-viewport `<section>` holding the canvas, an HTML overlay with the name and one line, an object dock, and the "Skip the room" link.
2. **The plain version:** server-rendered sections below the room, in reading order: who (headline, lede, Perficient/Astoria facts, portrait), books, music, photographs, work, contact. This is also what JS-off visitors, crawlers and screen readers get. Every object panel in the room shows the same content as its section here.

The ride (`components/ride/*`, `lib/ride/{travel,parallax,stops,sign}.ts` and their tests) is removed. The weather code moves to `lib/room/`.

### The room (`components/room/*`, client only, dynamically imported)
- **Layout in metres.** A seated eye at about 1.15 m, facing the desk under the window. On screen, from left to right: bookshelf, desk with record player and camera, window (centre), corkboard above the desk, workbench to the right with a hologram projector. A chair is pulled slightly off-axis in the near foreground to frame the view, per the `build-a-cyberpunk-room` skill.
- **Light.** Each pool of light has a practical source:
  - a warm desk lamp (main key, shadowed);
  - cool window light raking the desk (moonlight and city);
  - a cyan spill from the hologram;
  - the passing train's lit windows sweeping across the walls.
- **Materials.** At each distance one material should be recognisable: wood grain on the shelf (procedural), painted plaster walls, a fabric chair, glossy vinyl, matte paper.
- **Rendering.** `MeshStandardMaterial` with one environment capture of the room (reused, rebuilt only on layout change). A bloom pass on emissive surfaces (lamp, hologram, city lights) and a slight film-grain/vignette pass. That's two passes, hand-written.
- **Look-around.** The pointer position eases the camera yaw ±8° and pitch ±4°. Touch: drag. No look-around with reduced motion.
- **Picking.** Every interactive object registers on its logical parent. Raycasts hit the solid room, so walls block them; the window glass lets them through (from the `pick.mjs` pattern). Hover shows a mono label, e.g. "BOOKS — 3".
- **Inspection.** Clicking eases the camera to that object's framing over 0.6 s (instant with reduced motion) and opens its panel. Escape, a Back button or a click on empty space returns the camera.
  - Books use the `build-readable-3d-books` pickup: the book slides out of its slot, comes toward the lens and opens. The spread shows Ethan's note, baked to a canvas texture. On return it lands in the exact same slot.
  - The record player spins its platter while the Spotify embed in the panel is open.
- **Window.** Night skyline built from instanced boxes with lit-window shaders. The sky is tinted by the real NYC hour.
  - Weather from `/api/weather`: rain means droplets on the glass (a refraction shader, per the `refract-rain-glass` skill); snow means falling flakes outside.
  - **The elevated train:** an instanced row of cars with lit windows crosses every 70–120 s (seeded). The same clock drives its light sweep across the room.
- **Debug view (`D`).** Toggles wireframe on all meshes plus an overlay: fps, frame ms (p50/p95 over 2 s), `renderer.info` draw calls and triangles, the hovered object's name, and the current inspection state. Any key or click outside the overlay leaves it.
- **Loading.** The HTML overlay and plain version render first. Three.js and the scene build after hydration, while a small needle on a lamp-lit placeholder (a CSS still of the room's palette) moves. Room input unlocks after the first completed frame. Geometry build, shader compile and first draw are each timed and shown in the debug view.
- **Lifecycle.** Rendering pauses when the tab is hidden or the room section is scrolled off screen. All GPU resources are disposed on unmount.

### Accessibility and fallbacks
- **Object dock:** a row of real `<button>`s in the overlay, one per object (Books, Records, Camera, Corkboard, Workbench, Window). They are keyboard-focusable, each opens the same inspection, and Escape returns.
- **Panels:** `role="dialog"` with focus moved in on open and restored on close.
- **Canvas:** `aria-hidden`. The dock and panels carry all meaning.
- **Fallbacks.** No WebGL2, a failed scene build, or `navigator.deviceMemory < 4`: the room section shows a static still (CSS composition) plus the dock, and the panels still work. Reduced motion: no look-around, no camera tweens, no train sweep or rain animation; one static weather state.
- **Phones (< 768 px):** the room renders at DPR 1 with a tighter framing (window, desk and shelf), there's no hover, and the dock is the primary way in.

### Content (`lib/copy.ts`, new `room` block)
- `books`: `[{ title, author, note: CopySlot }]` for *Golden Son* (Pierce Brown), *Speaker for the Dead* (Orson Scott Card) and *The House of Hades* (Rick Riordan). Notes are `todo()` for Ethan.
- `records`: `[{ artist, title, spotifyUrl, note: CopySlot }]` for Dominic Fike, Twenty One Pilots, Fred again.., Kota the Friend and Jean Dawson (*Yours Truly* is Abby Jimenez's novel, so it is a book). Picks default to the most-played album in Ethan's Spotify history; notes come from Ethan (`todo()` until then; with no URL the embed is hidden).
- `photos`: files in `public/photos/room/` plus a `{ src, alt, caption? }` list. Placeholders until Ethan supplies a folder. The portrait for the corkboard is `public/photos/room/ethan.jpg`.
- The existing hero headline and lede, Perficient/Astoria facts and contact copy are reused.

## Calls made by Claude (check these)
- A fixed seated vantage point, not walking. Faster to build, and the room stays composed like a photograph.
- Spotify embed rather than any self-hosted audio, and plain record sleeves.
- Book notes and music notes left blank for Ethan to write.
- The ride is removed rather than kept as an alternate homepage; the train survives outside the window.
- The admin panel isn't extended to the room content in this pass.

## Left to the builder
- Exact dimensions, colours, light intensities, and the procedural texture details.
- Placeholder art for photos until real ones arrive.
- Train timing within 70–120 s, and skyline density.

## Verification
- `node --test` covers the pure logic: inspection state machine, train schedule, weather-to-scene mapping, debug stats ring buffer.
- `tsc` and `next build`.
- Headless Chrome at 1440×900, 1366×768 and 390×844, plus reduced motion and JS-off. Check that each object opens, Escape returns, the dock works by keyboard, and `D` toggles.
- Measure first room frame, idle fps and draw calls, and report them against the budget.
- A pass with the `no-ai-design-slop` checklist over screenshots.

## Revision 1 (2026-12-19): cinematic, not blocky

Ethan: the 3D "looks like Roblox rather than Ethan Harianto". He picked a **cinematic photo** look and **code + CC0 assets**.

- The room shell, light, shaders, city, train, hologram and every interaction stay in code.
- Hero props are Poly Haven CC0 scans (arm lamp, rangefinder camera, lounge chair, two plants, picture frame, cassette player, wrench), and floor, wall, rug and wood are scanned PBR surfaces. Compressed with gltf-transform (meshopt + WebP) into `public/room/`, about 2.6 MB, loaded before the first frame.
- Every code box is rounded; surfaces use metre-scaled UVs. Prewar details: herringbone floor, plaster, tall baseboard, crown, a radiator.
- Light: AgX tone mapping, window sky light throwing the mullions, half-resolution GTAO on wide screens, a film grade (fringing, split tone, lifted blacks, grain).
- Cost control: static boxes merged per material; shadow maps redraw only when a caster moves.
