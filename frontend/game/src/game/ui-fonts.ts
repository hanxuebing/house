// Keep in sync with --game-ui-font for the canvas instruments (canvas doesn't resolve CSS variables).
export const GAME_UI_FONT = `Rajdhani, "Source Han Serif Local", "District 17 Source Han Serif", system-ui, "Songti SC", SimSun, sans-serif`;
const uiWeights = [400, 500, 600, 700];
const latinSample = 'DISTRICT 17';
const hanSample = '避难所';

export async function preloadUiFonts(fonts: Pick<FontFaceSet, 'load'> | undefined,
  signal: AbortSignal, onProgress: (progress: number) => void): Promise<void> {
  signal.throwIfAborted();
  if (!fonts) { onProgress(1); return; }

  // FontFaceSet.load uses the same faces as the UI, including local() and the browser's cache.
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const jobs = [
    ...uiWeights.map(weight => () => fonts.load(`${weight} 16px Rajdhani`, latinSample)),
    async () => {
      const local = await Promise.allSettled(uiWeights.map(weight =>
        fonts.load(`${weight} 16px "Source Han Serif Local"`, hanSample)));
      if (!deadline.aborted && local.some(result => result.status === 'rejected' || !result.value.length)) {
        // One variable face supplies every missing weight, even after switching game language.
        await fonts.load('400 16px "District 17 Source Han Serif"', hanSample);
      }
    },
  ];
  let done = 0;
  let stop!: () => void;
  const stopped = new Promise<void>(resolve => { stop = resolve; });
  deadline.addEventListener('abort', stop, { once: true });
  try {
    await Promise.race([stopped, Promise.all(jobs.map(async load => {
      try { await load(); } catch { /* Preserve playability with fallback fonts. */ }
      if (!deadline.aborted && ++done < jobs.length) onProgress(done / jobs.length);
    }))]);
  } finally {
    deadline.removeEventListener('abort', stop);
  }
  signal.throwIfAborted();
  onProgress(1);
}
