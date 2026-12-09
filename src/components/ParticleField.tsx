import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { makeAmbientParticleMaterial } from '../shaders/ParticleShader';
import { mulberry32 } from '../utils/animationHelpers';

interface Props {
  count: number;
  minR?: number;
  maxR?: number;
  height?: number;
  center?: [number, number, number];
  opacity?: () => number;
}

/** Atmospheric particles drifting on curved orbits; all motion runs in the vertex shader. */
export function ParticleField({ count, minR = 8, maxR = 90, height = 40, center = [0, 0, 0], opacity }: Props) {
  const { geo, mat } = useMemo(() => {
    const rnd = mulberry32(count);
    const orbit = new Float32Array(count * 4);
    const rand = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = minR + Math.pow(rnd(), 0.7) * (maxR - minR);
      orbit.set([r, (rnd() - 0.5) * height, rnd() * Math.PI * 2, (0.2 + rnd() * 0.8) * (rnd() < 0.85 ? 1 : -1)], i * 4);
      rand.set([rnd(), rnd(), rnd()], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), maxR + height);
    return { geo, mat: makeAmbientParticleMaterial() };
  }, [count, minR, maxR, height]);

  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
  }, [geo, mat]);

  useFrame(() => {
    if (opacity) mat.uniforms.uAlpha.value = opacity();
  });

  return <points geometry={geo} material={mat} position={center} frustumCulled={false} />;
}
