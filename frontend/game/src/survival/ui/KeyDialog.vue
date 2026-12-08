<script setup lang="ts">
import { message, recordButtonResult, type MessageId } from '@district17/survival-engine';
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId, ...values: Array<string | number>) => message(props.bridge.state.locale, id, ...values);
const { element: dialog, onClose } = useTerminalDialog('key', props.bridge);
const changeDraft = (event: Event) => props.bridge.setKeyDraft((event.currentTarget as HTMLInputElement).value);
const checkKey = (event: MouseEvent) => {
  const result = props.bridge.checkKey();
  recordButtonResult(event, result);
  return result;
};
</script>

<template>
  <dialog id="key-dialog" ref="dialog" aria-labelledby="key-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="key-title">{{ t('ui.dialog.key.title') }}</h2><button :aria-label="t('ui.common.close')">×</button></form>
    <p>{{ t('ui.dialog.key.description') }}</p>
    <label for="port-api-key">{{ t('ui.dialog.key.field') }}</label>
    <input id="port-api-key" class="w-full" type="password" autocomplete="off" spellcheck="false" :value="bridge.state.key.draft" :placeholder="t(bridge.state.key.configured ? 'ui.dialog.key.replacePlaceholder' : 'ui.dialog.key.placeholder')" @input="changeDraft">
    <p class="small">{{ t('ui.dialog.key.details', t('ui.dialog.key.enable')) }}</p>
    <p id="key-status" role="status">{{ bridge.state.key.status }}</p>
    <div class="actions">
      <button id="key-apply" :disabled="!bridge.state.key.canApply" @click="recordButtonResult($event, bridge.applyKey())">{{ t(bridge.state.key.configured && !bridge.state.key.canApply ? 'ui.dialog.key.enabled' : 'ui.dialog.key.enable') }}</button>
      <button id="key-check" :disabled="bridge.state.key.checking || (!bridge.state.key.draft.trim() && !bridge.state.key.configured)" @click="checkKey">{{ t(bridge.state.key.checking ? 'ui.dialog.key.checking' : 'ui.dialog.key.check') }}</button>
      <button id="key-clear" @click="recordButtonResult($event, bridge.clearKey())">{{ t('ui.dialog.key.clear') }}</button><form method="dialog"><button>{{ t('ui.common.close') }}</button></form>
    </div>
  </dialog>
</template>
