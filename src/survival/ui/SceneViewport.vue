<script setup lang="ts">
import type { SurvivalUiController } from './types';
defineProps<{ bridge: SurvivalUiController }>();
</script>

<template>
  <section class="scene-card study-viewport relative min-w-0" aria-label="避难所与街道">
    <div class="scene-top">
      <span id="camp-caption">{{ bridge.state.caption }}</span>
      <span class="plate-index">PLATE A / FIELD VIEW</span>
    </div>
    <!-- Phaser owns only this container and the hover readout. -->
    <div id="port-scene" v-once></div>
    <p id="resident-hover" v-once>风穿过空楼。今晚，我需要一处能挡风的地方。</p>
  </section>
</template>
