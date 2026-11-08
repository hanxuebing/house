import type Phaser from 'phaser';
import { initializeNativeCore, type NativeRuntime } from '@district17/survival-engine';
import { createLifecycle } from './lifecycle';
import { loadNativeVendors } from '../survival/vendors';
import { installNativePolicy } from '../survival/native-policy';
import { createCamp } from '../survival/render/camp-scene';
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
  /** Typed simulation and Phaser instance are constructed; textures load asynchronously. */
  ready: Promise<void>;
  getGame(): Phaser.Game | undefined;
  getNative(): NativeRuntime | undefined;
  dispose(): void;
}

let installed = false;
export function mountSurvival(controller: SurvivalController): SurvivalRuntime {
  if (installed) throw new Error('Reload the document before mounting another simulation.');
  installed = true;
  const lifecycle = createLifecycle();
  controller.requestSoundChoice();
  lifecycle.registerCleanup(installButtonAudio(document, () => controller.state.sound.enabled));
  const cancellation = new AbortController();
  let game: Phaser.Game | undefined;
  let native: NativeRuntime | undefined;
  lifecycle.registerCleanup(() => { cancellation.abort(); game = undefined; native = undefined; });
  lifecycle.registerCleanup(controller.dispose);
  const onPageHide = () => lifecycle.dispose();
  window.addEventListener('pagehide', onPageHide, { once: true });
  lifecycle.registerCleanup(() => window.removeEventListener('pagehide', onPageHide));
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  const ready = (async () => {
    const jquery = await loadNativeVendors(cancellation.signal);
    if (lifecycle.isDisposed()) return;
    const eventHost = document.getElementById('native-event-host') ?? undefined;
    const core = initializeNativeCore({ jquery, window, document, eventHost, onEventEnd: controller.synchronize });
    native = core;
    lifecycle.registerCleanup(core.dispose);
    lifecycle.registerCleanup(installNativePolicy(core, document, () => controller.openDialog('restart')));
    const departure = installDepartureSequence(core, jquery, document, {
      onPhase: phase => controller.setDeparturePhase(phase),
      onSaveFailure: () => {
        controller.state.saveMessage = '自动保存失败，请重试'; controller.state.saveFailed = true;
      },
    });
    lifecycle.registerCleanup(departure.dispose);
    const expeditionSave = installExpeditionSave(core, jquery, document);
    lifecycle.registerCleanup(expeditionSave.dispose);
    const flightSave = installFlightSave(core, jquery, document);
    lifecycle.registerCleanup(flightSave.dispose);
    const eventSave = installEventSave(core, jquery, document);
    lifecycle.registerCleanup(eventSave.dispose);
    core.Engine.init();
    expeditionSave.restore();
    flightSave.restore();
    eventSave.restore();
    departure.synchronize();
    const notifications = document.getElementById('notifications'), logSlot = document.getElementById('scene-log-slot');
    if (notifications && logSlot) logSlot.append(notifications);
    document.querySelectorAll('.menu .menuBtn').forEach(node => { if (node.textContent === core.translate('share.')) node.remove(); });
    const menu = document.querySelector('.menu'), menuSlot = document.getElementById('terminal-menu-slot');
    if (menu && menuSlot) {
      menuSlot.append(menu);
      lifecycle.registerCleanup(() => menu.remove());
    }
    controller.connect(core, jquery);
    lifecycle.registerCleanup(installBackgroundMusic(document,
      () => controller.state.sound.enabled, () => controller.state.musicCue !== 'silent',
      () => controller.state.musicCue === 'departure' ? 'departure' : 'gameplay',
      cue => { if (cue === 'departure') departure.musicEnded(); }));
    lifecycle.registerCleanup(installAutosave(core, document, () => {
      controller.state.saveMessage = '自动保存失败，请重试'; controller.state.saveFailed = true;
    }));
    if (lifecycle.isDisposed()) return;
    lifecycle.registerCleanup(installTerrainScreen(core, jquery, { ui: () => controller.state, onError: controller.reportError }));
    lifecycle.registerCleanup(installFlightScreen(core, jquery, {
      display: () => controller.state.display,
      phase: () => controller.state.departurePhase,
      musicCompleted: departure.musicCompleted,
      onSkip: departure.skipMusic,
      onError: controller.reportError,
    }));
    lifecycle.registerCleanup(installWorkspaceSize(core));
    lifecycle.registerCleanup(installActionFeedback(core, { motion: () => controller.state.display.motion && !controller.state.display.reduced }));
    game = createCamp({ snapshot: controller.snapshot, onSelect: controller.selectResident, onError: controller.reportError });
    const scene = game;
    lifecycle.registerCleanup(() => scene.destroy(true));
  })().catch(error => { lifecycle.dispose(); throw error; });

  return { ready, getGame: () => game, getNative: () => native, dispose: lifecycle.dispose };
}
