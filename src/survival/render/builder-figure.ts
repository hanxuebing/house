import Phaser from 'phaser';
import { GLYPH_RAMP, CELL_COLUMNS, CELL_ROWS } from '../domain/phosphor-glyphs';
import type { HoverCallback } from './reference-scene';

const DIRECTORY = '/survival/assets/builder-figure-v2/';
const DEFAULT_ANCHOR = Object.freeze({ x: 219, y: 567 });
export interface BuilderFigureAsset {
  key: string; file: string; displayHeight: number; posture: 'standing' | 'seated'; ready: boolean;
  directory?: string;
  sceneAnchor?: Readonly<{ x: number; y: number }>;
  /** Source artwork already consists of ASCII characters; never resample it into glyphs. */
  preRenderedAscii?: boolean;
}
export const BUILDER_FIGURES: readonly BuilderFigureAsset[] = Object.freeze([
  { key: 'builder-standing-a-v2', file: 'standing-a', displayHeight: 174, posture: 'standing', ready: true },
  { key: 'builder-standing-b-v2', file: 'standing-b', displayHeight: 174, posture: 'standing', ready: true },
  { key: 'builder-seated-e-v2', file: 'seated-e', displayHeight: 118, posture: 'seated', ready: true },
  { key: 'builder-ascii-camera-v9', file: 'woman-camera-soft-face-v9', directory: '/survival/assets/builder-ascii-v3/', displayHeight: 168, posture: 'seated', ready: true, preRenderedAscii: true, sceneAnchor: { x: 207, y: 611 } },
]);
export const BUILDER_FIGURE_HEIGHT = 174;

export const BUILDER_BREATH_SECONDS = 6;
function builderBreathPhase(seconds: number, motion: boolean): number {
  const time = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return motion ? Math.sin(time * Math.PI * 2 / BUILDER_BREATH_SECONDS) : 0;
}

/** Slow breathing around a stable group anchor; the image alone drifts gently. */
export function builderBreathScale(seconds: number, motion: boolean, posture: BuilderFigureAsset['posture']): { x: number; y: number } {
  const breath = builderBreathPhase(seconds, motion);
  return { x: 1 - breath * (posture === 'seated' ? .0006 : .0011), y: 1 + breath * (posture === 'seated' ? .0025 : .0045) };
}

export function builderBreathOffset(seconds: number, motion: boolean, posture: BuilderFigureAsset['posture']): number {
  const phase = builderBreathPhase(seconds, motion);
  // Rise on inhalation so the vertical stretch does not cancel the visible drift.
  return phase ? -phase * (posture === 'seated' ? .35 : .8) : 0;
}

/** Sparse contour ink sampled once from the original transparent artwork.
 * Keep a dim interior and a few structural strokes instead of a solid cutout. */
export function sketchBuilderAlpha(data: Uint8ClampedArray, width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4) return;
  const alpha = new Float32Array(width * height), luminance = new Float32Array(width * height);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = data[i * 4 + 3]! / 255;
    luminance[i] = (data[i * 4]! * .2126 + data[i * 4 + 1]! * .7152 + data[i * 4 + 2]! * .0722) / 255;
  }
  const indexAt = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height ? y * width + x : -1;
  const opacityAt = (x: number, y: number) => { const index = indexAt(x, y); return index < 0 ? 0 : alpha[index]!; };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = y * width + x, coverage = alpha[index]!;
    if (coverage < .25) {
      let near = 0;
      for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1]]) near = Math.max(near, opacityAt(x + dx!, y + dy!));
      data[index * 4 + 3] = Math.round(near >= .25 ? Math.min(.2, near * .2) * 255 : 0);
      continue;
    }
    let edge = 0;
    for (const distance of [1, 2, 3]) {
      if ([[-distance,0],[distance,0],[0,-distance],[0,distance]].some(([dx,dy]) => opacityAt(x + dx!, y + dy!) < .25)) { edge = distance; break; }
    }
    let ink: number;
    if (edge) {
      // Sparse, deterministic softer gaps suggest a hand-drawn phosphor outline.
      const gap = (x + y * 2) % 29 < 2 && y % 5 < 3 ? .55 : 1;
      ink = (edge === 1 ? .82 : edge === 2 ? .64 : .38) * gap;
    } else {
      ink = .065 + luminance[index]! * .035;
      const neighbors = [[-2,0],[2,0],[0,-2],[0,2]].map(([dx,dy]) => indexAt(x + dx!, y + dy!)).filter(index => index >= 0);
      const contrast = Math.max(0, ...neighbors.map(other => Math.abs(luminance[index]! - luminance[other]!)));
      // Very light interior lines retain hair/shoulder/arm/knee posture, not a face or fabric portrait.
      if (contrast > .16 && (Math.floor(x / 3) + Math.floor(y / 4)) % 3 !== 0) ink = y < height * .17 ? .105 : .145;
    }
    data[index * 4 + 3] = Math.round(ink * coverage * 255);
  }
}

/** Real 5×7 glyph ink at the same 6×8 logical character pitch as the scene.
 * A whole cell is never painted: transparent holes preserve the camera's street. */
export function asciiBuilderPixels(source: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const output = new Uint8ClampedArray(source.length);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || source.length !== width * height * 4) return output;
  const pixel = 2, cellWidth = CELL_COLUMNS * pixel, cellHeight = CELL_ROWS * pixel;
  for (let y0 = 0; y0 < height; y0 += cellHeight) for (let x0 = 0; x0 < width; x0 += cellWidth) {
    let alphaSum = 0, peak = 0, visible = 0, lightSum = 0, count = 0;
    for (let y = y0; y < Math.min(height, y0 + cellHeight); y++) for (let x = x0; x < Math.min(width, x0 + cellWidth); x++) {
      const i = (y * width + x) * 4, alpha = source[i + 3]! / 255;
      count++; alphaSum += alpha; peak = Math.max(peak, alpha);
      if (alpha > .01) visible++;
      lightSum += ((source[i]! * .2126 + source[i + 1]! * .7152 + source[i + 2]! * .0722) / 255) * alpha;
    }
    const mean = alphaSum / Math.max(1, count);
    if (mean < .018 || !alphaSum) continue;
    const light = lightSum / alphaSum, coverage = visible / Math.max(1, count);
    const density = Math.max(0, Math.min(1, mean * 2.1 + peak * coverage * .18 + light * .04));
    const rows = GLYPH_RAMP[Math.round(density * (GLYPH_RAMP.length - 1))]![1];
    const ink = Math.round(Math.min(.9, .14 + mean * 1.6 + peak * .28) * 255);
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) if (rows[gy]![gx] === '1') {
      for (let dy = 0; dy < pixel; dy++) for (let dx = 0; dx < pixel; dx++) {
        const x = x0 + gx * pixel + dx, y = y0 + gy * pixel + dy;
        if (x >= width || y >= height) continue;
        const i = (y * width + x) * 4;
        output[i] = output[i + 1] = output[i + 2] = 255; output[i + 3] = ink;
      }
    }
  }
  return output;
}

function preparedTexture(scene: Phaser.Scene, asset: BuilderFigureAsset, ascii: boolean): { key: string; frame: string } {
  const sourceKey = asset.key;
  if (ascii && asset.preRenderedAscii) return { key: sourceKey, frame: 'standing' };
  const manager = scene.textures, key = sourceKey + (ascii ? '-ascii-v1' : '-contour-v2');
  if (manager.exists(key)) return { key, frame: '__BASE' };
  if (typeof manager.get !== 'function') return { key: sourceKey, frame: 'standing' };
  let texture: Phaser.Textures.CanvasTexture | null = null;
  try {
    const source = manager.get(sourceKey), frame = source.get('standing');
    const height = Math.round(asset.displayHeight * 2), width = Math.max(1, Math.round(frame.cutWidth / frame.cutHeight * height));
    texture = manager.createCanvas(key, width, height);
    if (!texture) return { key: sourceKey, frame: 'standing' };
    texture.context.imageSmoothingEnabled = false;
    texture.context.drawImage(source.getSourceImage() as HTMLImageElement | HTMLCanvasElement, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, 0, 0, width, height);
    const pixels = texture.context.getImageData(0, 0, width, height);
    sketchBuilderAlpha(pixels.data, width, height);
    if (ascii) pixels.data.set(asciiBuilderPixels(pixels.data, width, height));
    texture.context.putImageData(pixels, 0, 0); texture.refresh();
    return { key, frame: '__BASE' };
  } catch {
    if (texture && typeof manager.remove === 'function') manager.remove(key);
    return { key: sourceKey, frame: 'standing' };
  }
}

/** Independent pose art for the builder, never a replacement for the player.
 * Frames crop the immutable PNG's transparent margins; the group remains the scene anchor. */
export class BuilderFigure {
  readonly image: Phaser.GameObjects.Image;
  private current = '';
  private displayHeight = BUILDER_FIGURE_HEIGHT;
  private posture: BuilderFigureAsset['posture'] = 'standing';
  private sceneAnchor: Readonly<{ x: number; y: number }> = DEFAULT_ANCHOR;
  get anchor(): Readonly<{ x: number; y: number }> { return this.sceneAnchor; }
  get height(): number { return this.displayHeight; }
  get state(): 'idle' | 'rest' { return this.posture === 'seated' ? 'rest' : 'idle'; }
  get activity(): string { return this.posture === 'seated' ? '坐着望向远处，呼吸平稳' : '自然站立，呼吸平稳'; }

  static preload(scene: Phaser.Scene): void {
    for (const asset of BUILDER_FIGURES.filter(asset => asset.ready)) {
      const directory = asset.directory ?? DIRECTORY;
      scene.load.atlas(asset.key, directory + asset.file + '.png', directory + asset.file + '.json');
    }
  }
  static isAsset(key: string): boolean { return BUILDER_FIGURES.some(asset => asset.key === key); }
  static create(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, onHover: HoverCallback): BuilderFigure | null {
    const asset = BUILDER_FIGURES.find(asset => scene.textures.exists(asset.key));
    return asset ? new BuilderFigure(scene, parent, onHover, asset.key) : null;
  }
  private constructor(private readonly scene: Phaser.Scene, parent: Phaser.GameObjects.Container, onHover: HoverCallback, key: string) {
    this.image = scene.add.image(0, 0, key, 'standing').setOrigin(.5, 1).setTint(0xe1e8e3).setTintMode(Phaser.TintModes.FILL).setAlpha(.5).setBlendMode(Phaser.BlendModes.NORMAL);
    parent.add(this.image);
    this.image.setInteractive({ useHandCursor: false, pixelPerfect: true, alphaTolerance: 32 })
      .on('pointerover', () => onHover('火边的女人 · ' + this.activity))
      .on('pointerout', () => onHover(''));
  }
  update(seconds: number, motion: boolean, builderLevel: number, referenceMode = true): void {
    const legacy = BUILDER_FIGURES[builderLevel >= 4 ? 2 : builderLevel >= 1 ? 1 : 0]!;
    const authoredAscii = referenceMode && builderLevel >= 4
      ? BUILDER_FIGURES.find(asset => asset.ready && asset.posture === 'seated' && asset.preRenderedAscii) : undefined;
    const desired = authoredAscii ?? legacy;
    const asset = [desired, legacy, BUILDER_FIGURES[1]!, ...BUILDER_FIGURES].find(asset => this.scene.textures.exists(asset.key));
    if (!asset) { this.image.setVisible(false); return; }
    const current = asset.key + (referenceMode ? ':ascii' : ':contour');
    if (this.current !== current) { const texture = preparedTexture(this.scene, asset, referenceMode); this.image.setTexture(texture.key, texture.frame); this.current = current; }
    // Preserve authored character brightness and gaps in directly generated ASCII art.
    // The shared lit-world filter, rather than a flat tint fill, still provides fire warmth.
    this.image.setTintMode(asset.preRenderedAscii && referenceMode ? Phaser.TintModes.MULTIPLY : Phaser.TintModes.FILL);
    this.displayHeight = asset.displayHeight; this.posture = asset.posture;
    // Align the seated hip with the slope; standing and fallback art keep their original ground.
    this.sceneAnchor = asset.sceneAnchor ?? DEFAULT_ANCHOR;
    const breath = builderBreathScale(seconds, motion, asset.posture);
    const alpha = .5 + builderBreathPhase(seconds, motion) * .015;
    const y = builderBreathOffset(seconds, motion, asset.posture);
    const scale = asset.displayHeight / this.image.frame.realHeight;
    this.image.setVisible(true).setAlpha(alpha).setPosition(0, y).setScale(scale * breath.x, scale * breath.y);
  }
}
