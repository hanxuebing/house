import { CAMP_ARRIVAL_NOTICE, message, type Locale, type NativeRuntime } from '@district17/survival-engine';
import { storyArchive } from './domain/story';
import { hasLinCenEnding, LIN_CEN_ART } from './domain/lin-cen';
import { installEpilogueRecord } from './epilogue-record';

/** Preserve the established silent/local policy and the adapted optional ending. */
export function installNativePolicy(core: NativeRuntime, doc: Document, requestRestart: () => void,
  locale: Locale = 'zh-Hans', motion = () => true): () => void {
  const menuEngine = core.Engine as typeof core.Engine & { confirmDelete(): void };
  const nativeConfirmDelete = menuEngine.confirmDelete;
  // Restart is a system confirmation, not a gameplay event hosted by the workspace.
  menuEngine.confirmDelete = requestRestart;
  const audio = core.AudioEngine as unknown as Record<string, unknown>;
  for (const name of Object.keys(audio)) if (typeof audio[name] === 'function') audio[name] = () => undefined;
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Events.Marketing = []; core.Engine.event = () => undefined; core.Engine.isMobile = () => false;
  const nativeNotify = core.Notifications.notify;
  core.Notifications.notify = function (module, text, noQueue, warning, highlightQuantities) {
    if (String(text).includes(CAMP_ARRIVAL_NOTICE)) return;
    nativeNotify.call(this, module, text, noQueue, warning, highlightQuantities);
  };
  core.Notifications.clearHidden = () => {
    doc.querySelectorAll('#notifications .notification').forEach((node, index) => { if (index >= 24) node.remove(); });
  };
  const epilogue = storyArchive(locale).epilogue;
  const copy = new Map<string, typeof epilogue[number]>(epilogue.map(scene => [scene.source, scene]));
  const observers = new Set<MutationObserver>();
  const endingButtons = new Map<HTMLButtonElement, () => void>();
  const nativeEnding = core.Space.showExpansionEnding;
  core.Space.showExpansionEnding = function () {
    const showComic = hasLinCenEnding(core.State);
    const before = new Set(doc.querySelectorAll('.outroContainer'));
    const result = nativeEnding.call(this), active: MutationObserver[] = [];
    for (const container of doc.querySelectorAll('.outroContainer')) if (!before.has(container)) {
      container.classList.add('orbital-epilogue');
      const translate = () => {
        for (const node of container.querySelectorAll('.outro:not(.orbital-epilogue-scene)')) {
          const scene = copy.get(node.innerHTML); if (!scene) continue;
          node.classList.add('orbital-epilogue-scene');
          const panels: Array<{ art: string; src: string; alt: string; paragraphs: string[] }> = scene.panels.map(panel => ({
            ...panel, src: `/survival/assets/orbital-epilogue/${panel.file}.webp`,
          }));
          if (scene.restart && showComic) panels.push({
            art: 'radio-reply', src: LIN_CEN_ART + 'radio-reply.webp',
            alt: message(locale, 'linCen.ending.alt'),
            paragraphs: [
              message(locale, 'linCen.ending.call'), message(locale, 'linCen.ending.reply'), message(locale, 'linCen.ending.lamp'),
            ],
          });
          node.replaceChildren(...panels.map(panel => {
            const frame = doc.createElement('div');
            frame.className = 'orbital-epilogue-panel';
            if (showComic) {
              frame.dataset.art = panel.art;
              const image = doc.createElement('img');
              image.className = 'orbital-epilogue-art';
              image.alt = panel.alt;
              image.decoding = 'async';
              image.loading = 'lazy';
              image.addEventListener('error', () => image.remove(), { once: true });
              image.src = panel.src;
              frame.append(image);
            }
            const captions = doc.createElement('div');
            captions.className = 'orbital-epilogue-captions';
            for (const text of panel.paragraphs) {
              const paragraph = doc.createElement('p');
              paragraph.textContent = text;
              captions.append(paragraph);
            }
            frame.append(captions);
            return frame;
          }));
          if (scene.restart && !container.querySelector('#outro-restart')) {
            const button = doc.createElement('button');
            button.id = 'outro-restart'; button.type = 'button'; button.className = 'button';
            button.textContent = message(locale, 'ui.flight.restart.title');
            button.setAttribute('aria-label', message(locale, 'ui.flight.restart.aria'));
            button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-controls', 'restart-dialog');
            const restart = () => { if (button.isConnected) requestRestart(); };
            button.addEventListener('click', restart);
            node.after(button);
            const disposeRecord = installEpilogueRecord(node.lastElementChild ?? node, button, locale, motion);
            endingButtons.set(button, () => {
              button.removeEventListener('click', restart);
              disposeRecord();
            });
          }
        }
      };
      const observer = new (doc.defaultView!.MutationObserver)(translate); observer.observe(container, { childList: true, subtree: true });
      observers.add(observer); active.push(observer); translate();
    }
    return Promise.resolve(result).finally(() => {
      for (const observer of active) { observer.disconnect(); observers.delete(observer); }
      for (const [button, dispose] of endingButtons) if (!button.isConnected) {
        dispose(); endingButtons.delete(button);
      }
    });
  };
  return () => {
    menuEngine.confirmDelete = nativeConfirmDelete; core.Space.showExpansionEnding = nativeEnding;
    for (const observer of observers) observer.disconnect(); observers.clear();
    for (const [button, dispose] of endingButtons) { dispose(); button.remove(); }
    endingButtons.clear();
  };
}
