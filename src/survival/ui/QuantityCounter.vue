<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { showQuantityChange } from './quantity-change';

const props = defineProps<{ value: string; motion: boolean }>();
const element = ref<HTMLOutputElement>();
let hideChange: (() => void) | undefined;
const previous = ref(props.value);
const flipping = ref(false);
const revision = ref(0);

watch([() => props.value, () => props.motion], ([value, motion], [before]) => {
  previous.value = before;
  flipping.value = motion && value !== before && value !== '—' && before !== '—';
  revision.value++;
});

const numberOf = (value: string): number | null => {
  const plain = value.replace(/[,，]/g, '').trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(plain)) return null;
  const number = Number(plain);
  return Number.isFinite(number) ? number : null;
};
watch(() => props.value, (value, before) => {
  const next = numberOf(value), prior = numberOf(before);
  if (next === null || prior === null) { hideChange?.(); return; }
  const delta = next - prior;
  if (!delta || !element.value) return;
  hideChange?.();
  hideChange = showQuantityChange(element.value, delta, 1000);
}, { flush: 'post' });
onBeforeUnmount(() => hideChange?.());

const finish = (event: AnimationEvent) => {
  if (event.animationName === 'quantity-reveal') flipping.value = false;
};
</script>

<template>
  <output ref="element" class="quantity-counter" :aria-label="value" :data-flipping="flipping" :data-previous="previous">
    <span :key="revision" class="quantity-counter__flip" aria-hidden="true" :data-previous="previous" @animationend="finish"><span class="quantity-counter__value">{{ value }}</span></span>
  </output>
</template>
