import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, type Context } from 'node:vm';
import { Window } from 'happy-dom';
import { initializeNativeCore, type NativeState, type NativeRuntime } from '@district17/survival-engine';
import { installExpeditionSave, EXPEDITION_SAVE_KEY } from '../src/survival/expedition-save';
import { installEventSave } from '../src/survival/event-save';
import { createSurvivalController } from '../src/survival/controller';
import { researchAppendix } from '../src/survival/domain/story';
const read = (name: string) => readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8');
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
type MutableWorld = NativeRuntime['World'] & { foodMove: number; waterMove: number; fightMove: number; starvation: boolean; thirst: boolean; danger: boolean; seenAll: boolean; usedOutposts: Record<string, boolean> };
function fixture(state?: NativeState, withEventSave = false) {
  const window = new Window({ url: 'http://localhost:4177/survival/', settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  const doc = window.document as unknown as Document;
  doc.body.innerHTML = '<div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>';
  runInContext(read('jquery.min.js'), window as unknown as Context); runInContext(read('jquery.color-2.1.2.min.js'), window as unknown as Context);
  const jquery = runInContext('jQuery', window as unknown as Context) as JQueryStatic; jquery.fx.off = true;
  const core = initializeNativeCore({ jquery, window: window as unknown as globalThis.Window, document: doc });
  for (const [key, value] of Object.entries(core.AudioEngine)) if (typeof value === 'function') Reflect.set(core.AudioEngine, key, () => {});
  core.AudioEngine.isAudioContextRunning = () => true; core.Engine.isMobile = () => false; core.Engine.event = () => {};
  if (state) window.localStorage.setItem('district17-survival-state-v1', JSON.stringify(state));
  else window.localStorage.setItem('district17-survival-state-v1', JSON.stringify({ version: 1.3,
    stores: { wood: 500, compass: 1, wagon: 1, 'cured meat': 40, medicine: 2, steel: 0 },
    game: { fire: { value: 3 }, builder: { level: 4 }, population: 4, buildings: { hut: 1 } },
  }));
  const service = installExpeditionSave(core, jquery, doc);
  const eventSave = withEventSave ? installEventSave(core, jquery, doc) : undefined;
  core.Engine.init(); service.restore(); eventSave?.restore();
  return { window, doc, core, world: core.World as MutableWorld, jquery, service,
    saved: () => JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!) as NativeState,
    async close() { eventSave?.dispose(); service.dispose(); core.dispose(); await window.happyDOM.abort(); window.close(); },
  };
}

function embark(f: ReturnType<typeof fixture>) {
  f.core.Path.outfit = { 'cured meat': 20, medicine: 1 };
  f.core.State.outfit = f.core.Path.outfit;
  f.core.Path.embark();
}

test('saving and booting restores the complete expedition without paying twice or committing discoveries', async () => {
  const f = fixture(); let reloaded: ReturnType<typeof fixture> | undefined;
  try {
    embark(f);
    const committed = clone(f.core.State.game!.world!);
    f.world.curPos = [38, 35]; f.world.health = 7; f.world.water = 4;
    f.world.foodMove = 2; f.world.waterMove = 1; f.world.fightMove = 3;
    f.world.starvation = true; f.world.thirst = true; f.world.danger = true; f.world.seenAll = false;
    f.world.usedOutposts = { '35,35': true };
    f.world.state!.mask![35][35] = true; f.world.state!.map![35][35] = f.world.TILE.OUTPOST;
    f.world.state!.mask![0][0] = true; f.world.state!.map![38][35] = 'H!'; f.world.state!.ironmine = true;
    f.core.Path.outfit = { 'cured meat': 14, medicine: 1, steel: 6 };
    f.core.Engine.saveGame();
    const saved = f.saved(), campStores = clone(saved.stores);
    assert.deepEqual(saved.game!.world, committed, 'temporary discoveries are not banked by saving');
    reloaded = fixture(saved);
    assert.equal(reloaded.core.Engine.activeModule === reloaded.world, true);
    assert.deepEqual(reloaded.world.curPos, [38, 35]);
    assert.equal(reloaded.world.health, 7); assert.equal(reloaded.world.water, 4);
    assert.equal(reloaded.world.foodMove, 2); assert.equal(reloaded.world.waterMove, 1); assert.equal(reloaded.world.fightMove, 3);
    assert.equal(reloaded.world.starvation, true); assert.equal(reloaded.world.thirst, true); assert.equal(reloaded.world.danger, true);
    assert.deepEqual(reloaded.world.usedOutposts, { '35,35': true });
    assert.equal(reloaded.jquery('#map [data-used-outpost] .tooltip').text(), '临时补给点（已搜刮）');
    assert.equal(reloaded.world.state!.mask![0][0], true); assert.equal(reloaded.world.state!.map![38][35], 'H!');
    assert.equal(reloaded.world.state!.ironmine, true);
    assert.deepEqual(reloaded.core.Path.outfit, { 'cured meat': 14, medicine: 1, steel: 6 });
    assert.deepEqual(reloaded.core.State.stores, campStores, 'restoration never calls embark or pays again');
    assert.deepEqual(reloaded.core.State.game!.world, committed);
    reloaded.world.goHome();
    assert.equal(reloaded.saved()[EXPEDITION_SAVE_KEY], undefined);
    assert.equal(reloaded.core.State.game!.world!.mask![0][0], true);
    assert.equal(reloaded.core.State.stores!.steel, 6, 'return awards the carried loot once');
    assert.equal(reloaded.core.State.stores!['cured meat'], 34);
    const recap = reloaded.jquery('#notifications .notification').first().text();
    assert.match(recap, /平安返营.*获得 钢材 \+6.*口粮 -6/);
    assert.doesNotMatch(recap, /药品/);
  } finally { await reloaded?.close(); await f.close(); }
});

for (const resume of [false, true]) {
  test(`safe return closes preparation after ${resume ? 'restoring' : 'starting'} an expedition and preserves manual access and settlement`, async () => {
    const f = fixture(); let reloaded: ReturnType<typeof fixture> | undefined;
    let controller: ReturnType<typeof createSurvivalController> | undefined;
    try {
      if (!resume) {
        controller = createSurvivalController({ document: f.doc, autoTick: false, clock: () => 0 });
        controller.connect(f.core, f.jquery);
      }
      embark(f);
      f.world.state!.mask![0][0] = true;
      f.world.state!.map![38][35] = 'H!';
      f.core.Path.outfit = { 'cured meat': 14, medicine: 1, steel: 6 };
      f.core.Engine.saveGame();
      assert.ok(f.saved()[EXPEDITION_SAVE_KEY]);
      if (resume) {
        reloaded = fixture(f.saved());
        controller = createSurvivalController({ document: reloaded.doc, autoTick: false, clock: () => 0 });
        controller.connect(reloaded.core, reloaded.jquery);
      }
      const active = reloaded ?? f;
      assert.ok(controller);
      controller.synchronize();
      assert.equal(active.core.Engine.activeModule, active.world);
      assert.equal(controller.state.workspaceOpen, true, 'ongoing exploration displays its controls');
      assert.equal(controller.state.workspaceRequired, true);
      controller.setWorkspaceOpen(false);
      assert.equal(controller.state.workspaceOpen, true, 'exploration cannot be hidden before returning');
      assert.notEqual(active.core.State.game!.world!.mask![0][0], true, 'discoveries stay uncommitted until return');
      assert.equal(active.core.State.stores!.steel, 0);

      active.world.goHome();
      controller.synchronize();
      assert.equal(active.core.Engine.activeModule, active.core.Path, 'native settlement still returns to Path');
      assert.equal(controller.state.workspaceModule, 'path');
      assert.equal(controller.state.workspaceRequired, false);
      assert.equal(controller.state.workspaceOpen, false, 'safe return leaves preparation closed');
      controller.synchronize(); controller.synchronize();
      assert.equal(controller.state.workspaceOpen, false, 'later polling does not reopen preparation');
      assert.equal(active.world.state, null);
      assert.equal(active.core.State[EXPEDITION_SAVE_KEY], undefined);
      assert.equal(active.saved()[EXPEDITION_SAVE_KEY], undefined);
      assert.equal(active.core.State.game!.world!.mask![0][0], true);
      assert.equal(active.core.State.game!.world!.map![38][35], 'H!');
      assert.equal(active.core.State.stores!.steel, 6, 'real carried loot is deposited once');
      assert.equal(active.core.State.stores!['cured meat'], 34, 'unused supplies return to camp');

      const stores = clone(active.core.State.stores);
      const outfit = active.core.Path.outfit, outfitContents = clone(outfit);
      const savedOutfit = clone(active.core.State.outfit);
      controller.performAction('pack');
      assert.equal(controller.state.workspaceOpen, true, 'the pack action still opens preparation');
      controller.setWorkspaceOpen(false);
      controller.selectWorkspaceTask('path');
      assert.equal(controller.state.workspaceOpen, true, 'the task entry still opens preparation');
      controller.synchronize();
      assert.equal(controller.state.workspaceOpen, true, 'polling respects a manual reopen');
      assert.equal(active.core.Path.outfit, outfit, 'UI navigation retains the native outfit object');
      assert.deepEqual(active.core.Path.outfit, outfitContents);
      assert.deepEqual(active.core.State.outfit, savedOutfit);
      assert.deepEqual(active.core.State.stores, stores, 'UI navigation never pays or refunds supplies');
    } finally { controller?.dispose(); await reloaded?.close(); await f.close(); }
  });
}

test('movement autosaves after supply consumption and discovery finish, including no-notification moves', async () => {
  const f = fixture(); let reloaded: ReturnType<typeof fixture> | undefined;
  try {
    embark(f);
    f.world.state!.map![31][30] = '.'; f.world.fightMove = 0;
    f.world.move([1, 0]);
    assert.equal(f.core.Events.activeEvent(), null);
    reloaded = fixture(f.saved());
    assert.deepEqual(reloaded.world.curPos, [31, 30]);
    assert.equal(reloaded.world.water, f.world.water);
    assert.equal(reloaded.world.waterMove, f.world.waterMove);
    assert.equal(reloaded.world.foodMove, f.world.foodMove);
    assert.equal(reloaded.world.state!.mask![33][30], true);
    assert.deepEqual(reloaded.core.Path.outfit, f.core.Path.outfit);
  } finally { await reloaded?.close(); await f.close(); }
});

test('death clears the resume checkpoint and loses only the unreturned expedition', async () => {
  const f = fixture(); let reloaded: ReturnType<typeof fixture> | undefined;
  try {
    embark(f);
    f.world.state!.mask![0][0] = true; f.core.Path.outfit!.steel = 6; f.core.Engine.saveGame();
    f.world.die();
    assert.match(f.jquery('#notifications').text(), /远征失败.*口粮 -20.*药品 -1.*钢材 -6/);
    const saved = f.saved();
    assert.equal(saved[EXPEDITION_SAVE_KEY], undefined);
    assert.equal(saved.outfit, undefined);
    assert.notEqual(saved.game!.world!.mask![0][0], true);
    assert.equal(saved.stores!.steel, 0);
    reloaded = fixture(saved);
    assert.equal(reloaded.core.Engine.activeModule === reloaded.core.Room, true);
    assert.equal(reloaded.world.state, undefined);
    assert.doesNotMatch(reloaded.jquery('#notifications').text(), /远征失败/);
  } finally { await reloaded?.close(); await f.close(); }
});

test('a legacy expedition without a departure loadout reports what was brought back', async () => {
  const f = fixture(); let reloaded: ReturnType<typeof fixture> | undefined;
  try {
    embark(f);
    f.core.Path.outfit = { medicine: 1, 'hypo blueprint': 1 };
    f.core.Engine.saveGame();
    const saved = f.saved();
    delete (saved[EXPEDITION_SAVE_KEY] as { departureOutfit?: unknown }).departureOutfit;
    reloaded = fixture(saved);
    reloaded.world.goHome();
    const recap = reloaded.jquery('#notifications .notification').first().text();
    assert.match(recap, /平安返营.*带回 .*药品 \+1/);
    assert.match(recap, /蓝图 \+1/);
    assert.doesNotMatch(recap, /失去|获得/);
  } finally { await reloaded?.close(); await f.close(); }
});

test('restored combat defeat logs discarded loot and gear once when confirmed', async () => {
  const f = fixture(undefined, true);
  let reloaded: ReturnType<typeof fixture> | undefined;
  try {
    embark(f);
    f.core.Path.outfit!.steel = 6;
    f.world.setWater(2);
    f.core.Events.loseFight();
    assert.doesNotMatch(f.jquery('#notifications').text(), /远征失败/);
    reloaded = fixture(f.saved(), true);
    reloaded.jquery('#confirm-defeat').trigger('click');
    const recap = reloaded.jquery('#notifications .notification').first().text();
    assert.match(recap, /远征失败.*钢材 -6.*水 -2/);
    assert.doesNotMatch(recap, /获得/);
    assert.equal(reloaded.jquery('#notifications .notification-warning').filter((_, heading) => heading.textContent === '远征失败').length, 1);
    assert.equal(reloaded.saved().district17CombatDefeat, undefined);
  } finally { await reloaded?.close(); await f.close(); }
});

test('old saves and invalid resume data keep the existing camp path and service disposal restores engine methods', async () => {
  const f = fixture();
  try {
    assert.equal(f.core.Engine.activeModule === f.core.Room, true);
    const saved = f.saved(); saved[EXPEDITION_SAVE_KEY] = { version: 1, position: [999, 999], world: {} };
    const loaded = fixture(saved);
    try {
      assert.equal(loaded.core.Engine.activeModule === loaded.core.Room, true);
      assert.equal(loaded.core.State[EXPEDITION_SAVE_KEY], undefined);
      loaded.service.dispose();
      loaded.core.Engine.saveGame();
      assert.equal(loaded.saved()[EXPEDITION_SAVE_KEY], undefined);
    } finally { await loaded.close(); }
  } finally { await f.close(); }
});

test('South Ridge is added at the fogged south edge of old and new maps without replacing roads or landmarks', async () => {
  const original = fixture();
  let old: ReturnType<typeof fixture> | undefined;
  try {
    const fresh = original.saved();
    const map = fresh.game!.world!.map!, mask = fresh.game!.world!.mask!;
    const marker = original.world.TILE.SOUTH_RIDGE;
    const locations = (tiles: string[][]) => tiles.flatMap((column, x) => column.flatMap((tile, y) => tile === marker ? [[x, y]] : []));
    const [[x, y]] = locations(map);
    assert.equal(y, original.world.RADIUS * 2);
    assert.notEqual(mask[x][y], true);
    map[x][y] = '#';
    map[x - 2][y] = 'P';
    const before = clone(fresh.game!.world!);
    old = fixture(fresh);
    const restored = old.core.State.game!.world!;
    const positions = locations(restored.map!);
    assert.equal(positions.length, 1);
    const [[newX, newY]] = positions;
    assert.equal(newY, y);
    assert.notEqual(newX, x);
    assert.ok(['.', ',', ';'].includes(before.map![newX][newY]));
    before.map![newX][newY] = marker;
    assert.deepEqual(restored, before, 'the location is the only map change, including the fog');
    assert.deepEqual(locations(old.saved().game!.world!.map!), positions);
  } finally { await old?.close(); await original.close(); }
});

test('South Ridge resumes between fights and at the door, and the garbled appendix requires safe return', async () => {
  const first = fixture(undefined, true);
  const fixtures = [first];
  const reload = (from: ReturnType<typeof fixture>) => {
    const next = fixture(from.saved(), true); fixtures.push(next); return next;
  };
  const enter = (f: ReturnType<typeof fixture>) => {
    const [x, column] = [...f.world.state!.map!.entries()].find(([, column]) => column.includes(f.world.TILE.SOUTH_RIDGE))!;
    const y = column.indexOf(f.world.TILE.SOUTH_RIDGE);
    f.world.curPos = [x, y - 1];
    f.world.move([0, 1]);
    assert.equal(f.core.Events.activeEvent(), f.core.Events.Setpieces.southRidgeResearch);
  };
  const choose = (f: ReturnType<typeof fixture>, id: string) => {
    const button = f.jquery('#event #' + id);
    assert.equal(button.length, 1, id);
    button.trigger('click');
  };
  try {
    embark(first);
    enter(first);
    const research = first.core.Events.Setpieces.southRidgeResearch;
    const boss = first.core.Events.Executioner['executioner-command'].scenes['6'];
    for (const guard of [research.scenes.patrol, research.scenes.guard]) {
      assert.equal(guard.health, boss.health! * .4);
      assert.equal(guard.damage, Math.round(boss.damage! * .4));
      assert.equal(guard.hit, boss.hit! * .4);
      assert.equal(guard.attackDelay, boss.attackDelay);
      assert.equal(guard.specials, undefined);
    }
    choose(first, 'enterResearch');
    assert.equal(first.jquery('#enemy').data('hp'), 200);
    assert.ok(first.doc.querySelector('.security-unit-portrait'));
    const events = first.core.Events as typeof first.core.Events & { winFight(): void; _FIGHT_SPEED: number };
    const win = (f: ReturnType<typeof fixture>, button: string) => {
      const queue: Array<() => void> = [];
      const setTimeout = f.core.Engine.setTimeout;
      f.core.Engine.setTimeout = callback => { queue.push(callback); return 0; };
      try {
        f.jquery('#enemy').data('hp', 0);
        (f.core.Events as typeof events).winFight();
        while (queue.length) queue.shift()!();
        assert.equal(f.jquery('#fight').length, 0);
        choose(f, button);
      } finally { f.core.Engine.setTimeout = setTimeout; }
    };
    win(first, 'continueInside');
    assert.equal(first.core.Events.activeScene, 'vestibule');
    choose(first, 'leave');
    first.core.Engine.saveGame();

    const second = reload(first);
    enter(second);
    assert.equal(second.core.Events.activeScene, 'vestibule');
    choose(second, 'approachGuard');
    win(second, 'inspectGuard');
    const bag = clone(second.core.Path.outfit);
    const capacity = second.core.Path.getFreeSpace();
    choose(second, 'takeVioletCard');
    assert.deepEqual(second.core.Path.outfit, bag);
    assert.equal(second.core.Path.getFreeSpace(), capacity);
    assert.equal(second.core.Events.activeScene, 'dataDoor');
    assert.match(second.doc.querySelector('#description')!.textContent!, /普通磁卡权限不足/);
    assert.equal(second.doc.querySelector('#openDataDoor'), null);
    choose(second, 'swipeVioletCard');
    assert.equal(second.doc.querySelector('#swipeVioletCard'), null);
    assert.match(second.doc.querySelector('#description')!.textContent!, /指示灯转绿/);
    second.core.Engine.saveGame();

    const third = reload(second);
    assert.equal(third.core.Events.activeEvent(), third.core.Events.Setpieces.southRidgeResearch);
    assert.equal(third.core.Events.activeScene, 'greenLight', 'the used card never returns');
    choose(third, 'openDataDoor');
    assert.match(third.doc.querySelector('#description')!.textContent!, /血样匹配.*认得我的血/);
    choose(third, 'readArchive');
    assert.equal(third.world.state!.southRidgeResearch, 'archived');
    assert.equal(researchAppendix(third.core.State, 'zh-Hans'), null);
    choose(third, 'leave');
    third.core.Engine.saveGame();

    const lost = reload(third);
    lost.world.die();
    assert.equal(researchAppendix(lost.core.State, 'zh-Hans'), null);
    const returned = reload(third);
    assert.equal(returned.world.state!.southRidgeResearch, 'archived');
    returned.world.goHome();
    const appendix = researchAppendix(returned.core.State, 'zh-Hans');
    assert.equal(appendix?.title, '附录1（未破译内容）');
    assert.equal(appendix?.paragraphs.length, 6);
    assert.match(appendix!.paragraphs.join(''), /▒/);
    assert.equal(researchAppendix(returned.saved(), 'en')?.title, 'Appendix 1 (Undeciphered)');
    assert.equal(Object.keys(returned.core.State.stores ?? {}).some(key => /violet|research/i.test(key)), false);
  } finally { for (const f of fixtures.reverse()) await f.close(); }
});
