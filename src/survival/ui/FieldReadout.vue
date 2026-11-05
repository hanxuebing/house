<script setup lang="ts">
import ThermalInstrument from './ThermalInstrument.vue';
import QuantityCounter from './QuantityCounter.vue';
import type { SurvivalUiController } from './types';
defineProps<{ bridge: SurvivalUiController }>();
</script>

<template>
  <section class="field-readout" aria-label="街区状态与记录">
    <figure class="field-portrait"><canvas id="field-portrait" v-once width="160" height="184" aria-label="幸存者扫描轮廓"></canvas><figcaption>SUBJECT 01 / LOCAL</figcaption></figure>
    <ThermalInstrument :reading="bridge.state.thermal" />
    <div class="readout-supplies">
      <div class="field-stocks tabular-nums" tabindex="0" role="region" aria-label="营地全部物资，可滚动查看">
        <div v-for="supply in bridge.state.supplies" :key="supply.key" :data-resource="supply.key">
          <span>{{ supply.label }}</span><QuantityCounter :id="supply.key === 'wood' ? 'field-wood' : supply.key === 'cured meat' ? 'field-food' : undefined" :value="supply.quantity" :motion="bridge.state.display.motion && !bridge.state.display.reduced" />
        </div>
      </div>
      <p id="port-status" class="port-status field-status">{{ bridge.state.status }}</p>
    </div>
    <div class="scene-log field-log"><h2>FIELD LOG <span>街区记录</span></h2><div id="scene-log-slot" v-once tabindex="0" aria-label="街区记录，可用方向键翻阅"></div></div>
  </section>
</template>
