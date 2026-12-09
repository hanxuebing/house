import type Phaser from 'phaser';
import { message, type Locale } from '@district17/survival-engine';
import { defaultHover, type HoverCallback } from '../scene-hover';
import { unit } from '../domain/society';
import { GLYPHS, CELL_COLUMNS, CELL_ROWS } from '../domain/phosphor-glyphs';
import { radialFireLightAt } from '../domain/radial-fire';
import { CAMP_FRAME } from './scene-frame';

/** Wooden silhouettes used when the memorial atlas is unavailable. */
export const GRAVE_ART = [
  ['     /|', '  _/ ||', ' /|   |', ' || 1 |', ' | O  |', ' |  | |', ' |___||'],
  [' _  __ ', '| ||  |', '| .|. |', '|\\==/|', '|/==\\|', '| ||  |', '|_||__|'],
  ['   _    ', ' _| |_  ', '/.   .\\ ', '\\______/', '   | |  ', '   |1|  ', '   |_|  '],
  ['     /|', '    / /', '  _/__|', ' |.__.|', '   / / ', '  |1|  ', '  |_|  '],
  ['  _  _  ', ' //\\/ | ', ' |/  // ', ' / O || ', '|| / /  ', '| | /   ', '|___|   '],
  ['   /|   ', '  / |   ', ' /1 | _ ', ' || ||= ', ' |  |1| ', ' | |==| ', ' |__|_| '],
  ['   __   ', ' _|  |  ', '| |1 |__', '|1|  |1|', '|=.=.=.|', '| |  | |', '|_|__|_|'],
  [' _    _ ', '| \\  / |', ' \\|__|/ ', '  |..|  ', '  \\ /   ', '   ||   ', '   ||   '],
  ['  /|    ', ' / |    ', ' | |\\   ', ' |1| \\  ', ' | |. | ', ' | |1 | ', ' |_|__| '],
  ['  ___  ', ' / O/| ', ' |--|| ', ' |1  | ', ' ||1 | ', ' |  || ', ' |___| '],
  ['   ___  ', ' _/   \\ ', '/. 1  .|', '\\______/', ' ||  || ', ' ||  || ', ' ||  || '],
  ['   /\\   ', '   |/|  ', '  /  |  ', '  |1 | _', ' / O |==', ' |   |||', ' |___|||'],
] as const;

// Follow the rubble banks on both sides of the camp. Fill the far row first
// and stagger the near row so the stones behind it remain visible.
export const GRAVE_SITES = [
  [-211, 555], [1175, 578], [-137, 576], [1114, 581], [-63, 588], [1053, 590],
  [-233, 602], [1190, 623], [-159, 620], [1136, 629], [-85, 628], [1075, 620],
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
})) glyphs.set(char, rows);

export interface GravePixel { x: number; y: number; alpha: number }
/** Actual bitmap ink, matching the main scene's 6×8 character cells.
 * Sparse interior stippling and varied contour exposure keep the wood weathered.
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
        if (bit === '1') pixels.push({ x: column * CELL_COLUMNS + x - Math.floor(width * CELL_COLUMNS / 2), y: (row - art.length) * CELL_ROWS + y + 1, alpha });
      }));
    }
  });
  return pixels;
}

export const MEMORIAL_ATLAS = 'memorial-wood-ascii-v2';
export const MEMORIAL_TINT = 0xade7ef;
export const MEMORIAL_DESCRIPTION = message('zh-Hans', 'scene.hover.memorial');
const MEMORIAL_DIRECTORY = '/survival/assets/' + MEMORIAL_ATLAS + '/';
type MemorialMarker = Phaser.GameObjects.Graphics | Phaser.GameObjects.Image;

export class CampMemorials {
  readonly root: Phaser.GameObjects.Container;
  private markers: MemorialMarker[] = [];
  private hovered: MemorialMarker | null = null;
  constructor(private scene: Phaser.Scene, private onHover: HoverCallback = defaultHover, private getLocale: () => Locale = () => 'zh-Hans') { this.root = scene.add.container(); }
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
      this.markers.forEach(marker => marker.destroy());
      this.markers = []; this.seed = seed;
    }
    const styles = graveStyleOrder(seed);
    const count = typeof deaths === 'number' && Number.isFinite(deaths) ? Math.min(GRAVE_SITES.length, Math.max(0, Math.floor(deaths))) : 0;
    while (this.markers.length < count) {
      const i = this.markers.length, [x, y] = GRAVE_SITES[i];
      let marker: MemorialMarker;
      if (this.scene.textures?.exists(MEMORIAL_ATLAS)) {
        const image = this.scene.add.image(x, y, MEMORIAL_ATLAS, 'grave-' + styles[i]);
        const size = 96 + (i % 3) * 4;
        // Generated cells can have different transparent foot margins. Use the
        // atlas ground pivot so every marker rests on its scene site.
        const originX = image.frame.customPivot ? image.frame.pivotX : .5;
        const originY = image.frame.customPivot ? image.frame.pivotY : .875;
        marker = image.setTint(MEMORIAL_TINT).setOrigin(originX, originY).setDisplaySize(size, size);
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
        marker = ink;
      }
      marker.on('pointerover', () => {
        if (!marker.visible || !marker.input?.enabled) return;
        this.hovered = marker;
        this.onHover(message(this.getLocale(), 'scene.hover.memorial'));
      }).on('pointerout', () => {
        if (this.hovered === marker) this.clearHover();
      });
      this.root.add(marker); this.markers.push(marker);
    }
    this.markers.forEach((marker, i) => {
      const visible = i < count;
      marker.setVisible(visible);
      if (marker.input) marker.input.enabled = active && visible;
      if ((!active || !visible) && this.hovered === marker) this.clearHover();
    });
  }

  updateLighting(referenceMode: boolean, heat: number, seconds: number, reveal: number): void {
    // Even a low fire separates wooden silhouettes from the dark banks.
    const strongFire = Math.max(0, (heat - .5) * 2);
    const fill = (.30 * strongFire * strongFire + .09 * heat) * reveal;
    for (const marker of this.markers) {
      if (!marker.visible) continue;
      const exposure = referenceMode
        ? radialFireLightAt(marker.x - CAMP_FRAME.scrollX, marker.y - 28, heat, seconds, reveal)
        : 1;
      marker.setAlpha(exposure + (1 - exposure) * fill);
    }
  }
}
