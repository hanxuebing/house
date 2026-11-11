<script setup lang="ts">
import { COMBAT_INTRO_MS, message, type Locale } from '@district17/survival-engine';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { drawEncounterEyes, EYES_HEIGHT, EYES_WIDTH } from '../render/encounter-eyes';

const props = defineProps<{ locale: Locale; motion: boolean }>();
const canvas = ref<HTMLCanvasElement>();
let frame = 0;
let started = 0;

function paint(now: number) {
  const context = canvas.value?.getContext('2d');
  if (!context) return;
  const progress = Math.min(1, (now - started) / COMBAT_INTRO_MS);
  drawEncounterEyes(context, progress, props.motion);
  if (props.motion && progress < 1) frame = requestAnimationFrame(paint);
}

onMounted(() => {
  started = performance.now();
  paint(started);
});
watch(() => props.motion, () => {
  cancelAnimationFrame(frame);
  paint(performance.now());
});
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <div class="encounter-intro" :data-motion="motion" :style="{ '--encounter-duration': `${COMBAT_INTRO_MS}ms` }">
    <canvas ref="canvas" :width="EYES_WIDTH" :height="EYES_HEIGHT" aria-hidden="true"></canvas>
    <p role="status">{{ message(locale, 'ui.map.encounter') }}</p>
  </div>
</template>

<style scoped>
.encounter-intro {
  position: absolute;
  z-index: 10;
  inset: 0;
  display: grid;
  place-items: center;
  overflow: hidden;
  isolation: isolate;
  background: linear-gradient(180deg, #090706bb, #0f0c0888 43%, #090706c9);
}
.encounter-intro canvas {
  display: block;
  width: 96%;
  max-height: 75%;
  object-fit: contain;
  filter: drop-shadow(0 12px 26px #080503d9);
}
.encounter-intro p {
  position: absolute;
  inset: auto 0 8%;
  margin: 0;
  color: #f7d4a2;
  font: 600 23px/1.25 Consolas, 'Microsoft YaHei', monospace;
  letter-spacing: .24em;
  text-align: center;
  text-shadow: 0 2px 9px #120801;
}
.encounter-intro[data-motion="true"]::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: #080705;
  animation: encounter-cut var(--encounter-duration) linear both;
}
@keyframes encounter-cut {
  0%, 86% { opacity: 0; }
  100% { opacity: .95; }
}
@media (max-width: 700px) {
  .encounter-intro p { font-size: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .encounter-intro[data-motion="true"]::after { animation: none; opacity: 0; }
}
</style>
