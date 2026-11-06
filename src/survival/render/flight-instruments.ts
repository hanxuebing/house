import { FLIGHT_FIELD, FLIGHT_HEIGHT, FLIGHT_WIDTH, type FlightFrame } from './flight-types';

const amber = '#f4b96f';
const amberLow = '#9e784b';
const teal = '#84b9a6';
const dim = '#48675f';
const grid = '#273b33';
const alert = '#ff8969';
const font = 'Consolas, "Cascadia Mono", "Microsoft YaHei", monospace';
const stages = [
  [0, 'TROPOSPHERE', '对流层'], [10, 'STRATOSPHERE', '平流层'],
  [20, 'MESOSPHERE', '中间层'], [30, 'THERMOSPHERE', '热层'],
  [45, 'EXOSPHERE', '外逸层'], [60, 'SPACE', '太空'],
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

function drawChassis(ctx: CanvasRenderingContext2D, fraction: number, color: string): void {
  const cx = 109, cy = 321;
  for (let x = 27; x <= 201; x += 12) line(ctx, x, 235, x, 417, '#1a2923');
  for (let y = 237; y <= 417; y += 12) line(ctx, 27, y, 201, y, '#1a2923');
  ctx.save();
  ctx.setLineDash([2, 4]);
  line(ctx, cx, 230, cx, 418, dim);
  ctx.restore();

  const stations = [
    { y: -70, span: 2, depth: 2 }, { y: -51, span: 15, depth: 8 },
    { y: -19, span: 25, depth: 12 }, { y: 37, span: 32, depth: 12 },
    { y: 55, span: 21, depth: 10 }, { y: 67, span: 16, depth: 7 },
  ];
  const ribs = stations.map(({ y, span, depth }) => [
    [cx - span, cy + y], [cx - span * .53 + depth, cy + y - depth],
    [cx + span * .53 + depth, cy + y - depth], [cx + span, cy + y],
    [cx + span * .53 - depth, cy + y + depth], [cx - span * .53 - depth, cy + y + depth],
  ]);
  ribs.forEach((rib, index) => {
    const lit = index / (ribs.length - 1) <= fraction;
    rib.forEach(([x, y], side) => {
      const [nx, ny] = rib[(side + 1) % rib.length];
      line(ctx, x, y, nx, ny, lit ? (side < 3 ? color : amberLow) : dim);
      if (index) {
        const [px, py] = ribs[index - 1][side];
        line(ctx, px, py, x, y, side < 4 ? amberLow : dim);
      }
    });
  });

  // Dashed construction lines align the wireframe with the marked sections.
  ctx.setLineDash([4, 3]);
  line(ctx, 37, cy - 19, 83, cy - 19, dim);
  line(ctx, 143, cy + 37, 195, cy + 37, dim);
  ctx.setLineDash([]);
  label(ctx, 'A', 28, cy - 15, 10, teal);
  label(ctx, 'B', 201, cy + 41, 10, teal, 'right');
  label(ctx, '船体结构示意', 24, 439, 12, teal);
  label(ctx, 'A / B', 203, 439, 11, dim, 'right');
}

function drawVehicle(ctx: CanvasRenderingContext2D, frame: FlightFrame, hullColor: string): void {
  const fraction = frame.maxHull > 0 ? Math.min(1, Math.max(0, frame.hull / frame.maxHull)) : 0;
  label(ctx, '01  VEHICLE', 23, 70, 13, amber);
  label(ctx, '船体余量', 23, 104, 15);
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
  drawChassis(ctx, fraction, hullColor);

  line(ctx, 23, 460, 203, 460, grid);
  label(ctx, 'THRUSTERS', 23, 483, 13, amber);
  label(ctx, digits(frame.thrusters), 23, 533, 38, amber, 'left', 101);
  label(ctx, '推进等级', 201, 529, 14, teal, 'right');
  line(ctx, 23, 556, 203, 556, grid);
  label(ctx, 'WASD / 方向键', 23, 582, 13, teal);
  label(ctx, '飞行操纵', 23, 600, 11, dim);
}

function drawAscentPath(ctx: CanvasRenderingContext2D, progress: number, time: number | null): void {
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
  ctx.strokeStyle = amber;
  ctx.globalAlpha = time === null ? .72 : .6 + .25 * Math.sin(time * 4);
  ctx.strokeRect(cursor - 5.5, heightAtCursor - 5.5, 11, 11);
  ctx.restore();
  line(ctx, x, y + height, x + width, y + height, dim);
  label(ctx, '上升阶段示意', x + width, y + 13, 11, teal, 'right');
}

function drawTelemetry(ctx: CanvasRenderingContext2D, frame: FlightFrame, time: number | null, hullColor: string): void {
  const altitude = Math.min(60, Math.max(0, frame.altitude));
  const stage = [...stages].reverse().find(([start]) => altitude >= start) ?? stages[0];
  label(ctx, '02  ASCENT PROFILE', 822, 70, 13, amber);
  label(ctx, `${digits(altitude)} / 60`, 822, 125, 37, amber);
  label(ctx, '上升阶段', 1118, 123, 14, teal, 'right');
  label(ctx, stage[1], 823, 148, 12, teal);
  label(ctx, stage[2], 1118, 148, 14, amber, 'right');
  drawAscentPath(ctx, altitude / 60, time);

  line(ctx, 822, 341, 1118, 341, grid);
  label(ctx, '03  POSITION VECTOR', 822, 368, 13, amber);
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
  cross(ctx, miniX + clampPosition(frame.x), miniY + clampPosition(frame.y), 3.5, amber);
  label(ctx, '飞行视场坐标', 823, 464, 12, teal);

  line(ctx, 822, 492, 1118, 492, grid);
  label(ctx, 'SYSTEM STATUS', 822, 519, 13, amber);
  const warning = frame.damage > .04 || frame.hull <= 0;
  const status = frame.hull <= 0 ? '船体失效' : warning ? '船体受击' : altitude >= 60 ? '抵达太空' : '上升中';
  ctx.fillStyle = warning ? hullColor : teal;
  ctx.fillRect(822, 540, 7, 7);
  label(ctx, status, 837, 549, 16, warning ? hullColor : teal);
  label(ctx, '飞行视场障碍', 822, 584, 13, teal);
  label(ctx, digits(frame.obstacles.length), 1118, 584, 16, amber, 'right');
}

/** The centre is reserved for the native collision view at all times. */
export function drawFlightInstruments(ctx: CanvasRenderingContext2D, frame: FlightFrame, motionTime: number): void {
  const { x, y, size } = FLIGHT_FIELD;
  const time = frame.motion ? motionTime : null;
  const hullColor = frame.damage > .04 || frame.hull <= 0 ? alert : amber;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, FLIGHT_WIDTH, FLIGHT_HEIGHT);
  ctx.rect(x, y, size, size);
  ctx.clip('evenodd');
  const background = ctx.createLinearGradient(0, 0, 0, FLIGHT_HEIGHT);
  background.addColorStop(0, '#111511');
  background.addColorStop(.5, '#090e0d');
  background.addColorStop(1, '#101410');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, FLIGHT_WIDTH, FLIGHT_HEIGHT);

  ctx.lineWidth = 1;
  line(ctx, 17, 40, FLIGHT_WIDTH - 17, 40, amberLow);
  line(ctx, 17, 612, FLIGHT_WIDTH - 17, 612, amberLow);
  ctx.strokeStyle = grid;
  ctx.strokeRect(16.5, 49.5, 192, 554);
  ctx.strokeRect(811.5, 49.5, 316, 554);
  for (let i = 0; i <= 28; i++) {
    const ty = y + i * size / 28;
    const span = i % 7 === 0 ? 8 : 4;
    line(ctx, x - span - 3, ty, x - 3, ty, i % 7 === 0 ? amberLow : dim);
    line(ctx, x + size + 3, ty, x + size + span + 3, ty, i % 7 === 0 ? amberLow : dim);
  }

  label(ctx, 'DISTRICT 17', 20, 28, 23, amber);
  label(ctx, '//  ASCENT TELEMETRY', 212, 27, 15, teal);
  label(ctx, '飞行仪表', 1125, 27, 14, amber, 'right');
  drawVehicle(ctx, frame, hullColor);
  drawTelemetry(ctx, frame, time, hullColor);

  label(ctx, 'D17 / FLIGHT CONTROL', 22, 631, 11, teal);
  label(ctx, '原生飞行遥测', 573, 631, 11, dim, 'center');
  label(ctx, 'ASCENT / 700 × 700', 1124, 631, 11, teal, 'right');

  // Subtle phosphor detail stays behind a stationary, readable instrument face.
  ctx.fillStyle = 'rgba(0, 0, 0, .12)';
  for (let row = 3; row < FLIGHT_HEIGHT; row += 4) ctx.fillRect(0, row, FLIGHT_WIDTH, 1);
  if (time !== null) {
    const sweepY = 51 + ((time * 22) % 548);
    ctx.fillStyle = 'rgba(118, 187, 152, .045)';
    ctx.fillRect(17, sweepY, 191, 2);
    ctx.fillRect(812, sweepY, 315, 2);
  }
  ctx.restore();
}
