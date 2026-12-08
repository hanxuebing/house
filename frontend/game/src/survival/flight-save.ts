import type { NativeRuntime, NativeState } from '@district17/survival-engine';

export const FLIGHT_SAVE_KEY = 'district17Flight';
interface AsteroidSave {
  x: number; y: number; xMin: number; xMax: number; height: number;
  symbol: string; remaining: number;
}
export interface FlightCheckpoint {
  version: 1;
  altitude: number; hull: number; shipX: number; shipY: number;
  ascentRemaining: number; altitudeRemaining: number; asteroidRemaining: number;
  background: string;
  asteroids: AsteroidSave[];
}
const finite = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function valid(value: unknown, maxHull: number): value is FlightCheckpoint {
  if (!object(value) || value.version !== 1 || !finite(value.altitude, 0, 61) || !finite(value.hull, 1, maxHull) ||
    !finite(value.shipX, 10, 690) || !finite(value.shipY, 10, 690) || !finite(value.ascentRemaining, 0, 60000) ||
    !finite(value.altitudeRemaining, 0, 1000) || !finite(value.asteroidRemaining, 0, 1000) ||
    typeof value.background !== 'string' || value.background.length > 80 || !Array.isArray(value.asteroids) || value.asteroids.length > 100) return false;
  return value.asteroids.every(a => object(a) && finite(a.x, 0, 700) && finite(a.y, -40, 740) && finite(a.xMin, 0, 700) &&
    finite(a.xMax, a.xMin, 800) && finite(a.height, 0, 200) && finite(a.remaining, 0, 1500) && typeof a.symbol === 'string' && /^[#$%&H]$/.test(a.symbol));
}

/** Preserve the native real-time flight without resetting its ascent or collisions. */
export function installFlightSave(core: NativeRuntime, jquery: JQueryStatic, doc: Document): { restore(): void; dispose(): void } {
  const view = doc.defaultView;
  if (!view) return { restore() {}, dispose() {} };
  const nativeSave = core.Engine.saveGame;
  let ready = false, disposed = false, restoredRun: NativeState | undefined;
  let shipTimer: number | undefined, volumeTimer: number | undefined;
  const active = () => core.Engine.activeModule === core.Space && !core.Engine.GAME_OVER && !core.Space.done;
  const remaining = (end: number | undefined, now: number, fallback: number) => typeof end === 'number' ? Math.max(0, end - now) : fallback;
  function capture(): void {
    if (!ready || disposed || !active() || !core.Space.ship?.length) return;
    const space = core.Space, now = Date.now();
    const asteroids: AsteroidSave[] = [];
    for (const element of Array.from(space.panel?.[0]?.querySelectorAll<HTMLElement>('.asteroid') ?? [])) {
      const node = jquery(element), data = node.data();
      const x = Number.parseFloat(node.css('left')), y = Number.parseFloat(node.css('top'));
      asteroids.push({ x, y, xMin: Number(data.xMin), xMax: Number(data.xMax), height: Number(data.height),
        symbol: element.textContent || '#', remaining: remaining(Number(data.flightEndsAt), now, 0) });
    }
    const checkpoint: FlightCheckpoint = {
      version: 1, altitude: space.altitude ?? 0, hull: space.hull ?? 0,
      shipX: Number.parseFloat(space.ship!.css('left')), shipY: Number.parseFloat(space.ship!.css('top')),
      ascentRemaining: remaining(space.ascentEndsAt, now, space.FTB_SPEED), altitudeRemaining: remaining(space.nextAltitudeAt, now, 1000),
      asteroidRemaining: remaining(space.nextAsteroidAt, now, 1000), background: jquery(doc.body).css('background-color') || '', asteroids,
    };
    if (valid(checkpoint, Number(core.State.game?.spaceShip?.hull ?? 0))) core.State[FLIGHT_SAVE_KEY] = checkpoint;
  }
  const save = function (): void { capture(); nativeSave.call(core.Engine); };
  core.Engine.saveGame = save;
  const autosave = view.setInterval(() => {
    if (ready && !disposed && active()) {
      try { core.Engine.saveGame(); } catch { /* A blocked local store must not interrupt live flight. */ }
    }
  }, 1000);
  return {
    restore() {
      if (disposed || restoredRun === core.State) return;
      restoredRun = core.State;
      const checkpoint = core.State[FLIGHT_SAVE_KEY];
      if (!checkpoint) { ready = true; return; }
      const space = core.Space;
      if (core.Engine.GAME_OVER || !space.panel?.[0]?.isConnected || !space.ship?.length || !valid(checkpoint, Number(core.State.game?.spaceShip?.hull ?? 0))) {
        delete core.State[FLIGHT_SAVE_KEY]; ready = true; return;
      }
      view.clearInterval(space._timer); view.clearInterval(space._shipTimer); view.clearInterval(space._volumeTimer);
      view.clearTimeout(space._panelTimeout); view.clearTimeout(space._altitudeTimeout); view.clearTimeout(space._asteroidTimeout);
      jquery(doc.body).stop(true, false); jquery('#starsContainer').remove(); jquery('#spacePanel .asteroid').stop(true, false).remove();
      space.done = false; space.altitude = checkpoint.altitude; space.hull = checkpoint.hull;
      space.shipX = checkpoint.shipX; space.shipY = checkpoint.shipY; space.lastMove = null;
      space.up = space.down = space.left = space.right = false;
      space.ship.css({ left: checkpoint.shipX + 'px', top: checkpoint.shipY + 'px' });
      core.Engine.activeModule = space; core.Engine.keyLock = false;
      jquery('#outerSlider').stop(true, false).css('top', '700px');
      jquery(doc.body).css('background-color', checkpoint.background);
      space.updateHull(); space.setTitle();
      space.startAscent(checkpoint.ascentRemaining, true, checkpoint.altitudeRemaining);
      for (const saved of checkpoint.asteroids) {
        const asteroid = jquery('<div>').addClass('asteroid').text(saved.symbol).css({ left: saved.x + 'px', top: saved.y + 'px' }).appendTo(space.panel);
        asteroid.data({ xMin: saved.xMin, xMax: saved.xMax, height: saved.height });
        space.animateAsteroid(asteroid, saved.remaining);
      }
      space.scheduleAsteroid(checkpoint.asteroidRemaining);
      space._shipTimer = shipTimer = view.setInterval(space.moveShip, 33);
      space._volumeTimer = volumeTimer = view.setInterval(space.lowerVolume, 1000);
      ready = true;
    },
    dispose() {
      if (disposed) return; disposed = true; view.clearInterval(autosave); view.clearInterval(shipTimer); view.clearInterval(volumeTimer);
      if (core.Engine.saveGame === save) core.Engine.saveGame = nativeSave;
    },
  };
}
