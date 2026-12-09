import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Procedurally modelled tower archetypes. Each is built from several parts at
 * unit scale (footprint ~1 x 1, height 1, base at y = 0) so instancing can
 * scale them freely. A per-vertex `aPart` tells the shader what each surface is:
 * 0 = glass facade with windows, 1 = brushed metal trim, 2 = glowing accent.
 */

type Part = 0 | 1 | 2;

function tag(g: THREE.BufferGeometry, part: Part): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count;
  geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  return geo;
}

function box(w: number, h: number, d: number, y0: number, part: Part, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, y0 + h / 2, 0);
  if (rotY) g.rotateY(rotY);
  return tag(g, part);
}

function cyl(rt: number, rb: number, h: number, seg: number, y0: number, part: Part, rotY = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1);
  g.translate(0, y0 + h / 2, 0);
  if (rotY) g.rotateY(rotY);
  return tag(g, part);
}

function ring(r: number, tube: number, y: number, seg: number, part: Part) {
  const g = new THREE.TorusGeometry(r, tube, 4, seg);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return tag(g, part);
}

function merge(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts, false)!;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Podium, slim shaft with corner fins, setback crown, antenna. */
function setbackTower() {
  const p: THREE.BufferGeometry[] = [];
  p.push(box(1, 0.1, 1, 0, 1));
  p.push(box(0.92, 0.02, 0.92, 0.1, 2));
  p.push(box(0.74, 0.62, 0.74, 0.12, 0));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const fin = new THREE.BoxGeometry(0.05, 0.62, 0.05);
    fin.translate(x * 0.37, 0.12 + 0.31, z * 0.37);
    p.push(tag(fin, 1));
  }
  p.push(box(0.78, 0.015, 0.78, 0.74, 2));
  p.push(box(0.54, 0.14, 0.54, 0.755, 0));
  p.push(box(0.58, 0.012, 0.58, 0.895, 1));
  p.push(box(0.34, 0.04, 0.34, 0.907, 1));
  p.push(cyl(0.006, 0.018, 0.06, 6, 0.947, 1));
  p.push(cyl(0.012, 0.012, 0.01, 8, 0.99, 2));
  return merge(p);
}

/** Hexagonal tower with ring fins and a pointed cap. */
function hexTower() {
  const p: THREE.BufferGeometry[] = [];
  p.push(cyl(0.5, 0.56, 0.08, 6, 0, 1));
  p.push(cyl(0.46, 0.5, 0.48, 6, 0.08, 0));
  p.push(ring(0.5, 0.012, 0.56, 6, 2));
  p.push(cyl(0.36, 0.44, 0.26, 6, 0.56, 0, Math.PI / 6));
  p.push(ring(0.4, 0.01, 0.82, 6, 2));
  p.push(cyl(0.4, 0.38, 0.03, 6, 0.82, 1, Math.PI / 6));
  p.push(cyl(0.03, 0.34, 0.15, 6, 0.85, 1, Math.PI / 6));
  return merge(p);
}

/** Stack of rotated, shrinking blocks with glowing seams. */
function stackedTower() {
  const p: THREE.BufferGeometry[] = [];
  const tiers = [
    { s: 1, h: 0.3 },
    { s: 0.82, h: 0.26 },
    { s: 0.66, h: 0.22 },
    { s: 0.48, h: 0.16 },
  ];
  let y = 0;
  tiers.forEach((t, i) => {
    const rot = i % 2 ? Math.PI / 4 : 0;
    const scale = i % 2 ? 0.78 : 1;
    p.push(box(t.s * scale, t.h, t.s * scale, y, 0, rot));
    p.push(box(t.s * scale * 1.04, 0.012, t.s * scale * 1.04, y + t.h, i === tiers.length - 1 ? 2 : 1, rot));
    y += t.h + 0.012;
  });
  p.push(cyl(0.01, 0.03, 1 - y, 6, y, 1));
  return merge(p);
}

/** Round tower with horizontal fins and a glowing dome. */
function roundTower() {
  const p: THREE.BufferGeometry[] = [];
  p.push(cyl(0.5, 0.52, 0.06, 28, 0, 1));
  p.push(cyl(0.42, 0.46, 0.74, 28, 0.06, 0));
  for (let i = 1; i <= 4; i++) p.push(ring(0.45 - i * 0.008, 0.008, 0.06 + i * 0.148, 28, i === 4 ? 2 : 1));
  const dome = new THREE.SphereGeometry(0.42, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.42, 1);
  dome.translate(0, 0.8, 0);
  p.push(tag(dome, 1));
  p.push(cyl(0.008, 0.008, 0.06, 6, 0.94, 2));
  return merge(p);
}

/** Crystal spire for the transformed (Solaris) city. */
function spireTower() {
  const p: THREE.BufferGeometry[] = [];
  p.push(cyl(0.44, 0.5, 0.06, 6, 0, 1));
  p.push(cyl(0.2, 0.42, 0.7, 6, 0.06, 0));
  for (let i = 0; i < 3; i++) p.push(ring(0.38 - i * 0.07, 0.012, 0.22 + i * 0.2, 6, 2));
  p.push(cyl(0.07, 0.2, 0.15, 6, 0.76, 1));
  p.push(cyl(0.0, 0.07, 0.09, 6, 0.91, 2));
  return merge(p);
}

let cache: THREE.BufferGeometry[] | null = null;
let spire: THREE.BufferGeometry | null = null;

export function towerArchetypes(): THREE.BufferGeometry[] {
  if (!cache) cache = [setbackTower(), hexTower(), stackedTower(), roundTower()];
  return cache;
}

export function spireGeometry(): THREE.BufferGeometry {
  if (!spire) spire = spireTower();
  return spire;
}
