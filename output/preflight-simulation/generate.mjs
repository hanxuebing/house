import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { initializeNativeCore } from '../../src/survival/engine/dist/index.js';

// Run from any directory after `pnpm run build:engine`:
// node output/preflight-simulation/generate.mjs
// This generator uses isolated Happy DOM storage, never the player's browser save.
const output = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(output, '../..');
const STORAGE = 'district17-survival-state-v1';
const checkpointKeys = ['district17Expedition', 'district17Event', 'district17Flight'];
const clone = value => JSON.parse(JSON.stringify(value));

function createHost() {
  const window = new Window({ url: 'http://127.0.0.1:4177/' });
  window.document.write('<!doctype html><html><body><div id="wrapper"><div id="saveNotify"></div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div></body></html>');
  for (const file of ['jquery.min.js', 'jquery.color-2.1.2.min.js']) {
    window.eval(fs.readFileSync(path.join(project, 'public/survival/lib', file), 'utf8'));
  }
  const $ = window.jQuery;
  $.fx.off = true;
  const core = initializeNativeCore({ jquery: $, window, document: window.document });
  for (const name of Object.keys(core.AudioEngine)) {
    if (typeof core.AudioEngine[name] === 'function') core.AudioEngine[name] = () => undefined;
  }
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Engine.event = () => undefined;
  core.Engine.isMobile = () => false;
  core.Events.Marketing = [];
  return {
    core, window, $,
    async close() { core.dispose(); await window.happyDOM.abort(); window.close(); },
  };
}

const first = createHost();
let reload;
try {
  // Use the real engine to generate a legitimate map. Leaving location.world
  // absent makes the compass take the standard Path.init -> World.init route.
  const { core, window } = first;
  let randomSeed = 20261108;
  const nativeRandom = Math.random;
  Math.random = () => {
    randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0;
    return randomSeed / 4294967296;
  };
  try {
    core.Engine.init({ state: {
      version: core.Engine.VERSION,
      features: { location: { room: true, outside: true } },
      stores: { wood: 5000, compass: 1 },
      game: { fire: { value: 4 }, temperature: { value: 4 }, builder: { level: 4 },
        population: 0, buildings: {}, workers: {}, thieves: 2 },
      config: { soundOn: false },
    } });
  } finally { Math.random = nativeRandom; }

  const state = core.State;
  const recipes = { ...core.Room.Craftables, ...core.Room.TradeGoods,
    ...core.Room.MiscItems, ...core.Fabricator.Craftables };
  // Include every resource actually used by recipes, production and expedition
  // equipment. Blueprint items themselves are redeemed rather than stockpiled.
  const resources = new Set(['wood', 'fur', 'meat', 'cured meat', 'bait', 'cloth',
    'scales', 'teeth', 'leather', 'iron', 'coal', 'steel', 'sulphur', 'medicine',
    'bullets', 'energy cell', 'alien alloy', 'charm']);
  for (const recipe of Object.values(recipes)) {
    if (typeof recipe.cost === 'function') for (const resource of Object.keys(recipe.cost())) resources.add(resource);
  }
  for (const income of Object.values(core.Outside._INCOME)) {
    for (const resource of Object.keys(income.stores)) resources.add(resource);
  }
  for (const resource of resources) state.stores[resource] = 5000;
  for (const [name, recipe] of Object.entries(recipes)) {
    if (recipe.type === 'building') state.game.buildings[name] = recipe.maximum ?? 1;
    else state.stores[name] = recipe.maximum ?? (recipe.type === 'weapon' ? 10 : 100);
  }
  // Preserve ample bulk materials after catalog entries assign generic goods.
  for (const resource of resources) state.stores[resource] = 5000;
  state.stores['fleet beacon'] = 1;
  state.stores.compass = 1;
  state.game.buildings['iron mine'] = 1;
  state.game.buildings['coal mine'] = 1;
  state.game.buildings['sulphur mine'] = 1;
  state.game.population = core.Outside.getMaxPopulation();
  state.game.workers = { hunter: 15, trapper: 1, tanner: 2, charcutier: 15,
    'iron miner': 5, 'coal miner': 5, 'sulphur miner': 3, steelworker: 3, armourer: 2 };
  assert.ok(Object.values(state.game.workers).reduce((sum, value) => sum + value, 0) <= state.game.population);
  state.game.cityCleared = true;
  state.game.thieves = 2;
  state.game.outside = { seenForest: true };
  state.character.perks = Object.fromEntries(Object.keys(core.Engine.Perks).map(name => [name, true]));
  state.character.blueprints = Object.fromEntries(Object.entries(core.Fabricator.Craftables)
    .filter(([, recipe]) => recipe.blueprintRequired).map(([name]) => [name, true]));

  // Complete landmarks using the engine's own persistent map conventions:
  // defeated dungeons become outposts, other visited landmarks gain "!".
  // The transport remains W!; World.mapSearch reads its initial W as intended.
  const map = state.game.world.map;
  const landmarks = [];
  for (let x = 0; x < map.length; x++) for (let y = 0; y < map[x].length; y++) {
    if (core.World.LANDMARKS[map[x][y]]) landmarks.push({ x, y, tile: map[x][y] });
  }
  core.World.state = clone(state.game.world);
  const dungeonTiles = new Set(['HOUSE', 'CAVE', 'TOWN', 'CITY', 'EXECUTIONER'].map(name => core.World.TILE[name]));
  for (const { x, y, tile } of landmarks) {
    core.World.curPos = [x, y];
    if (dungeonTiles.has(tile)) core.World.clearDungeon();
    else {
      core.World.markVisited(x, y);
      if (['SHIP', 'IRON_MINE', 'COAL_MINE', 'SULPHUR_MINE'].some(name => core.World.TILE[name] === tile)) core.World.drawRoad();
    }
  }
  state.game.world = core.World.state;
  core.World.state = null;
  state.game.world.mask = map.map(row => row.map(() => true));
  Object.assign(state.game.world, { ship: true, executioner: true, ironmine: true, coalmine: true, sulphurmine: true });
  Object.assign(state.features.location, { room: true, outside: true, world: true, fabricator: true, spaceShip: true });
  state.features.executioner = true;
  state.game.spaceShip = { hull: 20, thrusters: 10, seenWarning: false, seenShip: true };
  state.game.fabricator = { seen: true };
  state.outfit = {};
  state.cooldown = {};
  state.wait = {};
  state.timers = {};
  state.income = { builder: { delay: 10, timeLeft: 10, stores: { wood: 2 } } };
  core.Outside.updateVillage();
  core.Outside.updateVillageIncome();
  for (const checkpoint of checkpointKeys) delete state[checkpoint];
  // This marker is informational only; ordinary gameplay ignores unknown fields.
  state.preflightSimulation = { version: 1, title: '地面通关 · 待起飞', mapSeed: 20261108,
    completedLandmarks: landmarks.length, isolated: true };
  core.Engine.saveGame();
  const compact = window.localStorage.getItem(STORAGE);
  const code = core.Engine.generateExport64();
  assert.equal(Buffer.from(code, 'base64').toString('utf8'), compact, 'native export agrees with UTF-8 Base64');

  // Exercise the actual importer, reload that imported data in a fresh engine,
  // then use the actual Ship action and dismiss its first-launch confirmation.
  reload = createHost();
  const restored = reload.core;
  restored.Engine.import64(code);
  assert.deepEqual(JSON.parse(reload.window.localStorage.getItem(STORAGE)), JSON.parse(compact));
  restored.Engine.init();
  assert.equal(restored.State.version, core.Engine.VERSION);
  assert.equal(restored.State.game.world.map.length, 61);
  assert.ok(restored.State.game.world.map.every(row => row.length === 61));
  assert.ok(restored.State.game.world.mask.every(row => row.every(Boolean)));
  assert.equal(restored.World.mapSearch(restored.World.TILE.SHIP, restored.State.game.world.map).length, 1);
  assert.equal(restored.State.game.population, restored.Outside.getMaxPopulation());
  for (const checkpoint of checkpointKeys) assert.equal(restored.State[checkpoint], undefined);
  for (const [name, recipe] of Object.entries(recipes)) {
    assert.ok(recipe.type === 'building' ? restored.State.game.buildings[name] > 0 : restored.State.stores[name] > 0, name);
  }
  for (const name of Object.keys(core.Engine.Perks)) assert.equal(restored.State.character.perks[name], true);
  for (const [name, recipe] of Object.entries(core.Fabricator.Craftables)) {
    if (recipe.blueprintRequired) assert.equal(restored.State.character.blueprints[name], true);
  }
  assert.ok(restored.Ship.tab?.length && restored.Fabricator.tab?.length && restored.Path.tab?.length && restored.Outside.tab?.length);
  restored.Engine.travelTo(restored.Ship);
  const launch = reload.$('#liftoffButton');
  assert.equal(launch.length, 1);
  assert.equal(launch.hasClass('disabled'), false);
  assert.equal(launch.data('onCooldown'), undefined);
  assert.equal(restored.State.game.spaceShip.seenWarning, false);
  launch.trigger('click');
  assert.ok(restored.Events.activeEvent(), 'real launch button opens first-launch confirmation');
  assert.equal(reload.$('#fly').length, 1);
  assert.equal(reload.$('#wait').length, 1);
  assert.equal(restored.Engine.activeModule, restored.Ship, 'confirmation has not launched');
  reload.$('#wait').trigger('click');
  assert.equal(restored.Engine.activeModule, restored.Ship);
  assert.equal(restored.State.game.spaceShip.seenWarning, false);
  assert.equal(restored.Engine.GAME_OVER, false);

  const summary = {
    title: '地面通关 · 待起飞', map: '61 × 61', revealedTiles: 61 * 61,
    completedLandmarks: landmarks.length,
    convertedDungeons: landmarks.filter(({ tile }) => dungeonTiles.has(tile)).length,
    visitedLandmarks: landmarks.filter(({ tile }) => !dungeonTiles.has(tile)).length,
    buildings: Object.keys(state.game.buildings).length,
    stockedItems: Object.keys(state.stores).length,
    perks: Object.keys(state.character.perks).length,
    blueprints: Object.keys(state.character.blueprints).length,
    population: state.game.population,
    assignedWorkers: Object.values(state.game.workers).reduce((sum, value) => sum + value, 0),
    gatherers: core.Outside.getNumGatherers(),
    hull: 20, thrusters: 10, fleetBeacon: 1,
    base64Characters: code.length,
    validation: ['native Base64 export/import round trip', 'fresh engine reload', 'all tiles revealed',
      'one transport preserved', 'all buildings/equipment/perks/blueprints present',
      'all camp location tabs available', 'launch button enabled',
      'first-launch confirmation opens and can be dismissed', 'no launch performed',
      'no expedition/event/flight checkpoints', 'no player browser storage accessed'],
  };
  fs.writeFileSync(path.join(output, 'save.json'), JSON.stringify(JSON.parse(compact), null, 2) + '\n');
  fs.writeFileSync(path.join(output, 'save.txt'), code + '\n');
  fs.writeFileSync(path.join(output, 'validation.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await reload?.close();
  await first.close();
}
