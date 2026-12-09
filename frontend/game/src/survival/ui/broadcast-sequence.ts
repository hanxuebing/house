export type BroadcastDelivery = 'speaking' | 'blink' | 'emphasis' | 'explanation' | 'glance' | 'nod' | 'pause';

export interface BroadcastFrame {
  row: number;
  column: number;
  durationMs: number;
  delivery: BroadcastDelivery;
}

// The closed-eye frame is deliberately absent: blinking has its own cadence.
const SYLLABLES = [[1, 2, 1], [5, 3, 0], [1, 4, 5], [7, 3, 1], [5, 2, 0], [1, 3, 7]];
const DELIVERIES = ['pause', 'emphasis', 'explanation', 'glance', 'nod'] as const;
const GESTURE_TIMINGS = [
  [],
  [85, 105, 95, 145, 105, 120, 90, 95],
  [90, 100, 110, 140, 95, 120, 95, 100],
  [90, 110, 150, 280, 130, 110, 100, 100],
  [90, 100, 110, 105, 120, 100, 95, 100],
];

/** Compose new phrases and one-shot gestures without a repeating clip timer. */
export function createBroadcastSequence(random: () => number = Math.random) {
  const queue: BroadcastFrame[] = [];
  const between = (min: number, max: number) => Math.round(min + random() * (max - min));
  let elapsed = 0;
  let nextBlink = between(3200, 6200);
  let nextGesture = between(5500, 8500);
  let lastSyllable = -1;
  let lastGesture = 0;
  let longPhrase = false;
  let gestures = [1, 2, 1, 2, 3, 4];

  const add = (row: number, column: number, durationMs: number, delivery: BroadcastDelivery) => {
    queue.push({ row, column, durationMs, delivery });
    elapsed += durationMs;
  };
  const neutral = (durationMs: number) => add(0, 0, durationMs, 'pause');

  const phrase = () => {
    const syllables = longPhrase ? between(7, 9) : between(4, 6);
    longPhrase = !longPhrase;
    for (let i = 0; i < syllables; i++) {
      // Adjacent syllables differ, including across phrase boundaries.
      const choices = SYLLABLES.map((_, index) => index).filter(index => index !== lastSyllable);
      lastSyllable = choices[between(0, choices.length - 1)]!;
      for (const column of SYLLABLES[lastSyllable]!) add(0, column, between(75, 145), 'speaking');
    }
    neutral(between(180, 360));
    if (elapsed >= nextBlink) {
      add(0, 6, between(80, 110), 'blink');
      neutral(between(80, 130));
      nextBlink = elapsed + between(3200, 6200);
    }
  };

  const gesture = () => {
    let choices = gestures.map((row, index) => ({ row, index })).filter(item => item.row !== lastGesture);
    if (!choices.length) {
      gestures = [1, 2, 1, 2, 3, 4];
      choices = gestures.map((row, index) => ({ row, index })).filter(item => item.row !== lastGesture);
    }
    const choice = choices[between(0, choices.length - 1)]!;
    gestures.splice(choice.index, 1);
    lastGesture = choice.row;
    // Every authored action plays from its shared neutral first frame to its
    // final frame exactly once, then hands back to the neutral camera pose.
    for (let column = 0; column < 8; column++) {
      const duration = GESTURE_TIMINGS[choice.row]![column]!;
      add(choice.row, column, between(Math.round(duration * .85), Math.round(duration * 1.15)), DELIVERIES[choice.row]!);
    }
    neutral(between(90, 140));
    if (choice.row === 2 || choice.row === 4) nextBlink = elapsed + between(3200, 6200);
    nextGesture = elapsed + between(5500, 10500);
  };

  neutral(between(90, 140));
  return {
    next(): BroadcastFrame {
      if (!queue.length) {
        if (elapsed >= nextGesture) gesture();
        else phrase();
      }
      return queue.shift()!;
    },
  };
}
