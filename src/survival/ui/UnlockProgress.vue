<script setup lang="ts">
import type { UnlockView } from './types';
defineProps<{ unlock: UnlockView }>();
</script>

<template>
  <span v-if="unlock.progress !== undefined" class="unlock-meter" aria-hidden="true">
    <i :style="{ width: `${Math.max(0, Math.min(1, unlock.progress)) * 100}%` }"></i>
  </span>
</template>
