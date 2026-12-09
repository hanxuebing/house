<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { LANGUAGE_STORAGE_KEY, publicationAvailable, readLocale, readSavedGame, SAVE_STORAGE_KEY, term } from '@district17/survival-engine/startup';
import GameHome from './components/GameHome.vue';
import StartupScreen from './components/StartupScreen.vue';
import { prepareAssetLoading, preloadGameAssets } from './game/asset-cache';
import { preloadUiFonts } from './game/ui-fonts';
import { installViewportZoomGuard } from './game/viewport-guard';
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
const startup = ref<'starting' | 'waiting' | 'artwork' | 'graphics' | 'failed' | 'menu' | 'confirm' | 'playing'>('starting');
const progress = ref<number>();
const hasSave = ref(false);
const homeSound = ref(false);
const lifetime = new AbortController();
let waitNotice: number | undefined;
let runtime: SurvivalRuntime | undefined;
let playerReporting: ReturnType<typeof startPlayerReporting> | undefined;
let releaseZoomGuard: (() => void) | undefined;
let gameplayMusic: ArrayBuffer | undefined;
const homeModel = shallowRef<ArrayBuffer>();
let releaseSession!: () => void;
const sessionEnded = new Promise<void>(resolve => { releaseSession = resolve; });
const stop = () => {
  if (lifetime.signal.aborted) return;
  window.clearTimeout(waitNotice);
  lifetime.abort();
  gameplayMusic = undefined;
  homeModel.value = undefined;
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
  document.title = term('game.title', 'zh-Hans');
};
const changeHomeLocale = (locale: string) => {
  controller.value?.setStartupLocale(locale);
  setStartupLocale(locale);
  try { window.localStorage.setItem(LANGUAGE_STORAGE_KEY, locale); }
  catch { /* The selected language still applies to this session. */ }
};
const changeHomeSound = (enabled: boolean) => {
  homeSound.value = enabled;
  controller.value?.setSoundEnabled(enabled);
};
const enterGame = (newGame: boolean) => {
  const bridge = controller.value;
  if (!runtime || !bridge || lifetime.signal.aborted) return;
  try {
    if (bridge.state.sound.promptPending || bridge.state.sound.enabled !== homeSound.value) {
      bridge.setSoundEnabled(homeSound.value);
    }
    runtime.start(gameplayMusic, newGame);
    try { window.localStorage.setItem(FIRST_PLAY_KEY, 'true'); }
    catch { /* Existing saves can still identify a returning player. */ }
    gameplayMusic = undefined;
    homeModel.value = undefined;
    startup.value = 'playing';
    const native = runtime.getNative();
    if (publicationAvailable && native) {
      playerReporting = startPlayerReporting(newGame, bridge.state.locale, () => readPlayerProgress(native));
    }
  } catch (error) {
    console.error('Survival startup:', error);
    fail();
  }
};
const continueGame = () => {
  if (startup.value === 'menu' && hasSave.value) enterGame(false);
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
const finishLoading = () => {
  if (lifetime.signal.aborted || startup.value !== 'graphics') return;
  // The mounted scene now owns its resources (or has selected the static home).
  homeModel.value = undefined;
  progress.value = 1;
  // Read after loading so a waiting tab (or a browser without Web Locks) sees the latest save.
  // The existing restart can leave a prestige-only record for the next run.
  const saved = readSavedGame(window);
  hasSave.value = !!saved && Object.keys(saved).some(key => key !== 'previous');
  homeSound.value = readSoundPreference(window) ?? hasSave.value;
  startup.value = 'menu';
};
const prepare = async () => {
  if (lifetime.signal.aborted) return;
  window.clearTimeout(waitNotice);
  try {
    setStartupLocale(readLocale(window));
    startup.value = 'starting';
    const assets = await prepareAssetLoading(lifetime.signal);
    startup.value = 'artwork';
    const artworkProgress = { files: 0, scene: 0, fonts: 0 };
    const updateProgress = (part: keyof typeof artworkProgress, value: number) => {
      artworkProgress[part] = value;
      progress.value = 0.4 * artworkProgress.files + 0.45 * artworkProgress.scene + 0.05 * artworkProgress.fonts;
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
    const [, media] = await Promise.all([
      runtime.ready,
      preloadGameAssets(assets, lifetime.signal, value => updateProgress('files', value)),
      preloadUiFonts(document.fonts, lifetime.signal, value => updateProgress('fonts', value)),
    ]);
    if (lifetime.signal.aborted) return;
    gameplayMusic = media.gameplayMusic;
    homeModel.value = media.helicopter;
    progress.value = 0.9;
    startup.value = 'graphics';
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
  setStartupLocale(startupLocale.value);
  releaseZoomGuard = installViewportZoomGuard(document);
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
  releaseZoomGuard?.();
  releaseZoomGuard = undefined;
  window.removeEventListener('pagehide', stop);
  window.removeEventListener('pageshow', reloadRestoredPage);
  stop();
});
</script>

<template>
  <div
    v-if="session && controller"
    :inert="startup !== 'playing'"
    :style="startup === 'graphics' || startup === 'menu' || startup === 'confirm' ? { visibility: 'hidden' } : undefined"
  >
    <component :is="session.GameShell" :bridge="controller" :starting="startup !== 'playing'" />
    <component :is="session.ButtonHintLayer" v-if="startup === 'playing' && resolveButtonHelp" :resolve="resolveButtonHelp" :locale="controller.state.locale" />
  </div>
  <GameHome v-if="startup === 'graphics' || startup === 'menu' || startup === 'confirm'"
    :preparing="startup === 'graphics'" @graphics-settled="finishLoading" :locale="startupLocale" :sound="homeSound" :home-model="homeModel"
    :has-save="hasSave" :confirming="startup === 'confirm'" @update:locale="changeHomeLocale" @update:sound="changeHomeSound"
    @continue-game="continueGame" @new-game="requestNewGame" @confirm-new-game="confirmNewGame" @cancel-new-game="cancelNewGame" />
  <StartupScreen v-if="startup !== 'menu' && startup !== 'confirm' && startup !== 'playing'" :locale="startupLocale" :phase="startup" :progress="progress" />
</template>
