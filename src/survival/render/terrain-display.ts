import type { TerrainCell, TerrainFrame } from '../domain/terrain';

export const TERRAIN_WIDTH = 1144;
export const TERRAIN_HEIGHT = 580;

export interface TerrainDisplayOptions {
  motion?: boolean;
  zoom?: number;
  hover?: [number, number] | null;
}

const C = {
  black: '#020906', grid: '#102a20', line: '#315c40', dim: '#65856a',
  text: '#b3d7a1', jade: '#8bc998', cyan: '#6bc4bc', amber: '#f0c36a',
};
const FONT = 'Consolas, "Courier New", monospace';
const MAP = { x: 190, y: 44, side: 476 };
const RIGHT = { x: 698, width: 424 };
const pad = (n: number) => String(Math.round(n)).padStart(2, '0');
const hash = (x: number, y: number) => ((x * 73 + y * 137 + x * y * 19) % 97) / 97;

/** Read-only cartography: source terrain and simulation remain authoritative. */
export class TerrainDisplay {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly plate: HTMLCanvasElement;
  private readonly ink: CanvasRenderingContext2D;
  private signature = '';
  private origin: [number, number] = [0, 0];
  private count = 61;
  private pitch = MAP.side / 61;
  private size = 61;
  private disposed = false;
  private lastPosition: [number, number] = [30, 30];
  private moveTime = 0;
  private readonly discovered = new Map<string, number>();
  private lastVisible = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    const plate = canvas.ownerDocument.createElement('canvas');
    const ink = plate.getContext('2d');
    if (!ctx || !ink) throw new Error('Terrain display requires a 2D canvas.');
    canvas.width = plate.width = TERRAIN_WIDTH;
    canvas.height = plate.height = TERRAIN_HEIGHT;
    this.ctx = ctx; this.plate = plate; this.ink = ink;
    this.ctx.imageSmoothingEnabled = false;
  }

  private text(ctx: CanvasRenderingContext2D, content: string, x: number, y: number, color = C.text, size = 11): void {
    ctx.font = `${size}px ${FONT}`; ctx.fillStyle = color;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.fillText(content, x, y);
  }

  private line(ctx: CanvasRenderingContext2D, x: number, y: number, xx: number, yy: number, color = C.line): void {
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(x + .5, y + .5); ctx.lineTo(xx + .5, yy + .5); ctx.stroke();
  }

  private box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.strokeStyle = C.line; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 7, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - 7);
    ctx.lineTo(x + w - 7, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + 7); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = C.jade;
    for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(px, py + dy * 13); ctx.lineTo(px, py + dy * 3); ctx.lineTo(px + dx * 13, py + dy * 3); ctx.stroke();
    }
  }

  private point(x: number, y: number): [number, number] {
    return [MAP.x + (x - this.origin[0] + .5) * this.pitch, MAP.y + (y - this.origin[1] + .5) * this.pitch];
  }

  private inView(x: number, y: number): boolean {
    return x >= this.origin[0] && y >= this.origin[1] && x < this.origin[0] + this.count && y < this.origin[1] + this.count;
  }

  private cellColor(cell: TerrainCell): string {
    if (cell.landmark) return cell.tile === 'A' ? C.amber : '#c0d99d';
    if (cell.kind === 'marsh') return '#74bdba';
    if (cell.kind === 'road') return '#aaa97a';
    if (cell.kind === 'mountain' || cell.elevation > 760) return '#aec8ab';
    if (cell.kind === 'forest') return '#71a270';
    if (cell.kind === 'plain') return '#87a76c';
    return '#557a5f';
  }

  private glyph(ctx: CanvasRenderingContext2D, cell: TerrainCell, frame: TerrainFrame): void {
    const [px, py] = this.point(cell.x, cell.y), p = this.pitch;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = this.cellColor(cell);
    if (cell.landmark) {
      ctx.font = `bold ${Math.max(10, Math.min(18, p * .85))}px ${FONT}`;
      ctx.fillText(cell.glyph, px, py + .5);
      return;
    }
    const size = Math.max(6, Math.min(12, p * .69));
    ctx.font = `${size}px ${FONT}`;
    const high = cell.kind === 'mountain' || cell.elevation > 660;
    const west = frame.cells[cell.x - 1]?.[cell.y];
    const slope = west ? cell.elevation - west.elevation : 0;
    const glyph = high ? slope > 16 ? '/' : slope < -16 ? '\\' : '^' : cell.glyph;
    ctx.fillText(glyph, px, py);
    // Tiny satellite strokes give the terrain texture without changing its tile grid.
    if (high || cell.kind === 'forest') {
      ctx.globalAlpha = .42;
      ctx.font = `${Math.max(4, size * .65)}px ${FONT}`;
      ctx.fillText(high ? '^' : ';', px - p * .28, py + p * .28);
      ctx.fillText(high ? slope < 0 ? '\\' : '/' : ':', px + p * .28, py - p * .26);
      ctx.globalAlpha = 1;
    }
  }

  private terrain(frame: TerrainFrame, seconds: number): void {
    const ctx = this.ink;
    ctx.fillStyle = C.black; ctx.fillRect(0, 0, TERRAIN_WIDTH, TERRAIN_HEIGHT);
    this.text(ctx, '14号线高+园站', 18, 24, C.text, 22);
    this.text(ctx, '//  TERRAIN ANALYSIS', 245, 23, C.jade, 13);
    this.text(ctx, 'LIVE GRID', 872, 22, C.cyan, 10);
    this.text(ctx, `${frame.size} × ${frame.size}   /   本地地形终端`, 949, 22, C.text, 10);
    this.line(ctx, 16, 31, 1128, 31);
    this.box(ctx, MAP.x - 1, MAP.y - 1, MAP.side + 2, MAP.side + 2);
    // Unexplored cells are a neutral instrument grid, never an elevation layer.
    ctx.fillStyle = '#0c2118';
    for (let x = 0; x < this.count; x++) for (let y = 0; y < this.count; y++) {
      const xx = MAP.x + (x + .5) * this.pitch, yy = MAP.y + (y + .5) * this.pitch;
      ctx.fillRect(xx, yy, .8, .8);
    }
    const interval = this.count > 35 ? 10 : 5;
    for (let i = 0; i < this.count; i++) {
      const x = i + this.origin[0], y = i + this.origin[1];
      if (x % interval === 0) {
        const xx = MAP.x + (i + .5) * this.pitch;
        this.text(ctx, pad(x), xx - 6, MAP.y - 7, C.dim, 8);
        this.line(ctx, xx, MAP.y, xx, MAP.y + 4);
      }
      if (y % interval === 0) {
        const yy = MAP.y + (i + .5) * this.pitch;
        this.text(ctx, pad(y), MAP.x - 19, yy + 3, C.dim, 8);
        this.line(ctx, MAP.x, yy, MAP.x + 4, yy);
      }
    }
    ctx.save(); ctx.beginPath(); ctx.rect(MAP.x, MAP.y, MAP.side, MAP.side); ctx.clip();
    // Contour segments use visible neighbouring cells only, including the saddle corners.
    ctx.lineWidth = .7; ctx.strokeStyle = '#397f74';
    for (let x = 0; x < frame.size; x++) for (let y = 0; y < frame.size; y++) {
      const cell = frame.cells[x]?.[y]; if (!cell) continue;
      const key = `${x},${y}`;
      if (!this.discovered.has(key)) this.discovered.set(key, seconds);
      if (!this.inView(x, y)) continue;
      const [px, py] = this.point(x, y), bucket = Math.floor(cell.elevation / 80);
      const east = frame.cells[x + 1]?.[y], south = frame.cells[x]?.[y + 1];
      ctx.beginPath();
      if (east && Math.floor(east.elevation / 80) !== bucket) {
        ctx.moveTo(px + this.pitch * .5, py - this.pitch * .5); ctx.lineTo(px + this.pitch * .5, py + this.pitch * .5);
      }
      if (south && Math.floor(south.elevation / 80) !== bucket) {
        ctx.moveTo(px - this.pitch * .5, py + this.pitch * .5); ctx.lineTo(px + this.pitch * .5, py + this.pitch * .5);
      }
      ctx.globalAlpha = .5; ctx.stroke(); ctx.globalAlpha = 1;
      this.glyph(ctx, cell, frame);
      if (!cell.landmark && x % 9 === 1 && y % 11 === 2 && this.pitch >= 7) {
        this.text(ctx, String(Math.round(cell.elevation / 20) * 20), px + 3, py - 4, C.cyan, 7);
      }
    }
    ctx.restore();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    this.leftPanel(ctx, frame);
    this.rightPanel(ctx, frame);
    this.profile(ctx, frame);
    // Optical scanlines remain static; moving scan is a separate overlay.
    ctx.fillStyle = '#00000018';
    for (let y = 0; y < TERRAIN_HEIGHT; y += 3) ctx.fillRect(0, y, TERRAIN_WIDTH, 1);
  }

  private leftPanel(ctx: CanvasRenderingContext2D, frame: TerrainFrame): void {
    const x = 22;
    this.text(ctx, 'N', 79, 58, C.text, 12);
    ctx.fillStyle = C.jade; ctx.beginPath(); ctx.moveTo(83, 65); ctx.lineTo(74, 88); ctx.lineTo(83, 82); ctx.lineTo(92, 88); ctx.closePath(); ctx.fill();
    this.text(ctx, 'STATION / 14号线高+园站', x, 118, C.text, 10);
    this.text(ctx, 'COORDINATE GRID', x, 143, C.dim, 9);
    this.text(ctx, `X ${pad(frame.position[0])}   Y ${pad(frame.position[1])}`, x, 162, C.cyan, 16);
    this.text(ctx, `RANGE 0 — ${frame.size - 1}`, x, 184, C.dim, 9);
    this.line(ctx, 22, 199, 158, 199);
    this.text(ctx, 'LEGEND / 地标', x, 218, C.jade, 10);
    const legend = [['A', '营地 / BASE'], ['I C S', '资源矿点'], ['H V', '旧屋 / 洞穴'], ['O Y', '小镇 / 废城'], ['P #', '据点 / 道路'], ['W', '坠毁飞船'], ['M', '低地沼泽']];
    legend.forEach(([symbol, label], i) => {
      this.text(ctx, symbol, x, 241 + i * 22, symbol === 'A' ? C.amber : C.text, 11);
      this.text(ctx, label, 63, 241 + i * 22, C.dim, 9);
    });
    this.line(ctx, 22, 397, 158, 397);
    this.text(ctx, 'TERRAIN / ASCII', x, 417, C.jade, 10);
    const terrain = [['/ \\ ^', '山脊 / 坡面'], ['; : %', '林地 / 密林'], ['. , _', '荒地 / 平原'], ['~', '低地 / 湿地']];
    terrain.forEach(([glyph, label], i) => {
      this.text(ctx, glyph, x, 438 + i * 19, C.text, 10);
      this.text(ctx, label, 76, 438 + i * 19, C.dim, 9);
    });
    this.text(ctx, 'WASD / ↑ ↓ ← →', x, 548, C.text, 10);
    this.text(ctx, '点击地图方向 · 单步移动', x, 566, C.dim, 8);
  }

  private rightPanel(ctx: CanvasRenderingContext2D, frame: TerrainFrame): void {
    const x = RIGHT.x, w = RIGHT.width, known = frame.visible > 0;
    this.box(ctx, x, 44, w, 115);
    this.text(ctx, 'ELEVATION MODEL', x + 15, 65, C.text, 15);
    this.text(ctx, '推演高程 · 已探索区域', x + 15, 84, C.dim, 10);
    this.line(ctx, x + 14, 94, x + w - 14, 94);
    const stats = [['MAX', frame.max], ['MIN', frame.min], ['MEAN', frame.mean]] as const;
    stats.forEach(([label, value], i) => {
      this.text(ctx, label, x + 16 + i * 138, 116, C.dim, 9);
      this.text(ctx, known ? `${Math.round(value)} m` : '—', x + 16 + i * 138, 142, C.text, 18);
    });
    this.box(ctx, x, 172, w, 139);
    this.text(ctx, 'SURVEY COVERAGE', x + 15, 194, C.text, 13);
    const percentage = frame.total ? frame.visible / frame.total * 100 : 0;
    this.text(ctx, `${percentage.toFixed(1)}%`, x + 308, 194, C.cyan, 15);
    const length = 38, fill = Math.round(percentage / 100 * length);
    this.text(ctx, '#'.repeat(fill) + '·'.repeat(length - fill), x + 15, 217, C.jade, 13);
    this.text(ctx, `${frame.visible} / ${frame.total} CELLS VERIFIED`, x + 15, 238, C.dim, 10);
    this.line(ctx, x + 15, 250, x + w - 15, 250);
    this.text(ctx, '未探索区域保持遮蔽', x + 15, 272, C.text, 11);
    this.text(ctx, '平安返营后保存本次发现', x + 15, 293, C.dim, 10);
    this.box(ctx, x, 324, w, 111);
    this.text(ctx, 'ELEVATION DISTRIBUTION', x + 15, 346, C.text, 12);
    const buckets = [0, 0, 0, 0];
    for (const column of frame.cells) for (const cell of column) if (cell) buckets[Math.min(3, Math.max(0, Math.floor(cell.elevation / 400)))]++;
    buckets.forEach((value, i) => {
      const y = 366 + i * 17;
      this.text(ctx, `${String(i * 400).padStart(4, ' ')}—${(i + 1) * 400}m`, x + 15, y, C.dim, 9);
      this.text(ctx, '#'.repeat(Math.round(value / Math.max(1, frame.visible) * 29)), x + 122, y, C.jade, 10);
      this.text(ctx, `${(value / Math.max(1, frame.visible) * 100).toFixed(0)}%`, x + w - 43, y, C.text, 9);
    });
    this.box(ctx, x, 449, w, 121);
    this.text(ctx, 'LOCAL RETURN / 光标采样', x + 15, 471, C.text, 12);
    this.text(ctx, '移动指针查看地标、坐标与高程', x + 15, 494, C.dim, 10);
    this.text(ctx, '高程仅作地形显示，不改变通行与消耗', x + 15, 552, C.dim, 9);
  }

  private profile(ctx: CanvasRenderingContext2D, frame: TerrainFrame): void {
    const x = MAP.x, y = 535, w = MAP.side, h = 33;
    this.text(ctx, `TERRAIN PROFILE  Y=${pad(frame.position[1])}`, x, y, C.jade, 9);
    const min = Math.min(0, frame.min), max = Math.max(min + 100, frame.max);
    const n = frame.profile.length;
    ctx.strokeStyle = '#294c38'; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x + w, y + 12); ctx.moveTo(x, y + 29); ctx.lineTo(x + w, y + 29); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = `7px ${FONT}`; ctx.fillStyle = C.jade;
    for (let i = 0; i < n; i++) {
      const value = frame.profile[i]; if (value === null) continue;
      const xx = x + (i + .5) / Math.max(1, n) * w;
      const height = Math.max(2, (value - min) / (max - min) * 22);
      ctx.globalAlpha = .45;
      for (let row = 0; row < height; row += 5) ctx.fillText('#', xx - 2, y + h - row);
      ctx.globalAlpha = 1; ctx.fillStyle = C.cyan;
      ctx.fillText('^', xx - 2, y + h - height); ctx.fillStyle = C.jade;
    }
    const xx = x + (frame.position[0] + .5) / Math.max(1, n) * w;
    this.line(ctx, xx, y + 5, xx, y + h, C.amber);
  }

  draw(frame: TerrainFrame, seconds: number, options: TerrainDisplayOptions = {}): void {
    if (this.disposed) return;
    const ctx = this.ctx, zoom = Math.max(1, Math.min(4, options.zoom || 1));
    const motion = options.motion !== false;
    const time = motion ? seconds : 0;
    if (frame.visible < this.lastVisible || frame.size !== this.size) this.discovered.clear();
    this.lastVisible = frame.visible;
    this.size = frame.size; this.count = Math.max(1, Math.ceil(frame.size / zoom));
    this.origin = [Math.max(0, Math.min(frame.size - this.count, frame.position[0] - Math.floor(this.count / 2))), Math.max(0, Math.min(frame.size - this.count, frame.position[1] - Math.floor(this.count / 2)))];
    this.pitch = MAP.side / this.count;
    let signature = `${frame.size}|${this.count}|${this.origin}|${frame.position}|`;
    for (const column of frame.cells) for (const cell of column) signature += cell ? `${cell.tile}${cell.elevation},` : '-';
    if (signature !== this.signature) {
      this.terrain(frame, seconds); this.signature = signature;
    }
    ctx.clearRect(0, 0, TERRAIN_WIDTH, TERRAIN_HEIGHT); ctx.drawImage(this.plate, 0, 0);
    if (frame.position[0] !== this.lastPosition[0] || frame.position[1] !== this.lastPosition[1]) {
      this.lastPosition = [...frame.position]; this.moveTime = time;
    }
    ctx.save(); ctx.beginPath(); ctx.rect(MAP.x, MAP.y, MAP.side, MAP.side); ctx.clip();
    const [px, py] = this.point(...frame.position);
    const [ax, ay] = this.point(30, 30);
    // A quiet range instrument beneath the moving player cursor.
    ctx.setLineDash([2, 7]); ctx.strokeStyle = '#34533b'; ctx.lineWidth = .65;
    for (const range of [10, 20]) {
      ctx.beginPath(); ctx.arc(ax, ay, this.pitch * range, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (motion) {
      const sweep = MAP.y + (time * 21 % MAP.side);
      const gradient = ctx.createLinearGradient(0, sweep - 34, 0, sweep + 3);
      gradient.addColorStop(0, '#8bdaa500'); gradient.addColorStop(.9, '#8bdaa509'); gradient.addColorStop(1, '#99dcb120');
      ctx.fillStyle = gradient; ctx.fillRect(MAP.x, sweep - 34, MAP.side, 38);
      this.line(ctx, MAP.x, sweep, MAP.x + MAP.side, sweep, '#78b99a26');
      ctx.save(); ctx.translate(px, py); ctx.rotate(time * .35);
      const radar = ctx.createLinearGradient(0, 0, Math.min(110, MAP.side / 4), 0);
      radar.addColorStop(0, '#65c4a800'); radar.addColorStop(1, '#65c4a83a');
      ctx.strokeStyle = radar; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.min(110, MAP.side / 4), 0); ctx.stroke(); ctx.restore();
      for (const [key, discovered] of this.discovered) {
        const age = seconds - discovered; if (age > 1.6) continue;
        const [x, y] = key.split(',').map(Number);
        if (!this.inView(x, y) || !frame.cells[x]?.[y]) continue;
        const [xx, yy] = this.point(x, y);
        const delay = hash(x, y) * .3, alpha = Math.max(0, 1 - Math.max(0, age - delay) / 1.25);
        ctx.fillStyle = `rgba(121,214,171,${alpha * .2})`; ctx.fillRect(xx - this.pitch / 2, yy - this.pitch / 2, this.pitch, this.pitch);
      }
    }
    const pulse = motion ? .65 + Math.sin(time * 3.3) * .25 : .75;
    ctx.shadowColor = C.amber; ctx.shadowBlur = 6 * pulse;
    ctx.strokeStyle = C.amber; ctx.lineWidth = 1;
    const radius = Math.max(9, this.pitch * .85);
    ctx.beginPath();
    for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      ctx.moveTo(px + dx * (radius + 4), py + dy * radius); ctx.lineTo(px + dx * radius, py + dy * radius); ctx.lineTo(px + dx * radius, py + dy * (radius + 4));
    }
    ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = C.black; ctx.fillRect(px - 5, py - 6, 10, 13);
    ctx.fillStyle = C.amber; ctx.font = `bold ${Math.min(17, Math.max(12, this.pitch))}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('@', px, py);
    if (motion && time - this.moveTime < 1) {
      ctx.globalAlpha = Math.max(0, 1 - (time - this.moveTime)); ctx.strokeStyle = C.amber;
      ctx.beginPath(); ctx.arc(px, py, 12 + (time - this.moveTime) * 22, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    const hover = options.hover;
    if (hover && this.inView(...hover)) {
      const [hx, hy] = this.point(...hover);
      ctx.strokeStyle = '#8cd3bb77'; ctx.strokeRect(hx - this.pitch / 2, hy - this.pitch / 2, this.pitch, this.pitch);
      ctx.setLineDash([2, 5]); this.line(ctx, MAP.x, hy, MAP.x + MAP.side, hy, '#78b99a32'); this.line(ctx, hx, MAP.y, hx, MAP.y + MAP.side, '#78b99a32'); ctx.setLineDash([]);
    }
    ctx.restore();
    const selected = hover && frame.cells[hover[0]]?.[hover[1]];
    const local = selected || frame.cells[frame.position[0]]?.[frame.position[1]];
    ctx.fillStyle = C.black; ctx.fillRect(RIGHT.x + 13, 481, RIGHT.width - 26, 54);
    if (hover && !selected) {
      this.text(ctx, `X ${pad(hover[0])} / Y ${pad(hover[1])}`, RIGHT.x + 15, 501, C.dim, 12);
      this.text(ctx, '未探索 / NO TERRAIN RETURN', RIGHT.x + 15, 524, C.dim, 10);
    } else if (local) {
      this.text(ctx, `${local.label || local.kind}  [${local.tile}]`, RIGHT.x + 15, 500, local.landmark ? C.amber : C.text, 13);
      this.text(ctx, `X ${pad(local.x)}  Y ${pad(local.y)}  /  ${Math.round(local.elevation)} m`, RIGHT.x + 15, 523, C.cyan, 12);
    }
    this.text(ctx, `SCAN ${pad(Math.floor(time) % 60)}:${pad(Math.floor(time * 10) % 10)}`, 755, 22, C.dim, 9);
  }

  hitTest(clientX: number, clientY: number): [number, number] | null {
    if (this.disposed) return null;
    const box = this.canvas.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return null;
    const x = (clientX - box.left) * TERRAIN_WIDTH / box.width;
    const y = (clientY - box.top) * TERRAIN_HEIGHT / box.height;
    if (x < MAP.x || y < MAP.y || x >= MAP.x + MAP.side || y >= MAP.y + MAP.side) return null;
    const xx = this.origin[0] + Math.floor((x - MAP.x) / this.pitch), yy = this.origin[1] + Math.floor((y - MAP.y) / this.pitch);
    return xx >= 0 && yy >= 0 && xx < this.size && yy < this.size ? [xx, yy] : null;
  }

  destroy(): void {
    this.disposed = true; this.discovered.clear(); this.signature = '';
    this.ctx.clearRect(0, 0, TERRAIN_WIDTH, TERRAIN_HEIGHT);
    this.plate.width = 0; this.plate.height = 0;
  }
}
