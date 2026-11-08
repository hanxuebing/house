<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { STORY_CHAPTERS, type StoryChapter } from '../domain/story';
const props = defineProps<{ chapter: StoryChapter }>();
const dialog = ref<HTMLDialogElement>();
const launcher = ref<HTMLButtonElement>();
const reading = ref<HTMLElement>();
const selected = ref('');
const prologue: StoryChapter = {
  id: 'prologue', number: '00', title: '那一天', summary: '灾后记录',
  paragraphs: ['ASI的发展脱离了控制。它秘密夺取主要核大国的核武器，同时发射。人类没能及时关闭它。',
    '世界陷入混乱，人口锐减。幸存者沿着废弃公路流散，消息越来越少。',
    '我独自留在这座都市，翻找还能用的东西。先让今天过去，再想明天。'],
};
const chapters = computed(() => [prologue, ...Object.values(STORY_CHAPTERS)
  .filter(chapter => Number(chapter.number) <= Number(props.chapter.number))
  .map(chapter => chapter.id === props.chapter.id ? props.chapter : chapter)]);
const active = computed(() => chapters.value.find(chapter => chapter.id === selected.value) ?? props.chapter);
const open = () => {
  selected.value = props.chapter.id;
  dialog.value?.showModal();
  if (reading.value) reading.value.scrollTop = 0;
};
const close = () => dialog.value?.close();
const restoreFocus = () => launcher.value?.focus();
const onKey = (event: KeyboardEvent) => {
  if (event.key === 'Escape') { event.preventDefault(); close(); }
};
watch(active, async () => {
  await nextTick();
  if (reading.value) reading.value.scrollTop = 0;
});
onBeforeUnmount(close);
</script>

<template>
  <div class="field-context">
    <button ref="launcher" type="button" class="chapter-launch" aria-haspopup="dialog" aria-controls="chapter-reader" @click="open" @keydown.stop @keyup.stop>
      <span class="chapter-number" aria-hidden="true">{{ chapter.number }}</span>
      <span class="chapter-preview">
        <span class="chapter-kicker">阶段故事</span>
        <strong class="chapter-title">{{ chapter.title }}</strong>
        <span class="chapter-excerpt">{{ chapter.summary }}</span>
      </span>
      <span class="chapter-toggle">阅读全文 <span aria-hidden="true">↗</span></span>
    </button>
    <dialog id="chapter-reader" ref="dialog" aria-labelledby="chapter-reader-title" @close="restoreFocus" @keydown.stop="onKey" @keyup.stop @click="event => { if (event.target === dialog) close(); }">
      <header class="reader-heading">
        <h2 id="chapter-reader-title">灾后记录</h2>
        <span>阶段故事 / 阅读档案</span>
        <button type="button" aria-label="关闭阅读面板" @click="close">×</button>
      </header>
      <div class="reader-layout">
        <nav class="reader-directory" aria-label="故事目录">
          <p>目录</p>
          <button v-for="entry in chapters" :key="entry.id" :id="entry.id === 'prologue' ? 'survival-intro' : undefined" type="button" :aria-current="active.id === entry.id ? 'page' : undefined" @click="selected = entry.id">
            <span>{{ entry.number === '00' ? '序章' : entry.number }}</span>
            <strong>{{ entry.title }}</strong>
            <small v-if="entry.id === chapter.id">当前</small>
          </button>
        </nav>
        <article id="chapter-reading" ref="reading" class="reader-document" tabindex="0" aria-labelledby="reader-chapter-title">
          <p class="reader-label">{{ active.number === '00' ? '序章 / 灾后记录' : '第 ' + active.number + ' 章' }}</p>
          <h3 id="reader-chapter-title">{{ active.title }}</h3>
          <div class="reader-prose">
            <p v-for="(paragraph, index) in active.paragraphs" :key="active.id + '-' + index">{{ paragraph }}</p>
          </div>
        </article>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.chapter-launch { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 50px; margin: 0; padding: 0 0 0 14px; border: 0; border-left: 1px solid #486348; background: transparent; text-align: left; cursor: pointer; }
.chapter-launch:hover .chapter-title { color: #f5d39c; }
.chapter-launch:focus-visible { outline: 1px solid #e2bc80; outline-offset: 4px; }
body#survival-terminal #chapter-reader { box-sizing: border-box; position: fixed; inset: 0; width: min(860px, calc(100vw - 32px)); height: min(560px, calc(100dvh - 32px)); max-width: none; max-height: none; margin: auto; padding: 0; overflow: hidden; border: 1px solid #526e4a; border-top: 2px solid #e2bc80; background: #061009; color: #bfceb6; }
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
@media (max-width: 600px) {
  .reader-layout { grid-template-columns: 124px minmax(0, 1fr); }
  .reader-directory { padding: 12px 5px; }
  .reader-directory button { flex-wrap: wrap; gap: 3px 6px; padding: 8px 5px; }
  .reader-directory strong { flex-basis: 100%; order: 1; }
  .reader-document { padding: 18px 16px; }
  .reader-document h3 { font-size: 18px; margin-bottom: 16px; }
  .reader-prose p { font-size: 13px; line-height: 1.85; }
  .reader-heading > span { display: none; }
}
</style>
