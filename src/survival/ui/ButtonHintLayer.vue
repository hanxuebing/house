<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import type { ButtonHelpResolver } from '../hints/types';
import { installButtonHints, type ButtonHintOverlay, type ButtonHintView } from '../hints/overlay';

const props = defineProps<{ resolve: ButtonHelpResolver }>();
const hint = shallowRef<ButtonHintView | null>(null);
const tooltip = shallowRef<HTMLElement | null>(null);
const shortage = computed(() => hint.value?.help.costs?.filter(cost => (cost.missing ?? 0) > 0) ?? []);
const reasons = computed(() => hint.value?.help.unavailableReasons ?? []);
const details = computed(() => (hint.value?.help.details ?? []).filter(line =>
  (!hint.value?.help.costs?.length || !/^(费用|物资不足)[:：]/.test(line)) &&
  (!reasons.value.length || !/^(冷却中|物资不足|当前暂不可用|已达到|已拥有)/.test(line))));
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
      <span v-if="reasons.length" class="event-disabled-reasons"> · 不可用：{{ reasons.join('；') }}</span>
      <span v-if="hint.help.costs?.length" class="combat-action-help__costs" :class="{ 'event-disabled-reasons': shortage.length > 0 }"> · 消耗：{{ hint.help.costs.map(cost => `${cost.label}×${cost.required}（现有${cost.available ?? '—'}${(cost.missing ?? 0) > 0 ? `，还缺${cost.missing}` : ''}）`).join('；') }}</span>
      <span v-if="details.length" class="combat-action-help__state"> · {{ details.join(' ') }}</span>
      <span> · {{ hint.help.description }}</span>
    </div>
    <div v-else :id="hint.id" ref="tooltip" class="game-button-hint" role="tooltip" popover="manual" :data-placement="hint.placement" :data-shortage="shortage.length > 0"
      :style="{ position: 'fixed', pointerEvents: 'none', left: hint.left + 'px', top: hint.top + 'px', maxWidth: hint.maxWidth + 'px', maxHeight: hint.maxHeight + 'px' }">
      <strong class="game-button-hint__title">{{ hint.help.title }}</strong>
      <p v-if="reasons.length" class="event-disabled-reasons game-button-hint__unavailable">不可用：{{ reasons.join('；') }}</p>
      <p v-if="hint.help.description" class="game-button-hint__description">{{ hint.help.description }}</p>
      <table v-if="hint.help.costs?.length" class="game-button-hint__costs" aria-label="本次消耗与当前库存">
        <thead><tr><th scope="col">材料</th><th scope="col">消耗</th><th scope="col">现有</th><th scope="col">还缺</th></tr></thead>
        <tbody><tr v-for="(cost, index) in hint.help.costs" :key="cost.key ?? index" :data-missing="(cost.missing ?? 0) > 0"><th scope="row">{{ cost.label }}</th><td>{{ cost.required }}</td><td>{{ cost.available ?? '—' }}</td><td>{{ (cost.missing ?? 0) > 0 ? cost.missing : '—' }}</td></tr></tbody>
      </table>
      <p v-if="shortage.length && !reasons.length" class="game-button-hint__shortage">物资不足：{{ shortage.map(cost => `${cost.label}还缺${cost.missing}`).join('；') }}。</p>
      <ul v-if="details.length" class="game-button-hint__details"><li v-for="(detail, index) in details" :key="index">{{ detail }}</li></ul>
    </div>
  </Teleport>
</template>
