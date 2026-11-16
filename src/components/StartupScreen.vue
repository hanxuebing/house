<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { startupMessage } from '@district17/survival-engine/startup';

const props = defineProps<{
  locale: Parameters<typeof startupMessage>[0];
  phase: 'starting' | 'waiting' | 'artwork' | 'failed' | 'menu' | 'confirm';
  progress?: number;
  hasSave: boolean;
  chooseSound?: boolean;
}>();
const emit = defineEmits<{
  continueGame: [sound?: boolean];
  newGame: [];
  confirmNewGame: [];
  cancelNewGame: [];
}>();

const channels = [
  { frequency: '87.6', signal: '11223334567432212213222112345432211212221' },
  { frequency: '94.2', signal: '11121223345678765433212112233345232121211' },
  { frequency: '103.7', signal: '12123565432122345432111223456787543221211' },
];
const selected = ref(0);
const tuningRun = ref(0);
const continueSound = ref(true);
const continueButton = ref<HTMLButtonElement>();
const newGameButton = ref<HTMLButtonElement>();
const cancelButton = ref<HTMLButtonElement>();
const choosingGame = computed(() => props.phase === 'menu' || props.phase === 'confirm');
const channel = computed(() => channels[selected.value]!);
const fillId = useId();
const channelNumber = (index: number) => String(index + 1).padStart(2, '0');
const tune = (index: number) => {
  selected.value = index;
  tuningRun.value += 1;
};

const spectrum = computed(() => {
  const samples = [...channel.value.signal];
  return samples.flatMap((sample, index) => {
    const x = index * 560 / (samples.length - 1);
    const y = 104 - Number(sample) * 10;
    if (index === samples.length - 1) return [`${x},${y}`];
    const nextY = 104 - Number(samples[index + 1]) * 10;
    const drift = index * 5 % 7 + 2;
    return [`${x},${y}`, `${x + 5},${Math.min(y, nextY) - drift}`, `${x + 9},${(y + nextY) / 2 + drift}`];
  }).join(' ');
});

const progressLabel = computed(() => props.progress === undefined ? '' :
  new Intl.NumberFormat(props.locale, { style: 'percent' }).format(props.progress));
const t = (id: Parameters<typeof startupMessage>[1]) => startupMessage(props.locale, id);
const titles = {
  starting: 'ui.startup.starting', artwork: 'ui.startup.loadingArtwork',
  waiting: 'ui.startup.waitingTitle', failed: 'ui.startup.failedTitle',
  menu: 'ui.startup.menuTitle', confirm: 'ui.startup.confirmNewGame',
} as const;

watch(() => props.phase, (phase, previous) => {
  if (phase === 'confirm') cancelButton.value?.focus();
  if (phase === 'menu') {
    const button = props.hasSave && previous !== 'confirm' ? continueButton : newGameButton;
    button.value?.focus();
  }
}, { flush: 'post' });
</script>

<template>
  <main class="startup-screen" :data-phase="phase" @keydown.stop @keyup.stop
    @keydown.esc="phase === 'confirm' && emit('cancelNewGame')">
    <section class="receiver" aria-labelledby="startup-title" :role="phase === 'confirm' ? 'alertdialog' : undefined"
      :aria-modal="phase === 'confirm' ? true : undefined" :aria-describedby="phase === 'confirm' ? 'startup-confirm-warning' : undefined">
      <div class="receiver-scope">
        <div class="receiver-readout">
          <span class="receiver-label">{{ t('ui.startup.frequency') }}</span>
          <output :aria-label="t('ui.startup.frequency')">{{ channel.frequency }} <small>MHz</small></output>
          <span class="receiver-index" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M5 4a9.9 9.9 0 0 0 0 14m14 0a9.9 9.9 0 0 0 0-14M8 7a5.7 5.7 0 0 0 0 8m8 0a5.7 5.7 0 0 0 0-8m-4 4v10" />
              <circle cx="12" cy="11" r="1.6" />
            </svg>
            {{ channelNumber(selected) }} <span>/</span> {{ channelNumber(channels.length - 1) }}
          </span>
        </div>
        <div class="receiver-spectrum" aria-hidden="true">
          <div class="receiver-plot">
            <svg viewBox="0 0 560 108" preserveAspectRatio="none">
              <defs>
                <linearGradient :id="fillId" x2="0%" y2="100%">
                  <stop stop-color="currentColor" stop-opacity=".26" />
                  <stop offset="1" stop-color="currentColor" stop-opacity="0" />
                </linearGradient>
              </defs>
              <polygon :fill="`url(#${fillId})`" :points="`0,108 ${spectrum} 560,108`" />
              <polyline class="receiver-signal" :points="spectrum" vector-effect="non-scaling-stroke" />
            </svg>
            <span class="receiver-scan"></span>
            <span v-if="tuningRun" :key="tuningRun" class="receiver-lock"></span>
          </div>
          <div class="receiver-ticks"></div>
        </div>
      </div>
      <div v-if="!choosingGame" class="receiver-controls">
        <div class="receiver-presets" role="group" :aria-label="t('ui.startup.frequency')">
          <button
            v-for="(preset, index) in channels"
            :key="preset.frequency"
            class="receiver-preset"
            type="button"
            :aria-pressed="selected === index"
            @click="tune(index)"
          >
            <span class="receiver-preset-index" aria-hidden="true">{{ channelNumber(index) }}</span>
            {{ preset.frequency }}
          </button>
        </div>
        <button class="receiver-tune" type="button" @click="tune((selected + 1) % channels.length)">
          {{ t('ui.startup.tune') }}
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8h10m-4-4 4 4-4 4" />
          </svg>
        </button>
      </div>
      <div class="receiver-footer">
        <div class="receiver-status" :role="phase === 'failed' ? 'alert' : choosingGame ? undefined : 'status'">
          <h1 id="startup-title">{{ t(titles[phase]) }}</h1>
          <p v-if="phase === 'waiting'">{{ t('ui.startup.waitingBody') }}</p>
          <p v-if="phase === 'failed'">{{ t('ui.startup.failedBody') }}</p>
          <p v-if="phase === 'confirm'" id="startup-confirm-warning">{{ t('ui.startup.abandonProgress') }}</p>
        </div>
        <label v-if="phase === 'menu' && chooseSound" class="receiver-sound">
          <input v-model="continueSound" type="checkbox"> {{ t('ui.startup.continueWithSound') }}
        </label>
        <div v-if="phase === 'menu'" class="receiver-entry-actions">
          <button id="startup-continue" ref="continueButton" type="button" :class="{ 'entry-primary': hasSave }" :disabled="!hasSave"
            @click="emit('continueGame', chooseSound ? continueSound : undefined)">{{ t('ui.startup.continueGame') }}</button>
          <button id="startup-new-game" ref="newGameButton" type="button" :class="{ 'entry-primary': !hasSave }"
            @click="emit('newGame')">{{ t('ui.startup.newGame') }}</button>
        </div>
        <div v-else-if="phase === 'confirm'" class="receiver-entry-actions">
          <button id="startup-confirm-new-game" class="entry-destructive" type="button"
            @click="emit('confirmNewGame')">{{ t('ui.startup.confirm') }}</button>
          <button id="startup-cancel-new-game" ref="cancelButton" type="button"
            @click="emit('cancelNewGame')">{{ t('ui.startup.cancel') }}</button>
        </div>
        <span v-if="progressLabel && (phase === 'starting' || phase === 'artwork')" class="receiver-percent" aria-hidden="true">{{ progressLabel }}</span>
        <div v-if="phase === 'starting' || phase === 'artwork'" class="receiver-progress" :class="{ 'is-scanning': progress === undefined }">
          <progress :value="progress" max="1" aria-labelledby="startup-title"></progress>
          <span class="receiver-progress-fill" :style="{ width: progress === undefined ? undefined : `${progress * 100}%` }" aria-hidden="true"></span>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.startup-screen {
  --ink: #e4ebe0;
  --muted: #a7b6aa;
  --signal: #98e0af;
  --accent: #f1cb89;
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: safe center;
  overflow: auto;
  box-sizing: border-box;
  padding: clamp(.75rem, 4vw, 2rem);
  background:
    radial-gradient(ellipse at 50% 40%, #243930, transparent 65%),
    repeating-linear-gradient(90deg, #9ab8a008 0 1px, transparent 1px 48px),
    repeating-linear-gradient(0deg, #9ab8a008 0 1px, transparent 1px 48px),
    #0b100e;
  color: var(--ink);
  font: 15px/1.5 'IBM Plex Mono', Consolas, 'Microsoft YaHei', monospace;
}
.receiver {
  position: relative;
  box-sizing: border-box;
  width: min(100%, 43rem);
  padding: clamp(.875rem, 3vw, 1.5rem);
  border: 1px solid #485750;
  border-top-color: #647269;
  border-radius: .8rem;
  background: linear-gradient(155deg, #2a332e, #161f1a 65%);
  box-shadow: inset 0 0 0 3px #161c19, 0 4px 0 #0a100d, 0 24px 65px #0008;
  container-type: inline-size;
}
.receiver-scope {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: clamp(1rem, 4cqi, 1.75rem);
  align-items: stretch;
  padding: clamp(.85rem, 3.5cqi, 1.35rem);
  border: 1px solid #090f0c;
  border-radius: .45rem;
  background: radial-gradient(ellipse at 28% 0%, #193029, transparent 80%), #0b1511;
  box-shadow: inset 0 1px 12px #0007, 0 1px #5d6d615e;
}
.receiver-readout {
  display: grid;
  align-content: space-between;
  justify-items: start;
  gap: .65rem;
}
.receiver-label {
  color: var(--muted);
  font-size: .72rem;
  letter-spacing: .1em;
  text-transform: uppercase;
}
.receiver-readout output {
  display: block;
  color: var(--ink);
  font-size: clamp(2.6rem, 9.1cqi, 3.6rem);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  letter-spacing: -.07em;
  white-space: nowrap;
}
.receiver-readout small {
  color: var(--signal);
  font-size: .72rem;
  font-weight: 400;
  letter-spacing: .06em;
}
.receiver-index {
  display: inline-flex;
  align-items: center;
  gap: .4rem;
  color: var(--accent);
  font-size: .75rem;
  font-variant-numeric: tabular-nums;
}
.receiver-index span { color: var(--muted); }
.receiver-index svg {
  width: 1.15rem;
  height: 1.15rem;
  margin-inline-end: .15rem;
  stroke: currentColor;
  stroke-width: 1.3;
  stroke-linecap: round;
}
.receiver-spectrum {
  display: grid;
  grid-template-rows: minmax(0, 1fr) .45rem;
  min-height: 7.5rem;
  color: var(--signal);
}
.receiver-plot {
  position: relative;
  overflow: hidden;
  border: 1px solid #365146;
  background:
    linear-gradient(to right, #8dc4a32a 1px, transparent 1px) -.5px 0 / 10% 100%,
    linear-gradient(to bottom, #8dc4a323 1px, transparent 1px) 0 -.5px / 100% 25%,
    repeating-linear-gradient(0deg, transparent 0 3px, #0003 3px 4px),
    #0b1713;
}
.receiver-plot svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.receiver-signal {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.25;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 3px #91e9ae6b);
}
.receiver-ticks {
  opacity: .7;
  background:
    repeating-linear-gradient(90deg, #7a9c87 0 1px, transparent 1px 10%) top left / 100% 100%,
    repeating-linear-gradient(90deg, #7a9c877a 0 1px, transparent 1px 2%) top left / 100% 45%;
  background-repeat: no-repeat;
}
.receiver-scan, .receiver-lock {
  position: absolute;
  inset: 0 auto 0 0;
  width: 22%;
  pointer-events: none;
}
.receiver-scan {
  border-right: 1px solid #a3e7b67a;
  background: linear-gradient(90deg, transparent, #95e2ad24);
  animation: receiver-sweep 4s linear -1.25s infinite;
}
.receiver-lock {
  border-right: 1px solid #ffd793c9;
  background: linear-gradient(90deg, transparent, #edb96946);
  animation: receiver-sweep .55s ease-out both;
}
.receiver-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: .65rem;
  margin-top: .85rem;
}
.receiver-presets {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  padding: 3px;
  border: 1px solid #405048;
  border-radius: .4rem;
  background: #101813;
}
.receiver button {
  min-height: 2.75rem;
  padding: .4rem .6rem;
  border: 1px solid transparent;
  border-radius: .25rem;
  color: var(--ink);
  font: inherit;
  line-height: 1.2;
  cursor: pointer;
  transition: color .18s, background-color .18s, border-color .18s;
}
.receiver button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.receiver-preset {
  position: relative;
  display: grid;
  grid-template-columns: auto auto;
  align-content: center;
  align-items: baseline;
  justify-content: center;
  gap: clamp(.3rem, 1.3cqi, .75rem);
  background: transparent;
  font-variant-numeric: tabular-nums;
}
.receiver-preset:hover { background-color: #26372d; }
.receiver-preset-index {
  color: var(--muted);
  font-size: .65rem;
}
.receiver-preset[aria-pressed='true'] {
  border-color: #826c48;
  background: linear-gradient(150deg, #403526, #2b281e);
  color: var(--accent);
}
.receiver-preset[aria-pressed='true'] .receiver-preset-index { color: var(--accent); }
.receiver-preset[aria-pressed='true']::after {
  content: '';
  position: absolute;
  inset: auto 24% -1px;
  height: 2px;
  background: var(--accent);
  box-shadow: 0 0 .5rem #f1cb8960;
}
.receiver .receiver-tune {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .65rem;
  padding-inline: .85rem;
  border-color: #54635a;
  border-radius: .4rem;
  background: #2a352e;
  color: var(--ink);
  font-size: .79rem;
}
.receiver .receiver-tune:hover { border-color: #91ad9a; background-color: #36463b; }
.receiver-tune svg {
  flex: 0 0 1rem;
  width: 1rem;
  height: 1rem;
  color: var(--signal);
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.receiver-footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: .6rem 1rem;
  margin-top: 1rem;
  padding: .85rem .15rem .1rem;
  border-top: 1px solid #53655a65;
}
.receiver-status h1 {
  display: flex;
  align-items: baseline;
  gap: .55rem;
  margin: 0;
  font-size: .94rem;
  font-weight: 600;
  line-height: 1.5;
}
.receiver-status h1::before {
  content: '';
  flex: 0 0 .38rem;
  height: .38rem;
  align-self: start;
  margin-top: .54em;
  border-radius: 50%;
  background: var(--signal);
  box-shadow: 0 0 .5rem #98e0af75;
}
.startup-screen:is([data-phase='waiting'], [data-phase='failed']) .receiver-status h1::before {
  background: var(--accent);
  box-shadow: 0 0 .5rem #f1cb8960;
}
.receiver-status p { margin: .35rem 0 0 .93rem; color: var(--muted); font-size: .82rem; }
.receiver-sound, .receiver-entry-actions { grid-column: 1 / -1; }
.receiver-sound { display: flex; align-items: center; gap: .55rem; min-height: 2.25rem; font-size: .82rem; }
.receiver-sound input { width: 1.1rem; height: 1.1rem; accent-color: var(--signal); }
.receiver-entry-actions { display: flex; flex-wrap: wrap; gap: .55rem; padding-top: .2rem; }
.receiver .receiver-entry-actions button {
  flex: 1 1 9rem;
  border-color: #54635a;
  background: #2a352e;
}
.receiver .receiver-entry-actions button:hover:not(:disabled) { background: #394a40; }
.receiver .receiver-entry-actions button:disabled { opacity: .48; cursor: default; }
.receiver .receiver-entry-actions .entry-primary { border-color: #78b890; color: var(--signal); background: #263d30; }
.receiver .receiver-entry-actions .entry-destructive { border-color: #826c48; color: var(--accent); }
.receiver-percent { color: var(--signal); font-size: .8rem; font-variant-numeric: tabular-nums; }
.receiver-progress {
  --segment: .54rem;
  position: relative;
  grid-column: 1 / -1;
  overflow: hidden;
  height: .32rem;
  background: #3b5144;
  mask-image: repeating-linear-gradient(90deg, #000 0 calc(var(--segment) - 2px), transparent calc(var(--segment) - 2px) var(--segment));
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
  background: linear-gradient(90deg, #518e6b, var(--signal));
  transition: width .2s ease-out;
}
.receiver-progress.is-scanning .receiver-progress-fill {
  width: 24%;
  background: linear-gradient(90deg, transparent, var(--signal));
  animation: receiver-sweep 1.65s linear infinite;
}
@keyframes receiver-sweep {
  from { transform: translateX(-100%); }
  to { transform: translateX(460%); }
}
@container (max-width: 32rem) {
  .receiver-scope { grid-template-columns: minmax(0, 1fr); gap: .75rem; }
  .receiver-readout { grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: .4rem .6rem; }
  .receiver-label { grid-column: 1 / -1; }
  .receiver-index { margin-bottom: .2rem; }
  .receiver-spectrum { min-height: 5.5rem; }
}
@container (max-width: 22rem) {
  .receiver-controls { grid-template-columns: minmax(0, 1fr); }
  .receiver-preset { padding-inline: .25rem; }
}
@media (prefers-reduced-motion: reduce) {
  .receiver-scan, .receiver-lock { display: none; }
  .receiver button, .receiver-progress-fill { transition: none; }
  .receiver-progress.is-scanning .receiver-progress-fill { animation: none; }
}
@media (forced-colors: active) {
  .receiver-preset[aria-pressed='true'] { border-color: Highlight; }
  .receiver-plot { color: CanvasText; }
  .receiver-progress { height: .65rem; mask: none; }
  .receiver-progress progress { opacity: 1; margin: 0; }
  .receiver-progress-fill { display: none; }
}
</style>
