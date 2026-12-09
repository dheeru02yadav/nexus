import { Bloom, ChromaticAberration, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useQualitySettings } from '../hooks/useQualitySettings';
import { useWorld } from '../hooks/useWorldState';

/** Bloom, subtle chromatic fringing, film grain and vignette, scaled by quality. */
export function Effects() {
  const q = useQualitySettings();
  const bloom = useWorld((s) => s.bloom);
  const reduce = useWorld((s) => s.reduceMotion);
  const offset = useMemo(() => new THREE.Vector2(0.0007, 0.0005), []);
  const chroma = q.chromatic && !reduce;
  return (
    <EffectComposer multisampling={q.level === 'low' ? 0 : 4}>
      <>{bloom && <Bloom mipmapBlur intensity={0.95} luminanceThreshold={0.62} luminanceSmoothing={0.25} radius={0.78} resolutionScale={q.bloomScale} />}</>
      <>{chroma && <ChromaticAberration offset={offset} radialModulation modulationOffset={0.35} />}</>
      <>{q.level === 'low' && <SMAA />}</>
      <Vignette eskil={false} offset={0.22} darkness={0.72} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
