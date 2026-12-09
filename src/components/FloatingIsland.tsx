import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { fx } from '../hooks/useWorldState';
import { surfaceHeight } from '../utils/assets';
import { mulberry32, smoothstep } from '../utils/animationHelpers';
import { makeGlowMaterial } from '../shaders/EnergyShader';
import { makeBuildingMaterial } from '../shaders/WorldShaders';
import { towerArchetypes } from './Buildings';

const rockMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.05 });
const crystalGeo = new THREE.OctahedronGeometry(1, 0);
crystalGeo.scale(0.35, 1, 0.35);
const crystalMats = [
  new THREE.MeshStandardMaterial({ color: '#2fd8ff', emissive: '#2fd8ff', emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.2, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: '#9a6bff', emissive: '#8a5cff', emissiveIntensity: 1.5, roughness: 0.15, metalness: 0.2, flatShading: true }),
  new THREE.MeshStandardMaterial({ color: '#ffd08a', emissive: '#ffb347', emissiveIntensity: 1.2, roughness: 0.2, metalness: 0.3, flatShading: true }),
];
/** Box with its base at y = 0, as the building shader expects. */
export const unitBox = new THREE.BoxGeometry(1, 1, 1);
unitBox.translate(0, 0.5, 0);
const pylonMat = makeBuildingMaterial({ win: '#9fe9ff', win2: '#ffc46b', density: 0.38, rim: '#38e1ff', base: '#0e1a33' });
const tipGlow = makeGlowMaterial('#8a5cff', 0.5, 2.5);

interface Props {
  geometry: THREE.BufferGeometry;
  seed: number;
  radius: number;
  depth: number;
  a: [number, number, number];
  b?: [number, number, number];
  bob?: number;
  crystals?: number;
  pylon?: boolean;
  /** delay (0..0.4) so islands do not all move together during the transformation */
  delay?: number;
  children?: ReactNode;
}

/**
 * A procedurally sculpted floating island. It hovers very slowly, carries
 * hovering crystals and an optional tower, and glides between its two
 * world-state positions during the transformation.
 */
export function FloatingIsland({ geometry, seed, radius, depth, a, b, bob = 1, crystals = 0, pylon = false, delay = 0, children }: Props) {
  const group = useRef<THREE.Group>(null);
  const crystalRefs = useRef<(THREE.Mesh | null)[]>([]);
  const va = useMemo(() => new THREE.Vector3(...a), [a]);
  const vb = useMemo(() => new THREE.Vector3(...(b ?? a)), [a, b]);

  const deco = useMemo(() => {
    const rnd = mulberry32(seed * 31);
    const list = Array.from({ length: crystals }, (_, i) => {
      const ang = rnd() * Math.PI * 2;
      const r = radius * (0.2 + rnd() * 0.55);
      const x = Math.sin(ang) * r;
      const z = Math.cos(ang) * r;
      const y = surfaceHeight(geometry, x, z);
      return { x, z, y, s: 0.5 + rnd() * 1.1, mat: i % 3, phase: rnd() * 10, speed: 0.5 + rnd() * 0.8, tilt: (rnd() - 0.5) * 0.5 };
    });
    // hanging crystals under the island
    const hang = Array.from({ length: Math.max(1, Math.round(crystals / 2)) }, () => {
      const ang = rnd() * Math.PI * 2;
      const r = radius * rnd() * 0.4;
      return { x: Math.sin(ang) * r, z: Math.cos(ang) * r, y: -depth * (0.45 + rnd() * 0.3), s: 0.5 + rnd() * 0.7 };
    });
    const py = pylon ? { y: surfaceHeight(geometry, radius * 0.15, -radius * 0.1), h: 3 + rnd() * 5 } : null;
    return { list, hang, py };
  }, [geometry, seed, radius, depth, crystals, pylon]);

  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (!g) return;
    const m = smoothstep(delay, delay + 0.6, fx.islandMix);
    tmp.copy(va).lerp(vb, m);
    // arc upward while travelling so islands never pass through each other
    tmp.y += Math.sin(m * Math.PI) * 6;
    g.position.set(tmp.x, tmp.y + Math.sin(t * 0.25 * bob + seed) * 0.6 * bob, tmp.z);
    g.rotation.y = seed + t * 0.008 * (seed % 2 ? 1 : -1) + m * 0.8;
    g.rotation.z = Math.sin(t * 0.18 + seed) * 0.015;
    crystalRefs.current.forEach((c, i) => {
      if (!c) return;
      const d = deco.list[i];
      c.position.y = d.y + d.s * 1.1 + 0.4 + Math.sin(t * d.speed + d.phase) * 0.25;
      c.rotation.y = t * 0.3 * d.speed + d.phase;
    });
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} material={rockMaterial} />
      {deco.list.map((d, i) => (
        <mesh
          key={i}
          ref={(el) => {
            crystalRefs.current[i] = el;
          }}
          geometry={crystalGeo}
          material={crystalMats[d.mat]}
          position={[d.x, d.y + d.s, d.z]}
          rotation={[d.tilt, 0, d.tilt * 0.5]}
          scale={d.s}
        />
      ))}
      {deco.hang.map((h, i) => (
        <mesh key={`h${i}`} geometry={crystalGeo} material={crystalMats[1]} position={[h.x, h.y, h.z]} scale={[h.s, h.s * 1.4, h.s]} />
      ))}
      <mesh material={tipGlow} position={[0, -depth * 0.85, 0]} scale={radius * 2.2}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {deco.py && (
        <group position={[radius * 0.15, deco.py.y - 0.3, -radius * 0.1]}>
          <mesh geometry={towerArchetypes()[seed % 4]} material={pylonMat} scale={[1.6, deco.py.h * 1.3, 1.6]} />
          <mesh geometry={crystalGeo} material={crystalMats[2]} position={[0, deco.py.h * 1.3 + 1.0, 0]} scale={0.4} />
        </group>
      )}
      {children}
    </group>
  );
}
