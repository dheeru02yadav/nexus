import { getState, setState } from '../hooks/useWorldState';
import { QUALITY_PRESETS, detectQuality } from './performanceHelpers';
import { getCity, getCloudTexture, getHub, getIsland, getShapes } from './assets';
import { ISLANDS } from '../data/world';
import { nextFrame } from './animationHelpers';

/**
 * Real initialisation work behind the loading bar. NEXUS has no downloaded
 * models; its "assets" are generated here, so progress reflects actual work
 * finished (each task's weight is roughly its share of the run time).
 * The last 15% is the GPU shader compile, reported by <ShaderWarmup/>.
 */
interface Task {
  label: string;
  weight: number;
  run: () => void | Promise<void>;
}

let started = false;

export async function runInitTasks() {
  if (started) return;
  started = true;
  const tasks: Task[] = [
    {
      label: 'Loading typefaces',
      weight: 6,
      run: async () => {
        await Promise.all([document.fonts.load('170px Michroma'), document.fonts.load('16px "Sora Variable"')]);
      },
    },
    {
      label: 'Reading device capability',
      weight: 3,
      run: () => {
        const saved = localStorage.getItem('nexus-quality');
        if (saved === 'low' || saved === 'medium' || saved === 'high') setState({ quality: saved, autoQuality: false, qualityReason: 'your saved setting' });
        else {
          const d = detectQuality();
          setState({ quality: d.quality, qualityReason: d.reason });
        }
      },
    },
    { label: 'Sculpting the central island', weight: 14, run: () => void getHub(QUALITY_PRESETS[getState().quality].hubDetail) },
    {
      label: 'Raising floating islands',
      weight: 16,
      run: async () => {
        const d = QUALITY_PRESETS[getState().quality].islandDetail;
        for (const i of ISLANDS) {
          getIsland(i.seed, i.radius, i.depth, d);
          await nextFrame();
        }
        getIsland(99, 6.5, 10, d);
      },
    },
    { label: 'Synthesising cloud textures', weight: 8, run: () => void getCloudTexture() },
    {
      label: 'Sampling city structures',
      weight: 18,
      run: () => {
        const q = QUALITY_PRESETS[getState().quality];
        getCity(q.cityParticles, q.hubDetail);
      },
    },
    { label: 'Forming particle constellations', weight: 20, run: () => void getShapes(QUALITY_PRESETS[getState().quality].realmParticles) },
  ];
  const total = tasks.reduce((s, t) => s + t.weight, 0) / 0.85;
  let done = 0;
  for (const t of tasks) {
    setState({ loadLabel: t.label, loadProgress: done / total });
    await nextFrame();
    await nextFrame();
    await t.run();
    done += t.weight;
  }
  setState({ loadLabel: 'Compiling shaders on your GPU', loadProgress: done / total, assetsReady: true });
}

/** Called by the in-canvas warm-up once programs are compiled and frames have rendered. */
export function finishLoading() {
  setState({ loadProgress: 1, loadLabel: 'Ready' });
  window.setTimeout(() => setState({ phase: 'title' }), 700);
}
