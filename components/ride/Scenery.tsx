import { memo, type ReactNode } from "react";

import { LAYERS, TILE } from "@/lib/ride/parallax";
import type { SceneKind } from "@/lib/ride/stops";

/* The view from the train, drawn in code. Every layer is one repeating
   2400×900 tile, standing on the bottom edge of the window. */

const H = 900;
const LIT = "#ffb347";

/** Seeded, so the server and the browser draw the same city. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

/** Lays buildings edge to edge until the tile is full, so the seam never shows. */
function street(
  seed: number,
  width: [number, number],
  gap: [number, number],
  draw: (x: number, w: number, r: () => number) => void,
) {
  const r = random(seed);
  const pick = ([a, b]: [number, number]) => Math.round(a + r() * (b - a));
  for (let x = pick(gap); ; ) {
    const w = pick(width);
    if (x + w > TILE) return;
    draw(x, w, r);
    x += w + pick(gap);
  }
}

function windows(x: number, y: number, w: number, h: number, size: [number, number], step: [number, number], r: () => number, lit: number) {
  let on = "";
  let off = "";
  const cols = Math.floor((w - step[0] / 2) / step[0]);
  const left = x + (w - (cols - 1) * step[0] - size[0]) / 2;
  for (let c = 0; c < cols; c++)
    for (let wy = y; wy + size[1] < y + h; wy += step[1]) {
      const d = box(Math.round(left + c * step[0]), wy, size[0], size[1]);
      if (r() < lit) on += d;
      else off += d;
    }
  return { on, off };
}

/* ── Palo Alto ─────────────────────────────────────────────────── */

function Hills() {
  return (
    <>
      <path fill="#33304a" d="M0 640C200 560 380 600 560 570S900 470 1150 540s420 90 640 20 400-10 610 80V900H0z" />
      <path fill="#282741" d="M0 700c260-70 420-20 640-50s380-70 620-10 400 40 620-10 360 20 520 70v200H0z" />
      {/* A radio dish on the ridge and a campus tower below it. */}
      <path stroke="#282741" strokeWidth="5" fill="none" d="M1130 600l22-72 22 72M1152 528l18-30" />
      <path fill="#282741" d="M1112 478a62 62 0 0 0 98 60z" />
      <path fill="#22213a" d="M520 520h54v190h-54zM512 512h70v10h-70zM526 486h42v26h-42zM530 486a17 20 0 0 1 34 0z" />
      <path fill={LIT} opacity=".6" d={[0, 1, 2].map((i) => box(530 + i * 14, 494, 6, 12)).join("")} />
    </>
  );
}

function Houses() {
  let wall = "";
  let roof = "";
  let on = "";
  let off = "";
  street(11, [150, 230], [40, 130], (x, w, r) => {
    const h = 62 + Math.round(r() * 26);
    const y = 800 - h;
    wall += box(x, y, w, h + 100);
    roof += r() < 0.6 ? `M${x - 14} ${y}l${w * 0.3} -42h${w * 0.4 + 28 - 28}l${w * 0.3 + 28} 42z` : box(x - 12, y - 9, w + 24, 10);
    const win = windows(x, y + 18, w, 40, [24, 22], [46, 60], r, 0.55);
    on += win.on;
    off += win.off;
  });
  const palms = [130, 520, 590, 1080, 1500, 1980, 2060];
  return (
    <>
      <path fill="#1d1c30" d={wall} />
      <path fill="#151425" d={roof} />
      <path fill="#12111f" d={off} />
      <path fill={LIT} opacity=".85" d={on} />
      {palms.map((x, i) => (
        <Palm key={x} x={x} y={800} h={230 + ((i * 47) % 90)} />
      ))}
      <path fill="#12111d" d={`M0 800h${TILE}v100H0z`} />
    </>
  );
}

function Palm({ x, y, h }: { x: number; y: number; h: number }) {
  const fronds = [-168, -140, -112, -80, -48, -18, 10, 168].map((deg) => {
    const a = (deg * Math.PI) / 180;
    const n = (v: number) => Math.round(v);
    const tx = n(Math.cos(a) * 62);
    const ty = n(Math.sin(a) * 46 + 26);
    const cx = n(Math.cos(a) * 40);
    const cy = n(Math.sin(a) * 52 - 6);
    return `M0 0Q${cx} ${cy} ${tx} ${ty}Q${cx} ${cy + 14} 0 5z`;
  });
  return (
    <g transform={`translate(${x} ${y - h})`} fill="#100f1c">
      <path d={`M-3 0h6l4 ${h}h-14z`} />
      <path d={fronds.join("")} />
    </g>
  );
}

/* ── In between ────────────────────────────────────────────────── */

function Ridge() {
  const masts = [360, 1240, 1900];
  return (
    <>
      <path fill="#141c2e" d="M0 660l220-70 190 50 260-110 240 90 200-40 280 70 240-90 260 60 210-50 300 90v240H0z" />
      {masts.map((x) => (
        <g key={x}>
          <path stroke="#1b2438" strokeWidth="3" fill="none" d={`M${x - 16} 660L${x} 420l16 240M${x - 11} 590h22M${x - 7} 520h14`} />
          <circle cx={x} cy="418" r="4" fill="#e2574c" />
        </g>
      ))}
    </>
  );
}

function Yards() {
  let wall = "";
  let roof = "";
  let on = "";
  let off = "";
  street(23, [220, 420], [30, 150], (x, w, r) => {
    const h = 90 + Math.round(r() * 90);
    const y = 810 - h;
    wall += box(x, y, w, h + 90);
    // Sawtooth factory roofs on some sheds, flat parapets on the rest.
    const teeth = Math.floor(w / 60);
    roof +=
      r() < 0.5
        ? Array.from({ length: teeth }, (_, i) => `M${x + (i * w) / teeth} ${y}v-30l${w / teeth} 30z`).join("")
        : box(x - 4, y - 8, w + 8, 10);
    const win = windows(x, y + 24, w, 46, [30, 16], [42, 80], r, 0.22);
    on += win.on;
    off += win.off;
  });
  return (
    <>
      <path fill="#121a2a" d={wall} />
      <path fill="#0e1523" d={roof} />
      <path fill="#0b111d" d={off} />
      <path fill={LIT} opacity=".7" d={on} />
      <g fill="#0e1523">
        <path d="M980 640h90v70h-90zM975 632h100v10H975zM990 710h6v100h-6zM1054 710h6v100h-6z" />
        <path d="M2010 590h22v230h-22zM2050 620h22v200h-22z" />
      </g>
      <path fill="#0b111c" d={`M0 806h${TILE}v94H0z`} />
    </>
  );
}

/* ── Queens ────────────────────────────────────────────────────── */

function Skyline() {
  let back = "";
  let front = "";
  let on = "";
  street(5, [34, 78], [0, 8], (x, w, r) => {
    // Tallest towards the middle of the tile, like an island seen side-on.
    const rise = 1 - Math.abs(x - 1500) / 1500;
    const h = 60 + Math.round((0.35 + r() * 0.65) * 250 * Math.max(0.15, rise));
    back += box(x, 690 - h, w, h + 40);
    if (r() < 0.25) back += box(x + w * 0.25, 690 - h - 22, w / 2, 24) + box(x + w / 2 - 1, 690 - h - 64, 3, 44);
    on += windows(x, 698 - h, w, h, [3, 4], [9, 11], r, 0.2).on;
  });
  street(8, [50, 110], [4, 40], (x, w, r) => {
    const h = 34 + Math.round(r() * 50);
    front += box(x, 700 - h, w, h + 40);
  });
  return (
    <>
      <path fill="#262b48" d={back} />
      <path fill="#ffd9a0" opacity=".75" d={on} />
      <path fill="#1c2140" d={front} />
      <path fill="#141a34" d={`M0 706h${TILE}v200H0z`} />
      {/* City light on the river. */}
      <path stroke="#ffb347" strokeOpacity=".2" strokeWidth="2" d="M240 722h90M520 738h60M900 726h140M1180 744h90M1400 722h200M1680 740h120M1960 728h70M2200 742h80" />
      {/* A steel arch over the water. */}
      <g fill="none" stroke="#2f3558" strokeWidth="7">
        <path d="M60 700Q330 440 600 700M60 676h540" />
        <path strokeWidth="3" d="M130 640v36M200 590v86M265 566v110M330 558v118M395 566v110M460 590v86M530 640v36" />
      </g>
    </>
  );
}

function Walkups() {
  let on = "";
  let off = "";
  let tanks = "";
  const walls = ["", "", ""];
  let trim = "";
  street(42, [130, 210], [0, 0], (x, w, r) => {
    const floors = 3 + Math.floor(r() * 3);
    const h = floors * 56 + 24;
    const y = 830 - h;
    walls[Math.floor(r() * 3)] += box(x, y, w + 1, h + 70);
    trim += box(x - 3, y - 7, w + 6, 10);
    const win = windows(x, y + 22, w, h - 20, [20, 32], [38, 56], r, 0.42);
    on += win.on;
    off += win.off;
    if (r() < 0.4) {
      const t = x + Math.round(w * 0.3);
      tanks += `M${t} ${y - 70}l22 -16 22 16zM${t + 2} ${y - 70}h40v38h-40zM${t + 6} ${y - 32}h4v28h-4zM${t + 34} ${y - 32}h4v28h-4z`;
    }
  });
  return (
    <>
      <path fill="#0f0e18" d={tanks} />
      {["#2a1d24", "#231a26", "#2e221f"].map((fill, i) => (
        <path key={fill} fill={fill} d={walls[i]} />
      ))}
      <path fill="#171019" d={trim} />
      {/* Filler where the last building stops short of the tile edge. */}
      <path fill="#17121b" d={`M2180 700h220v200h-220z`} style={{ mixBlendMode: "darken" }} />
      <path fill="#130e15" d={off} />
      <path fill={LIT} opacity=".88" d={on} />
    </>
  );
}

/* ── Trackside ─────────────────────────────────────────────────── */

function Catenary() {
  const poles = [300, 1100, 1900];
  return (
    <>
      {poles.map((x) => (
        <path key={x} fill="#08090e" d={`M${x} 250h14v650h-14zM${x - 110} 290h120v7h-120zM${x - 100} 292l100 -36v8l-92 34z`} />
      ))}
      <path
        fill="none"
        stroke="#08090e"
        strokeWidth="3"
        d={[-610, 190, 990, 1790].map((x) => `M${x} 300q400 56 800 0M${x} 352h800`).join("")}
      />
      <path fill="#07080c" d={`M0 850h${TILE}v50H0z`} />
    </>
  );
}

function Trestle() {
  const posts = Array.from({ length: 12 }, (_, i) => i * 200);
  return (
    <g fill="#08090f">
      <path d={`M0 772h${TILE}v9H0zM0 846h${TILE}v60H0z`} />
      <path d={posts.map((x) => box(x, 764, 12, 90)).join("")} />
      <path fill="none" stroke="#08090f" strokeWidth="5" d={posts.map((x) => `M${x + 12} 781l188 65M${x + 200} 781l-188 65`).join("")} />
      {[500, 1300, 2100].map((x) => (
        <g key={x}>
          <path d={`M${x} 480h9v300h-9zM${x} 480h-56v7h56zM${x - 70} 484h30l5 12h-40z`} />
          <ellipse cx={x - 55} cy="498" rx="15" ry="4" fill={LIT} />
        </g>
      ))}
    </g>
  );
}

const ART: Record<SceneKind, Record<keyof typeof LAYERS, () => ReactNode>> = {
  suburb: { far: Hills, mid: Houses, near: Catenary },
  transit: { far: Ridge, mid: Yards, near: Catenary },
  queens: { far: Skyline, mid: Walkups, near: Trestle },
};

/** Three copies cover any window up to 4800px wide at every shift. */
function Tile({ id, children }: { id: string; children: ReactNode }) {
  return (
    <svg width={TILE * 3} height={H} viewBox={`0 0 ${TILE * 3} ${H}`}>
      <g id={id}>{children}</g>
      <use href={`#${id}`} x={TILE} />
      <use href={`#${id}`} x={TILE * 2} />
    </svg>
  );
}

const stars = (() => {
  const r = random(3);
  return Array.from({ length: 90 }, () => box(Math.round(r() * 1600), Math.round(r() * 420), 1.5, 1.5)).join("");
})();

/** Memoised: it never re-renders. Ride moves it with CSS variables only. */
export const Scenery = memo(function Scenery() {
  return (
    <div className="ride-scenery" aria-hidden>
      {(Object.keys(ART) as SceneKind[]).map((scene) => (
        <div key={scene} className={`ride-scene ride-sky-${scene}`} style={{ opacity: `var(--scene-${scene})` }}>
          <svg className="ride-stars" width="100%" height="420" viewBox="0 0 1600 420" preserveAspectRatio="xMidYMin slice">
            <path fill="#faf3dd" opacity={scene === "suburb" ? 0.25 : 0.6} d={stars} />
          </svg>
          {(Object.keys(LAYERS) as (keyof typeof LAYERS)[]).map((layer) => {
            const Art = ART[scene][layer];
            return (
              <div key={layer} className="ride-layer" style={{ transform: `translate3d(var(--shift-${layer}), 0, 0)` }}>
                <Tile id={`${scene}-${layer}`}>
                  <Art />
                </Tile>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
});
