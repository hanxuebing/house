import { message, recordButtonResult, type Locale, type NativeRuntime } from '@district17/survival-engine';
import type { DeparturePhase, DisplaySettings } from './ui/types';
import { drawFlightScene } from './render/flight-scene';
import { drawFlightInstruments } from './render/flight-instruments';
import { getFlightLayout, FLIGHT_HEIGHT, FLIGHT_WIDTH, type FlightFrame, type FlightObstacle } from './render/flight-types';

interface FlightOptions {
  locale?: Locale;
  display(): DisplaySettings;
  phase?(): DeparturePhase;
  musicCompleted?(): boolean;
  onSkip?(): void;
  onError(error: unknown): void;
}

/** Project the native flight without taking over input, collision or progress. */
export function installFlightScreen(core: NativeRuntime, jquery: JQueryStatic, options: FlightOptions): () => void {
  const view = document.getElementById('flight-viewport');
  const modeSlot = document.getElementById('flight-mode-slot');
  const workspace = document.getElementById('native-workspace-body');
  if (!view || !modeSlot || !workspace) return () => {};

  const locale = options.locale ?? 'zh-Hans';
  const canvas = document.createElement('canvas');
  canvas.className = 'flight-canvas';
  canvas.width = FLIGHT_WIDTH;
  canvas.height = FLIGHT_HEIGHT;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', message(locale, 'ui.flight.view.aria'));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return () => {};

  const frameHolder = document.createElement('div');
  frameHolder.className = 'flight-frame';
  frameHolder.append(canvas);
  const status = document.createElement('span');
  status.className = 'flight-announcement';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  view.append(frameHolder, status);

  const skipButton = document.createElement('button');
  skipButton.id = 'flight-skip';
  skipButton.type = 'button';
  skipButton.className = 'flight-return';
  skipButton.setAttribute('aria-label', message(locale, 'ui.flight.skip.aria'));
  const returnMarkup = '<svg class="flight-return-ember" viewBox="0 0 24 28" aria-hidden="true"><path d="M13 2c2 6-3 7-1 12 1-3 4-4 5-7 0 5 5 8 4 12-1 5-5 7-9 7S3 23 3 18c0-5 4-7 5-12 0 4 1 5 2 6 0-5 4-6 3-10Z"/><path d="M12 17c2 3 4 4 3 6-1 2-5 2-6-1 0-2 2-3 3-5Z"/></svg><span class="flight-return-copy"><span class="flight-return-title"></span><span class="flight-return-caption" aria-hidden="true"></span></span><span class="flight-return-arrow" aria-hidden="true">↗</span>';
  skipButton.innerHTML = '<span class="flight-return-title"></span><span class="flight-return-arrow" aria-hidden="true">↗</span>';
  skipButton.querySelector('.flight-return-title')!.textContent = message(locale, 'ui.flight.skip.title');
  skipButton.hidden = true;
  const requestSkip = (event: MouseEvent) => {
    if (core.Engine.activeModule === core.Space && !core.Engine.GAME_OVER && options.phase?.() === 'cruising' && options.onSkip) options.onSkip();
    else recordButtonResult(event, false);
  };
  skipButton.addEventListener('click', requestSkip);
  const isolateSkipKey = (event: KeyboardEvent) => event.stopPropagation();
  skipButton.addEventListener('keydown', isolateSkipKey);
  skipButton.addEventListener('keyup', isolateSkipKey);
  modeSlot.append(skipButton);

  const endingAttributes = ['class', 'role', 'tabindex', 'aria-label', 'aria-haspopup', 'aria-controls', 'data-complete', 'data-animated'];
  let endingAction: { node: HTMLElement; html: string; attributes: Array<[string, string | null]>; key(event: KeyboardEvent): void } | undefined;
  const restoreEndingAction = () => {
    if (!endingAction) return;
    const { node, html, attributes, key } = endingAction;
    node.removeEventListener('keydown', key); node.removeEventListener('keyup', key);
    node.innerHTML = html;
    for (const [name, value] of attributes) {
      if (value === null) node.removeAttribute(name); else node.setAttribute(name, value);
    }
    endingAction = undefined;
  };
  const setGlow = (node: HTMLElement, complete: boolean, animated: boolean) => {
    const completed = String(complete), moving = String(animated);
    if (node.dataset.complete !== completed) node.dataset.complete = completed;
    if (node.dataset.animated !== moving) node.dataset.animated = moving;
  };
  const updateEndingAction = (complete: boolean, animated: boolean) => {
    if (core.Engine.activeModule !== core.Space || !core.Engine.GAME_OVER) { restoreEndingAction(); return; }
    if (!endingAction?.node.isConnected) {
      restoreEndingAction();
      const node = document.getElementById('outro-restart') ?? document.querySelector<HTMLElement>('.centerCont [data-ending-action="restart"]');
      if (!node) return;
      const key = (event: KeyboardEvent) => {
        event.stopPropagation();
        if (node.tagName !== 'BUTTON' && event.type === 'keydown' && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault(); if (!event.repeat) node.click();
        }
      };
      endingAction = { node, html: node.innerHTML, attributes: endingAttributes.map(name => [name, node.getAttribute(name)]), key };
      // Keep the native node and its original click/confirmation handler. Only
      // its presentation is shared by the epilogue and final score screen.
      node.classList.add('flight-return');
      node.innerHTML = returnMarkup;
      node.querySelector('.flight-return-title')!.textContent = message(locale, 'ui.flight.restart.title');
      node.querySelector('.flight-return-caption')!.textContent = message(locale, 'ui.flight.restart.caption');
      node.setAttribute('role', 'button'); node.tabIndex = 0;
      node.setAttribute('aria-label', message(locale, 'ui.flight.restart.aria'));
      node.setAttribute('aria-haspopup', 'dialog'); node.setAttribute('aria-controls', 'restart-dialog');
      node.addEventListener('keydown', key); node.addEventListener('keyup', key);
    }
    setGlow(endingAction.node, complete, animated);
  };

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

  const preventScroll = (event: KeyboardEvent) => {
    if (visible && event.key.startsWith('Arrow')) event.preventDefault();
  };
  document.addEventListener('keydown', preventScroll);
  const pauseGlow = () => {
    if (!document.hidden) return;
    setGlow(skipButton, skipButton.dataset.complete === 'true', false);
    if (endingAction) setGlow(endingAction.node, endingAction.node.dataset.complete === 'true', false);
  };
  document.addEventListener('visibilitychange', pauseGlow);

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
    const phase = options.phase?.() ?? (core.Space.done ? 'finishing' : 'flying');
    const complete = options.musicCompleted?.() ?? false;
    const settings = options.display();
    const motion = settings.motion && !settings.reduced;
    skipButton.hidden = !active || phase !== 'cruising' || complete || !options.onSkip;
    updateEndingAction(complete, complete && motion && !document.hidden);
    const available = active && !core.Events.activeEvent() && !failed;
    visible = available;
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
      // Measure the scaled stage, as the city map does. Expand the flight field
      // to the available aspect ratio while keeping instrument and ship shapes.
      const bounds = frameHolder.getBoundingClientRect();
      const width = bounds.width || FLIGHT_WIDTH, height = bounds.height || FLIGHT_HEIGHT;
      const layout = getFlightLayout(FLIGHT_HEIGHT * width / height);
      const dpr = Math.min(3, Math.max(1, document.defaultView?.devicePixelRatio || 1));
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth; canvas.height = pixelHeight;
      }
      context!.setTransform(pixelWidth / layout.width, 0, 0, pixelHeight / layout.height, 0, 0);
      context!.fillStyle = '#0b0907';
      context!.fillRect(0, 0, layout.width, layout.height);
      drawFlightScene(context!, frame, motionTime, layout);
      drawFlightInstruments(context!, frame, motionTime, layout, locale);
      const phaseLabel = phase === 'cruising' ? 'ui.flight.phase.cruising' : phase === 'finishing' ? 'ui.flight.phase.finishing'
        : frame.elapsed < 1.3 && motion ? 'ui.flight.phase.launching' : 'ui.flight.phase.manual';
      const announcement = message(locale, 'ui.flight.announcement', hull, maxHull, message(locale, phaseLabel));
      if (status.textContent !== announcement) status.textContent = announcement;
    } catch (error) {
      failed = true;
      visible = false;
      workspace!.dataset.flight = 'native';
      options.onError(error);
    }
  }
  animation = requestAnimationFrame(paint);
  return () => {
    cancelAnimationFrame(animation);
    document.removeEventListener('keydown', preventScroll);
    document.removeEventListener('visibilitychange', pauseGlow);
    view.replaceChildren();
    skipButton.removeEventListener('click', requestSkip);
    skipButton.removeEventListener('keydown', isolateSkipKey);
    skipButton.removeEventListener('keyup', isolateSkipKey);
    skipButton.remove();
    restoreEndingAction();
    delete workspace.dataset.flight;
  };
}
