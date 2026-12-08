<script setup lang="ts">
import { message, recordButtonResult, type MessageId } from '@district17/survival-engine';
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';

const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId) => message(props.bridge.state.locale, id);
const { element: dialog, onClose } = useTerminalDialog('restart', props.bridge);
</script>

<template>
  <dialog id="restart-dialog" ref="dialog" class="eventPanel restart-dialog" aria-labelledby="restart-title" aria-describedby="restart-question" @close="onClose" @cancel="onClose">
    <h2 id="restart-title" class="eventTitle">{{ t('ui.dialog.restart.title') }}</h2>
    <div class="restart-description"><p id="restart-question">{{ t('ui.dialog.restart.question') }}</p></div>
    <div class="restart-actions">
      <button id="restart-confirm" class="button" @click="recordButtonResult($event, bridge.confirmRestart())">{{ t('ui.dialog.answer.yes') }}</button>
      <button id="restart-cancel" class="button" autofocus @click="recordButtonResult($event, bridge.closeDialog('restart'))">{{ t('ui.dialog.answer.no') }}</button>
    </div>
  </dialog>
</template>
