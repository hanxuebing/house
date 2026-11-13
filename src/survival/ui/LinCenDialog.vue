<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import { message, recordButtonResult, term, type MessageId } from '@district17/survival-engine';
import { LIN_CEN_ART, LIN_CEN_CHOICES, type LinCenChoice } from '../domain/lin-cen';
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';

const props = defineProps<{ bridge: SurvivalUiController; marker?: HTMLButtonElement; scale: number }>();
const { element: dialog, onClose } = useTerminalDialog('linCen', props.bridge, () => !props.bridge.state.eventActive);
const scroll = ref<HTMLElement>();
const focusTarget = ref<HTMLElement>();
const placement = ref<CSSProperties>();
const view = computed(() => props.bridge.state.linCen.view);
const t = (id: MessageId, ...values: Array<string | number>) => message(props.bridge.state.locale, id, ...values);
const speaker = computed(() => view.value ? term(view.value.speaker, props.bridge.state.locale) : '');
const reply = (event: MouseEvent, choice: LinCenChoice) => recordButtonResult(event, props.bridge.answerLinCen(choice));
const advance = (event: MouseEvent) => recordButtonResult(event, props.bridge.continueLinCen());
const close = (event: Event) => {
  if (!props.bridge.state.eventActive) recordButtonResult(event, props.bridge.closeDialog('linCen'));
};

function placeDialog() {
  if (!props.marker || !view.value) return;
  const bounds = props.marker.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.bottom;
  const scale = props.scale;
  const stageLeft = (window.innerWidth - 1600 * scale) / 2;
  const stageTop = (window.innerHeight - 900 * scale) / 2;
  const margin = 12 * scale, gap = 15 * scale, width = 610;
  const left = Math.max(stageLeft + margin, Math.min(x - 80 * scale, stageLeft + (1600 - width) * scale - margin));
  const above = y - stageTop >= 280 * scale;
  placement.value = {
    left: left + 'px', width: width + 'px',
    top: above ? 'auto' : y + gap + 'px', bottom: above ? window.innerHeight - y + gap + 'px' : 'auto',
    transformOrigin: above ? 'left bottom' : 'left top',
    '--lin-cen-height': ((above ? y - stageTop : stageTop + 900 * scale - y) - gap - margin) / scale + 'px',
    '--lin-cen-tail': (x - left) / scale + 'px',
    '--lin-cen-tail-top': above ? 'auto' : '-7px',
    '--lin-cen-tail-bottom': above ? '-7px' : 'auto',
    '--lin-cen-tail-turn': above ? '45deg' : '225deg',
  };
}

watch([() => props.scale, () => props.marker, () => props.bridge.state.linCen.anchor, view], placeDialog, { flush: 'post' });
watch([() => view.value?.id, () => view.value?.response, () => props.bridge.state.eventActive], async ([id, response, eventActive], [previousId, previousResponse]) => {
  const newLine = id !== previousId || response !== previousResponse;
  await nextTick();
  if (newLine && scroll.value) scroll.value.scrollTop = 0;
  if (!eventActive && dialog.value?.open && (newLine || !dialog.value.contains(document.activeElement))) {
    focusTarget.value?.focus({ preventScroll: true });
  }
});
onMounted(() => window.addEventListener('resize', placeDialog));
onBeforeUnmount(() => window.removeEventListener('resize', placeDialog));
</script>

<template>
  <dialog id="lin-cen-dialog" ref="dialog" class="lin-cen-dialog" :style="[placement, { '--stage-scale': scale }]" :data-anchored="!!placement" aria-labelledby="lin-cen-name"
    @close="onClose" @cancel.prevent="close" @click.self="close">
    <div v-if="view" ref="scroll" class="lin-cen-scroll">
      <div class="lin-cen-portrait">
        <img :key="view.portrait" :src="LIN_CEN_ART + view.portrait + '.webp'" alt="" width="432" height="432">
      </div>
      <div class="lin-cen-content">
        <header>
          <h2 id="lin-cen-name">{{ speaker }}</h2>
          <div class="lin-cen-controls">
            <button type="button" role="switch" :aria-label="t('ui.menu.gameSound')" :aria-checked="bridge.state.sound.enabled" @click="bridge.setSoundEnabled(!bridge.state.sound.enabled)">
              {{ t(bridge.state.sound.enabled ? 'ui.menu.soundOn' : 'ui.menu.soundOff') }}
            </button>
            <button type="button" class="lin-cen-close" :aria-label="t('ui.common.close')" @click="close">×</button>
          </div>
        </header>
        <template v-if="view.response === undefined">
          <p :key="view.id" ref="focusTarget" tabindex="-1">{{ t(`linCen.${view.id}.opening`) }}</p>
          <div class="lin-cen-choices">
            <button v-for="choice in LIN_CEN_CHOICES" :key="choice" type="button" @click="reply($event, choice)">
              {{ t(`linCen.${view.id}.choice.${choice}`) }}
            </button>
          </div>
        </template>
        <template v-else>
          <p ref="focusTarget" tabindex="-1">{{ t(`linCen.${view.id}.reply.${view.response}`) }}</p>
          <p v-if="view.gift" class="lin-cen-gift" role="status">{{ t('linCen.ui.gift', term(`item.${view.gift.item}`, bridge.state.locale), view.gift.amount) }}</p>
          <button type="button" @click="advance">{{ t(bridge.state.linCen.available ? 'linCen.ui.continue' : 'ui.common.close') }}</button>
        </template>
      </div>
    </div>
  </dialog>
</template>

<style>
body#survival-terminal #lin-cen-dialog {
  position: fixed;
  inset: 0 0 auto;
  margin: 12px auto;
  width: 610px;
  scale: var(--stage-scale, 1);
  max-width: none;
  max-height: none;
  padding: 0;
  overflow: visible;
  border: 1px solid #a6f8d7b0;
  border-radius: 20px;
  background: #102422f2;
  backdrop-filter: blur(16px);
  box-shadow: 0 0 28px #8dfbd040, 0 16px 54px #000a;
  color: #edf9f1;
  color-scheme: dark;
}
body#survival-terminal #lin-cen-dialog[data-anchored="true"] { margin: 0; right: auto; }
#survival-terminal #lin-cen-dialog::backdrop { background: #010a0b4d; }
#lin-cen-dialog[data-anchored="true"]::after {
  content: '';
  position: absolute;
  left: calc(var(--lin-cen-tail) - 7px);
  top: var(--lin-cen-tail-top);
  bottom: var(--lin-cen-tail-bottom);
  width: 14px;
  height: 14px;
  border-right: 1px solid #a6f8d7b0;
  border-bottom: 1px solid #a6f8d7b0;
  background: #142826;
  transform: rotate(var(--lin-cen-tail-turn));
  pointer-events: none;
}
.lin-cen-scroll {
  display: grid;
  grid-template-columns: minmax(118px, 32%) minmax(0, 1fr);
  gap: 16px;
  max-height: var(--lin-cen-height, calc(100dvh - 32px));
  padding: 16px;
  overflow: auto;
  overscroll-behavior: contain;
  border-radius: inherit;
}
.lin-cen-portrait {
  align-self: start;
  border-radius: 13px;
  overflow: hidden;
  background: radial-gradient(ellipse at 55% 70%, #556658, #283f3c 74%);
}
.lin-cen-portrait img { display: block; width: 100%; height: auto; }
.lin-cen-content header, .lin-cen-controls { display: flex; align-items: center; gap: 8px; }
.lin-cen-content header { justify-content: space-between; }
#lin-cen-dialog h2 { margin: 0; color: #b9ffe3; font-size: 19px; }
#lin-cen-dialog p { margin: 8px 0 12px; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
#lin-cen-dialog p:focus { outline: none; }
#lin-cen-dialog .lin-cen-gift { color: #ceecad; }
.lin-cen-choices { display: grid; gap: 6px; }
#lin-cen-dialog button {
  min-height: 36px;
  padding: 5px 10px;
  border: 1px solid #87cdb465;
  border-radius: 9px;
  background: #182f2b;
  color: inherit;
  font-size: 13px;
  line-height: 1.45;
  text-align: start;
  cursor: pointer;
}
#lin-cen-dialog button:hover, #lin-cen-dialog button:focus-visible { border-color: #b9ffe3; background: #26453b; }
#lin-cen-dialog .lin-cen-close { flex: none; min-width: 36px; padding: 0; text-align: center; font-size: 18px; }
</style>
