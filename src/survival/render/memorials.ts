import type Phaser from 'phaser';
import { message, type Locale } from '@district17/survival-engine';
import { defaultHover, type HoverCallback } from '../scene-hover';
import { unit } from '../domain/society';
import { GLYPHS, CELL_COLUMNS, CELL_ROWS } from '../domain/phosphor-glyphs';

/** Hand-set silhouettes, facing front, left, right and almost edge-on. */
export const GRAVE_ART = [
  ['  .---.  ', ' /     \\ ', '|  + +  |', '|   -   |', '|       |', '|_______|', '/_.._.._\\'],
  ['   .--. ', '  /   /|', ' / + / |', ' |   | |', ' |   | /', ' |___|/ ', ' /_.._/ '],
  [' .--.   ', '|\\   \\  ', '| \\ + \\ ', '\\ |   | ', ' \\|   | ', '  \\___| ', '  \\_.._\\'],
  ['   __ ', '  / /|', '  | ||', '  | ||', '  | ||', '  |_/ ', ' _/._ '],
  ["  _____  ", " /_____\\ ", " | RIP | ", " |  .  | ", " |     | ", " |_____| ", "_/.._..\\_"],
  ["    _    ", " __| |__ ", "|__   __|", "   | |   ", "   | |   ", "   |_|   ", " _/._.\\_ "],
  ["   __   ", "  / /   ", " / /___ ", " | .  /|", " |   | |", " |___|/ ", "_/.._/  "],
  ["   /\\   ", "  /  \\  ", "  |::|  ", "  |::|  ", "  |  |  ", " _|__|_ ", "/______\\"],
  ["  .--.  ", " / .. \\ ", " | -- | ", " | /\\ | ", " | \\/ | ", " /____\\ ", "/_.._._\\"],
  ["  ____  ", " /___/| ", " | - |/ ", " |   |  ", " |___|  ", " /___/| ", "/____|/ "],
  ["   _    ", "  / \\__ ", " /     |", " |  +  |", " | .   |", " |___._|", "/_..__._"],
  ["  ____  ", " |\\___\\ ", " | | :| ", " | | :| ", "  \\|__| ", "  /___\\ ", " /_._._\\"],
] as const;

// The outermost dark ground, outside the residents' walking area. Alternate
// banks so small losses never collect exclusively on one side. Stable on reload.
export const GRAVE_SITES = [
  [-224, 563], [1178, 561], [-145, 557], [1091, 550],
  [-225, 491], [1181, 489], [-114, 626], [1068, 622],
  [-127, 481], [1074, 476], [-227, 634], [1181, 633],
] as const;

/** Seeded shuffle: unique styles that remain stable across reloads. */
export function graveStyleOrder(seed = 0): number[] {
  const order = GRAVE_ART.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(unit(seed + i * 7919) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const glyphs = new Map<string, readonly string[]>(GLYPHS);
// Contour characters supplement the scene's shared 5×7 phosphor alphabet.
for (const [char, rows] of Object.entries({
  '/': ['00001','00001','00010','00100','01000','10000','10000'],
  '\\': ['10000','10000','01000','00100','00010','00001','00001'],
  '|': ['00100','00100','00100','00100','00100','00100','00100'],
  '_': ['00000','00000','00000','00000','00000','00000','11111'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  I: ['01110','00100','00100','00100','00100','00100','01110'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
})) glyphs.set(char, rows);

export interface GravePixel { x: number; y: number; alpha: number }
/** Actual bitmap ink, matching the main scene's 6×8 character cells.
 * Sparse interior stippling and varied contour exposure keep the stones weathered.
 * Spaces and holes remain transparent; no text canvas or opaque backing plate. */
export function gravePixels(style: number): GravePixel[] {
  const art = GRAVE_ART[style], width = Math.max(...art.map(row => row.length));
  const pixels: GravePixel[] = [];
  art.forEach((line, row) => {
    const first = line.search(/\S/), last = line.trimEnd().length - 1;
    for (let column = 0; column < line.length; column++) {
      const char = line[column], interior = char === ' ' && column > first && column < last;
      const rows = glyphs.get(interior ? (unit(style * 79 + row * 13 + column) > .6 ? ':' : '.') : char);
      if (!rows) continue;
      const alpha = interior ? .15 : .48 + unit(style * 137 + row * 17 + column) * .42;
      rows.forEach((bits, y) => [...bits].forEach((bit, x) => {
        if (bit === '1') pixels.push({ x: column * CELL_COLUMNS + x - Math.floor(width * CELL_COLUMNS / 2), y: (row - art.length) * CELL_ROWS + y, alpha });
      }));
    }
  });
  return pixels;
}

export const MEMORIAL_ATLAS = 'memorial-ascii-v6';
export const MEMORIAL_TINT = 0xade7ef;
export const MEMORIAL_DESCRIPTION = message('zh-Hans', 'scene.hover.memorial');
const MEMORIAL_DIRECTORY = '/survival/assets/' + MEMORIAL_ATLAS + '/';
type MemorialStone = Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;

export class CampMemorials {
  readonly root: Phaser.GameObjects.Container;
  private stones: MemorialStone[] = [];
  private hovered: MemorialStone | null = null;
  constructor(private scene: Phaser.Scene, private onHover: HoverCallback = defaultHover, private locale: Locale = 'zh-Hans') { this.root = scene.add.container(); }
  static preload(scene: Phaser.Scene): void {
    scene.load.atlas(MEMORIAL_ATLAS, MEMORIAL_DIRECTORY + 'graves.webp', MEMORIAL_DIRECTORY + 'graves.json');
  }
  private seed: number | undefined;
  private clearHover(): void {
    if (!this.hovered) return;
    this.hovered = null;
    this.onHover('');
  }
  update(deaths: unknown, seed = 0, active = true): void {
    if (this.seed !== seed) {
      this.clearHover();
      this.stones.forEach(stone => stone.destroy());
      this.stones = []; this.seed = seed;
    }
    const styles = graveStyleOrder(seed);
    const count = typeof deaths === 'number' && Number.isFinite(deaths) ? Math.min(12, Math.max(0, Math.floor(deaths))) : 0;
    while (this.stones.length < count) {
      const i = this.stones.length, [x, y] = GRAVE_SITES[i];
      let stone: MemorialStone;
      if (this.scene.textures?.exists(MEMORIAL_ATLAS)) {
        // Authored ASCII PNGs pass through unchanged: the shared litWorld
        // surface applies radial fire exposure and warmth once, just like ruins.
        const image = this.scene.add.image(x, y, MEMORIAL_ATLAS, 'grave-' + styles[i]);
        const size = 96 + (i % 3) * 4;
        // Generated cells can have different transparent foot margins. Use the
        // atlas ground pivot so every stone actually rests on its scene site.
        const originX = image.frame.customPivot ? image.frame.pivotX : .5;
        const originY = image.frame.customPivot ? image.frame.pivotY : .875;
        stone = image.setTint(MEMORIAL_TINT).setOrigin(originX, originY).setDisplaySize(size, size);
        image.setInteractive({ useHandCursor: false, pixelPerfect: true, alphaTolerance: 32 });
      } else {
        const ink = this.scene.add.graphics().setPosition(x, y);
        const pixels = gravePixels(styles[i]);
        for (const pixel of pixels) {
          ink.fillStyle(0xd3dedb, pixel.alpha).fillRect(pixel.x, pixel.y, 1, 1);
        }
        // Graphics have no intrinsic hit area; keep fallback hover inside its ink bounds.
        const left = Math.min(...pixels.map(p => p.x)), right = Math.max(...pixels.map(p => p.x)) + 1;
        const top = Math.min(...pixels.map(p => p.y)), bottom = Math.max(...pixels.map(p => p.y)) + 1;
        ink.setInteractive({
          useHandCursor: false,
          hitArea: { x: left, y: top, width: right - left, height: bottom - top },
          hitAreaCallback: (area: { x: number; y: number; width: number; height: number }, px: number, py: number) =>
            px >= area.x && px < area.x + area.width && py >= area.y && py < area.y + area.height,
        });
        stone = ink;
      }
      stone.on('pointerover', () => {
        if (!stone.visible || !stone.input?.enabled) return;
        this.hovered = stone;
        this.onHover(message(this.locale, 'scene.hover.memorial'));
      }).on('pointerout', () => {
        if (this.hovered === stone) this.clearHover();
      });
      this.root.add(stone); this.stones.push(stone);
    }
    this.stones.forEach((stone, i) => {
      const visible = i < count;
      stone.setVisible(visible);
      if (stone.input) stone.input.enabled = active && visible;
      if ((!active || !visible) && this.hovered === stone) this.clearHover();
    });
  }
}
