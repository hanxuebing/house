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
  if (!view.value) return;
  const marker = props.marker;
  const stage = marker?.closest('.game-stage')?.getBoundingClientRect();
  if (!marker || !stage) {
    placement.value = undefined;
    return;
  }

  const bounds = marker.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportLeft = viewport?.offsetLeft ?? 0;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportWidth = viewport?.width ?? window.innerWidth;
  const viewportHeight = viewport?.height ?? window.innerHeight;
  const viewportRight = viewportLeft + viewportWidth;
  const viewportBottom = viewportTop + viewportHeight;
  const scale = props.scale;
  const preferredWidth = 610, preferredHeight = 280 * scale;
  const margin = 12 * scale, gap = 15 * scale;

  // A zoomed browser can report client rects from the visual rather than
  // the layout viewport. Measure the layout origin in the same client space
  // as the marker instead of adding the visual offset a second time on Chromium.
  const root = document.documentElement.getBoundingClientRect();
  const originX = root.left + window.scrollX;
  const originY = root.top + window.scrollY;
  const stageLeft = Math.max(stage.left - originX, viewportLeft);
  const stageRight = Math.min(stage.right - originX, viewportRight);
  const stageTop = Math.max(stage.top - originY, viewportTop);
  const stageBottom = Math.min(stage.bottom - originY, viewportBottom);
  const fitsStageWidth = stageRight - stageLeft >= Math.min(preferredWidth * scale + 2 * margin, viewportWidth);
  const fitsStageHeight = stageBottom - stageTop >= Math.min(preferredHeight, viewportHeight);
  const leftEdge = fitsStageWidth ? stageLeft : viewportLeft;
  const rightEdge = fitsStageWidth ? stageRight : viewportRight;
  const topEdge = fitsStageHeight ? stageTop : viewportTop;
  const bottomEdge = fitsStageHeight ? stageBottom : viewportBottom;

  const x = bounds.left - originX + bounds.width / 2;
  const y = Math.max(topEdge, Math.min(bounds.bottom - originY, bottomEdge));
  const width = Math.min(preferredWidth, (rightEdge - leftEdge - 2 * margin) / scale);
  const left = Math.max(leftEdge + margin, Math.min(x - 80 * scale, rightEdge - width * scale - margin));
  const above = y - topEdge >= Math.min(preferredHeight, bottomEdge - y);
  const height = ((above ? y - topEdge : bottomEdge - y) - gap - margin) / scale - 2;
  if (width <= 0 || height <= 0) return;
  placement.value = {
    left: left + 'px', width: width + 'px', top: (above ? y - gap : y + gap) + 'px',
    transform: above ? 'translateY(-100%)' : 'none',
    '--lin-cen-height': height + 'px',
    '--lin-cen-tail': Math.max(10, Math.min((x - left) / scale, width - 10)) + 'px',
    '--lin-cen-tail-top': above ? 'auto' : '-7px',
    '--lin-cen-tail-bottom': above ? '-7px' : 'auto',
    '--lin-cen-tail-turn': above ? '45deg' : '225deg',
  };
}

let placementFrame: number | undefined;
function schedulePlacement() {
  if (!view.value || placementFrame !== undefined) return;
  // Rotation can notify before the stage's new scale and marker position are rendered.
  placementFrame = window.requestAnimationFrame(() => {
    placementFrame = undefined;
    placeDialog();
  });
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
let stopTrackingViewport: (() => void) | undefined;
onMounted(() => {
  const viewport = window.visualViewport;
  const orientation = window.screen.orientation;
  const orientationTarget: EventTarget = orientation ?? window;
  const orientationEvent = orientation ? 'change' : 'orientationchange';
  window.addEventListener('resize', schedulePlacement);
  window.addEventListener('scroll', schedulePlacement);
  orientationTarget.addEventListener(orientationEvent, schedulePlacement);
  viewport?.addEventListener('resize', schedulePlacement);
  viewport?.addEventListener('scroll', schedulePlacement);
  stopTrackingViewport = () => {
    window.removeEventListener('resize', schedulePlacement);
    window.removeEventListener('scroll', schedulePlacement);
    orientationTarget.removeEventListener(orientationEvent, schedulePlacement);
    viewport?.removeEventListener('resize', schedulePlacement);
    viewport?.removeEventListener('scroll', schedulePlacement);
  };
});
onBeforeUnmount(() => {
  stopTrackingViewport?.();
  if (placementFrame !== undefined) window.cancelAnimationFrame(placementFrame);
});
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
          <button type="button" class="lin-cen-close" :aria-label="t('ui.common.close')" @click="close">×</button>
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
body#survival-terminal #lin-cen-dialog[data-anchored="true"] { margin: 0; right: auto; transform-origin: left top; }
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
.lin-cen-content header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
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
