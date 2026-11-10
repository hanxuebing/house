<script setup lang="ts">
import { computed } from 'vue';
import { message, type Locale } from '@district17/survival-engine';
import type { LevelReading } from './types';

const props = defineProps<{ reading: LevelReading; locale: Locale }>();
const ticks = [37, 74, 111, 148, 185];
const marker = computed(() => props.reading.level === null ? null : ticks[props.reading.level]);
</script>

<template>
  <section id="room-thermometer" class="room-thermometer" :aria-label="message(locale, 'ui.camp.instrument.temperatureAria')" :data-level="reading.level">
    <header class="thermometer-header">
      <span>{{ message(locale, 'ui.camp.instrument.temperature') }} <span class="thermometer-caption">{{ message(locale, 'ui.camp.instrument.temperatureCaption') }}</span></span>
      <span class="thermometer-caption" aria-hidden="true">TH–01</span>
    </header>
    <output class="thermometer-reading" aria-live="polite">
      <span>{{ reading.label }}</span>
      <span class="thermometer-level"><b>{{ reading.level === null ? '—' : '0' + reading.level }}</b> {{ message(locale, 'ui.camp.instrument.maxLevel') }}</span>
    </output>
    <svg viewBox="0 0 206 50" aria-hidden="true">
      <path class="thermometer-housing" d="M24 10H192L201 19L192 28H24A13 13 0 1 1 24 10Z" />
      <path class="thermometer-channel" d="M23 15H190L194 19L190 23H23Z" />
      <g v-if="marker !== null" class="thermometer-fill">
        <rect x="20" y="15" :width="marker - 20" height="8" />
        <circle cx="15" cy="19" r="7" />
        <path :d="`M${marker - 4} 3h8l-4 5Z`" />
      </g>
      <g v-for="(tick, index) in ticks" :key="tick" class="thermometer-tick" :class="{ 'is-current': index === reading.level }">
        <path :d="`M${tick} 30v6`" />
        <text :x="tick" y="48" text-anchor="middle">0{{ index }}</text>
      </g>
    </svg>
  </section>
</template>

<style scoped>
.room-thermometer {
  --temperature-accent: #9bb6ab;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  padding: 9px 12px 8px;
  border: 1px solid #355743;
  background: linear-gradient(145deg, #102019, #040c08 70%);
}

.room-thermometer[data-level="0"] { --temperature-accent: #8bc8f0; }
.room-thermometer[data-level="1"] { --temperature-accent: #87ddd7; }
.room-thermometer[data-level="2"] { --temperature-accent: #bce8a4; }
.room-thermometer[data-level="3"] { --temperature-accent: #f4cc79; }
.room-thermometer[data-level="4"] { --temperature-accent: #ff9b62; }

.thermometer-header, .thermometer-reading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.thermometer-header {
  padding-bottom: 5px;
  border-bottom: 1px solid #31503f;
  color: #c0d5c3;
  font-size: 12px;
  letter-spacing: 1px;
}

.thermometer-caption, .thermometer-level { color: #91ad99; font-size: 10px; }
.thermometer-reading {
  color: var(--temperature-accent);
  font-size: 24px;
  line-height: 1.25;
  font-weight: 700;
}

.thermometer-level { white-space: nowrap; font-weight: 400; }
.thermometer-level b { color: var(--temperature-accent); font: 700 20px/1 Consolas, monospace; }
.room-thermometer svg { display: block; width: 100%; height: 50px; }
.thermometer-housing { fill: #040e0b; stroke: #547563; }
.thermometer-channel { fill: #203b30; }
.thermometer-fill {
  fill: var(--temperature-accent);
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--temperature-accent) 45%, transparent));
}

.thermometer-tick path { stroke: #60816f; }
.thermometer-tick text { fill: #91ad99; font: 10px Consolas, monospace; }
.thermometer-tick.is-current path { stroke: var(--temperature-accent); stroke-width: 2; }
.thermometer-tick.is-current text { fill: var(--temperature-accent); font-weight: 700; }

@media (forced-colors: active) {
  .thermometer-housing { fill: Canvas; stroke: CanvasText; }
  .thermometer-channel { fill: GrayText; }
  .thermometer-fill { fill: Highlight; filter: none; }
  .thermometer-tick text { fill: CanvasText; }
  .thermometer-tick path { stroke: CanvasText; }
}
</style>
