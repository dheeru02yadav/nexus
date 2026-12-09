import { useSyncExternalStore } from 'react';

export type RealmId = 'gravity' | 'neon' | 'particle' | 'void';
export type SceneId = 'main' | RealmId;
export type Phase = 'loading' | 'title' | 'intro' | 'explore';
export type Quality = 'low' | 'medium' | 'high';
export type Panel = 'none' | 'settings' | 'help' | 'portals';

export interface WorldStore {
  phase: Phase;
  scene: SceneId;
  /** 0 = Aurora state, 1 = Solaris state */
  worldState: 0 | 1;
  transforming: boolean;
  /** camera is flying between scenes */
  traveling: boolean;
  focused: RealmId | null;
  touring: boolean;
  panel: Panel;
  quality: Quality;
  autoQuality: boolean;
  bloom: boolean;
  reduceMotion: boolean;
  soundOn: boolean;
  volume: number;
  toast: { id: number; text: string } | null;
  tutorialOpen: boolean;
  loadProgress: number;
  loadLabel: string;
  assetsReady: boolean;
  qualityReason: string;
  /** realm-specific UI values */
  gravityMode: 'normal' | 'zero' | 'inverted';
  particleShape: number;
  voidAwake: boolean;
}

let state: WorldStore = {
  phase: 'loading',
  scene: 'main',
  worldState: 0,
  transforming: false,
  traveling: false,
  focused: null,
  touring: false,
  panel: 'none',
  quality: 'medium',
  autoQuality: true,
  bloom: true,
  reduceMotion: false,
  soundOn: false,
  volume: 0.6,
  toast: null,
  tutorialOpen: false,
  loadProgress: 0,
  loadLabel: 'Starting',
  assetsReady: false,
  qualityReason: '',
  gravityMode: 'normal',
  particleShape: 0,
  voidAwake: false,
};

const listeners = new Set<() => void>();

export function getState(): WorldStore {
  return state;
}

export function setState(patch: Partial<WorldStore>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Subscribe to a slice of the store. Selectors must return primitives or stable references. */
export function useWorld<T>(selector: (s: WorldStore) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

let toastId = 0;
export function showToast(text: string): void {
  const id = ++toastId;
  setState({ toast: { id, text } });
  window.setTimeout(() => {
    if (getState().toast?.id === id) setState({ toast: null });
  }, 3200);
}

/**
 * Animation values that change every frame. They live outside React so that
 * continuously animated objects never trigger re-renders. GSAP tweens these
 * numbers and components read them inside useFrame.
 */
export const fx = {
  // intro
  introParticles: 0,
  introCore: 0,
  introRings: [0, 0, 0] as number[],
  introGlow: 0,
  introWave: 0,
  introPortal: 0,
  // main world transformation
  morph: 0, // sky / palette 0 → 1
  dissolve: 0, // city break-apart 0 → 1
  islandMix: 0, // island layout A → B
  coreBoost: 0,
  wave: 0, // shock-wave radius
  waveAlpha: 0,
  // travel
  warp: 0,
  // pointer in -1..1 (smoothed copy is computed by the camera rig)
  pointer: { x: 0, y: 0 },
  pointerSmooth: { x: 0, y: 0 },
};
