<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message } from '@district17/survival-engine';
import type { SurvivalUiController, WorkspaceTask } from './types';

const props = defineProps<{ bridge: SurvivalUiController; starting?: boolean }>();
const panels = ref<HTMLDialogElement[]>([]);
const tasks: WorkspaceTask[] = ['room', 'outside', 'path', 'fabricator', 'ship'];
const taskLabel = (task: WorkspaceTask) => message(props.bridge.state.locale, task === 'path' ? 'ui.workspace.pathLauncher' : `ui.workspace.title.${task}`);
const programmaticClose = new WeakMap<HTMLDialogElement, number>();
const triggerIds: Record<WorkspaceTask, string> = { room: 'field-build', outside: 'field-workers', path: 'field-pack', fabricator: 'workspace-task-fabricator', ship: 'workspace-task-ship' };
let pointerInput = false;
const clearPointerFocus = () => {
  for (const id of Object.values(triggerIds)) document.getElementById(id)?.removeAttribute('data-pointer-restored');
};
const onPointerInput = () => { pointerInput = true; };
const onKeyboardInput = () => { pointerInput = false; clearPointerFocus(); };
onMounted(() => {
  document.addEventListener('pointerdown', onPointerInput, true);
  document.addEventListener('keydown', onKeyboardInput, true);
});
const restoreTrigger = (panel: HTMLDialogElement) => {
  const trigger = panel.ownerDocument.getElementById(triggerIds[panel.dataset.task as WorkspaceTask]);
  if (!trigger) return;
  trigger.toggleAttribute('data-pointer-restored', pointerInput);
  trigger.focus({ preventScroll: true });
};
let disposing = false;
const closePanel = (panel: HTMLDialogElement) => {
  if (!panel.open) return;
  programmaticClose.set(panel, (programmaticClose.get(panel) || 0) + 1);
  panel.close();
};
watch([panels, () => props.starting, () => props.bridge.state.workspaceModule, () => props.bridge.state.workspaceOpen,
  () => props.bridge.state.eventActive, () => props.bridge.state.dialog], () => {
  const state = props.bridge.state;
  const active = panels.value.find(panel => panel.dataset.task === state.workspaceModule);
  const wasOpen = panels.value.some(panel => panel.open);
  for (const panel of panels.value) {
    if (panel !== active || !state.workspaceOpen || state.eventActive || state.dialog) closePanel(panel);
  }
  if (active && !props.starting && state.workspaceOpen && !state.eventActive && !state.dialog && !active.open) {
    active.showModal();
  }
  if (active && wasOpen && !state.workspaceOpen && !state.eventActive && !state.dialog) restoreTrigger(active);
}, { flush: 'post' });
const requestClose = () => {
  if (!props.bridge.state.eventActive && !props.bridge.state.dialog) props.bridge.setWorkspaceOpen(false);
};
const onClose = (event: Event) => {
  const panel = event.currentTarget as HTMLDialogElement;
  const closing = programmaticClose.get(panel) || 0;
  if (closing) { programmaticClose.set(panel, closing - 1); return; }
  if (!disposing && !panel.open && panel.dataset.task === props.bridge.state.workspaceModule && props.bridge.state.workspaceOpen) {
    requestClose();
    if (!props.bridge.state.workspaceOpen) restoreTrigger(panel);
  }
};
const onBackdrop = (event: MouseEvent) => {
  const panel = event.currentTarget as HTMLDialogElement;
  if (event.target !== panel) return;
  const bounds = panel.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) requestClose();
};
onBeforeUnmount(() => {
  disposing = true;
  panels.value.forEach(closePanel);
  document.removeEventListener('pointerdown', onPointerInput, true);
  document.removeEventListener('keydown', onKeyboardInput, true);
  clearPointerFocus();
});
</script>

<template>
  <dialog v-for="task in tasks" :id="`camp-task-${task}`" :key="task" ref="panels" class="camp-task-panel" :data-task="task" :aria-label="taskLabel(task)" @cancel.prevent="requestClose" @close="onClose" @click="onBackdrop"></dialog>
</template>
