<script setup lang="ts">
import { message, type Locale } from '@district17/survival-engine';
import type { LevelReading } from './types';

defineProps<{ reading: LevelReading; motion: boolean; locale: Locale }>();
</script>

<template>
  <section id="fire-gauge" class="fire-gauge" :aria-label="message(locale, 'ui.camp.instrument.fireAria')" :data-level="reading.level" :data-motion="motion">
    <header class="gauge-header">
      <span>{{ message(locale, 'ui.camp.instrument.fire') }} <span class="gauge-caption">{{ message(locale, 'ui.camp.instrument.fireCaption') }}</span></span>
      <span class="gauge-caption" aria-hidden="true">FR–01</span>
    </header>
    <output class="gauge-reading" aria-live="polite">
      <span>{{ reading.label }}</span>
      <span class="gauge-level"><b>{{ reading.level === null ? '—' : '0' + reading.level }}</b> {{ message(locale, 'ui.camp.instrument.maxLevel') }}</span>
    </output>
    <svg viewBox="0 0 198 50" aria-hidden="true">
      <rect class="firebox" x="1" y="1" width="50" height="47" rx="2" />
      <path class="firebox-grate" d="M8 43h36m-31 0v-4m9 4v-4m8 4v-4m9 4v-4" />
      <g v-if="reading.level" :key="reading.level" class="flame">
        <path d="M13 37v-9h5v-7h5V8h5v6h5v10h5v6h3v7Z" />
        <path class="flame-core" d="M21 37v-6h4v-8h4v5h4v9Z" />
      </g>
      <path class="meter-baseline" d="M61 36h136" />
      <g v-for="step in 4" :key="step" class="meter-step" :class="{ 'is-lit': step <= (reading.level ?? 0) }" :transform="`translate(${65 + (step - 1) * 34} 0)`">
        <rect :y="30 - step * 6" width="27" :height="step * 6" />
        <text x="13.5" y="48" text-anchor="middle">0{{ step }}</text>
      </g>
    </svg>
  </section>
</template>

<style scoped>
.fire-gauge {
  --fire-accent: #a6af93;
  --flame-size: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  padding: 9px 12px 8px;
  border: 1px solid #355743;
  background: linear-gradient(145deg, #102019, #040c08 70%);
}
.fire-gauge[data-level="1"] { --fire-accent: #c98956; --flame-size: .4; }
.fire-gauge[data-level="2"] { --fire-accent: #e6a465; --flame-size: .62; }
.fire-gauge[data-level="3"] { --fire-accent: #f2bc76; --flame-size: .82; }
.fire-gauge[data-level="4"] { --fire-accent: #ffc484; }
.gauge-header, .gauge-reading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.gauge-header { padding-bottom: 5px; border-bottom: 1px solid #31503f; color: #c0d5c3; font-size: 12px; letter-spacing: 1px; }
.gauge-caption, .gauge-level { color: #91ad99; font-size: 10px; }
.gauge-reading { color: var(--fire-accent); font-size: 24px; line-height: 1.25; font-weight: 700; }
.gauge-level { white-space: nowrap; font-weight: 400; }
.gauge-level b { color: var(--fire-accent); font: 700 20px/1 Consolas, monospace; }
.fire-gauge svg { display: block; width: 100%; height: 50px; }
.firebox { fill: #060d09; stroke: #547563; }
.firebox-grate, .meter-baseline { fill: none; stroke: #547563; }
.flame {
  fill: var(--fire-accent);
  transform: scaleY(var(--flame-size));
  transform-origin: 26px 37px;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--fire-accent) 55%, transparent));
}
.flame-core { fill: #ffe0a8; }
.meter-step rect { fill: #203b30; }
.meter-step text { fill: #91ad99; font: 10px Consolas, monospace; }
.meter-step.is-lit rect, .meter-step.is-lit text { fill: var(--fire-accent); }
.fire-gauge[data-motion="true"] .flame { animation: flame-catch 600ms ease-out; }
@keyframes flame-catch {
  0% { opacity: .65; transform: scaleY(calc(var(--flame-size) * .75)); }
  45% { opacity: 1; transform: scaleY(calc(var(--flame-size) * 1.1)); }
}
@media (prefers-reduced-motion: reduce) {
  .fire-gauge[data-motion="true"] .flame { animation: none; }
}
@media (forced-colors: active) {
  .firebox { fill: Canvas; }
  .firebox, .firebox-grate, .meter-baseline { stroke: CanvasText; }
  .meter-step rect { fill: GrayText; }
  .meter-step text { fill: CanvasText; }
  .flame, .meter-step.is-lit rect { fill: Highlight; }
  .flame-core { fill: HighlightText; }
  .meter-step.is-lit text { fill: Highlight; }
}
</style>
