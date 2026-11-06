import type { NativeRuntime } from '@district17/survival-engine';
import type { DisplaySettings } from './ui/types';
import { drawFlightScene } from './render/flight-scene';
import { drawFlightInstruments } from './render/flight-instruments';
import { FLIGHT_HEIGHT, FLIGHT_WIDTH, type FlightFrame, type FlightObstacle } from './render/flight-types';

interface FlightOptions {
  display(): DisplaySettings;
  onError(error: unknown): void;
}

/** Render the native flight in a second view without taking over input or collision. */
export function installFlightScreen(core: NativeRuntime, jquery: JQueryStatic, options: FlightOptions): () => void {
  const view = document.getElementById('flight-viewport');
  const modeSlot = document.getElementById('flight-mode-slot');
  const workspace = document.getElementById('native-workspace-body');
  if (!view || !modeSlot || !workspace) return () => {};

  const canvas = document.createElement('canvas');
  canvas.className = 'flight-canvas';
  canvas.width = FLIGHT_WIDTH;
  canvas.height = FLIGHT_HEIGHT;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '线框飞行画面。按方向键或 WASD 操纵运输艇并躲避障碍。');
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return () => {};

  const frameHolder = document.createElement('div');
  frameHolder.className = 'flight-frame';
  frameHolder.append(canvas);
  const footer = document.createElement('div');
  footer.className = 'flight-footer';
  const status = document.createElement('span');
  status.className = 'flight-status';
  status.setAttribute('role', 'status');
  const help = document.createElement('span');
  help.textContent = '方向键 / WASD 操纵 · 避开下落碎片';
  footer.append(status, help);
  view.append(frameHolder, footer);

  const mode = document.createElement('button');
  mode.id = 'flight-mode';
  mode.className = 'flight-mode';
  mode.type = 'button';
  mode.hidden = true;
  mode.textContent = '字符飞行';
  modeSlot.append(mode);

  let nativeView = false;
  let visible = false;
  let failed = false;
  let animation = 0;
  let start: number | null = null;
  let previousTime = 0;
  let motionTime = 0;
  let previousHull: number | undefined;
  let previousX = 350;
  let hitAt = -Infinity;
  let bank = 0;
  const obstacleBirth = new WeakMap<HTMLElement, number>();

  const toggle = () => {
    nativeView = !nativeView;
    mode.textContent = nativeView ? '线框飞行' : '字符飞行';
  };
  mode.addEventListener('click', toggle);

  const preventScroll = (event: KeyboardEvent) => {
    if (visible && event.key.startsWith('Arrow')) event.preventDefault();
  };
  document.addEventListener('keydown', preventScroll);

  const readObstacles = (panel: Element, motion: boolean): FlightObstacle[] => {
    const obstacles: FlightObstacle[] = [];
    for (const element of panel.querySelectorAll<HTMLElement>('.asteroid')) {
      const x = Number.parseFloat(element.style.left);
      const y = Number.parseFloat(element.style.top);
      const hitbox = jquery(element).data();
      const width = Number(hitbox.xMax) - Number(hitbox.xMin);
      const height = Number(hitbox.height);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !(width > 0) || !(height > 0)) continue;
      if (!obstacleBirth.has(element)) obstacleBirth.set(element, motionTime);
      const age = motionTime - obstacleBirth.get(element)!;
      obstacles.push({ x, y, width, height, symbol: element.textContent || '#', angle: motion ? age * 2.6 + x * .013 : x * .013 });
    }
    return obstacles;
  };

  function paint(now: number) {
    animation = requestAnimationFrame(paint);
    const delta = Math.min(.08, Math.max(0, (now - previousTime) / 1000));
    previousTime = now;
    const panel = core.Space.panel?.[0];
    const ship = panel?.querySelector<HTMLElement>('#ship');
    const active = core.Engine.activeModule === core.Space && !core.Engine.GAME_OVER && !!ship?.isConnected;
    const available = active && !core.Events.activeEvent() && !failed;
    mode.hidden = !available;
    visible = available && !nativeView;
    const viewMode = visible ? 'active' : 'native';
    if (workspace!.dataset.flight !== viewMode) workspace!.dataset.flight = viewMode;
    if (!active) { start = null; return; }
    if (start === null) {
      start = now;
      motionTime = 0;
      previousHull = core.Space.hull;
      hitAt = -Infinity;
      previousX = 350;
      bank = 0;
    }
    if (!visible || document.hidden) return;

    try {
      const settings = options.display();
      const motion = settings.motion && !settings.reduced;
      if (motion) motionTime += delta;
      const shipX = Number.parseFloat(ship!.style.left), shipY = Number.parseFloat(ship!.style.top);
      const x = Number.isFinite(shipX) ? shipX : 350;
      const y = Number.isFinite(shipY) ? shipY : 350;
      const hull = core.Space.hull ?? 0;
      const maxHull = core.State.game?.spaceShip?.hull ?? 0;
      if (previousHull !== undefined && hull < previousHull) hitAt = now;
      previousHull = hull;
      const target = Math.min(1, Math.max(-1, (x - previousX) / 12));
      bank += (target - bank) * .26;
      previousX = x;
      const frame: FlightFrame = {
        x, y, hull, maxHull, altitude: core.Space.altitude ?? 0,
        thrusters: core.State.game?.spaceShip?.thrusters ?? 0,
        elapsed: (now - start) / 1000, motion, bank: motion ? bank : 0,
        damage: motion ? Math.max(0, 1 - (now - hitAt) / 650) : 0,
        obstacles: readObstacles(panel!, motion),
      };
      context!.fillStyle = '#0b0907';
      context!.fillRect(0, 0, FLIGHT_WIDTH, FLIGHT_HEIGHT);
      drawFlightScene(context!, frame, motionTime);
      drawFlightInstruments(context!, frame, motionTime);
      const message = `船体 ${hull}/${maxHull}　·　${core.Space.done ? '飞行完成' : frame.elapsed < 1.3 && motion ? '离地上升' : '手动操纵'}`;
      if (status.textContent !== message) status.textContent = message;
    } catch (error) {
      failed = true;
      visible = false;
      workspace!.dataset.flight = 'native';
      mode.hidden = true;
      options.onError(error);
    }
  }
  animation = requestAnimationFrame(paint);
  return () => {
    cancelAnimationFrame(animation);
    document.removeEventListener('keydown', preventScroll);
    mode.removeEventListener('click', toggle);
    view.replaceChildren();
    mode.remove();
    delete workspace.dataset.flight;
  };
}
