<script setup lang="ts">
import type { ThermalView } from './types';
defineProps<{ reading: ThermalView }>();
</script>

<template>
  <section id="thermal-instrument" class="thermal-instrument min-w-0" aria-label="炉火状态仪表" :data-level="reading.level">
    <div class="instrument-heading"><span>CH.01 / THERMAL</span><output id="thermal-level">{{ reading.label }}</output></div>
    <div class="instrument-signal">
      <svg viewBox="0 0 240 32" preserveAspectRatio="none" aria-hidden="true">
        <path class="scope-grid" d="M0 0H240M0 8H240M0 16H240M0 24H240M0 32H240M0 0V32M40 0V32M80 0V32M120 0V32M160 0V32M200 0V32M240 0V32" />
        <polyline id="thermal-trace" :points="reading.trace" />
      </svg>
      <div class="thermal-segments" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
    </div>
    <div class="instrument-foot"><span id="thermal-value" class="tabular-nums">{{ reading.value }}</span><span>近期火力 · 32次采样</span></div>
  </section>
</template>
