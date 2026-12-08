const indoorJobs = new Set(['trapper', 'tanner', 'charcutier', 'steelworker', 'armourer']);

export function isIndoorProduction(source: string): boolean {
  return indoorJobs.has(source);
}

export function indoorProductionSpeed(temperature?: number): number {
  if (temperature === 0) return 60;
  if (temperature === 1) return 80;
  return 100;
}

export function productionCycleSeconds(source: string, delay: number, temperature?: number): number {
  return isIndoorProduction(source) ? delay / (indoorProductionSpeed(temperature) / 100) : delay;
}
