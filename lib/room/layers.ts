/** The render layers the debug view can switch, in the order the frame is built. */
export const LAYERS = [
  { id: "props", label: "Scanned props", what: "Lamp, camera, chair, plants, frame, cassette, wrench: CC0 scans. Everything else is code." },
  { id: "textures", label: "Scanned surfaces", what: "Floor, plaster, rug and wood are photographed PBR materials, tiled in metres." },
  { id: "shadows", label: "Shadows", what: "Two shadow maps, the lamp and the sky through the window, redrawn only when something moves." },
  { id: "ao", label: "Contact shadows", what: "GTAO at half resolution: the dark where things meet. Wide screens only." },
  { id: "bloom", label: "Glow", what: "Bright things bleed light, like a lens." },
  { id: "grade", label: "Film grade", what: "Edge fringing, teal shadows and warm highlights, lifted blacks, grain." },
  { id: "wireframe", label: "Wireframe", what: "Every triangle." },
] as const;

export type LayerId = (typeof LAYERS)[number]["id"];

export const layerDefaults = (): Record<LayerId, boolean> =>
  Object.fromEntries(LAYERS.map((l) => [l.id, l.id !== "wireframe"])) as Record<LayerId, boolean>;
