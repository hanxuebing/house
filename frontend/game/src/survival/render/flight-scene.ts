import { getFlightLayout, type FlightFrame, type FlightLayout, type FlightObstacle } from './flight-types';

type Point = readonly [number, number];

const GAME_SIZE = 700;
const LAUNCH_SECONDS = 1.3;
const SHIP: readonly Point[] = [
  [0, -23], [7, -12], [10, -1], [23, 12], [24, 18], [12, 16],
  [8, 21], [-8, 21], [-12, 16], [-24, 18], [-23, 12], [-10, -1], [-7, -12],
];
const HULL_LINES: readonly (readonly Point[])[] = [
  [[0, -23], [0, 17]], [[-7, -12], [0, -7], [7, -12]],
  [[-10, -1], [-8, 15], [8, 15], [10, -1]],
  [[-22, 12], [-8, 15], [-12, 16]], [[22, 12], [8, 15], [12, 16]],
  [[-23, 12], [-10, 5], [-8, 15]], [[23, 12], [10, 5], [8, 15]],
];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const fract = (value: number) => value - Math.floor(value);
const mix = (from: number, to: number, t: number) => from + (to - from) * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[], close = false): void {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  if (close) ctx.closePath();
}

function segment(ctx: CanvasRenderingContext2D, x: number, y: number, xx: number, yy: number): void {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(xx, yy); ctx.stroke();
}

function stars(ctx: CanvasRenderingContext2D, size: number, time: number): void {
  for (let i = 1; i <= 156; i++) {
    const depth = i % 4;
    const x = fract(i * .6180339887) * size;
    const y = fract(i * .4142135624 + time * (.005 + depth * .004)) * size;
    ctx.fillStyle = depth === 0 ? '#c6c39579' : depth === 1 ? '#60a2925e' : '#a8a38a49';
    ctx.fillRect(x, y, depth === 0 ? 1.35 : .8, depth === 0 ? 1.35 : .8);
    if (i % 31 === 0) {
      ctx.strokeStyle = '#a1b19348'; ctx.lineWidth = .7;
      segment(ctx, x - 2.5, y, x + 2.5, y);
      segment(ctx, x, y - 2.5, x, y + 2.5);
    }
  }
}

function horizon(ctx: CanvasRenderingContext2D, size: number, y: number, strength: number): void {
  ctx.save();
  const glow = ctx.createLinearGradient(0, y - 18, 0, y + 111);
  glow.addColorStop(0, '#cb6d3500');
  glow.addColorStop(.18, '#bd5b252c');
  glow.addColorStop(.43, '#8f472522');
  glow.addColorStop(1, '#301b1100');
  ctx.globalAlpha = strength;
  ctx.fillStyle = glow;
  ctx.fillRect(0, y - 18, size, 130);
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = i === 0 ? '#d68a4f9c' : '#a55f353d';
    ctx.lineWidth = i === 0 ? 1.05 : .7;
    const height = y + i * (3 + i * 1.2);
    ctx.beginPath();
    ctx.moveTo(-20, height + 32 + i);
    ctx.quadraticCurveTo(size / 2, height - 38, size + 20, height + 32 + i);
    ctx.stroke();
  }
  ctx.restore();
}

/** Wireframe terrain and flight lanes use the same projective distance. */
function corridor(ctx: CanvasRenderingContext2D, size: number, y: number, scroll: number, orbit: number): void {
  const center = size / 2;
  const point = (lane: number, depth: number, ridge = 0): Point => {
    const perspective = depth ** 1.78;
    return [center + lane * perspective * size * .13, y + (size - y + 56) * perspective - ridge * perspective];
  };
  ctx.save();
  ctx.lineWidth = .85;
  for (let lane = -11; lane <= 11; lane++) {
    ctx.strokeStyle = lane % 3 === 0 ? '#ab754855' : '#6c826439';
    const [x, yy] = point(lane, 1);
    segment(ctx, center, y, x, yy);
  }
  for (let row = 0; row < 17; row++) {
    const depth = (row + fract(scroll)) / 17;
    const [left, yy] = point(-13, depth), [right] = point(13, depth);
    ctx.strokeStyle = row % 4 === 0 ? '#a2754f6a' : '#56725a46';
    segment(ctx, left, yy, right, yy);
  }
  // Sparse triangular elevation meshes live outside the central flight corridor.
  const ground = (lane: number, depth: number) => {
    const amplitude = 1 - orbit * .54;
    const side = Math.abs(lane);
    const ridge = Math.max(0, Math.sin(side * .78 + depth * 16) * .55 + Math.cos(side * 1.47 - depth * 9) * .37);
    return point(lane, depth, ridge * Math.min(51, side * 5) * amplitude);
  };
  for (const side of [-1, 1]) {
    for (let lane = 3; lane < 12; lane++) {
      for (let row = 3; row < 12; row++) {
        const near = (row + fract(scroll * .7)) / 12;
        const far = near + 1 / 12;
        const a = ground(lane * side, near), b = ground((lane + 1) * side, near);
        const c = ground(lane * side, far), d = ground((lane + 1) * side, far);
        ctx.strokeStyle = (lane + row) % 4 === 0 ? '#be76496b' : '#ae744e49';
        trace(ctx, [a, b, c, a]); ctx.stroke();
        trace(ctx, [b, d, c]); ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function fieldMarks(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.strokeStyle = '#a66d4b8f'; ctx.lineWidth = .9;
  for (const [x, y, dx, dy] of [[12, 12, 1, 1], [width - 12, 12, -1, 1], [12, height - 12, 1, -1], [width - 12, height - 12, -1, -1]]) {
    trace(ctx, [[x + dx * 23, y], [x, y], [x, y + dy * 23]]); ctx.stroke();
  }
  ctx.strokeStyle = '#a07c5070';
  for (let i = 1; i < 20; i++) {
    const atX = width * i / 20, atY = height * i / 20, length = i % 5 === 0 ? 9 : 4;
    segment(ctx, atX, 0, atX, length);
    segment(ctx, atX, height, atX, height - length);
    segment(ctx, 0, atY, length, atY);
    segment(ctx, width, atY, width - length, atY);
  }
}

function tubeGrain(ctx: CanvasRenderingContext2D, size: number, time: number, motion: boolean): void {
  ctx.fillStyle = '#00000018';
  for (let y = 2; y < size; y += 4) ctx.fillRect(0, y, size, 1);
  for (let i = 0; i < 84; i++) {
    const seed = i + Math.floor(time * 10) * 29;
    ctx.fillStyle = i % 7 ? '#b8ad8a17' : '#dbc89933';
    ctx.fillRect(fract(seed * .754877666) * size, fract(seed * .569840296) * size, i % 7 ? .65 : 1.8, .75);
  }
  if (!motion) return;
  const y = fract(time * .17) * (size + 46) - 23;
  const band = ctx.createLinearGradient(0, y - 22, 0, y + 5);
  band.addColorStop(0, '#e5b47a00'); band.addColorStop(.86, '#e5b47a0b'); band.addColorStop(1, '#e5b47a00');
  ctx.fillStyle = band; ctx.fillRect(0, y - 22, size, 27);
}

function drawObstacle(ctx: CanvasRenderingContext2D, obstacle: FlightObstacle, scaleX: number, scaleY: number, motion: boolean): void {
  const identity = obstacle.symbol.charCodeAt(0) || 35;
  const w = Math.max(12, obstacle.width * scaleX), h = Math.max(13, obstacle.height * scaleY);
  const sides = 6 + identity % 3;
  const outline: Point[] = [];
  for (let i = 0; i < sides; i++) {
    // Rotate inside the projected native bounds, rather than rotating a stretched canvas.
    const angle = i / sides * Math.PI * 2 + (motion ? obstacle.angle : 0);
    const radius = .74 + fract((identity + i * 7) * .618033989) * .25;
    outline.push([Math.cos(angle) * w / 2 * radius, Math.sin(angle) * h / 2 * radius]);
  }
  ctx.save();
  ctx.translate((obstacle.x + obstacle.width / 2) * scaleX, (obstacle.y + obstacle.height / 2) * scaleY);
  ctx.lineJoin = 'round';
  trace(ctx, outline, true);
  ctx.fillStyle = '#1c130f'; ctx.fill();
  ctx.strokeStyle = '#e4a267'; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.strokeStyle = '#9c603f'; ctx.lineWidth = .8;
  const center: Point = [w * .07, -h * .13];
  for (let i = 0; i < sides; i += 2) {
    trace(ctx, [outline[i], center, outline[(i + 2) % sides]]); ctx.stroke();
  }
  ctx.restore();
}

function engines(ctx: CanvasRenderingContext2D, boost: number, time: number): void {
  const extension = 13 + boost * 32 + Math.sin(time * 31) * 3;
  const burn = ctx.createLinearGradient(0, 19, 0, 23 + extension);
  burn.addColorStop(0, '#f3cd8d'); burn.addColorStop(.28, '#e483427d'); burn.addColorStop(1, '#e4834200');
  for (const x of [-7, 7]) {
    ctx.fillStyle = burn;
    trace(ctx, [[x - 3, 20], [x + 3, 20], [x, 23 + extension]], true); ctx.fill();
    ctx.strokeStyle = '#80d5bd70'; ctx.lineWidth = .7;
    segment(ctx, x, 24, x + Math.sin(time * 16 + x) * 2, 27 + extension * .64);
  }
  ctx.strokeStyle = '#b7794b68';
  for (let i = 0; i < 7; i++) {
    const age = fract(time * 1.6 + i / 7);
    const x = (i % 2 ? -7 : 7) + (age * 8) * Math.sin(i * 2.5);
    ctx.globalAlpha = 1 - age;
    segment(ctx, x, 26 + age * extension, x, 28 + age * extension + boost * 3);
  }
  ctx.globalAlpha = 1;
}

function drawShip(ctx: CanvasRenderingContext2D, frame: FlightFrame, scaleX: number, scaleY: number, launch: number, time: number): void {
  const x = frame.x * scaleX, y = frame.y * scaleY;
  const boost = 1 - launch;
  if (frame.motion && launch < 1) {
    // The launch pad slips away beneath a craft still centred on its native position.
    ctx.save(); ctx.globalAlpha = boost * .74;
    ctx.strokeStyle = '#e8a764'; ctx.lineWidth = .85; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.ellipse(x, y + 13 + launch * 28, 28 + launch * 23, 12 + launch * 12, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(frame.motion ? clamp(frame.bank, -1, 1) * .28 : 0);
  const lift = mix(.79, 1, launch);
  ctx.scale(lift, lift);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (frame.motion) engines(ctx, boost, time);
  trace(ctx, SHIP, true);
  ctx.fillStyle = '#100f0e'; ctx.fill();
  ctx.lineWidth = 1.45;
  ctx.shadowColor = '#ef9a56'; ctx.shadowBlur = 7;
  ctx.strokeStyle = frame.motion && frame.damage > .2 ? '#ffb38b' : '#ffd18a'; ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#bd8b52'; ctx.lineWidth = .85;
  for (const line of HULL_LINES) { trace(ctx, line); ctx.stroke(); }
  trace(ctx, [[0, -15], [4, -6], [4, 1], [-4, 1], [-4, -6]], true);
  ctx.fillStyle = '#14312b'; ctx.fill(); ctx.strokeStyle = '#8dd7bd'; ctx.stroke();
  ctx.strokeStyle = '#96e1ca'; ctx.lineWidth = 1.1;
  segment(ctx, -11, 12, -17, 13); segment(ctx, 11, 12, 17, 13);
  segment(ctx, -9, 19, -4, 19); segment(ctx, 4, 19, 9, 19);
  // A bright transponder pin makes the native collision centre readable.
  ctx.fillStyle = '#fff1bc'; ctx.fillRect(-.75, -.75, 1.5, 1.5);
  ctx.restore();
}

export function drawFlightScene(ctx: CanvasRenderingContext2D, frame: FlightFrame, motionTime: number, layout: FlightLayout = getFlightLayout()): void {
  const { x, y, width, height } = layout.field;
  const scaleX = width / GAME_SIZE, scaleY = height / GAME_SIZE;
  const size = height;
  const time = frame.motion ? motionTime : 0;
  const launch = frame.motion ? easeOut(clamp(frame.elapsed / LAUNCH_SECONDS, 0, 1)) : 1;
  const orbit = frame.motion ? clamp(frame.altitude / 60, 0, 1) : 0;
  const horizonY = size * mix(.58, .34 - orbit * .08, launch);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
  ctx.translate(x, y);

  // The distant corridor expands independently of the ship and obstacle projection.
  ctx.save();
  ctx.scale(width / size, 1);
  ctx.fillStyle = '#090d0c'; ctx.fillRect(0, 0, size, size);
  stars(ctx, size, time);
  horizon(ctx, size, horizonY, 1 - orbit * .32);
  corridor(ctx, size, horizonY, time * (1 + frame.thrusters * .045) + launch * 4, orbit);
  const vignette = ctx.createRadialGradient(size / 2, size * .49, size * .26, size / 2, size * .49, size * .72);
  vignette.addColorStop(0, '#00000000'); vignette.addColorStop(1, '#020303a6');
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, size, size);
  tubeGrain(ctx, size, time, frame.motion);
  ctx.restore();
  fieldMarks(ctx, width, height);
  for (const obstacle of frame.obstacles) drawObstacle(ctx, obstacle, scaleX, scaleY, frame.motion);
  drawShip(ctx, frame, scaleX, scaleY, launch, time);
  if (frame.motion && frame.damage > 0) {
    ctx.strokeStyle = `rgba(245, 107, 63, ${clamp(frame.damage, 0, 1) * .75})`;
    ctx.lineWidth = 3; ctx.strokeRect(2, 2, width - 4, height - 4);
  }
  ctx.restore();
}
