import type { NativeRuntime } from '@district17/survival-engine';
import type { SurvivalUiState } from './ui/types';
import { createTerrainModel, type TerrainFrame } from './domain/terrain';
import { TerrainDisplay, TERRAIN_WIDTH, TERRAIN_HEIGHT } from './render/terrain-display';

interface TerrainOptions {
  ui(): SurvivalUiState;
  document?: Document;
  onError?(error: unknown): void;
}

/** Display-only projection. All movement, supplies, events and commits stay native. */
export function installTerrainScreen(core: NativeRuntime, jquery: JQueryStatic, options: TerrainOptions): () => void {
  const doc = options.document ?? document, view = doc.getElementById('terrain-viewport');
  const workspace = doc.getElementById('native-workspace-body'), modeSlot = doc.getElementById('terrain-mode-slot');
  if (!view || !workspace || !modeSlot) return () => {};
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => {
    const element = doc.createElement(tag); element.className = className; element.textContent = text; return element;
  };
  const mode = create('button', 'terrain-mode', '原字符地图'); mode.type = 'button'; mode.hidden = true;
  mode.title = '在动态地形指挥屏与原字符地图之间切换。两种视图共用同一次探索。';
  modeSlot.append(mode);
  const supplies = create('div', 'terrain-supplies'), health = create('span', 'terrain-health');
  const pack = create('div', 'terrain-pack'), capacity = create('span', 'terrain-capacity');
  pack.setAttribute('aria-label', '本次探索的全部背包物品，可横向翻阅'); pack.tabIndex = 0;
  supplies.append(health, pack, capacity);
  const canvas = create('canvas', 'terrain-canvas'); canvas.width = TERRAIN_WIDTH; canvas.height = TERRAIN_HEIGHT;
  canvas.tabIndex = 0; canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '实时城市地形图。方向键或WASD移动，也可点击玩家周围的方向单步移动。');
  const footer = create('div', 'terrain-footer'), readout = create('span', 'terrain-readout');
  const help = create('span', 'terrain-help', 'WASD / 方向键 · 点击单步');
  const controls = create('div', 'terrain-controls'); controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', '探索方向');
  const zooms = create('div', 'terrain-controls'); zooms.setAttribute('role', 'group'); zooms.setAttribute('aria-label', '地图缩放');
  footer.append(readout, help, controls, zooms); view.append(supplies, canvas, footer);
  view.inert = true; view.setAttribute('aria-hidden', 'true');
  let display: TerrainDisplay;
  try { display = new TerrainDisplay(canvas); }
  catch (error) { view.replaceChildren(); mode.remove(); options.onError?.(error); return () => {}; }
  let nativeMode = false, zoom = 1, frame: TerrainFrame | null = null;
  let hover: [number, number] | null = null, model: ReturnType<typeof createTerrainModel> | undefined;
  let mapRef: string[][] | undefined, expedition: object | null = null;
  let elapsed = 0, lastTime = 0, lastPaint = -Infinity, lastSample = -Infinity, lastSupplies = '';
  let animation = 0, disposed = false, failed = false;
  const cleanup: Array<() => void> = [];
  const listen = <K extends keyof HTMLElementEventMap>(element: HTMLElement, event: K, fn: (event: HTMLElementEventMap[K]) => void) => {
    element.addEventListener(event, fn); cleanup.push(() => element.removeEventListener(event, fn));
  };
  const exploring = () => core.Engine.activeModule === core.World && !!core.World.state?.map && !!core.World.state.mask && !core.World.dead;
  const blocked = () => !exploring() || !!core.Engine.keyLock || !!core.Events.activeEvent() || !!options.ui().dialog;
  const step = (which: number) => {
    if (blocked()) return;
    // Engine/World keyDown own boundary checks and the full movement settlement.
    core.Engine.keyDown(jquery.Event('keydown', { which, keyCode: which }) as JQuery.KeyDownEvent);
    lastSample = -Infinity;
  };
  const directionButtons: HTMLButtonElement[] = [];
  for (const [label, code, title] of [['←', 37, '向西一步'], ['↑', 38, '向北一步'], ['↓', 40, '向南一步'], ['→', 39, '向东一步']] as const) {
    const button = create('button', '', label); button.type = 'button'; button.title = title; button.setAttribute('aria-label', title);
    listen(button, 'click', () => step(code)); controls.append(button); directionButtons.push(button);
  }
  const zoomButtons: HTMLButtonElement[] = [];
  for (const value of [1, 2, 4]) {
    const button = create('button', '', value + '×'); button.type = 'button'; button.title = `地图放大${value}倍，跟随当前位置`;
    button.setAttribute('aria-pressed', String(value === zoom));
    listen(button, 'click', () => { zoom = value; hover = null; zoomButtons.forEach((b, i) => b.setAttribute('aria-pressed', String([1, 2, 4][i] === zoom))); });
    zooms.append(button); zoomButtons.push(button);
  }
  listen(mode, 'click', () => { nativeMode = !nativeMode; hover = null; });
  listen(canvas, 'pointermove', event => { hover = display.hitTest(event.clientX, event.clientY); });
  listen(canvas, 'pointerleave', () => { hover = null; });
  listen(canvas, 'click', event => {
    const cell = display.hitTest(event.clientX, event.clientY); if (!cell || blocked()) return;
    const [x, y] = core.World.curPos, dx = cell[0] - x, dy = cell[1] - y;
    if (!dx && !dy) return;
    step(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 39 : 37 : dy > 0 ? 40 : 38);
  });
  const preventScroll = (event: KeyboardEvent) => {
    if (exploring() && !options.ui().dialog && !core.Events.activeEvent() && ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'].includes(event.key)) event.preventDefault();
  };
  doc.addEventListener('keydown', preventScroll); cleanup.push(() => doc.removeEventListener('keydown', preventScroll));

  function updateSupplies(): void {
    const items = core.Path.outfit ?? {}, contents = Object.entries(items).filter(([, amount]) => amount > 0);
    const free = Math.floor(core.Path.getFreeSpace()), total = core.Path.getCapacity();
    const signature = JSON.stringify([core.World.health, core.World.water, free, total, contents]);
    if (signature === lastSupplies) return; lastSupplies = signature;
    health.textContent = `生命 ${core.World.health}/${core.World.getMaxHealth()}  ·  水 ${core.World.water}`;
    capacity.textContent = `背包余量 ${free}/${total}`;
    pack.replaceChildren(...contents.map(([key, amount]) => create('span', '', `${core.translate(key)} ${amount}`)));
  }

  function tick(now: number): void {
    if (disposed) return;
    animation = requestAnimationFrame(tick);
    const delta = lastTime ? Math.min(100, Math.max(0, now - lastTime)) : 0; lastTime = now;
    const active = exploring(), eventActive = !!core.Events.activeEvent();
    mode.hidden = !active || eventActive || failed;
    mode.textContent = nativeMode ? '地形指挥屏' : '原字符地图';
    const visible = active && !nativeMode && !eventActive && !failed;
    workspace!.dataset.terrain = visible ? 'active' : 'native';
    view!.setAttribute('aria-hidden', String(!visible)); view!.inert = !visible;
    if (!active) { frame = null; hover = null; expedition = null; lastSample = -Infinity; return; }
    if (!visible || doc.hidden) return;
    const settings = options.ui().display, motion = settings.motion && !settings.reduced;
    if (motion) elapsed += delta / 1000;
    if (now - lastPaint < 1000 / 24) return; lastPaint = now;
    try {
      const world = core.World.state!;
      if (mapRef !== world.map) { mapRef = world.map; model = createTerrainModel(mapRef!); lastSample = -Infinity; }
      if (expedition !== world) { expedition = world; hover = null; lastSample = -Infinity; }
      if (now - lastSample >= 100 || frame?.position[0] !== core.World.curPos[0] || frame?.position[1] !== core.World.curPos[1]) {
        frame = model!.sample(world.mask!, [...core.World.curPos]); lastSample = now;
      }
      if (!frame) return;
      display.draw(frame, elapsed, { motion, zoom, hover }); updateSupplies();
      const cell = hover && frame.cells[hover[0]]?.[hover[1]];
      readout.textContent = hover ? cell ? `${cell.label} · [${cell.x}, ${cell.y}] · 推演高程 ${cell.elevation}m` : `[${hover.join(', ')}] · 未探索`
        : `当前位置 [${frame.position.join(', ')}] · 已探索 ${frame.visible}/${frame.total}`;
      const locked = blocked(); for (const button of directionButtons) button.disabled = locked;
    } catch (error) {
      failed = true; workspace!.dataset.terrain = 'native'; mode.hidden = true; view!.inert = true;
      view!.setAttribute('aria-hidden', 'true'); options.onError?.(error);
    }
  }
  animation = requestAnimationFrame(tick);
  return () => {
    disposed = true; cancelAnimationFrame(animation); for (const fn of cleanup) fn();
    display.destroy(); view.replaceChildren(); mode.remove(); delete workspace.dataset.terrain;
  };
}
