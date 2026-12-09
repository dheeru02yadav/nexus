import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fx } from '../hooks/useWorldState';
import { PALETTE, shared } from '../shaders/common';
import { makeStarMaterial } from '../shaders/ParticleShader';
import { makeCloudMaterial, makeNebulaMaterial, makePlanetMaterial, makePlanetRingMaterial } from '../shaders/WorldShaders';
import { makeFresnelMaterial } from '../shaders/EnergyShader';
import { mulberry32 } from '../utils/animationHelpers';
import { getCloudTexture } from '../utils/assets';

export function Stars({ count, radius = 700, alpha }: { count: number; radius?: number; alpha?: () => number }) {
  const { geo, mat } = useMemo(() => {
    const rnd = mulberry32(5);
    const pos = new Float32Array(count * 3);
    const rand = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = radius * (0.85 + rnd() * 0.15);
      pos.set([s * Math.cos(th) * r, u * r, s * Math.sin(th) * r], i * 3);
      rand.set([rnd(), rnd(), rnd()], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    return { geo, mat: makeStarMaterial() };
  }, [count, radius]);
  useEffect(() => () => geo.dispose(), [geo]);
  const ref = useRef<THREE.Points>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.002;
    if (alpha) mat.uniforms.uAlpha.value = alpha();
  });
  return <points ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

export function NebulaSky({ a, b, intensity = 1 }: { a: [string, string, string]; b: [string, string, string]; intensity?: number | (() => number) }) {
  const mat = useMemo(() => makeNebulaMaterial({ a, b }), [a, b]);
  const cam = useThree((s) => s.camera);
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (ref.current) ref.current.position.copy(cam.position);
    mat.uniforms.uIntensity.value = typeof intensity === 'function' ? intensity() : intensity;
  });
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[900, 48, 32]} />
    </mesh>
  );
}

function Planet({ position, radius, colA, colB, atmo, seed, ring }: { position: [number, number, number]; radius: number; colA: string; colB: string; atmo: string; seed: number; ring?: boolean }) {
  const mats = useMemo(
    () => ({
      body: makePlanetMaterial(colA, colB, seed),
      atmo: makeFresnelMaterial(atmo, 3.0, 1.4, true),
      ring: makePlanetRingMaterial(colB, radius * 1.4, radius * 2.4),
    }),
    [colA, colB, atmo, seed, radius],
  );
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.01;
  });
  return (
    <group position={position}>
      <mesh ref={ref} material={mats.body}>
        <sphereGeometry args={[radius, 64, 48]} />
      </mesh>
      <mesh material={mats.atmo} scale={1.08}>
        <sphereGeometry args={[radius, 48, 32]} />
      </mesh>
      {ring && (
        <mesh material={mats.ring} rotation={[1.25, 0.2, 0.3]}>
          <ringGeometry args={[radius * 1.4, radius * 2.4, 128, 1]} />
        </mesh>
      )}
    </group>
  );
}

export function Planets() {
  return (
    <>
      <Planet position={[-320, 110, -420]} radius={70} colA="#1b2a6b" colB="#5fb8ff" atmo="#5fd0ff" seed={1} ring />
      <Planet position={[380, -40, -260]} radius={34} colA="#3a1858" colB="#c070ff" atmo="#b06bff" seed={4} />
      <Planet position={[160, 190, 420]} radius={18} colA="#5a3a1a" colB="#ffc46b" atmo="#ffb347" seed={7} />
    </>
  );
}

/** A sea of soft clouds below the islands plus some higher wisps. */
export function CloudLayer({ count }: { count: number }) {
  const { mesh, mat } = useMemo(() => {
    const mat = makeCloudMaterial(getCloudTexture());
    const geo = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const rnd = mulberry32(21);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const high = i % 5 === 0;
      const ang = rnd() * Math.PI * 2;
      const r = high ? 40 + rnd() * 70 : 12 + Math.pow(rnd(), 0.6) * 120;
      const y = high ? 20 + rnd() * 25 : -30 - rnd() * 14;
      const s = high ? 18 + rnd() * 20 : 30 + rnd() * 45;
      m.makeScale(s, s, s).setPosition(Math.sin(ang) * r, y, Math.cos(ang) * r);
      mesh.setMatrixAt(i, m);
    }
    mesh.frustumCulled = false;
    return { mesh, mat };
  }, [count]);
  useEffect(() => () => mesh.geometry.dispose(), [mesh]);
  void mat;
  return <primitive object={mesh} renderOrder={2} />;
}

/** Keeps scene fog, lights and shared shader uniforms in step with the world state. */
export function WorldAtmosphere() {
  const scene = useThree((s) => s.scene);
  const amb = useRef<THREE.AmbientLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const fog = useMemo(() => new THREE.FogExp2('#060a1c', 0.0065), []);
  useEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, fog]);
  useFrame(() => {
    const m = fx.morph;
    shared.uMorph.value = m;
    fog.color.copy(PALETTE.a.fog).lerp(PALETTE.b.fog, m);
    shared.uFogColor.value.copy(fog.color);
    shared.uFogDensity.value = fog.density;
    if (amb.current) amb.current.color.copy(PALETTE.a.ambient).lerp(PALETTE.b.ambient, m);
    if (hemi.current) hemi.current.color.copy(PALETTE.a.accent).lerp(PALETTE.b.accent, m);
  });
  return (
    <>
      <ambientLight ref={amb} intensity={0.7} />
      <hemisphereLight ref={hemi} args={['#38e1ff', '#1a0a2a', 0.4]} />
      <directionalLight position={[-60, 80, 40]} intensity={1.2} color="#bcd4ff" />
      <directionalLight position={[50, -20, -60]} intensity={0.6} color="#8a5cff" />
    </>
  );
}
