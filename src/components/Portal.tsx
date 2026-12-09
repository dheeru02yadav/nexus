import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { RealmInfo } from '../data/realms';
import { useWorld } from '../hooks/useWorldState';
import { sound } from '../hooks/useSound';
import { makePortalMaterial } from '../shaders/PortalShader';
import { makeGlowMaterial } from '../shaders/EnergyShader';
import { pixelRatio } from '../shaders/ParticleShader';
import { damp } from '../utils/animationHelpers';
import { isDrag } from '../animations/CameraRig';

interface Props {
  realm: RealmInfo;
  position: THREE.Vector3;
  onSelect: (id: RealmInfo['id']) => void;
}

const R = 3.6;

function satelliteGeometry(style: number): THREE.BufferGeometry {
  switch (style) {
    case 0:
      return new THREE.DodecahedronGeometry(0.42, 0);
    case 1:
      return new THREE.BoxGeometry(0.18, 1.1, 0.18);
    case 2:
      return new THREE.SphereGeometry(0.16, 12, 12);
    default:
      return new THREE.TetrahedronGeometry(0.55, 0);
  }
}

/** A gateway to one realm. Each has its own surface shader, ring motion and orbiting satellites. */
export function Portal({ realm, position, onSelect }: Props) {
  const focused = useWorld((s) => s.focused === realm.id);
  const showLabel = useWorld((s) => s.phase === 'explore' && !s.transforming && !s.traveling);
  const [hovered, setHovered] = useState(false);
  const hoverAmt = useRef(0);
  const root = useRef<THREE.Group>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const sats = useRef<THREE.Group>(null);

  const mats = useMemo(() => {
    const surface = makePortalMaterial(realm.colorA, realm.colorB, realm.style);
    const frame = new THREE.MeshStandardMaterial({ color: '#141a2e', metalness: 0.9, roughness: 0.28, emissive: new THREE.Color(realm.colorA), emissiveIntensity: 0.12 });
    const edge = new THREE.MeshBasicMaterial({ color: new THREE.Color(realm.colorA).multiplyScalar(2.4), toneMapped: false });
    const thin = new THREE.MeshBasicMaterial({ color: new THREE.Color(realm.colorB).multiplyScalar(1.8), toneMapped: false, transparent: true, opacity: 0.8 });
    const sat =
      realm.style === 1
        ? new THREE.MeshBasicMaterial({ color: new THREE.Color(realm.colorA).multiplyScalar(2), toneMapped: false })
        : realm.style === 2
          ? new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2), toneMapped: false })
          : new THREE.MeshStandardMaterial({ color: realm.style === 3 ? '#0b0614' : '#2a2238', roughness: 0.6, metalness: 0.4, emissive: new THREE.Color(realm.colorA), emissiveIntensity: realm.style === 3 ? 0.35 : 0.08, flatShading: true });
    const glow = makeGlowMaterial(realm.colorA, 0.55, 2.0);
    return { surface, frame, edge, thin, sat, glow };
  }, [realm]);

  const satGeo = useMemo(() => satelliteGeometry(realm.style), [realm.style]);
  const satData = useMemo(
    () => Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * Math.PI * 2, r: R + 1.3 + Math.random() * 1.2, y: (Math.random() - 0.5) * 1.5, s: 0.6 + Math.random() * 0.8 })),
    [],
  );

  // particles spiralling into the portal
  const inflow = useMemo(() => {
    const n = 260;
    const rand = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) rand.set([Math.random(), Math.random(), Math.random()], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPR: pixelRatio, uCol: { value: new THREE.Color(realm.colorA) }, uSpeed: { value: 1 } },
      vertexShader: /* glsl */ `attribute vec3 aRand; uniform float uTime; uniform float uPR; uniform float uSpeed; varying float vA;
        void main(){
          float t = fract(aRand.x + uTime*0.12*uSpeed*(0.6+aRand.y));
          float r = mix(${(R * 2.3).toFixed(2)}, 0.2, t);
          float ang = aRand.z*6.2831 + t*5.0;
          vec3 p = vec3(cos(ang)*r, sin(ang)*r, (1.0-t)*2.5*(aRand.y-0.3));
          vA = smoothstep(0.0, 0.2, t)*(1.0 - smoothstep(0.8, 1.0, t));
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          gl_PointSize = (1.0+aRand.y*2.0)*uPR*(30.0/-mv.z);
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: /* glsl */ `uniform vec3 uCol; varying float vA; void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=(1.0 - smoothstep(0.0, 1.0,d))*vA; gl_FragColor=vec4(uCol*a*2.5,a);} `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { g, m };
  }, [realm.colorA]);

  // face the hub
  const rotY = Math.atan2(-position.x, -position.z);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const target = hovered || focused ? 1 : 0;
    hoverAmt.current = damp(hoverAmt.current, target, 4, dt);
    const h = hoverAmt.current;
    mats.surface.uniforms.uHover.value = h;
    mats.frame.emissiveIntensity = 0.12 + h * 0.5;
    inflow.m.uniforms.uTime.value = t;
    inflow.m.uniforms.uSpeed.value = 1 + h * 1.5;
    if (root.current) {
      root.current.position.y = Math.sin(t * 0.5 + realm.angle) * 0.25;
      root.current.scale.setScalar(1 + h * 0.06);
    }
    if (ringA.current) {
      ringA.current.rotation.x += dt * (0.25 + h * 0.6);
      ringA.current.rotation.y += dt * 0.11;
    }
    if (ringB.current) {
      ringB.current.rotation.y -= dt * (0.18 + h * 0.5);
      ringB.current.rotation.z += dt * 0.07;
    }
    if (sats.current) {
      sats.current.children.forEach((c, i) => {
        const d = satData[i];
        const a = d.a + t * (0.15 + i * 0.02) * (realm.style === 3 ? 0.4 : 1);
        c.position.set(Math.cos(a) * d.r, Math.sin(a) * d.r * 0.92, d.y + Math.sin(t * 0.7 + i) * 0.3);
        c.rotation.x += dt * 0.4;
        c.rotation.y += dt * 0.3;
      });
    }
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(true);
    document.body.style.cursor = 'pointer';
    sound.hover();
  };
  const out = () => {
    setHovered(false);
    document.body.style.cursor = '';
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (isDrag()) return;
    onSelect(realm.id);
  };

  return (
    <group position={[position.x, position.y, position.z]} rotation={[0, rotY, 0]}>
      <group ref={root}>
        <mesh material={mats.surface} onPointerOver={over} onPointerOut={out} onClick={click}>
          <circleGeometry args={[R, 64]} />
        </mesh>
        <mesh material={mats.frame} onPointerOver={over} onPointerOut={out} onClick={click}>
          <torusGeometry args={[R + 0.25, 0.32, 20, 96]} />
        </mesh>
        <mesh material={mats.edge}>
          <torusGeometry args={[R + 0.02, 0.05, 8, 128]} />
        </mesh>
        <mesh ref={ringA} material={mats.thin}>
          <torusGeometry args={[R + 0.9, 0.025, 6, 128]} />
        </mesh>
        <mesh ref={ringB} material={mats.thin}>
          <torusGeometry args={[R + 1.35, 0.018, 6, 128]} />
        </mesh>
        <points geometry={inflow.g} material={inflow.m} />
        <group ref={sats}>
          {satData.map((d, i) => (
            <mesh key={i} geometry={satGeo} material={mats.sat} scale={d.s} />
          ))}
        </group>
        <mesh material={mats.glow} scale={R * 4.2} position={[0, 0, -0.4]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        {showLabel && (
        <Html position={[0, R + 2.4, 0]} center zIndexRange={[10, 0]} className="portal-label-wrap">
          <button
            className={`portal-label ${hovered || focused ? 'is-active' : ''}`}
            style={{ ['--accent' as string]: realm.colorA }}
            onClick={() => onSelect(realm.id)}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
          >
            <span className="portal-code">{realm.code}</span>
            <span className="portal-name">{realm.name}</span>
          </button>
        </Html>
        )}
      </group>
    </group>
  );
}
