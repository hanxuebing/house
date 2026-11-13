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
  { frequency: '87.6', trace: '· · ⌁ · ▂ ▄ ▂ · · ⌁ · ▂ · ·', bars: [9, 14, 20, 10, 30, 52, 25, 15, 9, 24, 13, 33, 12, 9] },
  { frequency: '94.2', trace: '· ▂ ▃ ▅ ▇ ▅ ▃ ▂ · · ▂ ▄ ▂ ·', bars: [10, 16, 27, 48, 76, 55, 28, 17, 8, 12, 21, 36, 16, 9] },
  { frequency: '103.7', trace: '· ▃ ▇ ▆ ▅ ▂ ▅ ▆ ▇ ▃ · ▃ ▅ ·', bars: [10, 35, 70, 60, 40, 20, 43, 64, 81, 35, 12, 31, 52, 11] },
];
const selected = ref(0);
const channel = computed(() => channels[selected.value]!);
const t = (id: Parameters<typeof startupMessage>[1]) => startupMessage(props.locale, id);
const titles = {
  starting: 'ui.startup.starting', artwork: 'ui.startup.loadingArtwork',
  waiting: 'ui.startup.waitingTitle', failed: 'ui.startup.failedTitle',
} as const;
</script>

<template>
  <main class="startup-screen" @keydown.stop @keyup.stop>
    <section class="receiver" aria-labelledby="startup-title">
      <div class="receiver-scope" aria-hidden="true">
        <div class="receiver-bars">
          <span v-for="(level, index) in channel.bars" :key="index" :style="{ '--level': level + '%', '--delay': -index * .12 + 's' }"></span>
        </div>
        <div class="receiver-trace">{{ channel.trace }}</div>
      </div>
      <div class="receiver-controls">
        <output :aria-label="t('ui.startup.frequency')">{{ channel.frequency }} <small>MHz</small></output>
        <button type="button" @click="selected = (selected + 1) % channels.length">{{ t('ui.startup.tune') }}</button>
      </div>
      <div class="receiver-status" :role="phase === 'failed' ? 'alert' : 'status'">
        <h1 id="startup-title">{{ t(titles[phase]) }}</h1>
        <p v-if="phase === 'waiting'">{{ t('ui.startup.waitingBody') }}</p>
        <p v-if="phase === 'failed'">{{ t('ui.startup.failedBody') }}</p>
      </div>
      <progress v-if="phase === 'starting' || phase === 'artwork'" :value="progress" max="1" aria-labelledby="startup-title"></progress>
      <button v-if="phase === 'artwork'" class="receiver-enter" type="button" @click="$emit('enter')">{{ t('ui.startup.enterEarly') }}</button>
    </section>
  </main>
</template>

<style scoped>
.startup-screen {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  overflow: auto;
  padding: 1rem;
  box-sizing: border-box;
  background: radial-gradient(ellipse at 50% 25%, #162c23 0%, #08130f 48%, #030805 100%);
  color: #c6dbc9;
  font: 15px/1.55 'IBM Plex Mono', Consolas, 'Microsoft YaHei', monospace;
}
.receiver {
  box-sizing: border-box;
  width: min(100%, 32rem);
  padding: clamp(1rem, 4vw, 1.75rem);
  border: 1px solid #4f6b55;
  background: linear-gradient(145deg, #172920, #0b1712 70%);
  box-shadow: inset 0 0 0 4px #0a140f, 0 18px 75px #0009;
}
.receiver-scope {
  position: relative;
  height: clamp(5.5rem, 24vh, 11rem);
  overflow: hidden;
  border: 1px solid #395746;
  background:
    repeating-linear-gradient(0deg, transparent 0 3px, #01080366 3px 4px),
    repeating-linear-gradient(90deg, transparent 0 23px, #87de9c18 23px 24px),
    repeating-linear-gradient(0deg, transparent 0 23px, #87de9c18 23px 24px),
    radial-gradient(ellipse, #14362a, #050c09 80%);
}
.receiver-scope::after {
  position: absolute;
  inset: 0;
  content: '';
  pointer-events: none;
  background: linear-gradient(90deg, transparent 42%, #a6ffc51f 49%, #a6ffc52b 50%, transparent 52%);
  animation: receiver-sweep 3s linear infinite;
}
.receiver-bars {
  position: absolute;
  inset: 0 8% 1.5rem;
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 3%;
}
.receiver-bars span {
  flex: 1;
  height: var(--level);
  transform-origin: bottom;
  border-top: 1px solid #a6ffc5;
  background: linear-gradient(#77e99b88, #77e99b09);
  animation: receiver-signal .9s ease-in-out var(--delay) infinite alternate;
  transition: height .2s ease-out;
}
.receiver-trace {
  position: absolute;
  inset: auto 0 .3rem;
  text-align: center;
  color: #a6ffc5;
  letter-spacing: .12em;
  white-space: nowrap;
}
.receiver-controls { display: flex; gap: .75rem; align-items: center; justify-content: space-between; margin-top: .85rem; }
.receiver-controls output { color: #a6ffc5; font-size: clamp(1.35rem, 6vw, 2.25rem); font-variant-numeric: tabular-nums; line-height: 1; }
.receiver-controls small { color: #bdd5bf; font-size: .65rem; }
.receiver button {
  padding: .42rem .75rem;
  min-height: 2.4rem;
  border: 1px solid #6c9e78;
  background: #10271a;
  color: #c3f0cb;
  font: inherit;
  cursor: pointer;
}
.receiver button:hover { background: #204430; }
.receiver button:focus-visible { outline: 2px solid #ffcf89; outline-offset: 2px; }
.receiver-status { margin-top: 1.3rem; }
.receiver-status h1 { margin: 0; color: #f5d6a2; font-size: clamp(1rem, 4vw, 1.3rem); font-weight: 600; line-height: 1.4; }
.receiver-status p { margin: .5rem 0 0; }
.receiver progress { display: block; width: 100%; height: .65rem; margin-top: .7rem; accent-color: #a6ffc5; }
.receiver .receiver-enter { display: block; margin-top: 1rem; }
@keyframes receiver-sweep { from { transform: translateX(-55%); } to { transform: translateX(55%); } }
@keyframes receiver-signal { from { transform: scaleY(.67); } to { transform: scaleY(1); } }
@media (prefers-reduced-motion: reduce) {
  .receiver-scope::after, .receiver-bars span { animation: none; transition: none; }
}
</style>
