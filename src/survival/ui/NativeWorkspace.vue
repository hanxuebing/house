<script setup lang="ts">
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const onToggle = (event: Event) => {
  const details = event.currentTarget as HTMLDetailsElement;
  const open = details.open;
  if (open !== props.bridge.state.workspaceOpen) props.bridge.setWorkspaceOpen(open);
  // Required map/event panels reject collapse without changing reactive state.
  // Restore this component's native property when Vue has no changed prop to patch.
  if (details.open !== props.bridge.state.workspaceOpen) details.open = props.bridge.state.workspaceOpen;
};
</script>

<template>
  <details id="native-workspace" class="native-workspace" :open="bridge.state.workspaceOpen" @toggle="onToggle">
    <summary><span>完整操作台 <small>建设 / 分工 / 背包 / 地图</small></span><span id="workspace-state" class="workspace-state">{{ bridge.state.workspaceStatus }}</span></summary>
  </details>
  <section id="native-workspace-body" class="native-workspace-body" tabindex="-1" aria-label="完整生存操作台" :aria-hidden="!bridge.state.workspaceOpen" :inert="!bridge.state.workspaceOpen">
    <div class="workspace-heading"><p class="workspace-note">完整操作台 · 建设 / 分工 / 背包 / 地图<br><small>方向键 / WASD 探索地图 · 长列表可用滚轮或键盘翻阅</small></p><div id="terrain-mode-slot" v-once></div><button :disabled="bridge.state.workspaceStatus === '当前行动进行中'" @click="bridge.setWorkspaceOpen(false)">返回街区 ×</button></div>
    <!-- Runtime owns this measured canvas/controls island, like the native slider below. -->
    <div id="terrain-viewport" v-once></div>
    <div class="workspace-scroll overflow-x-auto">
      <section class="legacy-card" aria-label="生存行动与城市地图">
        <div class="control-index" aria-hidden="true"><span>02 / SURVIVAL CONTROL</span><span>LOCAL TERMINAL</span></div>
        <!-- The native 700px slider, generated panels and map remain one DOM island. -->
        <div id="wrapper" v-once><div id="saveNotify" role="status">已保存</div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>
      </section>
    </div>
  </section>
</template>
