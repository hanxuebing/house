<script setup lang="ts">
import type { SurvivalUiController } from './types';
import StoryContext from './StoryContext.vue';
import SystemMenu from './SystemMenu.vue';
defineProps<{ bridge: SurvivalUiController }>();
</script>

<template>
  <header class="port-top field-header min-w-0">
    <div class="terminal-heading">
      <span class="terminal-kicker">CIVIL DEFENCE / SURVIVAL 1.4 · FIELD CONSOLE</span>
      <h1 class="port-title">14号线高+园站<small>LINE 14</small></h1>
      <p>核战之后。废弃都市。再撑过一天。</p>
    </div>
    <StoryContext :chapter="bridge.state.story" />
    <SystemMenu :bridge="bridge" />
  </header>
</template>
