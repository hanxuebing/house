import { watch } from 'vue';
import { GAMEPLAY_MUSIC } from './background-music-track';
import { DEPARTURE_MUSIC } from './departure-music-track';
import { LIN_CEN_MUSIC } from './lin-cen-music-track';

type AudioWindow = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

interface LoopRegion { start: number; end: number; duration: number }
export type MusicCue = 'gameplay' | 'linCen' | 'departure';
const LIN_CEN_FADE_SECONDS = 1.2;
const FADE_STEPS = 12;
interface GainFade { from: number; to: number; start: number; end: number }
interface CuePlayback {
  buffer?: AudioBuffer;
  region?: LoopRegion;
  loading?: Promise<AudioBuffer>;
  offset: number;
  finished: boolean;
}

function fadeGainAt(fade: GainFade, step: number) {
  const progress = step / FADE_STEPS;
  const eased = progress * progress * (3 - 2 * progress);
  return fade.from + (fade.to - fade.from) * eased;
}

function currentGain(fade: GainFade, time: number) {
  if (time >= fade.end) return fade.to;
  // Match the interpolation between the scheduled ramps when reversing a fade.
  const step = Math.max(0, (time - fade.start) / (fade.end - fade.start) * FADE_STEPS);
  const previous = Math.floor(step);
  const value = fadeGainAt(fade, previous);
  return value + (fadeGainAt(fade, previous + 1) - value) * (step - previous);
}

function scheduleFade(param: AudioParam, from: number, to: number, start: number): GainFade {
  const end = start + LIN_CEN_FADE_SECONDS;
  const fade = { from, to, start, end };
  param.cancelScheduledValues(start);
  param.setValueAtTime(from, start);
  for (let step = 1; step <= FADE_STEPS; step++) {
    param.linearRampToValueAtTime(fadeGainAt(fade, step), start + LIN_CEN_FADE_SECONDS * (step / FADE_STEPS));
  }
  return fade;
}

/** Match the PCM fingerprint to account for MP3 guard frames and decoder padding. */
function loopRegion(buffer: AudioBuffer, track: typeof GAMEPLAY_MUSIC | typeof LIN_CEN_MUSIC): LoopRegion {
  const rate = buffer.sampleRate;
  const frames = Math.round(track.frameCount * rate / track.sampleRate);
  const extra = Math.max(0, buffer.length - frames);
  if (buffer.length < frames - 2) throw new Error('Incomplete background music');
  let offset = 0;
  if (extra > 2) {
    const reference = track.reference;
    const values = reference.samples;
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const centered = values.map(value => value - mean);
    const referencePower = centered.reduce((sum, value) => sum + value * value, 0);
    const left = buffer.getChannelData(0);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
    const positions = values.map((_, index) =>
      (reference.offsetFrames + index * reference.strideFrames) * rate / track.sampleRate);
    let best = -Infinity;
    const maximum = Math.min(extra, Math.ceil(rate * .08));
    if (referencePower > 0 && positions.at(-1)! + maximum + 1 < buffer.length) {
      for (let candidate = 0; candidate <= maximum; candidate++) {
        let sum = 0, power = 0, cross = 0;
        for (let index = 0; index < positions.length; index++) {
          const position = positions[index] + candidate;
          const first = Math.floor(position), fraction = position - first;
          const a = (left[first]! + right[first]!) * .5;
          const b = (left[first + 1]! + right[first + 1]!) * .5;
          const value = a + (b - a) * fraction;
          sum += value; power += value * value; cross += value * centered[index]!;
        }
        const variance = Math.max(0, power - sum * sum / positions.length);
        const score = cross / Math.sqrt(Math.max(1e-20, variance * referencePower));
        if (score > best) { best = score; offset = candidate; }
      }
      // A browser that already trimmed its stream needs no additional offset.
      if (best < .8) offset = 0;
    }
  }
  const length = Math.min(frames, buffer.length - offset);
  return { start: offset / rate, end: (offset + length) / rate, duration: length / rate };
}

/** Consent-controlled gameplay and dialogue loops, with one-shot final-flight music. No game-
 * state or storage writes: the caller owns cue changes and natural-EOF actions. */
export function installBackgroundMusic(
  doc: Document = globalThis.document,
  enabled: () => boolean = () => true,
  playing: () => boolean = () => true,
  cue: () => MusicCue = () => 'gameplay',
  onEnded: (cue: MusicCue) => void = () => {},
  preloadedGameplay?: ArrayBuffer,
): () => void {
  const view = doc.defaultView as AudioWindow | null;
  if (!view) return () => {};
  let disposed = false;
  let context: AudioContext | undefined;
  let output: GainNode | undefined;
  let outputFade: GainFade | undefined;
  let muteTimer: number | undefined;
  let gain: GainNode | undefined;
  let source: AudioBufferSourceNode | undefined;
  let sourceCue: MusicCue | undefined;
  let fadeIn: GainFade | undefined;
  const fading = new Map<AudioBufferSourceNode, GainNode>();
  let activeCue = cue();
  let wasPlaying = playing();
  const playback: Record<MusicCue, CuePlayback> = {
    gameplay: { offset: 0, finished: false },
    linCen: { offset: 0, finished: false },
    departure: { offset: 0, finished: false },
  };
  const tracks = { gameplay: GAMEPLAY_MUSIC, linCen: LIN_CEN_MUSIC, departure: DEPARTURE_MUSIC };
  let starting: Promise<void> | undefined;
  let startingGeneration = -1;
  let generation = 0;
  let startedAt = 0;
  let previousSessionType: string | undefined;
  const cancellation = new AbortController();

  const setPlaybackSession = (playingMusic: boolean) => {
    try {
      const session = (view.navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (!session) return;
      // iOS treats default Web Audio as ambient and silences it in Silent Mode.
      if (playingMusic && session.type !== 'playback') {
        const previous = session.type;
        session.type = 'playback';
        previousSessionType = previous;
      } else if (!playingMusic && previousSessionType !== undefined) {
        const previous = previousSessionType;
        previousSessionType = undefined;
        if (session.type === 'playback') session.type = previous;
      }
    } catch { /* Optional audio session controls must not block playback. */ }
  };

  const canPlay = () => !disposed && enabled() && playing() && !doc.hidden && !playback[activeCue].finished;
  const rememberPosition = (preserveGameplay: boolean, time = context?.currentTime) => {
    if (!source || !sourceCue) return;
    const stoppedCue = sourceCue;
    const state = playback[stoppedCue];
    if (time !== undefined && state.region) {
      const elapsed = state.offset + Math.max(0, time - startedAt);
      state.offset = stoppedCue !== 'departure'
        ? elapsed % state.region.duration
        : Math.min(elapsed, state.region.duration);
    }
    if (stoppedCue === 'gameplay' && !playing() && !preserveGameplay) state.offset = 0;
  };

  const releaseFade = (node: AudioBufferSourceNode, channel: GainNode) => {
    fading.delete(node);
    node.onended = null;
    try { node.disconnect(); channel.disconnect(); } catch { /* The device may have closed. */ }
  };

  const clearMuteTimer = () => {
    if (muteTimer !== undefined) view.clearTimeout(muteTimer);
    muteTimer = undefined;
  };

  const resetOutput = () => {
    clearMuteTimer();
    if (outputFade && output && context) {
      output.gain.cancelScheduledValues(context.currentTime);
      output.gain.setValueAtTime(1, context.currentTime);
    }
    outputFade = undefined;
  };

  const pause = (preserveGameplay = false) => {
    generation++;
    for (const [node, channel] of fading) {
      try { node.stop(); } catch { /* Already stopped. */ }
      releaseFade(node, channel);
    }
    if (!source || !sourceCue) { resetOutput(); return; }
    const now = context?.currentTime;
    const muteEnd = outputFade?.to === 0 ? outputFade.end : undefined;
    rememberPosition(preserveGameplay, now !== undefined && muteEnd !== undefined ? Math.min(now, muteEnd) : now);
    const previous = source;
    const stoppedCue = sourceCue;
    source = undefined;
    sourceCue = undefined;
    fadeIn = undefined;
    previous.onended = null;
    try { previous.stop(); } catch { /* Already stopped by the audio device. */ }
    try { previous.disconnect(); } catch { /* Audio failure must not affect play. */ }
    resetOutput();
    setPlaybackSession(false);
    if (import.meta.env?.DEV) console.debug('[bgm] paused', JSON.stringify({ cue: stoppedCue, offset: playback[stoppedCue].offset }));
  };

  const muteDialogue = (audio: AudioContext, channel: GainNode) => {
    if (muteTimer !== undefined) return;
    generation++;
    const now = audio.currentTime;
    const from = outputFade ? currentGain(outputFade, now) : 1;
    outputFade = scheduleFade(channel.gain, from, 0, now);
    const { end } = outputFade;
    const finishMute = () => {
      const remaining = end - audio.currentTime;
      if (remaining > 0 && audio.state === 'running') {
        muteTimer = view.setTimeout(finishMute, Math.ceil(remaining * 1000));
      } else {
        pause();
      }
    };
    muteTimer = view.setTimeout(finishMute, LIN_CEN_FADE_SECONDS * 1000);
  };

  const fadesBetween = (from: MusicCue | undefined, to: MusicCue) =>
    (from === 'gameplay' && to === 'linCen') || (from === 'linCen' && to === 'gameplay');

  const fadeOut = (node: AudioBufferSourceNode, channel: GainNode, selected: MusicCue, now: number) => {
    const { end } = scheduleFade(channel.gain, fadeIn ? currentGain(fadeIn, now) : tracks[selected].volume, 0, now);
    fading.set(node, channel);
    node.onended = () => releaseFade(node, channel);
    try { node.stop(end); } catch { releaseFade(node, channel); }
  };

  const load = (audio: AudioContext, selected: MusicCue): Promise<AudioBuffer> => {
    const state = playback[selected];
    if (state.buffer) return Promise.resolve(state.buffer);
    if (state.loading) return state.loading;
    state.loading = (async () => {
      let data = selected === 'gameplay' ? preloadedGameplay : undefined;
      if (data) {
        // decodeAudioData takes ownership. A failed decode can retry via fetch.
        preloadedGameplay = undefined;
      } else {
        const response = await view.fetch(tracks[selected].src, { signal: cancellation.signal });
        if (!response.ok) throw new Error('Background music unavailable');
        data = await response.arrayBuffer();
      }
      const decoded = await audio.decodeAudioData(data);
      state.region = selected === 'departure' ? { start: 0, end: decoded.duration, duration: decoded.duration }
        : loopRegion(decoded, tracks[selected]);
      if (state.region.duration <= 0) throw new Error('Empty background music');
      state.buffer = decoded;
      return decoded;
    })().catch(error => { state.loading = undefined; throw error; });
    return state.loading;
  };

  const synchronize = (fromGesture = false) => {
    const nextCue = cue();
    // Keep the original three-argument API's gameplay-completion reset, even
    // when muting already stopped its source. Cue transitions retain the saved
    // gameplay position so returning from a flight can resume that loop.
    if (nextCue === activeCue && activeCue === 'gameplay' && wasPlaying && !playing()) {
      playback.gameplay.offset = 0;
    }
    wasPlaying = playing();
    if (nextCue !== activeCue) {
      if (sourceCue === nextCue || fadesBetween(sourceCue, nextCue)) generation++;
      else pause(true);
      if (activeCue === 'departure') {
        playback.departure.offset = 0;
        playback.departure.finished = false;
      }
      if (nextCue === 'linCen' && sourceCue !== nextCue) playback.linCen.offset = 0;
      activeCue = nextCue;
    }
    if (!canPlay()) {
      if (!enabled() && playing() && !doc.hidden && (activeCue === 'linCen' || muteTimer !== undefined) &&
        source && context?.state === 'running' && output) {
        muteDialogue(context, output);
      } else {
        pause();
      }
      return;
    }
    if (muteTimer !== undefined && context && output && outputFade) {
      clearMuteTimer();
      const now = context.currentTime;
      outputFade = scheduleFade(output.gain, currentGain(outputFade, now), 1, now);
    }
    if (source && sourceCue === activeCue && context?.state === 'running') return;
    // A resume made outside an allowed gesture can stay pending until another
    // call made from a gesture actually starts the context.
    const retryResume = fromGesture && context && context.state !== 'running';
    if (starting && startingGeneration === generation && !retryResume) return;
    const token = generation;
    const selected = activeCue;
    startingGeneration = token;
    const attempt = (async () => {
      try {
        if (!context || context.state === 'closed') {
          const Audio = view.AudioContext ?? view.webkitAudioContext;
          if (!Audio) return;
          context = new Audio();
          gain = context.createGain();
          output = context.createGain();
          gain.connect(output);
          output.connect(context.destination);
        }
        const audio = context;
        if (audio.state !== 'running') await audio.resume();
        if (!canPlay() || token !== generation || selected !== activeCue || audio.state !== 'running') return;
        if (source && sourceCue === selected) return;
        const decoded = await load(audio, selected);
        const state = playback[selected];
        const region = state.region;
        if (!canPlay() || token !== generation || selected !== activeCue || audio.state !== 'running' ||
          (source && sourceCue === selected) || !region) return;
        const crossfade = !!source && fadesBetween(sourceCue, selected);
        const fade = crossfade || selected === 'linCen';
        const now = audio.currentTime;
        const channel = crossfade ? audio.createGain() : gain!;
        if (crossfade) channel.connect(output!);
        const incomingFade = fade ? scheduleFade(channel.gain, 0, tracks[selected].volume, now) : undefined;
        if (!fade) {
          channel.gain.cancelScheduledValues(now);
          channel.gain.setValueAtTime(tracks[selected].volume, now);
        }
        const node = audio.createBufferSource();
        node.buffer = decoded;
        node.loop = selected !== 'departure';
        node.loopStart = region.start;
        node.loopEnd = region.end;
        node.connect(channel);
        node.onended = () => {
          const current = !disposed && source === node && sourceCue === selected && activeCue === selected;
          try { node.disconnect(); } catch { /* Device cleanup must not affect play. */ }
          if (!current) return;
          source = undefined;
          sourceCue = undefined;
          fadeIn = undefined;
          setPlaybackSession(false);
          if (selected === 'departure') {
            state.finished = true;
            state.offset = region.duration;
            if (import.meta.env?.DEV) console.debug('[bgm] ended', JSON.stringify({ cue: selected }));
            try { onEnded(selected); } catch { /* A caller failure must not restart audio. */ }
          }
        };
        const offset = node.loop ? state.offset % region.duration
          : Math.min(state.offset, Math.max(0, region.duration - 1 / decoded.sampleRate));
        state.offset = offset;
        setPlaybackSession(true);
        try { node.start(0, region.start + offset); }
        catch (error) {
          if (!source) setPlaybackSession(false);
          if (crossfade) channel.disconnect();
          node.onended = null;
          node.disconnect();
          throw error;
        }
        if (crossfade) {
          rememberPosition(true);
          fadeOut(source!, gain!, sourceCue!, now);
        }
        fadeIn = incomingFade;
        gain = channel;
        startedAt = now;
        source = node;
        sourceCue = selected;
        if (import.meta.env?.DEV) console.debug('[bgm] playing', JSON.stringify({
          cue: selected, sampleRate: decoded.sampleRate, loopStart: region.start,
          loopEnd: region.end, musicalSeconds: region.duration, offset,
        }));
      } catch {
        // Network failures and autoplay/device restrictions never block a game
        // action. The next gesture can retry using the same enabled preference.
      }
    })();
    starting = attempt;
    void attempt.finally(() => { if (starting === attempt) starting = undefined; });
  };

  const onGesture = () => synchronize(true);
  const onVisibility = () => synchronize();
  const stopWatching = watch([enabled, playing, cue], () => synchronize(), { flush: 'sync' });
  doc.addEventListener('click', onGesture, true);
  doc.addEventListener('touchend', onGesture, { capture: true, passive: true });
  doc.addEventListener('keydown', onGesture, true);
  doc.addEventListener('visibilitychange', onVisibility);
  synchronize();
  return () => {
    if (disposed) return;
    disposed = true;
    stopWatching();
    doc.removeEventListener('click', onGesture, true);
    doc.removeEventListener('touchend', onGesture, true);
    doc.removeEventListener('keydown', onGesture, true);
    doc.removeEventListener('visibilitychange', onVisibility);
    cancellation.abort();
    preloadedGameplay = undefined;
    pause();
    try { gain?.disconnect(); output?.disconnect(); } catch { /* The device may have already closed. */ }
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  };
}
