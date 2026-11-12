<script setup lang="ts">
import { computed } from 'vue';
import { message, recordButtonResult, type MessageId } from '@district17/survival-engine';
import type { SurvivalUiController } from './types';
import { ROUTE_COST } from '../domain/interactions';
import type { InteractionAction, RoutePayment } from '../domain/types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('resident', props.bridge);
const usesJev = computed(() => props.bridge.state.key.available && props.bridge.state.key.connected);
const t = (id: MessageId, ...values: Array<string | number>) => message(props.bridge.state.locale, id, ...values);
const changeProposal = (event: Event) => props.bridge.setProposal((event.currentTarget as HTMLTextAreaElement).value);
const interact = (event: MouseEvent, action: InteractionAction, payment?: RoutePayment) => {
  const result = props.bridge.interact(action, payment);
  recordButtonResult(event, result);
  return result;
};
</script>

<template>
  <dialog id="resident-dialog" ref="dialog" aria-labelledby="resident-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="resident-title">{{ bridge.state.resident.title }}</h2><button :aria-label="t('ui.common.close')">×</button></form>
    <p id="resident-description">{{ bridge.state.resident.description }}</p>
    <p id="resident-memory" class="resident-memory" tabindex="0" :aria-label="t('ui.resident.memory')">{{ bridge.state.resident.memory }}</p>
    <details v-if="usesJev" class="resident-proposal-options">
      <summary aria-controls="resident-proposal-fields">{{ t('ui.resident.proposal') }}<span>{{ t('ui.resident.assistance') }}</span></summary>
      <div id="resident-proposal-fields">
        <p id="resident-proposal-mode" class="small">{{ t('ui.resident.mode') }}</p>
        <label for="resident-proposal">{{ t('ui.resident.proposalLabel') }}</label>
        <textarea id="resident-proposal" class="w-full" maxlength="240" aria-describedby="resident-proposal-mode resident-proposal-help" :placeholder="t('ui.resident.proposalExample', ROUTE_COST.wood)" :value="bridge.state.resident.proposal" :disabled="bridge.state.resident.busy" @input="changeProposal"></textarea>
        <p id="resident-proposal-help" class="small">{{ t('ui.resident.proposalHelp') }}</p>
      </div>
    </details>
    <div class="resident-actions">
      <button data-resident-action="offer" :disabled="bridge.state.resident.busy" @click="interact($event, 'offer')">{{ t('ui.resident.offer') }}</button>
      <button data-resident-action="explain" :disabled="bridge.state.resident.busy" @click="interact($event, 'explain')">{{ t('ui.resident.explain') }}</button>
      <button v-if="usesJev" data-resident-action="scout" :disabled="bridge.state.resident.busy" @click="interact($event, 'scout')">{{ t('ui.resident.scout') }}</button>
      <fieldset v-else class="resident-route-options">
        <legend>{{ t('ui.resident.scout') }}</legend>
        <div class="resident-actions">
          <button data-resident-action="scout" data-resident-payment="food" :disabled="bridge.state.resident.busy" @click="interact($event, 'scout', 'food')">{{ t('ui.resident.food', ROUTE_COST.food) }}</button>
          <button data-resident-action="scout" data-resident-payment="wood" :disabled="bridge.state.resident.busy" @click="interact($event, 'scout', 'wood')">{{ t('ui.resident.wood', ROUTE_COST.wood) }}</button>
        </div>
      </fieldset>
      <button data-resident-action="followup" :class="{ 'resident-action-wide': !usesJev }" :disabled="bridge.state.resident.busy" @click="interact($event, 'followup')">{{ t('ui.resident.followup') }}</button>
    </div>
    <p id="resident-result" role="status" tabindex="0" :aria-label="t('ui.resident.result')">{{ bridge.state.resident.result }}</p>
    <button id="resident-leave" class="quiet-button" @click="recordButtonResult($event, bridge.closeDialog('resident'))">{{ bridge.state.resident.busy ? t('ui.resident.end') : bridge.state.dialog === 'resident' ? t('ui.resident.return') : t('ui.resident.leave') }}</button>
    <p class="small">{{ t('ui.resident.settlement') }}</p>
  </dialog>
</template>
