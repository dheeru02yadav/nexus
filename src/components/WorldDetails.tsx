import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fx } from '../hooks/useWorldState';
import { CORE_POS, REALMS, portalPosition } from '../data/realms';
import { makeFresnelMaterial, makeStreamMaterial, makeWaveMaterial } from '../shaders/EnergyShader';
import { makeBuildingMaterial } from '../shaders/WorldShaders';
import { makeCityParticleMaterial } from '../shaders/ParticleShader';
import { PALETTE } from '../shaders/common';
import { buildingMatrix, type CityData } from '../utils/assets';
import { mulberry32 } from '../utils/animationHelpers';
import { spireGeometry, towerArchetypes } from './Buildings';

/** Suspended rocks and debris drifting on slow, tilted orbits (one instanced draw call). */
export function Debris({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { geo, mat, data } = useMemo(() => {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: '#2a2540', roughness: 0.85, metalness: 0.1, flatShading: true, emissive: '#120a2a', emissiveIntensity: 0.6 });
    const rnd = mulberry32(77);
    const data = Array.from({ length: count }, () => ({
      r: 20 + Math.pow(rnd(), 0.8) * 75,
      a: rnd() * Math.PI * 2,
      y: (rnd() - 0.5) * 50,
      s: 0.15 + Math.pow(rnd(), 3) * 1.6,
      speed: (0.01 + rnd() * 0.03) * (rnd() < 0.8 ? 1 : -1),
      spin: new THREE.Vector3(rnd(), rnd(), rnd()).multiplyScalar(0.4),
      tilt: (rnd() - 0.5) * 0.3,
    }));
    return { geo, mat, data };
  }, [count]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const s = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const mesh = ref.current;
    if (!mesh) return;
    const scatter = Math.sin(Math.PI * Math.min(1, fx.dissolve)) * 0.25 + 1;
    for (let i = 0; i < data.length; i++) {
      const d = data[i];
      const a = d.a + t * d.speed;
      const r = d.r * scatter;
      p.set(Math.sin(a) * r, d.y + Math.sin(a * 2 + d.tilt * 10) * d.r * d.tilt, Math.cos(a) * r);
      e.set(t * d.spin.x, t * d.spin.y, t * d.spin.z);
      q.setFromEuler(e);
      mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(d.s)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

/** Curved energy streams that flow from the core to every portal. */
export function EnergyStreams() {
  const items = useMemo(
    () =>
      REALMS.map((r) => {
        const end = portalPosition(r);
        const start = CORE_POS.clone();
        const mid = start.clone().lerp(end, 0.5);
        mid.y += 9;
        const mid2 = start.clone().lerp(end, 0.8);
        mid2.y += 3;
        const curve = new THREE.CatmullRomCurve3([start, mid, mid2, end]);
        return { geo: new THREE.TubeGeometry(curve, 96, 0.35, 8, false), mat: makeStreamMaterial('#ffffff', r.colorA) };
      }),
    [],
  );
  useFrame(() => {
    items.forEach((i) => {
      i.mat.uniforms.uBoost.value = fx.coreBoost;
      i.mat.uniforms.uSpeed.value = 0.35 + fx.coreBoost * 0.8;
    });
  });
  return (
    <>
      {items.map((i, k) => (
        <mesh key={k} geometry={i.geo} material={i.mat} />
      ))}
    </>
  );
}

/** Expanding shock-wave sphere + ground ring, driven by fx.wave. */
export function ShockWave({ center }: { center: THREE.Vector3 }) {
  const ring = useMemo(() => makeWaveMaterial('#7fe9ff'), []);
  const shell = useMemo(() => makeFresnelMaterial('#9fefff', 2.0, 1), []);
  const shellRef = useRef<THREE.Mesh>(null);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const a = fx.waveAlpha;
    col.copy(PALETTE.a.core).lerp(PALETTE.b.core, fx.morph);
    ring.uniforms.uR.value = fx.wave;
    ring.uniforms.uAlpha.value = a;
    ring.uniforms.uColor.value.copy(col);
    shell.uniforms.uIntensity.value = a * 1.2;
    shell.uniforms.uColor.value.copy(col);
    if (shellRef.current) {
      shellRef.current.scale.setScalar(Math.max(0.01, fx.wave));
      shellRef.current.visible = a > 0.01;
    }
  });
  return (
    <group position={center}>
      <mesh material={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, -9, 0]}>
        <planeGeometry args={[400, 400]} />
      </mesh>
      <mesh ref={shellRef} material={shell}>
        <sphereGeometry args={[1, 48, 32]} />
      </mesh>
    </group>
  );
}


/**
 * The hub city. State A is a ring of towers, state B a spiral of crystal
 * spires. During the transformation the solid buildings are swapped for
 * particles sampled from their surfaces, which scatter and reform.
 */
/** Dark stone plaza with glowing circuit roads on top of the hub island. */
function Plaza() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uMorph: { value: 0 }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vP; varying float vDist; void main(){ vP = position.xy; vec4 mv = modelViewMatrix*vec4(position,1.0); vDist = -mv.z; gl_Position = projectionMatrix*mv; }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uMorph; uniform vec3 uFogColor; uniform float uFogDensity; varying vec2 vP; varying float vDist;
          float aaLine(float v, float w){ float fw = max(fwidth(v), 1e-4); return 1.0 - smoothstep(w, w + fw*1.5, abs(v)); }
          void main(){
            float r = length(vP); float a = atan(vP.y, vP.x + 1e-5);
            vec3 cA = vec3(0.25, 0.85, 1.0); vec3 cB = vec3(1.0, 0.7, 0.35);
            vec3 glow = mix(cA, cB, uMorph);
            // stone tiles
            vec2 t = vP * 1.4; vec2 tf = abs(fract(t) - 0.5);
            float seam = 1.0 - smoothstep(0.46, 0.5, max(tf.x, tf.y)) * 0.35;
            vec3 col = vec3(0.035, 0.04, 0.065) * seam;
            // concentric avenues and radial roads
            float rings = aaLine(r - 5.2, 0.06) + aaLine(r - 8.0, 0.05) + aaLine(r - 10.6, 0.05) + aaLine(r - 12.6, 0.08);
            float radial = aaLine(sin(a * 6.0) * r, 0.05) * step(4.6, r);
            float lines = clamp(rings + radial, 0.0, 1.0);
            float flow = 0.55 + 0.45 * sin(r * 1.4 - uTime * 2.0 + a * 2.0);
            col += glow * lines * flow * 1.4;
            // light pool under the core
            col += glow * exp(-r * 0.45) * 0.55;
            float edge = (1.0 - smoothstep(12.8, 13.4, r));
            float f = 1.0 - exp(-uFogDensity*uFogDensity*vDist*vDist);
            col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
            gl_FragColor = vec4(col, edge);
          }`,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    [],
  );
  useFrame((s) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    mat.uniforms.uMorph.value = fx.morph;
    mat.uniforms.uFogColor.value.copy(PALETTE.a.fog).lerp(PALETTE.b.fog, fx.morph);
    mat.uniforms.uFogDensity.value = 0.0065;
  });
  return (
    <mesh material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]} renderOrder={1}>
      <circleGeometry args={[13.4, 128]} />
    </mesh>
  );
}

export function City({ data }: { data: CityData }) {
  const groupA = useRef<THREE.Group>(null);
  const bRef = useRef<THREE.InstancedMesh>(null);
  const ptsRef = useRef<THREE.Points>(null);
  const archetypes = useMemo(() => towerArchetypes(), []);
  const spire = useMemo(() => spireGeometry(), []);
  const matA = useMemo(() => makeBuildingMaterial({ win: '#9fe9ff', win2: '#ffc46b', density: 0.42, rim: '#38e1ff', base: '#0e1a33' }), []);
  const matB = useMemo(() => makeBuildingMaterial({ win: '#ffcf8a', win2: '#ff7ad0', density: 0.5, rim: '#ffb347', base: '#22101f' }), []);
  const pMat = useMemo(() => makeCityParticleMaterial(), []);
  // split state-A buildings between the four tower models
  const buckets = useMemo(() => archetypes.map((_, k) => data.a.filter((_, i) => i % archetypes.length === k)), [archetypes, data]);
  const aRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const pGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.posA, 3));
    g.setAttribute('aPosB', new THREE.BufferAttribute(data.posB, 3));
    g.setAttribute('aDir', new THREE.BufferAttribute(data.dir, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(data.rand, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    return g;
  }, [data]);

  useEffect(() => {
    const m = new THREE.Matrix4();
    buckets.forEach((list, k) => {
      const mesh = aRefs.current[k];
      if (!mesh) return;
      list.forEach((b, i) => mesh.setMatrixAt(i, buildingMatrix(b, m)));
      mesh.instanceMatrix.needsUpdate = true;
    });
    data.b.forEach((b, i) => bRef.current?.setMatrixAt(i, buildingMatrix(b, m)));
    if (bRef.current) bRef.current.instanceMatrix.needsUpdate = true;
    return () => pGeo.dispose();
  }, [data, pGeo, buckets]);

  useFrame(() => {
    const u = fx.dissolve;
    pMat.uniforms.uProgress.value = u;
    if (groupA.current) groupA.current.visible = u < 0.03;
    if (bRef.current) bRef.current.visible = u > 0.97;
    if (ptsRef.current) ptsRef.current.visible = u > 0.0 && u < 1.0;
    matA.uniforms.uFlash.value = fx.coreBoost * 0.6;
    matB.uniforms.uFlash.value = fx.coreBoost * 0.6;
  });

  return (
    <group>
      <Plaza />
      <group ref={groupA}>
        {archetypes.map((geo, k) => (
          <instancedMesh
            key={k}
            ref={(el) => {
              aRefs.current[k] = el;
            }}
            args={[geo, matA, Math.max(1, buckets[k].length)]}
            frustumCulled={false}
          />
        ))}
      </group>
      <instancedMesh ref={bRef} args={[spire, matB, data.b.length]} frustumCulled={false} visible={false} />
      <points ref={ptsRef} geometry={pGeo} material={pMat} visible={false} frustumCulled={false} />
    </group>
  );
}

/** Light streaks that rush past the camera while travelling through a portal. */
export function WarpStreaks() {
  const camera = useThree((s) => s.camera);
  const ref = useRef<THREE.LineSegments>(null);
  const { geo, mat } = useMemo(() => {
    const n = 420;
    const pos = new Float32Array(n * 6);
    const rand = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 7;
      const z = -Math.random() * 60;
      const len = 2 + Math.random() * 6;
      pos.set([Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z - len], i * 6);
      const rr = Math.random();
      rand.set([rr, 0, 1, rr, 1, 0], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uWarp: { value: 0 } },
      vertexShader: /* glsl */ `attribute vec3 aRand; uniform float uTime; uniform float uWarp; varying float vA; varying float vR;
        void main(){
          vec3 p = position;
          p.z = mod(p.z + uTime*80.0*(0.6+aRand.x), 60.0) - 60.0;
          if (aRand.y > 0.5) p.z -= 4.0*uWarp;
          vA = aRand.z*0.3 + 0.7; vR = aRand.x;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform float uWarp; varying float vA; varying float vR;
        void main(){ vec3 c = mix(vec3(0.5,0.9,1.0), vec3(0.75,0.6,1.0), vR); float a = uWarp*vA; gl_FragColor = vec4(c*a*2.0, a); }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo, mat };
  }, []);
  useFrame((state) => {
    mat.uniforms.uTime.value = state.clock.elapsedTime;
    mat.uniforms.uWarp.value = fx.warp;
    if (ref.current) {
      ref.current.visible = fx.warp > 0.01;
      ref.current.position.copy(camera.position);
      ref.current.quaternion.copy(camera.quaternion);
    }
  });
  return <lineSegments ref={ref} geometry={geo} material={mat} frustumCulled={false} renderOrder={50} />;
}
