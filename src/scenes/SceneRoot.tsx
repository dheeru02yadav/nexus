import { PerformanceMonitor } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { CameraRig } from '../animations/CameraRig';
import { Effects } from '../components/Effects';
import { WarpStreaks } from '../components/WorldDetails';
import { getState, setState, showToast, useWorld } from '../hooks/useWorldState';
import { shared } from '../shaders/common';
import { pixelRatio } from '../shaders/ParticleShader';
import { finishLoading } from '../utils/initTasks';
import { GravityRealm } from './GravityRealm';
import { IntroScene } from './IntroScene';
import { MainWorld } from './MainWorld';
import { NeonRealm } from './NeonRealm';
import { ParticleRealm } from './ParticleRealm';
import { VoidRealm } from './VoidRealm';

/** Shared time uniform + pixel ratio for point sizes. */
function Clock() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  if (import.meta.env.DEV) (window as unknown as { __scene: unknown }).__scene = scene;
  useFrame((s) => {
    shared.uTime.value = s.clock.elapsedTime;
    pixelRatio.value = gl.getPixelRatio();
  });
  return null;
}

/** Compiles every shader of the first scene on the GPU, then renders a few frames before the loader closes. */
function ShaderWarmup() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const frames = useRef(-1);
  useEffect(() => {
    let alive = true;
    const run = async () => {
      // give React one frame to mount the scene graph
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      try {
        await gl.compileAsync(scene, camera);
      } catch {
        gl.compile(scene, camera);
      }
      if (alive) frames.current = 0;
    };
    run();
    return () => {
      alive = false;
    };
  }, [gl, scene, camera]);
  useFrame(() => {
    if (frames.current < 0) return;
    frames.current++;
    if (frames.current === 4) finishLoading();
  });
  return null;
}

/** Steps the quality down once if the frame rate stays low (only in automatic mode). */
function AdaptiveQuality() {
  return (
    <PerformanceMonitor
      bounds={() => [38, 120]}
      flipflops={2}
      onDecline={() => {
        const s = getState();
        if (!s.autoQuality || s.phase !== 'explore') return;
        if (s.quality === 'high') {
          setState({ quality: 'medium' });
          showToast('Quality adjusted to Medium for smoother motion');
        } else if (s.quality === 'medium') {
          setState({ quality: 'low' });
          showToast('Quality adjusted to Low for smoother motion');
        }
      }}
    />
  );
}

export function SceneRoot() {
  const phase = useWorld((s) => s.phase);
  const scene = useWorld((s) => s.scene);
  const ready = useWorld((s) => s.assetsReady);

  let content = null;
  if (phase === 'loading' || phase === 'title') content = ready ? <MainWorld key="title" arrival="return" /> : null;
  else if (phase === 'intro') content = <IntroScene />;
  else if (scene === 'main') content = <MainWorld key="main" arrival="intro" />;
  else if (scene === 'gravity') content = <GravityRealm />;
  else if (scene === 'neon') content = <NeonRealm />;
  else if (scene === 'particle') content = <ParticleRealm />;
  else if (scene === 'void') content = <VoidRealm />;

  return (
    <>
      <Clock />
      <CameraRig />
      <AdaptiveQuality />
      {content}
      <WarpStreaks />
      {phase === 'loading' && ready && <ShaderWarmup />}
      <Effects />
    </>
  );
}
