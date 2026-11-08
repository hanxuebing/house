import type { NativeRuntime, NativeState } from '@district17/survival-engine';

export type DeparturePhase = 'idle' | 'flying' | 'cruising' | 'finishing';
interface DepartureOptions {
  onPhase(phase: DeparturePhase): void;
  onSaveFailure?(): void;
}

/** Keep the native sixty-second challenge intact, then wait in a steerable
 * cruise until its departure music ends or is explicitly skipped. Native
 * rewards/endings still settle through the original endGame exactly once. */
export function installDepartureSequence(
  core: NativeRuntime,
  jquery: JQueryStatic,
  doc: Document,
  options: DepartureOptions,
): { synchronize(): void; musicEnded(): void; skipMusic(): void; musicCompleted(): boolean; dispose(): void } {
  const view = doc.defaultView;
  if (!view) return { synchronize() {}, musicEnded() {}, skipMusic() {}, musicCompleted: () => false, dispose() {} };
  const space = core.Space;
  const nativeStartAscent = space.startAscent;
  const nativeEndGame = space.endGame;
  const nativeCrash = space.crash;
  let disposed = false;
  let run: NativeState = core.State;
  let phase: DeparturePhase = 'idle';
  let flightStarted = false;
  let challengePassed = false;
  let musicFinished = false;
  let musicSkipped = false;
  let finalizing = false;
  let ownedShipTimer: number | undefined;

  const setPhase = (next: DeparturePhase) => {
    if (phase === next) return;
    phase = next;
    options.onPhase(next);
  };
  const stopOwnedShipTimer = () => {
    if (ownedShipTimer === undefined) return;
    view.clearInterval(ownedShipTimer);
    if (space._shipTimer === ownedShipTimer) space._shipTimer = undefined;
    ownedShipTimer = undefined;
  };
  const reset = () => {
    stopOwnedShipTimer();
    flightStarted = challengePassed = musicFinished = musicSkipped = finalizing = false;
    run = core.State;
    setPhase('idle');
  };
  const active = () => core.Engine.activeModule === space && !core.Engine.GAME_OVER;
  const stopAscent = () => {
    view.clearInterval(space._timer);
    view.clearInterval(space._volumeTimer);
    view.clearTimeout(space._panelTimeout);
    view.clearTimeout(space._altitudeTimeout);
    view.clearTimeout(space._asteroidTimeout);
    space._timer = space._volumeTimer = undefined;
    space._panelTimeout = space._altitudeTimeout = space._asteroidTimeout = undefined;
    space.nextAltitudeAt = space.nextAsteroidAt = undefined;
    jquery(doc.body).stop(true, false);
    jquery('#spacePanel .asteroid').stop(true, false).remove();
  };
  const freezeNativeWorld = () => {
    // Match the original successful endGame's simulation freeze, while leaving
    // the ship movement interval and star animations alive during cruise.
    for (const [owner, name] of [
      [core.Engine, '_saveTimer'], [core.Engine, '_incomeTimeout'],
      [core.Outside, '_popTimeout'], [core.Events, '_eventTimeout'],
      [core.Room, '_fireTimer'], [core.Room, '_tempTimer'],
    ] as const) {
      const timer = (owner as unknown as Record<string, unknown>)[name];
      if (typeof timer === 'number') view.clearTimeout(timer);
    }
  };
  const keepShipMoving = () => {
    // restore() creates its own movement interval AFTER startAscent(0). Never
    // create one inside that call: its overwritten handle would leak a timer.
    if (space._shipTimer === undefined && space.ship?.length) {
      ownedShipTimer = view.setInterval(space.moveShip, 33);
      space._shipTimer = ownedShipTimer;
    }
  };
  const finish = () => {
    if (disposed || finalizing || !flightStarted || !challengePassed || (!musicFinished && !musicSkipped) || run !== core.State || !active()) return;
    finalizing = true;
    setPhase('finishing');
    // These tweens recursively start another cycle. Stop them when leaving
    // cruise so removal cannot leave detached star loops alive.
    jquery('#stars, #starsBack').stop(true, false);
    // The real engine owns removal of the checkpoint, Score/Prestige, stars,
    // the nine-second departure choreography and optional expanded story.
    space.done = false;
    nativeEndGame.call(space);
  };
  const passChallenge = () => {
    if (disposed || finalizing || challengePassed || !flightStarted || run !== core.State || core.Engine.GAME_OVER) return;
    challengePassed = true;
    stopAscent();
    freezeNativeWorld();
    // The existing flight-save captures only a live (!done) flight. A zero
    // remaining ascent is already legal in its version-1 checkpoint schema.
    space.ascentEndsAt = Date.now();
    space.done = false;
    try { core.Engine.saveGame(); }
    catch { options.onSaveFailure?.(); }
    finally { space.done = true; }
    setPhase('cruising');
    finish();
  };

  const startAscent: typeof space.startAscent = function (remaining, skipInitialAsteroid = false, altitudeDelay = 1000) {
    if (disposed) return;
    reset();
    flightStarted = true;
    setPhase('flying');
    nativeStartAscent.call(space, remaining, skipInitialAsteroid, altitudeDelay);
    // Zero-duration restored flights may complete jQuery's tween immediately
    // or on its next tick. Both paths enter the same idempotent cruise latch.
    if (remaining === 0) passChallenge();
  };
  const endGame: typeof space.endGame = function () {
    if (disposed || finalizing || challengePassed || !flightStarted || run !== core.State || !active() || space.done) return;
    // Do not let an old body-tween callback win a newly started flight early.
    if (typeof space.ascentEndsAt === 'number' && space.ascentEndsAt > Date.now()) return;
    passChallenge();
  };
  const crash: typeof space.crash = function () {
    if (disposed) return;
    const wasDone = space.done;
    nativeCrash.call(space);
    if (!wasDone && !active()) reset();
  };
  space.startAscent = startAscent;
  space.endGame = endGame;
  space.crash = crash;

  const synchronize = () => {
    if (disposed) return;
    // Native deleteSave(true) replaces State at the end of its own ending.
    // While still on Space, that is not a new playable flight or a cue to
    // restart departure music. A new startAscent explicitly resets the latch.
    if (finalizing) {
      if (core.Engine.activeModule === space) return;
      reset();
    }
    if (run !== core.State) reset();
    // Native ending DOM disappears before GAME_OVER is raised. Keep its
    // finishing phase latched so gameplay music does not briefly return.
    if (!active()) {
      if (flightStarted || phase !== 'idle') reset();
      return;
    }
    if (!flightStarted) return;
    if (challengePassed) {
      // flight-save can append timers/obstacles after startAscent(0) returns.
      stopAscent(); freezeNativeWorld(); keepShipMoving();
      finish();
      return;
    }
    if (!space.done && typeof space.ascentEndsAt === 'number' && space.ascentEndsAt <= Date.now()) passChallenge();
  };
  const timer = view.setInterval(synchronize, 120);

  return {
    synchronize,
    skipMusic() {
      if (disposed || finalizing || phase !== 'cruising' || !challengePassed || run !== core.State || !active()) return;
      musicSkipped = true;
      finish();
    },
    musicCompleted: () => !disposed && musicFinished,
    musicEnded() {
      if (disposed || finalizing || !flightStarted || run !== core.State || !active()) return;
      musicFinished = true;
      finish();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      view.clearInterval(timer);
      stopOwnedShipTimer();
      // jQuery star animation completion recursively queues another animation.
      jquery('#stars, #starsBack').stop(true, false);
      if (flightStarted) jquery(doc.body).stop(true, false);
      if (space.startAscent === startAscent) space.startAscent = nativeStartAscent;
      if (space.endGame === endGame) space.endGame = nativeEndGame;
      if (space.crash === crash) space.crash = nativeCrash;
    },
  };
}
