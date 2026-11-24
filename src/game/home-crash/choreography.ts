// The canvas camera uses illustration-space coordinates, but the close shot
// is staged within the visible crop so it also reads on a portrait display.
export const CITY_FRAME = { width: 1920, height: 819 } as const;
export const HIT_TIME = 1.64;
export const IMPACT_TIME = 3.46;
export const SHOT_END = 6.3;
export const REPLAY_PAUSE = 6;
export const BODY_EXIT_TIME = 4.12;
// The impact should read as a city-block-scale blast, not a small point fire.
export const EXPLOSION_RADIUS_MULTIPLIER = 1.38;

export function cityCrop(width: number, height: number, compact: boolean) {
  const scale = Math.max(width / CITY_FRAME.width, height / CITY_FRAME.height);
  const frameWidth = width / scale;
  const frameHeight = height / scale;
  const left = (CITY_FRAME.width - frameWidth) * (compact ? 0.6 : 0.66);
  const top = (CITY_FRAME.height - frameHeight) * 0.5;
  return { left, right: left + frameWidth, top, bottom: top + frameHeight };
}

type CityCrop = ReturnType<typeof cityCrop>;

export function crashStage(crop: CityCrop, compact: boolean) {
  return {
    ...crop,
    width: crop.right - crop.left,
    height: crop.bottom - crop.top,
    compact,
    // Smaller physical envelope on narrow displays; the foreground model is
    // still substantially larger than the distant one.
    unit: (crop.bottom - crop.top) / CITY_FRAME.height * (compact ? 0.72 : 1),
  };
}

export type CrashStage = ReturnType<typeof crashStage>;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export function smooth(from: number, to: number, x: number) {
  const t = clamp01((x - from) / (to - from));
  return t * t * (3 - 2 * t);
}

const keyframes = [
  // Seconds, screen X/Y, scale, roll, yaw toward the lens, pitch.
  [0, 0.61, 0.28, 9, 0.08, 0.91, -0.06],
  [0.82, 0.64, 0.28, 15, -0.08, 1.13, -0.03],
  [HIT_TIME, 0.68, 0.29, 24, 0.02, 1.24, 0.02],
  [1.91, 0.70, 0.28, 28, -0.20, 1.38, -0.24],
  [2.32, 0.72, 0.35, 40, 0.32, 1.13, 0.12],
  [2.78, 0.70, 0.43, 77, -0.26, 1.34, 0.27],
  [3.11, 0.64, 0.51, 145, -0.47, 1.39, 0.39],
  [3.31, 0.58, 0.55, 260, -0.64, 1.24, 0.49],
  [IMPACT_TIME, 0.58, 0.58, 436, -0.73, 1.31, 0.42],
  [3.58, 0.64, 0.82, 540, -0.88, 1.18, 0.57],
  [3.83, 0.81, 1.74, 490, -1.13, 0.96, 0.81],
  [BODY_EXIT_TIME, 0.93, 3.24, 415, -1.35, 0.83, 0.95],
] as const;

type FlightChannel = 1 | 2 | 3 | 4 | 5 | 6;

export function flightPose(stage: CrashStage, time: number) {
  const endIndex = keyframes.length - 1;
  const clamped = Math.max(0, Math.min(time, BODY_EXIT_TIME));
  const next = keyframes.findIndex(frame => frame[0] > clamped);
  const i = next > 0 ? next - 1 : endIndex - 1;
  const [a, b] = [keyframes[i]!, keyframes[i + 1]!];
  const previous = keyframes[Math.max(0, i - 1)]!;
  const following = keyframes[Math.min(i + 2, endIndex)]!;
  const duration = b[0] - a[0];
  const fraction = (clamped - a[0]) / duration;
  const t2 = fraction ** 2, t3 = fraction ** 3;
  const interpolate = (channel: FlightChannel) => {
    const startSlope = (b[channel] - previous[channel]) / (b[0] - previous[0]);
    const endSlope = (following[channel] - a[channel]) / (following[0] - a[0]);
    return (2 * t3 - 3 * t2 + 1) * a[channel] + (t3 - 2 * t2 + fraction) * duration * startSlope
      + (-2 * t3 + 3 * t2) * b[channel] + (t3 - t2) * duration * endSlope;
  };
  const x = interpolate(1), y = interpolate(2);
  const towardLens = smooth(2.50, 3.31, clamped);
  const compactOffset = stage.compact ? 0.08 * (1 - smooth(3.41, 3.76, clamped)) : 0;
  return {
    x: stage.left + stage.width * (x - (stage.compact ? 0.025 : 0)),
    y: stage.top + stage.height * (y - compactOffset),
    scale: interpolate(3) * stage.unit,
    roll: interpolate(4), yaw: interpolate(5), pitch: interpolate(6),
    towardLens,
  };
}

export function rotorAngles(time: number) {
  const flying = Math.max(0, Math.min(time, IMPACT_TIME));
  const after = Math.max(0, time - IMPACT_TIME);
  const inertia = 1 - Math.exp(-after * 4.1);
  return { main: flying * 38 - 4.5 * Math.max(0, flying - HIT_TIME) ** 2 + inertia * 6.8,
    tail: flying * -56 - inertia * 5.7 };
}

// One localized ignition, then expanding flame, then a slower column of smoke.
export function impactBurst(time: number) {
  const age = Math.max(0, time - IMPACT_TIME);
  return {
    age,
    flash: smooth(0, 0.034, age) * (1 - smooth(0.045, 0.22, age)),
    flame: smooth(0.022, 0.13, age) * (1 - smooth(0.36, 0.95, age)),
    smoke: smooth(0.09, 0.49, age) * (1 - smooth(1.67, SHOT_END - IMPACT_TIME - 0.07, age)),
  };
}

export function homeCrashCycle(elapsed: number) {
  const period = SHOT_END + REPLAY_PAUSE;
  const offset = Math.max(0, elapsed) % period;
  return { time: Math.min(offset, SHOT_END), wait: offset < SHOT_END ? 0 : period - offset };
}
