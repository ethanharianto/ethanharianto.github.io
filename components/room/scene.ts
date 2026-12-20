import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { trainAt } from "@/lib/room/train";
import { FrameStats } from "@/lib/room/stats";
import type { LayerId } from "@/lib/room/layers";

/**
 * Ethan's Astoria apartment at 2am, built in code. Units are metres:
 * x across the room, y up, z toward the viewer. The back wall is z=0,
 * the seated eye is at z≈3.3. Nothing here is React; Room.tsx drives it.
 *
 * The room, its light and everything that moves are code. The hero props
 * (lamp, chairs, camera, plants, frame, cassette player) and the surface
 * textures are CC0 scans from Poly Haven, compressed to meshopt + WebP
 * under /public/room.
 */

const MODELS = [
  "Camera_01",
  "desk_lamp_arm_01",
  "mid_century_lounge_chair",
  "potted_plant_02",
  "potted_plant_04",
  "standing_picture_frame_01",
  "portable_cassette_player",
  "adjustable_wrench",
] as const;
const SURFACES = ["herringbone_parquet", "painted_plaster_wall", "poly_wool_herringbone", "natural_walnut_veneer", "oak_veneer_01"] as const;
type Surface = { diff: THREE.Texture; nor: THREE.Texture; arm: THREE.Texture };
export interface RoomAssets {
  models: Record<(typeof MODELS)[number], THREE.Object3D>;
  surfaces: Record<(typeof SURFACES)[number], Surface>;
}

export async function loadAssets(): Promise<RoomAssets> {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const tl = new THREE.TextureLoader();
  const [models, surfaces] = await Promise.all([
    Promise.all(MODELS.map(async (id) => [id, (await gltf.loadAsync(`/room/models/${id}.glb`)).scene] as const)),
    Promise.all(
      SURFACES.map(async (id) => {
        const [diff, nor, arm] = await Promise.all(["diff", "nor", "arm"].map((k) => tl.loadAsync(`/room/tex/${id}_${k}.webp`)));
        diff.colorSpace = THREE.SRGBColorSpace;
        for (const t of [diff, nor, arm]) (t.wrapS = t.wrapT = THREE.RepeatWrapping), (t.anisotropy = 8);
        return [id, { diff, nor, arm }] as const;
      }),
    ),
  ]);
  return { models: Object.fromEntries(models) as unknown as RoomAssets["models"], surfaces: Object.fromEntries(surfaces) as unknown as RoomAssets["surfaces"] };
}

export type ObjectId = "books" | "records" | "camera" | "corkboard" | "workbench" | "window";

export interface RoomOptions {
  host: HTMLElement;
  assets: RoomAssets;
  /** the debug view: its root, the stats readout and the frame-time graph */
  debug: { root: HTMLElement; stats: HTMLElement; graph: HTMLCanvasElement };
  reduced: boolean;
  weather: "rain" | "snow" | "none";
  night: number;
  books: { title: string; author: string; note: string | null }[];
  records: string[];
  projects: { title: string; tags: string[] }[];
  hasCamera: boolean;
  portrait: string | null;
  fonts: { serif: string; mono: string };
  on: {
    pick: (id: ObjectId | null) => void;
    hover: (id: ObjectId | null, x: number, y: number) => void;
    arrived: () => void;
  };
}

export interface RoomHandle {
  /** cover: how much of the canvas the panel hides, from the right (desktop) and from the bottom (phone sheet) */
  focus: (id: ObjectId | null, cover: { x: number; y: number }) => void;
  pickBook: (k: number | null) => void;
  setDebug: (on: boolean) => void;
  /** switch one render layer on or off, live */
  setLayer: (id: LayerId, on: boolean) => void;
  /** the layers this device renders (contact shadows are wide-screen only) */
  layers: LayerId[];
  state: (s: string) => void;
  dispose: () => void;
}

/* ── small helpers ───────────────────────────────────────────── */

const mulberry32 = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width > maxW && line) {
      g.fillText(line, x, y);
      y += lh;
      line = word;
    } else line = next;
  }
  if (line) g.fillText(line, x, y);
  return y + lh;
}

const std = (color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

/** UVs in metres, projected along each face's normal, so one texture scale reads the same on every surface. */
function metricUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i), p.getY(i));
    else if (ay >= az) uv.setXY(i, p.getX(i), p.getZ(i));
    else uv.setXY(i, p.getX(i), p.getY(i));
  }
  return g;
}

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
  // nothing real has knife edges: round every box a little
  const r = Math.min(0.01, Math.min(w, h, d) * 0.3);
  const m = new THREE.Mesh(metricUV(r > 0.0008 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d)), mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  m.userData.box = true;
  parent.add(m);
  return m;
}

/* ── procedural surfaces ─────────────────────────────────────── */

function noiseTex(base: string, amount: number, seed: number, size = 256) {
  const rnd = mulberry32(seed);
  const t = canvasTex(size, size, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rnd() - 0.5) * amount;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Normal map of water drops and a few runs, for the rain glass. */
function dropsTex(seed: number) {
  const rnd = mulberry32(seed);
  const S = 512;
  const t = canvasTex(
    S,
    S,
    (g) => {
      const img = g.createImageData(S, S);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) (d[i] = 128), (d[i + 1] = 128), (d[i + 2] = 255), (d[i + 3] = 255);
      const drop = (cx: number, cy: number, r: number) => {
        for (let y = -r; y <= r; y++)
          for (let x = -r; x <= r; x++) {
            const q = (x * x + y * y) / (r * r);
            if (q > 1) continue;
            const px = (((cx + x) % S) + S) % S;
            const py = (((cy + y) % S) + S) % S;
            const k = (py * S + px) * 4;
            const nz = Math.sqrt(1 - q);
            d[k] = 128 + (x / r) * 127 * 0.9;
            d[k + 1] = 128 - (y / r) * 127 * 0.9;
            d[k + 2] = 128 + nz * 127;
          }
      };
      for (let i = 0; i < 420; i++) drop(rnd() * S, rnd() * S, 1.5 + rnd() * rnd() * 7);
      for (let i = 0; i < 14; i++) {
        const x = rnd() * S;
        let y = rnd() * S;
        const len = 40 + rnd() * 140;
        for (let s = 0; s < len; s += 2) drop(x + Math.sin(s / 13) * 2, (y += 2), 2);
      }
      g.putImageData(img, 0, 0);
    },
    false,
  );
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * One layer of skyline on a transparent canvas: setbacks, water towers, spires,
 * and windows lit floor by floor the way a real block is (some offices all on,
 * most apartments a few), with street glow rising up the facades.
 */
function skylineTex(seed: number, rows: { minH: number; maxH: number; minW: number; maxW: number }, lit: number, tone: string, cell = 1, width = 2048, glow = 0.5) {
  const rnd = mulberry32(seed);
  const base = new THREE.Color(tone);
  return canvasTex(width, 512, (g, w, h) => {
    const facade = (x: number, top: number, bw: number) => {
      const c = base.clone().multiplyScalar(0.8 + rnd() * 0.45);
      const gr = g.createLinearGradient(0, top, 0, h);
      gr.addColorStop(0, `#${c.getHexString()}`);
      gr.addColorStop(1, `#${c.clone().lerp(new THREE.Color("#5a3a26"), 0.35 * glow).getHexString()}`);
      g.fillStyle = gr;
      g.fillRect(x, top, bw, h - top);
      // rim of light on one edge
      g.fillStyle = `rgba(255,190,140,${0.05 + 0.06 * glow})`;
      g.fillRect(x + bw - Math.max(1, cell), top, Math.max(1, cell), h - top);
    };
    const windows = (x: number, top: number, bw: number) => {
      const cw = (4 + rnd() * 4) * cell,
        ch = (5 + rnd() * 3) * cell,
        gx = cw + (3 + rnd() * 4) * cell,
        gy = ch + (5 + rnd() * 4) * cell;
      const office = rnd() < 0.3;
      const hue = rnd();
      for (let wy = top + 8 * cell; wy < h - 6 * cell; wy += gy) {
        // a whole floor tends to be on or off together
        const floorOn = office ? rnd() < lit * 1.8 : rnd() < 0.85;
        for (let wx = x + 4 * cell; wx < x + bw - cw - 3 * cell; wx += gx) {
          if (!floorOn || rnd() > (office ? 0.92 : lit)) continue;
          const a = 0.35 + rnd() * 0.65;
          g.fillStyle = office
            ? hue < 0.5
              ? `rgba(225,240,255,${a})`
              : `rgba(255,244,214,${a})`
            : rnd() < 0.82
              ? `rgba(255,${176 + rnd() * 50},${96 + rnd() * 60},${a})`
              : `rgba(150,190,255,${a * 0.8})`;
          g.fillRect(wx, wy, cw, ch);
        }
      }
    };
    let x = -rnd() * 40;
    while (x < w) {
      const bw = rows.minW + rnd() * (rows.maxW - rows.minW);
      const bh = rows.minH + rnd() * (rows.maxH - rows.minH);
      const top = h - bh;
      facade(x, top, bw);
      windows(x, top, bw);
      // a setback tier
      if (rnd() < 0.45) {
        const tw = bw * (0.45 + rnd() * 0.3),
          tx = x + (bw - tw) * rnd(),
          th = bh * (0.08 + rnd() * 0.18);
        facade(tx, top - th, tw);
        windows(tx, top - th, tw);
      }
      g.fillStyle = tone;
      const roll = rnd();
      if (roll < 0.28 && cell >= 0.7) {
        // a water tower on stilts with its conical cap
        const r = (7 + rnd() * 5) * cell,
          cx = x + bw * (0.25 + rnd() * 0.5),
          legs = 6 * cell,
          tank = r * 1.3;
        g.fillRect(cx - r * 0.8, top - legs, 1.5 * cell, legs);
        g.fillRect(cx + r * 0.8, top - legs, 1.5 * cell, legs);
        g.fillRect(cx - r, top - legs - tank, r * 2, tank);
        g.beginPath();
        g.moveTo(cx - r * 1.05, top - legs - tank);
        g.lineTo(cx, top - legs - tank - r * 0.8);
        g.lineTo(cx + r * 1.05, top - legs - tank);
        g.fill();
      } else if (roll < 0.4) {
        // a spire or a mast with its red light
        const cx = x + bw / 2,
          sh = (20 + rnd() * 50) * cell;
        g.beginPath();
        g.moveTo(cx - bw * 0.18, top);
        g.lineTo(cx, top - sh);
        g.lineTo(cx + bw * 0.18, top);
        g.fill();
        g.fillStyle = "rgba(255,60,50,0.9)";
        g.fillRect(cx - cell, top - sh - 2 * cell, 2 * cell, 2 * cell);
      }
      // butt buildings together or leave a real gap: a 1px gap reads as a seam
      x += rnd() < 0.55 ? bw - 1 : bw + (4 + rnd() * 14) * cell;
    }
  });
}

function labelTex(lines: { text: string; font: string; color: string; y: number }[], w: number, h: number, bg?: string) {
  return canvasTex(w, h, (g) => {
    if (bg) {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
    }
    for (const l of lines) {
      g.font = l.font;
      g.fillStyle = l.color;
      g.fillText(l.text, 40, l.y);
    }
  });
}

/* ── the room ────────────────────────────────────────────────── */

const BASE = { pos: new THREE.Vector3(0, 1.15, 3.3), target: new THREE.Vector3(0, 1.22, 0) };
const POSES: Record<ObjectId, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  books: { pos: new THREE.Vector3(-1.85, 1.18, 1.25), target: new THREE.Vector3(-1.85, 1.02, 0.1) },
  records: { pos: new THREE.Vector3(-0.42, 1.28, 1.25), target: new THREE.Vector3(-0.42, 0.8, 0.38) },
  camera: { pos: new THREE.Vector3(0.22, 1.08, 1.2), target: new THREE.Vector3(0.22, 0.8, 0.52) },
  corkboard: { pos: new THREE.Vector3(-1.08, 1.6, 1.3), target: new THREE.Vector3(-1.08, 1.58, 0) },
  workbench: { pos: new THREE.Vector3(1.7, 1.5, 1.95), target: new THREE.Vector3(1.7, 1.28, 0.25) },
  window: { pos: new THREE.Vector3(-0.39, 1.4, 0.62), target: new THREE.Vector3(-0.39, 2.3, -6) },
};

// the scanned arm lamp clamps to the back edge; its shade faces the model's -z, turned here toward the desk
const LAMP = { rot: 1.4, height: 0.62, head: [-0.095, 0.46, -0.012] as const };

export function createRoom(o: RoomOptions): RoomHandle {
  const t0 = performance.now();
  const timings: Record<string, number> = {};
  const narrow = () => o.host.clientWidth < 768;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, narrow() ? 1 : 1.75));
  renderer.shadowMap.enabled = true;
  // the room is still: redraw the two shadow maps only when a caster moves (a book, the tonearm)
  renderer.shadowMap.autoUpdate = false;
  let shadowsDirty = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.info.autoReset = false;
  renderer.domElement.setAttribute("aria-hidden", "true");
  o.host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.03, 200);
  camera.position.copy(BASE.pos);
  camera.lookAt(BASE.target);

  const actions: THREE.Object3D[] = [];
  const act = (obj: THREE.Object3D, id: ObjectId) => {
    obj.userData.action = id;
    actions.push(obj);
    return obj;
  };
  const tickers: ((t: number, dt: number) => void)[] = [];

  /** Put a scanned prop on a surface: base at y, centred on x/z, at its real size unless a height is given. */
  const props: THREE.Object3D[] = [];
  const place = (id: keyof RoomAssets["models"], x: number, y: number, z: number, rotY: number, parent: THREE.Object3D = scene, height?: number) => {
    const m = o.assets.models[id];
    if (height) m.scale.multiplyScalar(height / new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).y);
    const b = new THREE.Box3().setFromObject(m);
    const c = b.getCenter(new THREE.Vector3());
    m.position.sub(new THREE.Vector3(c.x, b.min.y, c.z));
    const g = new THREE.Group();
    g.add(m);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    props.push(g);
    m.traverse((n) => {
      if ((n as THREE.Mesh).isMesh) n.castShadow = n.receiveShadow = true;
    });
    return g;
  };

  /* materials: scanned surfaces, tiled in metres (see metricUV) */
  const scanned: { mat: THREE.MeshStandardMaterial; maps: Partial<Record<"map" | "normalMap" | "roughnessMap" | "aoMap", THREE.Texture | null>>; roughness: number }[] = [];
  const surface = (s: Surface, metres: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const t = (src: THREE.Texture) => {
      const c = src.clone();
      c.repeat.setScalar(1 / metres);
      return c;
    };
    const mat = new THREE.MeshStandardMaterial({ map: t(s.diff), normalMap: t(s.nor), roughnessMap: t(s.arm), aoMap: t(s.arm), roughness: 1, metalness: 0, ...extra });
    scanned.push({ mat, maps: { map: mat.map, normalMap: mat.normalMap, roughnessMap: mat.roughnessMap, aoMap: mat.aoMap }, roughness: 1 });
    return mat;
  };
  const S = o.assets.surfaces;
  // prewar Astoria: painted plaster, herringbone oak
  const wall = surface(S.painted_plaster_wall, 1.6, { color: "#b9a990" });
  const floor = surface(S.herringbone_parquet, 1.4, { color: "#a88a70" });
  const oak = surface(S.oak_veneer_01, 0.9);
  const walnut = surface(S.natural_walnut_veneer, 0.9);
  const steel = std("#2b2e33", 0.45, 0.85);
  const black = std("#111214", 0.35, 0.2);

  /* shell: 5m wide, 4m deep, 2.7m tall, with a window in the back wall */
  const shell = new THREE.Group();
  scene.add(shell);
  const W = 5,
    H = 2.7,
    D = 4.2;
  const win = { x0: -0.78, x1: 0.78, y0: 0.98, y1: 2.24 };
  const floorMesh = new THREE.Mesh(metricUV(new THREE.PlaneGeometry(W, D)), floor);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, D / 2);
  floorMesh.receiveShadow = true;
  shell.add(floorMesh);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std("#2a2724", 1));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, H, D / 2);
  shell.add(ceil);
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(metricUV(new THREE.PlaneGeometry(D, H)), wall);
    m.rotation.y = -side * (Math.PI / 2);
    m.position.set((side * W) / 2, H / 2, D / 2);
    m.receiveShadow = true;
    shell.add(m);
  }
  // back wall in four pieces around the window opening
  const t = 0.18;
  box(win.x0 + W / 2, H, t, wall, (-W / 2 + win.x0) / 2, H / 2, -t / 2, shell);
  box(W / 2 - win.x1, H, t, wall, (W / 2 + win.x1) / 2, H / 2, -t / 2, shell);
  box(win.x1 - win.x0, win.y0, t, wall, 0, win.y0 / 2, -t / 2, shell);
  box(win.x1 - win.x0, H - win.y1, t, wall, 0, (H + win.y1) / 2, -t / 2, shell);
  // frame, mullion, sill
  const frame = std("#d8d2c4", 0.55);
  const ww = win.x1 - win.x0,
    wh = win.y1 - win.y0;
  box(ww + 0.08, 0.05, 0.08, frame, 0, win.y1, -0.02, shell);
  box(ww + 0.08, 0.05, 0.08, frame, 0, win.y0, -0.02, shell);
  box(0.05, wh, 0.08, frame, win.x0, (win.y0 + win.y1) / 2, -0.02, shell);
  box(0.05, wh, 0.08, frame, win.x1, (win.y0 + win.y1) / 2, -0.02, shell);
  box(0.035, wh, 0.06, frame, 0, (win.y0 + win.y1) / 2, -0.03, shell);
  box(0.035, 0.035, 0.06, frame, 0, win.y0 + wh * 0.55, -0.03, shell).scale.x = ww / 0.035;
  box(ww + 0.2, 0.035, 0.2, frame, 0, win.y0 - 0.03, 0.06, shell);
  // prewar trim: a tall painted baseboard and a crown, on all three walls
  const trim = std("#d9d0bf", 0.5);
  box(W, 0.16, 0.025, trim, 0, 0.08, 0.012, shell);
  box(W, 0.09, 0.05, trim, 0, H - 0.045, 0.025, shell);
  for (const side of [-1, 1]) {
    box(0.025, 0.16, D, trim, side * (W / 2 - 0.012), 0.08, D / 2, shell);
    box(0.05, 0.09, D, trim, side * (W / 2 - 0.025), H - 0.045, D / 2, shell);
  }
  // the radiator under the window: every NYC apartment has one, painted over many times
  const radiator = new THREE.Group();
  radiator.position.set(0, 0, 0.11);
  shell.add(radiator);
  const radPaint = std("#c9c1b1", 0.42, 0.35);
  const fins = new THREE.InstancedMesh(new RoundedBoxGeometry(0.045, 0.62, 0.16, 2, 0.02), radPaint, 22);
  for (let i = 0; i < 22; i++) fins.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-0.58 + i * 0.055, 0.42, 0));
  fins.castShadow = fins.receiveShadow = true;
  radiator.add(fins);
  box(1.24, 0.03, 0.05, radPaint, 0, 0.14, 0, radiator);
  box(1.24, 0.03, 0.05, radPaint, 0, 0.7, 0, radiator);
  // rug
  const rug = new THREE.Mesh(metricUV(new THREE.PlaneGeometry(2.4, 1.6)), surface(S.poly_wool_herringbone, 0.5, { color: "#8f7a6a" }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.1, 0.004, 1.5);
  rug.receiveShadow = true;
  shell.add(rug);

  /* outside: sky, three skyline layers, the el, weather */
  const outside = act(new THREE.Group(), "window");
  scene.add(outside);
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 90),
    new THREE.ShaderMaterial({
      uniforms: { night: { value: o.night } },
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `varying vec2 vUv; uniform float night;
        void main(){
          float y = vUv.y;
          vec3 nightTop = vec3(0.012,0.016,0.04), nightLow = vec3(0.16,0.08,0.06);
          vec3 dayTop = vec3(0.32,0.42,0.58), dayLow = vec3(0.72,0.66,0.6);
          vec3 top = mix(dayTop, nightTop, night), low = mix(dayLow, nightLow, night);
          gl_FragColor = vec4(mix(low, top, smoothstep(0.42, 0.75, y)), 1.0);
        }`,
      depthWrite: false,
    }),
  );
  sky.position.set(0, 10, -90);
  outside.add(sky);
  const lit = 0.04 + 0.42 * o.night;
  const layers: [number, number, number, number, string, number][] = [
    // seed, z, width, height, tone, brightness
    // further is hazier and lighter: the air between Astoria and Manhattan
    [21, -70, 220, 50, "#262c3c", 0.85],
    [22, -34, 110, 24, "#171b25", 0.95],
    [23, -12, 44, 11, "#0f1115", 1],
  ];
  for (const [seed, z, w, h, tone, b] of layers) {
    const tex =
      z < -50
        ? skylineTex(seed, { minH: 70, maxH: 300, minW: 18, maxW: 60 }, lit, tone, 0.4, 4096, o.night)
        : z < -20
          ? skylineTex(seed, { minH: 120, maxH: 280, minW: 50, maxW: 140 }, lit, tone, 0.7, 2048, o.night)
          : skylineTex(seed, { minH: 170, maxH: 280, minW: 160, maxW: 320 }, lit, tone, 1, 2048, o.night);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), // opaque with a cutout, so the rain glass (which refracts opaque things only) still shows the city
      new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, color: new THREE.Color().setScalar(b) }));
    m.position.set(0, h / 2 - (z < -50 ? 8 : z < -20 ? 12 : 8), z);
    outside.add(m);
    // a band of lit haze at the foot of each layer, in front of it
    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h * 0.5),
      new THREE.MeshBasicMaterial({
        map: canvasTex(8, 128, (g2, cw, ch) => {
          const gr = g2.createLinearGradient(0, ch, 0, 0);
          gr.addColorStop(0, `rgba(255,170,110,${0.1 + 0.18 * o.night})`);
          gr.addColorStop(1, "rgba(255,170,110,0)");
          g2.fillStyle = gr;
          g2.fillRect(0, 0, cw, ch);
        }),
        transparent: true,
        depthWrite: false,
      }),
    );
    haze.position.set(0, m.position.y - h / 2 + h * 0.25, z + 0.5);
    outside.add(haze);
  }
  // sodium street glow below the window line
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 6),
    new THREE.MeshBasicMaterial({
      map: canvasTex(256, 64, (g, w, h) => {
        const gr = g.createLinearGradient(0, h, 0, 0);
        gr.addColorStop(0, "rgba(255,170,70,0.55)");
        gr.addColorStop(1, "rgba(255,170,70,0)");
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      }),
      opacity: 0.5,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.set(0, -1.5, -6);
  outside.add(glow);

  // the elevated line on 31st Street, and its train
  const el = new THREE.Group();
  el.position.set(0, 0, -4.2);
  outside.add(el);
  const girder = std("#1b1d20", 0.7, 0.6);
  box(90, 0.32, 2.6, girder, 0, 0.82, 0, el);
  for (let x = -42; x <= 42; x += 7) box(0.3, 7, 0.3, girder, x, -2.7, 0, el);
  const train = new THREE.Group();
  el.add(train);
  const carW = 15.2,
    cars = 4;
  const winTex = canvasTex(1024, 64, (g, w, h) => {
    g.fillStyle = "#14171b";
    g.fillRect(0, 0, w, h);
    for (let x = 30; x < w - 60; x += 92) {
      g.fillStyle = "#fff4dc";
      g.fillRect(x, 10, 66, 40);
    }
  });
  const carBody = std("#8a9098", 0.35, 0.8);
  const carWin = new THREE.MeshStandardMaterial({ color: "#111", emissive: "#fff1d6", emissiveIntensity: 0.85, emissiveMap: winTex, map: winTex });
  for (let c = 0; c < cars; c++) {
    const x = c * (carW + 0.6);
    box(carW, 2.2, 2.6, carBody, x, 2.1, 0, train).castShadow = false;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(carW - 0.6, 0.62), carWin);
    strip.position.set(x, 2.35, 1.31);
    train.add(strip);
  }
  const trainLen = cars * (carW + 0.6);
  const trainLight = new THREE.PointLight("#dfe8ff", 0, 14, 1.6);
  trainLight.position.set(0, 2.1, -2.4);
  scene.add(trainLight);
  train.visible = false;
  tickers.push((time) => {
    const p = o.reduced ? null : trainAt(time);
    train.visible = p !== null;
    if (p === null) {
      trainLight.intensity = 0;
      return;
    }
    const x = -60 + p * (120 + trainLen);
    train.position.x = x - trainLen;
    const head = x - trainLen / 2;
    trainLight.position.x = THREE.MathUtils.clamp(head, -3, 3);
    // bright while the cars are in front of the window, with a flicker at the car gaps
    trainLight.intensity = 9 * smooth(-trainLen / 2 - 6, -trainLen / 2 + 2, -Math.abs(head)) * (0.8 + 0.2 * Math.sin(time * 40));
  });

  // the glass: rain refracts the city through it; otherwise a faint reflection
  const glassGeo = new THREE.PlaneGeometry(ww, wh);
  const glassMat =
    o.weather === "rain"
      ? new THREE.MeshPhysicalMaterial({ transmission: 1, roughness: 0.08, thickness: 0.02, ior: 1.33, normalMap: dropsTex(31), normalScale: new THREE.Vector2(1.6, 1.6), metalness: 0 })
      : new THREE.MeshPhysicalMaterial({ color: "#a9c4d8", transparent: true, opacity: 0.07, roughness: 0.04, metalness: 0 });
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(0, (win.y0 + win.y1) / 2, -0.03);
  glass.userData.passRay = true;
  scene.add(glass);
  if (o.weather === "rain" && glassMat.normalMap) {
    const nm = glassMat.normalMap;
    nm.repeat.set(1.4, 1.1);
    if (!o.reduced) tickers.push((_, dt) => (nm.offset.y += dt * 0.018));
  }
  if (o.weather === "snow") {
    const N = 1400;
    const rnd = mulberry32(41);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(rnd() - 0.5) * 18, rnd() * 12 - 4, -0.6 - rnd() * 9], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#f4f6ff", size: 0.045, transparent: true, opacity: 0.85, depthWrite: false }));
    outside.add(snow);
    if (!o.reduced)
      tickers.push((time, dt) => {
        for (let i = 0; i < N; i++) {
          let y = pos[i * 3 + 1] - dt * (0.45 + (i % 7) * 0.06);
          if (y < -4) y += 12;
          pos[i * 3 + 1] = y;
          pos[i * 3] += Math.sin(time * 0.7 + i) * dt * 0.08;
        }
        geo.attributes.position.needsUpdate = true;
      });
  }
  // sky light through the window: it throws the frame and mullions across the desk and floor
  const moon = new THREE.DirectionalLight("#9fb4ff", 0.9 + 2.2 * (1 - o.night));
  moon.position.set(-0.9, 3.7, -2.4);
  moon.target.position.set(0, 0.5, 1.3);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 9 });
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.02;
  scene.add(moon, moon.target);

  /* desk under the window, lamp, mug */
  const desk = new THREE.Group();
  scene.add(desk);
  box(1.7, 0.045, 0.72, oak, -0.1, 0.74, 0.42, desk);
  for (const [x, z] of [[-0.9, 0.12], [0.7, 0.12], [-0.9, 0.72], [0.7, 0.72]]) box(0.045, 0.72, 0.045, black, x, 0.36, z, desk);
  box(0.5, 0.16, 0.5, walnut, 0.48, 0.62, 0.47, desk);

  const lampWarm = new THREE.Color("#ffb867");
  const lamp = new THREE.Group();
  lamp.position.set(0.55, 0.765, 0.12);
  desk.add(lamp);
  const lampModel = place("desk_lamp_arm_01", 0, 0, 0, LAMP.rot, lamp, LAMP.height);
  // the lamp's own shade would block its bulb's shadow map
  lampModel.traverse((m) => (m.castShadow = false));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), new THREE.MeshBasicMaterial({ color: lampWarm.clone().multiplyScalar(9) }));
  bulb.position.set(...LAMP.head);
  lamp.add(bulb);
  const spot = new THREE.SpotLight(lampWarm, 9, 6, 0.9, 0.7, 1.6);
  spot.position.copy(bulb.position);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.bias = -0.0004;
  spot.shadow.radius = 4;
  lamp.add(spot);
  spot.target.position.set(-0.5, 0, 0.33);
  lamp.add(spot.target);
  const fill = new THREE.PointLight(lampWarm, 1.4, 5, 1.4);
  fill.position.set(-0.12, 0.62, 0.12);
  lamp.add(fill);
  scene.add(new THREE.HemisphereLight("#4a5878", "#2a1c12", 0.55));

  // a diner mug, turned on a lathe, with a handle
  const glaze = std("#e9e4d8", 0.12, 0);
  const mug = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0, 0], [0.034, 0], [0.037, 0.004], [0.04, 0.09], [0.041, 0.095], [0.037, 0.095], [0.035, 0.012], [0, 0.012]].map(([x, y]) => new THREE.Vector2(x, y)),
      40,
    ),
    glaze,
  );
  mug.position.set(0.36, 0.765, 0.62);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 10, 24, Math.PI), glaze);
  handle.position.set(0.04, 0.05, 0);
  handle.rotation.z = -Math.PI / 2;
  mug.add(handle);
  mug.rotation.y = 2.2;
  desk.add(mug);

  /* record player and sleeves */
  const player = act(new THREE.Group(), "records");
  player.position.set(-0.42, 0.763, 0.38);
  scene.add(player);
  box(0.44, 0.08, 0.35, walnut, 0, 0.04, 0, player);
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.012, 48), std("#9aa0a6", 0.3, 0.9));
  platter.position.set(-0.04, 0.086, 0);
  player.add(platter);
  const vinyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.004, 64),
    std("#ffffff", 0.22, 0.1, {
      map: canvasTex(256, 256, (g, w) => {
        g.fillStyle = "#0b0b0c";
        g.fillRect(0, 0, w, w);
        for (let r = 30; r < 128; r += 2) {
          g.strokeStyle = `rgba(255,255,255,${0.02 + (r % 6 ? 0 : 0.03)})`;
          g.beginPath();
          g.arc(128, 128, r, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = "#b8452c";
        g.beginPath();
        g.arc(128, 128, 30, 0, Math.PI * 2);
        g.fill();
      }),
    }),
  );
  vinyl.position.y = 0.01;
  platter.add(vinyl);
  // the tonearm: post, tube, counterweight, headshell; it swings onto the record when you open Records
  const tonearm = new THREE.Group();
  tonearm.position.set(0.15, 0.08, -0.12);
  player.add(tonearm);
  const chrome = std("#c8ccd0", 0.18, 1);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.045, 20), chrome);
  post.position.y = 0.0225;
  tonearm.add(post);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.22, 10), chrome);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, 0.04, 0.11);
  tonearm.add(tube);
  const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 20), std("#2a2c2f", 0.4, 0.8));
  weight.rotation.x = Math.PI / 2;
  weight.position.set(0, 0.04, -0.03);
  tonearm.add(weight);
  const headshell = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.008, 0.032, 2, 0.002), std("#111", 0.4, 0.3));
  headshell.position.set(-0.004, 0.036, 0.228);
  headshell.rotation.y = 0.35;
  tonearm.add(headshell);
  const ARM_REST = 0.05,
    ARM_PLAY = -0.42;
  tonearm.rotation.y = ARM_REST;
  let spinning = false;
  tickers.push((_, dt) => {
    if (spinning && !o.reduced) platter.rotation.y -= dt * 3.49; // 33⅓ rpm
    const want = spinning ? ARM_PLAY : ARM_REST;
    const step = (want - tonearm.rotation.y) * (o.reduced ? 1 : Math.min(1, dt * 2.5));
    tonearm.rotation.y += step;
    if (Math.abs(step) > 1e-5) shadowsDirty = true;
  });
  const sleeveColors = ["#c9a227", "#b23a48", "#2f6f8f", "#3e6b4a", "#d9cfbd"];
  o.records.forEach((_, k) => {
    // plain sleeves of our own design: a colour, a shape, the artist's name
    const sleeve = canvasTex(256, 256, (g, w) => {
      g.fillStyle = sleeveColors[k % sleeveColors.length];
      g.fillRect(0, 0, w, w);
      g.fillStyle = "rgba(0,0,0,0.22)";
      g.beginPath();
      if (k % 3 === 0) g.arc(w * 0.62, w * 0.42, w * 0.26, 0, Math.PI * 2);
      else if (k % 3 === 1) g.rect(w * 0.12, w * 0.5, w * 0.76, w * 0.12);
      else g.moveTo(w * 0.2, w * 0.8), g.lineTo(w * 0.5, w * 0.2), g.lineTo(w * 0.8, w * 0.8);
      g.fill();
      g.fillStyle = "rgba(255,248,232,0.85)";
      g.font = `20px ${o.fonts.mono}`;
      g.fillText(o.records[k].toUpperCase(), 18, w - 22);
    });
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.31, 0.006), [0, 1, 2, 3, 4, 5].map((f) => std(f === 4 ? "#ffffff" : sleeveColors[k % sleeveColors.length], 0.85, 0, f === 4 ? { map: sleeve } : {})));
    s.position.set(-0.74 + k * 0.012, 0.92, 0.12 + k * 0.012);
    player.parent!.add(s);
    s.rotation.x = -0.16;
    s.rotation.y = 0.05 * k;
    act(s, "records");
  });

  /* camera on the desk */
  const cam = new THREE.Group();
  cam.position.set(0.22, 0.765, 0.52);
  cam.rotation.y = -0.5;
  scene.add(cam);
  place("Camera_01", 0, 0, 0, 0, cam);
  if (o.hasCamera) act(cam, "camera");

  /* bookshelf against the back wall, left of the window */
  const shelf = act(new THREE.Group(), "books");
  shelf.position.set(-1.85, 0, 0.17);
  scene.add(shelf);
  const sw = 0.92,
    sh = 2.05,
    sd = 0.32;
  box(0.025, sh, sd, oak, -sw / 2, sh / 2, 0, shelf);
  box(0.025, sh, sd, oak, sw / 2, sh / 2, 0, shelf);
  box(sw, sh, 0.01, walnut, 0, sh / 2, -sd / 2, shelf);
  const levels = [0.04, 0.46, 0.88, 1.3, 1.72, sh];
  for (const y of levels) box(sw, 0.025, sd, oak, 0, y, 0, shelf);
  const rnd = mulberry32(51);
  const filler: { x: number; y: number; w: number; h: number; d: number; lean: number; c: THREE.Color }[] = [];
  const palette = ["#6b2c2c", "#2c3e50", "#3d5a40", "#a08a5c", "#1f1f24", "#7a6248", "#4b3b5e", "#8c3b2a", "#c9b79c"];
  levels.slice(0, 4).forEach((y, li) => {
    let x = -sw / 2 + 0.03;
    const stop = li === 3 ? 0.1 : sw / 2 - 0.05;
    while (x < stop) {
      const w = 0.022 + rnd() * 0.03;
      const h = 0.2 + rnd() * 0.13;
      // leave a gap on the eye-height shelf for the real books (fits four)
      if (rnd() < 0.08 || (li === 2 && x > -0.1 && x < 0.12)) {
        x += li === 2 && x > -0.1 && x < 0.12 ? 0.22 : 0.05;
        continue;
      }
      filler.push({ x: x + w / 2, y: y + 0.0125 + h / 2, w, h, d: 0.16 + rnd() * 0.08, lean: 0, c: new THREE.Color(palette[Math.floor(rnd() * palette.length)]) });
      x += w + 0.002;
    }
  });
  // three spine designs (bands, a label, gilt lines), tinted per book; the page block shows on top
  const spines = [0, 1, 2].map((v) =>
    canvasTex(64, 256, (g, w, h) => {
      const r = mulberry32(70 + v);
      g.fillStyle = "#fff";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(0,0,0,0.28)";
      if (v === 0) g.fillRect(0, 18, w, 10), g.fillRect(0, h - 28, w, 10);
      if (v === 1) g.fillRect(8, 40, w - 16, 80);
      if (v === 2) g.fillRect(0, 0, w, 48);
      g.fillStyle = "rgba(255,226,160,0.75)";
      for (let k = 0; k < 2 + v; k++) g.fillRect(10, 60 + k * 26 + r() * 8, w - 20, 3);
      g.fillRect(14, 150 + r() * 40, w - 28, 2);
    }),
  );
  const fillGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
  const mtx = new THREE.Matrix4();
  spines.forEach((map, v) => {
    const mine = filler.filter((_, i) => i % 3 === v);
    const im = new THREE.InstancedMesh(fillGeo, std("#ffffff", 0.7, 0, { map }), mine.length);
    mine.forEach((b, i) => {
      mtx.compose(new THREE.Vector3(b.x, b.y, 0.02 - (0.24 - b.d) / 2), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d));
      im.setMatrixAt(i, mtx);
      im.setColorAt(i, b.c);
    });
    im.castShadow = im.receiveShadow = true;
    shelf.add(im);
  });
  // on the shelves: a plant up top, the cassette player beside the last row of books
  place("potted_plant_02", 0.22, levels[4] + 0.0125, 0.01, 0.4, shelf, 0.3);
  place("portable_cassette_player", 0.28, levels[3] + 0.0125, 0.0, -0.25, shelf);

  /* the real books, on the eye-height shelf, spines out */
  interface Book {
    root: THREE.Group;
    cover: THREE.Object3D;
    slot: { pos: THREE.Vector3; quat: THREE.Quaternion };
    k: number;
    target: number;
  }
  const bookColors = ["#5e1f1f", "#1f2c4a", "#24412f", "#4a2f4f"];
  const bw = 0.15,
    bh = 0.23,
    bt = 0.04;
  const books: Book[] = o.books.map((b, k) => {
    const root = new THREE.Group();
    const color = bookColors[k % bookColors.length];
    const board = std(color, 0.6);
    const pagesMat = std("#efe6d2", 0.9);
    // reading frame: cover faces +z, spine along x = -bw/2
    box(bw, bh, 0.004, board, 0, 0, -bt / 2, root);
    box(bw - 0.008, bh - 0.01, bt - 0.008, pagesMat, 0.004, 0, 0, root);
    const spineTex = labelTex(
      [
        { text: b.title.toUpperCase(), font: `600 44px ${o.fonts.serif}`, color: "#efe3c4", y: 74 },
        { text: b.author, font: `28px ${o.fonts.mono}`, color: "rgba(239,227,196,.7)", y: 112 },
      ],
      1024,
      150,
      color,
    );
    spineTex.center.set(0.5, 0.5);
    spineTex.rotation = -Math.PI / 2;
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.004, bh, bt), [
      board,
      std("#ffffff", 0.6, 0, { map: spineTex }),
      board,
      board,
      board,
      board,
    ]);
    spine.position.set(-bw / 2, 0, 0);
    root.add(spine);
    const hinge = new THREE.Object3D();
    hinge.position.set(-bw / 2, 0, bt / 2);
    root.add(hinge);
    const cover = box(bw, bh, 0.004, board, bw / 2, 0, 0, hinge);
    // the page under the cover carries the note
    const page = new THREE.Mesh(
      new THREE.PlaneGeometry(bw - 0.012, bh - 0.016),
      std("#ffffff", 0.9, 0, {
        map: canvasTex(768, 1180, (g, w) => {
          g.fillStyle = "#f2ead8";
          g.fillRect(0, 0, w, 1180);
          g.fillStyle = "#1d1a16";
          g.font = `400 64px ${o.fonts.serif}`;
          let y = wrapText(g, b.title, 64, 150, w - 128, 72);
          g.font = `26px ${o.fonts.mono}`;
          g.fillStyle = "#6d6457";
          g.fillText(b.author.toUpperCase(), 64, y + 6);
          g.fillRect(64, y + 46, 80, 2);
          if (b.note) {
            g.fillStyle = "#2a2621";
            g.font = `italic 40px ${o.fonts.serif}`;
            y = wrapText(g, b.note, 64, y + 130, w - 128, 56);
          }
          g.font = `22px ${o.fonts.mono}`;
          g.fillStyle = "#8b8273";
          g.fillText("— E.H.", 64, 1100);
        }),
      }),
    );
    page.position.set(0.004, 0, bt / 2 - 0.003);
    root.add(page);
    // on the shelf: spine toward the room
    const slotPos = new THREE.Vector3(-0.05 + k * (bt + 0.004), levels[2] + 0.0125 + bh / 2, 0.02);
    const slotQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
    root.position.copy(slotPos);
    root.quaternion.copy(slotQuat);
    root.traverse((m) => ((m as THREE.Mesh).castShadow = true));
    shelf.add(root);
    return { root, cover: hinge, slot: { pos: slotPos, quat: slotQuat }, k: 0, target: 0 };
  });
  // where an opened book is held: in front of the books pose, spread centered
  scene.updateMatrixWorld(true);
  const holdPos = (() => {
    const p = POSES.books;
    const dir = p.target.clone().sub(p.pos).normalize();
    return shelf.worldToLocal(p.pos.clone().add(dir.multiplyScalar(0.62)).add(new THREE.Vector3(bw / 2, -0.01, 0)));
  })();
  const holdQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(POSES.books.pos, POSES.books.target, new THREE.Vector3(0, 1, 0)));
  // a warm reading light that comes up while a book is in hand
  const reading = new THREE.PointLight("#ffd9a8", 0, 1.6, 1.2);
  reading.position.copy(holdPos).add(new THREE.Vector3(0.15, 0.25, 0.35));
  shelf.add(reading);
  tickers.push((_, dt) => {
    reading.intensity = 1.1 * Math.max(0, ...books.map((b) => b.k));
    for (const b of books) {
      const step = o.reduced ? 1 : dt / 1.1;
      const k0 = b.k;
      b.k = b.target > b.k ? Math.min(b.target, b.k + step) : Math.max(b.target, b.k - step);
      if (b.k !== k0) shadowsDirty = true;
      const p1 = smooth(0, 0.25, b.k),
        p2 = smooth(0.2, 0.7, b.k),
        p3 = smooth(0.65, 1, b.k);
      const out = b.slot.pos.clone().add(new THREE.Vector3(0, 0, 0.2 * p1));
      b.root.position.lerpVectors(out, holdPos, ease(p2));
      b.root.quaternion.slerpQuaternions(b.slot.quat, holdQuat, ease(p2));
      b.cover.rotation.y = -0.96 * Math.PI * ease(p3);
    }
  });

  /* corkboard: a Polaroid and a card */
  const cork = act(new THREE.Group(), "corkboard");
  cork.position.set(-1.08, 1.6, 0.01);
  scene.add(cork);
  box(0.6, 0.78, 0.02, std("#ffffff", 1, 0, { map: noiseTex("#9b7348", 60, 17, 128) }), 0, 0, 0, cork);
  box(0.64, 0.82, 0.015, oak, 0, 0, -0.008, cork);
  const polaroid = new THREE.Group();
  polaroid.position.set(-0.08, 0.13, 0.016);
  polaroid.rotation.z = 0.06;
  cork.add(polaroid);
  box(0.2, 0.24, 0.002, std("#f3f1ea", 0.9), 0, 0, 0, polaroid);
  const photoMat = std("#1b1d22", 0.6);
  if (o.portrait)
    new THREE.TextureLoader().load(o.portrait, (tx) => {
      if (disposed) return tx.dispose();
      tx.colorSpace = THREE.SRGBColorSpace;
      photoMat.map = tx;
      photoMat.color.set("#ffffff");
      photoMat.needsUpdate = true;
    });
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), photoMat);
  photo.position.set(0, 0.02, 0.0015);
  polaroid.add(photo);
  const card = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.16),
    std("#ffffff", 0.9, 0, {
      map: labelTex(
        [
          { text: "PERFICIENT", font: `30px ${o.fonts.mono}`, color: "#8a2c22", y: 70 },
          { text: "Forward deployed eng.", font: `40px ${o.fonts.serif}`, color: "#1e1b17", y: 140 },
          { text: "Astoria, Queens", font: `40px ${o.fonts.serif}`, color: "#1e1b17", y: 200 },
        ],
        512,
        300,
        "#f4efe2",
      ),
    }),
  );
  card.position.set(0.12, -0.2, 0.012);
  card.rotation.z = -0.05;
  cork.add(card);
  for (const [x, y] of [[-0.08, 0.25], [0.12, -0.12]]) {
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), std("#c03a2b", 0.3));
    pin.position.set(x, y, 0.02);
    cork.add(pin);
  }

  /* workbench: laptop, pegboard, the projects as holograms */
  const bench = act(new THREE.Group(), "workbench");
  bench.position.set(1.7, 0, 0.32);
  scene.add(bench);
  box(1.25, 0.05, 0.6, walnut, 0, 0.9, 0, bench);
  for (const [x, z] of [[-0.58, -0.25], [0.58, -0.25], [-0.58, 0.25], [0.58, 0.25]]) box(0.05, 0.88, 0.05, steel, x, 0.44, z, bench);
  box(1.2, 0.03, 0.5, steel, 0, 0.22, 0, bench);
  const peg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.7),
    std("#ffffff", 0.9, 0, {
      map: canvasTex(512, 320, (g, w, h) => {
        g.fillStyle = "#6c6457";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#3b362f";
        for (let y = 12; y < h; y += 22) for (let x = 12; x < w; x += 22) g.fillRect(x, y, 4, 4);
      }),
    }),
  );
  peg.position.set(0, 1.55, -0.3);
  bench.add(peg);
  // on the pegboard: a wrench, a coil of cable, a steel rule
  const wrench = place("adjustable_wrench", -0.38, 1.42, -0.27, 0, bench);
  wrench.rotation.z = 0.2;
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.007, 8, 40), std("#1b1d20", 0.6));
  coil.position.set(0.36, 1.6, -0.27);
  coil.scale.y = 1.25;
  bench.add(coil);
  box(0.3, 0.025, 0.002, std("#b9bdc2", 0.3, 0.9), 0.0, 1.78, -0.285, bench).rotation.z = -0.04;
  const laptop = new THREE.Group();
  laptop.position.set(-0.33, 0.925, 0.05);
  laptop.rotation.y = 0.35;
  bench.add(laptop);
  box(0.32, 0.012, 0.22, std("#9a9da2", 0.35, 0.8), 0, 0, 0, laptop);
  const lid = new THREE.Group();
  lid.position.set(0, 0.006, -0.11);
  lid.rotation.x = -0.32;
  laptop.add(lid);
  box(0.32, 0.21, 0.008, std("#9a9da2", 0.35, 0.8), 0, 0.105, -0.004, lid);
  const code = canvasTex(512, 336, (g, w, h) => {
    g.fillStyle = "#0b0e12";
    g.fillRect(0, 0, w, h);
    const r = mulberry32(61);
    const cols = ["#00b4d8", "#ffb347", "#c9c2b0", "#7d8590"];
    for (let y = 22; y < h - 10; y += 16) {
      let x = 18 + Math.floor(r() * 4) * 18;
      for (let s = 0; s < 1 + r() * 4; s++) {
        const len = 20 + r() * 90;
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.fillRect(x, y, len, 6);
        x += len + 10;
      }
    }
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), new THREE.MeshBasicMaterial({ map: code, color: new THREE.Color().setScalar(1.6) }));
  screen.position.set(0, 0.105, 0.0005);
  lid.add(screen);
  const projector = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.03, 48), steel);
  projector.position.set(0.25, 0.94, 0.02);
  bench.add(projector);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.1, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color("#00b4d8").multiplyScalar(4) }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0.25, 0.957, 0.02);
  bench.add(ring);
  const holo = new THREE.Group();
  holo.position.set(0.25, 1.28, 0.02);
  bench.add(holo);
  const cyan = new THREE.Color("#00b4d8");
  // the beam is light, not a solid: bright at its edges (fresnel), fading as it rises
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.1, 0.62, 32, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { color: { value: cyan.clone().multiplyScalar(0.9) } },
      vertexShader: `varying float vH; varying vec3 vN; varying vec3 vV;
        void main(){
          vH = position.y / 0.62 + 0.5;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 color; varying float vH; varying vec3 vN; varying vec3 vV;
        void main(){
          float edge = pow(clamp(1.0 - abs(dot(vN, vV)), 0.0, 1.0), 2.5);
          float a = (0.08 + edge) * pow(clamp(1.0 - vH, 0.0, 1.0), 2.6) * 0.5; // clamp: a NaN here blooms across the whole frame
          gl_FragColor = vec4(color * a, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beam.position.y = -0.02;
  holo.add(beam);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), new THREE.MeshBasicMaterial({ color: cyan.clone().multiplyScalar(3), wireframe: true }));
  holo.add(core);
  const cards = o.projects.map((p, k) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.11),
      new THREE.MeshBasicMaterial({
        map: labelTex(
          [
            { text: p.title, font: `44px ${o.fonts.serif}`, color: "#d8fbff", y: 80 },
            { text: p.tags.slice(0, 3).join(" / ").toUpperCase(), font: `24px ${o.fonts.mono}`, color: "#6fe3f7", y: 140 },
          ],
          768,
          280,
          "rgba(0,60,80,0.35)",
        ),
        transparent: true,
        color: new THREE.Color().setScalar(1.8),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    holo.add(m);
    return { m, a: (k / o.projects.length) * Math.PI * 2 };
  });
  const holoLight = new THREE.PointLight(cyan, 1.2, 2.4, 1.5);
  holoLight.position.set(0.25, 1.2, 0.2);
  bench.add(holoLight);
  tickers.push((time) => {
    const spin = o.reduced ? 0 : time * 0.25;
    core.rotation.set(spin * 0.7, spin, 0);
    for (const c of cards) {
      const a = c.a + spin;
      c.m.position.set(Math.sin(a) * 0.24, 0.08 + Math.sin(a * 2 + time * (o.reduced ? 0 : 0.8)) * 0.015, Math.cos(a) * 0.24);
      c.m.quaternion.copy(camera.quaternion);
    }
  });

  /* a reading chair by the books; a frame and a plant on the sill */
  place("mid_century_lounge_chair", -1.55, 0, 1.75, 0.75);
  place("standing_picture_frame_01", 0.52, win.y0 - 0.012, 0.07, -0.15);
  place("potted_plant_04", -0.58, win.y0 - 0.012, 0.07, 0, scene, 0.2);

  /* one draw per material per clickable thing: merge the static boxes */
  scene.updateMatrixWorld(true);
  const moving = new Set<THREE.Object3D>([train, holo, ...books.map((b) => b.root)]);
  const buckets = new Map<string, { owner: THREE.Object3D; mat: THREE.Material; geos: THREE.BufferGeometry[]; olds: THREE.Mesh[] }>();
  scene.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.userData.box || mesh.userData.action || Array.isArray(mesh.material)) return;
    let owner: THREE.Object3D = scene;
    for (let n = mesh.parent; n; n = n.parent) {
      if (moving.has(n)) return;
      if (n.userData.action && owner === scene) owner = n;
    }
    const mat = mesh.material as THREE.Material;
    const key = owner.uuid + mat.uuid;
    const b = buckets.get(key) ?? { owner, mat, geos: [], olds: [] };
    buckets.set(key, b);
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    b.geos.push(g.applyMatrix4(new THREE.Matrix4().copy(owner.matrixWorld).invert().multiply(mesh.matrixWorld)));
    b.olds.push(mesh);
  });
  for (const b of buckets.values()) {
    if (b.olds.length < 2) continue;
    for (const old of b.olds) old.removeFromParent(), old.geometry.dispose();
    const merged = new THREE.Mesh(mergeGeometries(b.geos), b.mat);
    merged.receiveShadow = true;
    b.owner.add(merged);
    b.geos.forEach((g) => g.dispose());
  }

  // everything solid in the room casts; the city, the glass, the lamp and the light-made things don't
  const noShadow = new Set<THREE.Object3D>([outside, glass, lamp, holo, ring, screen, floorMesh, ceil, rug]);
  scene.traverse((m) => {
    if (!(m as THREE.Mesh).isMesh) return;
    for (let n: THREE.Object3D | null = m; n; n = n.parent) if (noShadow.has(n)) return void (m.castShadow = false);
    m.castShadow = true;
  });
  let tris = 0;
  scene.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * ((mesh as THREE.InstancedMesh).count ?? 1);
  });
  timings.build = performance.now() - t0;

  /* environment: one capture of the lit room, reused */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.04, 0.05, 100, { position: new THREE.Vector3(0, 1.3, 1.6) });
  scene.environment = env.texture;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();

  /* post: bloom on the emissive things, then grain and vignette */
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  // contact shadows where things meet: the single biggest "this is real" cue, wide screens only
  let gtao: GTAOPass | null = null;
  if (!narrow()) {
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1, scale: 1.2, samples: 12 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    gtao.blendIntensity = 0.9;
    // AO is soft by nature: compute it at half resolution, blend it at full
    const full = gtao.setSize.bind(gtao);
    gtao.setSize = (w: number, h: number) => full(Math.ceil(w / 2), Math.ceil(h / 2));
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time) * 43758.5453); }
      // a film print: lens fringing at the edges, teal shadows and warm highlights, lifted blacks, vignette, grain
      void main(){
        vec2 d = vUv - 0.5;
        float r2 = dot(d, d);
        vec3 c;
        c.r = texture2D(tDiffuse, vUv - d * r2 * 0.018).r;
        c.g = texture2D(tDiffuse, vUv).g;
        c.b = texture2D(tDiffuse, vUv + d * r2 * 0.018).b;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c += mix(vec3(-0.010, 0.004, 0.016), vec3(0.022, 0.006, -0.018), smoothstep(0.08, 0.6, l));
        c = c * 0.95 + vec3(0.016, 0.014, 0.018);
        c *= mix(0.58, 1.0, smoothstep(0.62, 0.18, r2 * 2.2));
        c += (h(gl_FragCoord.xy) - 0.5) * 0.05 * (1.0 - 0.7 * l);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  composer.addPass(grain);

  /* camera: framing, look-around, tweens between poses */
  const panel = { x: 0, y: 0 },
    panelFrom = { x: 0, y: 0 },
    panelTo = { x: 0, y: 0 };
  const from = { pos: BASE.pos.clone(), target: BASE.target.clone() };
  let to = BASE;
  let tw = 1; // tween progress, 1 = settled
  let focusId: ObjectId | null = null;
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const curTarget = BASE.target.clone();

  function resize() {
    const w = o.host.clientWidth,
      h = o.host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    // keep ~2.45m of back wall either side on wide screens, window + desk + shelf edge on phones
    const halfW = w >= 768 ? 2.45 : 1.25;
    const vfov = Math.max(2 * Math.atan(1.45 / 3.3), 2 * Math.atan(halfW / 3.3 / camera.aspect));
    camera.fov = Math.min(80, THREE.MathUtils.radToDeg(vfov));
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(o.host);

  function applyCamera(dt: number) {
    if (tw < 1) {
      tw = o.reduced ? 1 : Math.min(1, tw + dt / 0.7);
      if (tw === 1) queueMicrotask(o.on.arrived);
    }
    const k = ease(tw);
    camera.position.lerpVectors(from.pos, to.pos, k);
    curTarget.lerpVectors(from.target, to.target, k);
    panel.x = panelFrom.x + (panelTo.x - panelFrom.x) * k;
    panel.y = panelFrom.y + (panelTo.y - panelFrom.y) * k;
    // look-around only from the seat
    const free = focusId === null && tw === 1 && !o.reduced;
    const range = narrow() ? 0.35 : 0.14;
    look.x += ((free ? look.tx : 0) - look.x) * Math.min(1, dt * 4);
    look.y += ((free ? look.ty : 0) - look.y) * Math.min(1, dt * 4);
    const dir = curTarget.clone().sub(camera.position);
    const yaw = Math.atan2(dir.x, -dir.z) + look.x * range;
    const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) + look.y * 0.07;
    const len = dir.length();
    camera.lookAt(
      camera.position.x + Math.sin(yaw) * Math.cos(pitch) * len,
      camera.position.y + Math.sin(pitch) * len,
      camera.position.z - Math.cos(yaw) * Math.cos(pitch) * len,
    );
    const w = o.host.clientWidth,
      h = o.host.clientHeight;
    // shift the frame so the focused object sits centred in what the panel leaves visible
    if (panel.x > 0.5 || panel.y > 0.5) camera.setViewOffset(w, h, panel.x / 2, panel.y / 2, w, h);
    else camera.clearViewOffset();
  }

  /* picking: the solid room blocks the ray, the glass lets it through */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pickAt(clientX: number, clientY: number): ObjectId | null {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const hit of ray.intersectObjects(scene.children, true)) {
      if (hit.object.userData.passRay) continue;
      for (let n: THREE.Object3D | null = hit.object; n; n = n.parent) if (n.userData.action) return n.userData.action;
      return null;
    }
    return null;
  }
  let hovered: ObjectId | null = null;
  let down: { x: number; y: number } | null = null;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "mouse") {
      const r = o.host.getBoundingClientRect();
      look.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      look.ty = -(((e.clientY - r.top) / r.height) * 2 - 1);
      hovered = pickAt(e.clientX, e.clientY);
      o.host.style.cursor = hovered ? "pointer" : "";
      o.on.hover(hovered, e.clientX, e.clientY);
    } else if (down) {
      const r = o.host.getBoundingClientRect();
      look.tx = THREE.MathUtils.clamp(look.tx - (e.movementX / r.width) * 3, -1, 1);
    }
  };
  const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
  const onUp = (e: PointerEvent) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) o.on.pick(pickAt(e.clientX, e.clientY));
    down = null;
  };
  const onLeave = () => {
    look.tx = look.ty = 0;
    hovered = null;
    o.on.hover(null, 0, 0);
  };
  const el2 = renderer.domElement;
  el2.addEventListener("pointermove", onMove);
  el2.addEventListener("pointerdown", onDown);
  el2.addEventListener("pointerup", onUp);
  el2.addEventListener("pointerleave", onLeave);
  const onCancel = () => (down = null);
  el2.addEventListener("pointercancel", onCancel);

  /* debug view: live stats, a frame-time graph, and the layers switched one by one */
  let debug = false;
  let viewState = "idle";
  const stats = new FrameStats(120);
  const wireOriginal = new Map<THREE.Material, boolean>();
  function setWire(on: boolean) {
    scene.traverse((m) => {
      const mats = (m as THREE.Mesh).material;
      if (!mats) return;
      for (const mat of Array.isArray(mats) ? mats : [mats]) {
        if (!("wireframe" in mat)) continue;
        if (!wireOriginal.has(mat)) wireOriginal.set(mat, (mat as THREE.MeshBasicMaterial).wireframe);
        (mat as THREE.MeshBasicMaterial).wireframe = on || wireOriginal.get(mat)!;
      }
    });
  }
  const recompile = () =>
    scene.traverse((m) => {
      const mats = (m as THREE.Mesh).material;
      if (mats) for (const mat of Array.isArray(mats) ? mats : [mats]) mat.needsUpdate = true;
    });
  function setLayer(id: LayerId, on: boolean) {
    if (id === "props") props.forEach((g) => (g.visible = on));
    if (id === "textures")
      for (const s of scanned) {
        Object.assign(s.mat, on ? s.maps : { map: null, normalMap: null, roughnessMap: null, aoMap: null });
        s.mat.roughness = on ? s.roughness : 0.8;
        s.mat.needsUpdate = true;
      }
    if (id === "shadows") (renderer.shadowMap.enabled = on), recompile();
    if (id === "ao" && gtao) gtao.enabled = on;
    if (id === "bloom") bloom.enabled = on;
    if (id === "grade") grain.enabled = on;
    if (id === "wireframe") setWire(on);
    shadowsDirty = true;
  }
  function setDebug(on: boolean) {
    debug = on;
    o.debug.root.hidden = !on;
  }
  let lastDebug = 0;
  const graph = o.debug.graph.getContext("2d")!;
  function writeDebug(now: number) {
    if (!debug || now - lastDebug < 250) return;
    lastDebug = now;
    const r = renderer.info.render;
    o.debug.stats.textContent = [
      `fps        ${stats.fps.toFixed(0)}`,
      `frame ms   p50 ${stats.p50.toFixed(1)}  p95 ${stats.p95.toFixed(1)}`,
      `draws      ${r.calls}`,
      `triangles  ${Math.round(tris).toLocaleString("en-US")} in scene`,
      `pixels     ${renderer.domElement.width}×${renderer.domElement.height} @${renderer.getPixelRatio().toFixed(2)}`,
      `hover      ${hovered ?? "—"}`,
      `view       ${viewState}`,
      `weather    ${o.weather}  night ${o.night.toFixed(2)}`,
      `build      ${timings.build.toFixed(0)} ms`,
      `compile    ${(timings.compile ?? 0).toFixed(0)} ms`,
      `first draw ${(timings.firstFrame ?? 0).toFixed(0)} ms after navigation`,
    ].join("\n");
    // one bar per frame, 0–50 ms tall; the line is the 60fps budget
    const { width: gw, height: gh } = o.debug.graph;
    graph.clearRect(0, 0, gw, gh);
    const ms = stats.recent;
    const bw = gw / 120;
    ms.forEach((v, i) => {
      graph.fillStyle = v <= 17.5 ? "#3fb98a" : v <= 34 ? "#e0a43a" : "#e0573a";
      const bh = Math.min(gh, (v / 50) * gh);
      graph.fillRect(i * bw, gh - bh, Math.max(1, bw - 1), bh);
    });
    graph.fillStyle = "rgba(127,227,245,0.6)";
    graph.fillRect(0, gh - (16.7 / 50) * gh, gw, 1);
  }

  /* the loop: paused when hidden or scrolled away */
  let disposed = false;
  let running = false,
    raf = 0,
    last = 0,
    clock = 0,
    visible = true,
    first = true;
  function tick(now: number) {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    clock += dt;
    for (const f of tickers) f(clock, dt);
    applyCamera(dt);
    grain.uniforms.time.value = o.reduced ? 0 : clock % 10;
    renderer.shadowMap.needsUpdate = shadowsDirty;
    shadowsDirty = false;
    renderer.info.reset();
    composer.render(dt);
    if (first) {
      first = false;
      timings.firstFrame = performance.now();
      o.host.dataset.ready = "";
    }
    if (dt > 0) stats.push(dt * 1000);
    writeDebug(now);
  }
  const sync = () => {
    if (disposed) return;
    const should = visible && document.visibilityState === "visible";
    if (should && !running) {
      running = true;
      last = 0;
      raf = requestAnimationFrame(tick);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  });
  io.observe(o.host);
  document.addEventListener("visibilitychange", sync);
  const tc = performance.now();
  renderer.compileAsync(scene, camera).finally(() => {
    timings.compile = performance.now() - tc;
    sync();
  });

  return {
    focus(id, cover) {
      from.pos.copy(camera.position);
      from.target.copy(curTarget);
      Object.assign(panelFrom, panel);
      Object.assign(panelTo, id ? cover : { x: 0, y: 0 });
      to = id ? POSES[id] : BASE;
      focusId = id;
      tw = 0;
      spinning = id === "records";
      books.forEach((b) => (b.target = 0));
      if (!running) {
        tw = 1;
        queueMicrotask(o.on.arrived);
      }
    },
    pickBook(k) {
      books.forEach((b, i) => (b.target = i === k ? 1 : 0));
    },
    setDebug,
    setLayer,
    layers: ["props", "textures", "shadows", ...(gtao ? (["ao"] as const) : []), "bloom", "grade", "wireframe"],
    state: (s) => (viewState = s),
    dispose() {
      disposed = true;
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      el2.removeEventListener("pointermove", onMove);
      el2.removeEventListener("pointerdown", onDown);
      el2.removeEventListener("pointerup", onUp);
      el2.removeEventListener("pointerleave", onLeave);
      el2.removeEventListener("pointercancel", onCancel);
      scene.traverse((m) => {
        const mesh = m as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
        for (const mat of mats) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
      });
      env.dispose();
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
      rt.dispose();
      spot.shadow.dispose();
      moon.shadow.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
