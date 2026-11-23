import * as THREE from 'three';
import { CITY_FRAME, HIT_TIME, IMPACT_TIME, clamp01, flightPose, smooth, type CrashStage } from './choreography';

function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function cloudTexture(seed: number, light = false) {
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
    const opacity = body * edge * (light ? 0.52 + 0.47 * noise : 0.29 + 0.65 * noise);
    const p = (j * size + i) * 4;
    image.data[p] = image.data[p + 1] = image.data[p + 2] = 255;
    image.data[p + 3] = Math.round(opacity * 255);
  }
  ctx.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

const worldY = (y: number) => CITY_FRAME.height - y;
const after = (time: number, start: number) => Math.max(0, time - start);
const dissipate = (age: number, enter: number, fade: number, end: number) =>
  smooth(0, enter, age) * (1 - smooth(fade, end, age));

export function createAtmosphere(scene: THREE.Scene) {
  const random = seededRandom(2166136261);
  const clouds = [cloudTexture(947), cloudTexture(1271), cloudTexture(6263)];
  const fireMap = cloudTexture(3712, true);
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

  const trail = Array.from({ length: 34 }, (_, i) => ({
    object: sprite(i % 5 === 0 ? 0x555450 : 0x292c2d, clouds[i % 3]),
    start: HIT_TIME + 0.063 * i, turbulence: (random() - 0.5) * 45, turn: random() * 5,
  })).filter(p => p.start < IMPACT_TIME);
  const hitFlash = sprite(0xffb474, fireMap, true);
  const groundGlow = sprite(0xf58b49, fireMap, true);
  const groundMist = sprite(0x545a58, clouds[1]);
  // Small, directional contacts only. The aircraft, not a particle cloud,
  // provides the impact silhouette.
  const sparks = Array.from({ length: 46 }, (_, i) => {
    const air = i < 20;
    const angle = air ? random() * Math.PI * 2 : (i % 2 ? 0.09 : Math.PI - 0.13) + (random() - 0.5) * 0.65;
    const speed = (0.30 + random() * 0.70) * (air ? 230 : 585);
    return { air, start: (air ? HIT_TIME : IMPACT_TIME) + random() * (air ? 0.083 : 0.16),
      vx: Math.cos(angle) * speed, vy: -Math.sin(angle) * speed,
      life: (air ? 0.21 : 0.33) + random() * 0.29, heat: 0.6 + random() * 0.4 };
  });
  const streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85,
  }), sparks.length);
  streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streaks.frustumCulled = false;
  scene.add(streaks);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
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
    const impactAge = after(time, IMPACT_TIME);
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

    paint(groundGlow, floorX, floorY, -450, 424 * unit, 72 * unit,
      dissipate(impactAge, 0.055, 0.135, 0.63) * 0.56, -0.17);
    paint(groundMist, floorX + 48 * unit, floorY - 8 * impactAge * unit, -370, 320 * unit, 80 * unit,
      dissipate(impactAge, 0.19, 0.73, 2.0) * 0.20, -0.11);
    streaks.visible = time >= HIT_TIME && time <= IMPACT_TIME + 0.80;
    if (!streaks.visible) return;
    sparks.forEach((spark, i) => {
      const age = after(time, spark.start);
      const cooling = time >= spark.start ? clamp01(1 - age / spark.life) : 0;
      const drag = (1 - Math.exp(-age * 4.8)) / 4.8;
      const x = (spark.air ? hitX : floorX) + spark.vx * unit * drag;
      const y = (spark.air ? hitY : floorY) + (spark.vy * drag + 114 * age ** 2) * unit;
      transform.position.set(x, worldY(y), spark.air ? 74 : 290);
      transform.rotation.set(0, 0, Math.atan2(-spark.vy - 228 * age, spark.vx));
      transform.scale.set((spark.air ? 7 : 16) * unit * cooling, 1.45 * unit * cooling, 1);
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
