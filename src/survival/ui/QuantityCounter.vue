<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{ value: string; motion: boolean }>();
const previous = ref(props.value);
const flipping = ref(false);
const revision = ref(0);

watch([() => props.value, () => props.motion], ([value, motion], [before]) => {
  previous.value = before;
  flipping.value = motion && value !== before && value !== '—' && before !== '—';
  revision.value++;
});

const finish = (event: AnimationEvent) => {
  if (event.animationName === 'quantity-reveal') flipping.value = false;
};
</script>

<template>
  <output class="quantity-counter" :aria-label="value" :data-flipping="flipping" :data-previous="previous">
    <span :key="revision" class="quantity-counter__flip" aria-hidden="true" :data-previous="previous" @animationend="finish"><span class="quantity-counter__value">{{ value }}</span></span>
  </output>
</template>
