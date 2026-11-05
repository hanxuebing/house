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
  const slot = Math.floor((time + 5) / 12);
  // Starts are 9..15 seconds apart and flights last <=25s: at most three overlap.
  for (let id = slot - 3; id <= slot + 1; id++) {
    const start = id * 12 - 5 + (sample(key, id, 7) - .5) * 3;
    const duration = 18 + sample(key, id, 8) * 7;
    const progress = (time - start) / duration;
    if (progress < 0 || progress > 1) continue;
    const right = sample(key, id, 9) > .5;
    const x0 = right ? -125 : WIDTH + 125, x3 = right ? WIDTH + 125 : -125;
    const dx = x3 - x0;
    const x1 = x0 + dx * (.2 + sample(key, id, 10) * .16);
    const x2 = x0 + dx * (.64 + sample(key, id, 11) * .16);
    const y0 = 60 + sample(key, id, 12) * 100;
    const y3 = 55 + sample(key, id, 13) * 120;
    const y1 = 25 + sample(key, id, 14) * 160;
    const y2 = 30 + sample(key, id, 15) * 175;
    const phase = sample(key, id, 16) * TAU;
    const age = time - start;
    const x = bezier(x0, x1, x2, x3, progress);
    const y = bezier(y0, y1, y2, y3, progress) + Math.sin(age * .56 + phase) * 4;
    const vx = tangent(x0, x1, x2, x3, progress);
    const vy = tangent(y0, y1, y2, y3, progress) + Math.cos(age * .56 + phase) * 2.24 * duration;
    const alpha = smooth(progress / .065) * smooth((1 - progress) / .085);
    drones.push({
      id, x, y, alpha,
      angle: clamp(Math.atan2(vy, Math.abs(vx)) * .8 + Math.sin(age * .42 + phase) * .045, -.4, .4),
      scale: .55 + sample(key, id, 17) * .6,
      scanX: x + Math.sin(age * .4 + phase) * (75 + sample(key, id, 18) * 85),
      scanY: 430 + sample(key, id, 19) * 115 + Math.sin(age * .27 + phase) * 22,
      scanWidth: 30 + sample(key, id, 20) * 42,
      scanAlpha: alpha * (.24 + .3 * (.5 + .5 * Math.sin(age * .53 + phase))),
    });
  }
  return { stars, drones };
}
