<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import GameShell from './components/GameShell.vue';
import { mountSurvival, type SurvivalRuntime } from './game/runtime';
import { createSurvivalController } from './survival/controller';
import ButtonHintLayer from './survival/ui/ButtonHintLayer.vue';
import { createButtonHelpResolver } from './survival/hints/button-help';

const controller = createSurvivalController();
let runtime: SurvivalRuntime | undefined;
const resolveButtonHelp = createButtonHelpResolver(() => ({
  native: runtime?.getNative(),
  ui: controller.state,
  jquery: typeof window === 'undefined' ? undefined : (window as Window & { jQuery?: JQueryStatic }).jQuery,
}));
onMounted(() => {
  runtime = mountSurvival(controller);
  void runtime.ready.catch(() => {
    controller.state.error = '终端启动未完成，请刷新重试。你的存档会保留。';
  });
});
onBeforeUnmount(() => runtime?.dispose());
</script>

<template>
  <GameShell :bridge="controller" />
  <ButtonHintLayer :resolve="resolveButtonHelp" />
</template>

<style>
.startup-error {
  position: fixed;
  bottom: 1rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1000;
  color: #ffcb81;
  background: #071218;
  border: 1px solid #9adf99;
  padding: 1rem;
}
</style>
