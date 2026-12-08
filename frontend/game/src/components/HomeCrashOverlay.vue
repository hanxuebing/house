<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { PreparedHomeCrash } from '../game/home-crash/scene';

const props = defineProps<{ modelBytes?: ArrayBuffer; preparing: boolean }>();
const emit = defineEmits<{ settled: [] }>();
const layer = ref<HTMLElement>();
const lifetime = new AbortController();
let motion: MediaQueryList | undefined;
let attempted = false;
let settled = false;
let scene: PreparedHomeCrash | undefined;
let deadline: number | undefined;

function finish() {
  window.clearTimeout(deadline);
  if (settled) return;
  settled = true;
  emit('settled');
}
function stop() {
  if (attempted) lifetime.abort();
  scene?.dispose();
  scene = undefined;
  finish(); // No motion, timeout or unavailable GPU: the ordinary menu is still usable.
}
async function syncMotion() {
  if (!motion?.matches || !layer.value) return stop();
  if (attempted) return;
  attempted = true;
  deadline = window.setTimeout(stop, 15_000);
  try {
    const { prepareHomeCrash } = await import('../game/home-crash/scene');
    if (lifetime.signal.aborted) return;
    const prepared = await prepareHomeCrash(layer.value, stop, lifetime.signal, props.modelBytes);
    if (lifetime.signal.aborted) { prepared?.dispose(); return; }
    scene = prepared;
    if (!props.preparing) scene?.play(); // Motion may have been enabled after a static startup.
  } catch { stop(); }
  finally { finish(); }
}
watch(() => props.preparing, preparing => { if (!preparing) scene?.play(); }, { flush: 'post' });
onMounted(() => {
  motion = window.matchMedia?.('(prefers-reduced-motion: no-preference)');
  motion?.addEventListener('change', syncMotion);
  window.addEventListener('pagehide', stop);
  void syncMotion();
});
onBeforeUnmount(() => {
  motion?.removeEventListener('change', syncMotion);
  window.removeEventListener('pagehide', stop);
  stop();
});
</script>

<template>
  <div ref="layer" class="home-crash-layer" aria-hidden="true"></div>
</template>

<style scoped>
.home-crash-layer,
.home-crash-layer :deep(.home-crash-canvas) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .home-crash-layer { display: none; }
}
</style>
