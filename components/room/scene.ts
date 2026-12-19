import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

import { trainAt } from "@/lib/room/train";
import { FrameStats } from "@/lib/room/stats";

/**
 * Ethan's Astoria apartment at 2am, built in code. Units are metres:
 * x across the room, y up, z toward the viewer. The back wall is z=0,
 * the seated eye is at z≈3.3. Nothing here is React; Room.tsx drives it.
 */

export type ObjectId = "books" | "records" | "camera" | "corkboard" | "workbench" | "window";

export interface RoomOptions {
  host: HTMLElement;
  debugEl: HTMLElement;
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

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* ── procedural surfaces ─────────────────────────────────────── */

function woodTex(base: string, seed: number) {
  const rnd = mulberry32(seed);
  const t = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const y = rnd() * h;
      g.strokeStyle = `rgba(${rnd() < 0.5 ? "0,0,0" : "255,220,170"},${0.03 + rnd() * 0.07})`;
      g.lineWidth = 0.5 + rnd() * 2.5;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / 70 + i) * 3 + (rnd() - 0.5) * 2);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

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

/** One layer of skyline: silhouettes with lit windows, on a transparent canvas. */
function skylineTex(seed: number, rows: { minH: number; maxH: number; minW: number; maxW: number }, lit: number, tone: string, cell = 1, width = 2048) {
  const rnd = mulberry32(seed);
  return canvasTex(width, 512, (g, w, h) => {
    let x = 0;
    while (x < w) {
      const bw = rows.minW + rnd() * (rows.maxW - rows.minW);
      const bh = rows.minH + rnd() * (rows.maxH - rows.minH);
      g.fillStyle = tone;
      g.fillRect(x, h - bh, bw, bh);
      if (rnd() < 0.2) g.fillRect(x + bw * 0.4, h - bh - 30, bw * 0.12, 30);
      const cw = 6 * cell;
      for (let wy = h - bh + 10 * cell; wy < h - 8 * cell; wy += 14 * cell)
        for (let wx = x + 6 * cell; wx < x + bw - cw - 4 * cell; wx += 11 * cell)
          if (rnd() < lit) {
            const warm = rnd() < 0.8;
            g.fillStyle = warm ? `rgba(255,${190 + rnd() * 40},${110 + rnd() * 50},${0.55 + rnd() * 0.45})` : `rgba(170,210,255,${0.4 + rnd() * 0.4})`;
            g.fillRect(wx, wy, cw, 7 * cell);
          }
      // butt buildings together or leave a real gap: a 1px gap reads as a seam
      x += rnd() < 0.5 ? bw - 1 : bw + 4 + rnd() * 10;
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

export function createRoom(o: RoomOptions): RoomHandle {
  const t0 = performance.now();
  const timings: Record<string, number> = {};
  const narrow = () => o.host.clientWidth < 768;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, narrow() ? 1 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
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

  /* materials */
  const wallTex = noiseTex("#4a443d", 14, 3);
  wallTex.repeat.set(3, 2);
  const wall = std("#ffffff", 0.95, 0, { map: wallTex });
  const floorTex = woodTex("#3a2a1f", 7);
  floorTex.repeat.set(4, 4);
  const floor = std("#ffffff", 0.55, 0, { map: floorTex });
  const oakTex = woodTex("#7a5537", 11);
  const oak = std("#ffffff", 0.6, 0, { map: oakTex });
  const walnutTex = woodTex("#3f2a1d", 13);
  const walnut = std("#ffffff", 0.5, 0, { map: walnutTex });
  const steel = std("#2b2e33", 0.45, 0.85);
  const black = std("#111214", 0.35, 0.2);
  const fabricTex = noiseTex("#2f3b45", 40, 5, 128);
  fabricTex.repeat.set(4, 4);
  const fabric = std("#ffffff", 1, 0, { map: fabricTex });

  /* shell: 5m wide, 4m deep, 2.7m tall, with a window in the back wall */
  const shell = new THREE.Group();
  scene.add(shell);
  const W = 5,
    H = 2.7,
    D = 4.2;
  const win = { x0: -0.78, x1: 0.78, y0: 0.98, y1: 2.24 };
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floor);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0, D / 2);
  floorMesh.receiveShadow = true;
  shell.add(floorMesh);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std("#2a2724", 1));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, H, D / 2);
  shell.add(ceil);
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(D, H), wall);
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
  // baseboard
  box(W, 0.1, 0.02, std("#1e1c1a", 0.6), 0, 0.05, 0.01, shell);
  // rug
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), std("#ffffff", 1, 0, { map: noiseTex("#5b2f2a", 36, 9, 128) }));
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
    [21, -70, 220, 50, "#0b0f18", 0.8],
    [22, -34, 110, 24, "#0d1016", 0.9],
    [23, -12, 44, 11, "#121316", 1],
  ];
  for (const [seed, z, w, h, tone, b] of layers) {
    const tex =
      z < -50
        ? skylineTex(seed, { minH: 70, maxH: 300, minW: 18, maxW: 60 }, lit, tone, 0.4, 4096)
        : z < -20
          ? skylineTex(seed, { minH: 120, maxH: 300, minW: 50, maxW: 140 }, lit, tone, 0.7)
          : skylineTex(seed, { minH: 200, maxH: 300, minW: 160, maxW: 320 }, lit, tone);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), // opaque with a cutout, so the rain glass (which refracts opaque things only) still shows the city
      new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, color: new THREE.Color().setScalar(b) }));
    m.position.set(0, h / 2 - (z < -50 ? 8 : z < -20 ? 12 : 8), z);
    outside.add(m);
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
  const moon = new THREE.DirectionalLight("#9fb6ff", 0.25 + 0.9 * (1 - o.night) + 0.35 * o.night);
  moon.position.set(-2, 6, -6);
  moon.target.position.set(0.3, 0.7, 1.2);
  scene.add(moon, moon.target);

  /* desk under the window, lamp, mug */
  const desk = new THREE.Group();
  scene.add(desk);
  box(1.7, 0.045, 0.72, oak, -0.1, 0.74, 0.42, desk);
  for (const [x, z] of [[-0.9, 0.12], [0.7, 0.12], [-0.9, 0.72], [0.7, 0.72]]) box(0.045, 0.72, 0.045, black, x, 0.36, z, desk);
  box(0.5, 0.16, 0.6, walnut, 0.48, 0.62, 0.42, desk);

  const lampWarm = new THREE.Color("#ffb867");
  const lamp = new THREE.Group();
  lamp.position.set(0.62, 0.765, 0.26);
  desk.add(lamp);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 32), steel);
  lamp.add(lampBase);
  const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 8), steel);
  arm1.position.set(-0.05, 0.2, 0);
  arm1.rotation.z = 0.25;
  lamp.add(arm1);
  const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8), steel);
  arm2.position.set(-0.2, 0.42, 0.02);
  arm2.rotation.z = 1.2;
  lamp.add(arm2);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.13, 32, 1, true), std("#1d4a3c", 0.45, 0.3, { side: THREE.DoubleSide }));
  shade.position.set(-0.34, 0.47, 0.04);
  shade.rotation.z = 0.5;
  lamp.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), new THREE.MeshBasicMaterial({ color: lampWarm.clone().multiplyScalar(9) }));
  bulb.position.set(-0.35, 0.43, 0.04);
  lamp.add(bulb);
  const spot = new THREE.SpotLight(lampWarm, 9, 6, 0.9, 0.7, 1.6);
  spot.position.copy(bulb.position);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0004;
  spot.shadow.radius = 4;
  lamp.add(spot);
  spot.target.position.set(-0.55, -0.9, 0.25);
  lamp.add(spot.target);
  const fill = new THREE.PointLight(lampWarm, 1.4, 5, 1.4);
  fill.position.set(-0.35, 0.6, 0.3);
  lamp.add(fill);
  scene.add(new THREE.HemisphereLight("#4a5878", "#2a1c12", 0.55));

  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.095, 32), std("#e9e4d8", 0.12, 0));
  mug.position.set(0.36, 0.81, 0.62);
  mug.castShadow = true;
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
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.24), steel);
  arm.position.set(0.15, 0.11, 0.02);
  arm.rotation.y = 0.35;
  player.add(arm);
  let spinning = false;
  tickers.push((_, dt) => {
    if (spinning && !o.reduced) platter.rotation.y -= dt * 3.49; // 33⅓ rpm
  });
  const sleeveColors = ["#c9a227", "#b23a48", "#2f6f8f"];
  o.records.forEach((_, k) => {
    const s = box(0.31, 0.31, 0.006, std(sleeveColors[k % 3], 0.85), -0.74 + k * 0.012, 0.92, 0.12 + k * 0.012, player.parent!);
    s.rotation.x = -0.16;
    s.rotation.y = 0.05 * k;
    act(s, "records");
  });

  /* camera on the desk */
  const cam = new THREE.Group();
  cam.position.set(0.22, 0.765, 0.52);
  cam.rotation.y = -0.5;
  scene.add(cam);
  box(0.13, 0.08, 0.05, black, 0, 0.04, 0, cam);
  box(0.035, 0.02, 0.03, black, -0.035, 0.09, 0, cam);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.05, 32), std("#1a1a1a", 0.3, 0.6));
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0.01, 0.04, 0.045);
  cam.add(lens);
  const glassEye = new THREE.Mesh(new THREE.CircleGeometry(0.02, 24), std("#0a1a2a", 0.02, 0.9));
  glassEye.position.set(0.01, 0.04, 0.071);
  cam.add(glassEye);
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
      // leave a gap on the eye-height shelf for the three real books
      if (rnd() < 0.08 || (li === 2 && x > -0.1 && x < 0.12)) {
        x += li === 2 && x > -0.1 && x < 0.12 ? 0.22 : 0.05;
        continue;
      }
      filler.push({ x: x + w / 2, y: y + 0.0125 + h / 2, w, h, d: 0.16 + rnd() * 0.08, lean: 0, c: new THREE.Color(palette[Math.floor(rnd() * palette.length)]) });
      x += w + 0.002;
    }
  });
  const fill1 = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std("#ffffff", 0.75), filler.length);
  const mtx = new THREE.Matrix4();
  filler.forEach((b, i) => {
    mtx.compose(new THREE.Vector3(b.x, b.y, 0.02 - (0.24 - b.d) / 2), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d));
    fill1.setMatrixAt(i, mtx);
    fill1.setColorAt(i, b.c);
  });
  fill1.castShadow = fill1.receiveShadow = true;
  shelf.add(fill1);
  // a plant on the top shelf
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.12, 24), std("#b36a4a", 0.7));
  pot.position.set(0.25, levels[4] + 0.07, 0);
  shelf.add(pot);
  const leaves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), std("#2f5a3a", 0.8), 9);
  for (let i = 0; i < 9; i++)
    leaves.setMatrixAt(
      i,
      mtx.compose(
        new THREE.Vector3(0.25 + Math.sin(i * 2.4) * 0.05, levels[4] + 0.2 + (i % 3) * 0.04, Math.cos(i * 2.4) * 0.05),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(i) * 0.6, i, Math.cos(i * 1.3) * 0.6)),
        new THREE.Vector3(0.5, 1.6, 0.25),
      ),
    );
  shelf.add(leaves);

  /* the three real books, on the eye-height shelf, spines out */
  interface Book {
    root: THREE.Group;
    cover: THREE.Object3D;
    slot: { pos: THREE.Vector3; quat: THREE.Quaternion };
    k: number;
    target: number;
  }
  const bookColors = ["#5e1f1f", "#1f2c4a", "#24412f"];
  const bw = 0.15,
    bh = 0.23,
    bt = 0.04;
  const books: Book[] = o.books.map((b, k) => {
    const root = new THREE.Group();
    const color = bookColors[k % 3];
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
      b.k = b.target > b.k ? Math.min(b.target, b.k + step) : Math.max(b.target, b.k - step);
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
  for (const [x, y, w, h, c] of [[-0.4, 1.6, 0.04, 0.22, "#c03a2b"], [-0.3, 1.62, 0.03, 0.18, "#d7a23a"], [0.38, 1.5, 0.18, 0.04, "#30353b"], [0.42, 1.7, 0.1, 0.1, "#30353b"]] as const)
    box(w, h, 0.03, std(c, 0.5, 0.3), x, y, -0.27, bench);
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
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.1, 0.62, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: cyan.clone().multiplyScalar(0.25), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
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

  /* chair in the foreground, pulled off-axis */
  const chair = new THREE.Group();
  chair.position.set(0.5, 0, 1.15);
  chair.rotation.y = -0.6;
  scene.add(chair);
  box(0.46, 0.06, 0.44, fabric, 0, 0.47, 0, chair);
  box(0.46, 0.34, 0.05, fabric, 0, 0.68, 0.21, chair).rotation.x = 0.1;
  for (const [x, z] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]]) box(0.03, 0.45, 0.03, black, x, 0.225, z, chair);

  for (const g of [desk, player, cam]) g.traverse((m) => ((m as THREE.Mesh).castShadow = (m as THREE.Mesh).isMesh));
  bulb.castShadow = shade.castShadow = false;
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
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time) * 43758.5453); }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        float v = smoothstep(0.95, 0.35, length(vUv - 0.5));
        c.rgb *= mix(0.62, 1.0, v);
        c.rgb += (h(vUv * 913.0) - 0.5) * 0.035;
        gl_FragColor = c;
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

  /* debug view */
  let debug = false;
  let viewState = "idle";
  const stats = new FrameStats(120);
  const wireOriginal = new Map<THREE.Material, boolean>();
  function setDebug(on: boolean) {
    debug = on;
    scene.traverse((m) => {
      const mats = (m as THREE.Mesh).material;
      if (!mats) return;
      for (const mat of Array.isArray(mats) ? mats : [mats]) {
        if (!("wireframe" in mat)) continue;
        if (!wireOriginal.has(mat)) wireOriginal.set(mat, (mat as THREE.MeshBasicMaterial).wireframe);
        (mat as THREE.MeshBasicMaterial).wireframe = on || wireOriginal.get(mat)!;
      }
    });
    o.debugEl.hidden = !on;
  }
  let lastDebug = 0;
  function writeDebug(now: number) {
    if (!debug || now - lastDebug < 250) return;
    lastDebug = now;
    const r = renderer.info.render;
    o.debugEl.textContent = [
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
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
