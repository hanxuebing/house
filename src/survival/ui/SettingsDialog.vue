<script setup lang="ts">
import { message, type MessageId } from '@district17/survival-engine';
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId) => message(props.bridge.state.locale, id);
const { element: dialog, onClose } = useTerminalDialog('display', props.bridge);
const changeFlag = (key: 'ascii' | 'motion', event: Event) => {
  props.bridge.setDisplay({ [key]: (event.currentTarget as HTMLInputElement).checked });
};
const changeBackground = (event: Event) => props.bridge.setDisplay({ background: Number((event.currentTarget as HTMLInputElement).value) });
</script>

<template>
  <dialog id="display-dialog" ref="dialog" aria-labelledby="display-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="display-title">{{ t('ui.dialog.display.title') }}</h2><button :aria-label="t('ui.common.close')">×</button></form>
    <label class="port-setting">{{ t('hint.display.ascii.title') }}<input id="port-ascii" type="checkbox" :checked="bridge.state.display.ascii" @change="changeFlag('ascii', $event)"></label>
    <label class="port-setting">{{ t('hint.display.motion.title') }}<input id="port-motion" type="checkbox" :checked="bridge.state.display.motion" @change="changeFlag('motion', $event)"></label>
    <label class="port-setting">{{ t('hint.display.background.title') }}<input id="port-background" type="range" min="0" max="0.18" step=".01" :value="bridge.state.display.background" @input="changeBackground"></label>
    <p class="small">{{ t('ui.dialog.display.description') }}</p>
    <form method="dialog"><button>{{ t('hint.dialog.return.title') }}</button></form>
  </dialog>
</template>
