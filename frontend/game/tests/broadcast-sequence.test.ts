import test from 'node:test';
import assert from 'node:assert/strict';
import { createBroadcastSequence } from '../src/survival/ui/broadcast-sequence';

type BroadcastFrame = ReturnType<ReturnType<typeof createBroadcastSequence>['next']>;
type TimedFrame = BroadcastFrame & { timeMs: number };

function randomFromSeed(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function sample(seed: number, count = 8000): TimedFrame[] {
  const sequence = createBroadcastSequence(randomFromSeed(seed));
  let timeMs = 0;
  return Array.from({ length: count }, () => {
    const frame = { ...sequence.next(), timeMs };
    timeMs += frame.durationMs;
    return frame;
  });
}

test('broadcast timing is reproducible with a seed and varies with a different seed', () => {
  assert.deepEqual(sample(1729, 400), sample(1729, 400));
  assert.notDeepEqual(sample(1729, 400), sample(1730, 400));
});

test('broadcast frames stay in the atlas with finite positive durations, including edge random values', () => {
  for (const random of [randomFromSeed(41), () => 0, () => 1 - Number.EPSILON]) {
    const sequence = createBroadcastSequence(random);
    for (let index = 0; index < 1000; index++) {
      const frame = sequence.next();
      assert.ok(Number.isInteger(frame.row) && frame.row >= 0 && frame.row < 5);
      assert.ok(Number.isInteger(frame.column) && frame.column >= 0 && frame.column < 8);
      assert.ok(Number.isFinite(frame.durationMs) && frame.durationMs > 0);
    }
  }
});

test('speech has varied rhythm, breathing pauses and independently spaced blinks', () => {
  const frames = sample(64);
  const speaking = frames.filter(frame => frame.delivery === 'speaking');
  assert.ok(speaking.length > 100);
  assert.ok(speaking.every(frame => frame.row === 0 && frame.column !== 6), 'the blink image is never part of a repeating mouth phrase');
  assert.ok(new Set(speaking.map(frame => frame.durationMs)).size > 3, 'speech has more than a fixed frame cadence');
  assert.ok(frames.some(frame => frame.delivery === 'pause' && frame.row === 0 && frame.column === 0), 'phrases can return to a neutral breathing pause');
  const blinks = frames.filter((frame, index) => frame.delivery === 'blink' && frames[index - 1]?.delivery !== 'blink');
  assert.ok(blinks.length > 10);
  const gaps = blinks.slice(1).map((frame, index) => frame.timeMs - blinks[index]!.timeMs);
  assert.ok(gaps.every(gap => gap >= 3000), 'independent blinks do not repeat on every mouth cycle');
  assert.ok(new Set(gaps.map(gap => Math.round(gap))).size > 3, 'blinks do not repeat on a fixed interval');
  // Explanation and nod sheets also contain their own authored closed-eye pose.
  const allBlinks = frames.filter(frame => frame.delivery === 'blink' || (frame.row === 2 && frame.column === 4) || (frame.row === 4 && frame.column === 3));
  assert.ok(allBlinks.slice(1).every((frame, index) => frame.timeMs - allBlinks[index]!.timeMs <= 12000), 'queued phrases and gestures cannot indefinitely defer all blinking');
});

test('each occasional gesture plays once in full, returns to neutral and avoids consecutive repeats', () => {
  const frames = sample(91);
  const starts: TimedFrame[] = [];
  const gestureNames = ['emphasis', 'explanation', 'glance', 'nod'];
  for (let index = 0; index < frames.length; index++) {
    const frame = frames[index]!;
    if (frame.row === 0) continue;
    const start = index;
    while (index + 1 < frames.length && frames[index + 1]!.row === frame.row) index++;
    if (index === frames.length - 1) break; // The finite sample may end inside its final gesture.
    const gesture = frames.slice(start, index + 1);
    assert.equal(frame.delivery, gestureNames[frame.row - 1]);
    assert.ok(gesture.every(item => item.delivery === frame.delivery));
    assert.deepEqual(gesture.map(item => item.column), [0, 1, 2, 3, 4, 5, 6, 7], 'a gesture is not repeatedly looped');
    assert.ok(new Set(gesture.map(item => item.durationMs)).size > 1, 'gesture timing can hold some poses longer than others');
    for (const neighbor of [frames[start - 1], frames[index + 1]]) {
      assert.ok(neighbor && neighbor.row === 0 && neighbor.column === 0, 'gestures join ordinary speech through the neutral frame');
    }
    starts.push(frame);
  }
  assert.deepEqual([...new Set(starts.map(frame => frame.row))].sort(), [1, 2, 3, 4], 'all four added sprite sheets are reachable');
  const gaps = starts.slice(1).map((frame, index) => frame.timeMs - starts[index]!.timeMs);
  assert.ok(gaps.every(gap => gap >= 5500), 'there is room for ordinary speech between gestures');
  assert.ok(new Set(gaps.map(gap => Math.round(gap))).size > 3, 'gesture timing does not repeat a fixed global cycle');
  starts.slice(1).forEach((frame, index) => assert.notEqual(frame.row, starts[index]!.row, 'the previous gesture is not immediately repeated'));
});
