import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { EnergyCore } from '../components/EnergyCore';
import { FloatingIsland } from '../components/FloatingIsland';
import { ParticleField } from '../components/ParticleField';
import { Portal } from '../components/Portal';
import { CloudLayer, NebulaSky, Planets, Stars, WorldAtmosphere } from '../components/WorldEnvironment';
import { City, Debris, EnergyStreams, ShockWave } from '../components/WorldDetails';
import { CORE_POS, REALMS, portalIslandPosition, portalPosition, realmById } from '../data/realms';
import { ISLANDS } from '../data/world';
import { useQualitySettings } from '../hooks/useQualitySettings';
import { applyHome, placeCamera, rig, sphericalToVec, type OrbitHome } from '../animations/CameraRig';
import { orbitTo } from '../animations/CameraAnimations';
import { consumeReturnFrom, focusPortal } from '../animations/WorldTransitions';
import { getCity, getHub, getIsland, HUB } from '../utils/assets';
import { getState } from '../hooks/useWorldState';

export const MAIN_HOME: OrbitHome = {
  target: [0, 4, 0],
  theta: 0.7,
  phi: 1.14,
  radius: 86,
  minR: 22,
  maxR: 150,
  minPhi: 0.35,
  maxPhi: 1.62,
  autoRotate: 0.025,
  fov: 50,
};

const SKY_A: [string, string, string] = ['#03050f', '#16204e', '#3a2a7a'];
const SKY_B: [string, string, string] = ['#0c0412', '#4a1a46', '#b0602a'];

/** The hub world: central island city, the energy core, portals, islands and sky. */
export function MainWorld({ arrival = 'return' }: { arrival?: 'intro' | 'return' }) {
  const q = useQualitySettings();
  const hub = useMemo(() => getHub(q.hubDetail), [q.hubDetail]);
  const city = useMemo(() => getCity(q.cityParticles, q.hubDetail), [q.cityParticles, q.hubDetail]);
  const islandGeos = useMemo(() => ISLANDS.map((i) => getIsland(i.seed, i.radius, i.depth, q.islandDetail)), [q.islandDetail]);
  const portalIslandGeo = useMemo(() => getIsland(99, 6.5, 10, q.islandDetail), [q.islandDetail]);

  // camera arrival: from the intro (inside the core) or back out of a portal
  useEffect(() => {
    applyHome(MAIN_HOME);
    const from = consumeReturnFrom();
    if (from) {
      const p = portalPosition(realmById(from));
      const dir = p.clone().setY(0).normalize();
      placeCamera(p.clone().addScaledVector(dir, 3), p.clone().addScaledVector(dir, -30));
    } else if (arrival === 'intro') {
      placeCamera(new THREE.Vector3(0, 14, 9), CORE_POS.clone());
    } else if (getState().phase !== 'explore') {
      const pos = sphericalToVec(new THREE.Vector3(...MAIN_HOME.target), MAIN_HOME.radius, MAIN_HOME.phi, MAIN_HOME.theta, new THREE.Vector3());
      placeCamera(pos, new THREE.Vector3(...MAIN_HOME.target));
    }
    rig.mode = 'path';
    const id = window.setTimeout(() => void orbitTo(MAIN_HOME, arrival === 'intro' ? 5.5 : 4), 60);
    return () => window.clearTimeout(id);
  }, [arrival]);

  return (
    <>
      <WorldAtmosphere />
      <NebulaSky a={SKY_A} b={SKY_B} />
      <Stars count={q.stars} />
      <Planets />
      <CloudLayer count={q.clouds} />

      {/* hub island + city + core */}
      <FloatingIsland geometry={hub} seed={3} radius={HUB.radius} depth={HUB.depth} a={[0, 0, 0]} bob={0.25}>
        <City data={city} />
      </FloatingIsland>
      <EnergyCore mode="main" position={[CORE_POS.x, CORE_POS.y, CORE_POS.z]} scale={1} />
      <ShockWave center={CORE_POS} />
      <EnergyStreams />

      {/* decorative islands, they rearrange during the transformation */}
      {ISLANDS.map((d, i) => (
        <FloatingIsland key={d.seed} geometry={islandGeos[i]} seed={d.seed} radius={d.radius} depth={d.depth} a={d.a} b={d.b} bob={d.bob} crystals={d.crystals} pylon={d.pylon} delay={(i % 4) * 0.12} />
      ))}

      {/* portal islands */}
      {REALMS.map((r) => (
        <group key={r.id}>
          <FloatingIsland geometry={portalIslandGeo} seed={r.style + 40} radius={6.5} depth={10} a={portalIslandPosition(r).toArray() as [number, number, number]} bob={0} crystals={3} />
          <Portal realm={r} position={portalPosition(r)} onSelect={focusPortal} />
        </group>
      ))}

      <Debris count={q.debris} />
      <ParticleField count={q.ambientParticles} />
    </>
  );
}
