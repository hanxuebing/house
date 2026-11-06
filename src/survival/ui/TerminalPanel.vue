<script setup lang="ts">
import ActionButton from './ActionButton.vue';
import type { QuickActionId, SurvivalUiController } from './types';
defineProps<{ bridge: SurvivalUiController }>();
const campActions: QuickActionId[] = ['fire', 'gather', 'traps'];
</script>

<template>
  <aside id="field-console" class="study-console min-w-0" aria-label="街区终端与常用行动">
    <div class="console-title">
      <h2>营地</h2>
      <div class="console-subline"><span id="field-mode">{{ bridge.state.mode }}</span><span id="camp-count">{{ bridge.state.population }}</span></div>
    </div>
    <div class="field-actions" role="group" aria-label="营地行动">
      <ActionButton v-for="id in campActions" :key="id" :action-id="id" :action="bridge.state.actions[id]" @activate="(id) => bridge.performAction(id)" />
    </div>
    <div class="field-links" role="group" aria-label="管理与整备">
      <button id="field-build" aria-haspopup="dialog" aria-controls="native-workspace-body" :disabled="bridge.state.buildDisabled" @click="bridge.performAction('build')">建设</button>
      <button id="field-workers" aria-haspopup="dialog" aria-controls="native-workspace-body" :disabled="bridge.state.workersDisabled" @click="bridge.performAction('workers')">分工</button>
      <button id="field-pack" aria-haspopup="dialog" aria-controls="native-workspace-body" :disabled="bridge.state.actions.pack.disabled" @click="bridge.performAction('pack')">{{ bridge.state.actions.pack.label }}</button>
    </div>
    <details class="console-system">
      <summary>更多</summary>
      <div class="console-tools">
        <button id="port-intel" :hidden="!bridge.state.intel.visible" aria-haspopup="dialog" @click="bridge.openDialog('intel')">情报记录</button>
        <button id="port-key" aria-haspopup="dialog" @click="bridge.openDialog('key')">Jev · 可选</button>
      </div>
      <div id="terminal-menu-slot" v-once></div>
    </details>
  </aside>
</template>
