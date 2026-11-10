import test from 'node:test';
import assert from 'node:assert/strict';
import { message } from '@district17/survival-engine';
import { reconcileSociety } from '../src/survival/domain/society';
import { activeDay, advanceDistrict, clueCandidates, decisionPayload, districtState, interactionStatus, localReaction, memorySummary, prepareInteraction, reportText, settlePrepared, verifyReports } from '../src/survival/domain/decisions';
import { requestReaction } from '../src/survival/domain/decision-client';
import type { DecisionTransport, InteractionAction, Reaction, Resident, SurvivalState } from '../src/survival/domain/types';

interface TestState extends SurvivalState {
  stores: Record<string, number>;
  game: { population: number; fire: { value: number }; world: { map: string[][]; mask: boolean[][] } };
}
function fresh(population = 4): TestState {
  const state: TestState = { stores: { meat: 12, 'cured meat': 12, wood: 120 }, game: { population, fire: { value: 3 }, world: { map: Array.from({ length: 61 }, () => Array<string>(61).fill('.')), mask: Array.from({ length: 61 }, () => Array<boolean>(61).fill(false)) } } };
  reconcileSociety(state, population, 1717);
  state.game.world.map[30][30] = 'A'; state.game.world.mask[30][30] = true;
  for (const [x, y, tile] of [[32, 30, 'H'], [30, 26, 'V'], [35, 30, 'I'], [30, 35, 'C'], [27, 28, 'O'], [34, 32, 'P'], [26, 29, 'H'], [30, 23, 'Y'], [28, 25, 'B'], [31, 24, 'H'], [34, 29, 'F'], [37, 30, 'H'], [33, 31, 'W'], [29, 31, 'X']] as const) state.game.world.map[x][y] = tile;
  return state;
}
function wait(state: SurvivalState, seconds: number): void {
  for (let remaining = seconds; remaining > 0; remaining -= 2) advanceDistrict(state, Math.min(2, remaining));
}
function person(state: TestState): Resident { return reconcileSociety(state, state.game.population, 1717).roster[0]; }
function settle(state: TestState, id: number, action: InteractionAction, reaction: Reaction = 'assist', proposal = '') {
  const attempt = prepareInteraction(state, id, action, proposal);
  assert.ok(attempt.ok, attempt.ok ? '' : attempt.reason);
  const result = settlePrepared(state, attempt, reaction);
  assert.ok(result.ok, result.ok ? '' : result.reason);
  return { attempt, result };
}

test('explicit route payments charge the selected resource', () => {
  const state = fresh(), resident = person(state);
  settle(state, resident.id, 'explain');
  wait(state, 8);
  state.stores.wood = 9;
  const unaffordable = prepareInteraction(state, resident.id, 'scout', '', '', 'wood');
  assert.equal(unaffordable.ok, false, 'available food must not replace the selected wood payment');

  state.stores.wood = 20;
  const food = prepareInteraction(state, resident.id, 'scout', '我用木头交换', '', 'food');
  const foodResult = settlePrepared(state, food, 'assist');
  assert.ok(foodResult.ok && foodResult.report);
  assert.equal(state.stores['cured meat'], 11);
  assert.equal(state.stores.wood, 20);

  wait(state, 8);
  const wood = prepareInteraction(state, resident.id, 'scout', '', '', 'wood');
  const woodResult = settlePrepared(state, wood, 'assist');
  assert.ok(woodResult.ok && woodResult.report);
  assert.equal(state.stores['cured meat'], 11);
  assert.equal(state.stores.wood, 10);
});

test('an English route proposal uses the original wood payment key', () => {
  const state = fresh(), resident = person(state);
  settle(state, resident.id, 'explain');
  wait(state, 8);
  const proposal = message('en', 'ui.resident.proposalExample', 10);
  const attempt = prepareInteraction(state, resident.id, 'scout', proposal);
  assert.ok(attempt.ok);
  assert.deepEqual(attempt.cost, { wood: 10 });
  assert.equal(settlePrepared(state, attempt, 'assist').ok, true);
  assert.equal(state.stores.wood, 110);
  assert.equal(state.stores['cured meat'], 12);
});

test('new TypeScript domain completes a no-Key negotiation, paid clue, verification and earned follow-up loop', async () => {
  const state = fresh(), resident = person(state);
  let calls = 0;
  const offline: DecisionTransport = async () => { calls++; throw Error('No-Key mode must remain offline'); };
  const run = async (action: InteractionAction) => {
    const attempt = prepareInteraction(state, resident.id, action, '', 'local-' + action);
    assert.ok(attempt.ok, attempt.ok ? '' : attempt.reason);
    const response = await requestReaction({ requestId: attempt.token, payload: decisionPayload(state, resident, action, '', attempt.token, attempt), localReaction: localReaction(resident, action, '', 1717, state), fetchImpl: offline });
    assert.ok(!response.cancelled); assert.equal(response.source, 'local');
    const result = settlePrepared(state, attempt, response.reaction);
    assert.ok(result.ok, result.ok ? '' : result.reason);
    return result;
  };
  await run('explain'); wait(state, 8);
  const before = state.stores['cured meat'], route = await run('scout');
  assert.equal(state.stores['cured meat'], before - 1); assert.ok(route.report);
  assert.equal(state.game.world.map[route.report.x][route.report.y], route.report.tile);
  assert.equal(state.game.world.mask[route.report.x][route.report.y], false, 'talk cannot remove native fog');
  wait(state, 8); assert.equal(interactionStatus(state, resident.id, 'followup').ok, false);
  state.game.world.mask[route.report.x][route.report.y] = true;
  assert.equal(verifyReports(state).length, 1);
  const wood = state.stores.wood; await run('followup');
  assert.equal(state.stores.wood, wood + 8); wait(state, 8);
  assert.equal(interactionStatus(state, resident.id, 'followup').ok, false);
  assert.match(memorySummary(state, resident.id), /已经回报/); assert.equal(calls, 0);
});

test('new TypeScript Jev transport sends bounded facts and applies a mock reaction only once', async () => {
  const state = fresh(), resident = person(state), key = 'fixture-key-not-a-real-secret';
  const attempt = prepareInteraction(state, resident.id, 'offer', '分享口粮', 'mock-jev');
  assert.ok(attempt.ok);
  const payload = decisionPayload(state, resident, 'offer', attempt.proposal, attempt.token, attempt);
  let calls = 0;
  const transport: DecisionTransport = async (input, init) => {
    calls++; assert.equal(input, '/api/decision'); assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('X-Smartbrain-Key'), key);
    const body = String(init?.body); assert.equal(body.includes(key), false); assert.equal(body.includes('"map"'), false);
    assert.deepEqual(JSON.parse(body), payload);
    return { ok: true, json: async () => ({ requestId: attempt.token, reaction: 'exchange' }) };
  };
  const choice = await requestReaction({ key, requestId: attempt.token, payload, localReaction: 'assist', fetchImpl: transport });
  assert.ok(!choice.cancelled); assert.equal(choice.source, 'jev'); assert.equal(choice.reaction, 'exchange');
  const result = settlePrepared(state, attempt, choice.reaction); assert.ok(result.ok);
  assert.deepEqual(result.rewards, { wood: 2 }); assert.equal(state.stores['cured meat'], 11);
  assert.equal(settlePrepared(state, attempt, choice.reaction).ok, false);
  assert.equal(JSON.stringify(state).includes(key), false); assert.equal(calls, 1);
});

test('changed payment, stale revisions and a disappeared resident cannot settle or mint supplies', () => {
  const state = fresh(), resident = person(state);
  const a = prepareInteraction(state, resident.id, 'offer', '', 'a'), b = prepareInteraction(state, resident.id, 'offer', '', 'b');
  assert.ok(a.ok); state.stores['cured meat'] = 0; state.stores.meat = 0;
  assert.equal(settlePrepared(state, a, 'assist').ok, false); assert.equal(state.stores.wood, 120);
  state.stores['cured meat'] = 12; assert.equal(settlePrepared(state, a, 'assist').ok, true);
  const saved = JSON.stringify(state.stores);
  assert.equal(settlePrepared(state, b, 'assist').ok, false); assert.equal(JSON.stringify(state.stores), saved);
  const other = reconcileSociety(state, 4, 1717).roster[1], pending = prepareInteraction(state, other.id, 'offer');
  reconcileSociety(state, 1, 1717);
  assert.equal(settlePrepared(state, pending, 'assist').ok, false); assert.equal(JSON.stringify(state.stores), saved);
});

test('optional transport timeouts, malformed replies and stale completions preserve local fallback rules', async () => {
  const state = fresh(), resident = person(state), attempt = prepareInteraction(state, resident.id, 'explain'); assert.ok(attempt.ok);
  const base = { key: 'fixture-only-key', requestId: 'safe', payload: decisionPayload(state, resident, 'explain', '', 'safe', attempt), localReaction: 'assist' as const };
  const never: DecisionTransport = async () => new Promise(() => {});
  assert.deepEqual(await requestReaction({ ...base, timeoutMs: 2, fetchImpl: never }), { reaction: 'assist', source: 'fallback' });
  assert.deepEqual(await requestReaction({ ...base, fetchImpl: async () => ({ ok: true, json: async () => ({ requestId: 'other', reaction: 'obstruct' }) }) }), { reaction: 'assist', source: 'fallback' });
  const controller = new AbortController();
  const pending = requestReaction({ ...base, signal: controller.signal, fetchImpl: never }); controller.abort();
  assert.deepEqual(await pending, { cancelled: true });
  assert.deepEqual(await requestReaction({ ...base, isCurrent: () => false, fetchImpl: never }), { cancelled: true });
});

test('legacy saves keep native data, resident identities and extension progress after a JSON round trip', () => {
  const state = fresh(); const resident = person(state);
  settle(state, resident.id, 'offer'); wait(state, 60); settle(state, resident.id, 'followup');
  state.unrelatedNativeField = { flag: true }; const before = JSON.stringify(state.game);
  const imported: SurvivalState = JSON.parse(JSON.stringify(state));
  const roster = reconcileSociety(imported, 4, 9999).roster;
  assert.deepEqual(roster, reconcileSociety(state, 4, 1717).roster);
  assert.equal(JSON.stringify(imported.game), before); assert.deepEqual(imported.unrelatedNativeField, { flag: true });
  assert.deepEqual(districtState(imported), districtState(state));
  assert.equal(activeDay(imported), activeDay(state));
  assert.equal(interactionStatus(imported, resident.id, 'offer').ok, false);
});

test('untrusted extension fields are validated without changing native inventory or world', () => {
  const state = fresh(); const game = JSON.stringify(state.game), stores = JSON.stringify(state.stores);
  state.emberSociety = { seed: 1717, nextId: 1, roster: [null, { id: 'bad' }], interactions: [] };
  state.district17 = { elapsed: Infinity, reports: [null, { x: 900, y: 0, tile: 'H' }], settled: ['valid', false], relations: [], claims: 999 };
  const residents = reconcileSociety(state, 2).roster, district = districtState(state);
  assert.equal(residents.length, 2); assert.equal(district.elapsed, 0); assert.equal(district.claims, 3);
  assert.deepEqual(district.reports, []); assert.deepEqual(district.settled, ['valid']);
  assert.equal(JSON.stringify(state.game), game); assert.equal(JSON.stringify(state.stores), stores);
});
