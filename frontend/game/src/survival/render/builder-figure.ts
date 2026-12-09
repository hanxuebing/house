import Phaser from 'phaser';
import { message, type Locale } from '@district17/survival-engine';
import type { HoverCallback } from './reference-scene';

const DEFAULT_ANCHOR = Object.freeze({ x: 207, y: 611 });
export interface BuilderFigureAsset {
  key: string; file: string; displayHeight: number; posture: 'standing' | 'seated'; ready: boolean;
  directory: string;
  sceneAnchor?: Readonly<{ x: number; y: number }>;
}
export const BUILDER_FIGURES: readonly BuilderFigureAsset[] = Object.freeze([
  { key: 'builder-character-cells-v18', file: 'woman-character-cells-v18', directory: '/survival/assets/builder-ascii-v3/', displayHeight: 168, posture: 'seated', ready: true, sceneAnchor: { x: 207, y: 611 } },
]);
export const BUILDER_FIGURE_HEIGHT = 168;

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

/** Independent pose art for the builder, never a replacement for the player.
 * Frames crop the immutable PNG's transparent margins; the group remains the scene anchor. */
export class BuilderFigure {
  readonly image: Phaser.GameObjects.Image;
  private current = '';
  private displayHeight = BUILDER_FIGURE_HEIGHT;
  private posture: BuilderFigureAsset['posture'] = 'seated';
  private sceneAnchor: Readonly<{ x: number; y: number }> = DEFAULT_ANCHOR;
  get anchor(): Readonly<{ x: number; y: number }> { return this.sceneAnchor; }
  get height(): number { return this.displayHeight; }
  get state(): 'idle' | 'rest' { return this.posture === 'seated' ? 'rest' : 'idle'; }
  get activity(): string { return message(this.locale, this.posture === 'seated' ? 'scene.activity.builderSeated' : 'scene.activity.builderStanding'); }

  static preload(scene: Phaser.Scene): void {
    for (const asset of BUILDER_FIGURES.filter(asset => asset.ready)) {
      const directory = asset.directory;
      scene.load.atlas(asset.key, directory + asset.file + '.png', directory + asset.file + '.json');
    }
  }
  static isAsset(key: string): boolean { return BUILDER_FIGURES.some(asset => asset.key === key); }
  static create(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, onHover: HoverCallback, locale: Locale = 'zh-Hans', onSelect: () => void = () => {}): BuilderFigure | null {
    const asset = BUILDER_FIGURES.find(asset => asset.ready && scene.textures.exists(asset.key));
    return asset ? new BuilderFigure(scene, parent, onHover, asset, locale, onSelect) : null;
  }
  private constructor(private readonly scene: Phaser.Scene, parent: Phaser.GameObjects.Container, onHover: HoverCallback, asset: BuilderFigureAsset, private readonly locale: Locale, onSelect: () => void) {
    this.current = asset.key; this.displayHeight = asset.displayHeight; this.posture = asset.posture;
    this.sceneAnchor = asset.sceneAnchor ?? DEFAULT_ANCHOR;
    this.image = scene.add.image(0, 0, asset.key, 'standing').setOrigin(.5, 1).setTint(0xe1e8e3)
      .setTintMode(Phaser.TintModes.MULTIPLY)
      .setAlpha(.9).setBlendMode(Phaser.BlendModes.NORMAL);
    this.image.setScale(asset.displayHeight / this.image.frame.realHeight);
    parent.add(this.image);
    this.image.setInteractive({ useHandCursor: false, pixelPerfect: true, alphaTolerance: 32 })
      .on('pointerover', () => onHover(message(locale, 'scene.hover.builder', this.activity)))
      .on('pointerout', () => onHover(''))
      .on('pointerup', onSelect);
  }
  update(seconds: number, motion: boolean, _builderLevel: number, _referenceMode = true): void {
    const asset = BUILDER_FIGURES.find(asset => asset.ready && asset.posture === 'seated' && this.scene.textures.exists(asset.key));
    if (!asset) { this.image.setVisible(false); return; }
    if (this.current !== asset.key) { this.image.setTexture(asset.key, 'standing'); this.current = asset.key; }
    // Keep the same seated artwork and material through every stage/view.
    // The shared world light still supplies fire warmth without changing the texture.
    this.image.setTintMode(Phaser.TintModes.MULTIPLY);
    this.displayHeight = asset.displayHeight; this.posture = asset.posture;
    // Keep the seated hip aligned with the slope.
    this.sceneAnchor = asset.sceneAnchor ?? DEFAULT_ANCHOR;
    const breath = builderBreathScale(seconds, motion, asset.posture);
    const alpha = .9 + builderBreathPhase(seconds, motion) * .015;
    const y = builderBreathOffset(seconds, motion, asset.posture);
    const scale = asset.displayHeight / this.image.frame.realHeight;
    this.image.setVisible(true).setAlpha(alpha).setPosition(0, y).setScale(scale * breath.x, scale * breath.y);
  }
}
