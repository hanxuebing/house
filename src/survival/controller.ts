import { nextTick, reactive } from 'vue';
import type { NativeRuntime, NativeLocation, NativeState } from '@district17/survival-engine';
import { createInitialUiState, isSettingsDialog, type DeparturePhase, type SurvivalUiController, type SurvivalActionId, type TerminalDialog, type WorkspaceTask } from './ui/types';
import { productionReadout } from './production';
import { itemHelpDescriptions } from './hints/item-help';
import { memorialCount, reconcileSociety } from './domain/society';
import { DAY_SECONDS, districtState, advanceDistrict, prepareInteraction, localReaction, settlePrepared,
  decisionPayload, memorySummary, reportDetails, reportText } from './domain/interactions';
import { checkJevConnection, requestReaction } from './domain/decision-client';
import { isRecord } from './domain/types';
import type { Resident, InteractionAction, NativeModuleName, RoutePayment, SceneSnapshot } from './domain/types';
import { actionView, controlNode, dispatchNative, hasLocation, nativeAway, nativeRequired, usesStarterFuel } from './native-controls';
import { STORY_OPENING_LOG, storyChapter } from './domain/story';
import { eventIllustration } from './ui/event-illustration';
import { openingGuidance } from './opening-guidance';

const TEMPERATURE_LABELS = ['freezing', 'cold', 'mild', 'warm', 'hot'] as const;
const FIRE_LABELS = ['dead', 'smoldering', 'flickering', 'burning', 'roaring'] as const;
const SOUND_PREFERENCE_KEY = 'district17-sound-enabled-v1';
const JEV_KEY_STORAGE = 'district17-jev-key-v1';

function readJevKey(storage?: Storage): { key: string; connected: boolean } {
  const saved = storage?.getItem(JEV_KEY_STORAGE) ?? '';
  if (saved.startsWith('{')) {
    try {
      const record: unknown = JSON.parse(saved);
      if (isRecord(record) && typeof record.key === 'string' && typeof record.connected === 'boolean') {
        return { key: record.key, connected: record.connected };
      }
    } catch { /* Older versions stored the Key directly. */ }
  }
  return { key: saved, connected: false };
}

export interface SurvivalController extends SurvivalUiController {
  connect(core: NativeRuntime, jquery: JQueryStatic): void;
  requestSoundChoice(): void;
  setDeparturePhase(phase: DeparturePhase): void;
  synchronize(): void;
  snapshot(): SceneSnapshot;
  selectResident(resident: Resident): void;
  reportError(error: unknown): void;
  dispose(): void;
}

/** Vue owns UI values. Only the native simulation settles actions and stores. */
export function createSurvivalController({ document: doc = globalThis.document, clock = () => performance.now(), autoTick = true, jevAvailable = false } = {}): SurvivalController {
  const state = reactive(createInitialUiState(jevAvailable));
  try {
    const preference = doc.defaultView?.localStorage.getItem(SOUND_PREFERENCE_KEY);
    if (preference === 'true' || preference === 'false') {
      state.sound.enabled = preference === 'true'; state.sound.promptPending = false;
    }
  } catch { /* Keep the choice available when browser storage is unavailable. */ }
  let core: NativeRuntime | undefined, jquery: JQueryStatic | undefined;
  let disposed = false, key = '', selected: Resident | null = null, roster: Resident[] = [];
  let keyStorageFailed = false;
  let verifiedDraft = '';
  let pending: AbortController | null = null, requestVersion = 0, priorKeyLock = false;
  let keyCheck: AbortController | null = null;
  let lastState: NativeState | undefined, lastModule: NativeLocation | undefined;
  let lastClock = clock(), lastDistrictSample = -Infinity;
  let timer: ReturnType<typeof setInterval> | undefined;
  let ignition = 0, firstFireArmed = false;
  let soundPromptRequested = false;
  const cleanups: Array<() => void> = [];

  if (jevAvailable) {
    try { ({ key, connected: state.key.connected } = readJevKey(doc.defaultView?.localStorage)); }
    catch { /* Keep Jev available for this page when browser storage is unavailable. */ }
    state.key.configured = !!key;
    state.key.connected = !!key && state.key.connected;
    resetKeyCheck();
  }

  function moduleName(): NativeModuleName {
    if (!core) return 'room';
    for (const [name, module] of [['world', core.World], ['path', core.Path], ['outside', core.Outside],
      ['ship', core.Ship], ['space', core.Space], ['fabricator', core.Fabricator]] as const) {
      if (core.Engine.activeModule === module) return name;
    }
    return 'room';
  }

  function cancelPending(): void {
    requestVersion++; pending?.abort(); pending = null; state.resident.busy = false;
  }

  function resetKeyCheck(): void {
    keyCheck?.abort(); keyCheck = null; state.key.checking = false;
    updateKeyStatus();
  }

  function updateKeyStatus(): void {
    const draft = state.key.draft.trim();
    state.key.canApply = !!draft && draft !== key;
    if (state.key.canApply) {
      state.key.status = draft === verifiedDraft ? '新 Key 检测成功，启用后生效。' : '输入的 Key 尚未启用。';
      return;
    }
    if (!key) {
      state.key.status = keyStorageFailed ? '本页已停用 Jev。浏览器未能删除已保存的 Key。' : '当前使用本地回应。';
      return;
    }
    const status = state.key.connected ? '当前已连接（最近一次检测成功）。' : 'Key 已启用，等待检测。';
    state.key.status = status + (keyStorageFailed ? '浏览器未能保存设置，Key 仅在本页启用。' : '');
  }

  function setActiveKey(value: string, connected: boolean): void {
    if (key !== value || (state.key.connected && !connected)) cancelPending();
    key = value;
    state.key.configured = !!key;
    state.key.connected = !!key && connected;
  }

  function persistKey(onlyIfStillSaved = false): void {
    try {
      const storage = doc.defaultView?.localStorage;
      if (onlyIfStillSaved && storage && readJevKey(storage).key !== key) return;
      if (key) storage?.setItem(JEV_KEY_STORAGE, JSON.stringify({ key, connected: state.key.connected }));
      else storage?.removeItem(JEV_KEY_STORAGE);
      keyStorageFailed = !storage;
    } catch { keyStorageFailed = true; }
  }

  function saveKey(value: string, connected = false): void {
    setActiveKey(value, connected);
    persistKey();
    state.key.draft = state.dialog === 'key' ? value : '';
    verifiedDraft = '';
    resetKeyCheck();
  }

  function closeDialog(kind: TerminalDialog): void {
    if (state.dialog !== kind) return;
    if (kind === 'sound' && state.sound.promptPending) commitSoundPreference(false);
    state.dialog = null;
    if (core) core.Engine.keyLock = priorKeyLock || !!core.Events.activeEvent();
    priorKeyLock = false;
    if (kind === 'resident') { cancelPending(); selected = null; state.resident.proposal = ''; }
    if (kind === 'key') {
      state.key.draft = '';
      verifiedDraft = '';
      resetKeyCheck();
    }
  }

  function commitSoundPreference(enabled: boolean): void {
    state.sound.enabled = enabled; state.sound.promptPending = false;
    try { doc.defaultView?.localStorage.setItem(SOUND_PREFERENCE_KEY, String(enabled)); }
    catch { /* The current session can still use the selected sound setting. */ }
  }

  function openDialog(kind: TerminalDialog): void {
    if (!core || disposed || state.dialog || core.Events.activeEvent()) return;
    if (kind === 'key' && !jevAvailable) return;
    priorKeyLock = !!core.Engine.keyLock;
    core.Engine.keyLock = true; core.Engine.keyPressed = false; state.dialog = kind;
    if (kind === 'key') {
      state.key.draft = key;
      updateKeyStatus();
    }
  }

  function snapshot(): SceneSnapshot {
    if (!core) return { roster, options: state.display };
    const module = moduleName();
    const frozen = state.departurePhase === 'cruising' || state.departurePhase === 'finishing';
    const savedElapsed = isRecord(core.State.district17) ? core.State.district17.elapsed : undefined;
    // The renderer keeps requesting snapshots during departure. Read its clock
    // without normalizing the run or recreating fields cleared by the ending.
    const elapsed = frozen
      ? typeof savedElapsed === 'number' && Number.isFinite(savedElapsed) ? Math.max(0, savedElapsed) : 0
      : districtState(core.State).elapsed;
    return {
      population: core.State.game?.population || 0, fire: core.State.game?.fire?.value || 0,
      ignition,
      builder: core.State.game?.builder?.level ?? -1, buildings: core.State.game?.buildings || {},
      deaths: memorialCount(core.State.emberSociety),
      memorialSeed: isRecord(core.State.emberSociety) ? Number(core.State.emberSociety.seed) || 0 : 0,
      roster, away: module === 'world', module,
      location: module === 'world' && Array.isArray(core.World.curPos) ? { x: core.World.curPos[0], y: core.World.curPos[1] } : null,
      elapsed, day: Math.floor(elapsed / DAY_SECONDS) + 1, options: state.display,
    };
  }

  function focusWorkspace(): void {
    void nextTick(() => { if (!disposed && state.workspaceOpen) doc.getElementById('native-workspace-body')?.focus({ preventScroll: true }); });
  }
  function travel(module: NativeLocation): void {
    if (core && hasLocation(module) && core.Engine.activeModule !== module) core.Engine.travelTo(module);
  }
  function taskLocation(task: WorkspaceTask): NativeLocation | undefined {
    if (!core) return;
    return { room: core.Room, outside: core.Outside, path: core.Path, ship: core.Ship, fabricator: core.Fabricator }[task];
  }
  function openWorkspace(module?: NativeLocation): void {
    if (core?.Engine.GAME_OVER || (module && !hasLocation(module))) return;
    state.workspaceOpen = true;
    // The body remains measured offscreen; Vue only reveals its existing nodes.
    if (module) {
      // Opening construction is the replacement for visiting the native room
      // tab, including its pending builder introduction when already at camp.
      if (module === core?.Room && core.Engine.activeModule === module) module.onArrival?.();
      else travel(module);
    }
    syncActions();
    focusWorkspace();
  }

  function syncActions(): void {
    if (!core || !jquery) return;
    const required = nativeRequired(core), module = core.Engine.activeModule;
    state.musicCue = state.departurePhase === 'finishing' ? 'silent'
      : module === core.Space ? 'departure' : core.Engine.GAME_OVER ? 'silent' : 'gameplay';
    const activeEvent = core.Events.activeEvent();
    state.eventActive = !!activeEvent;
    state.eventIllustration = eventIllustration(activeEvent || null, activeEvent?.scenes?.[core.Events.activeScene || ''], core.translate);
    state.saveAvailable = !core.Engine.GAME_OVER && !(core.Engine.activeModule === core.Space && core.Space.done);
    state.workspaceRequired = required;
    if (core.Engine.GAME_OVER) state.workspaceOpen = false;
    // Safe return settles in Path; leave preparation available without opening it.
    else if (lastModule === core.World && module === core.Path) state.workspaceOpen = false;
    else if ((required && (!state.workspaceOpen || module !== lastModule)) || (module !== lastModule && [core.Path, core.Ship, core.Fabricator].some(task => task === module))) { state.workspaceOpen = true; focusWorkspace(); }
    lastModule = module;
    const blocked = state.eventActive || nativeAway(core);
    state.workspaceModule = moduleName();
    state.workspaceTasks = ([['room', '建设与制作'], ['outside', '居民与分工'], ['path', '行囊与出发'], ['fabricator', '自动制造'], ['ship', '运输艇']] as const)
      .map(([id, label]) => ({ id, label, available: hasLocation(taskLocation(id)!) }));
    state.production = productionReadout(core.State, key => core!.translate(key));
    state.actions.fire = actionView(controlNode(doc, 'fire', core), core, jquery, Number(core.State.game?.fire?.value) > 0 ? '添柴' : '点火', blocked);
    state.actions.gather = actionView(controlNode(doc, 'gather', core), core, jquery, '搜集', blocked);
    state.actions.traps = actionView(controlNode(doc, 'traps', core), core, jquery, '检查陷阱', blocked);
    state.opening = openingGuidance(core, doc.defaultView?.performance.now() ?? performance.now());
    state.actions.gather.unlock = state.opening.gather;
    state.actions.traps.unlock = state.opening.traps;
    const canPack = hasLocation(core.Path);
    state.actions.pack = { label: '背包 / 出发', state: canPack ? '整备 / 装备' : '未解锁', disabled: blocked || !canPack, progress: 0, cooling: false, title: '' };
    state.buildDisabled = blocked || !doc.querySelector('#buildBtns .button, #craftBtns .button, #buyBtns .button');
    state.workersDisabled = blocked || !hasLocation(core.Outside);
    state.workspaceStatus = state.workspaceOpen ? required ? '当前行动进行中' : '点击收起' : '点击展开';
    const workspaceTitles: Record<NativeModuleName, string> = { room: '建设与制作', outside: '居民与分工', path: '行囊整备',
      world: '城市探索', ship: '运输艇整备', space: '飞行控制', fabricator: '自动制造' };
    state.workspaceTitle = workspaceTitles[moduleName()];
    const modes: Record<NativeModuleName, string> = { world: 'CITY / 外出探索', space: 'FLIGHT / 最终飞行', path: 'PACK / 出发准备',
      fabricator: 'FABRICATOR / 制造', ship: 'TRANSPORT / 运输艇', room: 'SIGNAL / SHELTER', outside: 'SIGNAL / SHELTER' };
    state.mode = modes[moduleName()];
    state.story = storyChapter(core.State, moduleName());
    const stores = core.State.stores || {}, number = (key: string) => Number.isFinite(Number(stores[key])) ? Math.max(0, Math.floor(Number(stores[key]))).toLocaleString('zh-CN') : '—';
    state.buildings = Object.entries(core.State.game?.buildings || {})
      .filter(([, count]) => typeof count === 'number' && Number.isFinite(count) && count > 0)
      .map(([key, count]) => ({ key, label: core!.translate(key), quantity: Math.floor(Number(count)).toLocaleString('zh-CN'),
        description: itemHelpDescriptions[key] || '已建成的营地设施。' }));
    state.supplies = [...new Set(['wood', 'cured meat', ...Object.keys(stores)])].map(key => ({
      key, label: core!.translate(key), quantity: Object.hasOwn(stores, key) ? number(key) : key === 'wood' ? '0' : '—',
    }));
  }

  function syncDistrict(now: number): void {
    if (!core) return;
    const run = core.State, elapsed = Math.min(2, Math.max(0, (now - lastClock) / 1000)); lastClock = now;
    const data = districtState(run);
    if (!data.introduced) {
      data.introduced = true;
      for (const text of STORY_OPENING_LOG) core.Notifications.notify(null, text);
      core.Engine.saveGame();
    }
    for (const report of advanceDistrict(run, elapsed)) core.Notifications.notify(null, '你平安带回了见闻，核实了' + reportText(report) + '。提供路线的人会记得你回来过。');
    const existed = !!run.emberSociety, previousPopulation = roster.length;
    const result = reconcileSociety(run, run.game?.population || 0); roster = result.roster;
    if (existed && result.added.length) {
      for (const resident of result.added.slice(0, 3)) core.Notifications.notify(null, resident.appearance + '拍掉肩上的灰，在火边站了一会儿，才把行李放下。');
      if (result.added.length > 3) core.Notifications.notify(null, '还有' + (result.added.length - 3) + '个身影跟进来。空院子里终于有了低低的说话声。');
    }
    if (!existed || previousPopulation !== roster.length) core.Engine.saveGame();
    state.population = '幸存者 ' + roster.length + ' / 80';
    const view = snapshot(); state.caption = '灾后第' + view.day + '日 · ' + (view.away ? '带着补给走进废城' : '12号线高+园站 · 炉火与避难处');
    state.status = view.module === 'world' ? '方向键 / WASD探索城市。每一步消耗补给，平安回来才保存新发现。'
      : view.module === 'path' ? '准备口粮、饮水、背包和装备。再想想，这一趟最想带回什么。'
      : view.module === 'space' ? '地面缩成一片灰色。最后一段路，靠你自己飞过去。'
      : usesStarterFuel(core) ? '开局点火和添柴使用炉旁备用柴。开放搜集后，炉火改用营地库存里的废木材。'
      : roster.length ? '安排生产，修好能用的东西。你可以与灯下的人交涉，交换真实路线，再带着见闻回来。'
      : '先照看好炉火，再去捡些废木材。陌生人会沿着灯光找来。';
    if (selected && !roster.some(resident => resident.id === selected?.id)) closeDialog('resident');
    if (selected) state.resident.memory = memorySummary(run, selected.id);
    state.intel.visible = !!run.game?.world?.map || data.reports.length > 0;
    state.intel.reports = data.reports.map(report => ({ id: report.id, ...reportDetails(report), verified: report.verified }));
    state.intel.status = data.reports.length ? `${data.reports.length}条路线，${data.reports.filter(report => report.verified).length}条已返营核验。情报不改变迷雾；实地发现仍按原探索规则保存。`
      : '还没有记录。城市图解锁后，可以向熟悉街道的人交换路线。';
  }

  function synchronize(): void {
    if (disposed || !core) return;
    if (lastState !== core.State) {
      state.storyRun++;
      if (lastState && core.Engine.activeModule !== core.Space) state.departurePhase = 'idle';
      if (state.dialog && !isSettingsDialog(state.dialog)) closeDialog(state.dialog);
      cancelPending(); roster = []; selected = null; lastState = core.State; lastDistrictSample = -Infinity;
      firstFireArmed = Number(core.State.game?.fire?.value || 0) <= 0 && Number(core.State.game?.builder?.level ?? -1) < 0;
    }
    if (firstFireArmed && Number(core.State.game?.fire?.value) > 0) { firstFireArmed = false; ignition++; }
    if (isSettingsDialog(state.dialog)) core.Engine.keyLock = true;
    else if (core.Events.activeEvent() && state.dialog) closeDialog(state.dialog);
    syncActions();
    const now = clock();
    const districtFrozen = state.departurePhase === 'cruising' || state.departurePhase === 'finishing';
    // Waiting for the departure track must not advance gifts or rebuild a cleared
    // ending save. Keep the sampling clocks current so this time is never caught up.
    if (districtFrozen) { lastClock = now; lastDistrictSample = now; }
    if (doc.hidden) return;
    if (!districtFrozen && now - lastDistrictSample >= 750) { syncDistrict(now); lastDistrictSample = now; }
    const value = core.State.game?.temperature?.value;
    const level = value !== undefined && TEMPERATURE_LABELS[value] ? value : null;
    if (state.temperature.level !== level) {
      state.temperature = { level, label: level === null ? '等待读数' : core.translate(TEMPERATURE_LABELS[level]) };
    }
    const fire = core.State.game?.fire?.value;
    const fireLevel = fire !== undefined && FIRE_LABELS[fire] ? fire : null;
    if (state.fire.level !== fireLevel) {
      state.fire = { level: fireLevel, label: fireLevel === null ? '等待读数' : core.translate(FIRE_LABELS[fireLevel]) };
    }
    if (soundPromptRequested && state.sound.promptPending && !state.dialog && !core.Engine.GAME_OVER) openDialog('sound');
  }

  function selectResident(resident: Resident): void {
    if (!core || disposed || core.Events.activeEvent() || nativeAway(core) || state.dialog || resident.id <= 0) return;
    selected = resident;
    state.resident = { title: '火边的一个幸存者', description: resident.appearance + '。衣服上沾着废城的灰，随身的包裹始终放在脚边。',
      memory: memorySummary(core.State, resident.id), proposal: '', busy: false,
      result: '分食与交换都有实际成本。城市图解锁后，可以用食物或废木材交换路线。' };
    openDialog('resident');
  }

  async function interact(action: InteractionAction, payment?: RoutePayment): Promise<void> {
    if (!core || disposed || !selected || pending || nativeAway(core) || core.Events.activeEvent()) return;
    const engine = core, resident = selected, run = engine.State, proposal = state.resident.proposal;
    const requestId = crypto.randomUUID(), attempt = prepareInteraction(run, resident.id, action, proposal, requestId, payment);
    if (!attempt.ok) { state.resident.result = attempt.reason; return; }
    const controller = new AbortController(), version = ++requestVersion; pending = controller; state.resident.busy = true;
    const society = reconcileSociety(run, run.game?.population || 0).society;
    let reaction = localReaction(resident, action, proposal, society.seed, run), mode = '本地判断';
    const isCurrent = () => !disposed && engine.State === run && selected === resident && state.dialog === 'resident'
      && pending === controller && requestVersion === version && !engine.Events.activeEvent() && !nativeAway(engine);
    try {
      const verifiedKey = jevAvailable && state.key.connected ? key : '';
      if (verifiedKey) state.resident.result = '对方听着你的打算……';
      const choice = await requestReaction({ key: verifiedKey, requestId, payload: decisionPayload(run, resident, action, proposal, requestId, attempt),
        localReaction: reaction, signal: controller.signal, isCurrent });
      if (choice.cancelled || !isCurrent()) return;
      reaction = choice.reaction; mode = choice.source === 'jev' ? 'Jev判断' : choice.source === 'fallback' ? '连接未完成，使用本地判断' : '本地判断';
      const result = settlePrepared(run, attempt, reaction);
      if (!result.ok) { state.resident.result = result.reason; return; }
      engine.$SM.fireUpdate('stores'); engine.Engine.saveGame();
      const gain = Object.entries(result.rewards).map(([item, amount]) => engine.translate(item) + ' +' + amount).join('，');
      state.resident.result = result.message + (gain ? ' ' + gain : '') + '（' + mode + '）';
      state.resident.memory = memorySummary(run, resident.id);
      engine.Notifications.notify(null, resident.appearance + '与你交换了几句话。' + result.message + (gain ? ' ' + gain : '') + '（' + mode + '）');
      lastDistrictSample = -Infinity; synchronize();
    } finally { if (pending === controller) { pending = null; state.resident.busy = false; } }
  }

  return {
    state, snapshot, synchronize, selectResident, openDialog, closeDialog, interact,
    requestSoundChoice() { soundPromptRequested = true; synchronize(); },
    setDeparturePhase(phase) {
      if (disposed) return;
      state.departurePhase = phase;
      synchronize();
    },
    setSoundEnabled(enabled) {
      if (disposed) return;
      commitSoundPreference(enabled);
      if (state.dialog === 'sound') closeDialog('sound');
    },
    saveProgress() {
      if (!core || disposed || core.Engine.GAME_OVER || (core.Engine.activeModule === core.Space && core.Space.done)) return false;
      try {
        core.Engine.saveGame();
        const saved = doc.defaultView?.localStorage.getItem('district17-survival-state-v1');
        if (!saved || saved !== JSON.stringify(core.State)) throw new Error('Save was not written');
        state.saveMessage = '已保存'; state.saveFailed = false;
        return true;
      } catch {
        state.saveMessage = '保存失败，请重试'; state.saveFailed = true;
        return false;
      }
    },
    confirmRestart() {
      if (!core || disposed || state.dialog !== 'restart') return;
      closeDialog('restart');
      core.Engine.deleteSave();
    },
    connect(runtime, vendor) {
      if (core || disposed) throw new Error('Survival controller is already connected or disposed.');
      core = runtime; jquery = vendor; lastClock = clock();
      const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      if (reduced) {
        state.display.reduced = reduced.matches; state.display.motion = !reduced.matches;
        const update = (event: MediaQueryListEvent) => { state.display.reduced = event.matches; };
        reduced.addEventListener('change', update); cleanups.push(() => reduced.removeEventListener('change', update));
      }
      const keyDown = (event: KeyboardEvent) => { if (state.dialog && event.key !== 'Escape') event.stopPropagation(); };
      const keyUp = (event: KeyboardEvent) => { if (state.dialog) event.stopPropagation(); };
      doc.addEventListener('keydown', keyDown, true); doc.addEventListener('keyup', keyUp, true);
      cleanups.push(() => { doc.removeEventListener('keydown', keyDown, true); doc.removeEventListener('keyup', keyUp, true); });
      const view = doc.defaultView;
      const syncKey = (event: StorageEvent) => {
        if (!jevAvailable || (event.key !== JEV_KEY_STORAGE && event.key !== null)) return;
        try {
          const storage = view?.localStorage;
          if (!storage || event.storageArea !== storage) return;
          const saved = readJevKey(storage);
          const changed = saved.key !== key;
          if (!changed && saved.connected === state.key.connected && !keyStorageFailed) return;
          if (changed && state.dialog === 'key' && !state.key.canApply) state.key.draft = saved.key;
          keyStorageFailed = false;
          setActiveKey(saved.key, saved.connected);
          if (changed) resetKeyCheck();
          else if (!keyCheck) updateKeyStatus();
        } catch { /* Retain the current Key if storage becomes unavailable. */ }
      };
      view?.addEventListener('storage', syncKey);
      cleanups.push(() => view?.removeEventListener('storage', syncKey));
      synchronize(); if (autoTick) timer = setInterval(synchronize, 120);
    },
    setDisplay(patch) {
      if (typeof patch.ascii === 'boolean') state.display.ascii = patch.ascii;
      if (typeof patch.motion === 'boolean') state.display.motion = patch.motion;
      if (typeof patch.background === 'number' && Number.isFinite(patch.background)) state.display.background = Math.max(0, Math.min(.18, patch.background));
    },
    setKeyDraft(value) { if (jevAvailable) { state.key.draft = value; resetKeyCheck(); } },
    applyKey() {
      const draft = state.key.draft.trim();
      if (jevAvailable && !disposed && state.key.canApply) saveKey(draft, draft === verifiedDraft);
    },
    async checkKey() {
      const candidate = state.key.draft.trim() || key;
      if (!jevAvailable || !candidate || keyCheck || disposed || state.dialog !== 'key') return;
      const request = new AbortController();
      keyCheck = request; state.key.checking = true; state.key.status = '正在检测 Jev 连通性…';
      const result = await checkJevConnection(candidate, request.signal);
      if (keyCheck !== request) return;
      keyCheck = null; state.key.checking = false;
      if (candidate === key) {
        if (state.key.connected !== result.connected) {
          setActiveKey(key, result.connected);
          persistKey(true);
        }
      } else {
        verifiedDraft = result.connected ? candidate : '';
      }
      if (result.connected && candidate === key) updateKeyStatus();
      else state.key.status = result.message;
    },
    clearKey() {
      if (!jevAvailable || disposed) return;
      saveKey('');
      if (!keyStorageFailed) state.key.status = 'Key 已清除，当前使用本地回应。';
    },
    setProposal(value) { state.resident.proposal = value.slice(0, 240); },
    setWorkspaceOpen(open) { state.workspaceOpen = !!core && nativeRequired(core) ? true : open; syncActions(); },
    selectWorkspaceTask(task) {
      if (!core || disposed || core.Events.activeEvent() || nativeAway(core)) return;
      const module = taskLocation(task);
      if (module) openWorkspace(module);
    },
    performAction(id: SurvivalActionId) {
      if (!core || !jquery || disposed) return;
      if (id === 'workspace') { openWorkspace(); return; }
      if (core.Events.activeEvent() || nativeAway(core)) return;
      if (id === 'build') { openWorkspace(core.Room); return; }
      if (id === 'workers') { openWorkspace(core.Outside); return; }
      if (id === 'pack') { openWorkspace(core.Path); return; }
      dispatchNative(controlNode(doc, id, core), core, jquery, () => travel(id === 'fire' ? core!.Room : core!.Outside));
      synchronize();
    },
    reportError(error) {
      if (disposed) return;
      console.error('Survival integration:', error instanceof Error ? error.message : 'unknown');
      state.error = '附加画面暂未载入，文字玩法仍可继续。';
    },
    dispose() {
      if (disposed) return;
      if (state.dialog) closeDialog(state.dialog);
      disposed = true; state.musicCue = 'silent'; state.departurePhase = 'idle'; state.saveAvailable = false; clearInterval(timer); cancelPending(); key = ''; verifiedDraft = ''; state.key.draft = ''; state.key.configured = false; state.key.connected = false; resetKeyCheck(); selected = null;
      for (const cleanup of cleanups.reverse()) cleanup();
    },
  };
}
