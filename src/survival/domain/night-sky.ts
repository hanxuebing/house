/** Read-only atmosphere; its seed and clock never enter the authoritative save. */
export interface NightStar {
  id: number; x: number; y: number; alpha: number; halo: number; size: number; color: number;
}
export interface NightDrone {
  id: number; x: number; y: number; angle: number; scale: number; alpha: number;
  scanX: number; scanY: number; scanWidth: number; scanAlpha: number;
}
export interface NightSkyFrame { stars: NightStar[]; drones: NightDrone[] }

const WIDTH = 1506;
const TAU = Math.PI * 2;
const colors = [0xa8e5ff, 0x89c9ff, 0xc0b3ff];
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
function sample(seed: number, index: number, lane: number): number {
  let value = (seed ^ Math.imul(index + 1, 0x9e3779b9) ^ Math.imul(lane + 1, 0x85ebca6b)) >>> 0;
  value = Math.imul(value ^ value >>> 16, 0x7feb352d);
  value = Math.imul(value ^ value >>> 15, 0x846ca68b);
  return ((value ^ value >>> 16) >>> 0) / 0x100000000;
}
const smooth = (value: number) => { const v = clamp(value, 0, 1); return v * v * (3 - 2 * v); };
function bezier(a: number, b: number, c: number, d: number, t: number): number {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}
function tangent(a: number, b: number, c: number, d: number, t: number): number {
  const u = 1 - t;
  return 3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c);
}

/** Stateless seeded routes: changing frame rate cannot change a flight's path. */
export function nightSkyFrame(seconds: number, seed: number): NightSkyFrame {
  const time = Number.isFinite(seconds) ? clamp(seconds, 0, 1e9) : 0;
  const key = Number.isFinite(seed) ? seed >>> 0 : 0;
  const stars: NightStar[] = Array.from({ length: 55 }, (_, id) => {
    const phase = sample(key, id, 2) * TAU;
    const wave = .5 + .5 * Math.sin(time * (.42 + sample(key, id, 3) * .65) + phase);
    const shimmer = .5 + .5 * Math.sin(time * (.19 + sample(key, id, 4) * .31) + phase * 1.7);
    const hero = id % 10 === 2;
    return {
      id, x: 14 + (id + sample(key, id, 0) * .8) * (WIDTH - 28) / 55,
      y: 18 + Math.pow(sample(key, id, 1), 1.6) * 226,
      alpha: .18 + .62 * wave + .2 * shimmer,
      halo: (hero ? .36 : .13) + (hero ? .6 : .26) * wave * shimmer,
      size: hero ? 1.55 + sample(key, id, 5) * .75 : .65 + sample(key, id, 5) * .65,
      color: colors[Math.floor(sample(key, id, 6) * colors.length)]!,
    };
  });
  const drones: NightDrone[] = [];
  const slot = Math.floor((time + 8) / 64);
  // Seeded jitter gives 40..88s between starts. Flights last 22..30s, so each
  // visit leaves at least 10s of quiet sky; the initial flyby is retained.
  for (let id = slot - 1; id <= slot + 1; id++) {
    const start = id === 0 ? -6 - sample(key, id, 7) * 4 : id * 64 - 8 + (sample(key, id, 7) - .5) * 24;
    const duration = 22 + sample(key, id, 8) * 8;
    const progress = (time - start) / duration;
    if (progress < 0 || progress > 1) continue;
    const right = sample(key, id, 9) > .5, direction = right ? 1 : -1;
    const depth = sample(key, id, 17), altitude = 28 + depth * 150;
    let x0 = right ? -125 : WIDTH + 125, x3 = right ? WIDTH + 125 : -125;
    let x1 = x0 + (x3 - x0) * (.2 + sample(key, id, 10) * .16);
    let x2 = x0 + (x3 - x0) * (.64 + sample(key, id, 11) * .16);
    let y0 = altitude + 15 + sample(key, id, 12) * 70;
    let y3 = altitude - 10 + sample(key, id, 13) * 60;
    let y1 = Math.max(12, altitude - 35 + sample(key, id, 14) * 90);
    let y2 = Math.max(12, altitude - 30 + sample(key, id, 15) * 105);
    const route = Math.floor(sample(key, id, 21) * 3);
    if (route === 1) {
      // Ascend out of (or descend from) open sky rather than always spanning
      // both side edges. The whole curve is selected once for this flight.
      x3 = 180 + sample(key, id, 22) * (WIDTH - 360);
      x1 = x0 + (x3 - x0) * (.26 + sample(key, id, 10) * .12);
      x2 = x3 - direction * (80 + sample(key, id, 11) * 170);
      y3 = -60;
      y2 = 8 + sample(key, id, 15) * 62;
      if (sample(key, id, 23) > .5) {
        [x0, x1, x2, x3] = [x3, x2, x1, x0];
        [y0, y1, y2, y3] = [y3, y2, y1, y0];
      }
    } else if (route === 2) {
      // A broad patrol turn returns to its entry side. Low/deeper silhouettes
      // remain subject to the renderer's existing ruined-roof occlusion.
      x3 = x0;
      x1 = x0 + direction * (880 + sample(key, id, 10) * 420);
      x2 = x0 + direction * (800 + sample(key, id, 11) * 440);
      y3 = altitude - 20 + sample(key, id, 13) * 65;
    }
    const phase = sample(key, id, 16) * TAU, age = time - start;
    const x = bezier(x0, x1, x2, x3, progress);
    const y = bezier(y0, y1, y2, y3, progress) + Math.sin(age * .56 + phase) * 4;
    const vx = tangent(x0, x1, x2, x3, progress);
    const vy = tangent(y0, y1, y2, y3, progress) + Math.cos(age * .56 + phase) * 2.24 * duration;
    const alpha = smooth(progress / .065) * smooth((1 - progress) / .085);
    const scanWidth = 26 + sample(key, id, 20) * 48;
    const sweep = Math.sin(age * (.24 + sample(key, id, 24) * .12) + phase) * (80 + sample(key, id, 18) * 110);
    drones.push({
      id, x, y, alpha,
      // A small slope floor avoids a sharp bank when a patrol reaches its turn.
      angle: clamp(Math.atan2(vy, Math.max(180, Math.abs(vx))) * .8 + Math.sin(age * .42 + phase) * .045, -.4, .4),
      scale: .55 + depth * .6,
      scanX: clamp(x + sweep, scanWidth + 8, WIDTH - scanWidth - 8),
      scanY: 445 + sample(key, id, 19) * 100 + Math.sin(age * .22 + phase) * 18,
      scanWidth,
      scanAlpha: alpha * (.24 + .3 * (.5 + .5 * Math.sin(age * .53 + phase))),
    });
  }
  return { stars, drones };
}
