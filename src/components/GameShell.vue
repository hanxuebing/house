<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import TerminalHeader from '../survival/ui/TerminalHeader.vue';
import SceneViewport from '../survival/ui/SceneViewport.vue';
import TerminalPanel from '../survival/ui/TerminalPanel.vue';
import FieldReadout from '../survival/ui/FieldReadout.vue';
import NativeWorkspace from '../survival/ui/NativeWorkspace.vue';
import CampTaskPanels from '../survival/ui/CampTaskPanels.vue';
import NativeEventDialog from '../survival/ui/NativeEventDialog.vue';
import KeyDialog from '../survival/ui/KeyDialog.vue';
import ResidentDialog from '../survival/ui/ResidentDialog.vue';
import IntelDialog from '../survival/ui/IntelDialog.vue';
import RestartDialog from '../survival/ui/RestartDialog.vue';
import SoundPrompt from '../survival/ui/SoundPrompt.vue';
import { isSettingsDialog, type SurvivalUiController } from '../survival/ui/types';
import { installMobileViewportGuard, viewportIsZoomed, viewportScale } from '../game/mobile-viewport';

defineProps<{ bridge: SurvivalUiController; starting?: boolean }>();
// Keep native 700px slider measurements and scale the entire design uniformly.
const scale = ref(1);
let resizeFrame: number | undefined;
let orientationTimer: number | undefined;
const fitViewport = () => {
  // Ignore visualViewport resize events generated during iOS pinch handling.
  // The game is a fixed 1600 × 900 surface and must not resize its canvases
  // for an intermediate page-zoom sample.
  if (viewportIsZoomed(window.visualViewport)) return;
  const next = viewportScale(window.innerWidth, window.innerHeight);
  if (Math.abs(scale.value - next) > 0.0005) scale.value = next;
};
const scheduleFit = () => {
  if (resizeFrame !== undefined) return;
  resizeFrame = window.requestAnimationFrame(() => {
    resizeFrame = undefined;
    fitViewport();
  });
};
const scheduleOrientationFit = () => {
  window.clearTimeout(orientationTimer);
  orientationTimer = window.setTimeout(scheduleFit, 120);
};
let releaseViewportGuard: (() => void) | undefined;
onMounted(() => {
  releaseViewportGuard = installMobileViewportGuard(document);
  fitViewport();
  window.addEventListener('resize', scheduleFit);
  window.addEventListener('orientationchange', scheduleOrientationFit);
  window.visualViewport?.addEventListener('resize', scheduleFit);
});
onBeforeUnmount(() => {
  releaseViewportGuard?.();
  window.removeEventListener('resize', scheduleFit);
  window.removeEventListener('orientationchange', scheduleOrientationFit);
  window.visualViewport?.removeEventListener('resize', scheduleFit);
  window.clearTimeout(orientationTimer);
  if (resizeFrame !== undefined) window.cancelAnimationFrame(resizeFrame);
});
</script>

<template>
  <main class="port-shell field-shell game-stage min-w-0" :style="{ transform: `translate(-50%, -50%) scale(${scale})`, '--stage-scale': scale }">
    <TerminalHeader :bridge="bridge" />
    <div class="play-layout study-layout">
      <SceneViewport :bridge="bridge" :scale="scale" />
      <TerminalPanel :bridge="bridge" />
    </div>
    <FieldReadout :bridge="bridge" />
    <CampTaskPanels :bridge="bridge" :starting="starting" />
    <!-- Move the existing native nodes between camp management and expedition views. -->
    <Teleport defer :to="bridge.state.workspaceModule === 'world' || bridge.state.workspaceModule === 'space' ? '#field-expedition-slot' : `#camp-task-${bridge.state.workspaceModule}`">
      <NativeWorkspace :bridge="bridge" />
    </Teleport>
    <p v-show="bridge.state.error" id="port-error" role="status">{{ bridge.state.error }}</p>
  </main>
  <div class="game-dialogs" :style="{ '--stage-scale': scale }">
    <NativeEventDialog :active="bridge.state.eventActive && !bridge.state.combatIntro && !isSettingsDialog(bridge.state.dialog)" :starting="starting" :illustration="bridge.state.eventIllustration" :motion="bridge.state.display.motion && !bridge.state.display.reduced" :locale="bridge.state.locale" />
    <KeyDialog v-if="bridge.state.key.available" :bridge="bridge" />
    <ResidentDialog :bridge="bridge" />
    <IntelDialog :bridge="bridge" />
    <RestartDialog :bridge="bridge" />
    <SoundPrompt :bridge="bridge" />
  </div>
</template>
