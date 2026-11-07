<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps<{ value: string; motion: boolean }>();
const element = ref<HTMLOutputElement>();
let change: HTMLElement | undefined;
let changeTimer: number | undefined;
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
const hideChange = () => {
  const doc = element.value?.ownerDocument, view = doc?.defaultView;
  if (changeTimer !== undefined) view?.clearTimeout(changeTimer);
  changeTimer = undefined; change?.remove(); change = undefined;
  doc?.removeEventListener('scroll', hideChange, true);
  view?.removeEventListener('resize', hideChange);
  doc?.removeEventListener('visibilitychange', hideWhenHidden);
};
const hideWhenHidden = () => { if (element.value?.ownerDocument.hidden) hideChange(); };
watch(() => props.value, (value, before) => {
  const next = numberOf(value), prior = numberOf(before);
  if (next === null || prior === null) { hideChange(); return; }
  const delta = next - prior;
  if (!delta || !element.value) return;
  const doc = element.value.ownerDocument, view = doc.defaultView;
  const bounds = element.value.getBoundingClientRect();
  if (!view || !bounds.width || !bounds.height) return;
  hideChange();
  change = doc.createElement('span'); change.className = 'quantity-change';
  change.dataset.direction = delta > 0 ? 'increase' : 'decrease';
  change.textContent = `${delta > 0 ? '+' : '-'}${Math.abs(delta).toLocaleString('zh-CN')}`;
  change.setAttribute('aria-hidden', 'true'); change.setAttribute('popover', 'manual');
  change.style.left = `${bounds.right}px`; change.style.top = `${Math.max(20, bounds.top - 3)}px`;
  doc.body.append(change);
  if (typeof change.showPopover === 'function') change.showPopover();
  changeTimer = view.setTimeout(hideChange, 1000);
  doc.addEventListener('scroll', hideChange, { capture: true, passive: true });
  view.addEventListener('resize', hideChange);
  doc.addEventListener('visibilitychange', hideWhenHidden);
}, { flush: 'post' });
onBeforeUnmount(hideChange);

const finish = (event: AnimationEvent) => {
  if (event.animationName === 'quantity-reveal') flipping.value = false;
};
</script>

<template>
  <output ref="element" class="quantity-counter" :aria-label="value" :data-flipping="flipping" :data-previous="previous">
    <span :key="revision" class="quantity-counter__flip" aria-hidden="true" :data-previous="previous" @animationend="finish"><span class="quantity-counter__value">{{ value }}</span></span>
  </output>
</template>
