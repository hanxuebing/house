<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const panel = ref<HTMLDialogElement>();
const suppliesOpen = ref(false);
let returnFocus: HTMLElement | null = null, disposing = false;
const requestClose = () => props.bridge.setWorkspaceOpen(false);
watch([panel, () => props.bridge.state.workspaceOpen], ([dialog, open]) => {
  if (!dialog) return;
  if (open && !dialog.open) {
    suppliesOpen.value = false;
    returnFocus = dialog.ownerDocument.activeElement as HTMLElement | null;
    dialog.showModal();
  } else if (!open && dialog.open) {
    dialog.close();
    const target = returnFocus?.isConnected && returnFocus !== dialog.ownerDocument.body ? returnFocus : dialog.ownerDocument.getElementById('field-open-workspace');
    target?.focus({ preventScroll: true });
  }
}, { flush: 'post' });
const onClose = () => {
  if (disposing || panel.value?.open || !props.bridge.state.workspaceOpen) return;
  requestClose();
  // An in-progress expedition/event must remain reachable if close() is called externally.
  if (props.bridge.state.workspaceOpen && panel.value && !panel.value.open) panel.value.showModal();
};
const onBackdrop = (event: MouseEvent) => {
  const dialog = panel.value;
  if (event.target !== dialog || !dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) requestClose();
};
onBeforeUnmount(() => { disposing = true; if (panel.value?.open) panel.value.close(); });
</script>

<template>
  <div id="native-workspace" class="native-workspace">
  <dialog id="native-workspace-body" ref="panel" class="native-workspace-body" :data-required="bridge.state.workspaceRequired" :data-event-active="bridge.state.eventActive" :data-supplies-open="bridge.state.workspaceHasSupplies && suppliesOpen" tabindex="-1" aria-labelledby="workspace-title" :aria-hidden="!bridge.state.workspaceOpen || bridge.state.eventActive" :inert="!bridge.state.workspaceOpen || bridge.state.eventActive" @cancel.prevent="requestClose" @close="onClose" @click="onBackdrop">
    <div class="workspace-heading">
      <div class="workspace-note"><h2 id="workspace-title">{{ bridge.state.workspaceTitle }}</h2><span id="workspace-state" class="workspace-state">{{ bridge.state.workspaceRequired ? '当前行动进行中，完成或返营后可关闭' : '建设 / 分工 / 背包 / 地图' }}</span></div>
      <div id="terrain-mode-slot" v-once></div><div id="flight-mode-slot" v-once></div>
      <div class="workspace-actions">
        <button v-if="bridge.state.workspaceHasSupplies" id="workspace-supplies" type="button" aria-controls="storesContainer" :aria-expanded="suppliesOpen" @click="suppliesOpen = !suppliesOpen">{{ suppliesOpen ? '收起物资' : '物资明细' }}</button>
        <button id="workspace-close" :disabled="bridge.state.workspaceRequired" aria-label="关闭操作台" @click="requestClose">关闭 ×</button>
      </div>
    </div>
    <!-- Runtime owns this measured canvas/controls island, like the native slider below. -->
    <div id="terrain-viewport" v-once></div>
    <div id="flight-viewport" v-once></div>
    <div class="workspace-scroll overflow-x-auto">
      <p v-if="!bridge.state.workspaceRequired && bridge.state.buildDisabled && bridge.state.workspaceTitle === '建设与制作'" class="workspace-empty">还没有可建设的项目。先用右侧行动栏点火、搜集；解锁后，设施与制作会出现在这里。</p>
      <section class="legacy-card" aria-label="生存行动与城市地图">
        <div class="control-index" aria-hidden="true"><span>02 / SURVIVAL CONTROL</span><span>LOCAL TERMINAL</span></div>
        <!-- The native 700px slider, generated panels and map remain one DOM island. -->
        <div id="wrapper" v-once><div id="saveNotify" role="status">已保存</div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>
      </section>
    </div>
  </dialog>
  </div>
</template>
