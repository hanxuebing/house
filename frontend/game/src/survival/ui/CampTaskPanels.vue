<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message } from '@district17/survival-engine';
import { isNonModalCampTask, type SurvivalUiController, type WorkspaceTask } from './types';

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
  document.addEventListener('click', onOutsideClick);
});
const restoreTrigger = (panel: HTMLDialogElement) => {
  const trigger = panel.ownerDocument.getElementById(triggerIds[panel.dataset.task as WorkspaceTask]);
  if (!trigger) return;
  // Closing a non-modal panel should not steal focus from another control.
  const focused = panel.ownerDocument.activeElement;
  if (focused && focused !== panel.ownerDocument.body && !panel.contains(focused)
    && !Object.values(triggerIds).includes(focused.id)) return;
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
  const wasOpen = active?.open;
  const shouldOpen = !props.starting && state.workspaceOpen && !state.eventActive && !state.dialog;
  for (const panel of panels.value) {
    if (panel !== active || !shouldOpen) closePanel(panel);
  }
  if (active && shouldOpen && !active.open) {
    if (isNonModalCampTask(state.workspaceModule)) active.show();
    else active.showModal();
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
  if (panel.hasAttribute('data-non-modal') || event.target !== panel) return;
  const bounds = panel.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) requestClose();
};
// Keep the click-outside shortcut on empty space, but let real controls
// receive the click without closing or reopening the current task.
const onOutsideClick = (event: MouseEvent) => {
  const state = props.bridge.state;
  if (event.defaultPrevented || !isNonModalCampTask(state.workspaceModule)) return;
  const panel = panels.value.find(panel => panel.open && panel.dataset.task === state.workspaceModule);
  const target = event.target;
  if (!panel || !(target instanceof Element) || panel.contains(target)) return;
  if (target.closest('button, a[href], input, select, textarea, label, summary, [role=button], [contenteditable], [tabindex], #port-scene')) return;
  requestClose();
};
onBeforeUnmount(() => {
  disposing = true;
  panels.value.forEach(closePanel);
  document.removeEventListener('pointerdown', onPointerInput, true);
  document.removeEventListener('keydown', onKeyboardInput, true);
  document.removeEventListener('click', onOutsideClick);
  clearPointerFocus();
});
</script>

<template>
  <dialog v-for="task in tasks" :id="`camp-task-${task}`" :key="task" ref="panels" class="camp-task-panel" :data-task="task" :data-non-modal="isNonModalCampTask(task) || undefined" :aria-label="taskLabel(task)" @cancel.prevent="requestClose" @close="onClose" @click="onBackdrop"></dialog>
</template>
