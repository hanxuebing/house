<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

const layer = ref<HTMLElement>();
const visible = ref(false);
let motion: MediaQueryList | undefined;
let attempted = false;
let unmounted = false;
let stop: (() => void) | undefined;
const lifetime = new AbortController();

function hide() {
  if (attempted) lifetime.abort();
  stop?.();
  stop = undefined;
  visible.value = false;
}

async function syncMotion() {
  if (!motion?.matches) return hide();
  if (attempted) return;
  attempted = true;
  try {
    // Let the normal home render first. The scene can never delay game entry.
    const { playHomeCrash } = await import('../game/home-crash/scene');
    if (unmounted || !motion.matches) return;
    visible.value = true;
    await nextTick();
    if (unmounted || !motion.matches || !layer.value) return hide();
    const dispose = await playHomeCrash(layer.value, hide, lifetime.signal);
    if (lifetime.signal.aborted) dispose?.();
    else if (dispose) stop = dispose;
    else hide();
  } catch {
    // Both graphics backends or the optional effect bundle may be unavailable.
    hide();
  }
}

onMounted(() => {
  motion = window.matchMedia?.('(prefers-reduced-motion: no-preference)');
  motion?.addEventListener('change', syncMotion);
  window.addEventListener('pagehide', hide);
  void syncMotion();
});
onBeforeUnmount(() => {
  unmounted = true;
  motion?.removeEventListener('change', syncMotion);
  window.removeEventListener('pagehide', hide);
  hide();
});
</script>

<template>
  <div v-if="visible" ref="layer" class="home-crash-layer" aria-hidden="true"></div>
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
