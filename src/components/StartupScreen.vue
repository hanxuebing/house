<script setup lang="ts">
import { computed, ref } from 'vue';
import { startupMessage } from '@district17/survival-engine/startup';

const props = defineProps<{
  locale: Parameters<typeof startupMessage>[0];
  phase: 'starting' | 'waiting' | 'artwork' | 'failed';
  progress?: number;
}>();
defineEmits<{ enter: [] }>();

const channels = [
  { frequency: '87.6', signal: '11223334567432212213222112345432211212221' },
  { frequency: '94.2', signal: '11121223345678765433212112233345232121211' },
  { frequency: '103.7', signal: '12123565432122345432111223456787543221211' },
];
const selected = ref(0);
const tuningRun = ref(0);
const channel = computed(() => channels[selected.value]!);
const tune = (index: number) => {
  selected.value = index;
  tuningRun.value += 1;
};
const antenna = [
  ' \\  ( o )  / ',
  "  `---+---'  ",
  '     /|\\     ',
  '    /_|_\\    ',
  '  .===+===.  ',
].join('\n');
const spectrum = computed(() => Array.from({ length: 4 }, (_, frame) => {
  const heights = [...channel.value.signal].map((value, column) => {
    const variation = (column * 3 + Math.floor(column / 3) + frame * 2) % 7;
    const drift = variation < 2 ? -1 : variation > 4 ? 1 : 0;
    return Math.max(1, Math.min(8, Number(value) + drift));
  });
  return Array.from({ length: 8 }, (_, row) => {
    const level = 8 - row;
    return heights.map((height, column) => {
      if (height === level) return '^';
      if (height > level) return level <= 2 ? '#' : '|';
      return column % 5 === 0 ? '.' : ' ';
    }).join('');
  }).join('\n');
}).join('\n'));
const progressLabel = computed(() => props.progress === undefined ? '' :
  new Intl.NumberFormat(props.locale, { style: 'percent' }).format(props.progress));
const t = (id: Parameters<typeof startupMessage>[1]) => startupMessage(props.locale, id);
const titles = {
  starting: 'ui.startup.starting', artwork: 'ui.startup.loadingArtwork',
  waiting: 'ui.startup.waitingTitle', failed: 'ui.startup.failedTitle',
} as const;
</script>

<template>
  <main class="startup-screen" @keydown.stop @keyup.stop>
    <section class="receiver" aria-labelledby="startup-title">
      <div class="receiver-scope">
        <div class="receiver-readout">
          <output :aria-label="t('ui.startup.frequency')">{{ channel.frequency }} <small>MHz</small></output>
          <pre class="receiver-antenna" aria-hidden="true">{{ antenna }}</pre>
        </div>
        <div class="receiver-spectrum" aria-hidden="true">
          <div class="receiver-trace">
            <pre class="receiver-signal">{{ spectrum }}</pre>
          </div>
          <pre class="receiver-grid">+----+----+----+----+----+----+----+----+</pre>
          <span v-if="tuningRun" :key="tuningRun" class="receiver-lock"></span>
        </div>
      </div>
      <div class="receiver-controls">
        <div class="receiver-presets" role="group" :aria-label="t('ui.startup.frequency')">
          <button
            v-for="(preset, index) in channels"
            :key="preset.frequency"
            class="receiver-preset"
            type="button"
            :aria-pressed="selected === index"
            @click="tune(index)"
          >
            <span class="receiver-marker" aria-hidden="true">^</span>
            {{ preset.frequency }}
          </button>
        </div>
        <button class="receiver-tune" type="button" @click="tune((selected + 1) % channels.length)">
          <span aria-hidden="true">&gt;&gt;</span> {{ t('ui.startup.tune') }}
        </button>
      </div>
      <div class="receiver-footer">
        <div class="receiver-status" :role="phase === 'failed' ? 'alert' : 'status'">
          <h1 id="startup-title">{{ t(titles[phase]) }}</h1>
          <p v-if="phase === 'waiting'">{{ t('ui.startup.waitingBody') }}</p>
          <p v-if="phase === 'failed'">{{ t('ui.startup.failedBody') }}</p>
        </div>
        <span v-if="progressLabel && (phase === 'starting' || phase === 'artwork')" class="receiver-percent" aria-hidden="true">{{ progressLabel }}</span>
        <div v-if="phase === 'starting' || phase === 'artwork'" class="receiver-progress" :class="{ 'is-scanning': progress === undefined }">
          <progress :value="progress" max="1" aria-labelledby="startup-title"></progress>
          <span class="receiver-progress-fill" :style="{ width: progress === undefined ? undefined : `${progress * 100}%` }" aria-hidden="true"></span>
        </div>
      </div>
      <button v-if="phase === 'artwork'" class="receiver-enter" type="button" @click="$emit('enter')">{{ t('ui.startup.enterEarly') }}</button>
    </section>
  </main>
</template>

<style scoped>
.startup-screen {
  --chassis: #202724;
  --edge: #4d5b52;
  --glass: #071310;
  --muted: #a3b6ab;
  --phosphor: #a9f6c7;
  --amber: #f2cd8e;
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: safe center;
  overflow: auto;
  box-sizing: border-box;
  padding: clamp(.65rem, 2.5vh, 1.5rem) clamp(.65rem, 3vw, 1.5rem);
  background:
    radial-gradient(ellipse at 50% 38%, #26372f, transparent 67%),
    repeating-linear-gradient(135deg, #ffffff03 0 1px, transparent 1px 7px),
    #090e0c;
  color: var(--muted);
  font: 15px/1.5 'IBM Plex Mono', Consolas, 'Microsoft YaHei', monospace;
}
.receiver {
  box-sizing: border-box;
  width: min(100%, 38rem);
  padding: clamp(.72rem, 2.6vw, 1.2rem);
  border: 1px solid var(--edge);
  border-top-color: #78877c;
  border-bottom-color: #0a0f0d;
  border-radius: .6rem;
  background:
    repeating-linear-gradient(0deg, #ffffff03 0 1px, transparent 1px 3px),
    linear-gradient(155deg, #323c36, var(--chassis) 62%);
  box-shadow: inset 0 0 0 3px #111814, 0 .35rem 0 #0a100d, 0 1.5rem 4rem #000a;
  container-type: inline-size;
}
.receiver-scope {
  position: relative;
  overflow: hidden;
  padding: clamp(.65rem, 3cqi, 1.1rem);
  border: 1px solid #0a100d;
  border-radius: .34rem;
  background:
    repeating-linear-gradient(0deg, transparent 0 3px, #030a0750 3px 4px),
    radial-gradient(ellipse at 42% 0%, #19352a, var(--glass) 85%);
  box-shadow: inset 0 0 1.75rem #000a, inset 0 0 0 1px #92ac9726, 0 1px #97a79b57;
}
.receiver-scope::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, transparent 31%, #37cbae1f 49%, #85ffc99c 50%, transparent 50.5%);
  animation: receiver-sweep 2.7s linear -.45s infinite;
  pointer-events: none;
}
.receiver-readout {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .4rem;
  padding-bottom: .65rem;
  border-bottom: 1px solid #91d4b531;
}
.receiver-readout output {
  display: block;
  color: var(--phosphor);
  font-size: clamp(1.8rem, 9cqi, 3.25rem);
  font-variant-numeric: tabular-nums;
  line-height: 1;
  letter-spacing: -.055em;
  text-shadow: 0 0 1rem #a9f6c74d;
  white-space: nowrap;
}
.receiver-readout small {
  color: var(--muted);
  font-size: .68rem;
  letter-spacing: .08em;
}
.receiver-antenna {
  margin: 0;
  color: var(--amber);
  font-family: inherit;
  font-size: clamp(.55rem, 2.35cqi, .77rem);
  line-height: .9;
  text-shadow: 0 0 .55rem #f2cd8e45;
}
.receiver-spectrum {
  --cell: 1.12em;
  position: relative;
  overflow: hidden;
  width: max-content;
  max-width: 100%;
  margin: .72rem auto 0;
  font-size: min(1.13rem, 3.7cqi);
  line-height: var(--cell);
}
.receiver-spectrum pre {
  margin: 0;
  font: inherit;
}
.receiver-trace {
  height: calc(8 * var(--cell));
  overflow: hidden;
  background:
    repeating-linear-gradient(90deg, #89bda023 0 1px, transparent 1px 5ch),
    repeating-linear-gradient(0deg, #89bda01c 0 1px, transparent 1px calc(2 * var(--cell)));
  background-position: .5ch 0, 0 0;
}
.receiver-signal {
  color: var(--phosphor);
  text-shadow: 0 0 .48rem #a9f6c77a;
  animation: receiver-signal-frames 1s steps(4, end) infinite;
}
.receiver-grid { color: #88b69a; }
.receiver-lock {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, transparent 20%, #30ebba60 49%, #e5fff4 50%, #70ffe3 51%, #41ffcd32 58%, transparent 70%);
  animation: receiver-lock .58s ease-out both;
}
.receiver-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: .55rem;
  margin-top: .75rem;
}
.receiver-presets {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: .42rem;
}
.receiver button {
  min-height: 2.75rem;
  padding: .35rem .3rem;
  border: 1px solid #647268;
  border-bottom-color: #101713;
  border-radius: .23rem;
  background: linear-gradient(#3c4840, #252e28);
  box-shadow: inset 0 1px #ffffff15, 0 2px #111713;
  color: #d1ded4;
  font-family: inherit;
  font-size: .88rem;
  font-weight: 600;
  line-height: 1.15;
  cursor: pointer;
}
.receiver button:hover { border-top-color: var(--phosphor); color: var(--phosphor); }
.receiver button:active { box-shadow: inset 0 1px 4px #0008; transform: translateY(1px); }
.receiver button:focus-visible { outline: 2px solid var(--amber); outline-offset: 2px; }
.receiver-preset { font-variant-numeric: tabular-nums; }
.receiver-marker {
  display: block;
  height: .75rem;
  line-height: .7rem;
  visibility: hidden;
}
.receiver-preset[aria-pressed='true'] {
  border-color: #92764d #735e42 #231e16;
  background: linear-gradient(#443a2b, #30281e);
  color: var(--amber);
}
.receiver-preset[aria-pressed='true'] .receiver-marker {
  visibility: visible;
  text-shadow: 0 0 .55rem #f2cd8e85;
}
.receiver .receiver-tune {
  padding-inline: .7rem;
  color: var(--phosphor);
  font-size: .78rem;
}
.receiver-tune span { color: var(--amber); white-space: nowrap; }
.receiver-footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: .48rem .6rem;
  margin-top: .85rem;
  padding: .62rem .65rem;
  border: 1px solid #64726860;
  border-radius: .3rem;
  background: #121a16;
  box-shadow: inset 0 1px 4px #0006;
}
.receiver-status h1 {
  margin: 0;
  color: var(--amber);
  font-size: clamp(.875rem, 3.65cqi, 1rem);
  font-weight: 600;
  line-height: 1.4;
}
.receiver-status p { margin: .4rem 0 0; }
.receiver-percent {
  color: var(--phosphor);
  font-size: .78rem;
  font-variant-numeric: tabular-nums;
}
.receiver .receiver-enter { display: block; margin-top: .75rem; padding-inline: .7rem; }
.receiver-progress {
  --segment: .58rem;
  position: relative;
  grid-column: 1 / -1;
  overflow: hidden;
  height: .43rem;
  background: repeating-linear-gradient(90deg, #42564a 0 calc(var(--segment) - 2px), transparent calc(var(--segment) - 2px) var(--segment));
}
.receiver-progress progress {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
}
.receiver-progress-fill {
  display: block;
  height: 100%;
  background: repeating-linear-gradient(90deg, var(--phosphor) 0 calc(var(--segment) - 2px), transparent calc(var(--segment) - 2px) var(--segment));
}
.receiver-progress.is-scanning .receiver-progress-fill {
  width: 24%;
  animation: receiver-progress-scan 1.55s ease-in-out infinite;
}
@keyframes receiver-sweep {
  from { transform: translateX(-70%); }
  to { transform: translateX(70%); }
}
@keyframes receiver-signal-frames {
  to { transform: translateY(-100%); }
}
@keyframes receiver-lock {
  0% { transform: translateX(-70%); opacity: .9; }
  72% { opacity: .75; }
  100% { transform: translateX(70%); opacity: 0; }
}
@keyframes receiver-progress-scan {
  0% { transform: translateX(-40%); }
  100% { transform: translateX(417%); }
}
@media (prefers-reduced-motion: reduce) {
  .receiver-scope::after, .receiver-lock { display: none; }
  .receiver-signal, .receiver-progress.is-scanning .receiver-progress-fill { animation: none; }
}
@media (forced-colors: active) {
  .receiver-preset[aria-pressed='true'] { border-color: Highlight; }
  .receiver-progress progress { opacity: 1; margin: 0; }
  .receiver-progress { height: .65rem; }
}
@container (max-width: 24rem) {
  .receiver-controls { grid-template-columns: minmax(0, 1fr); }
}
@media (max-height: 32rem) {
  .receiver-spectrum { --cell: 1em; }
}
</style>
