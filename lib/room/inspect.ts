export type View =
  | { mode: "idle" }
  | { mode: "going" | "open" | "returning"; id: string };
export type ViewEvent = { type: "open"; id: string } | { type: "close" } | { type: "arrived" };

/** The camera's inspection state. "arrived" fires when a camera tween ends. */
export function step(v: View, e: ViewEvent): View {
  switch (e.type) {
    case "open":
      return (v.mode === "open" || v.mode === "going") && v.id === e.id ? v : { mode: "going", id: e.id };
    case "close":
      return v.mode === "idle" || v.mode === "returning" ? v : { mode: "returning", id: v.id };
    case "arrived":
      if (v.mode === "going") return { mode: "open", id: v.id };
      if (v.mode === "returning") return { mode: "idle" };
      return v;
  }
}
