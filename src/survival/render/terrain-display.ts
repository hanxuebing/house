import type { TerrainCell, TerrainFrame } from '../domain/terrain';

export const TERRAIN_WIDTH = 1144;
export const TERRAIN_HEIGHT = 580;
export interface TerrainDisplayOptions {
  motion?: boolean;
  zoom?: number;
  hover?: [number, number] | null;
}
const FONT = 'Consolas, "Courier New", monospace';
const C = { black: '#020906', line: '#254d36', dim: '#78957c', text: '#b3d7a1', cyan: '#6bc4bc', amber: '#f0c36a' };

/** Responsive cartography only. Native coordinates, discovery and movement stay authoritative. */
export class TerrainDisplay {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly usedOutpostColor: string;
  private width = TERRAIN_WIDTH;
  private height = TERRAIN_HEIGHT;
  private pitch = 18;
  private origin: [number, number] = [0, 0];
  private offset: [number, number] = [28, 28];
  private columns = 61;
  private rows = 61;
  private size = 61;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Terrain display requires a 2D canvas.');
    this.ctx = ctx;
    this.usedOutpostColor = canvas.ownerDocument.defaultView?.getComputedStyle?.(canvas)
      .getPropertyValue('--attention-color').trim() || '#f09a9a';
  }

  private point(x: number, y: number): [number, number] {
    return [this.offset[0] + (x - this.origin[0] + .5) * this.pitch, this.offset[1] + (y - this.origin[1] + .5) * this.pitch];
  }
  private inView(x: number, y: number): boolean {
    return x >= this.origin[0] && y >= this.origin[1] && x < this.origin[0] + this.columns && y < this.origin[1] + this.rows;
  }
  private color(cell: TerrainCell): string {
    if (cell.usedOutpost) return this.usedOutpostColor;
    if (cell.landmark) return cell.tile.charAt(0) === 'A' ? C.amber : '#d2e7a8';
    return ({ marsh: '#74bdba', road: '#b8b78a', mountain: '#b7cdb4', forest: '#83b982', plain: '#9bb778', barren: '#789b80', landmark: C.text })[cell.kind];
  }
  private text(text: string, x: number, y: number, color: string, size: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = color; ctx.font = `${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
  }

  draw(frame: TerrainFrame, seconds: number, options: TerrainDisplayOptions = {}): void {
    if (this.disposed) return;
    const box = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, box.width || TERRAIN_WIDTH);
    this.height = Math.max(1, box.height || TERRAIN_HEIGHT);
    const dpr = Math.min(3, Math.max(1, this.canvas.ownerDocument.defaultView?.devicePixelRatio || 1));
    const pixelWidth = Math.round(this.width * dpr), pixelHeight = Math.round(this.height * dpr);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth; this.canvas.height = pixelHeight;
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
    ctx.fillStyle = C.black; ctx.fillRect(0, 0, this.width, this.height);
    this.size = frame.size;
    const availableWidth = Math.max(1, this.width - 48), availableHeight = Math.max(1, this.height - 48);
    const zoom = Math.max(1, Math.min(4, options.zoom || 2));
    this.pitch = Math.min(availableWidth, availableHeight) / Math.max(1, Math.ceil(this.size / zoom));
    this.columns = Math.min(this.size, Math.max(1, Math.floor(availableWidth / this.pitch)));
    this.rows = Math.min(this.size, Math.max(1, Math.floor(availableHeight / this.pitch)));
    this.origin = [Math.max(0, Math.min(this.size - this.columns, frame.position[0] - Math.floor(this.columns / 2))), Math.max(0, Math.min(this.size - this.rows, frame.position[1] - Math.floor(this.rows / 2)))];
    this.offset = [(this.width - this.columns * this.pitch) / 2, (this.height - this.rows * this.pitch) / 2];
    const [left, top] = this.offset, width = this.columns * this.pitch, height = this.rows * this.pitch;
    const radarAngle = seconds * Math.PI * 2 / 20 - Math.PI / 2;
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.strokeRect(left - 1, top - 1, width + 2, height + 2);
    const interval = this.pitch < 12 ? 10 : 5;
    for (let x = this.origin[0]; x < this.origin[0] + this.columns; x++) {
      const [px] = this.point(x, this.origin[1]);
      if (x % interval === 0) this.text(String(x).padStart(2, '0'), px, top - 12, C.dim, 11);
      for (let y = this.origin[1]; y < this.origin[1] + this.rows; y++) {
        const [, py] = this.point(x, y);
        ctx.fillStyle = '#1a3425'; ctx.fillRect(px, py, 1, 1);
        const cell = frame.cells[x]?.[y];
        if (!cell) continue;
        if (options.motion !== false) {
          // Phosphor persistence: the swept side is crisp, then gently fades over a turn.
          const bearing = Math.atan2(y - frame.position[1], x - frame.position[0]);
          const age = ((radarAngle - bearing) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) * 20 / (Math.PI * 2);
          const floor = cell.landmark ? .8 : .52;
          ctx.globalAlpha = floor + (1 - floor) * Math.exp(-age / 5);
        }
        const east = frame.cells[x + 1]?.[y], south = frame.cells[x]?.[y + 1], bucket = Math.floor(cell.elevation / 80);
        ctx.strokeStyle = '#397f744f'; ctx.beginPath();
        if (east && Math.floor(east.elevation / 80) !== bucket) { ctx.moveTo(px + this.pitch / 2, py - this.pitch / 2); ctx.lineTo(px + this.pitch / 2, py + this.pitch / 2); }
        if (south && Math.floor(south.elevation / 80) !== bucket) { ctx.moveTo(px - this.pitch / 2, py + this.pitch / 2); ctx.lineTo(px + this.pitch / 2, py + this.pitch / 2); }
        ctx.stroke();
        if (cell.landmark) { ctx.fillStyle = '#b2d39416'; ctx.fillRect(px - this.pitch / 2, py - this.pitch / 2, this.pitch, this.pitch); }
        ctx.font = `${cell.landmark ? 'bold ' : ''}${Math.max(7, Math.min(cell.landmark ? 22 : 17, this.pitch * .78))}px ${FONT}`;
        ctx.fillStyle = this.color(cell); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(cell.glyph, px, py);
        if (!cell.landmark && x % 9 === 1 && y % 11 === 2 && this.pitch > 22) this.text(String(cell.elevation), px + 3, py - this.pitch * .36, C.cyan, 9);
        ctx.globalAlpha = 1;
      }
    }
    for (let y = this.origin[1]; y < this.origin[1] + this.rows; y++) {
      if (y % interval === 0) this.text(String(y).padStart(2, '0'), left - 14, this.point(this.origin[0], y)[1], C.dim, 11);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(left, top, width, height); ctx.clip();
    const [px, py] = this.point(...frame.position), [ax, ay] = this.point(Math.floor(frame.size / 2), Math.floor(frame.size / 2));
    ctx.setLineDash([2, 7]); ctx.strokeStyle = '#34533b';
    for (const range of [10, 20]) { ctx.beginPath(); ctx.arc(ax, ay, this.pitch * range, 0, Math.PI * 2); ctx.stroke(); }
    ctx.setLineDash([]);
    if (options.motion !== false) {
      const sweep = top + seconds * 21 % height;
      ctx.fillStyle = '#99dcb109'; ctx.fillRect(left, sweep - 20, width, 20);
      // A restrained radar echo, anchored to the player rather than the viewport.
      // Derive the trail from time so movement, resize and pause cannot leave stale pixels.
      const angle = radarAngle;
      const radius = Math.hypot(Math.max(px - left, left + width - px), Math.max(py - top, top + height - py));
      const trail = Math.PI / 7, slices = 16;
      for (let i = 0; i < slices; i++) {
        const end = angle - i * trail / slices;
        ctx.fillStyle = `rgba(130, 199, 160, ${.035 * (1 - i / slices) ** 2})`;
        ctx.beginPath(); ctx.moveTo(px, py);
        ctx.arc(px, py, radius, end - trail / slices, end); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(151, 215, 179, .12)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(angle) * radius, py + Math.sin(angle) * radius); ctx.stroke();
    }
    const hover = options.hover;
    if (hover && this.inView(...hover)) {
      const [hx, hy] = this.point(...hover);
      ctx.strokeStyle = '#8cd3bb'; ctx.strokeRect(hx - this.pitch / 2, hy - this.pitch / 2, this.pitch, this.pitch);
    }
    const pulse = options.motion === false ? 1 : .8 + Math.sin(seconds * 3) * .2;
    ctx.strokeStyle = C.amber; ctx.lineWidth = 1.5; ctx.strokeRect(px - this.pitch / 2, py - this.pitch / 2, this.pitch, this.pitch);
    ctx.fillStyle = '#1c2512'; ctx.fillRect(px - this.pitch * .4, py - this.pitch * .4, this.pitch * .8, this.pitch * .8);
    ctx.shadowColor = C.amber; ctx.shadowBlur = 5 * pulse;
    this.text('@', px, py, C.amber, Math.max(12, Math.min(24, this.pitch * .9))); ctx.shadowBlur = 0;
    ctx.restore();
    this.text('N ↑', this.width - 28, 13, C.text, 11);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  hitTest(clientX: number, clientY: number): [number, number] | null {
    if (this.disposed) return null;
    const box = this.canvas.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return null;
    const x = (clientX - box.left) * this.width / box.width - this.offset[0];
    const y = (clientY - box.top) * this.height / box.height - this.offset[1];
    if (x < 0 || y < 0 || x >= this.columns * this.pitch || y >= this.rows * this.pitch) return null;
    return [this.origin[0] + Math.floor(x / this.pitch), this.origin[1] + Math.floor(y / this.pitch)];
  }

  destroy(): void { this.disposed = true; this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
}
