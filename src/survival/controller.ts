import { nextTick, reactive } from 'vue';
import { indoorProductionSpeed, isIndoorProduction, LANGUAGE_STORAGE_KEY, message, readLocale, renderItemHelpDescriptions, term, type NativeRuntime, type NativeLocation, type NativeState } from '@district17/survival-engine';
import { createInitialUiState, isNonModalCampTask, isSettingsDialog, type DeparturePhase, type SurvivalUiController, type SurvivalActionId, type TerminalDialog, type WorkspaceTask } from './ui/types';
import { productionReadout } from './production';
import { campPopulation, memorialCount, reconcileSociety, residentAppearance } from './domain/society';
import { DAY_SECONDS, districtState, advanceDistrict, prepareInteraction, localReaction, settlePrepared,
  decisionPayload, memorySummary, reportDetails, reportText } from './domain/interactions';
import { checkJevConnection, requestReaction } from './domain/decision-client';
import { isRecord } from './domain/types';
import type { Resident, InteractionAction, NativeModuleName, RoutePayment, SceneSnapshot, WorldBackdrop, WorldQuadrant } from './domain/types';
import { actionView, controlNode, dispatchNative, fireControlId, hasLocation, nativeAway, nativeRequired } from './native-controls';
import { researchAppendix, storyArchive, storyChapter } from './domain/story';
import { eventIllustration } from './ui/event-illustration';
import { openingGuidance } from './opening-guidance';
import { broadcastBulletin } from './ui/broadcast-bulletin';
import { answerLinCen, knowsLinCenName, nextLinCenConversation, revealLinCenName, type LinCenChoice } from './domain/lin-cen';
import { readSoundPreference, SOUND_PREFERENCE_KEY } from './sound-preference';

const TEMPERATURE_LABELS = ['freezing', 'cold', 'mild', 'warm', 'hot'] as const;
const FIRE_LABELS = ['dead', 'smoldering', 'flickering', 'burning', 'roaring'] as const;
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
  connect(core: NativeRuntime, jquery: JQueryStatic, pendingCasualties?: () => number): void;
  requestSoundChoice(): void;
  setStartupLocale(locale: string): void;
  setDeparturePhase(phase: DeparturePhase): void;
  reportCasualties(count: number): void;
  synchronize(): void;
  snapshot(): SceneSnapshot;
  selectResident(resident: Resident): void;
  setLinCenAnchor(anchor: SurvivalUiController['state']['linCen']['anchor']): void;
  setRenderedWorldBackdrop(backdrop: WorldBackdrop | null): void;
  reportError(error: unknown): void;
  dispose(): void;
}

/** Vue owns UI values. Only the native simulation settles actions and stores. */
export function createSurvivalController({
  document: doc = globalThis.document,
  clock = () => performance.now(),
  autoTick = true,
  jevAvailable = false,
  reload = () => doc.defaultView?.location.reload(),
  locale = readLocale(doc.defaultView),
} = {}): SurvivalController {
  const view = doc.defaultView;
  const state = reactive(createInitialUiState(jevAvailable, locale));
  let itemHelpDescriptions = renderItemHelpDescriptions(locale);
  const soundPreference = readSoundPreference(view);
  if (soundPreference !== undefined) {
    state.sound.enabled = soundPreference; state.sound.promptPending = false;
  }
  let core: NativeRuntime | undefined, jquery: JQueryStatic | undefined;
  let disposed = false, key = '', selected: Resident | null = null, roster: Resident[] = [];
  let keyStorageFailed = false;
  let verifiedDraft = '';
  let pending: AbortController | null = null, requestVersion = 0, priorKeyLock = false;
  let keyCheck: AbortController | null = null;
  let lastState: NativeState | undefined, lastModule: NativeLocation | undefined;
  let lastPopulation: number | undefined, populationChangeTimer: number | undefined;
  let pendingCasualties = () => 0;
  let lastClock = clock(), lastDistrictSample = -Infinity;
  let timer: ReturnType<typeof setInterval> | undefined;
  let ignition = 0, firstFireArmed = false;
  let linCenArrivalEligible = false;
  let soundPromptRequested = false;
  let renderedWorldBackdrop: WorldBackdrop | null = null;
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

  function clearPopulationChange(): void {
    view?.clearTimeout(populationChangeTimer);
    populationChangeTimer = undefined;
    state.populationChange = 0;
  }

  function showPopulationChange(delta: number): void {
    clearPopulationChange();
    state.populationChange = delta;
    populationChangeTimer = view?.setTimeout(clearPopulationChange, 2400);
  }

  function syncPopulation(casualties = 0): void {
    const actual = campPopulation(core?.State.game?.population);
    // The simulation already settled the deaths. The readout deducts them with the event recap.
    const population = campPopulation(actual + pendingCasualties());
    if (population !== lastPopulation) {
      state.population = message(locale, 'ui.camp.population', population, 80);
      if (lastPopulation !== undefined && !casualties) {
        if (population > lastPopulation) showPopulationChange(population - lastPopulation);
        else clearPopulationChange();
      }
      lastPopulation = population;
    }
    if (casualties) showPopulationChange(-casualties);
  }

  function resetKeyCheck(): void {
    keyCheck?.abort(); keyCheck = null; state.key.checking = false;
    updateKeyStatus();
  }

  function updateKeyStatus(): void {
    const draft = state.key.draft.trim();
    state.key.canApply = !!draft && draft !== key;
    if (state.key.canApply) {
      state.key.status = message(locale, draft === verifiedDraft ? 'ui.dialog.key.status.verifiedDraft' : 'ui.dialog.key.status.draftPending');
      return;
    }
    if (!key) {
      state.key.status = message(locale, keyStorageFailed ? 'ui.dialog.key.status.storageRemovalFailed' : 'ui.dialog.key.status.local');
      return;
    }
    const status = message(locale, state.key.connected ? 'ui.dialog.key.status.connected' : 'ui.dialog.key.status.awaitingCheck');
    state.key.status = keyStorageFailed ? message(locale, 'ui.dialog.key.status.storageWriteFailed', status) : status;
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

  function closeDialog(kind: TerminalDialog): void | false {
    if (state.dialog !== kind) return false;
    if (kind === 'sound' && state.sound.promptPending) commitSoundPreference(false);
    state.dialog = null;
    if (kind === 'linCen') {
      state.linCen.view = null;
      return;
    }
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

  function openDialog(kind: TerminalDialog): void | false {
    if (!core || disposed || state.dialog || core.Events.activeEvent()) return false;
    if (kind === 'key' && !jevAvailable) return false;
    if (kind === 'linCen') {
      if (!canTalkToLinCen() || !state.linCen.view) return false;
      state.dialog = kind;
      return;
    }
    priorKeyLock = !!core.Engine.keyLock;
    core.Engine.keyLock = true; core.Engine.keyPressed = false; state.dialog = kind;
    if (kind === 'key') {
      state.key.draft = key;
      updateKeyStatus();
    }
  }

  function isLinCenAtCamp(): boolean {
    if (!core || disposed || core.Engine.GAME_OVER || state.workspaceOpen) return false;
    const module = moduleName();
    return module !== 'world' && module !== 'space' && module !== 'ship';
  }

  function canTalkToLinCen(): boolean {
    return isLinCenAtCamp() && !core?.Events.activeEvent();
  }

  function loadLinCenConversation(): boolean {
    if (!core) return false;
    const beat = nextLinCenConversation(core.State);
    if (!beat) return false;
    const revealedName = beat.id === 'name' && revealLinCenName(core.State);
    if (revealedName) state.linCen.speaker = 'person.linCen';
    state.linCen.view = { id: beat.id, portrait: beat.portrait, speaker: state.linCen.speaker };
    if (revealedName) {
      try { core.Engine.saveGame(); }
      catch {
        state.saveMessage = message(locale, 'ui.menu.autosaveFailed');
        state.saveFailed = true;
      }
    }
    return true;
  }

  function openLinCen(): void | false {
    if (!canTalkToLinCen() || state.dialog || !loadLinCenConversation()) return false;
    return openDialog('linCen');
  }

  function replyToLinCen(choice: LinCenChoice): ReturnType<SurvivalUiController['answerLinCen']> {
    const current = state.linCen.view;
    if (!core || !canTalkToLinCen() || state.dialog !== 'linCen' || !current || current.response !== undefined) return false;
    const result = answerLinCen(core.State, current.id, choice);
    if (!result) return false;
    const item = result.gift?.item;
    let received = 0;
    if (item && result.gift) {
      const before = Number(core.State.stores?.[item]) || 0;
      core.$SM.add('stores["' + item + '"]', result.gift.amount, true);
      received = Math.max(0, (Number(core.State.stores?.[item]) || 0) - before);
    }
    state.linCen.view = { ...current, response: choice, portrait: result.portrait, gift: item && received ? { item, amount: received } : undefined };
    // Persist the answer and its reward in the same native save.
    core.Engine.saveGame();
    if (received) core.$SM.fireUpdate('stores');
    synchronize();
    if (result.affinityGained) return 'affinity-gained';
  }

  function worldQuadrant(position: number[] | undefined | null, origin: number): WorldQuadrant | undefined {
    if (Array.isArray(position)) return `${position[1] < origin ? 'north' : 'south'}${position[0] < origin ? 'west' : 'east'}`;
  }

  function syncWorldBackdrop(): void {
    const expected = core && core.Engine.activeModule === core.World && core.Events.activeEvent()
      ? worldQuadrant(core.World.curPos, core.World.RADIUS) ?? 'default' : null;
    state.worldBackdropPending = expected !== renderedWorldBackdrop;
  }

  function snapshot(): SceneSnapshot {
    if (!core) return { roster, options: state.display };
    const module = moduleName();
    const position = module === 'world' && Array.isArray(core.World.curPos) ? core.World.curPos : null;
    const origin = core.World.RADIUS;
    const activeEvent = module === 'world' || module === 'ship' ? core.Events.activeEvent() : null;
    const builder = core.State.game?.builder?.level ?? -1;
    // Use the native stage here so the effect starts on her first rendered frame.
    const linCenArrival = lastState === core.State && linCenArrivalEligible && builder >= 1 ? state.storyRun : undefined;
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
      builder, buildings: core.State.game?.buildings || {},
      linCenKnown: state.linCen.speaker === 'person.linCen',
      linCenArrival,
      linCenArrivalBlocked: linCenArrival !== undefined && (!!state.dialog || !canTalkToLinCen()),
      deaths: memorialCount(core.State.emberSociety),
      memorialSeed: isRecord(core.State.emberSociety) ? Number(core.State.emberSociety.seed) || 0 : 0,
      roster, away: module === 'world', module,
      worldQuadrant: worldQuadrant(position, origin),
      worldEvent: module === 'world' && !!activeEvent,
      launchConfirmation: module === 'ship' && activeEvent?.title === core.translate('Ready to Leave?'),
      location: position ? { x: position[0], y: position[1] } : null,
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
  function openWorkspace(module?: NativeLocation): void | false {
    if (core?.Engine.GAME_OVER || (module && !hasLocation(module))) return false;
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
    state.combatIntro = !!activeEvent && core.Events.combatIntro;
    syncWorldBackdrop();
    state.eventIllustration = eventIllustration(activeEvent || null, activeEvent?.scenes?.[core.Events.activeScene || ''], core.translate);
    state.saveAvailable = !core.Engine.GAME_OVER && !(core.Engine.activeModule === core.Space && core.Space.done);
    state.workspaceRequired = required;
    // Safe return lands in Path and death returns to Room. Both end the expedition workspace.
    const returnedFromExpedition = lastModule === core.World && (module === core.Path || module === core.Room);
    if (core.Engine.GAME_OVER || returnedFromExpedition) state.workspaceOpen = false;
    else if ((required && (!state.workspaceOpen || module !== lastModule)) || (module !== lastModule && [core.Path, core.Ship, core.Fabricator].some(task => task === module))) { state.workspaceOpen = true; focusWorkspace(); }
    lastModule = module;
    const blocked = state.eventActive || nativeAway(core);
    state.workspaceModule = moduleName();
    if (state.dialog === 'linCen' && !isLinCenAtCamp()) closeDialog('linCen');
    state.linCen.available = canTalkToLinCen() && !!nextLinCenConversation(core.State);
    state.linCen.speaker = knowsLinCenName(core.State)
      ? 'person.linCen' : 'person.firesideWoman';
    state.workspaceTasks = (['room', 'outside', 'path', 'fabricator', 'ship'] as const).map(id => ({
      id, label: id === 'ship' ? term('vehicle.petrel', locale) : message(locale, id === 'path' ? 'ui.workspace.pathLauncher' : `ui.workspace.title.${id}`),
      available: hasLocation(taskLocation(id)!),
    }));
    state.production = productionReadout(core.State, core.translate, locale, core.productionShortages);
    state.indoorProductionSlowdown = Object.keys(core.State.game?.workers ?? {}).some(isIndoorProduction)
      ? 100 - indoorProductionSpeed(core.State.game?.temperature?.value) : 0;
    const fireMode = fireControlId(core) === 'stokeButton' ? 'stoke' : 'light';
    state.actions.fire = {
      ...actionView(controlNode(doc, 'fire', core), core, jquery, message(locale, `ui.action.fire.${fireMode}`), blocked, locale),
      fireMode,
    };
    state.actions.gather = actionView(controlNode(doc, 'gather', core), core, jquery, message(locale, 'ui.action.gather'), blocked, locale);
    state.actions.traps = actionView(controlNode(doc, 'traps', core), core, jquery, message(locale, 'ui.action.traps'), blocked, locale);
    state.opening = openingGuidance(core, doc.defaultView?.performance.now() ?? performance.now(), locale);
    state.actions.gather.unlock = state.opening.gather;
    state.actions.traps.unlock = state.opening.traps;
    const canPack = hasLocation(core.Path);
    state.actions.pack = {
      label: message(locale, 'ui.action.pack'), state: message(locale, canPack ? 'ui.action.status.packReady' : 'ui.action.status.locked'),
      statusId: !canPack ? 'locked' : blocked ? 'busy' : 'ready', disabled: blocked || !canPack, progress: 0, cooling: false, title: '',
    };
    const bulletin = broadcastBulletin(core, state);
    state.status = bulletin.text;
    state.statusAttention = bulletin.attention;
    state.buildDisabled = blocked || !doc.querySelector('#buildBtns .button, #craftBtns .button, #buyBtns .button');
    state.workersDisabled = blocked || !hasLocation(core.Outside);
    state.workspaceStatus = message(locale, !state.workspaceOpen ? 'ui.workspace.expand' : required ? 'ui.workspace.active' : 'ui.workspace.collapse');
    state.workspaceTitle = message(locale, `ui.workspace.title.${state.workspaceModule}`);
    const mode = state.workspaceModule;
    state.mode = message(locale, mode === 'room' || mode === 'outside' ? 'ui.camp.mode.shelter' : `ui.camp.mode.${mode}`);
    state.story = storyChapter(core.State, moduleName(), locale);
    state.researchAppendix = researchAppendix(core.State, locale);
    const stores = core.State.stores || {}, number = (key: string) => Number.isFinite(Number(stores[key])) ? Math.max(0, Math.floor(Number(stores[key]))).toLocaleString(locale) : '—';
    const { Craftables } = core.Room;
    state.buildings = Object.entries(core.State.game?.buildings || {})
      .filter(([, count]) => typeof count === 'number' && Number.isFinite(count) && count > 0)
      .map(([key, count]) => {
        const recipe = Craftables[key];
        const maximum = recipe?.type === 'building' ? recipe.maximum : undefined;
        return { key, label: core!.translate(key), quantity: Math.floor(count).toLocaleString(locale),
          maximum: maximum !== undefined && Number.isFinite(maximum) ? maximum.toLocaleString(locale) : undefined,
          description: itemHelpDescriptions[key] || message(locale, 'ui.inventory.buildingDescription') };
      });
    state.supplies = Object.keys(stores).map(key => ({
      key, label: core!.translate(key), quantity: number(key),
    }));
  }

  function syncDistrict(now: number): void {
    if (!core) return;
    const run = core.State, elapsed = Math.min(2, Math.max(0, (now - lastClock) / 1000)); lastClock = now;
    const data = districtState(run);
    if (!data.introduced) {
      data.introduced = true;
      for (const text of storyArchive(locale).openingLog) core.Notifications.notify(null, text);
      core.Engine.saveGame();
    }
    for (const report of advanceDistrict(run, elapsed)) {
      core.Notifications.notify(null, message(locale, 'fieldLog.routeVerified', reportText(report, locale)));
    }
    const existed = !!run.emberSociety, previousPopulation = roster.length;
    const result = reconcileSociety(run, run.game?.population || 0); roster = result.roster;
    if (existed && result.added.length) {
      for (const resident of result.added.slice(0, 3)) {
        core.Notifications.notify(null, message(locale, 'fieldLog.resident.arrival', residentAppearance(resident, locale)));
      }
      const remaining = result.added.length - 3;
      if (remaining > 0) core.Notifications.notify(null, message(locale, remaining === 1 ? 'fieldLog.resident.moreArrivals.one' : 'fieldLog.resident.moreArrivals.many', remaining));
    }
    if (!existed || previousPopulation !== roster.length) core.Engine.saveGame();
    const view = snapshot();
    state.caption = message(locale, view.away ? 'ui.camp.caption.away' : 'ui.camp.caption.home', view.day ?? 1);
    if (selected && !roster.some(resident => resident.id === selected?.id)) closeDialog('resident');
    if (selected) state.resident.memory = memorySummary(run, selected.id, locale);
    state.intel.visible = !!run.game?.world?.map || data.reports.length > 0;
    state.intel.reports = data.reports.map(report => ({ id: report.id, ...reportDetails(report, locale), verified: report.verified }));
    state.intel.status = data.reports.length
      ? message(locale, 'ui.dialog.intel.status.progress', data.reports.length, data.reports.filter(report => report.verified).length)
      : message(locale, 'ui.dialog.intel.status.empty');
  }

  function synchronize(): void {
    if (disposed || !core) return;
    const builderLevel = Number(core.State.game?.builder?.level ?? -1);
    if (lastState !== core.State) {
      state.storyRun++;
      if (lastState && core.Engine.activeModule !== core.Space) state.departurePhase = 'idle';
      if (state.dialog && !isSettingsDialog(state.dialog)) closeDialog(state.dialog);
      cancelPending(); roster = []; selected = null; lastState = core.State; lastDistrictSample = -Infinity;
      clearPopulationChange(); lastPopulation = undefined;
      firstFireArmed = Number(core.State.game?.fire?.value || 0) <= 0 && builderLevel < 0;
      linCenArrivalEligible = builderLevel < 1;
    }
    if (firstFireArmed && Number(core.State.game?.fire?.value) > 0) { firstFireArmed = false; ignition++; }
    if (isSettingsDialog(state.dialog)) core.Engine.keyLock = true;
    else if (core.Events.activeEvent() && state.dialog && state.dialog !== 'linCen') closeDialog(state.dialog);
    syncActions();
    const now = clock();
    const districtFrozen = state.departurePhase === 'cruising' || state.departurePhase === 'finishing';
    // Waiting for the departure track must not advance gifts or rebuild a cleared
    // ending save. Keep the sampling clocks current so this time is never caught up.
    if (districtFrozen) { lastClock = now; lastDistrictSample = now; }
    if (doc.hidden) return;
    if (!districtFrozen) {
      syncPopulation();
      if (now - lastDistrictSample >= 750) { syncDistrict(now); lastDistrictSample = now; }
    }
    const value = core.State.game?.temperature?.value;
    const level = value !== undefined && TEMPERATURE_LABELS[value] ? value : null;
    if (state.temperature.level !== level) {
      state.temperature = { level, label: message(locale, level === null ? 'ui.camp.instrument.waiting' : `ui.camp.temperature.${TEMPERATURE_LABELS[level]}`) };
    }
    const fire = core.State.game?.fire?.value;
    const fireLevel = fire !== undefined && FIRE_LABELS[fire] ? fire : null;
    if (state.fire.level !== fireLevel) {
      state.fire = { level: fireLevel, label: message(locale, fireLevel === null ? 'ui.camp.instrument.waiting' : `ui.camp.fire.${FIRE_LABELS[fireLevel]}`) };
    }
    if (soundPromptRequested && state.sound.promptPending && !state.dialog && !core.Engine.GAME_OVER) openDialog('sound');
  }

  function selectResident(resident: Resident): void {
    if (resident.id === 0) { openLinCen(); return; }
    if (!core || disposed || core.Events.activeEvent() || nativeAway(core) || state.dialog || resident.id <= 0) return;
    selected = resident;
    state.resident = {
      title: message(locale, 'ui.resident.title'),
      description: message(locale, 'ui.resident.description', residentAppearance(resident, locale)),
      memory: memorySummary(core.State, resident.id, locale), proposal: '', busy: false,
      result: message(locale, 'ui.resident.introduction'),
    };
    openDialog('resident');
  }

  async function interact(action: InteractionAction, payment?: RoutePayment): Promise<void | false> {
    if (!core || disposed || !selected || pending || nativeAway(core) || core.Events.activeEvent()) return false;
    const engine = core, resident = selected, run = engine.State, proposal = state.resident.proposal;
    const requestId = crypto.randomUUID(), attempt = prepareInteraction(run, resident.id, action, proposal, requestId, payment, locale);
    if (!attempt.ok) { state.resident.result = attempt.reason; return false; }
    const controller = new AbortController(), version = ++requestVersion; pending = controller; state.resident.busy = true;
    const society = reconcileSociety(run, run.game?.population || 0).society;
    const reaction = localReaction(resident, action, proposal, society.seed, run);
    const isCurrent = () => !disposed && engine.State === run && selected === resident && state.dialog === 'resident'
      && pending === controller && requestVersion === version && !engine.Events.activeEvent() && !nativeAway(engine);
    try {
      const verifiedKey = jevAvailable && state.key.connected ? key : '';
      if (verifiedKey) state.resident.result = message(locale, 'ui.resident.listening');
      const choice = await requestReaction({ key: verifiedKey, requestId, payload: decisionPayload(run, resident, action, proposal, requestId, attempt),
        localReaction: reaction, signal: controller.signal, isCurrent });
      if (choice.cancelled || !isCurrent()) return false;
      const result = settlePrepared(run, attempt, choice.reaction, locale);
      if (!result.ok) { state.resident.result = result.reason; return false; }
      engine.$SM.fireUpdate('stores'); engine.Engine.saveGame();
      const gain = Object.entries(result.rewards)
        .map(([item, amount]) => engine.translate('fieldLog.resourceGain', engine.translate(item), amount))
        .join(message(locale, 'fieldLog.resident.rewardSeparator'));
      const mode = message(locale, `fieldLog.resident.source.${choice.source}`);
      state.resident.result = message(locale, 'fieldLog.resident.result', result.message, gain ? ' ' + gain : '', mode);
      state.resident.memory = memorySummary(run, resident.id, locale);
      engine.Notifications.notify(null, message(locale, 'fieldLog.resident.conversation', residentAppearance(resident, locale), state.resident.result), false, undefined, !!gain);
      lastDistrictSample = -Infinity; synchronize();
    } finally { if (pending === controller) { pending = null; state.resident.busy = false; } }
  }

  function saveProgress(): boolean {
    if (!core || disposed || core.Engine.GAME_OVER || (core.Engine.activeModule === core.Space && core.Space.done)) return false;
    try {
      core.Engine.saveGame();
      const saved = view?.localStorage.getItem('district17-survival-state-v1');
      if (!saved || saved !== JSON.stringify(core.State)) throw new Error('Save was not written');
      state.saveMessage = message(locale, 'ui.menu.saved'); state.saveFailed = false;
      return true;
    } catch {
      state.saveMessage = message(locale, 'ui.menu.saveFailed'); state.saveFailed = true;
      return false;
    }
  }

  return {
    state, snapshot, synchronize, selectResident, openDialog, closeDialog, interact,
    openLinCen, answerLinCen: replyToLinCen,
    continueLinCen() {
      if (state.dialog !== 'linCen' || state.linCen.view?.response === undefined || !canTalkToLinCen()) return false;
      if (!loadLinCenConversation()) closeDialog('linCen');
    },
    setLinCenAnchor(anchor) {
      if (!disposed) state.linCen.anchor = anchor;
    },
    reportCasualties(count) { if (!disposed && core) syncPopulation(count); },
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
    saveProgress,
    setStartupLocale(next) {
      if (disposed || core || next === locale) return;
      locale = next;
      itemHelpDescriptions = renderItemHelpDescriptions(locale);
      // The home can change languages after the scene has been prepared but before native init.
      const initial = createInitialUiState(jevAvailable, locale);
      initial.sound = state.sound;
      initial.display = state.display;
      if (state.error) initial.error = message(locale, 'ui.runtime.renderFailed');
      initial.key.configured = state.key.configured;
      initial.key.connected = state.key.connected;
      Object.assign(state, initial);
      if (jevAvailable) updateKeyStatus();
    },
    setLocale(next) {
      if (next === locale) return true;
      if (!view || !saveProgress()) {
        state.languageMessage = message(locale, 'ui.language.saveFailed');
        return false;
      }
      try {
        view.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
        state.languageMessage = '';
        reload();
        return true;
      } catch {
        state.languageMessage = message(locale, 'ui.language.changeFailed');
        return false;
      }
    },
    confirmRestart() {
      if (!core || disposed || state.dialog !== 'restart') return false;
      closeDialog('restart');
      core.Engine.deleteSave();
    },
    connect(runtime, vendor, readPendingCasualties) {
      if (core || disposed) throw new Error('Survival controller is already connected or disposed.');
      core = runtime; jquery = vendor; lastClock = clock();
      if (readPendingCasualties) pendingCasualties = readPendingCasualties;
      const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      if (reduced) {
        state.display.reduced = reduced.matches; state.display.motion = !reduced.matches;
        const update = (event: MediaQueryListEvent) => { state.display.reduced = event.matches; };
        reduced.addEventListener('change', update); cleanups.push(() => reduced.removeEventListener('change', update));
      }
      const dialogOwnsKeys = () => state.dialog && (state.dialog !== 'linCen' || !core?.Events.activeEvent());
      const keyDown = (event: KeyboardEvent) => { if (dialogOwnsKeys() && event.key !== 'Escape') event.stopPropagation(); };
      const keyUp = (event: KeyboardEvent) => { if (dialogOwnsKeys()) event.stopPropagation(); };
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
      if (!jevAvailable || disposed || !state.key.canApply) return false;
      saveKey(draft, draft === verifiedDraft);
      return !keyStorageFailed;
    },
    async checkKey() {
      const candidate = state.key.draft.trim() || key;
      if (!jevAvailable || !candidate || keyCheck || disposed || state.dialog !== 'key') return false;
      const request = new AbortController();
      keyCheck = request; state.key.checking = true; state.key.status = message(locale, 'ui.dialog.key.status.checking');
      const result = await checkJevConnection(candidate, request.signal, locale);
      if (keyCheck !== request) return false;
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
      return result.connected;
    },
    clearKey() {
      if (!jevAvailable || disposed) return false;
      saveKey('');
      if (!keyStorageFailed) state.key.status = message(locale, 'ui.dialog.key.status.cleared');
      return !keyStorageFailed;
    },
    setProposal(value) { state.resident.proposal = value.slice(0, 240); },
    setWorkspaceOpen(open) {
      state.workspaceOpen = !!core && nativeRequired(core) ? true : open;
      syncActions();
      return state.workspaceOpen === open;
    },
    selectWorkspaceTask(task) {
      if (!core || disposed || core.Events.activeEvent() || nativeAway(core)) return false;
      const module = taskLocation(task);
      return module ? openWorkspace(module) : false;
    },
    resetWorkers() {
      if (!core || disposed || core.Engine.GAME_OVER || state.dialog || core.Events.activeEvent()
        || !state.workspaceOpen || core.Engine.activeModule !== core.Outside || !hasLocation(core.Outside)) return false;
      const workers = core.State.game?.workers ?? {};
      core.$SM.setM('game.workers', Object.fromEntries(Object.keys(workers).map(job => [job, 0])));
      synchronize();
    },
    performAction(id: SurvivalActionId, activation?: Event) {
      if (!core || !jquery || disposed) return false;
      if (id === 'workspace') return openWorkspace();
      if (core.Events.activeEvent() || nativeAway(core)) return false;
      if (id === 'build') return openWorkspace(core.Room);
      if (id === 'workers') return openWorkspace(core.Outside);
      if (id === 'pack') return openWorkspace(core.Path);
      if (state.dialog) return false;
      // Quick actions already have their own native controls; they need not
      // navigate the engine (and therefore replace a visible camp panel).
      const taskVisible = state.workspaceOpen && isNonModalCampTask(moduleName());
      const destination = id === 'fire' ? core.Room : core.Outside;
      const dispatched = dispatchNative(controlNode(doc, id, core), core, jquery,
        taskVisible ? undefined : () => travel(destination), activation);
      synchronize();
      return dispatched;
    },
    setRenderedWorldBackdrop(backdrop) {
      renderedWorldBackdrop = backdrop;
      syncWorldBackdrop();
    },
    reportError(error) {
      if (disposed) return;
      console.error('Survival integration:', error instanceof Error ? error.message : 'unknown');
      state.error = message(locale, 'ui.runtime.renderFailed');
    },
    dispose() {
      if (disposed) return;
      if (state.dialog) closeDialog(state.dialog);
      disposed = true; state.musicCue = 'silent'; state.departurePhase = 'idle'; state.saveAvailable = false; clearInterval(timer); clearPopulationChange(); cancelPending(); key = ''; verifiedDraft = ''; state.key.draft = ''; state.key.configured = false; state.key.connected = false; resetKeyCheck(); selected = null;
      for (const cleanup of cleanups.reverse()) cleanup();
    },
  };
}
