import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { NebulaSky, Stars } from '../components/WorldEnvironment';
import { unitBox } from '../components/FloatingIsland';
import { towerArchetypes } from '../components/Buildings';
import { applyHome, placeCamera, isDrag, rig, type OrbitHome } from '../animations/CameraRig';
import { orbitTo } from '../animations/CameraAnimations';
import { useQualitySettings } from '../hooks/useQualitySettings';
import { sound } from '../hooks/useSound';
import { shared } from '../shaders/common';
import { makeGlowMaterial, makeShaftMaterial, makeStreamMaterial } from '../shaders/EnergyShader';
import { makeBuildingMaterial, makeGridMaterial, makeHologramMaterial } from '../shaders/WorldShaders';
import { mulberry32 } from '../utils/animationHelpers';

const HOME: OrbitHome = { target: [0, 6, 0], theta: 0.8, phi: 1.02, radius: 78, minR: 22, maxR: 150, minPhi: 0.35, maxPhi: 1.3, autoRotate: 0.02 };
const SKY: [string, string, string] = ['#05020c', '#2a0a3a', '#0a2a4e'];
const EXTENT = 150;
const BLOCK = 14;

const HOLO_SHAPES = [
  () => new THREE.IcosahedronGeometry(2.6, 1),
  () => new THREE.TorusKnotGeometry(1.7, 0.5, 120, 12),
  () => new THREE.OctahedronGeometry(2.8, 0),
  () => new THREE.TorusGeometry(2.2, 0.6, 16, 48),
  () => new THREE.DodecahedronGeometry(2.6, 0),
];

function Hologram({ position, color, startShape }: { position: [number, number, number]; color: string; startShape: number }) {
  const [shape, setShape] = useState(startShape);
  const geo = useMemo(() => HOLO_SHAPES[shape % HOLO_SHAPES.length](), [shape]);
  const wire = useMemo(() => new THREE.WireframeGeometry(geo), [geo]);
  const mats = useMemo(
    () => ({
      holo: makeHologramMaterial(color),
      line: new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
      beam: makeShaftMaterial(color, 0.5),
      base: new THREE.MeshStandardMaterial({ color: '#10142a', metalness: 0.9, roughness: 0.3, emissive: color, emissiveIntensity: 0.25 }),
      glow: makeGlowMaterial(color, 0.6, 2),
    }),
    [color],
  );
  const g = useRef<THREE.Group>(null);
  const glitch = useRef(0);
  useEffect(() => () => {
    geo.dispose();
    wire.dispose();
  }, [geo, wire]);
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    glitch.current = Math.max(0, glitch.current - dt * 1.5);
    mats.holo.uniforms.uGlitch.value = glitch.current;
    if (g.current) {
      g.current.rotation.y += dt * 0.4;
      g.current.rotation.x = Math.sin(t * 0.3) * 0.3;
      g.current.position.y = 9 + Math.sin(t * 0.8 + position[0]) * 0.4;
      const s = 1 + glitch.current * 0.25;
      g.current.scale.set(s, s * (1 - glitch.current * 0.3), s);
    }
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (isDrag()) return;
    setShape((s) => s + 1);
    glitch.current = 1;
    sound.tone(660 + Math.random() * 300, 0.5, 0.06, 'square');
  };
  return (
    <group position={position}>
      <mesh material={mats.base} position={[0, 0.5, 0]}>
        <cylinderGeometry args={[1.8, 2.2, 1, 24]} />
      </mesh>
      <mesh material={mats.beam} position={[0, 4.5, 0]}>
        <cylinderGeometry args={[3.4, 0.9, 8, 32, 1, true]} />
      </mesh>
      <group ref={g} onClick={click} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
        <mesh geometry={geo} material={mats.holo} />
        <lineSegments geometry={wire} material={mats.line} />
      </group>
      <mesh material={mats.glow} position={[0, 9, 0]} scale={14}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
}

/**
 * Neon Realm: an endless cyber city with lit windows, rooftop signs, flying
 * light trails, glowing energy avenues, sweeping searchlights and holograms.
 */
export function NeonRealm() {
  const q = useQualitySettings();
  const bRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const shapes = useMemo(() => [unitBox, ...towerArchetypes()], []);
  const signRef = useRef<THREE.InstancedMesh>(null);
  const carRef = useRef<THREE.InstancedMesh>(null);
  const beams = useRef<THREE.Group>(null);

  const mats = useMemo(
    () => ({
      building: makeBuildingMaterial({ win: '#ff5fc4', win2: '#5fe8ff', base: '#0a0c1e', rim: '#b07cff', density: 0.38, crown: 1 }),
      grid: makeGridMaterial({ colA: '#ff3fb4', colB: '#38e1ff', scale: 1 / BLOCK, fade: 0.009 }),
      sign: new THREE.MeshBasicMaterial({ toneMapped: false }),
      car: new THREE.MeshBasicMaterial({ toneMapped: false }),
      laneA: makeStreamMaterial('#38e1ff', '#ff3fb4'),
      laneB: makeStreamMaterial('#ff3fb4', '#ffc46b'),
      beam: makeShaftMaterial('#9a7cff', 0.18),
    }),
    [],
  );
  const groundGeo = useMemo(() => new THREE.PlaneGeometry(EXTENT * 3, EXTENT * 3, 1, 1).rotateX(-Math.PI / 2), []);

  const layout = useMemo(() => {
    const rnd = mulberry32(12);
    const buildings: { x: number; z: number; w: number; d: number; h: number }[] = [];
    const n = q.neonBuildings;
    let guard = 0;
    while (buildings.length < n && guard++ < n * 20) {
      const bx = Math.floor((rnd() - 0.5) * (EXTENT * 2) / BLOCK);
      const bz = Math.floor((rnd() - 0.5) * (EXTENT * 2) / BLOCK);
      const cx = bx * BLOCK + BLOCK / 2;
      const cz = bz * BLOCK + BLOCK / 2;
      const dist = Math.hypot(cx, cz);
      if (dist < 34) continue; // central plaza
      if (bx === 0 || bz === 0) continue; // main avenues
      const ox = (rnd() - 0.5) * 6;
      const oz = (rnd() - 0.5) * 6;
      const w = 2.5 + rnd() * 3.5;
      const d = 2.5 + rnd() * 3.5;
      const near = Math.max(0, 1 - dist / 160);
      const h = (4 + Math.pow(rnd(), 2) * 40 * (0.4 + near) + (rnd() < 0.05 ? 30 : 0)) * Math.min(1, 0.35 + (dist - 34) / 60);
      buildings.push({ x: cx + ox, z: cz + oz, w, d, h });
    }
    const signs = buildings.filter((_, i) => i % 3 === 0);
    const cars = Array.from({ length: Math.round(n * 0.6) }, () => {
      const alongX = rnd() < 0.5;
      const lane = (Math.floor((rnd() - 0.5) * 20) * BLOCK) + (rnd() < 0.5 ? -1.5 : 1.5);
      return { alongX, lane, y: 1.5 + Math.pow(rnd(), 1.5) * 34, speed: (14 + rnd() * 26) * (rnd() < 0.5 ? 1 : -1), off: rnd() * EXTENT * 2, hue: rnd() };
    });
    return { buildings, signs, cars };
  }, [q.neonBuildings]);

  useEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const counts = shapes.map(() => 0);
    layout.buildings.forEach((b, i) => {
      const k = i % shapes.length;
      bRefs.current[k]?.setMatrixAt(counts[k]++, m.makeScale(b.w, b.h, b.d).setPosition(b.x, 0, b.z));
    });
    bRefs.current.forEach((mesh, k) => {
      if (!mesh) return;
      mesh.count = counts[k];
      mesh.instanceMatrix.needsUpdate = true;
    });
    layout.signs.forEach((b, i) => {
      signRef.current?.setMatrixAt(i, m.makeScale(b.w * 0.9, 0.35, 0.12).setPosition(b.x, b.h * (0.6 + (i % 3) * 0.1), b.z + b.d / 2 + 0.15));
      signRef.current?.setColorAt(i, c.set(i % 3 === 0 ? '#ff3fb4' : i % 3 === 1 ? '#38e1ff' : '#ffc46b').multiplyScalar(2.6));
    });
    layout.cars.forEach((car, i) => carRef.current?.setColorAt(i, c.setHSL(car.hue < 0.5 ? 0.53 : car.hue < 0.8 ? 0.9 : 0.1, 1, 0.6).multiplyScalar(3)));
    if (signRef.current) {
      signRef.current.instanceMatrix.needsUpdate = true;
      if (signRef.current.instanceColor) signRef.current.instanceColor.needsUpdate = true;
    }
    if (carRef.current?.instanceColor) carRef.current.instanceColor.needsUpdate = true;
  }, [layout, shapes]);

  useEffect(() => {
    applyHome(HOME);
    placeCamera(new THREE.Vector3(0, 14, 24), new THREE.Vector3(0, 8, 0));
    rig.mode = 'path';
    const id = window.setTimeout(() => void orbitTo(HOME, 4.5), 80);
    return () => window.clearTimeout(id);
  }, []);

  const m4 = useMemo(() => new THREE.Matrix4(), []);
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const cars = carRef.current;
    if (cars) {
      layout.cars.forEach((c, i) => {
        const along = ((c.off + t * c.speed) % (EXTENT * 2) + EXTENT * 2) % (EXTENT * 2) - EXTENT;
        if (c.alongX) m4.makeScale(3.2, 0.12, 0.12).setPosition(along, c.y, c.lane);
        else m4.makeScale(0.12, 0.12, 3.2).setPosition(c.lane, c.y, along);
        cars.setMatrixAt(i, m4);
      });
      cars.instanceMatrix.needsUpdate = true;
    }
    if (beams.current) beams.current.children.forEach((b, i) => (b.rotation.z = Math.sin(t * 0.25 + i * 1.7) * 0.5));
    void dt;
  });

  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (isDrag()) return;
    const g = mats.grid.uniforms;
    g.uRipple2.value.copy(g.uRipple.value);
    g.uRipple.value.set(e.point.x, e.point.z, shared.uTime.value, 1.4);
    sound.pulse();
  };

  return (
    <>
      <fogExp2 attach="fog" args={['#0a0418', 0.0085]} />
      <ambientLight intensity={0.6} color="#6a4aaa" />
      <hemisphereLight args={['#ff3fb4', '#0a1a3a', 0.5]} />
      <NebulaSky a={SKY} b={SKY} />
      <Stars count={Math.round(q.stars * 0.5)} />

      <mesh geometry={groundGeo} material={mats.grid} onClick={onGround} />
      {shapes.map((g, k) => (
        <instancedMesh
          key={k}
          ref={(el) => {
            bRefs.current[k] = el;
          }}
          args={[g, mats.building, Math.ceil(layout.buildings.length / shapes.length)]}
          frustumCulled={false}
        />
      ))}
      <instancedMesh ref={signRef} args={[unitBox, mats.sign, layout.signs.length]} frustumCulled={false} />
      <instancedMesh ref={carRef} args={[unitBox, mats.car, layout.cars.length]} frustumCulled={false} />

      {/* glowing energy avenues */}
      <mesh material={mats.laneA} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <planeGeometry args={[EXTENT * 2, 2.2]} />
      </mesh>
      <mesh material={mats.laneB} rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.07, 0]}>
        <planeGeometry args={[EXTENT * 2, 2.2]} />
      </mesh>

      {/* sweeping searchlights */}
      <group ref={beams}>
        {[[-40, -50], [55, -30], [-30, 60], [60, 55]].map(([x, z], i) => (
          <group key={i} position={[x, 0, z]}>
            <mesh material={mats.beam} position={[0, 40, 0]}>
              <cylinderGeometry args={[7, 0.6, 80, 24, 1, true]} />
            </mesh>
          </group>
        ))}
      </group>

      <Hologram position={[0, 0, 0]} color="#38e1ff" startShape={1} />
      <Hologram position={[-13, 0, 7]} color="#ff3fb4" startShape={0} />
      <Hologram position={[12, 0, -8]} color="#ffc46b" startShape={2} />
    </>
  );
}
