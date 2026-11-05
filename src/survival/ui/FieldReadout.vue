<script setup lang="ts">
import ThermalInstrument from './ThermalInstrument.vue';
import type { SurvivalUiController } from './types';
defineProps<{ bridge: SurvivalUiController }>();
</script>

<template>
  <section class="field-readout" aria-label="街区状态与记录">
    <figure class="field-portrait"><canvas id="field-portrait" v-once width="160" height="184" aria-label="幸存者扫描轮廓"></canvas><figcaption>SUBJECT 01 / LOCAL</figcaption></figure>
    <ThermalInstrument :reading="bridge.state.thermal" />
    <div class="readout-supplies">
      <div class="field-stocks tabular-nums" aria-label="常用物资">
        <div><span>燃材</span><output id="field-wood">{{ bridge.state.wood }}</output></div>
        <div><span>口粮</span><output id="field-food">{{ bridge.state.food }}</output></div>
      </div>
      <p id="port-status" class="port-status field-status">{{ bridge.state.status }}</p>
    </div>
    <div class="scene-log field-log"><h2>FIELD LOG <span>街区记录</span></h2><div id="scene-log-slot" v-once tabindex="0" aria-label="街区记录，可用方向键翻阅"></div></div>
  </section>
</template>
