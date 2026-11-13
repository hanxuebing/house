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

defineProps<{ bridge: SurvivalUiController; starting?: boolean }>();
// Keep native 700px slider measurements and scale the entire design uniformly.
const scale = ref(1);
const fitViewport = () => {
  scale.value = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
};
onMounted(() => {
  fitViewport();
  window.addEventListener('resize', fitViewport);
});
onBeforeUnmount(() => window.removeEventListener('resize', fitViewport));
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
