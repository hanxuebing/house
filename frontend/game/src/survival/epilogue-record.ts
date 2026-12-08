import { nextTick } from 'vue';
import { message, term, type Locale } from '@district17/survival-engine';

const READING_TIME_MS = 60_000;
const NOTICE_DURATION_MS = 5_000;

export function installEpilogueRecord(scene: Element, restart: HTMLButtonElement, locale: Locale, motion: () => boolean): () => void {
  const doc = scene.ownerDocument;
  const view = doc.defaultView!;
  let inView = false;
  let shown = false;
  let disposed = false;
  let readingTimer: number | undefined;
  let clearNotice = () => {};

  const stopReading = () => {
    view.clearTimeout(readingTimer);
    readingTimer = undefined;
  };
  const show = () => {
    const ending = restart.parentElement;
    if (disposed || !ending?.isConnected || doc.hidden) return;
    shown = true;
    clearNotice();

    const notice = doc.createElement('div');
    notice.className = 'epilogue-record';
    notice.setAttribute('role', 'status');
    if (typeof notice.showPopover === 'function') notice.setAttribute('popover', 'manual');

    const name = term('system.lemarchand', locale);
    const [before, after] = message(locale, 'ui.flight.ending.recorded').split(name);
    const sender = doc.createElement('em');
    sender.textContent = name;
    const dots = doc.createElement('span');
    dots.className = 'sequential-dots';
    dots.dataset.motion = String(motion());
    dots.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) {
      const dot = doc.createElement('span');
      dot.textContent = '.';
      dots.append(dot);
    }
    notice.append(before, sender, after, dots);

    const dialog = doc.querySelector<HTMLDialogElement>('#restart-dialog[open]');
    const mount = (parent: Element) => {
      parent.append(notice);
      notice.showPopover?.();
    };
    const returnToEnding = () => {
      if (ending.isConnected) mount(ending);
    };
    mount(dialog ?? ending);
    dialog?.addEventListener('close', returnToEnding, { once: true });
    const timer = view.setTimeout(() => clearNotice(), NOTICE_DURATION_MS);
    clearNotice = () => {
      view.clearTimeout(timer);
      dialog?.removeEventListener('close', returnToEnding);
      notice.remove();
      clearNotice = () => {};
    };
  };
  const updateReading = () => {
    if (!inView || doc.hidden) { stopReading(); return; }
    if (shown || readingTimer !== undefined) return;
    readingTimer = view.setTimeout(() => {
      readingTimer = undefined;
      show();
    }, READING_TIME_MS);
  };
  const observer = new view.IntersectionObserver(entries => {
    inView = entries.at(-1)?.isIntersecting ?? false;
    updateReading();
  });
  const onRestart = () => {
    stopReading();
    shown = true;
    void nextTick(show);
  };
  observer.observe(scene);
  doc.addEventListener('visibilitychange', updateReading);
  restart.addEventListener('click', onRestart);
  return () => {
    disposed = true;
    observer.disconnect();
    doc.removeEventListener('visibilitychange', updateReading);
    restart.removeEventListener('click', onRestart);
    stopReading();
    clearNotice();
  };
}
