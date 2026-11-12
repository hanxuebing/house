export const FIRE_HEAT_SECONDS = 1;

/** Disposable exposure timing; native fire values and saved progress stay authoritative. */
export class FireHeatTransition {
  private value: number | undefined;
  private from = 0;
  private target = 0;
  private age = FIRE_HEAT_SECONDS;

  update(heat: number, deltaSeconds: number, motion: boolean, immediate = false): number {
    const target = Number.isFinite(heat) ? Math.max(0, Math.min(1, heat)) : 0;
    if (this.value === undefined || immediate || !motion) {
      this.from = this.target = this.value = target;
      this.age = FIRE_HEAT_SECONDS;
      return this.value;
    }
    if (target !== this.target) {
      this.from = this.value;
      this.target = target;
      this.age = 0;
      return this.value;
    }
    const delta = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
    this.age = Math.min(FIRE_HEAT_SECONDS, this.age + delta);
    // Repeated frame deltas can total a fraction below one second in floating point.
    if (this.age >= FIRE_HEAT_SECONDS - Number.EPSILON * 16) {
      this.age = FIRE_HEAT_SECONDS;
      return this.value = this.target;
    }
    const progress = this.age / FIRE_HEAT_SECONDS;
    const eased = progress * progress * (3 - 2 * progress);
    return this.value = this.from + (this.target - this.from) * eased;
  }
}
