<script setup lang="ts">
import ActionButton from './ActionButton.vue';
import RoomThermometer from './RoomThermometer.vue';
import FireGauge from './FireGauge.vue';
import UnlockProgress from './UnlockProgress.vue';
import { computed, ref, watch } from 'vue';
import { message, recordButtonResult, type MessageId } from '@district17/survival-engine';
import { formatQuantityChange, showQuantityChange } from './quantity-change';
import type { QuickActionId, SurvivalUiController, WorkspaceTask } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId) => message(props.bridge.state.locale, id);
const campActions: QuickActionId[] = ['fire', 'gather', 'traps'];
const populationChange = computed(() => props.bridge.state.populationChange);
const populationChangeRevision = computed(() => props.bridge.state.populationChangeRevision);
const populationCount = ref<HTMLElement>();
watch([populationChange, populationChangeRevision], ([delta], _previous, onCleanup) => {
  if (!delta || !populationCount.value) return;
  const hide = showQuantityChange(populationCount.value, delta);
  if (hide) onCleanup(hide);
}, { flush: 'post' });
const activate = (id: QuickActionId, event: MouseEvent) => recordButtonResult(event, props.bridge.performAction(id, event));
const visibleTasks = computed(() => props.bridge.state.workspaceTasks.filter(task => ['room', 'outside', 'path'].includes(task.id) || task.available));
const taskIcons: Record<WorkspaceTask, string> = {
  room: 'M4 20V10l8-6 8 6v10M8 20v-7h8v7M3 20h18M9 8h6',
  outside: 'M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 1a2.5 2.5 0 1 0 0-5M2 20v-4a5 5 0 0 1 10 0v4m3-7a4 4 0 0 1 6 4v3M5 20v-4m4 4v-4',
  path: 'M8 6V4h8v2M7 6h10l2 4v10H5V10l2-4Zm-2 6h14M8 16h8M8 6v3m8-3v3',
  fabricator: 'M12 2v3M9 2h6M5 5h14v13H5V5Zm3 5h2m4 0h2M9 14h6M2 8v7m20-7v7M8 18v4m8-4v4',
  ship: 'M12 3 5 15h14L12 3Zm-7 12-3 4h20l-3-4M9 19v3m6-3v3M10 11h4',
};
const taskIds: Record<WorkspaceTask, string> = { room: 'field-build', outside: 'field-workers', path: 'field-pack', fabricator: 'workspace-task-fabricator', ship: 'workspace-task-ship' };
const taskUnlocks = computed(() => ({
  room: props.bridge.state.opening.construction,
  outside: props.bridge.state.opening.gather,
  path: props.bridge.state.opening.exploration,
  fabricator: undefined,
  ship: undefined,
}));
</script>

<template>
  <aside id="field-console" class="study-console min-w-0" tabindex="-1" :aria-label="t('ui.camp.console')">
    <div class="console-title">
      <h2>{{ t('ui.camp.title') }}</h2>
      <div class="console-subline">
        <span id="field-mode">{{ bridge.state.mode }}</span>
        <span class="camp-population" role="status">
          <span id="camp-count" ref="populationCount">{{ bridge.state.population }}</span>
          <span v-if="populationChange" :key="populationChangeRevision" class="sr-only">{{ formatQuantityChange(populationChange) }}</span>
        </span>
      </div>
    </div>
    <div class="camp-instruments" role="group" :aria-label="t('ui.camp.instruments')">
      <RoomThermometer :locale="bridge.state.locale" :reading="bridge.state.temperature" />
      <FireGauge :locale="bridge.state.locale" :reading="bridge.state.fire" :motion="bridge.state.display.motion && !bridge.state.display.reduced" />
    </div>
    <div class="field-actions" role="group" :aria-label="t('ui.camp.actions')">
      <ActionButton v-for="id in campActions" :key="id" :action-id="id" :action="bridge.state.actions[id]" :locale="bridge.state.locale" :guided="id === 'fire' && bridge.state.opening.firstIgnition" :motion="bridge.state.display.motion && !bridge.state.display.reduced" @activate="activate" />
    </div>
    <nav class="workspace-tasks" :aria-label="t('ui.camp.tasks')" :data-advanced="visibleTasks.some(task => task.id === 'fabricator' || task.id === 'ship')">
      <button v-for="task in visibleTasks" :id="taskIds[task.id]" :key="task.id" type="button" aria-haspopup="dialog" :aria-controls="`camp-task-${task.id}`" :title="taskUnlocks[task.id]?.detail" :disabled="!task.available || bridge.state.workspaceRequired || bridge.state.eventActive" :aria-current="bridge.state.workspaceOpen && bridge.state.workspaceModule === task.id ? 'page' : undefined" @click="recordButtonResult($event, bridge.selectWorkspaceTask(task.id))">
        <svg class="task-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="taskIcons[task.id]" /></svg>
        <span class="task-copy"><span class="task-name">{{ task.label }}</span><small v-if="taskUnlocks[task.id]" class="task-unlock">{{ taskUnlocks[task.id]!.label }}</small></span>
        <span v-if="!task.available && !taskUnlocks[task.id]">{{ t('ui.action.status.locked') }}</span>
        <UnlockProgress v-if="taskUnlocks[task.id]" :unlock="taskUnlocks[task.id]!" />
      </button>
    </nav>
  </aside>
</template>

<style scoped>
.camp-population { flex-shrink: 0; letter-spacing: 0; }
.camp-instruments {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
  padding: 0 0 12px;
  border-bottom: 1px solid #315438;
}
.camp-instruments :deep(.room-thermometer),
.camp-instruments :deep(.fire-gauge) {
  padding: 0;
  border: 0;
  background: transparent;
  gap: 6px;
}
.camp-instruments :deep(.fire-gauge) { border-left: 1px solid #315438; padding-left: 14px; }
.camp-instruments :deep(.thermometer-header),
.camp-instruments :deep(.gauge-header) { border: 0; padding: 0; font-size: 11px; }
.camp-instruments :deep(.thermometer-caption),
.camp-instruments :deep(.gauge-caption) { display: none; }
.camp-instruments :deep(.thermometer-reading),
.camp-instruments :deep(.gauge-reading) { flex-wrap: wrap; gap: 5px 8px; font-size: 22px; }
.camp-instruments :deep(.thermometer-level),
.camp-instruments :deep(.gauge-level) { font-size: 9px; }
.camp-instruments :deep(.thermometer-level b),
.camp-instruments :deep(.gauge-level b) { font-size: 14px; }
.camp-instruments :deep(svg) { height: 38px; }
</style>
