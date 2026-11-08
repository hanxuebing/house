import { watch } from 'vue';

const BUTTON_SELECTOR = 'button, .button, .menuBtn, .headerButton, .upBtn, .dnBtn, .upManyBtn, .dnManyBtn, .take-all-button, summary, [role="button"], .endGameOption, #dropMenu > div[id^="drop_"], #no_drop, input[type="button"], input[type="submit"], input[type="reset"]';
const UNAVAILABLE_SELECTOR = ':disabled, .disabled, [aria-disabled="true"], [hidden], [inert], [aria-hidden="true"], dialog:not([open])';
type AudioWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  jQuery?: { event?: { triggered?: string } };
};

/** One local click sound for Vue and dynamically created native controls. */
export function installButtonAudio(doc: Document = globalThis.document, enabled: () => boolean = () => true): () => void {
  const view = doc.defaultView as AudioWindow | null;
  let context: AudioContext | undefined;
  let buffer: AudioBuffer | undefined;
  let resuming: Promise<void> | undefined;
  let disposed = false;
  let generation = 0;
  const sources = new Set<AudioBufferSourceNode>();

  const stopPlayback = () => {
    generation++;
    for (const source of sources) {
      source.onended = null;
      try { source.stop(); } catch { /* A finished source may already be stopped. */ }
      try { source.disconnect(); } catch { /* Device failures must not block settings. */ }
    }
    sources.clear();
  };
  const stopWatching = watch(enabled, value => { if (!value) stopPlayback(); }, { flush: 'sync' });

  const play = async () => {
    try {
      if (disposed || !enabled()) return;
      const playbackGeneration = generation;
      if (!context) {
        const Audio = view?.AudioContext ?? view?.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
      }
      const audio = context;
      if (audio.state === 'suspended') {
        resuming ??= audio.resume().finally(() => { resuming = undefined; });
        await resuming;
      }
      if (disposed || !enabled() || playbackGeneration !== generation || audio.state !== 'running') return;
      if (!buffer) {
        buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.032), audio.sampleRate);
        const samples = buffer.getChannelData(0);
        let seed = 17;
        let previousNoise = 0;
        for (let i = 0; i < samples.length; i++) {
          const time = i / audio.sampleRate;
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const noise = seed / 0x80000000 - 1;
          const attack = Math.min(time / 0.0007, 1);
          const release = Math.min((samples.length - 1 - i) / (audio.sampleRate * 0.004), 1);
          samples[i] = attack * release * (
            0.12 * (noise - previousNoise) * Math.exp(-time * 240)
            + 0.14 * Math.sin(2 * Math.PI * 420 * time) * Math.exp(-time * 150)
          );
          previousNoise = noise;
        }
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.onended = () => { source.disconnect(); sources.delete(source); };
      try { source.start(); }
      catch (error) { source.disconnect(); throw error; }
      sources.add(source);
    } catch {
      // Audio support or autoplay restrictions must never interrupt a game action.
    }
  };

  const onClick = (event: MouseEvent) => {
    // Vue actions can proxy into jQuery, which dispatches another DOM click.
    if (view?.jQuery?.event?.triggered === 'click') return;
    const target = event.target as Element | null;
    const button = target?.closest?.(BUTTON_SELECTOR);
    if (!button || button.closest(UNAVAILABLE_SELECTOR)) return;
    void play();
  };
  // Capture before native handlers apply cooldown or remove the clicked control.
  doc.addEventListener('click', onClick, true);
  return () => {
    if (disposed) return;
    disposed = true;
    stopWatching();
    doc.removeEventListener('click', onClick, true);
    stopPlayback();
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  };
}
