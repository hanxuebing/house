export const FIRST_FIRE_SECONDS = 3;

/** Disposable visual timing. The signal comes from the controller, never a save field. */
export class FirstFireTransition {
  private seen = 0;
  private age = FIRST_FIRE_SECONDS;

  update(signal: number | undefined, deltaSeconds: number, burning: boolean, motion: boolean): number {
    const serial = Number.isFinite(signal) ? Math.max(0, Math.floor(signal!)) : 0;
    if (serial > this.seen) {
      this.seen = serial;
      this.age = burning && motion ? 0 : FIRST_FIRE_SECONDS;
    } else if (!burning || !motion) {
      this.age = FIRST_FIRE_SECONDS;
    } else {
      this.age = Math.min(FIRST_FIRE_SECONDS, this.age + (Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0));
    }
    const progress = this.age / FIRST_FIRE_SECONDS;
    return progress * progress * (3 - 2 * progress);
  }
}
