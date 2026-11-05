import type { NativeRuntime } from '@district17/survival-engine';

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
  const copy = new Map<string, string[]>([
    ['the beacon pulses gently as the ship glides through space.<br>coordinates are locked. nothing to do but wait.', ['信标轻轻闪烁，运输艇离开了笼罩地面的灰。', '旧避难坐标已经锁定，现在只剩等待。']],
    ['the beacon glows a solid blue, and then goes dim. the ship slows.<br>gradually, the vast wanderer homefleet comes into view.<br>massive worldships drift unnaturally through clouds of debris, scarred and dead.', ['信标变为蓝色，又慢慢黯淡。运输艇开始减速。', '核战前留下的轨道避难船队，逐渐出现在舷窗之外。', '庞大的船体静默地漂在残骸之间。它们也没有等到地面的关停指令。']],
    ['the air is running out.', ['舱内的空气一点点耗尽。']], ['the capsule is cold.', ['这只救生舱很冷。']],
  ]);
  const observers = new Set<MutationObserver>();
  const nativeEnding = core.Space.showExpansionEnding;
  core.Space.showExpansionEnding = function () {
    const before = new Set(doc.querySelectorAll('.outroContainer'));
    const result = nativeEnding.call(this), active: MutationObserver[] = [];
    for (const container of doc.querySelectorAll('.outroContainer')) if (!before.has(container)) {
      const translate = () => {
        for (const node of container.querySelectorAll('.outro')) {
          const paragraphs = copy.get(node.innerHTML); if (!paragraphs) continue;
          const children: Node[] = [];
          paragraphs.forEach((text, index) => { if (index) children.push(doc.createElement('br')); children.push(doc.createTextNode(text)); });
          node.replaceChildren(...children);
        }
      };
      const observer = new MutationObserver(translate); observer.observe(container, { childList: true, subtree: true });
      observers.add(observer); active.push(observer); translate();
    }
    return Promise.resolve(result).finally(() => { for (const observer of active) { observer.disconnect(); observers.delete(observer); } });
  };
  return () => { menuEngine.confirmDelete = nativeConfirmDelete; for (const observer of observers) observer.disconnect(); observers.clear(); };
}
