/** Read-only atmosphere; its seed and clock never enter the authoritative save. */
export interface NightStar {
  id: number; x: number; y: number; alpha: number; halo: number; size: number; color: number;
}
export interface NightDrone {
  id: number; x: number; y: number; angle: number; scale: number; alpha: number;
  scanX: number; scanY: number; scanWidth: number; scanAlpha: number;
}
export interface NightSkyFrame { stars: NightStar[]; drones: NightDrone[] }
export interface CityBlastSite { x: number; y: number }

const CITY_BLAST_PERIOD = 25;
const CITY_BLAST_JITTER = 14;
const CITY_MAX_BURN = 76;
const CITY_FOG_TAIL = 12;
export const CITY_BLAST_SLOTS = Math.floor((CITY_MAX_BURN + CITY_FOG_TAIL + CITY_BLAST_JITTER) / CITY_BLAST_PERIOD) + 1;
export const CITY_SMOKE_PUFFS = 8;
export const CITY_FOG_BANKS = 3;

interface CityHaze extends CityBlastSite {
  width: number; alpha: number;
}
export interface CityBlastFrame extends CityBlastSite {
  id: number; age: number; strength: number; flash: number; fire: number; dust: number;
  smoke: CityHaze[]; fog: CityHaze[];
}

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

/** Local background light and smoke, sampled from the active scene clock. */
export function cityBlastFrames(seconds: number, seed: number, sites: readonly CityBlastSite[]): CityBlastFrame[] {
  if (!sites.length || !Number.isFinite(seconds) || seconds < 5) return [];
  const time = Math.min(seconds, 1e9);
  const key = seed ^ 0x2c1b3c6d;
  const first = 5 + 8 * sample(key, 0, 0);
  const slot = Math.floor((time - first) / CITY_BLAST_PERIOD);
  const frames: CityBlastFrame[] = [];
  for (let id = Math.max(0, slot - CITY_BLAST_SLOTS + 1); id <= slot + 1; id++) {
    const start = first + id * CITY_BLAST_PERIOD + (id ? (sample(key, id, 0) - .5) * CITY_BLAST_JITTER : 0);
    const age = time - start;
    const burn = 45 + sample(key, id, 1) * (CITY_MAX_BURN - 45);
    const duration = burn + CITY_FOG_TAIL;
    if (age < 0 || age >= duration) continue;

    const site = sites[Math.floor(sample(key, id, 2) * sites.length)]!;
    const strength = .68 + sample(key, id, 3) * .32;
    const wind = (sample(key, id, 4) - .5) * 9;
    const phase = sample(key, id, 5) * TAU;
    const flash = strength * smooth((age + .015) / .08) * (1 - smooth((age - .08) / .31));
    const flare = .55 + .45 * (1 - smooth((age - .18) / 1.8));
    const flicker = .81 + .13 * Math.sin(8 * age + phase) + .06 * Math.sin(15 * age - phase);
    const fire = strength * flare * flicker * smooth(age / .12) * (1 - smooth((age - burn + 9) / 9));
    const dust = strength * smooth(age / .35) * (1 - smooth((age - .65) / 2.7));
    const smoke = Array.from({ length: CITY_SMOKE_PUFFS }, (_, index) => {
      const delay = index * .46 + sample(key, id, 10 + index) * .22;
      const life = 5.4 + sample(key, id, 20 + index) * 3.6;
      const rise = Math.max(0, age - delay) % life;
      const birth = age - rise;
      const sway = (sample(key, id, 20 + index) - .5) * (9 + rise * 1.8);
      const fade = 1 - smooth((birth - burn + 10) / 10);
      return {
        x: site.x + sway + wind * rise * .65 + 3 * Math.sin(rise + phase + index),
        y: site.y - (18 + strength * 6) * Math.log1p(rise * 1.5),
        width: 16 + rise * 5 + sample(key, id, 30 + index) * 12,
        alpha: strength * .38 * fade * smooth(rise / .58) * (1 - smooth((rise / life - .42) / .58)),
      };
    });
    const spread = sample(key, id, 6);
    const fogAge = Math.max(0, age - (3 + sample(key, id, 7) * 11));
    const expansion = smooth(fogAge / (18 + sample(key, id, 8) * 18));
    const density = smooth(fogAge / 8) * (1 - smooth((age - burn + 5) / (CITY_FOG_TAIL + 5)));
    const fog = Array.from({ length: CITY_FOG_BANKS }, (_, index) => {
      const offset = (index - 1) * (15 + expansion * (16 + spread * 64));
      return {
        x: clamp(site.x + offset + wind * Math.min(fogAge, 55) * (.26 + spread * .36), 12, 685),
        y: Math.min(415, site.y + 13 + 8 * index + expansion * 27) + 4 * Math.sin(fogAge * .18 + index + phase),
        width: 38 + expansion * (65 + spread * 184) * (.69 + sample(key, id, 40 + index) * .31),
        alpha: density * strength * (.14 + spread * .23) * (1 - Math.abs(index - 1) * .20),
      };
    });
    frames.push({ ...site, id, age, strength, flash, fire, dust, smoke, fog });
  }
  return frames;
}

/** Soft firelight changes continuously, while nearby skyline shake decays after each flash. */
export function cityHorizonFrame(seconds: number, seed: number, blasts: readonly CityBlastFrame[], motion: boolean) {
  if (!motion) return { alpha: .86, lift: 0, shakeX: 0, shakeY: 0 };
  const time = Number.isFinite(seconds) ? Math.max(0, Math.min(seconds, 1e9)) : 0;
  const noise = (speed: number, lane: number) => {
    const position = time * speed;
    const index = Math.floor(position);
    const before = sample(seed, index, lane), after = sample(seed, index + 1, lane);
    return (before + (after - before) * smooth(position - index)) * 2 - 1;
  };
  let flash = 0, shake = 0;
  for (const blast of blasts) {
    flash = Math.max(flash, blast.flash);
    shake = Math.max(shake, blast.strength * (1 - smooth(blast.age / .72)));
  }
  return {
    alpha: clamp(.86 + .11 * noise(.63, 51) + .05 * noise(2.1, 52) + .13 * flash, .62, 1),
    lift: noise(.51, 53) * 3 + noise(1.48, 54),
    shakeX: shake * noise(21, 55) * 3,
    shakeY: shake * noise(17, 56) * 1.6,
  };
}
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
