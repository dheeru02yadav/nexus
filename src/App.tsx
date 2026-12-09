import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { HUD } from './components/HUD';
import { LoadingScreen, TitleScreen } from './components/LoadingScreen';
import { useQualitySettings } from './hooks/useQualitySettings';
import { SceneRoot } from './scenes/SceneRoot';

export default function App() {
  const q = useQualitySettings();
  return (
    <div className="app">
      <Canvas
        dpr={q.dpr}
        camera={{ fov: 50, near: 0.5, far: 2500, position: [0, 20, 90] }}
        gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.NoToneMapping, stencil: false }}
        onCreated={({ gl }) => gl.setClearColor('#03050f')}
      >
        <SceneRoot />
      </Canvas>
      <div id="flash" className="flash" />
      <div id="fade" className="fade" />
      <TitleScreen />
      <HUD />
      <LoadingScreen />
    </div>
  );
}
