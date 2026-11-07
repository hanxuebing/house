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
  const workspace = doc.getElementById('native-workspace-body');
  if (!view || !workspace) return () => {};
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => {
    const element = doc.createElement(tag); element.className = className; element.textContent = text; return element;
  };
  const supplies = create('div', 'terrain-supplies'), health = create('div', 'terrain-health');
  const healthValue = create('strong', 'terrain-status-value'), waterValue = create('strong', 'terrain-status-value');
  const water = create('div', 'terrain-water');
  health.append(create('small', '', '生命'), healthValue);
  water.append(create('small', '', '饮水'), waterValue);
  const pack = create('div', 'terrain-pack'), capacity = create('span', 'terrain-capacity');
  pack.setAttribute('aria-label', '本次探索的全部背包物品');
  supplies.append(health, water, capacity, pack);
  const canvas = create('canvas', 'terrain-canvas'); canvas.width = TERRAIN_WIDTH; canvas.height = TERRAIN_HEIGHT;
  canvas.tabIndex = 0; canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '实时城市地形图。方向键或WASD移动，也可点击玩家周围的方向单步移动。');
  const tooltip = create('div', 'terrain-hover-name'); tooltip.hidden = true; tooltip.setAttribute('role', 'tooltip');
  const help = create('span', 'terrain-help', 'WASD / 方向键 · 点击单步');
  const controls = create('div', 'terrain-controls'); controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', '探索方向');
  const zooms = create('div', 'terrain-controls'); zooms.setAttribute('role', 'group'); zooms.setAttribute('aria-label', '地图缩放');
  const body = create('div', 'terrain-body'), map = create('div', 'terrain-map');
  const inspector = create('aside', 'terrain-inspector'); inspector.setAttribute('aria-label', '探索补给、进度与地图图例');
  const section = (title: string) => {
    const element = create('section', 'terrain-section'); if (title) element.append(create('h3', '', title)); inspector.append(element); return element;
  };
  supplies.classList.add('terrain-section'); inspector.append(supplies);
  const overview = section(''), coverage = create('strong', 'terrain-coverage'), coordinates = create('p', 'terrain-coordinates');
  const progress = create('progress', 'terrain-progress'); progress.setAttribute('aria-label', '地图探索进度');
  overview.append(coverage, progress);
  const location = create('div', 'terrain-player-location'); location.setAttribute('aria-label', '玩家当前位置');
  const locationName = create('strong', 'terrain-player-place');
  location.append(create('span', 'terrain-player-label', '@ 我们 · 当前位置'), locationName, coordinates);
  const legend = section('地标与地形'), legendItems = create('div', 'terrain-legend');
  legend.classList.add('terrain-legend-section');
  for (const [glyph, label] of [['@', '我们'], ['A', '营地'], ['I C S', '资源矿点'], ['H V', '旧屋 / 洞穴'], ['O Y', '小镇 / 废城'], ['P #', '据点 / 道路'], ['W', '坠毁飞船'], ['M', '低地沼泽'], ['/ \u005c\u005c ^', '山脊 / 坡面'], ['; : %', '林地 / 密林'], ['. , _', '荒地 / 平原'], ['~', '低地 / 湿地']]) {
    const item = create('span', ''); item.append(create('b', '', glyph), doc.createTextNode(label)); legendItems.append(item);
  }
  legend.append(legendItems);
  inspector.append(create('p', 'terrain-caveat', '平安返营后保存探索发现。'));
  map.append(canvas, location, tooltip); body.append(map, inspector);
  const navigation = section(''); navigation.classList.add('terrain-navigation');
  navigation.append(controls, zooms, help); view.append(body);
  view.inert = true; view.setAttribute('aria-hidden', 'true');
  let display: TerrainDisplay;
  try { display = new TerrainDisplay(canvas); }
  catch (error) { view.replaceChildren(); options.onError?.(error); return () => {}; }
  const storedZoom = core.State.config?.terrainZoom;
  let zoom = storedZoom === 1 || storedZoom === 2 || storedZoom === 4 ? storedZoom : 2, frame: TerrainFrame | null = null;
  let pointer: [number, number] | null = null;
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
    const button = create('button', '', value + '×'); button.type = 'button'; button.title = value === 1 ? '查看全图' : `放大 ${value} 倍`;
    button.setAttribute('aria-pressed', String(value === zoom));
    listen(button, 'click', () => { zoom = value; core.$SM.set('config.terrainZoom', value); hover = null; tooltip.hidden = true; zoomButtons.forEach((b, i) => b.setAttribute('aria-pressed', String([1, 2, 4][i] === zoom))); });
    zooms.append(button); zoomButtons.push(button);
  }
  function updateTooltip(): void {
    if (!hover || !pointer || !frame || blocked()) { tooltip.hidden = true; return; }
    const cell = frame.cells[hover[0]]?.[hover[1]];
    const ours = hover[0] === frame.position[0] && hover[1] === frame.position[1];
    const name = ours ? '我们 · ' + (cell?.label ?? '当前位置') : cell?.label ?? '未探索';
    tooltip.textContent = `${name} · X ${hover[0]} / Y ${hover[1]}`;
    tooltip.hidden = false;
    const rect = map.getBoundingClientRect();
    const x = (pointer[0] - rect.left) * map.clientWidth / Math.max(1, rect.width);
    const y = (pointer[1] - rect.top) * map.clientHeight / Math.max(1, rect.height);
    tooltip.style.left = `${Math.max(4, Math.min(x + 12, map.clientWidth - tooltip.offsetWidth - 4))}px`;
    tooltip.style.top = `${Math.max(4, Math.min(y + 16, map.clientHeight - tooltip.offsetHeight - 4))}px`;
  }
  listen(canvas, 'pointermove', event => {
    pointer = [event.clientX, event.clientY]; hover = display.hitTest(...pointer); updateTooltip();
  });
  listen(canvas, 'pointerleave', () => { hover = null; pointer = null; tooltip.hidden = true; });
  listen(canvas, 'keydown', event => { if (event.key === 'Escape') { hover = null; tooltip.hidden = true; } });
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
    const maxHealth = core.World.getMaxHealth();
    const signature = JSON.stringify([core.World.health, maxHealth, core.World.water, free, total, contents]);
    if (signature === lastSupplies) return; lastSupplies = signature;
    healthValue.textContent = `${core.World.health}/${maxHealth}`;
    waterValue.textContent = String(core.World.water);
    supplies.classList.toggle('terrain-supplies-dense', contents.length > 12);
    capacity.textContent = `背包余量 ${free}/${total}`;
    pack.replaceChildren(...contents.map(([key, amount]) => {
      const item = create('span', 'terrain-pack-item');
      item.append(create('span', 'terrain-item-name', core.translate(key)), create('b', 'terrain-item-amount', String(amount)));
      return item;
    }));
  }

  let lastAnalysis = '';
  function updateAnalysis(current: TerrainFrame): void {
    const signature = JSON.stringify([current.position, current.visible, current.total]);
    if (signature === lastAnalysis) return; lastAnalysis = signature;
    const percent = current.total ? current.visible / current.total * 100 : 0;
    coverage.textContent = `已探索 ${percent.toFixed(1)}% · ${current.visible} / ${current.total} 格`;
    progress.max = Math.max(1, current.total); progress.value = current.visible;
    coordinates.textContent = `X ${current.position[0]} / Y ${current.position[1]}`;
    locationName.textContent = current.cells[current.position[0]]?.[current.position[1]]?.label ?? '未探索';
  }

  function tick(now: number): void {
    if (disposed) return;
    animation = requestAnimationFrame(tick);
    const delta = lastTime ? Math.min(100, Math.max(0, now - lastTime)) : 0; lastTime = now;
    const active = exploring(), eventActive = !!core.Events.activeEvent();
    const visible = active && !eventActive && !failed;
    workspace!.dataset.terrain = visible ? 'active' : 'native';
    view!.setAttribute('aria-hidden', String(!visible)); view!.inert = !visible;
    if (!visible) tooltip.hidden = true;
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
      display.draw(frame, elapsed, { motion, zoom, hover }); updateSupplies(); updateAnalysis(frame); updateTooltip();
      const locked = blocked(); for (const button of directionButtons) button.disabled = locked;
    } catch (error) {
      failed = true; tooltip.hidden = true; workspace!.dataset.terrain = 'native'; view!.inert = true;
      view!.setAttribute('aria-hidden', 'true'); options.onError?.(error);
    }
  }
  animation = requestAnimationFrame(tick);
  return () => {
    disposed = true; cancelAnimationFrame(animation); for (const fn of cleanup) fn();
    display.destroy(); view.replaceChildren(); delete workspace.dataset.terrain;
  };
}
