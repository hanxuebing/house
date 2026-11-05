<script setup lang="ts">
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';

const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('restart', props.bridge);
</script>

<template>
  <dialog id="restart-dialog" ref="dialog" class="eventPanel restart-dialog" aria-labelledby="restart-title" aria-describedby="restart-question" @close="onClose" @cancel="onClose">
    <h2 id="restart-title" class="eventTitle">重开？</h2>
    <div class="restart-description"><p id="restart-question">重开游戏？</p></div>
    <div class="restart-actions">
      <button id="restart-confirm" class="button" @click="bridge.confirmRestart()">是</button>
      <button id="restart-cancel" class="button" autofocus @click="bridge.closeDialog('restart')">否</button>
    </div>
  </dialog>
</template>
