import { landmarkName, message, type MessageId, type NativeRuntime } from '@district17/survival-engine';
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
  const locale = options.ui().locale;
  const t = (id: MessageId, ...values: (string | number)[]) => message(locale, id, ...values);
  const player = t('ui.map.player'), position = t('ui.map.position'), unexplored = t('ui.map.unexplored');
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => {
    const element = doc.createElement(tag); element.className = className; element.textContent = text; return element;
  };
  const supplies = create('section', 'terrain-supplies terrain-section');
  const essentials = create('div', 'terrain-essentials');
  const essential = (className: string, label: string) => {
    const cell = create('div', `terrain-essential ${className}`);
    const caption = create('small', 'terrain-supply-label', label);
    const icon = create('span', 'terrain-supply-icon');
    icon.setAttribute('aria-hidden', 'true');
    caption.append(icon);
    const value = create('strong', 'terrain-status-value');
    const rate = create('span', 'terrain-supply-rate');
    cell.append(caption, rate, value);
    essentials.append(cell);
    return { value, rate };
  };
  const water = essential('terrain-water', t('ui.map.water'));
  const rations = essential('terrain-rations', core.translate('cured meat'));
  const health = create('div', 'terrain-health'), healthValue = create('strong', 'terrain-status-value');
  const healthLabel = create('small', '', t('ui.map.health'));
  const heart = create('span', 'terrain-health-heart');
  heart.setAttribute('aria-hidden', 'true');
  healthLabel.append(heart);
  health.append(healthLabel, healthValue);
  const capacity = create('div', 'terrain-capacity'), capacityValue = create('strong', 'terrain-status-value');
  const capacityLabel = create('small', '', t('ui.map.capacityLabel'));
  const backpack = create('span', 'terrain-capacity-pack');
  backpack.setAttribute('aria-hidden', 'true');
  capacityLabel.append(backpack);
  capacity.append(capacityLabel, capacityValue);
  const inventory = create('section', 'terrain-inventory');
  const packTitle = create('h3', 'terrain-pack-heading', t('ui.map.packLabel')); packTitle.id = 'terrain-pack-heading';
  const pack = create('ul', 'terrain-pack');
  pack.setAttribute('aria-labelledby', packTitle.id);
  const packEmpty = create('p', 'terrain-pack-empty', t('ui.map.packEmpty'));
  inventory.append(packTitle, pack, packEmpty);
  supplies.append(health, essentials, capacity, inventory);
  const canvas = create('canvas', 'terrain-canvas'); canvas.width = TERRAIN_WIDTH; canvas.height = TERRAIN_HEIGHT;
  canvas.tabIndex = 0; canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('ui.map.canvasLabel'));
  const tooltip = create('div', 'terrain-hover-name'); tooltip.hidden = true; tooltip.setAttribute('role', 'tooltip');
  const help = create('span', 'terrain-help', t('ui.map.controlsHelp'));
  const zooms = create('div', 'terrain-controls'); zooms.setAttribute('role', 'group'); zooms.setAttribute('aria-label', t('hint.terrain.controls'));
  const body = create('div', 'terrain-body'), map = create('div', 'terrain-map');
  const mapSurface = create('div', 'terrain-map-surface'), mapStatus = create('div', 'terrain-map-status');
  const inspector = create('aside', 'terrain-inspector'); inspector.setAttribute('aria-label', t('ui.map.inspectorLabel'));
  inspector.append(supplies);
  const overview = create('section', 'terrain-section');
  const coverage = create('strong', 'terrain-coverage'), coordinates = create('p', 'terrain-coordinates');
  const progress = create('progress', 'terrain-progress'); progress.setAttribute('aria-label', t('ui.map.progressLabel'));
  overview.append(coverage, progress);
  inspector.append(overview);
  const location = create('div', 'terrain-player-location'); location.setAttribute('aria-label', t('ui.map.positionLabel'));
  const locationName = create('strong', 'terrain-player-place');
  location.append(create('span', 'terrain-player-label', t('ui.map.playerCaption', player, position)), locationName, coordinates);
  const legendControl = create('div', 'terrain-legend-control');
  const legendLabel = t('ui.map.legend.title');
  const legendTitle = create('h3', '', legendLabel); legendTitle.id = 'terrain-legend-title';
  const legendToggle = create('button', 'terrain-legend-toggle'); legendToggle.type = 'button';
  legendToggle.title = legendLabel;
  legendToggle.setAttribute('aria-label', legendLabel);
  legendToggle.setAttribute('aria-controls', 'terrain-legend-panel');
  legendToggle.setAttribute('aria-expanded', 'false');
  const legendIcon = create('span', 'terrain-legend-icon'); legendIcon.setAttribute('aria-hidden', 'true');
  legendToggle.append(legendIcon);
  const legend = create('section', 'terrain-legend-panel'); legend.id = 'terrain-legend-panel'; legend.hidden = true;
  legend.setAttribute('aria-labelledby', legendTitle.id);
  const legendItems = create('dl', 'terrain-legend'); legendItems.tabIndex = 0;
  const legendEntry = (glyph: string, label: string, usedOutpost = false) => {
    const item = create('div', 'terrain-legend-entry');
    item.toggleAttribute('data-used-outpost', usedOutpost);
    item.append(create('dt', '', glyph), create('dd', '', label));
    return item;
  };
  const commonLandmarks = new Set('AICSHVOYPWM');
  const terrainLegend = [
    ['@', 'ui.map.player'], ['#', 'ui.map.terrain.road'], ['/ \\ ^', 'ui.map.legend.slopes'],
    ['; %', 'ui.map.terrain.forest'], [',', 'ui.map.terrain.plain'], ['. +', 'ui.map.terrain.barren'],
  ] as const;
  const fixedLegend = [
    ...terrainLegend.map(([glyph, label]) => legendEntry(glyph, t(label))),
    ...Array.from(commonLandmarks).flatMap(glyph => {
      const name = landmarkName(glyph, locale);
      if (!name) return [];
      const entry = legendEntry(glyph, name);
      return glyph === core.World.TILE.OUTPOST ? [entry, legendEntry(glyph, t('ui.map.outpost.used'), true)] : [entry];
    }),
  ];
  legendItems.append(...fixedLegend);
  legend.append(legendTitle, legendItems);
  legendControl.append(legendToggle, legend);
  mapSurface.append(canvas, tooltip);
  mapStatus.append(legendControl, help, location, zooms);
  map.append(mapSurface, mapStatus); body.append(map, inspector);
  view.append(body);
  view.inert = true; view.setAttribute('aria-hidden', 'true');
  let display: TerrainDisplay;
  try { display = new TerrainDisplay(canvas); }
  catch (error) { view.replaceChildren(); options.onError?.(error); return () => {}; }
  const storedZoom = core.State.config?.terrainZoom;
  let zoom = storedZoom === 1 || storedZoom === 2 || storedZoom === 4 ? storedZoom : 2, frame: TerrainFrame | null = null;
  let pointer: [number, number] | null = null;
  let hover: [number, number] | null = null, model: ReturnType<typeof createTerrainModel> | undefined;
  let mapRef: string[][] | undefined, expedition: object | null = null;
  let elapsed = 0, lastTime = 0, lastPaint = -Infinity, lastSample = -Infinity, lastSupplies = '', lastPack = '';
  let animation = 0, disposed = false, failed = false;
  const cleanup: Array<() => void> = [];
  const listen = <K extends keyof HTMLElementEventMap>(element: HTMLElement, event: K, fn: (event: HTMLElementEventMap[K]) => void) => {
    element.addEventListener(event, fn); cleanup.push(() => element.removeEventListener(event, fn));
  };
  const isMovementKey = (key: string) => /^(Arrow(Up|Down|Left|Right)|[wasd])$/i.test(key);
  listen(pack, 'keydown', event => { if (isMovementKey(event.key)) event.stopPropagation(); });
  const exploring = () => core.Engine.activeModule === core.World && !!core.World.state?.map && !!core.World.state.mask && !core.World.dead;
  const blocked = () => !exploring() || !!core.Engine.keyLock || !!core.Events.activeEvent() || !!options.ui().dialog;
  const closeLegend = () => {
    legend.hidden = true;
    legendToggle.setAttribute('aria-expanded', 'false');
  };
  listen(legendToggle, 'click', () => {
    if (!legend.hidden) { closeLegend(); return; }
    if (blocked()) return;
    const discovered = new Map<string, string>();
    for (const column of frame?.cells ?? []) {
      for (const cell of column) {
        if (cell?.landmark && !commonLandmarks.has(cell.glyph)) discovered.set(cell.glyph, cell.label);
      }
    }
    legendItems.replaceChildren(...fixedLegend, ...Array.from(discovered, ([glyph, label]) => legendEntry(glyph, label)));
    legendItems.scrollTop = 0;
    legend.hidden = false;
    legendToggle.setAttribute('aria-expanded', 'true');
    tooltip.hidden = true;
  });
  const dismissLegend = (event: MouseEvent) => {
    if (!legend.hidden && !event.composedPath().includes(legendControl)) closeLegend();
  };
  const onLegendKeyDown = (event: KeyboardEvent) => {
    if (legend.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeLegend();
      legendToggle.focus({ preventScroll: true });
    } else if (isMovementKey(event.key)) {
      event.stopPropagation();
    }
  };
  doc.addEventListener('click', dismissLegend);
  doc.addEventListener('keydown', onLegendKeyDown, true);
  cleanup.push(() => {
    doc.removeEventListener('click', dismissLegend);
    doc.removeEventListener('keydown', onLegendKeyDown, true);
  });
  const step = (which: number) => {
    if (blocked()) return;
    // Engine/World keyDown own boundary checks and the full movement settlement.
    core.Engine.keyDown(jquery.Event('keydown', { which, keyCode: which }) as JQuery.KeyDownEvent);
    lastSample = -Infinity;
  };
  const zoomButtons: HTMLButtonElement[] = [];
  for (const value of [1, 2, 4]) {
    const button = create('button', '', value + '×'); button.type = 'button'; button.dataset.mapZoom = String(value);
    button.title = t(value === 1 ? 'hint.terrain.overview' : 'hint.terrain.zoom', value);
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(value === zoom));
    listen(button, 'click', () => { zoom = value; core.$SM.set('config.terrainZoom', value); hover = null; tooltip.hidden = true; zoomButtons.forEach((b, i) => b.setAttribute('aria-pressed', String([1, 2, 4][i] === zoom))); });
    zooms.append(button); zoomButtons.push(button);
  }
  function updateTooltip(): void {
    if (!hover || !pointer || !frame || blocked() || !legend.hidden) { tooltip.hidden = true; return; }
    const cell = frame.cells[hover[0]]?.[hover[1]];
    const ours = hover[0] === frame.position[0] && hover[1] === frame.position[1];
    const name = ours ? t('ui.map.hover', player, cell?.label ?? position) : cell?.label ?? unexplored;
    tooltip.textContent = t('ui.map.hover', name, t('ui.map.coordinates', hover[0], hover[1]));
    tooltip.toggleAttribute('data-used-outpost', cell?.usedOutpost === true);
    tooltip.hidden = false;
    const rect = mapSurface.getBoundingClientRect();
    const x = (pointer[0] - rect.left) * mapSurface.clientWidth / Math.max(1, rect.width);
    const y = (pointer[1] - rect.top) * mapSurface.clientHeight / Math.max(1, rect.height);
    tooltip.style.left = `${Math.max(4, Math.min(x + 12, mapSurface.clientWidth - tooltip.offsetWidth - 4))}px`;
    tooltip.style.top = `${Math.max(4, Math.min(y + 16, mapSurface.clientHeight - tooltip.offsetHeight - 4))}px`;
  }
  listen(canvas, 'pointermove', event => {
    pointer = [event.clientX, event.clientY]; hover = display.hitTest(...pointer); updateTooltip();
  });
  listen(canvas, 'pointerleave', () => { hover = null; pointer = null; tooltip.hidden = true; });
  listen(canvas, 'keydown', event => { if (event.key === 'Escape') { hover = null; tooltip.hidden = true; } });
  listen(canvas, 'click', event => {
    const cell = display.hitTest(event.clientX, event.clientY); if (!cell || blocked() || !legend.hidden) return;
    const [x, y] = core.World.curPos, dx = cell[0] - x, dy = cell[1] - y;
    if (!dx && !dy) return;
    step(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 39 : 37 : dy > 0 ? 40 : 38);
  });
  const preventScroll = (event: KeyboardEvent) => {
    if (exploring() && !options.ui().dialog && !core.Events.activeEvent() && ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'].includes(event.key)) event.preventDefault();
  };
  doc.addEventListener('keydown', preventScroll); cleanup.push(() => doc.removeEventListener('keydown', preventScroll));

  function updateSupplies(): void {
    const items = core.Path.outfit ?? {};
    const contents = Object.entries(items).filter(([key, amount]) => key !== 'cured meat' && amount > 0);
    const free = Math.floor(core.Path.getFreeSpace()), total = core.Path.getCapacity();
    const maxHealth = core.World.getMaxHealth();
    const rationCount = items['cured meat'] || 0;
    const waterSteps = core.World.getSupplyStepInterval('water');
    const rationSteps = core.World.getSupplyStepInterval('rations');
    const packSignature = JSON.stringify(contents);
    const signature = JSON.stringify([core.World.health, maxHealth, core.World.water, rationCount,
      waterSteps, rationSteps, free, total, packSignature]);
    if (signature === lastSupplies) return; lastSupplies = signature;
    healthValue.textContent = `${core.World.health}/${maxHealth}`;
    water.value.textContent = String(core.World.water);
    rations.value.textContent = String(rationCount);
    water.rate.textContent = waterSteps === 1 ? t('ui.map.supplyUse.one') : t('ui.map.supplyUse.many', waterSteps);
    rations.rate.textContent = rationSteps === 1 ? t('ui.map.supplyUse.one') : t('ui.map.supplyUse.many', rationSteps);
    capacityValue.textContent = `${free}/${total}`;
    if (packSignature === lastPack) return;
    lastPack = packSignature;
    pack.hidden = !contents.length;
    pack.tabIndex = contents.length ? 0 : -1;
    packEmpty.hidden = !!contents.length;
    pack.replaceChildren(...contents.map(([key, amount]) => {
      const item = create('li', 'terrain-pack-item');
      const name = create('span', 'terrain-item-name', core.translate(key));
      name.title = name.textContent!;
      item.append(name, create('b', 'terrain-item-amount', amount.toLocaleString(locale)));
      return item;
    }));
  }

  let lastAnalysis = '';
  function updateAnalysis(current: TerrainFrame): void {
    const cell = current.cells[current.position[0]]?.[current.position[1]];
    const signature = JSON.stringify([current.position, current.visible, current.total, cell?.label, cell?.usedOutpost]);
    if (signature === lastAnalysis) return; lastAnalysis = signature;
    const percent = current.total ? current.visible / current.total * 100 : 0;
    coverage.textContent = t('ui.map.coverage', percent.toFixed(1), current.visible, current.total);
    progress.max = Math.max(1, current.total); progress.value = current.visible;
    coordinates.textContent = t('ui.map.coordinates', ...current.position);
    locationName.textContent = cell?.label ?? unexplored;
    locationName.toggleAttribute('data-used-outpost', cell?.usedOutpost === true);
  }

  function tick(now: number): void {
    if (disposed) return;
    animation = requestAnimationFrame(tick);
    const delta = lastTime ? Math.min(100, Math.max(0, now - lastTime)) : 0; lastTime = now;
    const active = exploring();
    const visible = active && !core.Events.activeEvent() && !failed;
    workspace!.dataset.terrain = visible ? 'active' : 'native';
    view!.setAttribute('aria-hidden', String(!visible)); view!.inert = !visible;
    const { display: settings, dialog } = options.ui();
    const motion = settings.motion && !settings.reduced;
    if (!legend.hidden && (!visible || doc.hidden || dialog)) closeLegend();
    view!.toggleAttribute('data-supply-pulse', visible && !doc.hidden && !dialog && motion);
    if (!visible) tooltip.hidden = true;
    if (!active) { frame = null; hover = null; expedition = null; lastSample = -Infinity; return; }
    if (!visible || doc.hidden) return;
    if (motion) elapsed += delta / 1000;
    if (now - lastPaint < 1000 / 24) return; lastPaint = now;
    try {
      const world = core.World.state!;
      if (mapRef !== world.map) { mapRef = world.map; model = createTerrainModel(mapRef!, locale); lastSample = -Infinity; }
      if (expedition !== world) { expedition = world; hover = null; lastSample = -Infinity; }
      if (now - lastSample >= 100 || frame?.position[0] !== core.World.curPos[0] || frame?.position[1] !== core.World.curPos[1]) {
        frame = model!.sample(world.mask!, [...core.World.curPos], core.World.outpostUsed); lastSample = now;
      }
      if (!frame) return;
      display.draw(frame, elapsed, { motion, zoom, hover }); updateSupplies(); updateAnalysis(frame); updateTooltip();
    } catch (error) {
      failed = true; tooltip.hidden = true; workspace!.dataset.terrain = 'native'; view!.inert = true;
      view!.removeAttribute('data-supply-pulse'); view!.setAttribute('aria-hidden', 'true'); options.onError?.(error);
    }
  }
  animation = requestAnimationFrame(tick);
  return () => {
    disposed = true; cancelAnimationFrame(animation); for (const fn of cleanup) fn();
    display.destroy(); view.replaceChildren(); view.removeAttribute('data-supply-pulse'); delete workspace.dataset.terrain;
  };
}
