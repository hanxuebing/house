<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { message, readLocale } from '@district17/survival-engine';
import GameShell from './components/GameShell.vue';
import { mountSurvival, type SurvivalRuntime } from './game/runtime';
import { createSurvivalController, type SurvivalController } from './survival/controller';
import ButtonHintLayer from './survival/ui/ButtonHintLayer.vue';
import { createButtonHelpResolver } from './survival/hints/button-help';

const controller = shallowRef<SurvivalController>();
const startupLocale = readLocale(window);
const startup = ref<'starting' | 'waiting' | 'failed'>('starting');
const lifetime = new AbortController();
let waitNotice: number | undefined;
let runtime: SurvivalRuntime | undefined;
let releaseSession!: () => void;
const sessionEnded = new Promise<void>(resolve => { releaseSession = resolve; });
const resolveButtonHelp = createButtonHelpResolver(() => ({
  native: runtime?.getNative(),
  ui: controller.value?.state,
  jquery: (window as Window & { jQuery?: JQueryStatic }).jQuery,
}));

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
  try {
    const bridge = createSurvivalController();
    controller.value = bridge;
    await nextTick();
    if (lifetime.signal.aborted) return;
    runtime = mountSurvival(bridge);
    await runtime.ready;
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
  <template v-if="controller">
    <GameShell :bridge="controller" />
    <ButtonHintLayer :resolve="resolveButtonHelp" :locale="controller.state.locale" />
  </template>
  <main v-else class="startup-message" :role="startup === 'failed' ? 'alert' : 'status'">
    <template v-if="startup === 'waiting'">
      <h1>{{ message(startupLocale, 'ui.startup.waitingTitle') }}</h1>
      <p>{{ message(startupLocale, 'ui.startup.waitingBody') }}</p>
    </template>
    <template v-else-if="startup === 'failed'">
      <h1>{{ message(startupLocale, 'ui.startup.failedTitle') }}</h1>
      <p>{{ message(startupLocale, 'ui.startup.failedBody') }}</p>
    </template>
    <h1 v-else>{{ message(startupLocale, 'ui.startup.starting') }}</h1>
  </main>
</template>

<style scoped>
.startup-message {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(28rem, calc(100% - 2rem));
  padding: 1.5rem;
  border: 1px solid #69885b;
  background: #07150d;
  color: #d3e1c8;
  line-height: 1.6;
}
.startup-message h1 { margin: 0; color: #efc888; font-size: 1.125rem; }
.startup-message p { margin: .65rem 0 0; }
</style>
