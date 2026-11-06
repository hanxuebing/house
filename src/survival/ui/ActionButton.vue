<script setup lang="ts">
import { computed } from 'vue';
import type { ActionView, QuickActionId } from './types';
const props = defineProps<{ actionId: QuickActionId; action: ActionView }>();
defineEmits<{ activate: [id: QuickActionId] }>();
const progressWidth = computed(() => `${(Math.max(0, Math.min(1, props.action.progress)) * 100).toFixed(2)}%`);
</script>

<template>
  <button :id="`field-${actionId}`" class="field-action relative min-w-0" :class="{ primary: actionId === 'fire' }"
    :disabled="action.disabled" :data-cooling="String(action.cooling)" :title="action.title" @click="$emit('activate', actionId)">
    <span class="field-action-label">{{ action.label }}</span>
    <small class="field-action-state">
      {{ action.state }}<template v-if="action.state === '物资不足' && action.title"> · 需{{ action.title }}</template>
    </small>
    <i v-if="actionId !== 'pack'" class="field-progress" aria-hidden="true" :style="{ width: progressWidth }"></i>
  </button>
</template>
