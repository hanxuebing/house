<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { readLocale } from '@district17/survival-engine/startup';
import StartupScreen from './components/StartupScreen.vue';
import type { SurvivalRuntime } from './game/runtime';
import type { SurvivalController } from './survival/controller';
import type { createButtonHelpResolver } from './survival/hints/button-help';

const props = defineProps<{ assetCacheReady?: Promise<void> }>();
const controller = shallowRef<SurvivalController>();
const session = shallowRef<typeof import('./game/session')>();
const resolveButtonHelp = shallowRef<ReturnType<typeof createButtonHelpResolver>>();
const startupLocale = readLocale(window);
const startup = ref<'starting' | 'waiting' | 'artwork' | 'failed' | 'playing'>('starting');
const progress = ref<number>();
const lifetime = new AbortController();
let waitNotice: number | undefined;
let runtime: SurvivalRuntime | undefined;
let releaseSession!: () => void;
const sessionEnded = new Promise<void>(resolve => { releaseSession = resolve; });
const enter = () => {
  if (startup.value !== 'artwork') return;
  startup.value = 'playing';
  controller.value?.requestSoundChoice();
};

const stop = () => {
  if (lifetime.signal.aborted) return;
  window.clearTimeout(waitNotice);
  lifetime.abort();
  // The autosave pagehide listener runs in the capture phase. Keep the lock
  // until it has flushed the save and the old simulation has been disposed.
  try { runtime?.dispose(); }
  finally { releaseSession(); }
};
const fail = () => {
  if (lifetime.signal.aborted) return;
  stop();
  controller.value = undefined;
  startup.value = 'failed';
};
const play = async () => {
  if (lifetime.signal.aborted) return;
  window.clearTimeout(waitNotice);
  startup.value = 'starting';
  try {
    await props.assetCacheReady;
    if (lifetime.signal.aborted) return;
    const game = await import('./game/session');
    if (lifetime.signal.aborted) return;
    const bridge = game.createSurvivalController();
    session.value = game;
    controller.value = bridge;
    resolveButtonHelp.value = game.createButtonHelpResolver(() => ({
      native: runtime?.getNative(),
      ui: bridge.state,
      jquery: (window as Window & { jQuery?: JQueryStatic }).jQuery,
    }));
    await nextTick();
    if (lifetime.signal.aborted) return;
    runtime = game.mountSurvival(bridge, value => { progress.value = value; });
    await runtime.ready;
    if (lifetime.signal.aborted) return;
    startup.value = 'artwork';
    await Promise.race([runtime.artworkReady, sessionEnded]);
    if (!lifetime.signal.aborted) enter();
    await sessionEnded;
  } catch { fail(); }
};
const reloadRestoredPage = (event: PageTransitionEvent) => {
  if (event.persisted) window.location.reload();
};

onMounted(() => {
  document.documentElement.lang = startupLocale;
  window.addEventListener('pagehide', stop, { once: true });
  window.addEventListener('pageshow', reloadRestoredPage);
  const locks = window.navigator.locks;
  if (!locks) {
    // Preserve startup on browsers or origins without the Web Locks API.
    void play();
    return;
  }
  waitNotice = window.setTimeout(() => { startup.value = 'waiting'; }, 200);
  void locks.request('district17-survival-state-v1', { signal: lifetime.signal }, play).catch(fail);
});
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', stop);
  window.removeEventListener('pageshow', reloadRestoredPage);
  stop();
});
</script>

<template>
  <div v-if="session && controller" :inert="startup !== 'playing'">
    <component :is="session.GameShell" :bridge="controller" :starting="startup !== 'playing'" />
    <component :is="session.ButtonHintLayer" v-if="startup === 'playing' && resolveButtonHelp" :resolve="resolveButtonHelp" :locale="controller.state.locale" />
  </div>
  <StartupScreen v-if="startup !== 'playing'" :locale="startupLocale" :phase="startup" :progress="progress" @enter="enter" />
</template>
