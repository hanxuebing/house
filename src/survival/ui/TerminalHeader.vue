<script setup lang="ts">
import type { SurvivalUiController } from './types';
defineProps<{ bridge: SurvivalUiController }>();
</script>

<template>
  <header class="port-top field-header min-w-0">
    <div class="terminal-heading">
      <span class="terminal-kicker">CIVIL DEFENCE / SURVIVAL 1.4 · FIELD CONSOLE</span>
      <h1 class="port-title">第17街区<small>DISTRICT 17</small></h1>
      <p>核战之后。废弃都市。再撑过一天。</p>
    </div>
    <span class="viewport-format">FIELD CONSOLE <span>16:9</span></span>
  </header>
</template>
