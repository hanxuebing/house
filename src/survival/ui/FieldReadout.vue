<script setup lang="ts">
import { computed } from 'vue';
import InventoryIcon from './InventoryIcon.vue';
import QuantityCounter from './QuantityCounter.vue';
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const materialColumns = computed(() => Math.max(2, Math.ceil(props.bridge.state.supplies.length / 6)));
const materialRows = computed(() => Math.max(1, Math.ceil(props.bridge.state.supplies.length / materialColumns.value)));
const lastMaterialSpan = computed(() => materialColumns.value - (props.bridge.state.supplies.length - 1) % materialColumns.value);
</script>

<template>
  <section class="field-readout" aria-label="街区状态与记录">
    <div class="readout-supplies">
      <div class="inventory-groups">
        <section class="inventory-group inventory-materials" aria-labelledby="materials-heading">
          <h2 id="materials-heading">材料与装备 <span>{{ bridge.state.supplies.length }} 类</span></h2>
          <div class="field-stocks tabular-nums" tabindex="0" role="region" aria-label="营地全部物资" :style="{ gridTemplateColumns: `repeat(${materialColumns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${materialRows}, minmax(0, 1fr))` }">
            <div v-for="(supply, index) in bridge.state.supplies" :style="index === bridge.state.supplies.length - 1 ? { gridColumn: `span ${lastMaterialSpan}` } : undefined" :key="supply.key" :data-resource="supply.key" :data-inventory-hint="supply.key" :data-inventory-label="supply.label" :data-inventory-quantity="supply.quantity" tabindex="0">
              <InventoryIcon :item="supply.key" />
              <span class="inventory-name">{{ supply.label }}</span><QuantityCounter :id="supply.key === 'wood' ? 'field-wood' : supply.key === 'cured meat' ? 'field-food' : undefined" :value="supply.quantity" :motion="bridge.state.display.motion && !bridge.state.display.reduced" />
            </div>
          </div>
        </section>
        <section class="inventory-group inventory-buildings" aria-labelledby="buildings-heading">
          <h2 id="buildings-heading">营地建筑 <span>{{ bridge.state.buildings.length }} 类</span></h2>
          <div class="building-stocks tabular-nums" tabindex="0" role="region" aria-label="已建建筑" :style="{ gridTemplateColumns: `repeat(${Math.max(1, Math.ceil(bridge.state.buildings.length / 6))}, minmax(0, 1fr))` }">
            <div v-for="building in bridge.state.buildings" :key="building.key" class="building-stock" :data-building="building.key" :data-inventory-hint="building.key" :data-inventory-label="building.label" :data-inventory-quantity="building.quantity" :data-inventory-description="building.description" tabindex="0">
              <InventoryIcon :item="building.key" building />
              <div class="building-copy"><span>{{ building.label }}</span></div>
              <output :aria-label="`${building.label} ${building.quantity} 座`">×{{ building.quantity }}</output>
            </div>
            <p v-if="!bridge.state.buildings.length" class="inventory-empty">尚无已建建筑 · 建成后在此查看</p>
          </div>
        </section>
      </div>
      <p id="port-status" class="port-status field-status">{{ bridge.state.status }}</p>
    </div>
    <div class="scene-log field-log"><h2>FIELD LOG <span>街区记录</span></h2><div id="scene-log-slot" v-once tabindex="0" aria-label="街区记录，可用方向键翻阅"></div></div>
  </section>
</template>

<style scoped>
.inventory-groups { display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr); flex: 1; min-height: 0; gap: 18px; }
.inventory-group { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.inventory-group h2 { display: flex; justify-content: space-between; margin: 0 0 5px; padding-bottom: 5px; border-bottom: 1px solid #315438; color: #b6d4ab; font-size: 11px; font-weight: 500; letter-spacing: 1px; }
.inventory-group h2 span { color: #799573; font: 10px/1.5 Consolas, monospace; }
.inventory-buildings { padding-left: 16px; border-left: 1px solid #374532; }
.inventory-buildings h2 { color: #dfc394; border-color: #4b4934; }
/* Six rows keep known inventory visible; full names and uses are in shared hints. */
.game-stage .field-readout .field-stocks,
.building-stocks { display: grid; flex: 1; min-height: 0; grid-auto-flow: column; grid-template-rows: repeat(6, minmax(0, 1fr)); align-content: stretch; gap: 3px 9px; overflow: visible; padding: 0; margin: 0; border: 0; }
.game-stage .field-readout .field-stocks { grid-auto-flow: row; }
.game-stage .field-stocks > div,
.building-stock { display: flex; align-items: center; min-width: 0; min-height: 0; padding: 2px 3px; gap: 5px; border: 0; border-bottom: 1px solid #253d2b; background: transparent; }
.game-stage .field-stocks .inventory-name,
.building-copy { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 10px; letter-spacing: 0; }
.building-stock { color: #dfc394; }
.game-stage .field-stocks output,
.building-stock output { flex-shrink: 0; white-space: nowrap; font: 12px/1.2 Consolas, monospace; }
.inventory-groups :deep(.inventory-icon) { width: 19px; height: 19px; flex-basis: 19px; }
.field-stocks .inventory-icon { color: #9dbb83; }
[data-inventory-hint]:hover { background: #233b2866 !important; }
[data-inventory-hint]:focus-visible { outline: 1px solid #d9bd7d; outline-offset: 1px; }
.inventory-empty { grid-column: 1 / -1; grid-row: 1 / -1; margin: 9px 0; color: #8c9d80; font-size: 11px; line-height: 1.7; }
.game-stage .field-readout .field-status { margin-top: 7px; font-size: 11px; }
</style>
