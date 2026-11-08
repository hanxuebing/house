import type { NativeRuntime } from '@district17/survival-engine';
import { STORY_EPILOGUE } from './domain/story';

/** Preserve the established silent/local policy and the adapted optional ending. */
export function installNativePolicy(core: NativeRuntime, doc: Document, requestRestart: () => void): () => void {
  const menuEngine = core.Engine as typeof core.Engine & { confirmDelete(): void };
  const nativeConfirmDelete = menuEngine.confirmDelete;
  // Restart is a system confirmation, not a gameplay event hosted by the workspace.
  menuEngine.confirmDelete = requestRestart;
  const audio = core.AudioEngine as unknown as Record<string, unknown>;
  for (const name of Object.keys(audio)) if (typeof audio[name] === 'function') audio[name] = () => undefined;
  core.AudioEngine.isAudioContextRunning = () => true;
  core.Events.Marketing = []; core.Engine.event = () => undefined; core.Engine.isMobile = () => false;
  const nativeNotify = core.Notifications.notify;
  core.Notifications.notify = function (module, text, noQueue) {
    if (String(text).includes('__EMBER_ARRIVAL__')) return;
    nativeNotify.call(this, module, text, noQueue);
  };
  core.Notifications.clearHidden = () => {
    doc.querySelectorAll('#notifications .notification').forEach((node, index) => { if (index >= 24) node.remove(); });
  };
  const copy = new Map<string, readonly string[]>(STORY_EPILOGUE.map(scene => [scene.source, scene.paragraphs]));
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
          const paragraphs = copy.get(original); if (!paragraphs) continue;
          const children: Node[] = [];
          paragraphs.forEach((text, index) => { if (index) children.push(doc.createElement('br')); children.push(doc.createTextNode(text)); });
          node.replaceChildren(...children);
          if (original === 'the capsule is cold.' && !container.querySelector('#outro-restart')) {
            const button = doc.createElement('button');
            button.id = 'outro-restart'; button.type = 'button'; button.className = 'button';
            button.textContent = '重燃炉火';
            button.setAttribute('aria-label', '重燃炉火，重新开始游戏');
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
