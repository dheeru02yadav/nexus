import * as THREE from 'three';
import { fbm3 } from './noise';
import { mulberry32 } from './animationHelpers';

/**
 * Everything in NEXUS is procedural. This module builds the heavy pieces
 * (terrain meshes, textures, particle layouts) once, during the loading
 * screen, and caches them.
 */

// ---------------------------------------------------------------- terrain

export interface IslandOpts {
  seed: number;
  radius: number;
  depth: number;
  detail: number;
  hills?: number;
  grass?: [number, number, number];
}

export function makeIslandGeometry(o: IslandOpts): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, o.detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  const grassA = new THREE.Color(...(o.grass ?? [0.03, 0.075, 0.1]));
  const grassB = new THREE.Color(0.07, 0.16, 0.15);
  const moss = new THREE.Color(0.16, 0.1, 0.24);
  const rockA = new THREE.Color(0.16, 0.15, 0.2);
  const rockB = new THREE.Color(0.05, 0.045, 0.08);
  const vein = new THREE.Color(0.32, 0.16, 0.55);
  const hills = o.hills ?? 1;
  const s = o.seed * 17.31;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm3(v.x * 1.7 + s, v.y * 1.7, v.z * 1.7 - s, 4);
    if (v.y > -0.04) {
      const r = Math.min(1, Math.hypot(v.x, v.z));
      const edge = Math.pow(r, 7);
      const wob = 1 + 0.13 * n;
      const x = v.x * o.radius * wob;
      const z = v.z * o.radius * wob;
      const hill = fbm3(x * 0.12 + s, 3.1, z * 0.12 - s, 4);
      const y = (hill * 0.55 + 0.15) * o.radius * 0.11 * hills * (1 - edge) - edge * o.radius * 0.07;
      pos.setXYZ(i, x, y, z);
      c.copy(grassA).lerp(grassB, THREE.MathUtils.clamp(hill * 1.2 + 0.5, 0, 1));
      c.lerp(moss, THREE.MathUtils.smoothstep(n, 0.15, 0.45) * 0.7);
      c.lerp(rockA, THREE.MathUtils.smoothstep(r, 0.86, 1));
    } else {
      const t = -v.y;
      const n2 = fbm3(v.x * 4.2 - s, v.y * 4.2, v.z * 4.2 + s, 3);
      const taper = (1 - Math.pow(t, 1.25) * 0.7) * (1 + 0.28 * n);
      const x = v.x * o.radius * taper;
      const z = v.z * o.radius * taper;
      const y = -Math.pow(t, 1.35) * o.depth * (1 + 0.4 * n2) + 0.0;
      pos.setXYZ(i, x, y, z);
      c.copy(rockA).lerp(rockB, Math.pow(t, 0.8));
      const veinAmt = THREE.MathUtils.smoothstep(n2, 0.28, 0.5) * 0.85;
      c.lerp(vein, veinAmt);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const raycaster = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
/** Height of the island top at (x, z) in island-local space. */
export function surfaceHeight(geo: THREE.BufferGeometry, x: number, z: number): number {
  const mesh = new THREE.Mesh(geo);
  raycaster.set(new THREE.Vector3(x, 50, z), down);
  const hit = raycaster.intersectObject(mesh, false)[0];
  return hit ? hit.point.y : 0;
}

// ---------------------------------------------------------------- textures

export function makeCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const rnd = mulberry32(7);
  for (let i = 0; i < 26; i++) {
    const x = size * (0.25 + rnd() * 0.5);
    const y = size * (0.3 + rnd() * 0.4);
    const r = size * (0.1 + rnd() * 0.2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // soft edge mask
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x / size - 0.5, y / size - 0.5) * 2;
      const n = fbm3(x * 0.03, y * 0.03, 1.3, 4) * 0.5 + 0.5;
      const k = (y * size + x) * 4 + 3;
      img.data[k] = img.data[k] * Math.max(0, 1 - d * d) * (0.55 + n * 0.9);
    }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- city

export interface Building {
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  h: number;
  rot: number;
}

export interface CityData {
  a: Building[];
  b: Building[];
  posA: Float32Array;
  posB: Float32Array;
  dir: Float32Array;
  rand: Float32Array;
  count: number;
}

function layoutA(rnd: () => number, ground: (x: number, z: number) => number): Building[] {
  const out: Building[] = [];
  const rings = [
    { r: 6.4, n: 14, hMin: 5, hMax: 11 },
    { r: 9.2, n: 18, hMin: 2.6, hMax: 7 },
    { r: 11.6, n: 16, hMin: 1.4, hMax: 4 },
  ];
  rings.forEach((ring, ri) => {
    for (let i = 0; i < ring.n; i++) {
      const a = (i / ring.n) * Math.PI * 2 + ri * 0.3 + (rnd() - 0.5) * 0.18;
      const r = ring.r + (rnd() - 0.5) * 0.9;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      const w = 1.1 + rnd() * 1.0;
      out.push({ x, z, y: ground(x, z) - 0.4, w, d: w * (0.8 + rnd() * 0.3), h: ring.hMin + rnd() * (ring.hMax - ring.hMin), rot: a });
    }
  });
  return out;
}

function layoutB(rnd: () => number, ground: (x: number, z: number) => number): Building[] {
  const out: Building[] = [];
  const n = 34;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const a = t * Math.PI * 2 * 2.0 + rnd() * 0.2;
    const r = 4.8 + t * 7.2;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    const w = 0.9 + rnd() * 0.7;
    out.push({ x, z, y: ground(x, z) - 0.4, w, d: w, h: 14 - t * 9 + rnd() * 3, rot: rnd() * Math.PI });
  }
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const yAxis = new THREE.Vector3(0, 1, 0);

export function buildingMatrix(b: Building, out: THREE.Matrix4): THREE.Matrix4 {
  _q.setFromAxisAngle(yAxis, b.rot);
  return out.compose(_p.set(b.x, b.y, b.z), _q, _s.set(b.w, b.h, b.d));
}

/** Random point on the surface of a unit box (base at y = 0) or tapered hex prism. */
function samplePoint(b: Building, kind: 'box' | 'spire', rnd: () => number, out: THREE.Vector3) {
  if (kind === 'box') {
    const f = rnd();
    const u = rnd() - 0.5;
    const v = rnd();
    if (f < 0.1) out.set(rnd() - 0.5, 1, rnd() - 0.5);
    else if (f < 0.55) out.set(u, v, rnd() < 0.5 ? -0.5 : 0.5);
    else out.set(rnd() < 0.5 ? -0.5 : 0.5, v, u);
  } else {
    const y = rnd();
    const r = THREE.MathUtils.lerp(0.5, 0.18, y);
    const a = rnd() * Math.PI * 2;
    out.set(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  out.applyMatrix4(buildingMatrix(b, _m));
}

export function makeCity(count: number, ground: (x: number, z: number) => number): CityData {
  const rnd = mulberry32(42);
  const a = layoutA(rnd, ground);
  const b = layoutB(rnd, ground);
  const weights = (list: Building[]) => {
    const w = list.map((x) => x.h * (x.w + x.d));
    const total = w.reduce((s, x) => s + x, 0);
    let acc = 0;
    return w.map((x) => (acc += x / total));
  };
  const wa = weights(a);
  const wb = weights(b);
  const pick = (cum: number[]) => {
    const r = rnd();
    let i = 0;
    while (i < cum.length - 1 && cum[i] < r) i++;
    return i;
  };
  const posA = new Float32Array(count * 3);
  const posB = new Float32Array(count * 3);
  const dir = new Float32Array(count * 3);
  const rand = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    samplePoint(a[pick(wa)], 'box', rnd, p);
    posA.set([p.x, p.y, p.z], i * 3);
    samplePoint(b[pick(wb)], 'spire', rnd, p);
    posB.set([p.x, p.y, p.z], i * 3);
    // outward, slightly upward burst direction
    const ang = Math.atan2(posA[i * 3], posA[i * 3 + 2]) + (rnd() - 0.5) * 1.2;
    const up = rnd() * 0.9 - 0.15;
    p.set(Math.sin(ang), up, Math.cos(ang)).normalize();
    dir.set([p.x, p.y, p.z], i * 3);
    rand.set([rnd(), rnd(), rnd()], i * 3);
  }
  return { a, b, posA, posB, dir, rand, count };
}

// ---------------------------------------------------------------- particle realm shapes

export const SHAPE_NAMES = ['Galaxy', 'Sphere', 'Knot', 'Wave', 'Helix', 'NEXUS'];

export function makeShapes(n: number): Float32Array[] {
  const rnd = mulberry32(99);
  const shapes: Float32Array[] = [];
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 0.8;

  // 0 galaxy
  {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const arm = i % 4;
      const r = Math.pow(rnd(), 1.6) * 26 + 0.5;
      const ang = (arm / 4) * Math.PI * 2 + r * 0.32 + gauss() * (0.5 - r / 80);
      const spread = 1.6 * (1 - r / 30) + 0.2;
      a[i * 3] = Math.cos(ang) * r + gauss() * spread;
      a[i * 3 + 1] = gauss() * spread * 0.55;
      a[i * 3 + 2] = Math.sin(ang) * r + gauss() * spread;
    }
    shapes.push(a);
  }
  // 1 sphere (shell + inner haze)
  {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = i * 2.399963;
      const shell = rnd() < 0.82 ? 14 + gauss() * 0.25 : 4 + rnd() * 8;
      a[i * 3] = Math.cos(th) * r * shell;
      a[i * 3 + 1] = y * shell;
      a[i * 3 + 2] = Math.sin(th) * r * shell;
    }
    shapes.push(a);
  }
  // 2 torus knot (3,7)
  {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = rnd() * Math.PI * 2;
      const p = 3, q = 7;
      const cu = Math.cos(t), su = Math.sin(t);
      const qr = 2 + Math.cos((q / p) * t);
      const cx = qr * 0.5 * cu * 5.2, cy = qr * 0.5 * su * 5.2, cz = Math.sin((q / p) * t) * 0.5 * 5.2;
      const tube = 1.3 * Math.sqrt(rnd());
      const ang = rnd() * Math.PI * 2;
      a[i * 3] = cx * 1.35 + Math.cos(ang) * tube;
      a[i * 3 + 1] = cy * 1.35 + Math.sin(ang) * tube;
      a[i * 3 + 2] = cz * 1.35 + Math.cos(ang * 1.7) * tube;
    }
    shapes.push(a);
  }
  // 3 wave field (displaced in the shader)
  {
    const a = new Float32Array(n * 3);
    const side = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      const gx = (i % side) / side - 0.5;
      const gz = Math.floor(i / side) / side - 0.5;
      a[i * 3] = gx * 60;
      a[i * 3 + 1] = -2;
      a[i * 3 + 2] = gz * 60;
    }
    shapes.push(a);
  }
  // 4 double helix
  {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = rnd();
      const y = (t - 0.5) * 36;
      const strand = i % 5;
      const ang = t * Math.PI * 7;
      if (strand < 4) {
        const s = strand % 2 ? Math.PI : 0;
        const r = 6 + gauss() * 0.35;
        a[i * 3] = Math.cos(ang + s) * r;
        a[i * 3 + 1] = y + gauss() * 0.3;
        a[i * 3 + 2] = Math.sin(ang + s) * r;
      } else {
        const rungT = Math.round(t * 60) / 60;
        const ra = rungT * Math.PI * 7;
        const k = rnd() * 2 - 1;
        a[i * 3] = Math.cos(ra) * 6 * k;
        a[i * 3 + 1] = (rungT - 0.5) * 36;
        a[i * 3 + 2] = Math.sin(ra) * 6 * k;
      }
    }
    shapes.push(a);
  }
  // 5 NEXUS lettering, sampled from a canvas drawn with the loaded web font
  {
    const a = new Float32Array(n * 3);
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 256;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.font = '170px Michroma, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NEXUS', 512, 132);
    const data = ctx.getImageData(0, 0, 1024, 256).data;
    const pts: number[] = [];
    for (let y = 0; y < 256; y += 2)
      for (let x = 0; x < 1024; x += 2) if (data[(y * 1024 + x) * 4 + 3] > 128) pts.push(x, y);
    const count = pts.length / 2;
    for (let i = 0; i < n; i++) {
      const k = Math.floor(rnd() * count);
      a[i * 3] = ((pts[k * 2] + rnd() * 2) / 1024 - 0.5) * 64;
      a[i * 3 + 1] = -((pts[k * 2 + 1] + rnd() * 2) / 256 - 0.5) * 16;
      a[i * 3 + 2] = gauss() * 1.4;
    }
    shapes.push(a);
  }
  return shapes;
}

// ---------------------------------------------------------------- cache

export const assets: {
  islands: Map<string, THREE.BufferGeometry>;
  hub: THREE.BufferGeometry | null;
  cloudTex: THREE.CanvasTexture | null;
  city: Map<number, CityData>;
  shapes: Map<number, Float32Array[]>;
} = {
  islands: new Map(),
  hub: null,
  cloudTex: null,
  city: new Map(),
  shapes: new Map(),
};

export const HUB = { radius: 15, depth: 20 };

export function getHub(detail: number) {
  const key = `hub-${detail}`;
  let g = assets.islands.get(key);
  if (!g) {
    g = makeIslandGeometry({ seed: 3, radius: HUB.radius, depth: HUB.depth, detail, hills: 0 });
    assets.islands.set(key, g);
  }
  return g;
}

export function getIsland(seed: number, radius: number, depth: number, detail: number) {
  const key = `${seed}-${radius}-${depth}-${detail}`;
  let g = assets.islands.get(key);
  if (!g) {
    g = makeIslandGeometry({ seed, radius, depth, detail });
    assets.islands.set(key, g);
  }
  return g;
}

export function getCloudTexture() {
  if (!assets.cloudTex) assets.cloudTex = makeCloudTexture();
  return assets.cloudTex;
}

export function getCity(count: number, hubDetail: number) {
  let c = assets.city.get(count);
  if (!c) {
    const hub = getHub(hubDetail);
    c = makeCity(count, (x, z) => surfaceHeight(hub, x, z));
    assets.city.set(count, c);
  }
  return c;
}

export function getShapes(n: number) {
  let s = assets.shapes.get(n);
  if (!s) {
    s = makeShapes(n);
    assets.shapes.set(n, s);
  }
  return s;
}
