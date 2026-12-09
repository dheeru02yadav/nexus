import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NebulaSky, Stars } from '../components/WorldEnvironment';
import { ParticleField } from '../components/ParticleField';
import { applyHome, placeCamera, isDrag, rig, type OrbitHome } from '../animations/CameraRig';
import { orbitTo } from '../animations/CameraAnimations';
import { useQualitySettings } from '../hooks/useQualitySettings';
import { getState, useWorld } from '../hooks/useWorldState';
import { sound } from '../hooks/useSound';
import { NOISE_GLSL, shared } from '../shaders/common';
import { makeFresnelMaterial, makeGlowMaterial } from '../shaders/EnergyShader';
import { makeGridMaterial } from '../shaders/WorldShaders';
import { damp, mulberry32 } from '../utils/animationHelpers';

const HOME: OrbitHome = { target: [0, 0, 0], theta: 0.4, phi: 1.2, radius: 62, minR: 18, maxR: 120, minPhi: 0.3, maxPhi: 1.5, autoRotate: 0.03 };
const SKY: [string, string, string] = ['#04020c', '#1c0f3e', '#5a2a6e'];

interface Rock {
  r: number;
  incl: number;
  node: number;
  phase: number;
  speed: number;
  size: number;
  spin: THREE.Vector3;
  off: THREE.Vector3; // displacement from the orbit, springs back
  vel: THREE.Vector3;
  timeAcc: number;
}

/**
 * Gravity Realm: a collapsed star with an accretion disc bends a field of
 * orbiting rock. A deformed space-time grid shows the well; clicks send
 * gravity pulses or fling individual rocks, and the laws of gravity can be
 * switched (normal / zero-g / inverted).
 */
export function GravityRealm() {
  const q = useQualitySettings();
  const mode = useWorld((s) => s.gravityMode);
  const rocksRef = useRef<THREE.InstancedMesh>(null);
  const disc = useRef<THREE.Mesh>(null);
  const modeAmt = useRef({ zero: 0, inv: 0 });
  const pulse = useRef(0);

  const rocks = useMemo<Rock[]>(() => {
    const rnd = mulberry32(5);
    return Array.from({ length: q.gravityRocks }, () => {
      const r = 9 + Math.pow(rnd(), 0.8) * 34;
      return {
        r,
        incl: (rnd() - 0.5) * 0.5 + (rnd() < 0.15 ? (rnd() - 0.5) * 1.6 : 0),
        node: rnd() * Math.PI * 2,
        phase: rnd() * Math.PI * 2,
        speed: 3.2 / Math.pow(r, 1.5) * 6,
        size: 0.18 + Math.pow(rnd(), 2.5) * 1.5,
        spin: new THREE.Vector3(rnd(), rnd(), rnd()).multiplyScalar(0.8),
        off: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        timeAcc: 0,
      };
    });
  }, [q.gravityRocks]);

  const mats = useMemo(() => {
    const rock = new THREE.MeshStandardMaterial({ color: '#3a3150', roughness: 0.8, metalness: 0.15, flatShading: true, emissive: '#2a1050', emissiveIntensity: 0.25 });
    const grid = makeGridMaterial({ colA: '#6a3cff', colB: '#ffb347', scale: 0.3, fade: 0.018, well: 16 });
    const horizon = new THREE.MeshBasicMaterial({ color: '#000000' });
    const halo = makeFresnelMaterial('#ffb347', 1.8, 2.2);
    const glow = makeGlowMaterial('#ff9a3c', 1.0, 2.0);
    const lens = makeFresnelMaterial('#8a5cff', 4, 0.8);
    const accretion = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPulse: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: /* glsl */ `
        ${NOISE_GLSL}
        uniform float uTime; uniform float uPulse; varying vec2 vP;
        void main(){
          float r = length(vP); float a = atan(vP.y, vP.x);
          float t = (r - 3.2) / 9.0;
          if (t < 0.0 || t > 1.0) discard;
          float sw = a + 2.5/(r*0.3) + uTime*0.6;
          float n = fbm3(vec3(cos(sw)*r*0.4, sin(sw)*r*0.4, uTime*0.15));
          float streak = smoothstep(-0.2, 0.6, n);
          vec3 hot = vec3(1.4, 0.95, 0.6); vec3 warm = vec3(1.0, 0.45, 0.15); vec3 cool = vec3(0.45, 0.25, 1.0);
          vec3 col = mix(hot, warm, smoothstep(0.0, 0.35, t));
          col = mix(col, cool, smoothstep(0.45, 1.0, t));
          float alpha = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.55, 1.0, t)) * (0.35 + streak*0.9);
          gl_FragColor = vec4(col * alpha * (1.6 + uPulse*2.0), alpha);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    return { rock, grid, horizon, halo, glow, lens, accretion };
  }, []);

  const rockGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);
  const groundGeo = useMemo(() => new THREE.PlaneGeometry(260, 260, 160, 160).rotateX(-Math.PI / 2), []);

  useEffect(() => {
    applyHome(HOME);
    placeCamera(new THREE.Vector3(0, 6, 20), new THREE.Vector3(0, 0, 0));
    rig.mode = 'path';
    const id = window.setTimeout(() => void orbitTo(HOME, 4.5), 80);
    return () => window.clearTimeout(id);
  }, []);

  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const qt = useMemo(() => new THREE.Quaternion(), []);
  const eu = useMemo(() => new THREE.Euler(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const scl = useMemo(() => new THREE.Vector3(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  /** World position of rock i on its orbit (without displacement). */
  const orbitPos = (k: Rock, t: number, out: THREE.Vector3) => {
    const z = modeAmt.current.zero;
    const inv = modeAmt.current.inv;
    const ang = k.phase + k.timeAcc;
    const r = k.r * (1 + inv * 0.65) * (1 + z * 0.1);
    out.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    out.applyAxisAngle(new THREE.Vector3(1, 0, 0), k.incl * (1 + z * 1.5));
    out.applyAxisAngle(new THREE.Vector3(0, 1, 0), k.node);
    // zero-g: rocks drift lazily instead of orbiting in a plane
    out.y += z * Math.sin(t * 0.3 + k.phase * 3) * 6 + inv * Math.sin(k.phase * 5) * 8;
    return out;
  };

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    const ma = modeAmt.current;
    ma.zero = damp(ma.zero, mode === 'zero' ? 1 : 0, 1.2, dt);
    ma.inv = damp(ma.inv, mode === 'inverted' ? 1 : 0, 1.2, dt);
    pulse.current = damp(pulse.current, 0, 1.5, dt);
    mats.accretion.uniforms.uPulse.value = pulse.current;
    mats.grid.uniforms.uWellPulse.value = pulse.current;
    mats.grid.uniforms.uWell.value = 16 * (1 - ma.zero * 0.85) * (1 - ma.inv * 1.6);
    if (disc.current) disc.current.rotation.z += dt * 0.05;
    const mesh = rocksRef.current;
    if (!mesh) return;
    const speedMul = (1 - ma.zero * 0.85) * (1 - ma.inv * 0.4);
    for (let i = 0; i < rocks.length; i++) {
      const k = rocks[i];
      k.timeAcc += dt * k.speed * speedMul;
      // damped spring back to the orbit
      k.vel.addScaledVector(k.off, -1.6 * dt);
      k.vel.multiplyScalar(Math.exp(-0.9 * dt));
      k.off.addScaledVector(k.vel, dt);
      orbitPos(k, t, pos).add(k.off);
      eu.set(t * k.spin.x, t * k.spin.y, t * k.spin.z);
      qt.setFromEuler(eu);
      mesh.setMatrixAt(i, m4.compose(pos, qt, scl.setScalar(k.size)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  // fling a rock
  const onRock = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (isDrag() || e.instanceId === undefined) return;
    const k = rocks[e.instanceId];
    tmp.copy(e.ray.direction).multiplyScalar(26).add(new THREE.Vector3(0, 10, 0));
    k.vel.add(tmp);
    sound.tone(220 + Math.random() * 200, 0.6, 0.08, 'triangle');
  };

  // gravity pulse from a point on the grid
  const onGrid = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (isDrag()) return;
    firePulse(e.point);
  };
  function firePulse(p: THREE.Vector3) {
    const g = mats.grid.uniforms;
    g.uRipple2.value.copy(g.uRipple.value);
    g.uRipple.value.set(p.x, p.z, shared.uTime.value, 1);
    pulse.current = 1;
    const t = shared.uTime.value;
    for (const k of rocks) {
      orbitPos(k, t, pos);
      tmp.copy(pos).sub(p);
      const d = tmp.length();
      const f = 70 * Math.exp(-d * 0.06);
      k.vel.addScaledVector(tmp.normalize(), f).add(new THREE.Vector3(0, f * 0.25, 0));
    }
    sound.pulse();
  }

  // a click in empty space pulses from the point where the ray passes closest to the star
  const onSky = (e: ThreeEvent<MouseEvent>) => {
    if (isDrag()) return;
    const o = e.ray.origin;
    const d = e.ray.direction;
    const along = Math.max(5, -o.dot(d));
    const p = o.clone().addScaledVector(d, along);
    firePulse(p);
  };

  useEffect(() => {
    if (getState().soundOn) sound.tone(mode === 'inverted' ? 330 : mode === 'zero' ? 440 : 220, 1.2, 0.06);
  }, [mode]);

  return (
    <>
      <fogExp2 attach="fog" args={['#07040f', 0.008]} />
      <ambientLight intensity={0.5} color="#5a4a9a" />
      <pointLight position={[0, 0, 0]} intensity={1600} distance={120} decay={1.7} color="#ffb070" />
      <directionalLight position={[30, 40, 20]} intensity={0.7} color="#a0b0ff" />
      <NebulaSky a={SKY} b={SKY} />
      <Stars count={q.stars} />

      {/* the collapsed star */}
      <mesh material={mats.horizon}>
        <sphereGeometry args={[2.9, 48, 48]} />
      </mesh>
      <mesh material={mats.halo} scale={1.08}>
        <sphereGeometry args={[2.9, 48, 48]} />
      </mesh>
      <mesh material={mats.glow} scale={34}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh ref={disc} material={mats.accretion} rotation={[-Math.PI / 2 + 0.22, 0, 0]}>
        <ringGeometry args={[3.2, 12.2, 160, 1]} />
      </mesh>
      {/* gravitational lens: refracts what is behind it */}
      <mesh scale={6.5}>
        <sphereGeometry args={[1, 64, 64]} />
        <primitive object={mats.lens} attach="material" />
      </mesh>

      <instancedMesh
        ref={rocksRef}
        args={[rockGeo, mats.rock, rocks.length]}
        onClick={onRock}
        onPointerOver={() => (document.body.style.cursor = 'pointer')}
        onPointerOut={() => (document.body.style.cursor = '')}
        frustumCulled={false}
      />
      {/* invisible shell so clicks in empty space send a pulse too */}
      <mesh onClick={onSky} visible={true}>
        <sphereGeometry args={[150, 16, 12]} />
        <meshBasicMaterial side={THREE.BackSide} colorWrite={false} depthWrite={false} />
      </mesh>

      <mesh geometry={groundGeo} material={mats.grid} position={[0, -14, 0]} onClick={onGrid} />
      <ParticleField count={Math.round(q.ambientParticles * 0.5)} minR={6} maxR={60} height={30} />
    </>
  );
}
