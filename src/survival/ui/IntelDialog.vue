<script setup lang="ts">
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('intel', props.bridge);
</script>

<template>
  <dialog id="intel-dialog" ref="dialog" aria-labelledby="intel-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="intel-title">城市情报</h2><button aria-label="关闭">×</button></form>
    <p id="intel-status">{{ bridge.state.intel.status }}</p>
    <ol id="intel-list"><li v-for="report in bridge.state.intel.reports" :key="report.id">{{ report.text }}</li></ol>
    <form method="dialog"><button>收起记录</button></form>
  </dialog>
</template>
