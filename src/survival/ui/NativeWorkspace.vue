<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const panel = ref<HTMLElement>();
const scroll = ref<HTMLElement>();
const taskCopy = computed(() => ({
  room: { label: '营地建设', description: '建造设施、制作工具或交换物资。选择项目可查看所需材料。' },
  outside: { label: '人手安排', description: '调整各岗位人数，查看生产与消耗。未分配到岗位的居民会自动搜集废木材。' },
  path: { label: '出发准备', description: '先装入口粮和装备，再确认负重。点击出发时才会扣除营地物资。' },
  ship: { label: '运输艇整备', description: '检查船体与推进器，完成准备后再起飞。' },
  fabricator: { label: '自动制造', description: '选择制造项目，查看配方与所需材料。' },
  world: { label: '城市探索', description: '' },
  space: { label: '飞行控制', description: '' },
})[props.bridge.state.workspaceModule]);
watch(() => props.bridge.state.workspaceModule, () => {
  if (scroll.value) { scroll.value.scrollTop = 0; scroll.value.scrollLeft = 0; }
}, { flush: 'post' });
let returnFocus: HTMLElement | null = null;
const requestClose = () => props.bridge.setWorkspaceOpen(false);
watch(() => props.bridge.state.workspaceOpen, (open, wasOpen) => {
  const view = panel.value;
  if (!view) return;
  if (open && !wasOpen) {
    returnFocus = view.ownerDocument.activeElement as HTMLElement | null;
  } else if (!open && wasOpen) {
    const task = props.bridge.state.workspaceModule;
    const fallback = task === 'outside' ? 'field-workers' : task === 'path' ? 'field-pack' : task === 'fabricator' || task === 'ship' ? `workspace-task-${task}` : 'field-build';
    const focused = view.ownerDocument.activeElement;
    // Do not move focus away from a navigation button the player just selected.
    if (focused && !view.contains(focused) && focused !== view.ownerDocument.body) return;
    const target = returnFocus?.isConnected && returnFocus !== view.ownerDocument.body && !view.contains(returnFocus)
      ? returnFocus : view.ownerDocument.getElementById(fallback);
    target?.focus({ preventScroll: true });
  }
}, { flush: 'post' });
const onEscape = (event: KeyboardEvent) => {
  const state = props.bridge.state;
  if (event.key !== 'Escape' || !state.workspaceOpen || state.workspaceRequired || state.dialog || state.eventActive) return;
  event.preventDefault();
  requestClose();
};
onMounted(() => panel.value?.ownerDocument.addEventListener('keydown', onEscape));
onBeforeUnmount(() => panel.value?.ownerDocument.removeEventListener('keydown', onEscape));
</script>

<template>
  <div id="native-workspace" class="native-workspace">
  <section id="native-workspace-body" ref="panel" class="native-workspace-body" :data-open="bridge.state.workspaceOpen" :data-task="bridge.state.workspaceModule" :data-required="bridge.state.workspaceRequired" :data-event-active="bridge.state.eventActive" tabindex="-1" aria-labelledby="workspace-title" :aria-hidden="!bridge.state.workspaceOpen || bridge.state.eventActive" :inert="!bridge.state.workspaceOpen || bridge.state.eventActive">
    <div class="workspace-heading">
      <div class="workspace-note"><h2 id="workspace-title">{{ bridge.state.workspaceTitle }}</h2><span id="workspace-state" class="workspace-state">{{ bridge.state.workspaceRequired ? '当前行动进行中' : taskCopy.label }}</span></div>
      <div id="flight-mode-slot" v-once></div>
      <div class="workspace-actions">
        <button id="workspace-close" :disabled="bridge.state.workspaceRequired" :aria-label="bridge.state.workspaceRequired ? '行动进行中' : '关闭当前面板'" @click="requestClose">{{ bridge.state.workspaceRequired ? '行动中' : '关闭' }} ×</button>
      </div>
    </div>
    <!-- Runtime owns this measured canvas/controls island, like the native slider below. -->
    <div id="terrain-viewport" v-once></div>
    <div id="flight-viewport" v-once></div>
    <div ref="scroll" class="workspace-scroll overflow-x-auto">
      <p v-if="taskCopy.description" class="workspace-context">{{ taskCopy.description }}</p>
      <p v-if="!bridge.state.workspaceRequired && bridge.state.buildDisabled && bridge.state.workspaceTitle === '建设与制作'" class="workspace-empty">还没有可建设的项目。先用右侧行动栏点火、搜集；解锁后，设施与制作会出现在这里。</p>
      <section class="legacy-card" :aria-label="bridge.state.workspaceModule === 'outside' ? '岗位分配' : '生存行动与城市地图'">
        <h3 v-if="bridge.state.workspaceModule === 'outside'" class="workers-heading">岗位分配</h3>
        <div class="control-index" aria-hidden="true"><span>02 / SURVIVAL CONTROL</span><span>LOCAL TERMINAL</span></div>
        <!-- The native 700px slider, generated panels and map remain one DOM island. -->
        <div id="wrapper" v-once><div id="saveNotify" role="status">已保存</div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>
      </section>
      <section v-if="bridge.state.workspaceModule === 'outside'" class="workspace-production" aria-labelledby="production-title">
        <div class="production-heading"><h3 id="production-title">生产收支</h3><span>净变化 / 每10秒</span></div>
        <p v-if="!bridge.state.production.length" class="production-empty">暂时没有持续生产。居民到来后，可以在这里安排人手。</p>
        <details v-for="resource in bridge.state.production" :key="resource.key" class="production-resource">
          <summary @mousedown.stop @keydown.stop="onEscape" @keyup.stop><span>{{ resource.label }}</span><strong :data-consuming="resource.net.startsWith('-')">{{ resource.net }}</strong><span class="production-expand">来源⌄</span></summary>
          <dl><div v-for="(source, index) in resource.sources" :key="index"><dt>{{ source.label }}</dt><dd>{{ source.rate }}</dd></div></dl>
        </details>
        <p class="production-footnote">按当前分工估算；原料不足时，对应生产会暂停。</p>
      </section>
    </div>
  </section>
  </div>
</template>
