import { watch } from 'vue';
import { buttonResult } from '@district17/survival-engine';

const BUTTON_SELECTOR = 'button, .button, .menuBtn, .headerButton, .upBtn, .dnBtn, .upManyBtn, .dnManyBtn, .take-all-button, summary, [role="button"], .endGameOption, #dropMenu > div[id^="drop_"], #no_drop, input[type="button"], input[type="submit"], input[type="reset"]';
const INACTIVE_SELECTOR = '[hidden], [inert], [aria-hidden="true"], dialog:not([open])';
type AudioWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  jQuery?: { event?: { triggered?: string } };
};
type ButtonSound = 'click' | 'rejection' | 'affinity-gained';
const SOUNDS = {
  click: { duration: 0.032, synthesize: synthesizeClick },
  rejection: { duration: 0.16, synthesize: synthesizeRejection },
  'affinity-gained': { duration: 1.30, synthesize: synthesizeAffinityGain },
};

/** One local sound per button attempt, using the action's result when provided. */
export function installButtonAudio(doc: Document = globalThis.document, enabled: () => boolean = () => true): () => void {
  const view = doc.defaultView as AudioWindow | null;
  if (!view) return () => {};
  let context: AudioContext | undefined;
  const buffers = new Map<ButtonSound, AudioBuffer>();
  const pressed = new Map<number, Element>();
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

  const play = async (feedback: ButtonSound | Promise<ButtonSound>) => {
    try {
      if (disposed || !enabled()) return;
      const playbackGeneration = generation;
      if (!context) {
        const Audio = view.AudioContext ?? view.webkitAudioContext;
        if (!Audio) return;
        context = new Audio();
      }
      const audio = context;
      if (audio.state === 'suspended') {
        resuming ??= audio.resume().finally(() => { resuming = undefined; });
        await resuming;
      }
      const sound = await feedback;
      if (disposed || !enabled() || playbackGeneration !== generation || audio.state !== 'running') return;
      let buffer = buffers.get(sound);
      if (!buffer) {
        const { duration, synthesize } = SOUNDS[sound];
        buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
        synthesize(buffer.getChannelData(0), audio.sampleRate);
        buffers.set(sound, buffer);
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

  const findButton = (target: EventTarget | null) => {
    const button = (target as Element | null)?.closest?.(BUTTON_SELECTOR);
    return button && !button.closest(INACTIVE_SELECTOR) ? button : null;
  };
  const onClick = (event: MouseEvent) => {
    // Vue actions can proxy into jQuery, which dispatches another DOM click.
    if (view.jQuery?.event?.triggered === 'click') return;
    const button = findButton(event.target);
    if (!button || button.matches(':disabled') || !enabled()) return;
    if (button.matches('.disabled') || button.closest('[aria-disabled="true"]')) {
      void play('rejection');
      return;
    }
    // Start/resume audio within the gesture. Read the result after all handlers
    // run, even if a handler stops propagation or dispatches through jQuery.
    void play(new Promise(resolve => view.setTimeout(async () => {
      const result = await buttonResult(event);
      if (result === 'affinity-gained') resolve(result);
      else resolve(result === false ? 'rejection' : 'click');
    }, 0)));
  };
  // Native disabled buttons suppress clicks, but still receive pointer events.
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const button = findButton(event.target);
    if (button) pressed.set(event.pointerId, button);
    else pressed.delete(event.pointerId);
  };
  const onPointerCancel = (event: PointerEvent) => { pressed.delete(event.pointerId); };
  const onPointerUp = (event: PointerEvent) => {
    const button = pressed.get(event.pointerId);
    pressed.delete(event.pointerId);
    if (event.button !== 0 || !button?.matches(':disabled')) return;
    const target = doc.elementFromPoint?.(event.clientX, event.clientY) ?? event.target;
    if (findButton(target) === button) void play('rejection');
  };
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('pointerup', onPointerUp, true);
  doc.addEventListener('pointercancel', onPointerCancel, true);
  return () => {
    if (disposed) return;
    disposed = true;
    stopWatching();
    doc.removeEventListener('click', onClick, true);
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('pointerup', onPointerUp, true);
    doc.removeEventListener('pointercancel', onPointerCancel, true);
    pressed.clear();
    stopPlayback();
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  };
}

function synthesizeClick(samples: Float32Array, sampleRate: number): void {
  let seed = 17;
  let previousNoise = 0;
  for (let i = 0; i < samples.length; i++) {
    const time = i / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    const attack = Math.min(time / 0.0007, 1);
    const release = Math.min((samples.length - 1 - i) / (sampleRate * 0.004), 1);
    samples[i] = attack * release * (
      0.12 * (noise - previousNoise) * Math.exp(-time * 240)
      + 0.14 * Math.sin(2 * Math.PI * 420 * time) * Math.exp(-time * 150)
    );
    previousNoise = noise;
  }
}

function synthesizeRejection(samples: Float32Array, sampleRate: number): void {
  for (const [start, frequency] of [[0, 330], [0.073, 214]]) {
    const offset = Math.round(start * sampleRate);
    const length = Math.round(0.064 * sampleRate);
    for (let i = 0; i < length; i++) {
      const time = i / sampleRate;
      const envelope = Math.min(time / 0.004, 1, (length - i) / (sampleRate * 0.012)) * Math.exp(-time * 24);
      const phase = 2 * Math.PI * frequency * time;
      samples[offset + i] = envelope * (0.21 * Math.sin(phase) + 0.055 * Math.sin(2 * phase));
    }
  }
}

function synthesizeAffinityGain(samples: Float32Array, sampleRate: number): void {
  // Let the third note ring a little longer before resolving on the octave.
  const notes = [
    { start: 0, frequency: 369.99, gain: 0.90, sustain: 0.018 },
    { start: 0.13, frequency: 466.16, gain: 0.76, sustain: 0.018 },
    { start: 0.24, frequency: 554.37, gain: 0.84, sustain: 0.018 },
    { start: 0.43, frequency: 739.99, gain: 0.88, sustain: 0.048 },
  ];
  for (const { start, frequency, gain, sustain } of notes) {
    const offset = Math.round(start * sampleRate);
    const length = samples.length - offset;
    for (let i = 0; i < length; i++) {
      const time = i / sampleRate;
      const attack = Math.min(time / 0.014, 1);
      const phase = 2 * Math.PI * frequency * time;
      samples[offset + i] += gain * attack * (
        (0.12 * Math.exp(-time * 5) + sustain * Math.exp(-time * 2.6)) * Math.sin(phase)
        + 0.023 * Math.exp(-time * 15) * Math.sin(2 * phase)
        + 0.008 * Math.exp(-time * 22) * Math.sin(3 * phase)
      );
    }
  }

  // Quiet room reflections, followed by a common fade for the whole chord.
  const dry = samples.slice();
  for (const [delay, gain] of [[0.037, 0.08], [0.071, 0.06], [0.113, 0.045], [0.169, 0.025]]) {
    const offset = Math.round(delay * sampleRate);
    for (let i = offset; i < samples.length; i++) samples[i] += gain * dry[i - offset];
  }
  const fadeLength = Math.round(0.32 * sampleRate);
  for (let i = 0; i < fadeLength; i++) {
    samples[samples.length - 1 - i] *= (1 - Math.cos(Math.PI * i / fadeLength)) / 2;
  }
}
