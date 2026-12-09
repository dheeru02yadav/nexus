import gsap from 'gsap';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { NebulaSky, Stars } from '../components/WorldEnvironment';
import { ParticleField } from '../components/ParticleField';
import { applyHome, placeCamera, isDrag, rig, type OrbitHome } from '../animations/CameraRig';
import { orbitTo } from '../animations/CameraAnimations';
import { useQualitySettings } from '../hooks/useQualitySettings';
import { fx, getState, setState, useWorld } from '../hooks/useWorldState';
import { sound } from '../hooks/useSound';
import { NOISE_GLSL, shared } from '../shaders/common';
import { makeFresnelMaterial, makeGlowMaterial, makeShaftMaterial } from '../shaders/EnergyShader';
import { damp, mulberry32 } from '../utils/animationHelpers';

const HOME: OrbitHome = { target: [0, 8, 0], theta: 2.4, phi: 1.28, radius: 64, minR: 18, maxR: 120, minPhi: 0.35, maxPhi: 1.5, autoRotate: 0.015 };
const SKY: [string, string, string] = ['#010004', '#0c0418', '#1e0a30'];

/**
 * Void Realm: giant obsidian monoliths drift in dense fog above ground split by
 * glowing cracks. A dormant energy source sits in a ring of distorted space;
 * the cursor carries a light and a click wakes the source.
 */
export function VoidRealm() {
  const q = useQualitySettings();
  const awake = useWorld((s) => s.voidAwake);
  const camera = useThree((s) => s.camera);
  const awakeAmt = useRef(0);
  const cursorLight = useRef<THREE.PointLight>(null);
  const monoRef = useRef<THREE.Group>(null);
  const source = useRef<THREE.Group>(null);
  const distort = useRef<THREE.Mesh>(null);
  const fog = useMemo(() => new THREE.FogExp2('#06020c', 0.016), []);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, fog]);

  const mats = useMemo(() => {
    const ground = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uAwake: { value: 0 }, uLight: { value: new THREE.Vector3() }, uPulse: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `
        ${NOISE_GLSL}
        uniform float uTime; uniform float uAwake; uniform vec3 uLight; uniform float uPulse; varying vec3 vW;
        void main(){
          vec2 p = vW.xz;
          float n1 = abs(snoise(vec3(p*0.045, 1.0)));
          float n2 = abs(snoise(vec3(p*0.11, 7.0)));
          float crack = (1.0 - smoothstep(0.0, 0.045, n1)) + (1.0 - smoothstep(0.0, 0.03, n2))*0.55;
          float d = length(p);
          float flow = 0.55 + 0.45*sin(d*0.25 - uTime*(1.2 + uAwake*2.5));
          float near = exp(-d*0.018);
          vec3 cc = mix(vec3(0.55,0.25,1.0), vec3(0.3,0.9,1.0), smoothstep(0.4, 1.0, uAwake)*smoothstep(-0.5,0.5,sin(d*0.1 - uTime)));
          vec3 col = cc * crack * flow * (0.35 + near*1.4) * (0.6 + uAwake*2.2);
          // pulse ring when the source wakes
          col += cc * exp(-((d - uPulse*140.0)/4.0)*((d - uPulse*140.0)/4.0)) * (1.0 - uPulse) * 2.0;
          // ground lit by the cursor light
          float l = exp(-pow(length(p - uLight.xz)/10.0, 2.0));
          vec3 rock = vec3(0.03, 0.025, 0.05) * (0.6 + 0.4*snoise(vec3(p*0.3, 2.0)));
          col += rock + vec3(0.45,0.35,0.8)*l*0.25;
          float fogF = 1.0 - exp(-0.0004*dot(vW - cameraPosition, vW - cameraPosition));
          col = mix(col, vec3(0.024,0.008,0.047), clamp(fogF,0.0,1.0));
          col = mix(col, vec3(0.012,0.004,0.024), smoothstep(110.0, 260.0, length(p)));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const mono = new THREE.MeshStandardMaterial({ color: '#0a0812', roughness: 0.25, metalness: 0.85, emissive: '#2a0a4a', emissiveIntensity: 0.15 });
    const rune = new THREE.MeshBasicMaterial({ color: new THREE.Color('#b06bff').multiplyScalar(2.2), toneMapped: false });
    const core = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0c8ff').multiplyScalar(2), toneMapped: false });
    const shell = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uAwake: { value: 0 } },
      vertexShader: /* glsl */ `
        ${NOISE_GLSL}
        uniform float uTime; uniform float uAwake; varying vec3 vN; varying vec3 vView; varying float vF;
        void main(){
          float f = fbm3(normal*2.0 + vec3(0.0, uTime*0.4, 0.0));
          vF = f;
          vec3 p = position + normal * f * (0.6 + uAwake*1.2);
          vec4 mv = modelViewMatrix*vec4(p,1.0); vView = -mv.xyz; vN = normalize(normalMatrix*normal);
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAwake; varying vec3 vN; varying vec3 vView; varying float vF;
        void main(){
          float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vView))), 0.0), 2.0);
          vec3 c = mix(vec3(0.5,0.2,1.0), vec3(0.4,0.95,1.0), uAwake) * (fres*2.0 + smoothstep(0.1,0.5,vF)*1.2) * (0.6 + uAwake*1.6);
          gl_FragColor = vec4(c, fres);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const darkSphere = new THREE.MeshBasicMaterial({ color: '#000000' });
    const ripple = makeFresnelMaterial('#7a3cff', 6, 0.9, false);
    const glow = makeGlowMaterial('#9a5cff', 0.8, 2.2);
    const beam = makeShaftMaterial('#b06bff', 0.4);
    const shard = new THREE.MeshStandardMaterial({ color: '#120a1e', roughness: 0.3, metalness: 0.8, emissive: '#4a1a8a', emissiveIntensity: 0.3, flatShading: true });
    return { ground, mono, rune, core, shell, darkSphere, ripple, glow, beam, shard };
  }, []);

  const groundGeo = useMemo(() => new THREE.PlaneGeometry(600, 600, 1, 1).rotateX(-Math.PI / 2), []);

  const monoliths = useMemo(() => {
    const rnd = mulberry32(66);
    return Array.from({ length: 13 }, (_, i) => {
      const a = (i / 13) * Math.PI * 2 + rnd() * 0.3;
      const r = 32 + rnd() * 34;
      return { x: Math.sin(a) * r, z: Math.cos(a) * r, y: 6 + rnd() * 14, h: 14 + rnd() * 22, w: 2.5 + rnd() * 3, tilt: (rnd() - 0.5) * 0.35, rot: rnd() * Math.PI, phase: rnd() * 10, speed: 0.08 + rnd() * 0.12 };
    });
  }, []);

  const arcs = useMemo(() => {
    const rnd = mulberry32(8);
    return Array.from({ length: 5 }, (_, i) => ({ r: 14 + i * 6, arc: Math.PI * (0.6 + rnd() * 0.9), rot: new THREE.Euler(rnd() * 1.2 - 0.6, rnd() * Math.PI * 2, rnd() * 0.6 - 0.3), speed: (rnd() - 0.5) * 0.06 }));
  }, []);

  useEffect(() => {
    applyHome(HOME);
    placeCamera(new THREE.Vector3(10, 9, 30), new THREE.Vector3(0, 8, 0));
    rig.mode = 'path';
    const id = window.setTimeout(() => void orbitTo(HOME, 5), 80);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (awake) {
      gsap.fromTo(mats.ground.uniforms.uPulse, { value: 0 }, { value: 1, duration: 4, ease: 'power1.out' });
      sound.boom();
    }
  }, [awake, mats]);

  const ray = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -1), []);
  const hit = useMemo(() => new THREE.Vector3(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = state.clock.elapsedTime;
    awakeAmt.current = damp(awakeAmt.current, awake ? 1 : 0, 0.8, dt);
    const a = awakeAmt.current;
    mats.ground.uniforms.uAwake.value = a;
    mats.shell.uniforms.uAwake.value = a;
    mats.glow.uniforms.uIntensity.value = 0.6 + a * 1.4 + Math.sin(t * 1.4) * 0.1;
    mats.beam.uniforms.uIntensity.value = 0.15 + a * 0.6;
    mats.rune.color.set(a > 0.5 ? '#5fe8ff' : '#b06bff').multiplyScalar(1.5 + a * 2 + Math.sin(t * 2) * 0.3);
    mats.mono.emissiveIntensity = 0.12 + a * 0.3;

    // cursor-carried light
    ndc.set(fx.pointer.x, fx.pointer.y);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(plane, hit) && cursorLight.current) {
      hit.clampLength(0, 90);
      cursorLight.current.position.lerp(hit.setY(5), 1 - Math.exp(-6 * dt));
      mats.ground.uniforms.uLight.value.copy(cursorLight.current.position);
    }

    if (monoRef.current) {
      monoRef.current.children.forEach((m, i) => {
        const d = monoliths[i];
        m.position.y = d.y + Math.sin(t * d.speed + d.phase) * 2 + a * 6 * (0.5 + (i % 3) * 0.25);
        m.rotation.y = d.rot + t * 0.01 * (i % 2 ? 1 : -1);
      });
    }
    if (source.current) {
      source.current.position.y = 10 + Math.sin(t * 0.5) * 0.6 + a * 2;
      source.current.rotation.y += dt * (0.1 + a * 0.6);
    }
    if (distort.current) {
      const s = 7 + Math.sin(t * 0.7) * 0.4 + a * 3;
      distort.current.scale.setScalar(s);
    }
  });

  const onSource = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (isDrag()) return;
    setState({ voidAwake: !getState().voidAwake });
  };

  return (
    <>
      <ambientLight intensity={0.25} color="#3a2a6a" />
      <pointLight ref={cursorLight} intensity={500} distance={45} decay={1.6} color="#c8b0ff" position={[0, 5, 10]} />
      <pointLight position={[0, 10, 0]} intensity={awake ? 2200 : 700} distance={120} decay={1.6} color={awake ? '#5fe8ff' : '#9a5cff'} />
      <NebulaSky a={SKY} b={SKY} intensity={0.8} />
      <Stars count={Math.round(q.stars * 0.4)} alpha={() => 0.5} />

      <mesh geometry={groundGeo} material={mats.ground} />

      <group ref={monoRef}>
        {monoliths.map((m, i) => (
          <group key={i} position={[m.x, m.y, m.z]} rotation={[m.tilt, m.rot, m.tilt * 0.5]}>
            <mesh material={mats.mono}>
              <boxGeometry args={[m.w, m.h, m.w * 0.45]} />
            </mesh>
            <mesh material={mats.rune} position={[0, 0, m.w * 0.23]}>
              <boxGeometry args={[0.12, m.h * 0.7, 0.02]} />
            </mesh>
            <mesh material={mats.rune} position={[0, m.h * 0.2, m.w * 0.23]}>
              <boxGeometry args={[m.w * 0.5, 0.1, 0.02]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* broken ring structures */}
      {arcs.map((r, i) => (
        <ArcRing key={i} {...r} material={mats.shard} />
      ))}

      {/* the energy source */}
      <group ref={source} position={[0, 10, 0]}>
        <group onClick={onSource} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
          <mesh material={mats.darkSphere}>
            <sphereGeometry args={[2.4, 48, 48]} />
          </mesh>
          <mesh material={mats.shell}>
            <icosahedronGeometry args={[2.8, 20]} />
          </mesh>
        </group>
        <mesh material={mats.core} scale={0.5}>
          <octahedronGeometry args={[1, 0]} />
        </mesh>
        <mesh material={mats.glow} scale={26}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      </group>
      {/* distorted space around the source */}
      <mesh ref={distort} material={mats.ripple} position={[0, 10, 0]}>
        <sphereGeometry args={[1, 48, 48]} />
      </mesh>
      <mesh material={mats.beam} position={[0, 60, 0]} rotation={[Math.PI, 0, 0]}>
        <cylinderGeometry args={[6, 0.8, 100, 24, 1, true]} />
      </mesh>

      <ParticleField count={Math.round(q.ambientParticles * 0.4)} minR={4} maxR={80} height={40} center={[0, 12, 0]} />
    </>
  );
}

function ArcRing({ r, arc, rot, speed, material }: { r: number; arc: number; rot: THREE.Euler; speed: number; material: THREE.Material }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.z += dt * speed;
  });
  return (
    <group position={[0, 10, 0]} rotation={rot}>
      <mesh ref={ref} material={material}>
        <torusGeometry args={[r, 0.35, 6, 64, arc]} />
      </mesh>
    </group>
  );
}
