import { unit } from './society';
import type { ResidentCategory } from './types';

/** A shared ground plane, independent of animation/action. Far residents remain
 * readable; perspective only affects background figures, never focal characters. */
export function backgroundResidentHeight(category: ResidentCategory, groundY: number, identity = 0): number {
  const y = Number.isFinite(groundY) ? groundY : 493;
  const depth = Math.max(0, Math.min(1, (y - 493) / 125));
  const smooth = depth * depth * (3 - 2 * depth);
  const [far, near] = category === 'boy' || category === 'girl' ? [44, 62]
    : category.startsWith('elder') ? [62, 88] : [64, 92];
  const stature = .98 + unit(identity * 41) * .04;
  return (far + (near - far) * smooth) * stature;
}
