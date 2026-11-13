<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { CSSProperties } from 'vue';
import { message, type Locale, type MessageId } from '@district17/survival-engine';
import { storyArchive, type StoryChapter } from '../domain/story';
const props = withDefaults(defineProps<{ chapter: StoryChapter; appendix?: StoryChapter | null; run: number; blocked: boolean; motion: boolean; locale?: Locale }>(), { locale: 'zh-Hans' });
const t = (id: MessageId, ...values: Array<string | number>) => message(props.locale, id, ...values);
const dialog = ref<HTMLDialogElement>();
const launcher = ref<HTMLButtonElement>();
const reading = ref<HTMLElement>();
const selected = ref('');
const unread = ref(new Set<string>());
const notice = ref<StoryChapter | null>(null);
const noticeElement = ref<HTMLElement>();
const noticePosition = ref<CSSProperties>({ visibility: 'hidden' });
let layoutFrame = 0;
let view: Window | null = null;
let pending: StoryChapter | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
const seen = new Set<string>();
const hasUnread = computed(() => unread.value.size > 0);
const hideNotice = () => { clearTimeout(noticeTimer); noticeTimer = undefined; notice.value = null; noticePosition.value = { visibility: 'hidden' }; };
const positionNotice = () => {
  layoutFrame = 0;
  if (disposed || !notice.value || !launcher.value || !noticeElement.value || !view) return;
  // The game surface is scaled and centered. Use its rendered coordinates so
  // the notice stays with the story entry rather than the viewport corner.
  const anchor = launcher.value.getBoundingClientRect();
  const viewportWidth = view.document.documentElement.clientWidth || view.innerWidth;
  const viewportHeight = view.document.documentElement.clientHeight || view.innerHeight;
  const width = Math.max(1, Math.min(Math.max(anchor.width, 280), 380, viewportWidth - 24));
  const left = Math.max(12, Math.min(anchor.left, viewportWidth - width - 12));
  const height = noticeElement.value.getBoundingClientRect().height || 76;
  const top = Math.max(12, Math.min(anchor.bottom + 10, viewportHeight - height - 12));
  const pointer = Math.max(16, Math.min(anchor.left + 24 - left, width - 24));
  noticePosition.value = { left: `${left}px`, top: `${top}px`, width: `${width}px`, '--story-notice-pointer': `${pointer}px`, visibility: 'visible' };
};
const scheduleNoticePosition = () => {
  if (!notice.value || !view) return;
  view.cancelAnimationFrame(layoutFrame);
  layoutFrame = view.requestAnimationFrame(positionNotice);
};
const showPending = () => {
  if (disposed) return;
  if (props.blocked || dialog.value?.open || document.hidden) {
    if (notice.value) { pending ??= notice.value; hideNotice(); }
    return;
  }
  if (!pending) return;
  hideNotice(); notice.value = pending; pending = null;
  noticeTimer = setTimeout(hideNotice, 7000);
};
const markRead = () => {
  if (!dialog.value?.open) return;
  unread.value.delete(active.value.id);
  if (pending?.id === active.value.id) pending = null;
  if (notice.value?.id === active.value.id) hideNotice();
};
const archive = computed(() => storyArchive(props.locale));
const chapters = computed<StoryChapter[]>(() => {
  const reached = Object.values(archive.value.chapters)
    .filter(chapter => Number(chapter.number) <= Number(props.chapter.number))
    .map(chapter => chapter.id === props.chapter.id ? props.chapter : chapter);
  return [archive.value.prologue, ...reached, ...(props.appendix ? [props.appendix] : [])];
});
const active = computed(() => chapters.value.find(chapter => chapter.id === selected.value) ?? props.chapter);
const rememberReached = () => {
  for (const chapter of chapters.value) if (!chapter.appendix && Number(chapter.number) < Number(props.chapter.number)) seen.add(chapter.beat ?? chapter.id);
  seen.add(props.chapter.beat ?? props.chapter.id);
  if (Number(props.chapter.number) >= Number(archive.value.chapters.company.number)) seen.add('company-arrival');
};
const open = (id?: string) => {
  const appendix = props.appendix;
  selected.value = id ?? (appendix && unread.value.has(appendix.id) ? appendix.id : props.chapter.id);
  dialog.value?.showModal();
  markRead();
  if (reading.value) reading.value.scrollTop = 0;
  void nextTick(() => dialog.value?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' }));
};
const close = () => dialog.value?.close();
const restoreFocus = () => { launcher.value?.focus(); showPending(); };
const onKey = (event: KeyboardEvent) => {
  if (event.key === 'Escape') { event.preventDefault(); close(); }
};
watch(active, async () => {
  await nextTick();
  if (disposed) return;
  if (reading.value) reading.value.scrollTop = 0;
  markRead();
});
watch([() => props.run, () => props.chapter.beat ?? props.chapter.id, () => props.appendix?.id], ([run, beat, appendix], [previousRun, previousBeat, previousAppendix]) => {
  if (run !== previousRun || !run) {
    seen.clear(); rememberReached(); unread.value.clear(); pending = null; hideNotice();
    return;
  }
  const newChapter = beat !== previousBeat && !seen.has(beat);
  if (newChapter) {
    rememberReached();
    unread.value.add(props.chapter.id);
    pending = props.chapter;
  }
  if (appendix && appendix !== previousAppendix && props.appendix) {
    unread.value.add(appendix);
    pending = props.appendix;
  }
  if (newChapter || appendix !== previousAppendix) { markRead(); showPending(); }
}, { flush: 'post' });
watch(() => props.blocked, showPending, { flush: 'post' });
watch(notice, async value => { if (value) { await nextTick(); positionNotice(); } }, { flush: 'post' });
onMounted(() => {
  rememberReached(); view = launcher.value?.ownerDocument.defaultView ?? null;
  document.addEventListener('visibilitychange', showPending);
  view?.addEventListener('resize', scheduleNoticePosition);
  view?.addEventListener('scroll', scheduleNoticePosition, true);
});
onBeforeUnmount(() => {
  disposed = true; pending = null; hideNotice();
  view?.cancelAnimationFrame(layoutFrame);
  view?.removeEventListener('resize', scheduleNoticePosition);
  view?.removeEventListener('scroll', scheduleNoticePosition, true);
  document.removeEventListener('visibilitychange', showPending); close();
});
</script>

<template>
  <div class="field-context" :data-motion="motion">
    <button ref="launcher" type="button" class="chapter-launch" :data-unread="hasUnread" aria-haspopup="dialog" aria-controls="chapter-reader" @click="open()" @keydown.stop @keyup.stop>
      <span class="chapter-number" aria-hidden="true">{{ chapter.number }}</span>
      <span class="chapter-preview">
        <span class="chapter-kicker">{{ t(hasUnread ? 'story.ui.updated' : 'story.ui.phase') }}</span>
        <strong class="chapter-title">{{ chapter.title }}</strong>
        <span class="chapter-excerpt">{{ chapter.summary }}</span>
      </span>
      <span class="chapter-toggle">{{ t(hasUnread ? 'story.ui.viewUpdate' : 'story.ui.read') }} <span aria-hidden="true">↗</span></span>
    </button>
    <dialog id="chapter-reader" ref="dialog" aria-labelledby="chapter-reader-title" @close="restoreFocus" @keydown.stop="onKey" @keyup.stop @click="event => { if (event.target === dialog) close(); }">
      <header class="reader-heading">
        <h2 id="chapter-reader-title">{{ t('story.ui.archiveTitle') }}</h2>
        <span>{{ t('story.ui.archiveSubtitle') }}</span>
        <button type="button" :aria-label="t('story.ui.closeReader')" @click="close">×</button>
      </header>
      <div class="reader-layout">
        <nav class="reader-directory" :aria-label="t('story.ui.directoryAria')">
          <p>{{ t('story.ui.directory') }}</p>
          <button v-for="entry in chapters" :key="entry.id" :id="entry.id === 'prologue' ? 'survival-intro' : undefined" type="button" :aria-current="active.id === entry.id ? 'page' : undefined" @click="selected = entry.id">
            <span>{{ entry.appendix ? t('story.ui.appendixLabel') : entry.number === '00' ? t('story.ui.prologue') : entry.number }}</span>
            <strong>{{ entry.title }}</strong>
            <small v-if="entry.id === chapter.id">{{ t('story.ui.current') }}</small>
            <small v-if="unread.has(entry.id)" class="reader-unread">{{ t('story.ui.unread') }}</small>
          </button>
        </nav>
        <article id="chapter-reading" ref="reading" class="reader-document" tabindex="0" aria-labelledby="reader-chapter-title">
          <p class="reader-label">{{ active.appendix ? t('story.ui.appendixLabel') : active.number === '00' ? t('story.ui.prologueLabel') : t('story.ui.chapterLabel', active.number) }}</p>
          <h3 id="reader-chapter-title">{{ active.title }}</h3>
          <div class="reader-prose" :class="{ 'reader-cipher': active.appendix }">
            <p v-for="(paragraph, index) in active.paragraphs" :key="active.id + '-' + index">{{ paragraph }}</p>
          </div>
        </article>
      </div>
    </dialog>
  </div>
  <Teleport to="body">
    <aside v-if="notice" id="story-update-notice" ref="noticeElement" class="story-update-notice" :style="noticePosition" :data-motion="motion" :aria-label="t('story.ui.noticeAria')" @keydown.stop @keyup.stop>
      <div role="status" aria-live="polite" aria-atomic="true"><strong>{{ t('story.ui.updated') }}</strong><span>{{ notice.title }}</span></div>
      <button type="button" class="story-notice-read" @click="open(notice!.id)">{{ t('story.ui.readNow') }} <span aria-hidden="true">↗</span></button>
      <button type="button" class="story-notice-close" :aria-label="t('story.ui.closeNotice')" @click="hideNotice">×</button>
    </aside>
  </Teleport>
</template>

<style scoped>
.chapter-launch { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 50px; margin: 0; padding: 0 0 0 14px; border: 0; border-left: 1px solid #486348; background: transparent; text-align: left; cursor: pointer; }
.chapter-launch:hover .chapter-title { color: #f5d39c; }
.chapter-launch:focus-visible { outline: 1px solid #e2bc80; outline-offset: 4px; }
.chapter-launch[data-unread="true"] { position: relative; isolation: isolate; overflow: hidden; border-left-color: #f0c786; background: #e2bc800b; box-shadow: inset 0 0 0 1px #d5b57555, 0 0 12px #e2bc8016; }
.chapter-launch[data-unread="true"] .chapter-kicker, .chapter-launch[data-unread="true"] .chapter-toggle { color: #f0c786; }
.field-context[data-motion="true"] .chapter-launch[data-unread="true"]::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(105deg, transparent 25%, #ffe4ab00 38%, #ffe4ab33 50%, transparent 65%); transform: translateX(-135%); animation: story-update-sheen 4s ease-in-out infinite; }
@keyframes story-update-sheen { 0%, 25% { transform: translateX(-135%); } 75%, 100% { transform: translateX(135%); } }
.story-update-notice { position: fixed; z-index: 250; display: flex; align-items: center; gap: 18px; width: min(380px, calc(100vw - 24px)); box-sizing: border-box; padding: 14px 42px 14px 18px; border: 1px solid #a48b57; border-left: 3px solid #e2bc80; background: #07120bf5; color: #bfceb6; box-shadow: 0 8px 28px #0008; }
.story-update-notice::before { content: ''; position: absolute; top: -5px; left: var(--story-notice-pointer, 24px); width: 8px; height: 8px; border-top: 1px solid #a48b57; border-left: 1px solid #a48b57; background: #07120b; transform: rotate(45deg); pointer-events: none; }
.story-update-notice [role="status"] { display: grid; gap: 5px; min-width: 0; }
.story-update-notice strong { color: #e2bc80; font-size: 12px; font-weight: 500; letter-spacing: 2px; }
.story-update-notice [role="status"] > span { font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.story-notice-read, .story-notice-close { border: 0; background: transparent; color: #e2bc80; box-shadow: none; cursor: pointer; }
.story-notice-read { flex-shrink: 0; margin: 0; padding: 6px 0; font-size: 12px; }
.story-notice-close { position: absolute; top: 5px; right: 5px; width: 28px; height: 28px; margin: 0; padding: 0; font-size: 20px; }
.story-notice-read:focus-visible, .story-notice-close:focus-visible { outline: 1px solid #e2bc80; outline-offset: 2px; }
.reader-unread { color: #f0c786; }
@media (prefers-reduced-motion: reduce) { .chapter-launch::after { content: none !important; animation: none !important; } }
@media (max-width: 600px) { .story-update-notice { gap: 12px; } }
body#survival-terminal #chapter-reader { box-sizing: border-box; width: 860px; height: 560px; max-width: none; max-height: none; padding: 0; overflow: hidden; border: 1px solid #526e4a; border-top: 2px solid #e2bc80; background: #061009; color: #bfceb6; }
#chapter-reader::backdrop { background: #010503b8; }
.reader-heading { display: flex; align-items: center; gap: 14px; height: 50px; padding: 0 16px; border-bottom: 1px solid #2e4932; }
.reader-heading h2 { margin: 0; color: #e2bc80; font-size: 15px; font-weight: 500; letter-spacing: 2px; }
.reader-heading > span { color: #8aa180; font-size: 10px; }
.reader-heading button { width: 32px; height: 32px; margin: 0 0 0 auto; padding: 0; border: 0; background: transparent; color: #bfceb6; font-size: 24px; cursor: pointer; }
.reader-layout { display: grid; grid-template-columns: 210px minmax(0, 1fr); height: calc(100% - 51px); min-height: 0; }
.reader-directory { display: block; align-self: stretch; margin: 0; overflow: auto; padding: 16px 10px; border-right: 1px solid #2e4932; background: #030c06; }
.reader-directory > p { margin: 0 8px 12px; color: #8aa180; font-size: 10px; letter-spacing: 2px; }
.reader-directory button { display: flex; align-items: baseline; gap: 8px; width: 100%; margin: 0 0 4px; padding: 10px 8px; border: 1px solid transparent; background: transparent; color: #8aa180; text-align: left; cursor: pointer; }
.reader-directory button[aria-current] { border-color: #526044; background: #e2bc800c; color: #e2bc80; }
.reader-directory button:hover { background: #18251a; }
.reader-directory button > span { flex-shrink: 0; font-size: 10px; }
.reader-directory strong { font-size: 12px; font-weight: 400; line-height: 1.6; }
.reader-directory small { flex-shrink: 0; margin-left: auto; font-size: 9px; }
.reader-document { min-width: 0; overflow: auto; overscroll-behavior: contain; padding: 26px 32px; scrollbar-gutter: stable; }
.reader-document:focus-visible { outline: 1px solid #e2bc80; outline-offset: -3px; }
.reader-document .reader-label { margin: 0 0 8px; color: #8aa180; font-size: 10px; letter-spacing: 2px; }
.reader-document h3 { margin: 0 0 22px; color: #e2bc80; font-size: 21px; font-weight: 400; line-height: 1.5; }
.reader-prose p { margin: 0 0 14px; color: #bfceb6; font-size: 14px; line-height: 2; overflow-wrap: anywhere; }
.reader-cipher p { font-family: Consolas, "Microsoft YaHei", monospace; color: #a2c5b6; white-space: pre-wrap; }
</style>
