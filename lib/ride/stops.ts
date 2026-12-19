export type SceneKind = "suburb" | "transit" | "queens";

export interface Stop {
  /** Also the chapter's anchor: /about, /experience and /contact redirect to these. */
  id: string;
  name: string;
  kind: "origin" | "project" | "transfer" | "writing" | "terminal";
  scene: SceneKind;
}

export function buildStops(
  projects: { slug: string; title: string }[],
  slugs: string[],
  hasWriting: boolean,
): Stop[] {
  const projectStops = slugs
    .flatMap((slug) => projects.find((p) => p.slug === slug) ?? [])
    .map(
      (p, i): Stop => ({
        id: p.slug,
        name: p.title,
        kind: "project",
        scene: i === 0 ? "suburb" : "transit",
      }),
    );
  return [
    { id: "about", name: "Stanford", kind: "origin", scene: "suburb" },
    ...projectStops,
    { id: "experience", name: "Transfer", kind: "transfer", scene: "transit" },
    ...(hasWriting
      ? [{ id: "writing", name: "Writing", kind: "writing", scene: "queens" } as const]
      : []),
    { id: "contact", name: "Astoria", kind: "terminal", scene: "queens" },
  ];
}
