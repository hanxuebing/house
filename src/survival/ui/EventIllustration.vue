<script setup lang="ts">
import { message, type Locale } from '@district17/survival-engine';
import { computed, ref, watch } from 'vue';
import { EVENT_ARTWORKS, type EventIllustrationKind } from './event-illustration';

const props = defineProps<{ kind: EventIllustrationKind; motion: boolean; locale?: Locale }>();
const artwork = computed(() => EVENT_ARTWORKS[props.kind]);
const failed = ref(false);
watch(() => props.kind, () => { failed.value = false; });
const particles = computed(() => Array.from({ length: artwork.value.atmosphere === 'embers' ? 18 : 9 }, (_, index) => {
  const mode = artwork.value.atmosphere;
  const x = mode === 'embers' ? 32 + index * 37 % 48 : mode === 'vapor' ? 42 + index * 7 % 24 : 8 + index * 31 % 84;
  const y = mode === 'embers' ? 65 + index * 7 % 28 : mode === 'vapor' ? 40 + index * 13 % 36 : 18 + index * 19 % 70;
  return {
    glyph: mode === 'embers' ? ['·', ':', '+'][index % 3] : mode === 'drips' ? '¦' : ['·', '.', ':'][index % 3],
    style: {
      left: x + '%', top: y + '%', '--delay': -(index * .73) + 's',
      '--life': (mode === 'embers' ? 2.6 + index % 4 * .4 : 5 + index % 4) + 's',
      '--drift': (index % 5 - 2) * 6 + 'px',
    },
  };
}));
</script>

<template>
  <!-- Separate from the native DOM/save observer; only the current event image loads. -->
  <div v-show="!failed" class="event-illustration" :data-kind="kind" :data-motion="motion" :data-atmosphere="artwork.atmosphere" :style="{ '--scene-image': 'url(' + artwork.src + ')', '--scene-focus': artwork.focus, '--light-x': artwork.light[0] + '%', '--light-y': artwork.light[1] + '%' }" aria-hidden="true">
    <img :key="kind" class="scene-image" :src="artwork.src" alt="" decoding="async" draggable="false" @error="failed = true" />
    <div class="scene-light" :class="{ flame: kind === 'fire' }"></div>
    <div class="scene-atmosphere">
      <span v-for="(particle, index) in particles" :key="kind + '-' + index" class="scene-particle" :style="particle.style">{{ particle.glyph }}</span>
    </div>
    <div v-if="artwork.atmosphere === 'water'" class="scene-water"><i v-for="index in 3" :key="index" class="scene-ripple" :style="{ '--delay': index * -1.4 + 's' }"></i></div>
    <div v-if="artwork.atmosphere === 'signal'" class="signal-sweep"></div>
    <div class="scene-reticle"></div>
    <div class="illustration-label"><span class="record-dot"></span>{{ message(locale ?? 'zh-Hans', 'ui.dialog.event.illustration') }}<span class="illustration-index">{{ message(locale ?? 'zh-Hans', 'ui.dialog.event.illustrationIndex') }}</span></div>
  </div>
</template>

<style scoped>
.event-illustration {
  position: relative;
  box-sizing: border-box;
  height: clamp(100px, 18dvh, 160px);
  overflow: hidden;
  border: 1px solid #58764a;
  border-bottom: 0;
  background: #020a09;
  pointer-events: none;
  isolation: isolate;
}
.scene-image { display: block; width: 100%; height: 100%; object-fit: cover; object-position: var(--scene-focus); }
.scene-light, .scene-atmosphere, .scene-reticle, .scene-water { position: absolute; inset: 0; }
.scene-light {
  background: var(--scene-image) var(--scene-focus) / cover no-repeat;
  filter: brightness(1.6);
  mask-image: radial-gradient(ellipse 26% 55% at var(--light-x) var(--light-y), #000 0%, transparent 75%);
  opacity: .15;
}
.event-illustration::after {
  position: absolute; inset: 0; content: '';
  background: linear-gradient(#010a0855, transparent 24%, transparent 78%, #010a0866), repeating-linear-gradient(transparent 0 3px, #0002 3px 4px);
}
.scene-particle { position: absolute; color: #bcdbcc; opacity: .3; font: 10px/1 monospace; text-shadow: 0 0 3px #acdccc44; }
[data-atmosphere="embers"] .scene-particle { color: #f5ce94; text-shadow: 0 0 4px #f6b75588; font-size: 9px; }
[data-atmosphere="vapor"] .scene-particle { font-size: 14px; opacity: .15; }
[data-atmosphere="drips"] .scene-particle { color: #8ec5c5; font-size: 8px; }
.scene-reticle { inset: 10px; opacity: .3; border: 0 solid #b8d4be; background:
  linear-gradient(currentColor, currentColor) left top / 14px 1px no-repeat,
  linear-gradient(currentColor, currentColor) left top / 1px 8px no-repeat,
  linear-gradient(currentColor, currentColor) right bottom / 14px 1px no-repeat,
  linear-gradient(currentColor, currentColor) right bottom / 1px 8px no-repeat; color: #bdd4bd;
}
.illustration-label { position: absolute; z-index: 1; inset: 10px 20px auto; display: flex; align-items: center; gap: 6px; color: #d2ddc6; font: 9px/1.4 monospace; letter-spacing: 1px; text-shadow: 0 1px 3px #000, 1px 0 3px #000; }
.record-dot { width: 4px; height: 4px; border-radius: 50%; background: #b2cf97; }
.illustration-index { margin-left: auto; color: #aec2ae; font-size: 8px; letter-spacing: .8px; }
.scene-ripple { position: absolute; left: 33%; top: 77%; width: 28%; height: 10%; border: 1px dotted #a4c7b8; border-radius: 50%; opacity: .12; }
.signal-sweep { position: absolute; left: 43%; top: 41%; width: 12%; height: 26%; opacity: .2; background: linear-gradient(90deg, transparent 35%, #b1ffdf33 50%, transparent 65%); }
/* Local light and character particles move; the scene keeps a steady camera. */
[data-motion="true"] .scene-light { animation: scene-lamp 4.7s ease-in-out infinite; }
[data-motion="true"] .flame { animation: scene-fire 1.8s ease-in-out infinite alternate; }
[data-motion="true"] .scene-particle { animation: scene-dust var(--life) ease-in-out var(--delay) infinite; }
[data-motion="true"][data-atmosphere="embers"] .scene-particle { animation-name: scene-ember; }
[data-motion="true"][data-atmosphere="vapor"] .scene-particle { animation-name: scene-vapor; }
[data-motion="true"][data-atmosphere="drips"] .scene-particle { animation-name: scene-drip; }
[data-motion="true"] .scene-ripple { animation: scene-ripple 5s ease-out var(--delay) infinite; }
[data-motion="true"] .signal-sweep { animation: scene-signal 3s linear infinite; }
@keyframes scene-lamp { 0%, 100% { opacity: .12; } 45% { opacity: .4; } 52% { opacity: .23; } 60% { opacity: .34; } }
@keyframes scene-fire { 0% { opacity: .18; } 25% { opacity: .46; } 47% { opacity: .27; } 68% { opacity: .55; } 100% { opacity: .32; } }
@keyframes scene-dust { 0%, 100% { opacity: 0; transform: translate(0, 4px); } 35% { opacity: .45; } 85% { opacity: .1; transform: translate(var(--drift), -10px); } }
@keyframes scene-ember { 0% { opacity: 0; transform: translate(0, 8px); } 18% { opacity: .9; } 100% { opacity: 0; transform: translate(var(--drift), -60px); } }
@keyframes scene-vapor { 0% { opacity: 0; transform: translate(0, 8px) scale(.8); } 30% { opacity: .28; } 100% { opacity: 0; transform: translate(var(--drift), -22px) scale(1.5); } }
@keyframes scene-drip { 0%, 20% { opacity: 0; transform: translateY(-16px); } 35% { opacity: .55; } 85%, 100% { opacity: 0; transform: translateY(24px); } }
@keyframes scene-ripple { 0% { opacity: 0; transform: scale(.3); } 20% { opacity: .25; } 100% { opacity: 0; transform: scale(1.6); } }
@keyframes scene-signal { from { transform: translateX(-25%); opacity: .1; } 50% { opacity: .5; } to { transform: translateX(25%); opacity: .1; } }
@media (max-width: 440px) {
  .event-illustration { height: 110px; }
  .illustration-label { inset-inline: 12px; font-size: 8px; }
  .illustration-index { font-size: 7px; }
}
@media (max-height: 560px) {
  .event-illustration { height: 80px; }
}
@media (prefers-reduced-motion: reduce) {
  .event-illustration[data-motion="true"] * { animation: none; }
}
@media (forced-colors: active) {
  .event-illustration::after, .scene-light, .scene-atmosphere, .scene-water, .signal-sweep { display: none; }
}
</style>
