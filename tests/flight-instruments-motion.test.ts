import test from 'node:test';
import assert from 'node:assert/strict';
import { drawFlightInstruments } from '../src/survival/render/flight-instruments';
import { getFlightLayout, type FlightFrame } from '../src/survival/render/flight-types';

type Drawing = { operation: string; args: unknown[] };

function render(frame: FlightFrame, time: number) {
  const drawing: Drawing[] = [];
  let gradientId = 0;
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(target, key) {
      if (key in target) return Reflect.get(target, key);
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return (...args: unknown[]) => {
        const id = `gradient-${++gradientId}`;
        drawing.push({ operation: String(key), args });
        return { id, addColorStop(...stops: unknown[]) { drawing.push({ operation: 'colorStop', args: [id, ...stops] }); } };
      };
      return (...args: unknown[]) => drawing.push({ operation: String(key), args });
    },
    set(target, key, value) {
      const ink = value && typeof value === 'object' && 'id' in value ? value.id : value;
      drawing.push({ operation: String(key), args: [ink] });
      return Reflect.set(target, key, value);
    },
  });
  drawFlightInstruments(ctx, frame, time, getFlightLayout(1460));
  return drawing;
}

function flight(motion: boolean): FlightFrame {
  return Object.freeze({ x: 365, y: 575, hull: 32, maxHull: 50, altitude: 59,
    thrusters: 55, elapsed: 70, motion, damage: 0, bank: 0, obstacles: Object.freeze([]) });
}

test('diagnostic turntable and telemetry animate deterministically while their actual readouts stay fixed', () => {
  const frame = flight(true), before = JSON.stringify(frame);
  const first = render(frame, 0), later = render(frame, 4.7);
  assert.deepEqual(render(frame, 4.7), later, 'the same elapsed time produces the same diagnostic pose');
  const chassis = (drawing: Drawing[]) => drawing.filter(call =>
    ['moveTo', 'lineTo'].includes(call.operation) &&
    Number(call.args[0]) >= 24 && Number(call.args[0]) <= 205 &&
    Number(call.args[1]) >= 230 && Number(call.args[1]) <= 422);
  assert.notDeepEqual(chassis(first), chassis(later), 'the ship diagnostic rotates and its section scan advances');
  const echoes = (drawing: Drawing[]) => drawing.filter(call => call.operation === 'arc');
  assert.ok(echoes(first).length >= 8, 'the ascent trace and position plot both receive tracking echoes');
  assert.notDeepEqual(echoes(first), echoes(later), 'tracking points and radar sweeps continue even with unchanged telemetry');
  const readouts = (drawing: Drawing[]) => drawing.filter(call => call.operation === 'fillText');
  assert.deepEqual(readouts(first), readouts(later), 'motion never replaces native values with synthetic numbers');
  assert.ok(readouts(later).some(call => call.args[0] === '32'));
  assert.ok(readouts(later).some(call => call.args[0] === '59 / 60'));
  assert.equal(JSON.stringify(frame), before, 'drawing never changes the native flight snapshot');
  for (const call of later) for (const argument of call.args) {
    if (typeof argument === 'number') assert.ok(Number.isFinite(argument), call.operation + ' uses finite geometry');
  }
});

test('reduced motion leaves the diagnostics readable and completely independent of elapsed time', () => {
  const frame = flight(false), first = render(frame, 0);
  assert.deepEqual(render(frame, 1_000_000), first, 'turntable, sweeps, echoes and status signals all freeze');
  assert.ok(first.some(call => call.operation === 'fillText' && call.args[0] === '365'));
  assert.ok(first.some(call => call.operation === 'fillText' && call.args[0] === '575'));
  assert.equal(first.some(call => call.operation === 'arc'), false, 'decorative tracking echoes are omitted');
});
