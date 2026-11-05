/** Read-only cartographic relief. Heights are visual estimates, never world rules
 * or persisted state. The native map and its exploration mask remain authoritative. */
export interface TerrainCell {
  x: number;
  y: number;
  tile: string;
  glyph: string;
  elevation: number;
  kind: 'forest' | 'plain' | 'barren' | 'mountain' | 'marsh' | 'landmark' | 'road';
  landmark: boolean;
  label: string;
}

export interface TerrainFrame {
  size: number;
  /** Native coordinates: cells[x][y]. Unexplored locations are always null. */
  cells: (TerrainCell | null)[][];
  position: [number, number];
  visible: number;
  total: number;
  min: number;
  max: number;
  mean: number;
  /** West to east transect at the player's current y. Unknown samples are null. */
  profile: (number | null)[];
}

const landmarks: Readonly<Record<string, string>> = {
  A: '避难营地', I: '铁矿', C: '煤矿', S: '硫磺矿', H: '旧屋',
  V: '潮湿洞穴', O: '废弃小镇', Y: '城市废墟', P: '据点',
  W: '坠毁飞船', B: '钻探井', F: '旧战场', M: '沼泽',
  U: '旧村落遗迹', X: '残破舰体',
};

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
const smooth = (value: number): number => value * value * (3 - 2 * value);

function hash(x: number, y: number): number {
  let value = Math.imul(x + 1717, 374761393) ^ Math.imul(y + 29, 668265263);
  value = Math.imul(value ^ value >>> 13, 1274126177);
  return ((value ^ value >>> 16) >>> 0) / 4294967295;
}

function noise(x: number, y: number, scale: number): number {
  const gx = Math.floor(x / scale), gy = Math.floor(y / scale);
  const u = smooth(x / scale - gx), v = smooth(y / scale - gy);
  const top = hash(gx, gy) * (1 - u) + hash(gx + 1, gy) * u;
  const bottom = hash(gx, gy + 1) * (1 - u) + hash(gx + 1, gy + 1) * u;
  return top * (1 - v) + bottom * v;
}

function relief(x: number, y: number, size: number, tile: string): number {
  const edge = Math.max(1, size - 1), u = x / edge, v = y / edge;
  // A long folded northwest range and a smaller southeast ridge, with a central
  // basin. This coordinate field never uses undiscovered landmark locations.
  const ridgeDistance = (u - .21 - .31 * v - Math.sin(v * 11) * .035) / .105;
  const northwest = Math.exp(-ridgeDistance * ridgeDistance - Math.pow((v - .29) / .29, 2));
  const southeast = Math.exp(-Math.pow((u - .61 + (v - .64) * .53) / .075, 2) - Math.pow((v - .64) / .17, 2));
  const basin = Math.exp(-(Math.pow((u - .5) / .16, 2) + Math.pow((v - .5) / .16, 2)));
  const rolling = noise(x, y, 13) * 160 + noise(x, y, 5) * 75 + noise(x, y, 2) * 24;
  let height = 240 + rolling + northwest * 810 + southeast * 480 - basin * 135;
  if (tile === ';') height += 24;
  if (tile === ',') height -= 25;
  if (tile === 'A') height = 320;
  if (tile === 'M') height = 180;
  // Ten metre precision makes the conceptual nature clear and contours stable.
  return Math.round(clamp(height, 160, 1320) / 10) * 10;
}

function terrainCell(x: number, y: number, tile: string, elevation: number): TerrainCell {
  const marker = tile.charAt(0), label = landmarks[marker];
  if (label) {
    return { x, y, tile, glyph: marker, elevation, kind: marker === 'M' ? 'marsh' : 'landmark', landmark: true, label };
  }
  if (marker === '#') return { x, y, tile, glyph: '#', elevation, kind: 'road', landmark: false, label: '道路' };
  if (elevation >= 780) {
    const glyph = elevation >= 1100 ? '^' : (hash(x, y) > .5 ? '/' : '\\');
    return { x, y, tile, glyph, elevation, kind: 'mountain', landmark: false, label: '山地' };
  }
  if (marker === ';') {
    return { x, y, tile, glyph: elevation >= 600 ? '%' : ';', elevation, kind: 'forest', landmark: false, label: '林地' };
  }
  if (marker === ',') return { x, y, tile, glyph: ',', elevation, kind: 'plain', landmark: false, label: '草地' };
  return { x, y, tile, glyph: elevation > 610 ? '+' : '.', elevation, kind: 'barren', landmark: false, label: '荒地' };
}

/** Build once for an expedition map. Relief is cached independently of changes
 * such as cleared landmarks and new roads; those live symbols are read on sample.
 * No reference to an input mask or returned frame is retained or mutated. */
export function createTerrainModel(map: readonly (readonly string[])[]): {
  sample(mask: readonly (readonly (boolean | undefined)[])[], position: [number, number]): TerrainFrame;
} {
  const size = map.length;
  const heights = Array.from({ length: size }, (_, x) =>
    Array.from({ length: size }, (_, y) => relief(x, y, size, typeof map[x]?.[y] === 'string' ? map[x][y].charAt(0) : '.')));

  return {
    sample(mask, position) {
      const px = clamp(Math.round(Number.isFinite(position[0]) ? position[0] : 0), 0, Math.max(0, size - 1));
      const py = clamp(Math.round(Number.isFinite(position[1]) ? position[1] : 0), 0, Math.max(0, size - 1));
      const frame: TerrainFrame = {
        size, cells: Array.from({ length: size }, () => Array<TerrainCell | null>(size).fill(null)),
        position: [px, py], visible: 0, total: 0, min: 0, max: 0, mean: 0,
        profile: Array<number | null>(size).fill(null),
      };
      let sum = 0;
      for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) {
        const tile = map[x]?.[y];
        if (typeof tile !== 'string' || !tile.length) continue;
        frame.total++;
        if (mask[x]?.[y] !== true) continue;
        const cell = terrainCell(x, y, tile, heights[x][y]);
        frame.cells[x][y] = cell;
        if (!frame.visible) frame.min = frame.max = cell.elevation;
        frame.min = Math.min(frame.min, cell.elevation);
        frame.max = Math.max(frame.max, cell.elevation);
        frame.visible++;
        sum += cell.elevation;
        if (y === py) frame.profile[x] = cell.elevation;
      }
      frame.mean = frame.visible ? Math.round(sum / frame.visible) : 0;
      return frame;
    },
  };
}
