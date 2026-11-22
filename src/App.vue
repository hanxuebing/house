<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { LANGUAGE_STORAGE_KEY, publicationAvailable, readLocale, readSavedGame, SAVE_STORAGE_KEY } from '@district17/survival-engine/startup';
import FirstPlayScreen from './components/FirstPlayScreen.vue';
import StartupScreen from './components/StartupScreen.vue';
import { prepareAssetLoading, preloadGameAssets } from './game/asset-cache';
import { readPlayerProgress, startPlayerReporting } from './game/player-entry';
import type { SurvivalRuntime } from './game/runtime';
import type { SurvivalController } from './survival/controller';
import type { createButtonHelpResolver } from './survival/hints/button-help';
import { readSoundPreference } from './survival/sound-preference';

const FIRST_PLAY_KEY = 'district17-first-play-complete-v1';
const controller = shallowRef<SurvivalController>();
const session = shallowRef<typeof import('./game/session')>();
const resolveButtonHelp = shallowRef<ReturnType<typeof createButtonHelpResolver>>();
const startupLocale = ref(readLocale(window));
const startup = ref<'welcome' | 'starting' | 'waiting' | 'artwork' | 'failed' | 'menu' | 'confirm' | 'playing'>('starting');
const progress = ref<number>();
const hasSave = ref(false);
const firstPlaySound = ref(false);
const lifetime = new AbortController();
let waitNotice: number | undefined;
let runtime: SurvivalRuntime | undefined;
let playerReporting: ReturnType<typeof startPlayerReporting> | undefined;
let gameplayMusic: ArrayBuffer | undefined;
let startFirstPlay!: () => void;
const firstPlayStarted = new Promise<void>(resolve => { startFirstPlay = resolve; });
let releaseSession!: () => void;
const sessionEnded = new Promise<void>(resolve => { releaseSession = resolve; });
const stop = () => {
  if (lifetime.signal.aborted) return;
  window.clearTimeout(waitNotice);
  lifetime.abort();
  gameplayMusic = undefined;
  playerReporting?.stop();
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
const setStartupLocale = (locale: string) => {
  startupLocale.value = locale;
  document.documentElement.lang = locale;
};
const changeFirstPlayLocale = (locale: string) => {
  setStartupLocale(locale);
  try { window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale); }
  catch { /* The selected language still applies to this session. */ }
};
const hasPlayedBefore = () => {
  if (readSavedGame(window)) return true;
  try { return window.localStorage.getItem(FIRST_PLAY_KEY) === 'true'; }
  catch { return false; }
};
const enterGame = (newGame: boolean, sound?: boolean) => {
  const bridge = controller.value;
  if (!runtime || !bridge || lifetime.signal.aborted) return;
  try {
    runtime.start(gameplayMusic, newGame);
    try { window.localStorage.setItem(FIRST_PLAY_KEY, 'true'); }
    catch { /* Existing saves can still identify a returning player. */ }
    gameplayMusic = undefined;
    if (sound !== undefined && bridge.state.sound.promptPending) bridge.setSoundEnabled(sound);
    startup.value = 'playing';
    bridge.requestSoundChoice();
    const native = runtime.getNative();
    if (publicationAvailable && native) {
      playerReporting = startPlayerReporting(newGame, bridge.state.locale, () => readPlayerProgress(native));
    }
  } catch (error) {
    console.error('Survival startup:', error);
    fail();
  }
};
const continueGame = (sound?: boolean) => {
  if (startup.value === 'menu' && hasSave.value) enterGame(false, sound);
};
const requestNewGame = () => {
  if (startup.value !== 'menu') return;
  if (hasSave.value) startup.value = 'confirm';
  else enterGame(true);
};
const confirmNewGame = () => {
  if (startup.value === 'confirm') enterGame(true);
};
const cancelNewGame = () => {
  if (startup.value === 'confirm') startup.value = 'menu';
};
const prepare = async () => {
  if (lifetime.signal.aborted) return;
  window.clearTimeout(waitNotice);
  try {
    setStartupLocale(readLocale(window));
    // Check after acquiring the lock so a waiting tab sees the latest save.
    const firstPlay = !hasPlayedBefore();
    if (firstPlay) {
      firstPlaySound.value = readSoundPreference(window) ?? false;
      startup.value = 'welcome';
      await Promise.race([firstPlayStarted, sessionEnded]);
      if (lifetime.signal.aborted) return;
    }
    startup.value = 'starting';
    const assets = await prepareAssetLoading(lifetime.signal);
    startup.value = 'artwork';
    const artworkProgress = { files: 0, scene: 0 };
    const updateProgress = (part: keyof typeof artworkProgress, value: number) => {
      artworkProgress[part] = value;
      progress.value = (artworkProgress.files + artworkProgress.scene) / 2;
    };
    const game = await import('./game/session');
    if (lifetime.signal.aborted) return;
    const bridge = game.createSurvivalController({ locale: startupLocale.value });
    session.value = game;
    controller.value = bridge;
    resolveButtonHelp.value = game.createButtonHelpResolver(() => ({
      native: runtime?.getNative(),
      ui: bridge.state,
      jquery: (window as Window & { jQuery?: JQueryStatic }).jQuery,
    }));
    await nextTick();
    if (lifetime.signal.aborted) return;
    runtime = game.mountSurvival(bridge, value => updateProgress('scene', value),
      () => playerReporting?.recordExport(), action => playerReporting?.recordAction(action));
    const [, preloadedMusic] = await Promise.all([
      runtime.ready, preloadGameAssets(assets, lifetime.signal, value => updateProgress('files', value)),
    ]);
    if (lifetime.signal.aborted) return;
    gameplayMusic = preloadedMusic;
    const saved = readSavedGame(window);
    // A browser without Web Locks can acquire a save from another tab during loading.
    if (firstPlay && !saved) {
      bridge.setSoundEnabled(firstPlaySound.value);
      enterGame(true);
    } else {
      // The existing restart can leave a prestige-only record for the next run.
      hasSave.value = !!saved && Object.keys(saved).some(key => key !== 'previous');
      startup.value = 'menu';
    }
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
  document.documentElement.lang = startupLocale.value;
  window.addEventListener('pagehide', stop, { once: true });
  window.addEventListener('pageshow', reloadRestoredPage);
  const locks = window.navigator.locks;
  if (!locks) {
    // Preserve startup on browsers or origins without the Web Locks API.
    void prepare();
    return;
  }
  waitNotice = window.setTimeout(() => { startup.value = 'waiting'; }, 200);
  void locks.request(SAVE_STORAGE_KEY, { signal: lifetime.signal }, prepare).catch(fail);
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
  <FirstPlayScreen v-if="startup === 'welcome'" :locale="startupLocale" v-model:sound="firstPlaySound"
    @update:locale="changeFirstPlayLocale" @start="startFirstPlay" />
  <StartupScreen v-else-if="startup !== 'playing'" :locale="startupLocale" :phase="startup" :progress="progress"
    :has-save="hasSave" :choose-sound="hasSave && controller?.state.sound.promptPending"
    @continue-game="continueGame" @new-game="requestNewGame" @confirm-new-game="confirmNewGame" @cancel-new-game="cancelNewGame" />
</template>
