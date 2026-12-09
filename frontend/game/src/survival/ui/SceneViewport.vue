<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message, term } from '@district17/survival-engine';
import { installSceneHover } from '../scene-hover';
import EncounterIntro from './EncounterIntro.vue';
import LinCenDialog from './LinCenDialog.vue';
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController; scale: number }>();
const surveillance = computed(() => !['path', 'world', 'space'].includes(props.bridge.state.workspaceModule));
const workspaceCoversScene = computed(() => {
  const state = props.bridge.state;
  return state.workspaceOpen && state.workspaceRequired && !state.eventActive;
});
const sceneHost = ref<HTMLElement>();
const hoverLabel = ref<HTMLElement>();
const linCenMarker = ref<HTMLButtonElement>();
const motion = computed(() => props.bridge.state.display.motion && !props.bridge.state.display.reduced);
const linCenPosition = computed(() => {
  const anchor = props.bridge.state.linCen.anchor;
  return anchor ? { left: anchor.x * 100 + '%', top: anchor.y * 100 + '%' } : undefined;
});
const markerVisible = computed(() => {
  const { linCen, dialog, eventActive } = props.bridge.state;
  return !!linCen.anchor && (dialog === 'linCen' || (linCen.available && !dialog && !eventActive));
});
let sceneHover: ReturnType<typeof installSceneHover> | undefined;
onMounted(() => {
  if (sceneHost.value && hoverLabel.value) sceneHover = installSceneHover(sceneHost.value, hoverLabel.value);
});
watch(() => [props.bridge.state.workspaceOpen, props.bridge.state.workspaceModule, props.bridge.state.dialog, props.bridge.state.eventActive], () => sceneHover?.hide());
onBeforeUnmount(() => sceneHover?.destroy());
</script>

<template>
  <section class="scene-card study-viewport relative min-w-0" :data-workspace-open="workspaceCoversScene" :data-world-backdrop-pending="bridge.state.worldBackdropPending" :aria-label="message(bridge.state.locale, 'ui.scene.region')">
    <div class="scene-surface" :inert="workspaceCoversScene" :aria-hidden="workspaceCoversScene">
    <!-- Phaser owns only this canvas container. -->
    <div id="port-scene" ref="sceneHost" v-once></div>
    <button v-if="markerVisible && bridge.state.linCen.anchor" ref="linCenMarker"
      type="button" class="lin-cen-marker sequential-dots" :data-motion="motion"
      :class="{ 'lin-cen-marker-behind-dialog': bridge.state.dialog === 'linCen' }"
      :style="linCenPosition"
      :aria-label="message(bridge.state.locale, 'linCen.ui.talk', term(bridge.state.linCen.speaker, bridge.state.locale))"
      aria-haspopup="dialog" aria-controls="lin-cen-dialog" @click="bridge.openLinCen()">
      <span v-for="dot in 3" :key="dot" aria-hidden="true"></span>
    </button>
    </div>
    <EncounterIntro v-if="bridge.state.combatIntro" :locale="bridge.state.locale" :motion="motion" />
    <div v-if="surveillance" class="cctv-overlay" aria-hidden="true" :data-motion="motion">
      <div class="cctv-osd cctv-osd-top"><span>{{ message(bridge.state.locale, 'ui.scene.cctv.camera') }} <span class="cctv-channel">{{ message(bridge.state.locale, 'ui.scene.cctv.sector') }}</span></span><span class="cctv-record"><i></i> {{ message(bridge.state.locale, 'ui.scene.cctv.recording') }}</span></div>
      <div class="cctv-reticle"></div>
      <div class="cctv-osd cctv-osd-bottom"><span>{{ message(bridge.state.locale, 'ui.scene.cctv.remote') }}</span><span>{{ message(bridge.state.locale, 'ui.scene.cctv.live') }}</span></div>
    </div>
    <div id="field-expedition-slot" v-once></div>
  </section>
  <Teleport to="body">
    <LinCenDialog :bridge="bridge" :marker="linCenMarker" :scale="scale" />
    <!-- The renderer owns this text island; the fixed overlay stays outside the scaled stage. -->
    <p id="resident-hover" ref="hoverLabel" v-once class="scene-hover-tooltip" role="tooltip" :aria-label="message(bridge.state.locale, 'ui.scene.observation')" hidden></p>
  </Teleport>
</template>

<style scoped>
.lin-cen-marker {
  position: absolute;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 44px;
  height: 28px;
  padding: 0;
  transform: translate(-50%, calc(-100% - 5px));
  border: 1px solid #99ebd4a8;
  border-radius: 99px;
  background: #101f21ee;
  color: #bcffe5;
  box-shadow: 0 0 14px #91ffc64d;
  cursor: pointer;
}
/* Keep the click target usable on a small stage while the bubble scales with the scene. */
.lin-cen-marker::before {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 50%;
  width: max(100%, calc(32px / var(--stage-scale, 1)));
  height: max(100%, calc(21px / var(--stage-scale, 1)));
  transform: translateX(-50%);
}
.lin-cen-marker:hover, .lin-cen-marker:focus-visible { border-color: currentColor; box-shadow: 0 0 18px #91ffc6a0; }
.lin-cen-marker-behind-dialog { opacity: 0; }
.lin-cen-marker span { width: 4px; aspect-ratio: 1; border-radius: 50%; background: currentColor; }
</style>
