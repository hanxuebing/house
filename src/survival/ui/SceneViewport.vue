<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { installSceneHover } from '../scene-hover';
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const surveillance = computed(() => !['path', 'world', 'space'].includes(props.bridge.state.workspaceModule));
const sceneHost = ref<HTMLElement>();
const hoverLabel = ref<HTMLElement>();
let sceneHover: ReturnType<typeof installSceneHover> | undefined;
onMounted(() => {
  if (sceneHost.value && hoverLabel.value) sceneHover = installSceneHover(sceneHost.value, hoverLabel.value);
});
watch(() => [props.bridge.state.workspaceOpen, props.bridge.state.workspaceModule, props.bridge.state.dialog, props.bridge.state.eventActive], () => sceneHover?.hide());
onBeforeUnmount(() => sceneHover?.destroy());
</script>

<template>
  <section class="scene-card study-viewport relative min-w-0" :data-workspace-open="bridge.state.workspaceOpen && bridge.state.workspaceRequired && !bridge.state.eventActive" aria-label="避难所与街道">
    <div class="scene-surface" :inert="bridge.state.workspaceOpen && bridge.state.workspaceRequired && !bridge.state.eventActive" :aria-hidden="bridge.state.workspaceOpen && bridge.state.workspaceRequired && !bridge.state.eventActive">
    <!-- Phaser owns only this canvas container. -->
    <div id="port-scene" ref="sceneHost" v-once></div>
    </div>
    <div v-if="surveillance" class="cctv-overlay" aria-hidden="true" :data-motion="bridge.state.display.motion && !bridge.state.display.reduced">
      <div class="cctv-osd cctv-osd-top"><span>CAM 01 <span class="cctv-channel">/ SECTOR 14</span></span><span class="cctv-record"><i></i> REC</span></div>
      <div class="cctv-reticle"></div>
      <div class="cctv-osd cctv-osd-bottom"><span>REMOTE OBSERVATION</span><span>CH 01 · LIVE</span></div>
    </div>
    <div id="field-expedition-slot" v-once></div>
  </section>
  <Teleport to="body">
    <!-- The renderer owns this text island; the fixed overlay stays outside the scaled stage. -->
    <p id="resident-hover" ref="hoverLabel" v-once class="scene-hover-tooltip" role="tooltip" aria-label="场景观察" hidden></p>
  </Teleport>
</template>
