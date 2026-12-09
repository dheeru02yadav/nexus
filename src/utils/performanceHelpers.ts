import type { Quality } from '../hooks/useWorldState';

export const isTouchDevice = () =>
  typeof window !== 'undefined' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0);

export const isSmallScreen = () => typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;

/** Reads the real GPU name when the browser exposes it. */
export function gpuName(): string {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return 'none';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return 'unknown';
  }
}

/**
 * Picks a starting quality from what the device tells us. The adaptive
 * performance monitor can still step down later if the frame rate drops.
 */
export function detectQuality(): { quality: Quality; reason: string } {
  const gpu = gpuName().toLowerCase();
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const mobile = isTouchDevice() && isSmallScreen();

  if (gpu === 'none') return { quality: 'low', reason: 'WebGL limited' };
  if (/swiftshader|llvmpipe|software/.test(gpu)) return { quality: 'low', reason: 'software renderer' };
  if (mobile) {
    if (/apple gpu|adreno \(tm\) (7|8)\d\d|mali-g7\d|mali-g6[1-9]/.test(gpu) && mem >= 4) return { quality: 'medium', reason: 'modern phone GPU' };
    return { quality: 'low', reason: 'mobile device' };
  }
  const discrete = /nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m[1-9]|arc a/.test(gpu);
  if (discrete && cores >= 6) return { quality: 'high', reason: 'dedicated GPU' };
  if (cores <= 2 || mem <= 2) return { quality: 'low', reason: 'limited CPU/memory' };
  return { quality: 'medium', reason: 'integrated GPU' };
}

export interface QualityPreset {
  dpr: [number, number];
  islandDetail: number;
  hubDetail: number;
  stars: number;
  ambientParticles: number;
  debris: number;
  clouds: number;
  cityParticles: number;
  realmParticles: number;
  gravityRocks: number;
  neonBuildings: number;
  transmission: boolean;
  chromatic: boolean;
  noise: boolean;
  bloomScale: number;
}

export const QUALITY_PRESETS: Record<Quality, QualityPreset> = {
  low: {
    dpr: [0.75, 1],
    islandDetail: 12,
    hubDetail: 22,
    stars: 1500,
    ambientParticles: 1200,
    debris: 70,
    clouds: 26,
    cityParticles: 9000,
    realmParticles: 45000,
    gravityRocks: 120,
    neonBuildings: 160,
    transmission: false,
    chromatic: false,
    noise: false,
    bloomScale: 0.5,
  },
  medium: {
    dpr: [1, 1.5],
    islandDetail: 18,
    hubDetail: 32,
    stars: 3500,
    ambientParticles: 3500,
    debris: 160,
    clouds: 46,
    cityParticles: 22000,
    realmParticles: 120000,
    gravityRocks: 220,
    neonBuildings: 300,
    transmission: true,
    chromatic: true,
    noise: true,
    bloomScale: 0.75,
  },
  high: {
    dpr: [1, 2],
    islandDetail: 26,
    hubDetail: 44,
    stars: 6000,
    ambientParticles: 7000,
    debris: 300,
    clouds: 70,
    cityParticles: 40000,
    realmParticles: 260000,
    gravityRocks: 360,
    neonBuildings: 460,
    transmission: true,
    chromatic: true,
    noise: true,
    bloomScale: 1,
  },
};
