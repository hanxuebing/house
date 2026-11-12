import { CAMP_ARRIVAL_NOTICE, message, type Locale, type NativeRuntime } from '@district17/survival-engine';
import { storyArchive } from './domain/story';

/** Preserve the established silent/local policy and the adapted optional ending. */
export function installNativePolicy(core: NativeRuntime, doc: Document, requestRestart: () => void, locale: Locale = 'zh-Hans'): () => void {
  const menuEngine = core.Engine as typeof core.Engine & { confirmDelete(): void };
  const nativeConfirmDelete = menuEngine.confirmDelete;
  // Restart is a system confirmation, not a gameplay event hosted by the workspace.
  menuEngine.confirmDelete = requestRestart;
  const audio = core.AudioEngine as unknown as Record<string, unknown>;
  for (const name of Object.keys(audio)) if (typeof audio[name] === 'function') audio[name] = () => undefined;
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Events.Marketing = []; core.Engine.event = () => undefined; core.Engine.isMobile = () => false;
  const nativeNotify = core.Notifications.notify;
  core.Notifications.notify = function (module, text, noQueue, warning) {
    if (String(text).includes(CAMP_ARRIVAL_NOTICE)) return;
    nativeNotify.call(this, module, text, noQueue, warning);
  };
  core.Notifications.clearHidden = () => {
    doc.querySelectorAll('#notifications .notification').forEach((node, index) => { if (index >= 24) node.remove(); });
  };
  const copy = new Map(storyArchive(locale).epilogue.map(scene => [scene.source, scene]));
  const observers = new Set<MutationObserver>();
  const endingButtons = new Map<HTMLButtonElement, () => void>();
  const nativeEnding = core.Space.showExpansionEnding;
  core.Space.showExpansionEnding = function () {
    const before = new Set(doc.querySelectorAll('.outroContainer'));
    const result = nativeEnding.call(this), active: MutationObserver[] = [];
    for (const container of doc.querySelectorAll('.outroContainer')) if (!before.has(container)) {
      const translate = () => {
        for (const node of container.querySelectorAll('.outro')) {
          const original = node.innerHTML;
          const scene = copy.get(original); if (!scene) continue;
          const children: Node[] = [];
          scene.paragraphs.forEach((text, index) => { if (index) children.push(doc.createElement('br')); children.push(doc.createTextNode(text)); });
          node.replaceChildren(...children);
          if (scene.restart && !container.querySelector('#outro-restart')) {
            const button = doc.createElement('button');
            button.id = 'outro-restart'; button.type = 'button'; button.className = 'button';
            button.textContent = message(locale, 'ui.flight.restart.title');
            button.setAttribute('aria-label', message(locale, 'ui.flight.restart.aria'));
            button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-controls', 'restart-dialog');
            const restart = () => { if (button.isConnected) requestRestart(); };
            button.addEventListener('click', restart);
            endingButtons.set(button, restart);
            node.after(button);
          }
        }
      };
      const observer = new (doc.defaultView!.MutationObserver)(translate); observer.observe(container, { childList: true, subtree: true });
      observers.add(observer); active.push(observer); translate();
    }
    return Promise.resolve(result).finally(() => {
      for (const observer of active) { observer.disconnect(); observers.delete(observer); }
      for (const [button, restart] of endingButtons) if (!button.isConnected) {
        button.removeEventListener('click', restart); endingButtons.delete(button);
      }
    });
  };
  return () => {
    menuEngine.confirmDelete = nativeConfirmDelete; core.Space.showExpansionEnding = nativeEnding;
    for (const observer of observers) observer.disconnect(); observers.clear();
    for (const [button, restart] of endingButtons) { button.removeEventListener('click', restart); button.remove(); }
    endingButtons.clear();
  };
}
