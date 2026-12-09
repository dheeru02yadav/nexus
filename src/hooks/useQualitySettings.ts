import { QUALITY_PRESETS, type QualityPreset } from '../utils/performanceHelpers';
import { useWorld } from './useWorldState';

export function useQualitySettings(): QualityPreset & { level: 'low' | 'medium' | 'high' } {
  const level = useWorld((s) => s.quality);
  return { ...QUALITY_PRESETS[level], level };
}
