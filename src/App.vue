<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import GameShell from './components/GameShell.vue';
import { mountSurvival, type SurvivalRuntime } from './game/runtime';

const error = ref('');
let runtime: SurvivalRuntime | undefined;
onMounted(() => {
  runtime = mountSurvival();
  void runtime.ready.catch(() => {
    error.value = '终端启动未完成，请刷新重试。你的存档会保留。';
  });
});
onBeforeUnmount(() => runtime?.dispose());
</script>

<template>
  <GameShell />
  <p v-if="error" class="startup-error" role="alert">{{ error }}</p>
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
