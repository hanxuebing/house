<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message, type Locale } from '@district17/survival-engine';
import { createBroadcastSequence } from './broadcast-sequence';

const props = withDefaults(defineProps<{ status: string; attention?: boolean; motion: boolean; locale?: Locale }>(), { locale: 'zh-Hans' });
const position = ref('0% 0%');
let sequence = createBroadcastSequence();
let timer: number | undefined;
let mounted = false;
let reducedMotion: MediaQueryList | undefined;

const canPlay = () => mounted && props.motion && !reducedMotion?.matches && document.visibilityState !== 'hidden';
const advance = () => {
  if (!canPlay()) return;
  const frame = sequence.next();
  position.value = `${frame.column / 7 * 100}% ${frame.row / 4 * 100}%`;
  timer = window.setTimeout(advance, frame.durationMs);
};
const syncPlayback = () => {
  if (timer !== undefined) window.clearTimeout(timer);
  timer = undefined;
  position.value = '0% 0%';
  if (canPlay()) {
    // Resume from neutral, without replaying frames missed in a hidden tab.
    sequence = createBroadcastSequence();
    advance();
  }
};
watch(() => props.motion, syncPlayback);
onMounted(() => {
  mounted = true;
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion.addEventListener('change', syncPlayback);
  document.addEventListener('visibilitychange', syncPlayback);
  syncPlayback();
});
onBeforeUnmount(() => {
  mounted = false;
  if (timer !== undefined) window.clearTimeout(timer);
  reducedMotion?.removeEventListener('change', syncPlayback);
  document.removeEventListener('visibilitychange', syncPlayback);
});
</script>

<template>
  <section class="emergency-broadcast" :aria-label="message(locale, 'story.broadcast.label')" :data-motion="motion">
    <div class="broadcast-screen" aria-hidden="true">
      <div class="broadcast-presenter" :style="{ backgroundPosition: position }" />
      <span class="broadcast-live">{{ message(locale, 'story.broadcast.live') }}</span>
    </div>
    <div class="broadcast-copy">
      <div class="broadcast-heading" aria-hidden="true">
        <span class="broadcast-label"><i />{{ message(locale, 'story.broadcast.label') }}</span>
        <span class="broadcast-signal"><i /><i /><i /><i /><i /></span>
        <span class="broadcast-channel">{{ message(locale, 'story.broadcast.channel') }}</span>
      </div>
      <p id="port-status" class="port-status" role="status" aria-live="polite" aria-atomic="true" :data-attention="attention" :title="status">{{ status }}</p>
    </div>
  </section>
</template>

<style scoped>
.emergency-broadcast {
  display: grid;
  grid-template-columns: 70px minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
  min-height: 64px;
  padding-right: 12px;
  border: 1px solid #3e5f3b;
  background: linear-gradient(100deg, #14231980, #061009);
  box-shadow: inset 0 0 14px #0004;
}
.broadcast-screen {
  position: relative;
  overflow: hidden;
  border-right: 1px solid #3e5f3b;
  background: radial-gradient(ellipse at center, #203b2577, #020905 80%);
}
.broadcast-presenter {
  position: absolute;
  bottom: 0;
  left: 3px;
  width: 64px;
  height: 64px;
  background-image: url('/survival/assets/emergency-broadcast-v2/anchor-broadcast-atlas.png');
  background-position: 0 0;
  background-size: 800% 500%;
  background-repeat: no-repeat;
  image-rendering: pixelated;
}
.broadcast-screen::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(0deg, #01080344 0 1px, transparent 1px 3px);
  box-shadow: inset 0 0 7px #010703;
}
.broadcast-live {
  position: absolute;
  z-index: 1;
  left: 3px;
  bottom: 2px;
  padding: 1px 3px;
  color: #d6c391;
  background: #08130ce8;
  font: 8px/1.2 Consolas, 'Microsoft YaHei', monospace;
  letter-spacing: 1px;
}
.broadcast-copy { display: flex; flex-direction: column; justify-content: center; gap: 3px; min-width: 0; padding-block: 2px; }
.broadcast-heading { display: flex; align-items: center; gap: 10px; height: 12px; }
.broadcast-label { display: flex; align-items: center; gap: 6px; color: #dfbe83; font-size: 10px; line-height: 12px; letter-spacing: 2px; white-space: nowrap; }
.broadcast-label > i { width: 4px; height: 4px; background: #d5bd83; box-shadow: 0 0 5px #d5bd8344; }
.broadcast-channel { margin-left: auto; color: #7d9877; font-size: 8px; letter-spacing: 1px; white-space: nowrap; }
.broadcast-signal { display: flex; align-items: center; gap: 2px; height: 10px; color: #98b88b; }
.broadcast-signal > i { width: 2px; height: 4px; background: currentColor; animation: broadcast-signal 700ms ease-in-out infinite alternate; }
.broadcast-signal > i:nth-child(2) { height: 8px; animation-delay: -300ms; }
.broadcast-signal > i:nth-child(3) { height: 10px; animation-delay: -500ms; }
.broadcast-signal > i:nth-child(4) { height: 7px; animation-delay: -100ms; }
.broadcast-signal > i:nth-child(5) { height: 4px; animation-delay: -400ms; }
.broadcast-copy .port-status {
  overflow-wrap: anywhere;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: #c2d2b6;
  font: 11px/15px Consolas, 'Microsoft YaHei', monospace;
  letter-spacing: .3px;
  text-shadow: none;
}
.broadcast-copy .port-status[data-attention="true"] { color: var(--attention-color); }
@keyframes broadcast-signal { from { transform: scaleY(.4); opacity: .5; } to { transform: scaleY(1); opacity: 1; } }
.emergency-broadcast[data-motion="false"] :is(.broadcast-presenter, .broadcast-signal > i) { animation: none; }
.emergency-broadcast[data-motion="false"] .broadcast-presenter { background-position: 0 0 !important; }
@media (prefers-reduced-motion: reduce) {
  .broadcast-presenter, .broadcast-signal > i { animation: none; }
  .broadcast-presenter { background-position: 0 0 !important; }
}
</style>
