<script setup lang="ts">
import type { StoryChapter } from '../domain/story';
defineProps<{ chapter: StoryChapter }>();

const closeOnEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return;
  const details = event.currentTarget as HTMLDetailsElement;
  details.open = false;
  details.querySelector('summary')?.focus();
};
</script>

<template>
  <div class="field-context">
    <details class="chapter-record" @keydown.stop="closeOnEscape" @keyup.stop>
      <summary aria-controls="chapter-reading">
        <span class="chapter-number" aria-hidden="true">{{ chapter.number }}</span>
        <span class="chapter-preview">
          <span class="chapter-kicker">阶段故事</span>
          <strong class="chapter-title">{{ chapter.title }}</strong>
          <span class="chapter-excerpt">{{ chapter.summary }}</span>
        </span>
        <span class="chapter-toggle"><span class="chapter-open-label">阅读全文</span><span class="chapter-close-label">收起故事</span><span class="chapter-chevron" aria-hidden="true">⌄</span></span>
      </summary>
      <div id="chapter-reading" class="chapter-reading" tabindex="0" aria-label="阶段故事正文，可滚动阅读">
        <p class="chapter-reading-label">第 {{ chapter.number }} 章</p>
        <h2>{{ chapter.title }}</h2>
        <div class="chapter-prose"><p v-for="(paragraph, index) in chapter.paragraphs" :key="chapter.id + '-' + index">{{ paragraph }}</p></div>
        <details id="survival-intro" class="opening-record">
          <summary>灾后记录 / 那一天</summary>
          <p>SI的发展脱离了控制。它秘密夺取主要核大国的核武器，同时发射。人类没能及时关闭它。</p>
          <p>世界陷入混乱，人口锐减。幸存者沿着废弃公路流散，消息越来越少。</p>
          <p>我独自留在这座都市，翻找还能用的东西。先让今天过去，再想明天。</p>
        </details>
      </div>
    </details>
  </div>
</template>
