<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import type { ButtonHelpResolver } from '../hints/types';
import { installButtonHints, type ButtonHintOverlay, type ButtonHintView } from '../hints/overlay';

const props = defineProps<{ resolve: ButtonHelpResolver }>();
const hint = shallowRef<ButtonHintView | null>(null);
const tooltip = shallowRef<HTMLElement | null>(null);
let overlay: ButtonHintOverlay | undefined;
onMounted(() => {
  overlay = installButtonHints({ resolve: (target, title) => props.resolve(target, title), onChange: value => { hint.value = value; } });
});
watch([tooltip, () => hint.value?.help, () => hint.value?.portal], ([element]) => overlay?.setPopupElement(element), { flush: 'post' });
onBeforeUnmount(() => overlay?.dispose());
</script>

<template>
  <Teleport v-if="hint" :to="hint.portal">
    <div :id="hint.id" ref="tooltip" class="game-button-hint" role="tooltip" :data-placement="hint.placement"
      :style="{ position: 'fixed', pointerEvents: 'none', left: hint.left + 'px', top: hint.top + 'px', maxWidth: hint.maxWidth + 'px', maxHeight: hint.maxHeight + 'px' }">
      <strong class="game-button-hint__title">{{ hint.help.title }}</strong>
      <p class="game-button-hint__description">{{ hint.help.description }}</p>
      <ul v-if="hint.help.details?.length" class="game-button-hint__details"><li v-for="(detail, index) in hint.help.details" :key="index">{{ detail }}</li></ul>
    </div>
  </Teleport>
</template>
