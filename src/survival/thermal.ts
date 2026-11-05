export interface ThermalReading { level: number; known: boolean; label: string }
const LABELS = ['已熄灭', '余火', '微火', '燃烧', '旺盛'] as const;

export function thermalReading(value: unknown): ThermalReading {
  const known = typeof value === 'number' && Number.isFinite(value);
  const level = known ? Math.max(0, Math.min(4, Math.floor(value))) : 0;
  return { level, known, label: known ? LABELS[level] : '待采样' };
}

export function thermalTrace(samples: readonly number[]): string {
  return samples.slice(-32).map((sample, index) => {
    const level = Number.isFinite(sample) ? Math.max(0, Math.min(4, sample)) : 0;
    return `${(index * 240 / 31).toFixed(2)},${(30 - level * 28 / 4).toFixed(2)}`;
  }).join(' ');
}
