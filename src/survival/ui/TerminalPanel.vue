<script setup lang="ts">
import ActionButton from './ActionButton.vue';
import type { QuickActionId, SurvivalUiController } from './types';
defineProps<{ bridge: SurvivalUiController }>();
const actionIds: QuickActionId[] = ['fire', 'gather', 'traps', 'pack'];
</script>

<template>
  <aside id="field-console" class="study-console min-w-0" aria-label="街区终端与常用行动">
    <div class="console-title">
      <span class="console-kicker">PLATE B / PERSONAL TERMINAL</span><h2>DISTRICT 17</h2>
      <div class="console-subline"><span id="field-mode">{{ bridge.state.mode }}</span><span id="camp-count">{{ bridge.state.population }}</span></div>
    </div>
    <p class="console-section-label">01 / 常用行动</p>
    <div class="field-actions" aria-label="常用行动">
      <ActionButton v-for="id in actionIds" :key="id" :action-id="id" :action="bridge.state.actions[id]" @activate="(id) => bridge.performAction(id)" />
    </div>
    <div class="field-links">
      <button id="field-build" :disabled="bridge.state.buildDisabled" @click="bridge.performAction('build')">建设</button>
      <button id="field-workers" :disabled="bridge.state.workersDisabled" @click="bridge.performAction('workers')">街区 / 分工</button>
      <button id="field-open-workspace" @click="bridge.performAction('workspace')">完整操作台 →</button>
    </div>
    <nav class="console-tools" aria-label="终端工具">
      <p class="console-section-label">02 / 记录与设置</p>
      <button id="field-open-full" @click="bridge.performAction('workspace')">完整操作台</button>
      <button id="port-intel" :hidden="!bridge.state.intel.visible" @click="bridge.openDialog('intel')">情报记录</button>
      <div class="console-tool-pair"><button id="port-settings" @click="bridge.openDialog('display')">显示</button><button id="port-key" @click="bridge.openDialog('key')">Jev · 可选</button></div>
    </nav>
    <div class="console-system"><p class="console-section-label">03 / 存档与系统</p><div id="terminal-menu-slot" v-once></div></div>
  </aside>
</template>
