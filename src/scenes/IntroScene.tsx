import gsap from 'gsap';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { EnergyCore } from '../components/EnergyCore';
import { ParticleField } from '../components/ParticleField';
import { NebulaSky, Stars } from '../components/WorldEnvironment';
import { WorldAtmosphere } from '../components/WorldEnvironment';
import { fx, setState } from '../hooks/useWorldState';
import { sound } from '../hooks/useSound';
import { makeFresnelMaterial, makeWaveMaterial } from '../shaders/EnergyShader';
import { makePortalMaterial } from '../shaders/PortalShader';
import { placeCamera, rig } from '../animations/CameraRig';
import { killCameraTweens } from '../animations/CameraAnimations';

const SKY_A: [string, string, string] = ['#010207', '#0b1236', '#2a1f60'];

let introTl: gsap.core.Timeline | null = null;

function finishIntro() {
  introTl?.kill();
  introTl = null;
  killCameraTweens();
  gsap.to('#flash', {
    opacity: 1,
    duration: 0.35,
    ease: 'power2.in',
    onComplete: () => {
      fx.warp = 0;
      setState({ phase: 'explore', scene: 'main' });
      gsap.to('#flash', { opacity: 0, duration: 1.6, delay: 0.15, ease: 'power2.out' });
      window.setTimeout(() => {
        if (!localStorage.getItem('nexus-tutorial-seen')) setState({ tutorialOpen: true });
      }, 2600);
    },
  });
}

export function skipIntro() {
  sound.whoosh();
  finishIntro();
}

/**
 * The opening: darkness → particles → a distant core ignites → rings form →
 * camera drifts closer → the core gathers itself (anticipation) and releases
 * a shock-wave → a giant portal irises open → the camera dives through.
 */
export function IntroScene() {
  const portalMat = useMemo(() => {
    const m = makePortalMaterial('#38e1ff', '#8a5cff', 0);
    m.uniforms.uOpen.value = 0;
    m.transparent = true;
    return m;
  }, []);
  const rimMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fe9ff').multiplyScalar(3), toneMapped: false, transparent: true, opacity: 0 }), []);
  const waveMat = useMemo(() => makeWaveMaterial('#7fe9ff'), []);
  const waveShell = useMemo(() => makeFresnelMaterial('#9fefff', 2, 1), []);
  const shellRef = useRef<THREE.Mesh>(null);
  const portalGroup = useRef<THREE.Group>(null);

  useEffect(() => {
    // reset all intro values
    Object.assign(fx, { introParticles: 0, introCore: 0, introGlow: 0, introWave: 0, introPortal: 0, warp: 0, morph: 0 });
    fx.introRings = [0, 0, 0];
    placeCamera(new THREE.Vector3(0, 6, 95), new THREE.Vector3(0, 0, 0));
    rig.mode = 'path';
    rig.smooth = 2.2;
    rig.userInput = false;
    rig.fov = 42;

    const tl = gsap.timeline({ onComplete: finishIntro });
    introTl = tl;
    // 1–2: darkness, particles awaken
    tl.to(fx, { introParticles: 1, duration: 3.2, ease: 'sine.inOut' }, 0.4);
    // 3–4: distant core appears and ignites
    tl.to(fx, { introCore: 1, duration: 3.2, ease: 'power2.out' }, 1.8);
    tl.to(fx, { introGlow: 0.35, duration: 2, ease: 'sine.inOut' }, 2.6);
    tl.call(() => sound.tone(110, 5, 0.12, 'sine', true), [], 1.8);
    // 5: rings form one by one
    [0, 1, 2].forEach((i) => {
      tl.to(fx.introRings, { [i]: 1, duration: 1.8, ease: 'power3.out' }, 4.2 + i * 0.55);
      tl.call(() => sound.tone([523.3, 659.3, 784][i], 2.5, 0.04), [], 4.2 + i * 0.55);
    });
    // 6: slow approach
    tl.to(rig.pathPos, { x: 4, y: 3, z: 26, duration: 7.5, ease: 'power2.inOut' }, 1.2);
    // 7: anticipation — the core pulls inward, then releases a wave
    tl.to(fx, { introGlow: -0.25, duration: 0.9, ease: 'power2.in' }, 8.0);
    tl.call(() => sound.boom(), [], 8.9);
    tl.to(fx, { introGlow: 1.4, duration: 0.35, ease: 'power3.out' }, 8.9);
    tl.fromTo(fx, { introWave: 0.01 }, { introWave: 1, duration: 3.0, ease: 'power2.out', immediateRender: false }, 8.9);
    tl.to(fx, { introGlow: 0.6, duration: 2.2, ease: 'sine.out' }, 9.3);
    // 8: the portal opens in front of the core
    tl.call(() => sound.portal(), [], 9.6);
    tl.to(fx, { introPortal: 1, duration: 2.2, ease: 'expo.out' }, 9.7);
    tl.to(rig.pathPos, { x: 0, y: 1, z: 20, duration: 2.0, ease: 'sine.inOut' }, 9.4);
    // 9: travel through the portal
    tl.call(() => sound.whoosh(), [], 11.6);
    tl.to(fx, { warp: 1, duration: 1.6, ease: 'power2.in' }, 11.6);
    tl.to(rig.pathPos, { x: 0, y: 0, z: 5.5, duration: 1.9, ease: 'power3.in' }, 11.7);
    tl.to(rig, { smooth: 6, duration: 1 }, 11.6);
    tl.to({}, { duration: 0.01 }, 13.6);

    return () => {
      tl.kill();
      rig.userInput = true;
      rig.fov = 50;
      rig.smooth = 2.4;
    };
  }, []);

  useFrame(() => {
    const w = fx.introWave;
    const a = w > 0 ? Math.pow(1 - w, 1.5) : 0;
    waveMat.uniforms.uR.value = w * 90;
    waveMat.uniforms.uAlpha.value = a;
    waveShell.uniforms.uIntensity.value = a * 1.5;
    if (shellRef.current) {
      shellRef.current.scale.setScalar(Math.max(0.01, w * 60));
      shellRef.current.visible = a > 0.01;
    }
    const p = fx.introPortal;
    portalMat.uniforms.uOpen.value = p;
    rimMat.opacity = Math.min(1, p * 3);
    if (portalGroup.current) {
      portalGroup.current.visible = p > 0.001;
      portalGroup.current.scale.setScalar(0.3 + p * 0.7);
      portalGroup.current.rotation.z += 0.01;
    }
  });

  return (
    <>
      <WorldAtmosphere />
      <NebulaSky a={SKY_A} b={SKY_A} intensity={() => fx.introParticles * 0.9} />
      <Stars count={2500} alpha={() => fx.introParticles} />
      <ParticleField count={2500} minR={6} maxR={70} height={30} opacity={() => fx.introParticles} />
      <EnergyCore mode="intro" />
      <mesh material={waveMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -4, 0]}>
        <planeGeometry args={[260, 260]} />
      </mesh>
      <mesh ref={shellRef} material={waveShell}>
        <sphereGeometry args={[1, 48, 32]} />
      </mesh>
      <group ref={portalGroup} position={[0, 0, 9]} visible={false}>
        <mesh material={portalMat}>
          <circleGeometry args={[7, 96]} />
        </mesh>
        <mesh material={rimMat}>
          <torusGeometry args={[7, 0.09, 12, 160]} />
        </mesh>
      </group>
    </>
  );
}
