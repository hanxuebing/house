<script setup lang="ts">
import { message, type MessageId } from '@district17/survival-engine';
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId, ...values: Array<string | number>) => message(props.bridge.state.locale, id, ...values);
const { element: dialog, onClose } = useTerminalDialog('sound', props.bridge);
</script>

<template>
  <dialog id="sound-dialog" ref="dialog" class="sound-dialog" aria-labelledby="sound-title" aria-describedby="sound-description" @close="onClose" @cancel="onClose">
    <div class="dialog-heading">
      <h2 id="sound-title">{{ t('ui.dialog.sound.title') }}</h2>
      <button id="sound-close" type="button" :aria-label="t('ui.dialog.sound.mute')" @click="bridge.setSoundEnabled(false)">×</button>
    </div>
    <p id="sound-description">{{ t('ui.dialog.sound.description', t('ui.menu.title')) }}</p>
    <p class="small">{{ t('ui.dialog.sound.preference') }}</p>
    <div class="sound-actions">
      <button id="sound-enable" type="button" autofocus @click="bridge.setSoundEnabled(true)">{{ t('ui.dialog.sound.enable') }}</button>
      <button id="sound-silent" type="button" @click="bridge.setSoundEnabled(false)">{{ t('ui.dialog.sound.mute') }}</button>
    </div>
  </dialog>
</template>
