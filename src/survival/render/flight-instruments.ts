import { message, type Locale } from '@district17/survival-engine';
import { getFlightLayout, FLIGHT_WIDTH, type FlightFrame, type FlightLayout } from './flight-types';

const amber = '#f4b96f';
const amberLow = '#9e784b';
const teal = '#84b9a6';
const dim = '#48675f';
const grid = '#273b33';
const alert = '#ff8969';
const font = 'Consolas, "Cascadia Mono", "Microsoft YaHei", monospace';
const stages = [
  [0, 'troposphere'], [10, 'stratosphere'], [20, 'mesosphere'],
  [30, 'thermosphere'], [45, 'exosphere'], [60, 'space'],
] as const;

function label(ctx: CanvasRenderingContext2D, value: string, x: number, y: number,
  size: number, color = teal, align: CanvasTextAlign = 'left', maxWidth?: number): void {
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${size}px ${font}`;
  ctx.fillStyle = color;
  if (maxWidth === undefined) ctx.fillText(value, x, y);
  else ctx.fillText(value, x, y, maxWidth);
}

function line(ctx: CanvasRenderingContext2D, x: number, y: number, tx: number, ty: number, color = grid): void {
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tx, ty);
  ctx.stroke();
}

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  line(ctx, x - radius, y, x + radius, y, color);
  line(ctx, x, y - radius, x, y + radius, color);
}

function digits(value: number): string {
  return Math.round(value).toString().padStart(2, '0');
}

function drawChassis(ctx: CanvasRenderingContext2D, fraction: number, color: string, time: number | null, locale: Locale): void {
  const cx = 109, cy = 321;
  for (let x = 27; x <= 201; x += 12) line(ctx, x, 235, x, 417, '#1a2923');
  for (let y = 237; y <= 417; y += 12) line(ctx, 27, y, 201, y, '#1a2923');
  const scanY = time === null ? null : 235 + ((time * 26) % 182);
  if (scanY !== null) {
    ctx.save();
    ctx.beginPath(); ctx.rect(24, 230, 181, 192); ctx.clip();
    const scan = ctx.createLinearGradient(0, scanY - 24, 0, scanY + 8);
    scan.addColorStop(0, '#84b9a600'); scan.addColorStop(.78, '#84b9a61e'); scan.addColorStop(1, '#84b9a600');
    ctx.fillStyle = scan; ctx.fillRect(24, scanY - 24, 181, 32);
    line(ctx, 26, scanY, 202, scanY, '#9bd7bd70');
    ctx.restore();
  }
  ctx.save();
  ctx.setLineDash([2, 4]);
  line(ctx, cx, 230, cx, 418, dim);
  ctx.restore();

  const stations = [
    { y: -70, span: 2, depth: 2 }, { y: -51, span: 15, depth: 8 },
    { y: -19, span: 25, depth: 12 }, { y: 37, span: 32, depth: 12 },
    { y: 55, span: 21, depth: 10 }, { y: 67, span: 16, depth: 7 },
  ];
  // A slow diagnostic turntable is independent of the live ship's steering.
  const yaw = .55 + (time === null ? 0 : time * Math.PI / 12);
  const pitch = .16 + (time === null ? 0 : Math.sin(time * .48) * .08);
  const ribs = stations.map(({ y, span, depth }) => Array.from({ length: 8 }, (_, side) => {
    const angle = side * Math.PI / 4;
    const localX = Math.cos(angle) * span * 1.4, localZ = Math.sin(angle) * depth * 1.9;
    const rotatedX = localX * Math.cos(yaw) + localZ * Math.sin(yaw);
    const rotatedZ = -localX * Math.sin(yaw) + localZ * Math.cos(yaw);
    const rotatedY = y * Math.cos(pitch) - rotatedZ * Math.sin(pitch);
    const depthAtPoint = y * Math.sin(pitch) + rotatedZ * Math.cos(pitch);
    const perspective = 300 / (300 + depthAtPoint);
    return { x: cx + rotatedX * perspective, y: cy + rotatedY * perspective, z: depthAtPoint };
  }));
  ribs.forEach((rib, index) => {
    const lit = index / (ribs.length - 1) <= fraction;
    rib.forEach((point, side) => {
      const next = rib[(side + 1) % rib.length];
      const scanned = scanY !== null && Math.abs((point.y + next.y) / 2 - scanY) < 13;
      const ink = !lit ? dim : scanned ? '#e0efc0' : (point.z + next.z) / 2 < 0 ? color : amberLow;
      line(ctx, point.x, point.y, next.x, next.y, ink);
      if (index) {
        const previous = ribs[index - 1][side];
        line(ctx, previous.x, previous.y, point.x, point.y, scanned && lit ? '#84b9a6b0' : point.z < 0 ? amberLow : dim);
      }
    });
  });

  if (time !== null) {
    const pulse = (time * .35) % 1;
    ctx.save();
    ctx.strokeStyle = `rgba(132,185,166,${.3 * (1 - pulse)})`;
    ctx.setLineDash([2, 5]);
    ctx.beginPath(); ctx.ellipse(cx, 401, 38 + pulse * 32, 5 + pulse * 9, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Dashed construction lines align the wireframe with the marked sections.
  ctx.setLineDash([4, 3]);
  line(ctx, 37, cy - 19, 83, cy - 19, dim);
  line(ctx, 143, cy + 37, 195, cy + 37, dim);
  ctx.setLineDash([]);
  label(ctx, 'A', 28, cy - 15, 10, teal);
  label(ctx, 'B', 201, cy + 41, 10, teal, 'right');
  label(ctx, message(locale, 'ui.flight.hud.chassis'), 24, 439, 12, teal);
  label(ctx, 'A / B', 203, 439, 11, dim, 'right');
}

function drawVehicle(ctx: CanvasRenderingContext2D, frame: FlightFrame, hullColor: string, time: number | null, locale: Locale): void {
  const fraction = frame.maxHull > 0 ? Math.min(1, Math.max(0, frame.hull / frame.maxHull)) : 0;
  label(ctx, message(locale, 'ui.flight.hud.vehicle'), 23, 70, 13, amber);
  label(ctx, message(locale, 'ui.flight.hud.hull'), 23, 104, 15);
  label(ctx, digits(frame.hull), 20, 163, 54, hullColor, 'left', 112);
  label(ctx, `/ ${digits(frame.maxHull)}`, 201, 159, 20, amberLow, 'right', 66);
  const segments = 16;
  for (let i = 0; i < segments; i++) {
    const x = 23 + i * 11.15;
    const filled = Math.min(1, Math.max(0, fraction * segments - i));
    ctx.fillStyle = '#30271b';
    ctx.fillRect(x, 181, 8, 12);
    if (filled) {
      ctx.fillStyle = hullColor;
      ctx.fillRect(x, 181, 8 * filled, 12);
    }
  }
  label(ctx, '0', 23, 211, 10, dim);
  label(ctx, '100%', 201, 211, 10, dim, 'right');
  drawChassis(ctx, fraction, hullColor, time, locale);

  line(ctx, 23, 460, 203, 460, grid);
  label(ctx, message(locale, 'ui.flight.hud.thrusters'), 23, 483, 13, amber);
  label(ctx, digits(frame.thrusters), 23, 533, 38, amber, 'left', 101);
  label(ctx, message(locale, 'ui.flight.hud.thrusterLevel'), 201, 529, 14, teal, 'right');
  // Engine activity is an optical trace; the upgrade readout remains native.
  if (time !== null) {
    ctx.save();
    ctx.beginPath(); ctx.rect(135, 487, 66, 27); ctx.clip();
    for (let i = 0; i < 12; i++) {
      const power = .25 + .75 * (.5 + .5 * Math.sin(time * 2.7 - i * .72));
      ctx.fillStyle = `rgba(132,185,166,${.2 + power * .45})`;
      ctx.fillRect(136 + i * 5.6, 514 - power * 22, 2.5, power * 22);
    }
    ctx.restore();
  }
  line(ctx, 23, 556, 203, 556, grid);
  label(ctx, message(locale, 'ui.flight.hud.input'), 23, 582, 13, teal);
  label(ctx, message(locale, 'ui.flight.hud.controls'), 23, 600, 11, dim);
}

function drawAscentPath(ctx: CanvasRenderingContext2D, progress: number, time: number | null, locale: Locale): void {
  const x = 828, y = 165, width = 285, height = 137;
  for (let gx = x; gx <= x + width; gx += 19) line(ctx, gx, y, gx, y + height, '#1b2d26');
  for (let gy = y; gy <= y + height; gy += 17) line(ctx, x, gy, x + width, gy, '#1b2d26');
  const px = (t: number) => x + 9 + t * (width - 18);
  const py = (t: number) => y + height - 18 - 98 * Math.sin(t * Math.PI * .44) ** 1.38;
  ctx.save();
  ctx.setLineDash([3, 5]);
  ctx.strokeStyle = dim;
  ctx.beginPath();
  ctx.moveTo(px(0), py(0));
  for (let i = 1; i <= 60; i++) ctx.lineTo(px(i / 60), py(i / 60));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = amber;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(px(0), py(0));
  for (let i = 1; i < progress * 60; i++) ctx.lineTo(px(i / 60), py(i / 60));
  ctx.lineTo(px(progress), py(progress));
  ctx.stroke();
  ctx.lineWidth = 1;
  for (const [stage] of stages) {
    const t = stage / 60;
    ctx.fillStyle = progress >= t ? amber : teal;
    ctx.fillRect(px(t) - 1.5, py(t) - 1.5, 3, 3);
    label(ctx, digits(stage), px(t), y + height + 15, 11, dim, 'center');
  }
  const cursor = px(progress), heightAtCursor = py(progress);
  // Projection lines identify the real ascent sample without inventing new data.
  ctx.strokeStyle = '#84b9a644';
  ctx.setLineDash([2, 4]);
  line(ctx, x + 1, heightAtCursor, cursor, heightAtCursor, '#84b9a644');
  line(ctx, cursor, heightAtCursor, cursor, y + height, '#84b9a644');
  ctx.setLineDash([]);
  ctx.strokeStyle = amber;
  ctx.globalAlpha = time === null ? .72 : .6 + .25 * Math.sin(time * 4);
  ctx.strokeRect(cursor - 5.5, heightAtCursor - 5.5, 11, 11);
  if (time !== null) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
    const sweepX = x + ((time * 30) % width);
    const sweep = ctx.createLinearGradient(sweepX - 25, 0, sweepX + 1, 0);
    sweep.addColorStop(0, '#84b9a600'); sweep.addColorStop(1, '#84b9a61b');
    ctx.fillStyle = sweep; ctx.fillRect(sweepX - 25, y, 26, height);
    for (let i = 0; i < 5; i++) {
      const t = (((time * .16 - i * .025) % 1 + 1) % 1) * progress;
      ctx.globalAlpha = .8 - i * .13;
      ctx.fillStyle = i ? teal : '#ffe0a0';
      ctx.beginPath(); ctx.arc(px(t), py(t), i ? 1.6 : 2.4, 0, Math.PI * 2); ctx.fill();
    }
    const pulse = (time * .65) % 1;
    ctx.globalAlpha = (1 - pulse) * .45;
    ctx.strokeStyle = amber;
    ctx.beginPath(); ctx.arc(cursor, heightAtCursor, 7 + pulse * 13, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  line(ctx, x, y + height, x + width, y + height, dim);
  label(ctx, message(locale, 'ui.flight.hud.ascentPath'), x + width, y + 13, 11, teal, 'right');
}

function drawTelemetry(ctx: CanvasRenderingContext2D, frame: FlightFrame, time: number | null, hullColor: string, locale: Locale): void {
  const altitude = Math.min(60, Math.max(0, frame.altitude));
  const stage = [...stages].reverse().find(([start]) => altitude >= start) ?? stages[0];
  label(ctx, message(locale, 'ui.flight.hud.ascent'), 822, 70, 13, amber);
  label(ctx, `${digits(altitude)} / 60`, 822, 125, 37, amber);
  label(ctx, message(locale, 'ui.flight.hud.ascentStage'), 1118, 123, 14, teal, 'right');
  label(ctx, message(locale, `ui.flight.band.${stage[1]}`), 823, 148, 12, teal);
  label(ctx, message(locale, `ui.flight.layer.${stage[1]}`), 1118, 148, 14, amber, 'right');
  drawAscentPath(ctx, altitude / 60, time, locale);

  line(ctx, 822, 341, 1118, 341, grid);
  label(ctx, message(locale, 'ui.flight.hud.positionVector'), 822, 368, 13, amber);
  label(ctx, 'X', 823, 398, 13, teal);
  label(ctx, String(Math.round(frame.x)).padStart(3, '0'), 823, 435, 32, amber);
  label(ctx, 'Y', 912, 398, 13, teal);
  label(ctx, String(Math.round(frame.y)).padStart(3, '0'), 912, 435, 32, amber);

  const miniX = 1026, miniY = 378, miniSize = 92;
  ctx.strokeStyle = grid;
  ctx.strokeRect(miniX, miniY, miniSize, miniSize);
  for (let i = 1; i < 4; i++) {
    const d = miniSize * i / 4;
    line(ctx, miniX + d, miniY, miniX + d, miniY + miniSize);
    line(ctx, miniX, miniY + d, miniX + miniSize, miniY + d);
  }
  const clampPosition = (value: number) => 3 + (miniSize - 6) * Math.min(1, Math.max(0, value / 700));
  const positionX = miniX + clampPosition(frame.x), positionY = miniY + clampPosition(frame.y);
  if (time !== null) {
    ctx.save();
    ctx.beginPath(); ctx.rect(miniX, miniY, miniSize, miniSize); ctx.clip();
    const centerX = miniX + miniSize / 2, centerY = miniY + miniSize / 2;
    const angle = time * .75;
    const beam = ctx.createRadialGradient(centerX, centerY, 3, centerX, centerY, miniSize * .65);
    beam.addColorStop(0, '#84b9a63b'); beam.addColorStop(1, '#84b9a600');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, miniSize * .7, angle - .5, angle); ctx.closePath(); ctx.fill();
    line(ctx, centerX, centerY, centerX + Math.cos(angle) * miniSize, centerY + Math.sin(angle) * miniSize, '#84b9a65c');
    const pulse = (time * .55) % 1;
    ctx.strokeStyle = `rgba(244,185,111,${(1 - pulse) * .5})`;
    ctx.beginPath(); ctx.arc(positionX, positionY, 4 + pulse * 20, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  cross(ctx, positionX, positionY, 3.5, amber);
  label(ctx, message(locale, 'ui.flight.hud.coordinates'), 823, 464, 12, teal);

  line(ctx, 822, 492, 1118, 492, grid);
  label(ctx, message(locale, 'ui.flight.hud.systemStatus'), 822, 519, 13, amber);
  const warning = frame.damage > .04 || frame.hull <= 0;
  const status = frame.hull <= 0 ? 'ui.flight.status.failed' : warning ? 'ui.flight.status.damaged'
    : altitude >= 60 ? 'ui.flight.status.space' : 'ui.flight.status.ascent';
  ctx.save();
  ctx.fillStyle = warning ? hullColor : teal;
  ctx.globalAlpha = time === null ? 1 : .6 + .4 * (.5 + .5 * Math.sin(time * 2.8));
  ctx.fillRect(822, 540, 7, 7);
  ctx.restore();
  label(ctx, message(locale, status), 837, 549, 16, warning ? hullColor : teal);
  if (time !== null) {
    for (let i = 0; i < 5; i++) {
      const amplitude = 3 + 8 * (.5 + .5 * Math.sin(time * 2.4 - i * .65));
      line(ctx, 1082 + i * 7, 544 - amplitude / 2, 1082 + i * 7, 544 + amplitude / 2, '#84b9a680');
    }
  }
  label(ctx, message(locale, 'ui.flight.hud.obstacles'), 822, 584, 13, teal);
  label(ctx, digits(frame.obstacles.length), 1118, 584, 16, amber, 'right');
}

/** The centre is reserved for the native collision view at all times. */
export function drawFlightInstruments(ctx: CanvasRenderingContext2D, frame: FlightFrame, motionTime: number, layout: FlightLayout = getFlightLayout(), locale: Locale = 'zh-Hans'): void {
  const { width, height, field } = layout;
  const { x, y } = field;
  const rightOffset = width - FLIGHT_WIDTH;
  const instrumentOffset = y - 49;
  const time = frame.motion ? motionTime : null;
  const hullColor = frame.damage > .04 || frame.hull <= 0 ? alert : amber;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.rect(x, y, field.width, field.height);
  ctx.clip('evenodd');
  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, '#111511');
  background.addColorStop(.5, '#090e0d');
  background.addColorStop(1, '#101410');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  ctx.lineWidth = 1;
  ctx.strokeStyle = grid;
  ctx.strokeRect(16.5, y + .5, 192, field.height);
  ctx.strokeRect(811.5 + rightOffset, y + .5, 316, field.height);
  for (let i = 0; i <= 28; i++) {
    const ty = y + i * field.height / 28;
    const span = i % 7 === 0 ? 8 : 4;
    line(ctx, x - span - 3, ty, x - 3, ty, i % 7 === 0 ? amberLow : dim);
    line(ctx, x + field.width + 3, ty, x + field.width + span + 3, ty, i % 7 === 0 ? amberLow : dim);
  }

  ctx.save();
  ctx.translate(0, instrumentOffset);
  drawVehicle(ctx, frame, hullColor, time, locale);
  ctx.restore();
  ctx.save();
  ctx.translate(rightOffset, instrumentOffset);
  drawTelemetry(ctx, frame, time, hullColor, locale);
  ctx.restore();

  // Subtle phosphor detail stays behind a stationary, readable instrument face.
  ctx.fillStyle = 'rgba(0, 0, 0, .12)';
  for (let row = 3; row < height; row += 4) ctx.fillRect(0, row, width, 1);
  if (time !== null) {
    const sweepY = y + 2 + ((time * 22) % (field.height - 12));
    ctx.fillStyle = 'rgba(118, 187, 152, .045)';
    ctx.fillRect(17, sweepY, 191, 2);
    ctx.fillRect(812 + rightOffset, sweepY, 315, 2);
  }
  ctx.restore();
}
