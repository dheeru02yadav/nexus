import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fx } from '../hooks/useWorldState';
import { makeEnergyMaterial, makeGlowMaterial, makeShaftMaterial } from '../shaders/EnergyShader';
import { PALETTE } from '../shaders/common';
import { pixelRatio } from '../shaders/ParticleShader';

interface Props {
  mode: 'intro' | 'main';
  position?: [number, number, number];
  scale?: number;
}

const RINGS = [
  { r: 3.3, tube: 0.035, axis: new THREE.Euler(1.2, 0.2, 0), speed: 0.35 },
  { r: 4.3, tube: 0.025, axis: new THREE.Euler(0.3, 0.9, 0.4), speed: -0.22 },
  { r: 5.6, tube: 0.045, axis: new THREE.Euler(1.57, 0, 0.15), speed: 0.12 },
];

/**
 * The heart of NEXUS: a plasma shell around a white-hot centre, a rotating
 * lattice, three independent energy rings with orbiting sparks, a soft glow
 * halo and fake volumetric light shafts.
 */
export function EnergyCore({ mode, position = [0, 0, 0], scale = 1 }: Props) {
  const group = useRef<THREE.Group>(null);
  const shell = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const lattice = useRef<THREE.LineSegments>(null);
  const ringRefs = useRef<(THREE.Group | null)[]>([]);
  const shafts = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);

  const mats = useMemo(() => {
    const energy = makeEnergyMaterial('#5fe8ff', '#8a5cff');
    const glowM = makeGlowMaterial('#4fd8ff', 0.9, 2.4);
    const shaft = makeShaftMaterial('#6fdcff', 0.35);
    const innerM = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.2, 3.4), toneMapped: false });
    const ringM = RINGS.map(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fe9ff').multiplyScalar(2.2), toneMapped: false, transparent: true }));
    const latticeM = new THREE.LineBasicMaterial({ color: '#7f9dff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    return { energy, glowM, shaft, innerM, ringM, latticeM };
  }, []);

  const latticeGeo = useMemo(() => new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(2.4, 1)), []);

  // sparks orbiting the rings
  const sparks = useMemo(() => {
    const n = 360;
    const pos = new Float32Array(n * 3);
    const rand = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const rr = RINGS[0].r + (Math.random() - 0.5) * 0.5;
      const a = Math.random() * Math.PI * 2;
      pos.set([Math.cos(a) * rr, Math.sin(a) * rr, (Math.random() - 0.5) * 0.3], i * 3);
      rand.set([Math.random(), Math.random(), Math.random()], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { uPR: pixelRatio, uAlpha: { value: 1 } },
      vertexShader: /* glsl */ `attribute vec3 aRand; uniform float uPR; varying float vR;
        void main(){ vR=aRand.x; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=(1.5+aRand.y*2.5)*uPR*(30.0/-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: /* glsl */ `uniform float uAlpha; varying float vR; void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=(1.0 - smoothstep(0.0, 1.0,d))*uAlpha; gl_FragColor=vec4(vec3(0.6,0.95,1.0)*a*2.0, a);} `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { g, m };
  }, []);

  const shaftDirs = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => ({
        rot: new THREE.Euler((Math.random() - 0.5) * 1.6, (i / 6) * Math.PI * 2, Math.PI / 2 + (Math.random() - 0.5) * 0.9),
        len: 22 + Math.random() * 18,
      })),
    [],
  );

  const colA = new THREE.Color();
  const colB = new THREE.Color();

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (!g) return;
    let vis = 1;
    let rings = [1, 1, 1];
    let boost = fx.coreBoost;
    if (mode === 'intro') {
      vis = fx.introCore;
      rings = fx.introRings;
      boost = fx.introGlow;
    }
    const breathe = 1 + Math.sin(t * 1.3) * 0.03;
    g.scale.setScalar(scale * Math.max(0.0001, vis) * breathe * (1 + boost * 0.18));

    colA.copy(PALETTE.a.core).lerp(PALETTE.b.core, fx.morph);
    colB.copy(PALETTE.a.core2).lerp(PALETTE.b.core2, fx.morph);
    mats.energy.uniforms.uColorA.value.copy(colA);
    mats.energy.uniforms.uColorB.value.copy(colB);
    mats.energy.uniforms.uBoost.value = boost;
    mats.glowM.uniforms.uColor.value.copy(colA);
    mats.glowM.uniforms.uIntensity.value = (0.75 + boost * 1.4) * vis;
    mats.shaft.uniforms.uColor.value.copy(colA);
    mats.shaft.uniforms.uIntensity.value = (0.22 + boost * 0.5) * vis;
    mats.latticeM.color.copy(colB);

    if (shell.current) {
      shell.current.rotation.y += dt * 0.15;
      shell.current.rotation.x += dt * 0.05;
    }
    if (inner.current) inner.current.scale.setScalar(0.8 + Math.sin(t * 2.1) * 0.05 + boost * 0.4);
    if (lattice.current) {
      lattice.current.rotation.y -= dt * 0.08;
      lattice.current.rotation.z += dt * 0.03;
    }
    ringRefs.current.forEach((r, i) => {
      if (!r) return;
      const p = rings[i] ?? 1;
      r.rotation.z += dt * RINGS[i].speed * (1 + boost * 3);
      r.scale.setScalar(THREE.MathUtils.lerp(0.2, 1, p));
      const m = mats.ringM[i];
      m.opacity = p;
      m.color.copy(i === 1 ? colB : colA).multiplyScalar(2.2 + boost * 2);
    });
    sparks.m.uniforms.uAlpha.value = Math.min(...rings);
    if (shafts.current) shafts.current.rotation.y += dt * 0.02;
    if (light.current) {
      light.current.intensity = (mode === 'main' ? 380 : 300) * vis * (1 + boost * 2);
      light.current.color.copy(colA);
    }
    if (glow.current) glow.current.scale.setScalar(16 + boost * 10);
  });

  return (
    <group ref={group} position={position}>
      <mesh ref={inner} material={mats.innerM}>
        <sphereGeometry args={[0.9, 32, 32]} />
      </mesh>
      <mesh ref={shell} material={mats.energy}>
        <icosahedronGeometry args={[1.7, 24]} />
      </mesh>
      <lineSegments ref={lattice} geometry={latticeGeo} material={mats.latticeM} />
      {RINGS.map((r, i) => (
        <group key={i} rotation={r.axis}>
          <group ref={(el) => { ringRefs.current[i] = el; }}>
            <mesh material={mats.ringM[i]}>
              <torusGeometry args={[r.r, r.tube, 8, 160]} />
            </mesh>
            {i === 0 && <points geometry={sparks.g} material={sparks.m} />}
          </group>
        </group>
      ))}
      <mesh ref={glow} material={mats.glowM}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <group ref={shafts}>
        {shaftDirs.map((s, i) => (
          <group key={i} rotation={s.rot}>
            <mesh position={[0, s.len / 2, 0]} material={mats.shaft}>
              <cylinderGeometry args={[3.2, 0.25, s.len, 24, 1, true]} />
            </mesh>
          </group>
        ))}
      </group>
      <pointLight ref={light} distance={120} decay={1.6} />
    </group>
  );
}
