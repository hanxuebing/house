<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import { message, type Locale, type MessageId } from '@district17/survival-engine';
import type { ButtonHelpResolver } from '../hints/types';
import { installButtonHints, type ButtonHintOverlay, type ButtonHintView } from '../hints/overlay';

const props = withDefaults(defineProps<{ resolve: ButtonHelpResolver; locale?: Locale }>(), { locale: 'zh-Hans' });
const t = (id: MessageId, ...values: Array<string | number>) => message(props.locale, id, ...values);
const hint = shallowRef<ButtonHintView | null>(null);
const tooltip = shallowRef<HTMLElement | null>(null);
const shortage = computed(() => hint.value?.help.costs?.filter(cost => (cost.missing ?? 0) > 0) ?? []);
const reasons = computed(() => hint.value?.help.unavailableReasons ?? []);
const details = computed(() => (hint.value?.help.details ?? []).filter(line => {
  const kind = hint.value?.help.detailKinds?.[line];
  return !(kind === 'cost' && hint.value?.help.costs?.length || (kind === 'reason' || kind === 'warning') && reasons.value.length);
}));
const joinedReasons = computed(() => reasons.value.join(t('hint.list.separator')));
const combatCosts = computed(() => (hint.value?.help.costs ?? []).map(cost => (cost.missing ?? 0) > 0
  ? t('hint.layer.costMissing', cost.label, cost.required, cost.available ?? '—', cost.missing ?? 0)
  : t('hint.layer.cost', cost.label, cost.required, cost.available ?? '—')).join(t('hint.list.separator')));
const shortages = computed(() => shortage.value.map(cost => t('hint.layer.shortageItem', cost.label, cost.missing ?? 0)).join(t('hint.list.separator')));
let overlay: ButtonHintOverlay | undefined;
onMounted(() => {
  overlay = installButtonHints({ resolve: (target, title) => props.resolve(target, title), onChange: value => { hint.value = value; } });
});
watch([tooltip, () => hint.value?.help, () => hint.value?.portal], ([element]) => {
  // The top layer keeps hints clear of dialog clipping and entry transforms.
  if (hint.value?.mode !== 'combat' && element && typeof element.showPopover === 'function' && !element.matches(':popover-open')) element.showPopover();
  overlay?.setPopupElement(hint.value?.mode === 'combat' ? null : element);
}, { flush: 'post' });
onBeforeUnmount(() => overlay?.dispose());
</script>

<template>
  <Teleport v-if="hint" :to="hint.portal">
    <div v-if="hint.mode === 'combat'" :id="hint.id" class="combat-action-help" role="tooltip">
      <strong>{{ hint.help.title }}</strong>
      <span v-if="reasons.length" class="event-disabled-reasons"> · {{ t('hint.layer.unavailable', joinedReasons) }}</span>
      <span v-if="hint.help.costs?.length" class="combat-action-help__costs" :class="{ 'event-disabled-reasons': shortage.length > 0 }"> · {{ t('hint.layer.costs', combatCosts) }}</span>
      <span v-if="details.length" class="combat-action-help__state"> · {{ details.join(' ') }}</span>
      <span> · {{ hint.help.description }}</span>
    </div>
    <div v-else :id="hint.id" ref="tooltip" class="game-button-hint" role="tooltip" popover="manual" :data-placement="hint.placement" :data-shortage="shortage.length > 0"
      :style="{ position: 'fixed', pointerEvents: 'none', left: hint.left + 'px', top: hint.top + 'px', maxWidth: hint.maxWidth + 'px', maxHeight: hint.maxHeight + 'px' }">
      <strong class="game-button-hint__title">{{ hint.help.title }}</strong>
      <p v-if="reasons.length" class="event-disabled-reasons game-button-hint__unavailable">{{ t('hint.layer.unavailable', joinedReasons) }}</p>
      <p v-if="hint.help.description" class="game-button-hint__description">{{ hint.help.description }}</p>
      <table v-if="hint.help.costs?.length" class="game-button-hint__costs" :aria-label="t('hint.layer.inventory')">
        <thead><tr><th scope="col">{{ t('hint.layer.resource') }}</th><th scope="col">{{ t('hint.layer.required') }}</th><th scope="col">{{ t('hint.layer.available') }}</th><th scope="col">{{ t('hint.layer.missing') }}</th></tr></thead>
        <tbody><tr v-for="(cost, index) in hint.help.costs" :key="cost.key ?? index" :data-missing="(cost.missing ?? 0) > 0"><th scope="row">{{ cost.label }}</th><td>{{ cost.required }}</td><td>{{ cost.available ?? '—' }}</td><td>{{ (cost.missing ?? 0) > 0 ? cost.missing : '—' }}</td></tr></tbody>
      </table>
      <p v-if="shortage.length && !reasons.length" class="game-button-hint__shortage">{{ t('hint.detail.shortages', shortages) }}</p>
      <ul v-if="details.length" class="game-button-hint__details">
        <li v-for="(detail, index) in details" :key="index" :data-kind="hint.help.detailKinds?.[detail]">{{ detail }}</li>
      </ul>
    </div>
  </Teleport>
</template>
