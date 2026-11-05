<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import TerminalHeader from '../survival/ui/TerminalHeader.vue';
import SceneViewport from '../survival/ui/SceneViewport.vue';
import TerminalPanel from '../survival/ui/TerminalPanel.vue';
import FieldReadout from '../survival/ui/FieldReadout.vue';
import NativeWorkspace from '../survival/ui/NativeWorkspace.vue';
import SettingsDialog from '../survival/ui/SettingsDialog.vue';
import KeyDialog from '../survival/ui/KeyDialog.vue';
import ResidentDialog from '../survival/ui/ResidentDialog.vue';
import IntelDialog from '../survival/ui/IntelDialog.vue';
import type { SurvivalUiController } from '../survival/ui/types';

defineProps<{ bridge: SurvivalUiController }>();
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
  <main class="port-shell field-shell game-stage min-w-0" :style="{ transform: `translate(-50%, -50%) scale(${scale})` }">
    <TerminalHeader :bridge="bridge" />
    <div class="play-layout study-layout">
      <SceneViewport :bridge="bridge" />
      <TerminalPanel :bridge="bridge" />
    </div>
    <FieldReadout :bridge="bridge" />
    <div class="field-context">
      <details id="survival-intro" class="opening-record"><summary>灾后记录 / 那一天</summary><p>SI的发展脱离了控制。它秘密夺取主要核大国的核武器，同时发射。人类没能及时关闭它。</p><p>世界陷入混乱，人口锐减。幸存者沿着废弃公路流散，消息越来越少。</p><p>我独自留在这座都市，翻找还能用的东西。先让今天过去，再想明天。</p></details>
    </div>
    <NativeWorkspace :bridge="bridge" />
    <p v-show="bridge.state.error" id="port-error" role="status">{{ bridge.state.error }}</p>
    <footer class="port-credit"><span>LOCAL RECORD / 幸存日记</span></footer>
  </main>
  <SettingsDialog :bridge="bridge" />
  <KeyDialog :bridge="bridge" />
  <ResidentDialog :bridge="bridge" />
  <IntelDialog :bridge="bridge" />
</template>
