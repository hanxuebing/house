<script setup lang="ts">
import { computed } from 'vue';
import type { ActionView, QuickActionId } from './types';
import UnlockProgress from './UnlockProgress.vue';
const props = defineProps<{ actionId: QuickActionId; action: ActionView; guided?: boolean; motion?: boolean }>();
defineEmits<{ activate: [id: QuickActionId] }>();
const progressWidth = computed(() => `${(Math.max(0, Math.min(1, props.action.progress)) * 100).toFixed(2)}%`);
</script>

<template>
  <button :id="`field-${actionId}`" class="field-action relative min-w-0" :class="{ primary: actionId === 'fire', 'first-ignition': guided && !action.disabled }"
    :disabled="action.disabled" :data-motion="motion" :data-cooling="String(action.cooling)" :title="action.unlock?.detail || action.title" @click="$emit('activate', actionId)">
    <span class="field-action-label">{{ action.label }}<span v-if="guided && !action.disabled" class="ignition-arrow" aria-hidden="true"> ←</span></span>
    <small class="field-action-state">
      {{ guided && !action.disabled ? '点击点火 · 开始求生' : action.unlock?.label || (action.state === '物资不足' ? '' : action.state) }}
    </small>
    <UnlockProgress v-if="action.unlock" :unlock="action.unlock" />
    <i v-else-if="actionId !== 'pack'" class="field-progress" aria-hidden="true" :style="{ width: progressWidth }"></i>
  </button>
</template>
