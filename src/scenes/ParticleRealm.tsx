import gsap from 'gsap';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NebulaSky, Stars } from '../components/WorldEnvironment';
import { applyHome, placeCamera, isDrag, rig, type OrbitHome } from '../animations/CameraRig';
import { orbitTo } from '../animations/CameraAnimations';
import { useQualitySettings } from '../hooks/useQualitySettings';
import { fx, getState, setState, useWorld } from '../hooks/useWorldState';
import { sound } from '../hooks/useSound';
import { makeRealmParticleMaterial } from '../shaders/ParticleShader';
import { getShapes, SHAPE_NAMES } from '../utils/assets';
import { damp, mulberry32 } from '../utils/animationHelpers';

const HOME: OrbitHome = { target: [0, 0, 0], theta: 0, phi: 1.3, radius: 58, minR: 14, maxR: 120, minPhi: 0.2, maxPhi: 2.9, autoRotate: 0.04 };
const SKY: [string, string, string] = ['#010309', '#061a2a', '#16123a'];

let lastPick = 0;
let userPicked = false;
export function pickShape(i: number, auto = false) {
  lastPick = performance.now();
  if (!auto) userPicked = true;
  setState({ particleShape: ((i % SHAPE_NAMES.length) + SHAPE_NAMES.length) % SHAPE_NAMES.length });
}

/**
 * Particle Realm: up to ~260k GPU particles morph between formations with a
 * staggered, swirling flight, ripple as waves, flee from the cursor and
 * explode where the user clicks.
 */
export function ParticleRealm() {
  const q = useQualitySettings();
  const n = q.realmParticles;
  const shapeIdx = useWorld((s) => s.particleShape);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const pts = useRef<THREE.Points>(null);
  const prevShape = useRef(shapeIdx);
  const repel = useRef(0);
  const lastMove = useRef(0);

  const shapes = useMemo(() => getShapes(n), [n]);
  const mat = useMemo(() => makeRealmParticleMaterial(), []);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const start = shapes[getState().particleShape] ?? shapes[0];
    const rnd = mulberry32(3);
    const rand = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) rand[i] = rnd();
    // begin as a scattered cloud that condenses into the first formation
    const from = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // a soft sphere of light that condenses into the first formation
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = 30 + rnd() * 40;
      const s = Math.sqrt(1 - u * u);
      from.set([s * Math.cos(th) * r, u * r, s * Math.sin(th) * r], i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(from, 3));
    g.setAttribute('aTo', new THREE.BufferAttribute(start.slice(), 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200);
    return g;
  }, [n, shapes]);

  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);

  // first formation
  useEffect(() => {
    mat.uniforms.uMix.value = 0;
    gsap.to(mat.uniforms.uMix, { value: 1, duration: 3.6, ease: 'power2.inOut', delay: 0.3 });
  }, [mat, geo]);

  // morph to a new formation when the shape changes
  useEffect(() => {
    if (prevShape.current === shapeIdx) return;
    prevShape.current = shapeIdx;
    const from = geo.attributes.position as THREE.BufferAttribute;
    const to = geo.attributes.aTo as THREE.BufferAttribute;
    const rand = geo.attributes.aRand as THREE.BufferAttribute;
    const m = mat.uniforms.uMix.value as number;
    // bake the current (possibly mid-flight) positions as the new start
    const fa = from.array as Float32Array;
    const ta = to.array as Float32Array;
    const ra = rand.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const k = Math.min(1, Math.max(0, m * 1.35 - ra[i * 3] * 0.35));
      const s = k * k * (3 - 2 * k);
      for (let c = 0; c < 3; c++) fa[i * 3 + c] = fa[i * 3 + c] + (ta[i * 3 + c] - fa[i * 3 + c]) * s;
    }
    ta.set(shapes[shapeIdx]);
    from.needsUpdate = true;
    to.needsUpdate = true;
    mat.uniforms.uMix.value = 0;
    gsap.killTweensOf(mat.uniforms.uMix);
    gsap.to(mat.uniforms.uMix, { value: 1, duration: 3.2, ease: 'power2.inOut' });
    gsap.to(mat.uniforms.uWave, { value: shapeIdx === 3 ? 1 : 0, duration: 2.5, ease: 'sine.inOut' });
    sound.riser(1.6);
  }, [shapeIdx, geo, mat, n, shapes]);

  useEffect(() => {
    applyHome(HOME);
    placeCamera(new THREE.Vector3(0, 4, 95), new THREE.Vector3(0, 0, 0));
    rig.mode = 'path';
    const id = window.setTimeout(() => void orbitTo(HOME, 5), 80);
    lastPick = performance.now();
    return () => window.clearTimeout(id);
  }, []);

  // pointer movement + click explosions
  useEffect(() => {
    const el = gl.domElement;
    const onMove = () => {
      lastMove.current = performance.now();
    };
    const onUp = () => {
      if (isDrag()) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(fx.pointer.x, fx.pointer.y), camera);
      const o = ray.ray.origin;
      const d = ray.ray.direction;
      const along = Math.max(8, -o.dot(d));
      mat.uniforms.uExplodeOrigin.value.copy(o).addScaledVector(d, along);
      gsap.killTweensOf(mat.uniforms.uExplode);
      gsap.timeline()
        .to(mat.uniforms.uExplode, { value: 1, duration: 0.35, ease: 'power3.out' })
        .to(mat.uniforms.uExplode, { value: 0, duration: 2.6, ease: 'power2.inOut' });
      sound.boom();
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
    };
  }, [gl, camera, mat]);

  const ray = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const active = performance.now() - lastMove.current < 1500 ? 1 : 0;
    repel.current = damp(repel.current, active, 3, dt);
    ndc.set(fx.pointer.x, fx.pointer.y);
    ray.setFromCamera(ndc, camera);
    mat.uniforms.uRayO.value.copy(ray.ray.origin);
    mat.uniforms.uRayD.value.copy(ray.ray.direction);
    mat.uniforms.uRepel.value = repel.current;
    mat.uniforms.uHue.value = (mat.uniforms.uHue.value + dt * 0.01) % 1;
    if (pts.current) pts.current.rotation.y += dt * (shapeIdx === 0 ? 0.05 : 0.02);
    // gentle auto-cycle when the visitor is idle
    if (!userPicked && performance.now() - lastPick > 16000 && !getState().traveling) pickShape(getState().particleShape + 1, true);
  });

  return (
    <>
      <NebulaSky a={SKY} b={SKY} intensity={0.7} />
      <Stars count={Math.round(q.stars * 0.6)} />
      <points ref={pts} geometry={geo} material={mat} frustumCulled={false} />
    </>
  );
}
