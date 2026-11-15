import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { ref } from 'vue';
import { installBackgroundMusic } from '../src/survival/background-music';
import type { MusicCue } from '../src/survival/background-music';
import { GAMEPLAY_MUSIC } from '../src/survival/background-music-track';
import { DEPARTURE_MUSIC } from '../src/survival/departure-music-track';
import { LIN_CEN_MUSIC } from '../src/survival/lin-cen-music-track';

const SOURCE_RATE = 44100;
const SOURCE_FRAMES = 2419200;
const LOOP_SECONDS = SOURCE_FRAMES / SOURCE_RATE;
const sharedSamples = new Float32Array(SOURCE_FRAMES);

function audioBuffer(sampleRate = SOURCE_RATE, padding = 0, reference = false) {
  const length = Math.round(LOOP_SECONDS * sampleRate) + padding;
  const samples = sampleRate === SOURCE_RATE && padding === 0 ? sharedSamples : new Float32Array(length);
  if (reference) {
    const probe = GAMEPLAY_MUSIC.reference;
    for (let index = 0; index < probe.samples.length - 1; index++) {
      const first = padding + (probe.offsetFrames + index * probe.strideFrames) * sampleRate / SOURCE_RATE;
      const last = padding + (probe.offsetFrames + (index + 1) * probe.strideFrames) * sampleRate / SOURCE_RATE;
      for (let frame = Math.ceil(first); frame < Math.ceil(last); frame++) {
        const fraction = (frame - first) / (last - first);
        samples[frame] = probe.samples[index]! * (1 - fraction) + probe.samples[index + 1]! * fraction;
      }
    }
  }
  return {
    sampleRate, length, duration: length / sampleRate, numberOfChannels: 2,
    getChannelData: (_channel: number) => samples,
    copyFromChannel(destination: Float32Array, _channel: number, start = 0) {
      destination.set(samples.subarray(start, start + destination.length));
    },
  };
}

interface HostOptions {
  enabled?: () => boolean;
  playing?: () => boolean;
  cue?: () => MusicCue;
  onEnded?: (cue: MusicCue) => void;
  prefixed?: boolean;
  unsupported?: boolean;
  suspended?: boolean;
  autoplayAllowed?: boolean;
  previouslyActive?: boolean;
  restrictResumeToGesture?: boolean;
  audioSession?: { type: string };
  constructorFailures?: number;
  fetchFailures?: number;
  decodeFailures?: number;
  resumeFailures?: number;
  buffer?: ReturnType<typeof audioBuffer>;
  departureBuffer?: ReturnType<typeof audioBuffer>;
  preloadedGameplay?: ArrayBuffer;
}

function host(options: HostOptions = {}) {
  const window = new Window({ url: 'http://127.0.0.1:5173/' });
  const document = window.document as unknown as Document;
  document.body.innerHTML = '<button id="action">继续游戏</button><button id="enable">开启声音</button>';
  window.localStorage.setItem('district17-survival-state-v1', '{"stores":{"wood":42}}');
  const activation = { hasBeenActive: options.previouslyActive ?? false, isActive: false };
  Reflect.set(window.navigator, 'userActivation', activation);
  const autoplayBlocked = () => !options.autoplayAllowed && !activation.hasBeenActive;
  if (options.audioSession) Reflect.set(window.navigator, 'audioSession', options.audioSession);
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
  let fetchFailures = options.fetchFailures ?? 0;
  let decodeFailures = options.decodeFailures ?? 0;
  let resumeFailures = options.resumeFailures ?? 0;
  let constructorAttempts = 0;
  let delayFetch = false, delayDecode = false, delayResume = false;
  const pendingFetches: Array<() => void> = [];
  const pendingDecodes: Array<() => void> = [];
  const blockedResumes: Array<() => void> = [];
  let pendingResume: (() => void) | undefined;
  const contexts: FakeAudioContext[] = [];
  const requests: Array<{ input: unknown; signal: AbortSignal | null | undefined }> = [];
  const decoded = options.buffer ?? audioBuffer();
  const decodedDeparture = options.departureBuffer ?? audioBuffer();

  class FakeSource {
    buffer: unknown;
    loop = false;
    loopStart = 0;
    loopEnd = 0;
    onended: (() => void) | null = null;
    playbackRate = { value: 1 };
    starts: Array<{ when: number; offset: number }> = [];
    stops = 0;
    stopTimes: number[] = [];
    disconnects = 0;
    output: unknown;
    connect(output: unknown) { this.output = output; return output; }
    start(when = 0, offset = 0) { this.starts.push({ when, offset }); }
    stop(when = 0) { this.stops++; this.stopTimes.push(when); }
    disconnect() { this.disconnects++; }
  }
  class FakeGain {
    disconnects = 0;
    output: unknown;
    values: Array<{ value: number; time: number }> = [];
    ramps: Array<{ value: number; time: number }> = [];
    gain = {
      value: 1,
      setValueAtTime: (value: number, time: number) => {
        this.values.push({ value, time }); this.gain.value = value;
      },
      linearRampToValueAtTime: (value: number, time: number) => {
        this.ramps.push({ value, time }); this.gain.value = value;
      },
      setTargetAtTime(value: number) { this.value = value; },
      cancelScheduledValues() {},
    };
    connect(output: unknown) { this.output = output; return output; }
    disconnect() { this.disconnects++; }
  }
  class FakeAudioContext {
    state = options.suspended || autoplayBlocked() ? 'suspended' : 'running';
    sampleRate = SOURCE_RATE;
    currentTime = 0;
    destination = {};
    sources: FakeSource[] = [];
    gains: FakeGain[] = [];
    decodes = 0;
    resumes = 0;
    closes = 0;
    suspends = 0;
    constructor() {
      constructorAttempts++;
      if (constructorAttempts <= (options.constructorFailures ?? 0)) throw Error('Audio device unavailable');
      contexts.push(this);
    }
    createBufferSource() { const source = new FakeSource(); this.sources.push(source); return source; }
    createGain() { const gain = new FakeGain(); this.gains.push(gain); return gain; }
    createBuffer(channels: number, length: number, sampleRate: number) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        sampleRate, length, duration: length / sampleRate, numberOfChannels: channels,
        getChannelData: (channel: number) => data[channel]!,
        copyToChannel(source: Float32Array, channel: number, first = 0) { data[channel]!.set(source, first); },
      };
    }
    decodeAudioData(data: ArrayBuffer): Promise<ReturnType<typeof audioBuffer>> {
      this.decodes++;
      if (decodeFailures-- > 0) return Promise.reject(Error('Unsupported audio data'));
      const selected = new Uint8Array(data)[0] === 1 ? decodedDeparture : decoded;
      if (delayDecode) return new Promise(resolve => { pendingDecodes.push(() => resolve(selected)); });
      return Promise.resolve(selected);
    }
    resume(): Promise<void> {
      this.resumes++;
      if (autoplayBlocked() || (options.restrictResumeToGesture && !activation.isActive)) {
        return new Promise(resolve => { blockedResumes.push(resolve); });
      }
      if (resumeFailures-- > 0) return Promise.reject(Error('Resume denied'));
      if (delayResume) return new Promise(resolve => {
        pendingResume = () => { this.state = 'running'; resolve(); };
      });
      this.state = 'running';
      for (const resolve of blockedResumes.splice(0)) resolve();
      return Promise.resolve();
    }
    suspend() { this.suspends++; this.state = 'suspended'; return Promise.resolve(); }
    close() { this.closes++; this.state = 'closed'; return Promise.resolve(); }
  }

  window.fetch = ((input: unknown, init?: RequestInit) => {
    requests.push({ input, signal: init?.signal });
    if (fetchFailures-- > 0) return Promise.reject(Error('Network unavailable'));
    const data = new ArrayBuffer(8);
    if (String(input).includes(DEPARTURE_MUSIC.src)) new Uint8Array(data)[0] = 1;
    const response = { ok: true, arrayBuffer: async () => data };
    if (delayFetch) return new Promise(resolve => { pendingFetches.push(() => resolve(response)); });
    return Promise.resolve(response);
  }) as typeof window.fetch;
  Reflect.set(window, 'AudioContext', options.unsupported || options.prefixed ? undefined : FakeAudioContext);
  Reflect.set(window, 'webkitAudioContext', options.unsupported || !options.prefixed ? undefined : FakeAudioContext);
  const dispose = installBackgroundMusic(document, options.enabled, options.playing, options.cue, options.onEnded, options.preloadedGameplay);
  const dispatchGesture = (event: Event, selector: string) => {
    const target = document.querySelector(selector);
    assert.ok(target);
    activation.hasBeenActive = activation.isActive = true;
    try { target.dispatchEvent(event); }
    finally { activation.isActive = false; }
  };
  return {
    window, document, contexts, requests, dispose,
    click(selector = '#action') { dispatchGesture(new window.MouseEvent('click', { bubbles: true }), selector); },
    touch() { dispatchGesture(new window.Event('touchend', { bubbles: true }), '#action'); },
    get attempts() { return constructorAttempts; },
    key() { dispatchGesture(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }), '#action'); },
    setHidden(value: boolean) { hidden = value; document.dispatchEvent(new window.Event('visibilitychange')); },
    deferFetch() { delayFetch = true; },
    finishFetch(index = 0) {
      const [pending] = pendingFetches.splice(index, 1);
      assert.ok(pending); delayFetch = false; pending();
    },
    deferDecode() { delayDecode = true; },
    finishDecode(index = 0) {
      const [pending] = pendingDecodes.splice(index, 1);
      assert.ok(pending); delayDecode = false; pending();
    },
    deferResume() { delayResume = true; },
    finishResume() { assert.ok(pendingResume); delayResume = false; pendingResume(); },
    async close() { dispose(); await window.happyDOM.close(); },
  };
}

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

test('saved enabled music starts without an interaction when the browser allows autoplay', async () => {
  const game = host({ autoplayAllowed: true, preloadedGameplay: new ArrayBuffer(8) });
  try {
    await flush();
    assert.equal(game.contexts[0]?.sources[0]?.starts.length, 1);
    assert.equal(game.contexts[0]?.resumes, 0);
    assert.equal(game.requests.length, 0);
  } finally { await game.close(); }
});

test('a tap starts music when the browser kept a resume request pending outside a gesture', async () => {
  const game = host({ suspended: true, previouslyActive: true, restrictResumeToGesture: true });
  try {
    await flush();
    const context = game.contexts[0]!;
    assert.equal(context.state, 'suspended');
    assert.equal(context.sources.length, 0);
    game.click(); await flush();
    assert.equal(context.state, 'running');
    assert.equal(context.sources[0]?.starts.length, 1);
    assert.equal(game.requests.length, 1);
  } finally { await game.close(); }
});

test('a touch release can unlock saved audio without a click', async () => {
  const game = host({ suspended: true, restrictResumeToGesture: true });
  try {
    game.touch(); await flush();
    assert.equal(game.contexts[0]?.sources[0]?.starts.length, 1);
    game.click(); await flush();
    assert.equal(game.contexts[0]!.sources.length, 1);
  } finally { await game.close(); }
});

test('music uses media playback on browsers where default Web Audio follows the silent switch', async () => {
  const enabled = ref(false);
  const audioSession = { type: 'auto' };
  const game = host({ enabled: () => enabled.value, audioSession });
  try {
    game.click();
    assert.equal(audioSession.type, 'auto');
    game.document.querySelector('#enable')!.addEventListener('click', () => { enabled.value = true; });
    game.click('#enable'); await flush();
    assert.equal(game.contexts[0]?.sources[0]?.starts.length, 1);
    assert.equal(audioSession.type, 'playback');
    game.setHidden(true);
    assert.equal(audioSession.type, 'auto');
    game.setHidden(false); await flush();
    assert.equal(audioSession.type, 'playback');
    enabled.value = false;
    assert.equal(audioSession.type, 'auto');
    enabled.value = true; await flush();
    game.dispose();
    assert.equal(audioSession.type, 'auto');
  } finally { await game.close(); }
});

test('background music waits for consent, and the enabling click starts it without another gesture', async () => {
  const enabled = ref(false);
  const game = host({ enabled: () => enabled.value, preloadedGameplay: new ArrayBuffer(8) });
  try {
    let actions = 0;
    game.document.querySelector('#action')!.addEventListener('click', () => actions++);
    game.click(); await flush();
    assert.equal(actions, 1);
    assert.equal(game.attempts, 0);
    assert.equal(game.requests.length, 0);
    game.document.querySelector('#enable')!.addEventListener('click', () => { enabled.value = true; });
    game.click('#enable'); await flush();
    assert.equal(game.contexts.length, 1);
    assert.equal(game.contexts[0]!.sources.length, 1);
    assert.equal(game.requests.length, 0, 'the enabling click plays the startup download without another request');
    assert.equal(game.window.localStorage.getItem('district17-survival-state-v1'), '{"stores":{"wood":42}}');
  } finally { await game.close(); }
});

test('a failed decode of preloaded music can retry with a fresh download', async () => {
  const game = host({ preloadedGameplay: new ArrayBuffer(8), decodeFailures: 1 });
  try {
    game.click(); await flush();
    assert.equal(game.contexts[0]!.sources.length, 0);
    assert.equal(game.requests.length, 0);
    game.click(); await flush();
    assert.equal(game.contexts[0]!.sources.length, 1);
    assert.equal(String(game.requests[0]?.input), GAMEPLAY_MUSIC.src);
  } finally { await game.close(); }
});

test('repeated pointer and keyboard gestures reuse one loaded looping source at the background gain', async () => {
  const game = host();
  try {
    await flush();
    assert.equal(game.contexts[0]?.state, 'suspended');
    assert.equal(game.contexts[0]?.sources.length, 0);
    assert.equal(game.requests.length, 0);
    game.key(); await flush();
    assert.equal(game.contexts[0]?.sources[0]?.starts.length, 1);
    game.click(); game.key(); await flush();
    assert.equal(game.contexts.length, 1);
    assert.equal(game.requests.length, 1);
    const context = game.contexts[0]!;
    assert.equal(context.decodes, 1);
    assert.equal(context.sources.length, 1);
    const source = context.sources[0]!;
    assert.equal(source.loop, true);
    assert.equal(source.starts.length, 1);
    assert.ok(Math.abs(source.loopEnd - source.loopStart - LOOP_SECONDS) < 1 / SOURCE_RATE);
    assert.ok(context.gains.some(gain => Math.abs(gain.gain.value - GAMEPLAY_MUSIC.volume) < 1e-6));
    assert.ok(String(game.requests[0]!.input).includes(GAMEPLAY_MUSIC.src));
  } finally { await game.close(); }
});

test('muting and gameplay completion stop immediately while later playback resumes the same musical position', async () => {
  const enabled = ref(true), playing = ref(true);
  const game = host({ enabled: () => enabled.value, playing: () => playing.value });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    context.currentTime = 4.75;
    enabled.value = false;
    assert.equal(context.sources[0]!.stops, 1);
    game.click(); await flush();
    assert.equal(context.sources.length, 1);
    enabled.value = true; await flush();
    assert.equal(context.sources.length, 2);
    assert.ok(Math.abs(context.sources[1]!.starts[0]!.offset - context.sources[1]!.loopStart - 4.75) < 1 / SOURCE_RATE);
    context.currentTime = 7.25;
    playing.value = false;
    assert.equal(context.sources[1]!.stops, 1);
    playing.value = true; await flush();
    assert.equal(context.sources.length, 3);
    assert.equal(game.requests.length, 1);
    assert.equal(context.closes, 0, 'muting or ending gameplay does not discard the reusable device');
  } finally { await game.close(); }
});

test('a hidden document pauses music and returning to it resumes without overlapping or skipping hidden time', async () => {
  const game = host();
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    context.currentTime = 3.125;
    game.setHidden(true);
    assert.equal(context.sources[0]!.stops, 1);
    context.currentTime = 40;
    game.click(); await flush();
    assert.equal(context.sources.length, 1);
    game.setHidden(false); await flush();
    assert.equal(context.sources.length, 2);
    const resumed = context.sources[1]!;
    assert.ok(Math.abs(resumed.starts[0]!.offset - resumed.loopStart - 3.125) < 1 / SOURCE_RATE);
  } finally { await game.close(); }
});

test('muting during decode prevents stale playback and a later enabled gesture still works', async () => {
  const enabled = ref(true);
  const game = host({ enabled: () => enabled.value });
  try {
    game.deferDecode(); game.click(); await flush();
    const context = game.contexts[0]!;
    assert.equal(context.decodes, 1);
    assert.equal(context.sources.length, 0);
    enabled.value = false;
    game.finishDecode(); await flush();
    assert.equal(context.sources.length, 0);
    enabled.value = true; game.click(); await flush();
    assert.equal(context.sources.length, 1);
  } finally { await game.close(); }
});

test('disposing during fetch aborts loading and late work cannot create a player', async () => {
  const enabled = ref(true);
  const game = host({ enabled: () => enabled.value });
  try {
    game.deferFetch(); game.click(); await flush();
    assert.equal(game.requests.length, 1);
    game.dispose(); game.dispose();
    assert.equal(game.requests[0]!.signal?.aborted, true);
    game.finishFetch(); await flush();
    assert.equal(game.contexts.flatMap(context => context.sources).length, 0);
    assert.ok(game.contexts.every(context => context.closes === 1));
    enabled.value = false; enabled.value = true;
    game.click(); game.key(); game.setHidden(false); await flush();
    assert.equal(game.requests.length, 1);
    assert.equal(game.contexts.flatMap(context => context.sources).length, 0);
  } finally { await game.close(); }
});

test('disposing while resume is pending prevents playback after the device eventually resumes', async () => {
  const enabled = ref(false);
  const game = host({ suspended: true, enabled: () => enabled.value });
  try {
    game.document.querySelector('#action')!.addEventListener('click', () => { enabled.value = true; });
    game.deferResume(); game.click(); await flush();
    const context = game.contexts[0]!;
    assert.equal(context.resumes, 1);
    game.dispose(); game.finishResume(); await flush();
    assert.equal(context.sources.length, 0);
    assert.equal(context.closes, 1);
  } finally { await game.close(); }
});

test('temporary loading or decoding failures leave actions usable and a later gesture can retry', async t => {
  for (const options of [{ fetchFailures: 1 }, { decodeFailures: 1 }, { suspended: true, resumeFailures: 1 }]) {
    await t.test(JSON.stringify(options), async () => {
      const game = host(options);
      try {
        let actions = 0;
        game.document.querySelector('#action')!.addEventListener('click', () => actions++);
        assert.doesNotThrow(() => game.click()); await flush();
        assert.equal(game.contexts.flatMap(context => context.sources).length, 0);
        assert.doesNotThrow(() => game.click()); await flush();
        assert.equal(actions, 2);
        assert.equal(game.contexts[0]!.sources.length, 1);
      } finally { await game.close(); }
    });
  }
});

test('unsupported audio, a temporary constructor failure and the webkit-prefixed device do not block gameplay', async t => {
  for (const options of [{ unsupported: true }, { constructorFailures: 1 }, { prefixed: true }]) {
    await t.test(JSON.stringify(options), async () => {
      const game = host(options);
      try {
        let actions = 0;
        game.document.querySelector('#action')!.addEventListener('click', () => actions++);
        game.click(); await flush(); game.click(); await flush();
        assert.equal(actions, 2);
        if (options.unsupported) assert.equal(game.requests.length, 0);
        else assert.equal(game.contexts[0]!.sources.length, 1);
      } finally { await game.close(); }
    });
  }
});

test('the source keeps the exact musical period after resampled decoding', async () => {
  const game = host({ buffer: audioBuffer(48000) });
  try {
    game.click(); await flush();
    const source = game.contexts[0]!.sources[0]!;
    assert.ok(Math.abs(source.loopEnd - source.loopStart - LOOP_SECONDS) <= 1 / 48000);
  } finally { await game.close(); }
});

test('decoder prefixes are excluded at both native and resampled rates using the source reference', async t => {
  // Include the wasteland MP3's circular codec guard plus encoder delay.
  for (const [rate, prefixFrames] of [[SOURCE_RATE, 576], [48000, 1203], [SOURCE_RATE, 2641], [48000, 2875]]) {
    await t.test(`${rate}Hz / ${prefixFrames} prefix frames`, async () => {
      const game = host({ buffer: audioBuffer(rate, prefixFrames, true) });
      try {
        game.click(); await flush();
        const source = game.contexts[0]!.sources[0]!;
        assert.ok(Math.abs(source.loopStart - prefixFrames / rate) <= 2 / rate);
        assert.ok(Math.abs(source.loopEnd - source.loopStart - LOOP_SECONDS) <= 1 / rate);
      } finally { await game.close(); }
    });
  }
});

test('switching cues reuses one device and channel, with independent cached buffers and gameplay position', async () => {
  const cue = ref<MusicCue>('gameplay');
  const game = host({ cue: () => cue.value });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    const gameplay = context.sources[0]!;
    context.currentTime = 4.25;
    cue.value = 'departure';
    assert.equal(gameplay.stops, 1);
    await flush();
    const departure = context.sources[1]!;
    assert.equal(departure.loop, false);
    assert.equal(departure.starts[0]!.offset, 0);
    assert.equal(context.gains[0]!.gain.value, DEPARTURE_MUSIC.volume);
    assert.equal(String(game.requests[1]!.input), DEPARTURE_MUSIC.src);
    assert.notEqual(departure.buffer, gameplay.buffer);
    context.currentTime = 8.75;
    cue.value = 'gameplay'; await flush();
    assert.equal(departure.stops, 1);
    assert.equal(context.sources[2]!.loop, true);
    assert.equal(context.sources[2]!.starts[0]!.offset, 4.25);
    assert.equal(context.gains[0]!.gain.value, GAMEPLAY_MUSIC.volume);
    assert.equal(game.contexts.length, 1);
    assert.equal(context.sources[2]!.output, gameplay.output);
    assert.equal(context.gains.length, 2);
    assert.equal(game.requests.length, 2, 'both cue buffers remain cached');
  } finally { await game.close(); }
});

test('a late decode for the old cue is cached but cannot overlap the newly selected cue', async () => {
  const cue = ref<MusicCue>('gameplay');
  const game = host({ cue: () => cue.value });
  try {
    game.deferDecode(); game.click(); await flush();
    const context = game.contexts[0]!;
    cue.value = 'departure'; await flush();
    assert.equal(context.decodes, 2);
    game.finishDecode(); await flush();
    assert.equal(context.sources.length, 0, 'old gameplay decode cannot start a source');
    game.finishDecode(); await flush();
    assert.equal(context.sources.length, 1);
    assert.equal(context.sources[0]!.loop, false);
    cue.value = 'gameplay'; await flush();
    assert.equal(context.sources[0]!.stops, 1);
    assert.equal(context.sources.length, 2);
    assert.equal(context.sources[1]!.loop, true);
    assert.equal(context.decodes, 2, 'late old work is available for the next cue visit');
    assert.equal(game.requests.length, 2);
  } finally { await game.close(); }
});

test('Lin Cen waits for the loop, crossfades both ways, and resumes camp at its saved position', async () => {
  const cue = ref<MusicCue>('gameplay'), enabled = ref(true);
  const game = host({ cue: () => cue.value, enabled: () => enabled.value });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    const camp = context.sources[0]!;
    game.deferDecode();
    cue.value = 'linCen'; await flush();
    assert.equal(camp.stops, 0, 'camp keeps playing while the dialogue track decodes');
    cue.value = 'gameplay';
    game.finishDecode(); await flush();
    assert.equal(context.sources.length, 1, 'closing before decode cannot start the dialogue track');

    context.currentTime = 7;
    cue.value = 'linCen'; await flush();
    const dialogue = context.sources[1]!;
    assert.equal(String(game.requests[1]!.input), LIN_CEN_MUSIC.src);
    assert.equal(dialogue.loop, true);
    assert.equal(dialogue.loopEnd - dialogue.loopStart, LIN_CEN_MUSIC.frameCount / LIN_CEN_MUSIC.sampleRate);
    assert.equal(dialogue.starts[0]!.offset, dialogue.loopStart);
    assert.ok(camp.stopTimes[0]! > 8 && camp.stopTimes[0]! < 8.5);
    assert.deepEqual(context.gains[0]!.ramps.at(-1), { value: 0, time: camp.stopTimes[0] });
    assert.deepEqual(context.gains[2]!.ramps.at(-1), { value: LIN_CEN_MUSIC.volume, time: camp.stopTimes[0] });
    assert.ok(context.gains[2]!.ramps[0]!.value < LIN_CEN_MUSIC.volume / context.gains[2]!.ramps.length);
    camp.onended?.();
    assert.equal(context.gains[0]!.disconnects, 1);

    context.currentTime = 8.25;
    cue.value = 'gameplay'; await flush();
    assert.equal(context.sources[2]!.starts[0]!.offset, 7);
    assert.ok(dialogue.stopTimes[0]! > 9.25 && dialogue.stopTimes[0]! < 9.75);
    assert.deepEqual(context.gains[3]!.ramps.at(-1), { value: GAMEPLAY_MUSIC.volume, time: dialogue.stopTimes[0] });
    enabled.value = false;
    assert.equal(dialogue.stopTimes.at(-1), 0, 'muting also cuts any track still fading out');
    assert.equal(context.sources[2]!.stopTimes.at(-1), 0);
    assert.equal(game.requests.length, 2, 'both tracks are cached across dialogue visits');
  } finally { await game.close(); }
});

test('Lin Cen mute reverses from the current gain and resumes the saved position after a full fade', async t => {
  const enabled = ref(true);
  const audioSession = { type: 'auto' };
  const game = host({ cue: () => 'linCen', enabled: () => enabled.value, audioSession });
  const timers = t.mock.method(game.window, 'setTimeout', (_callback: () => void, _delay: number) => 1);
  const clearTimer = t.mock.method(game.window, 'clearTimeout', (_timer: number) => {});
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    const source = context.sources[0]!;
    const channel = context.gains[0]!, output = context.gains[1]!;
    assert.equal(channel.output, output);
    assert.equal(channel.values[0]?.value, 0);
    assert.equal(channel.ramps.at(-1)?.value, LIN_CEN_MUSIC.volume);

    context.currentTime = 3;
    enabled.value = false;
    assert.deepEqual(output.values.at(-1), { value: 1, time: 3 });
    assert.deepEqual(output.ramps.at(-1), { value: 0, time: 4.2 });
    assert.equal(source.stops, 0);
    assert.equal(audioSession.type, 'playback');

    const firstSegment = output.ramps[0]!;
    assert.ok(firstSegment.value > 1 - 1 / output.ramps.length);
    context.currentTime = (3 + firstSegment.time) / 2;
    enabled.value = true;
    assert.equal(clearTimer.mock.callCount(), 1);
    assert.ok(Math.abs(output.values.at(-1)!.value - (1 + firstSegment.value) / 2) < 1e-6);
    assert.equal(output.ramps.at(-1)?.value, 1);
    assert.equal(context.sources.length, 1);

    context.currentTime = 5;
    enabled.value = false;
    assert.equal(source.stops, 0);
    const fadeEnd = output.ramps.at(-1)!.time;
    const finish = timers.mock.calls.at(-1)!.arguments[0];
    context.currentTime = fadeEnd + 0.1;
    finish();
    assert.equal(source.stops, 1);
    assert.equal(audioSession.type, 'auto');

    enabled.value = true; await flush();
    const resumed = context.sources[1]!;
    assert.equal(resumed.starts[0]!.offset - resumed.loopStart, fadeEnd);
    assert.equal(channel.values.at(-1)?.value, 0);
    assert.equal(channel.ramps.at(-1)?.value, LIN_CEN_MUSIC.volume);
    assert.equal(game.requests.length, 1);
  } finally { await game.close(); }
});

test('natural departure EOF notifies once and cannot be replayed by gestures or preference changes', async () => {
  const cue = ref<MusicCue>('departure'), enabled = ref(true);
  const ended: MusicCue[] = [];
  const audioSession = { type: 'ambient' };
  const game = host({ cue: () => cue.value, enabled: () => enabled.value, onEnded: value => ended.push(value), audioSession });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    const source = context.sources[0]!;
    assert.equal(source.loop, false);
    const naturalEnd = source.onended;
    assert.ok(naturalEnd);
    assert.equal(audioSession.type, 'playback');
    naturalEnd(); naturalEnd();
    assert.equal(audioSession.type, 'ambient');
    assert.deepEqual(ended, ['departure']);
    game.click(); game.key();
    enabled.value = false; enabled.value = true;
    game.setHidden(true); game.setHidden(false);
    await flush();
    assert.equal(context.sources.length, 1);
    assert.equal(game.requests.length, 1);
  } finally { await game.close(); }
});

test('departure mute, hidden, playing pause and disposal are not EOF and resume the same position', async () => {
  const enabled = ref(true), playing = ref(true);
  const ended: MusicCue[] = [];
  const game = host({ cue: () => 'departure', enabled: () => enabled.value,
    playing: () => playing.value, onEnded: value => ended.push(value) });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    context.currentTime = 3.25;
    const firstEnd = context.sources[0]!.onended;
    enabled.value = false;
    firstEnd?.();
    assert.deepEqual(ended, []);
    enabled.value = true; await flush();
    assert.equal(context.sources[1]!.starts[0]!.offset, 3.25);
    context.currentTime = 5;
    const secondEnd = context.sources[1]!.onended;
    game.setHidden(true); secondEnd?.();
    context.currentTime = 100;
    game.setHidden(false); await flush();
    assert.equal(context.sources[2]!.starts[0]!.offset, 5);
    const thirdEnd = context.sources[2]!.onended;
    playing.value = false; thirdEnd?.();
    playing.value = true; await flush();
    assert.equal(context.sources[3]!.starts[0]!.offset, 5);
    const lastEnd = context.sources[3]!.onended;
    game.dispose(); lastEnd?.();
    assert.deepEqual(ended, []);
  } finally { await game.close(); }
});

test('leaving and re-entering departure resets its offset and finished flag without stale EOF', async () => {
  const cue = ref<MusicCue>('departure');
  const ended: MusicCue[] = [];
  const game = host({ cue: () => cue.value, onEnded: value => ended.push(value) });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    const firstEnd = context.sources[0]!.onended;
    firstEnd?.();
    assert.deepEqual(ended, ['departure']);
    cue.value = 'gameplay'; await flush();
    cue.value = 'departure'; await flush();
    assert.equal(context.sources.length, 3);
    assert.equal(context.sources[2]!.loop, false);
    assert.equal(context.sources[2]!.starts[0]!.offset, 0);
    firstEnd?.();
    assert.deepEqual(ended, ['departure'], 'previous-run EOF cannot end the new flight');
    context.sources[2]!.onended?.();
    assert.deepEqual(ended, ['departure', 'departure']);
    assert.equal(game.requests.length, 2);
  } finally { await game.close(); }
});

test('switching departure away before EOF restarts it from zero on the next flight', async () => {
  const cue = ref<MusicCue>('departure'), playing = ref(true);
  const ended: MusicCue[] = [];
  const game = host({ cue: () => cue.value, playing: () => playing.value, onEnded: value => ended.push(value) });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    context.currentTime = 7;
    const oldEnd = context.sources[0]!.onended;
    playing.value = false;
    cue.value = 'gameplay'; await flush();
    cue.value = 'departure';
    playing.value = true; await flush();
    assert.equal(context.sources[1]!.starts[0]!.offset, 0);
    oldEnd?.();
    assert.deepEqual(ended, []);
    assert.equal(game.requests.length, 1, 'one-shot buffer is reused on a new flight');
  } finally { await game.close(); }
});

test('the legacy gameplay completion reset still applies when music was already muted', async () => {
  const enabled = ref(true), playing = ref(true);
  const game = host({ enabled: () => enabled.value, playing: () => playing.value });
  try {
    game.click(); await flush();
    const context = game.contexts[0]!;
    context.currentTime = 9;
    enabled.value = false;
    playing.value = false;
    playing.value = true;
    enabled.value = true; await flush();
    assert.equal(context.sources[1]!.starts[0]!.offset, context.sources[1]!.loopStart);
  } finally { await game.close(); }
});
