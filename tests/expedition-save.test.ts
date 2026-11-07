import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, type Context } from 'node:vm';
import { Window } from 'happy-dom';
import { initializeNativeCore, type NativeState, type NativeRuntime } from '@district17/survival-engine';
import { installExpeditionSave, EXPEDITION_SAVE_KEY } from '../src/survival/expedition-save';
const read = (name: string) => readFileSync(new URL('../public/survival/lib/' + name, import.meta.url), 'utf8');
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
type MutableWorld = NativeRuntime['World'] & { foodMove: number; waterMove: number; fightMove: number; starvation: boolean; thirst: boolean; danger: boolean; seenAll: boolean; usedOutposts: Record<string, boolean> };
function fixture(state?: NativeState) {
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
  core.Engine.init(); service.restore();
  return { window, doc, core, world: core.World as MutableWorld, jquery, service,
    saved: () => JSON.parse(window.localStorage.getItem('district17-survival-state-v1')!) as NativeState,
    async close() { service.dispose(); core.dispose(); await window.happyDOM.abort(); window.close(); },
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
  } finally { await reloaded?.close(); await f.close(); }
});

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
    const saved = f.saved();
    assert.equal(saved[EXPEDITION_SAVE_KEY], undefined);
    assert.equal(saved.outfit, undefined);
    assert.notEqual(saved.game!.world!.mask![0][0], true);
    assert.equal(saved.stores!.steel, 0);
    reloaded = fixture(saved);
    assert.equal(reloaded.core.Engine.activeModule === reloaded.core.Room, true);
    assert.equal(reloaded.world.state, undefined);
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
