import * as THREE from 'three';
import { CITY_FRAME, EXPLOSION_RADIUS_MULTIPLIER, HIT_TIME, IMPACT_TIME, clamp01, flightPose, impactBurst, smooth, type CrashStage } from './choreography';

function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function cloudTexture(seed: number, kind: 'smoke' | 'light' | 'flame' | 'soot' = 'smoke') {
  const light = kind === 'light';
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const random = seededRandom(seed);
  const octaves = [5, 10, 19].map(n => ({ n, values: Array.from({ length: n * n }, () => random()) }));
  const sample = (grid: typeof octaves[number], u: number, v: number) => {
    const x = u * (grid.n - 1), y = v * (grid.n - 1);
    const ix = Math.min(grid.n - 2, Math.floor(x)), iy = Math.min(grid.n - 2, Math.floor(y));
    const sx = smooth(0, 1, x - ix), sy = smooth(0, 1, y - iy);
    const a = grid.values[iy * grid.n + ix]!, b = grid.values[iy * grid.n + ix + 1]!;
    const c = grid.values[(iy + 1) * grid.n + ix]!, d = grid.values[(iy + 1) * grid.n + ix + 1]!;
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
  const image = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size, y = (j + 0.5) / size;
    const distance = 2 * Math.hypot(x - 0.5, y - 0.5);
    const noise = 0.57 * sample(octaves[0]!, x, y) + 0.28 * sample(octaves[1]!, x, y) + 0.15 * sample(octaves[2]!, x, y);
    const body = 1 - smooth(0.19, 1, distance + (light ? 0.23 : 0.61) * (0.5 - noise));
    const edge = 1 - smooth(0.76, 0.98, distance);
    const p = (j * size + i) * 4;
    if (kind === 'flame') {
      // A hot, uneven core rather than a tint on a soft smoke texture.
      const heat = smooth(0.35, 0.96, 1 - distance * 0.71 + (noise - 0.53) * 1.9);
      image.data[p] = 180 + 75 * heat;
      image.data[p + 1] = 37 + 191 * heat;
      image.data[p + 2] = 8 + 127 * heat ** 2;
      image.data[p + 3] = 255 * edge * smooth(0.04, 0.84, body * (0.62 + noise * 0.8));
    } else if (kind === 'soot') {
      const lobes = smooth(0.16, 0.87, body + (noise - 0.52) * 0.75);
      const shade = 30 + 100 * smooth(0.29, 0.79, noise + (1 - lobes) * 0.16);
      image.data[p] = image.data[p + 1] = image.data[p + 2] = shade;
      image.data[p + 3] = 255 * edge * lobes;
    } else {
      image.data[p] = image.data[p + 1] = image.data[p + 2] = 255;
      image.data[p + 3] = Math.round(255 * body * edge * (light ? 0.52 + 0.47 * noise : 0.29 + 0.65 * noise));
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  if (kind === 'flame' || kind === 'soot') texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}


function shockwaveTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  const image = context.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const distance = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
    const ring = Math.exp(-(((distance - 0.56) / 0.13) ** 2));
    const edge = 1 - smooth(0.87, 1, distance);
    const index = (y * size + x) * 4;
    image.data[index] = 255;
    image.data[index + 1] = 216;
    image.data[index + 2] = 150;
    image.data[index + 3] = Math.round(255 * ring * edge);
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const worldY = (y: number) => CITY_FRAME.height - y;
const after = (time: number, start: number) => Math.max(0, time - start);
const dissipate = (age: number, enter: number, fade: number, end: number) =>
  smooth(0, enter, age) * (1 - smooth(fade, end, age));

export function createAtmosphere(scene: THREE.Scene) {
  const random = seededRandom(2166136261);
  const clouds = [cloudTexture(947), cloudTexture(1271), cloudTexture(6263)];
  const fireMap = cloudTexture(3712, 'light');
  const flames = [171, 433, 917].map(seed => cloudTexture(seed, 'flame'));
  const soot = [574, 2227, 4049].map(seed => cloudTexture(seed, 'soot'));
  function sprite(color: number, texture?: THREE.Texture, additive = false) {
    const object = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: texture, transparent: true, opacity: 0,
      depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    scene.add(object);
    return object;
  }
  function paint(object: THREE.Sprite, x: number, y: number, z: number, width: number, height: number, alpha: number, angle = 0) {
    object.visible = !!object.material.map && alpha > 0.005;
    if (!object.visible) return;
    object.position.set(x, worldY(y), z);
    object.scale.set(width, height, 1);
    object.material.opacity = alpha;
    object.material.rotation = angle;
  }

  const trail = Array.from({ length: Math.ceil((IMPACT_TIME - HIT_TIME) / 0.063) }, (_, i) => ({
    object: sprite(i % 5 === 0 ? 0x555450 : 0x292c2d, clouds[i % 3]),
    start: HIT_TIME + 0.063 * i, turbulence: (random() - 0.5) * 45, turn: random() * 5,
  }));
  const hitFlash = sprite(0xffb474, fireMap, true);
  const groundGlow = sprite(0xf58b49, fireMap, true);
  const groundMist = sprite(0x545a58, clouds[1]);
  const core = sprite(0xffde9b, fireMap, true);
  const shockwave = sprite(0xffbb66, shockwaveTexture(), true);
  // Irregular lobes keep the burst from looking like a single expanding lens flare.
  const flame = Array.from({ length: 13 }, (_, i) => ({
    object: sprite(0xffffff, flames[i % 3]), hot: i % 2 === 0 ? sprite(0xffac38, fireMap, true) : undefined,
    x: (random() - 0.48) * 2, y: random(), size: 0.68 + random() * 0.54, turn: random() * 6,
  }));
  const smoke = Array.from({ length: 25 }, (_, i) => {
    const column = i < 17;
    return {
      column, object: sprite(column ? (i % 4 === 0 ? 0xb1a39e : 0x686268) : 0xb8a69a, soot[i % 3]),
      x: (random() - 0.5) * 2, y: column ? (i + random()) / 17 : random(),
      size: 0.65 + random() * 0.55, turn: random() * 6, lag: random() * 0.19,
    };
  });
  const sparks = Array.from({ length: 97 }, (_, i) => {
    const source = i < 20 ? 'air' : i < 40 ? 'ground' : 'burst';
    const angle = source === 'ground'
      ? (i % 2 ? 0.09 : Math.PI - 0.13) + (random() - 0.5) * 0.65
      : random() * Math.PI * 2;
    const speed = (0.30 + random() * 0.70) * (source === 'air' ? 230 : source === 'ground' ? 730 : 2180);
    return { source, start: (source === 'air' ? HIT_TIME : IMPACT_TIME) + random() * (source === 'air' ? 0.083 : 0.12),
      vx: Math.cos(angle) * speed, vy: -Math.sin(angle) * speed,
      life: (source === 'air' ? 0.21 : source === 'ground' ? 0.38 : 0.60) + random() * 0.32, heat: 0.6 + random() * 0.4 };
  });
  const streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85,
  }), sparks.length);
  streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streaks.frustumCulled = false;
  scene.add(streaks);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  const liveColor = new THREE.Color(0xffffff);
  const coolingColor = new THREE.Color(0x9d592d);
  let lastStage: CrashStage | undefined;
  let cachedTrail: ReturnType<typeof flightPose>[] = [];
  return (time: number, stage: CrashStage) => {
    if (stage !== lastStage) {
      lastStage = stage;
      cachedTrail = trail.map(p => flightPose(stage, p.start));
    }
    const unit = stage.unit;
    const hit = flightPose(stage, HIT_TIME);
    const hitX = hit.x + 16 * unit, hitY = hit.y - 9 * unit;
    const burst = impactBurst(time);
    const impactAge = burst.age;
    const impact = flightPose(stage, IMPACT_TIME);
    const burstX = impact.x - Math.min(48 * unit, stage.width * 0.08);
    const burstY = impact.y + 100 * unit;
    const hitAge = after(time, HIT_TIME);
    const floorX = stage.left + stage.width * 0.71;
    const floorY = stage.top + stage.height * (stage.compact ? 0.81 : 0.92);
    paint(hitFlash, hitX, hitY, 61, 101 * unit, 57 * unit, dissipate(hitAge, 0.035, 0.062, 0.21) * 0.62, 0.3);
    trail.forEach((p, i) => {
      const source = cachedTrail[i]!;
      const life = after(time, p.start);
      const alpha = dissipate(life, 0.18, 0.67, 2.5) * 0.49 * (1 - smooth(IMPACT_TIME - 0.18, IMPACT_TIME + 0.64, time));
      paint(p.object, source.x + unit * (21 - 38 * life + p.turbulence * life * 0.65),
        source.y - unit * (13 + 22 * life), -12, unit * (17 + 38 * life + source.scale * 0.33),
        unit * (14 + 46 * life), alpha, p.turn + life * 0.6);
    });

    paint(groundGlow, floorX, floorY, -450, 580 * unit, 98 * unit,
      dissipate(impactAge, 0.055, 0.135, 0.63) * 0.56, -0.17);
    paint(groundMist, floorX + 58 * unit, floorY - 8 * impactAge * unit, -370, 480 * unit, 112 * unit,
      dissipate(impactAge, 0.19, 0.73, 2.0) * 0.20, -0.11);
    const expansion = (1 - Math.exp(-6.2 * impactAge)) * EXPLOSION_RADIUS_MULTIPLIER;
    const radius = EXPLOSION_RADIUS_MULTIPLIER * unit;
    paint(shockwave, burstX, burstY + 42 * unit, 232, (280 + 720 * expansion) * unit,
      (100 + 210 * expansion) * unit, dissipate(impactAge, 0.045, 0.11, 0.84) * 0.82, -0.08);
    paint(core, burstX, burstY - 35 * unit, 235, (220 + 560 * expansion) * unit,
      (180 + 440 * expansion) * unit, burst.flash);
    const cool = smooth(0.27, 0.78, impactAge);
    flame.forEach((p, i) => {
      const x = burstX + p.x * (28 + 390 * expansion) * radius;
      const y = burstY + (50 - p.y * (104 + 405 * expansion)) * radius;
      const diameter = (126 + 344 * expansion) * p.size * radius;
      p.object.material.color.copy(liveColor).lerp(coolingColor, cool);
      paint(p.object, x, y, 140 + i * 4, diameter, diameter * 0.89, 0.91 * burst.flame, p.turn + impactAge);
      if (p.hot) paint(p.hot, x + 10 * unit, y + diameter * 0.075, 142 + i * 4, diameter * 0.82, diameter * 0.73,
        0.84 * burst.flame * (1 - 0.91 * cool), p.turn);
    });
    smoke.forEach((p, i) => {
      const age = Math.max(0, impactAge - p.lag);
      const spread = 1 - Math.exp(-age * (p.column ? 1.75 + p.y : 2.7));
      const x = burstX + (p.x * (64 + (p.column ? 340 : 700) * spread) + 48 * age) * radius;
      const y = burstY + (p.column ? -(15 + (105 + 680 * p.y) * spread) : 72 - p.y * 166 * spread) * radius;
      const diameter = (168 + (p.column ? 500 : 460) * spread) * p.size * radius;
      const z = p.column ? 124 + i * 1.8 + 125 * smooth(0.32, 0.83, age) : 190 + i;
      paint(p.object, x, y, z, diameter, diameter * (p.column ? 0.87 : 0.42),
        burst.smoke * smooth(0.03, 0.28, age) * (p.column ? 0.84 : 0.57), p.turn + age * (0.38 - p.x * 0.75));
    });
    streaks.visible = time >= HIT_TIME && time <= IMPACT_TIME + 0.97;
    if (!streaks.visible) return;
    sparks.forEach((spark, i) => {
      const age = after(time, spark.start);
      const cooling = time >= spark.start ? clamp01(1 - age / spark.life) : 0;
      const drag = (1 - Math.exp(-age * 4.8)) / 4.8;
      const air = spark.source === 'air', erupting = spark.source === 'burst';
      const x = (air ? hitX : erupting ? burstX : floorX) + spark.vx * unit * drag;
      const y = (air ? hitY : erupting ? burstY - 40 * unit : floorY) + (spark.vy * drag + 114 * age ** 2) * unit;
      transform.position.set(x, worldY(y), air ? 74 : 290);
      transform.rotation.set(0, 0, Math.atan2(-spark.vy - 228 * age, spark.vx));
      transform.scale.set((air ? 7 : erupting ? 33 : 16) * unit * cooling, (erupting ? 2.65 : 1.45) * unit * cooling, 1);
      transform.updateMatrix();
      streaks.setMatrixAt(i, transform.matrix);
      const heat = cooling * spark.heat;
      color.setRGB(heat * 1.2, heat * (0.23 + 0.54 * cooling), heat * (0.07 + 0.31 * cooling));
      streaks.setColorAt(i, color);
    });
    streaks.instanceMatrix.needsUpdate = true;
    if (streaks.instanceColor) streaks.instanceColor.needsUpdate = true;
  };
}
