<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { readLocale } from '@district17/survival-engine/startup';
import StartupScreen from './components/StartupScreen.vue';
import { prepareAssetLoading, preloadGameAssets } from './game/asset-cache';
import type { SurvivalRuntime } from './game/runtime';
import type { SurvivalController } from './survival/controller';
import type { createButtonHelpResolver } from './survival/hints/button-help';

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
    const assets = await prepareAssetLoading(lifetime.signal);
    startup.value = 'artwork';
    const artworkProgress = { files: 0, scene: 0 };
    const updateProgress = (part: keyof typeof artworkProgress, value: number) => {
      artworkProgress[part] = value;
      progress.value = (artworkProgress.files + artworkProgress.scene) / 2;
    };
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
    runtime = game.mountSurvival(bridge, value => updateProgress('scene', value));
    const [, gameplayMusic] = await Promise.all([
      runtime.ready, preloadGameAssets(assets, lifetime.signal, value => updateProgress('files', value)),
    ]);
    if (lifetime.signal.aborted) return;
    runtime.start(gameplayMusic);
    startup.value = 'playing';
    bridge.requestSoundChoice();
    await sessionEnded;
  } catch (error) {
    if (!lifetime.signal.aborted) console.error('Survival startup:', error);
    fail();
  }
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
  <StartupScreen v-if="startup !== 'playing'" :locale="startupLocale" :phase="startup" :progress="progress" />
</template>
