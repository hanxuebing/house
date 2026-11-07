<script setup lang="ts">
import ActionButton from './ActionButton.vue';
import RoomThermometer from './RoomThermometer.vue';
import FireGauge from './FireGauge.vue';
import { computed } from 'vue';
import type { QuickActionId, SurvivalUiController, WorkspaceTask } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const campActions: QuickActionId[] = ['fire', 'gather', 'traps'];
const visibleTasks = computed(() => props.bridge.state.workspaceTasks.filter(task => ['room', 'outside', 'path'].includes(task.id) || task.available));
const taskIds: Record<WorkspaceTask, string> = { room: 'field-build', outside: 'field-workers', path: 'field-pack', fabricator: 'workspace-task-fabricator', ship: 'workspace-task-ship' };
</script>

<template>
  <aside id="field-console" class="study-console min-w-0" aria-label="街区终端与常用行动">
    <div class="console-title">
      <h2>营地</h2>
      <div class="console-subline"><span id="field-mode">{{ bridge.state.mode }}</span><span id="camp-count">{{ bridge.state.population }}</span></div>
    </div>
    <div class="camp-instruments" role="group" aria-label="营地温度与火力">
      <RoomThermometer :reading="bridge.state.temperature" />
      <FireGauge :reading="bridge.state.fire" :motion="bridge.state.display.motion && !bridge.state.display.reduced" />
    </div>
    <div class="field-actions" role="group" aria-label="营地行动">
      <ActionButton v-for="id in campActions" :key="id" :action-id="id" :action="bridge.state.actions[id]" @activate="(id) => bridge.performAction(id)" />
    </div>
    <nav class="workspace-tasks" aria-label="营地事务">
      <button v-for="task in visibleTasks" :id="taskIds[task.id]" :key="task.id" type="button" aria-haspopup="dialog" :aria-controls="`camp-task-${task.id}`" :disabled="!task.available || bridge.state.workspaceRequired || bridge.state.eventActive" :aria-current="bridge.state.workspaceOpen && bridge.state.workspaceModule === task.id ? 'page' : undefined" @click="bridge.selectWorkspaceTask(task.id)">{{ task.label }}<span v-if="!task.available">未解锁</span></button>
    </nav>
  </aside>
</template>

<style scoped>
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
