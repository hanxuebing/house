<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import type { ButtonHelpResolver } from '../hints/types';
import { installButtonHints, type ButtonHintOverlay, type ButtonHintView } from '../hints/overlay';

const props = defineProps<{ resolve: ButtonHelpResolver }>();
const hint = shallowRef<ButtonHintView | null>(null);
const tooltip = shallowRef<HTMLElement | null>(null);
const shortage = computed(() => hint.value?.help.costs?.filter(cost => (cost.missing ?? 0) > 0) ?? []);
const details = computed(() => (hint.value?.help.details ?? []).filter(line => !hint.value?.help.costs?.length || !/^(费用|物资不足)[:：]/.test(line)));
let overlay: ButtonHintOverlay | undefined;
onMounted(() => {
  overlay = installButtonHints({ resolve: (target, title) => props.resolve(target, title), onChange: value => { hint.value = value; } });
});
watch([tooltip, () => hint.value?.help, () => hint.value?.portal], ([element]) => {
  // The top layer keeps hints clear of dialog clipping and entry transforms.
  if (element && typeof element.showPopover === 'function' && !element.matches(':popover-open')) element.showPopover();
  overlay?.setPopupElement(element);
}, { flush: 'post' });
onBeforeUnmount(() => overlay?.dispose());
</script>

<template>
  <Teleport v-if="hint" :to="hint.portal">
    <div :id="hint.id" ref="tooltip" class="game-button-hint" role="tooltip" popover="manual" :data-placement="hint.placement" :data-shortage="shortage.length > 0"
      :style="{ position: 'fixed', pointerEvents: 'none', left: hint.left + 'px', top: hint.top + 'px', maxWidth: hint.maxWidth + 'px', maxHeight: hint.maxHeight + 'px' }">
      <strong class="game-button-hint__title">{{ hint.help.title }}</strong>
      <p class="game-button-hint__description">{{ hint.help.description }}</p>
      <table v-if="hint.help.costs?.length" class="game-button-hint__costs" aria-label="本次消耗与当前库存">
        <thead><tr><th scope="col">材料</th><th scope="col">消耗</th><th scope="col">现有</th><th scope="col">还缺</th></tr></thead>
        <tbody><tr v-for="(cost, index) in hint.help.costs" :key="cost.key ?? index" :data-missing="(cost.missing ?? 0) > 0"><th scope="row">{{ cost.label }}</th><td>{{ cost.required }}</td><td>{{ cost.available ?? '—' }}</td><td>{{ (cost.missing ?? 0) > 0 ? cost.missing : '—' }}</td></tr></tbody>
      </table>
      <p v-if="shortage.length" class="game-button-hint__shortage">物资不足：{{ shortage.map(cost => `${cost.label}还缺${cost.missing}`).join('；') }}。</p>
      <ul v-if="details.length" class="game-button-hint__details"><li v-for="(detail, index) in details" :key="index">{{ detail }}</li></ul>
    </div>
  </Teleport>
</template>
