import type Phaser from 'phaser';
import { nextTick } from 'vue';
import { initializeNativeCore, message, type NativeRuntime } from '@district17/survival-engine';
import { createLifecycle } from './lifecycle';
import { loadNativeVendors } from '../survival/vendors';
import { installNativePolicy } from '../survival/native-policy';
import { installTerrainScreen } from '../survival/terrain-runtime';
import { installFlightScreen } from '../survival/flight-runtime';
import { installWorkspaceSize } from '../survival/workspace-size';
import { installActionFeedback } from '../survival/action-feedback';
import { installButtonAudio } from '../survival/button-audio';
import { installBackgroundMusic } from '../survival/background-music';
import { installDepartureSequence } from '../survival/departure-sequence';
import { installExpeditionSave } from '../survival/expedition-save';
import { installEventSave } from '../survival/event-save';
import { installFlightSave } from '../survival/flight-save';
import { installAutosave } from '../survival/autosave';
import type { SurvivalController } from '../survival/controller';

export interface SurvivalRuntime {
  ready: Promise<void>;
  artworkReady: Promise<void>;
  getGame(): Phaser.Game | undefined;
  getNative(): NativeRuntime | undefined;
  dispose(): void;
}

let installed = false;
export function mountSurvival(controller: SurvivalController, onArtworkProgress?: (progress: number) => void): SurvivalRuntime {
  if (installed) throw new Error('Reload the document before mounting another simulation.');
  installed = true;
  const lifecycle = createLifecycle();
  lifecycle.registerCleanup(installButtonAudio(document, () => controller.state.sound.enabled));
  const cancellation = new AbortController();
  let game: Phaser.Game | undefined;
  let native: NativeRuntime | undefined;
  lifecycle.registerCleanup(() => { cancellation.abort(); game = undefined; native = undefined; });
  lifecycle.registerCleanup(controller.dispose);
  let resolveCamp!: () => void;
  const campReady = new Promise<void>(resolve => { resolveCamp = resolve; });
  lifecycle.registerCleanup(resolveCamp);
  void import('../survival/render/camp-scene').then(({ createCamp }) => {
    if (lifecycle.isDisposed()) return;
    game = createCamp({
      snapshot: controller.snapshot, locale: controller.state.locale,
      onSelect: controller.selectResident, onError: controller.reportError,
      onProgress: onArtworkProgress, onFirstFrame: resolveCamp,
      onBuilderAnchor: controller.setLinCenAnchor,
      onWorldBackdrop: controller.setRenderedWorldBackdrop,
    });
    const scene = game;
    lifecycle.registerCleanup(() => scene.destroy(true));
  }).catch(error => {
    controller.reportError(error);
    resolveCamp();
  });

  const broadcast = new Image();
  broadcast.src = '/survival/assets/emergency-broadcast-v2/anchor-broadcast-atlas.png';
  const broadcastReady = broadcast.decode().catch(() => {});

  const ready = (async () => {
    const jquery = await loadNativeVendors(cancellation.signal);
    if (lifecycle.isDisposed()) return;
    const eventHost = document.getElementById('native-event-host') ?? undefined;
    const locale = controller.state.locale;
    document.documentElement.lang = locale;
    const core = initializeNativeCore({
      jquery, window, document, eventHost, locale,
      onEventEnd: controller.synchronize,
      onCombatIntroChange: controller.synchronize,
    });
    native = core;
    lifecycle.registerCleanup(core.dispose);
    lifecycle.registerCleanup(installNativePolicy(core, document, () => controller.openDialog('restart'), locale,
      () => controller.state.display.motion && !controller.state.display.reduced));
    const departure = installDepartureSequence(core, jquery, document, {
      onPhase: phase => controller.setDeparturePhase(phase),
      onSaveFailure: () => {
        controller.state.saveMessage = message(locale, 'ui.menu.autosaveFailed'); controller.state.saveFailed = true;
      },
    });
    lifecycle.registerCleanup(departure.dispose);
    const expeditionSave = installExpeditionSave(core, jquery, document);
    lifecycle.registerCleanup(expeditionSave.dispose);
    const flightSave = installFlightSave(core, jquery, document);
    lifecycle.registerCleanup(flightSave.dispose);
    const eventSave = installEventSave(core, jquery, document, controller.reportCasualties);
    lifecycle.registerCleanup(eventSave.dispose);
    core.Engine.init();
    expeditionSave.restore();
    flightSave.restore();
    eventSave.restore();
    departure.synchronize();
    const notifications = document.getElementById('notifications'), logSlot = document.getElementById('scene-log-slot');
    if (notifications && logSlot) logSlot.append(notifications);
    document.querySelector('.menu [data-menu-action="share"]')?.remove();
    const menu = document.querySelector('.menu'), menuSlot = document.getElementById('terminal-menu-slot');
    if (menu && menuSlot) {
      menuSlot.append(menu);
      lifecycle.registerCleanup(() => menu.remove());
    }
    controller.connect(core, jquery);
    lifecycle.registerCleanup(installBackgroundMusic(document,
      () => controller.state.sound.enabled, () => controller.state.musicCue !== 'silent',
      () => {
        const { musicCue, dialog, eventActive } = controller.state;
        if (musicCue === 'departure') return 'departure';
        return musicCue === 'gameplay' && dialog === 'linCen' && !eventActive ? 'linCen' : 'gameplay';
      },
      cue => { if (cue === 'departure') departure.musicEnded(); }));
    lifecycle.registerCleanup(installAutosave(core, document, () => {
      controller.state.saveMessage = message(locale, 'ui.menu.autosaveFailed'); controller.state.saveFailed = true;
    }));
    lifecycle.registerCleanup(installTerrainScreen(core, jquery, { ui: () => controller.state, onError: controller.reportError }));
    lifecycle.registerCleanup(installFlightScreen(core, jquery, {
      locale,
      display: () => controller.state.display,
      phase: () => controller.state.departurePhase,
      musicCompleted: departure.musicCompleted,
      onSkip: departure.skipMusic,
      onError: controller.reportError,
    }));
    lifecycle.registerCleanup(installWorkspaceSize(core));
    lifecycle.registerCleanup(installActionFeedback(core, { locale, motion: () => controller.state.display.motion && !controller.state.display.reduced }));
  })().catch(error => { lifecycle.dispose(); throw error; });

  const artworkReady = (async () => {
    await ready;
    if (!native || lifecycle.isDisposed()) return;
    const event = native.Events.activeEvent();
    const scene = native.Events.activeScene;
    const inFlight = native.Engine.activeModule === native.Space && !native.Space.done;
    // Restored combat and flight already have live timers. Give the player control immediately.
    if (inFlight || (event && scene && event.scenes[scene]?.combat)) return;
    await nextTick();
    const eventImage = document.querySelector<HTMLImageElement>('#native-event-dialog .scene-image');
    await Promise.all([campReady, broadcastReady, eventImage?.decode().catch(() => {})]);
  })().catch(() => { /* A failed core is already reported through ready. */ });
  return { ready, artworkReady, getGame: () => game, getNative: () => native, dispose: lifecycle.dispose };
}
