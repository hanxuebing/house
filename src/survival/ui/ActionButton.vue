<script setup lang="ts">
import { computed } from 'vue';
import { message, type Locale } from '@district17/survival-engine';
import type { ActionView, QuickActionId } from './types';
import UnlockProgress from './UnlockProgress.vue';
const props = defineProps<{ actionId: QuickActionId; action: ActionView; locale: Locale; guided?: boolean; motion?: boolean }>();
defineEmits<{ activate: [id: QuickActionId, event: MouseEvent] }>();
const progressWidth = computed(() => `${(Math.max(0, Math.min(1, props.action.progress)) * 100).toFixed(2)}%`);
</script>

<template>
  <button :id="`field-${actionId}`" class="field-action relative min-w-0" :class="{ primary: actionId === 'fire', 'first-ignition': guided && !action.disabled }"
    :disabled="action.disabled" :data-motion="motion" :data-cooling="String(action.cooling)" :title="action.unlock?.detail || action.title" @click="$emit('activate', actionId, $event)">
    <span class="field-action-label">{{ action.label }}<span v-if="guided && !action.disabled" class="ignition-arrow" aria-hidden="true"> ←</span></span>
    <small class="field-action-state">
      {{ guided && !action.disabled ? message(locale, 'ui.action.firstIgnition') : action.unlock?.label || (action.statusId === 'shortage' ? '' : action.state) }}
    </small>
    <UnlockProgress v-if="action.unlock" :unlock="action.unlock" />
    <i v-else-if="actionId !== 'pack'" class="field-progress" aria-hidden="true" :style="{ width: progressWidth }"></i>
  </button>
</template>
