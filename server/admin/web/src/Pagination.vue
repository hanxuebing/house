<script setup lang="ts">
import type { PageLinks } from './api';

defineProps<PageLinks>();
</script>

<template>
  <nav v-if="prev || next" class="flex gap-5" aria-label="分页">
    <a v-if="prev" :href="prev">上一页</a>
    <a v-if="next" :href="next">下一页</a>
  </nav>
</template>
