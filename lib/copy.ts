/**
 * Every line of prose on the site, in one file.
 *
 * The homepage copy here is a first draft written for Ethan to edit.
 *
 * `null` means "not written yet". Components render a visible
 * placeholder for it in dev so a gap shows up on the page rather than
 * silently shipping as an empty <p>.
 */

export interface CopySlot {
  /** null = not written yet. */
  text: string | null;
  /** Shown as a hint in place of the blank. Never rendered in prod. */
  hint?: string;
}

const todo = (hint: string): CopySlot => ({ text: null, hint });

/* ── Hero ──────────────────────────────────────────────────────── */

export const hero = {
  /**
   * The one line the whole site rests on. Kept short on purpose — a
   * long headline here reads as a thesis statement, which is the thing
   * this site is trying not to be.
   */
  headline: "Someone has to fix it. Why not me?",

  lede: {
    text:
      "I'm a forward deployed engineer. I go where the system is breaking and stay until it isn't. " +
      "So far that's meant a real-time voice pipeline, a classroom app, and a reward function that was rewarding the wrong thing.",
  } as CopySlot,

  evidence: [
    { k: "studied", v: "Stanford CS '26" },
    { k: "works at", v: "Perficient" },
    { k: "based in", v: "Astoria, Queens" },
  ],
};

/* ── The room ──────────────────────────────────────────────────── */

/**
 * The apartment on the homepage. Each object is one side of you.
 * Notes are yours to write: why it matters, in a line or two. Do not
 * quote the books or lyrics here; those belong to their authors.
 */
export const room = {
  books: [
    { id: "golden-son", title: "Golden Son", author: "Pierce Brown", note: todo("Why Golden Son stays with you.") },
    { id: "speaker-for-the-dead", title: "Speaker for the Dead", author: "Orson Scott Card", note: todo("Why Speaker for the Dead stays with you.") },
    { id: "house-of-hades", title: "The House of Hades", author: "Rick Riordan", note: todo("Why The House of Hades stays with you.") },
    { id: "yours-truly", title: "Yours Truly", author: "Abby Jimenez", note: todo("Why Yours Truly stays with you.") },
  ],
  records: [
    // spotifyUrl: an open.spotify.com/album/… or /track/… link. Without one, no player shows.
    // picks are your most-played album per artist in your Spotify history; swap if another means more
    { id: "dominic-fike", artist: "Dominic Fike", pick: "Don't Forget About Me, Demos" as string | null, spotifyUrl: "https://open.spotify.com/album/05jbNkYoEQdjVDHEHtg1gY" as string | null, note: todo("Why Don't Forget About Me, Demos.") },
    { id: "twenty-one-pilots", artist: "Twenty One Pilots", pick: "Blurryface" as string | null, spotifyUrl: "https://open.spotify.com/album/3cQO7jp5S9qLBoIVtbkSM1" as string | null, note: todo("Why Blurryface.") },
    { id: "fred-again", artist: "Fred again..", pick: "Actual Life 3 (January 1 - September 9 2022)" as string | null, spotifyUrl: "https://open.spotify.com/album/5q2iMctlDvEMYVIawF6Vop" as string | null, note: todo("Why Actual Life 3.") },
    { id: "kota-the-friend", artist: "Kota the Friend", pick: "EVERYTHING" as string | null, spotifyUrl: "https://open.spotify.com/album/0cMxALtiABnT1kIuA1wgsQ" as string | null, note: todo("Why EVERYTHING.") },
    // the album isn't searchable via Spotify's API here, so this is your most-played track off it
    { id: "jean-dawson", artist: "Jean Dawson", pick: "Prize Fighter" as string | null, spotifyUrl: "https://open.spotify.com/track/0CnzuwAURBgG4Zd7vsR19w" as string | null, note: todo("Why Prize Fighter.") },
  ],
  /** Your NYC photographs, in public/photos/room/. The camera only appears once there is one. */
  photos: [] as { src: string; alt: string; caption?: string }[],
  /** The Polaroid on the corkboard, e.g. "/photos/room/ethan.jpg". */
  portrait: null as string | null,
};

/* ── About ─────────────────────────────────────────────────────── */

/**
 * The layers. Names are the taxonomy and are filled in; the evidence
 * under each is yours, one real project per layer. This is the section
 * that replaces a page of prose — a stack of things you actually did
 * argues the cross-section better than a paragraph claiming it.
 */
export const about = {
  label: "About",
  title: todo("Optional. The four layer names below already say it."),
};

export const layers = [
  { layer: "Systems", evidence: null },
  { layer: "Interfaces", evidence: null },
  { layer: "Models", evidence: null },
  { layer: "Machines", evidence: null },
];

/**
 * Optional. If this stays null the About section renders the layer
 * stack full-width with no second column — which is the stronger
 * layout anyway, and the one to prefer if the writing doesn't happen.
 */
export const aboutProse: CopySlot[] = [
  todo("The throughline. Why the same person ends up holding very " +
       "different problems."),
  todo("Optional: what you actually prefer about the work."),
  todo("Optional: Stanford '26, Pear Prime '26, and what you're " +
       "looking for after that."),
];

/* ── Contact ───────────────────────────────────────────────────── */

export const contact = {
  headline: { text: "Something broken? Tell me." } as CopySlot,
  body: {
    text: "This is my stop. The best emails come with a real problem in them.",
  } as CopySlot,
};

/* ── Social card ───────────────────────────────────────────────── */

/**
 * The social card. Derived from the hero headline rather than written
 * separately, so there's one line on the site instead of three that
 * drift apart. Override `lines` if you want the card to say something
 * the homepage doesn't.
 */
export const og = {
  lines: null as string[] | null,
};

export function ogLines(): string[] {
  if (og.lines) return og.lines;
  return hero.headline
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/* ── Section headers ───────────────────────────────────────────── */

/**
 * The `label` on each is structural — it's the nav word, and it tells a
 * reader where they are without being read. The `title` is the line
 * that earns its size, and it's yours. Left null, the section renders
 * as a bare index: "01 —— Selected work" above the work. That is the
 * quieter layout and the better default; a title is an addition, not
 * a requirement.
 */
export const sections = {
  work: {
    label: "Selected work",
    title: todo("Optional. The work below already argues this."),
    description: todo("Optional. One line on what these three have in common."),
  },
  writing: {
    label: "Writing",
    title: { text: "Latest writing." } as CopySlot,
    description: todo("Optional. What you write about, and why."),
  },
  experience: {
    label: "Experience",
    title: { text: "Where I've worked." } as CopySlot,
  },
};
