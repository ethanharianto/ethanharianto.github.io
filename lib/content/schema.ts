import { hero, about, layers, aboutProse, contact, sections } from "@/lib/copy";
import { site } from "@/lib/site";
import { experience } from "@/lib/experience";
import { projects } from "@/lib/projects";

export type ContentFieldType = "text" | "textarea";

export interface ContentField {
  key: string;
  label: string;
  group: string;
  type: ContentFieldType;
  /** Value to fall back to when nothing has been saved for this key. */
  default: string;
  /** Slot fields treat an empty value as "not written" — the site hides
   * it (or shows a hint in dev) instead of rendering a blank string. */
  slot?: boolean;
  hint?: string;
}

/**
 * Every editable string on the site, in one flat list. Built from the
 * same modules the components already read (`lib/copy`, `lib/site`,
 * `lib/experience`, `lib/projects`) so the admin form and the live site
 * can never drift — a new project or experience entry just shows up
 * here automatically.
 */
export const contentFields: ContentField[] = [
  // Hero
  {
    key: "hero.headline",
    label: "Headline",
    group: "Hero",
    type: "text",
    default: hero.headline,
  },
  {
    key: "hero.lede",
    label: "Lede",
    group: "Hero",
    type: "textarea",
    default: hero.lede.text ?? "",
    slot: true,
    hint: hero.lede.hint,
  },

  // About
  {
    key: "about.title",
    label: "Section title",
    group: "About",
    type: "text",
    default: about.title.text ?? "",
    slot: true,
    hint: about.title.hint,
  },
  ...layers.map(
    (l): ContentField => ({
      key: `layers.${l.layer}`,
      label: `${l.layer} — evidence`,
      group: "About",
      type: "textarea",
      default: l.evidence ?? "",
      slot: true,
      hint: "One real project for this layer.",
    }),
  ),
  ...aboutProse.map(
    (p, i): ContentField => ({
      key: `aboutProse.${i}`,
      label: `Prose paragraph ${i + 1}`,
      group: "About",
      type: "textarea",
      default: p.text ?? "",
      slot: true,
      hint: p.hint,
    }),
  ),

  // Contact
  {
    key: "contact.headline",
    label: "Headline",
    group: "Contact",
    type: "text",
    default: contact.headline.text ?? "",
    slot: true,
    hint: contact.headline.hint,
  },
  {
    key: "contact.body",
    label: "Body",
    group: "Contact",
    type: "textarea",
    default: contact.body.text ?? "",
    slot: true,
    hint: contact.body.hint,
  },

  // Section headers
  {
    key: "sections.work.title",
    label: "Work — title",
    group: "Section headers",
    type: "text",
    default: sections.work.title.text ?? "",
    slot: true,
    hint: sections.work.title.hint,
  },
  {
    key: "sections.work.description",
    label: "Work — description",
    group: "Section headers",
    type: "textarea",
    default: sections.work.description.text ?? "",
    slot: true,
    hint: sections.work.description.hint,
  },
  {
    key: "sections.writing.title",
    label: "Writing — title",
    group: "Section headers",
    type: "text",
    default: sections.writing.title.text ?? "",
    slot: true,
    hint: sections.writing.title.hint,
  },
  {
    key: "sections.writing.description",
    label: "Writing — description",
    group: "Section headers",
    type: "textarea",
    default: sections.writing.description.text ?? "",
    slot: true,
    hint: sections.writing.description.hint,
  },
  {
    key: "sections.experience.title",
    label: "Experience — title",
    group: "Section headers",
    type: "text",
    default: sections.experience.title.text ?? "",
    slot: true,
    hint: sections.experience.title.hint,
  },

  // Site
  { key: "site.name", label: "Name", group: "Site", type: "text", default: site.name },
  {
    key: "site.title",
    label: "Page title (SEO)",
    group: "Site",
    type: "text",
    default: site.title,
  },
  {
    key: "site.description",
    label: "Description (SEO + footer)",
    group: "Site",
    type: "textarea",
    default: site.description,
  },
  {
    key: "site.location",
    label: "Location",
    group: "Site",
    type: "text",
    default: site.location,
  },
  { key: "site.email", label: "Email", group: "Site", type: "text", default: site.email },

  // Experience
  ...experience.flatMap((e): ContentField[] => [
    {
      key: `experience.${e.id}.description`,
      label: `${e.company} — description`,
      group: "Experience",
      type: "textarea",
      default: e.description,
    },
    {
      key: `experience.${e.id}.achievements`,
      label: `${e.company} — achievements (one per line)`,
      group: "Experience",
      type: "textarea",
      default: e.achievements.join("\n"),
    },
  ]),

  // Projects
  ...projects.flatMap((p): ContentField[] => [
    {
      key: `projects.${p.slug}.title`,
      label: `${p.title} — title`,
      group: "Projects",
      type: "text",
      default: p.title,
    },
    {
      key: `projects.${p.slug}.description`,
      label: `${p.title} — description`,
      group: "Projects",
      type: "textarea",
      default: p.description,
    },
  ]),
];

export const contentGroups: string[] = Array.from(new Set(contentFields.map((f) => f.group)));

export function defaultContentMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of contentFields) map[f.key] = f.default;
  return map;
}

/** Marks a save made by the current editor (see `isLegacy` in shape.ts). */
export const SAVE_VERSION = "2";
const MAX_FIELD_LENGTH = 20000;

/**
 * What the admin save route writes. Only known keys, only strings, and
 * only values that differ from the code default, so a save never freezes
 * today's defaults over tomorrow's copy.
 */
export function toSaved(body: Record<string, unknown>): Record<string, string> {
  const saved: Record<string, string> = {};
  for (const field of contentFields) {
    const value = body[field.key];
    if (typeof value === "string" && value !== field.default) saved[field.key] = value.slice(0, MAX_FIELD_LENGTH);
  }
  return { ...saved, _v: SAVE_VERSION };
}
