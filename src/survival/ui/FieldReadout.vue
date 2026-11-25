<script setup lang="ts">
import { message, recordButtonResult, type MessageId } from '@district17/survival-engine';
import { computed, ref, watch } from 'vue';
import InventoryIcon from './InventoryIcon.vue';
import QuantityCounter from './QuantityCounter.vue';
import { formatQuantityChange } from './quantity-change';
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId, ...values: Array<string | number>) => message(props.bridge.state.locale, id, ...values);
const intelPending = computed(() => props.bridge.state.intel.visible && props.bridge.state.workspaceModule === 'world'
  && props.bridge.state.intel.reports.some(report => !report.verified));
const materialPage = ref(0);
const materialPages = computed(() => Math.max(1, Math.ceil(props.bridge.state.supplies.length / 18)));
const visibleSupplies = computed(() => {
  const supplies = props.bridge.state.supplies;
  const count = supplies.length, pages = materialPages.value, page = materialPage.value;
  // Balance the pages so one newly unlocked item does not get a page to itself.
  return supplies.slice(Math.floor(count * page / pages), Math.floor(count * (page + 1) / pages));
});
const materialColumns = computed(() => Math.max(1, Math.ceil(visibleSupplies.value.length / 6)));
const materialRows = computed(() => Math.max(1, Math.ceil(visibleSupplies.value.length / materialColumns.value)));
watch(materialPages, pages => { materialPage.value = Math.min(materialPage.value, pages - 1); }, { flush: 'sync' });
const changeMaterialPage = (direction: number) => { materialPage.value = (materialPage.value + direction + materialPages.value) % materialPages.value; };
const buildingColumns = computed(() => Math.max(1, Math.ceil(props.bridge.state.buildings.length / 6)));
const buildingRows = computed(() => Math.max(1, Math.ceil(props.bridge.state.buildings.length / buildingColumns.value)));
</script>

<template>
  <section class="field-readout" :aria-label="t('ui.inventory.region')">
    <div class="readout-supplies">
      <div class="inventory-groups">
        <section class="inventory-group inventory-materials" aria-labelledby="materials-heading">
          <h2 id="materials-heading"><span class="inventory-heading-label">{{ t('ui.inventory.materials') }}</span><span class="inventory-heading-meta">{{ t('ui.inventory.types', bridge.state.supplies.length) }}
            <span v-if="materialPages > 1" class="inventory-pages" role="group" :aria-label="t('ui.inventory.pagination')">
              <button type="button" data-inventory-page :aria-label="t('ui.inventory.previous')" @click="changeMaterialPage(-1)">‹</button>
              <output aria-live="polite" aria-atomic="true" :aria-label="t('ui.inventory.page', materialPage + 1, materialPages)">{{ materialPage + 1 }}/{{ materialPages }}</output>
              <button type="button" data-inventory-page :aria-label="t('ui.inventory.next')" @click="changeMaterialPage(1)">›</button>
            </span>
          </span></h2>
          <div class="field-stocks tabular-nums" tabindex="0" role="region" :aria-label="t('ui.inventory.supplies', materialPage + 1, materialPages)" :style="{ gridTemplateColumns: `repeat(${materialColumns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${materialRows}, minmax(20px, 1fr))` }">
            <div v-for="supply in visibleSupplies" :key="supply.key" :data-resource="supply.key" :data-inventory-hint="supply.key" :data-inventory-label="supply.label" :data-inventory-quantity="supply.quantity" tabindex="0">
              <InventoryIcon :item="supply.key" />
              <span class="inventory-name">{{ supply.label }}</span><QuantityCounter :id="supply.key === 'wood' ? 'field-wood' : supply.key === 'cured meat' ? 'field-food' : undefined" :value="supply.quantity" :motion="bridge.state.display.motion && !bridge.state.display.reduced" />
            </div>
            <p v-if="!visibleSupplies.length" class="inventory-empty">{{ t('ui.inventory.emptySupplies') }}</p>
          </div>
        </section>
        <section class="inventory-group inventory-buildings" aria-labelledby="buildings-heading">
          <h2 id="buildings-heading">{{ t('ui.inventory.buildings') }} <span>{{ t('ui.inventory.types', bridge.state.buildings.length) }}</span></h2>
          <div class="building-stocks tabular-nums" tabindex="0" role="region" :aria-label="t('ui.inventory.builtBuildings')" :style="{ gridTemplateColumns: `repeat(${buildingColumns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${buildingRows}, max-content)` }">
            <div v-for="building in bridge.state.buildings" :key="building.key" class="building-stock" :data-building="building.key" :data-inventory-hint="building.key" :data-inventory-label="building.label" :data-inventory-quantity="building.quantity" :data-inventory-maximum="building.maximum" :data-inventory-description="building.description" tabindex="0">
              <InventoryIcon :item="building.key" building />
              <div class="building-copy"><span>{{ building.label }}</span></div>
              <output v-if="building.maximum" :aria-label="t('ui.inventory.buildingQuantityWithLimit', building.label, building.quantity, building.maximum)">{{ building.quantity }}/{{ building.maximum }}</output>
              <output v-else :aria-label="t('ui.inventory.buildingQuantity', building.label, building.quantity)">×{{ building.quantity }}</output>
            </div>
            <p v-if="!bridge.state.buildings.length" class="inventory-empty">{{ t('ui.inventory.empty') }}</p>
          </div>
        </section>
      </div>
    </div>
    <div class="scene-log field-log">
      <div class="field-log-heading">
        <h2>{{ t('ui.log.title') }} <span v-if="bridge.state.populationChange > 0" class="field-log-arrivals field-log-quantity" data-direction="increase" aria-hidden="true">{{ formatQuantityChange(bridge.state.populationChange) }}</span> <span>{{ t('ui.log.label') }}</span></h2>
        <button id="port-intel" type="button" class="intel-launch" :hidden="!bridge.state.intel.visible" :data-pending="intelPending" :data-animated="intelPending && bridge.state.display.motion && !bridge.state.display.reduced" :aria-label="intelPending ? t('ui.log.intelPending') : undefined" aria-haspopup="dialog" aria-controls="intel-dialog" @click="recordButtonResult($event, bridge.openDialog('intel'))" @keydown.stop @keyup.stop>{{ t('ui.log.intel') }} <span aria-hidden="true">↗</span></button>
      </div>
      <div id="scene-log-slot" v-once tabindex="0" role="log" :aria-label="t('ui.log.navigation')"></div>
    </div>
  </section>
</template>

<style scoped>
.field-log-heading { --intel-accent: #dfc394; --intel-border: #4b6246; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; min-height: 28px; gap: 10px; margin-bottom: 7px; padding-bottom: 5px; border-bottom: 1px solid #416b40; }
.game-stage .field-log-heading h2 { min-width: 0; margin: 0; padding: 0; border: 0; }
.field-log-heading h2 .field-log-arrivals { margin-inline-end: 4px; font-weight: 600; font-variant-numeric: tabular-nums; }
.intel-launch { position: relative; display: inline-flex; align-items: center; flex-shrink: 0; gap: 8px; min-height: 28px; margin: 0; padding: 4px 8px; border: 1px solid var(--intel-border); background: #0c1b10; color: var(--intel-accent); font-size: 11px; line-height: 18px; cursor: pointer; }
.intel-launch[hidden] { display: none; }
.intel-launch:hover { background: #182619; border-color: var(--intel-accent); }
.intel-launch:focus-visible { outline: 2px solid var(--intel-accent); outline-offset: 2px; }
.intel-launch[data-pending="true"] { --intel-border: #bf7160; box-shadow: 0 0 8px #e5a56433; }
.intel-launch[data-animated="true"]::after { content: ''; position: absolute; inset: -2px; padding: 2px; background: conic-gradient(from var(--intel-sweep), transparent 0deg 220deg, #d86651 280deg, #ffe6ac 325deg, transparent 355deg); mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; pointer-events: none; animation: intel-perimeter 2.8s linear infinite; }
@property --intel-sweep { syntax: '<angle>'; initial-value: 0deg; inherits: false; }
@keyframes intel-perimeter { to { --intel-sweep: 360deg; } }
@media (prefers-reduced-motion: reduce) { .intel-launch[data-animated="true"]::after { display: none; animation: none; } }
.inventory-groups { display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr); flex: 1; min-height: 0; gap: 18px; }
.inventory-group { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.inventory-group h2 { display: flex; justify-content: space-between; margin: 0 0 5px; padding-bottom: 5px; border-bottom: 1px solid #315438; color: #b6d4ab; font-size: 11px; font-weight: 500; letter-spacing: 1px; }
.inventory-group h2 > span:not(.inventory-heading-label) { color: #799573; font: 10px/1.5 var(--game-ui-font); }
.inventory-buildings { padding-left: 16px; border-left: 1px solid #374532; }
.inventory-buildings h2 { color: #dfc394; border-color: #4b4934; }
/* Entries keep equal-width columns and compact rows, even with few items. */
.game-stage .field-readout .field-stocks,
.building-stocks { display: grid; flex: 1; min-height: 0; grid-auto-flow: column; grid-template-rows: repeat(6, max-content); align-content: start; align-items: start; gap: 3px 9px; overflow: visible; padding: 0; margin: 0; border: 0; }
.game-stage .field-readout .field-stocks, .building-stocks { grid-auto-flow: row; }
.game-stage .field-readout .field-stocks { align-items: stretch; overflow: hidden; }
.game-stage .field-stocks > div,
.building-stock { display: flex; align-items: center; min-width: 0; min-height: 0; padding: 2px 3px; gap: 5px; border: 0; border-bottom: 1px solid #253d2b; background: transparent; }
.game-stage .field-stocks .inventory-name,
.building-copy { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 10px; letter-spacing: 0; }
.building-stock { color: #dfc394; }
.game-stage .field-stocks output,
.building-stock output { flex-shrink: 0; white-space: nowrap; font: 12px/1.2 var(--game-ui-font); }
.inventory-groups :deep(.inventory-icon) { width: 19px; height: 19px; flex-basis: 19px; }
.inventory-materials :deep(.inventory-icon) { width: 17px; height: 17px; flex-basis: 17px; }
.game-stage .field-stocks > div { padding-block: 1px; }
.field-stocks .inventory-icon { color: #9dbb83; }
[data-inventory-hint]:hover { background: #233b2866 !important; }
[data-inventory-hint]:focus-visible { outline: 1px solid #d9bd7d; outline-offset: 1px; }
.inventory-empty { grid-column: 1 / -1; grid-row: 1 / -1; margin: 9px 0; color: #8c9d80; font-size: 11px; line-height: 1.7; }
.game-stage .field-readout .field-status { margin-top: 7px; font-size: 11px; }

.inventory-group h2 { min-height: 20px; align-items: center; }
.inventory-group h2 .inventory-heading-label { color: inherit; font: inherit; }
.inventory-heading-meta, .inventory-pages { display: inline-flex; align-items: center; gap: 7px; }
.inventory-pages { gap: 3px; }
.inventory-pages button { display: grid; place-items: center; width: 19px; height: 19px; padding: 0; border: 1px solid #36533a; background: transparent; color: #adc69b; font: 17px/1 var(--game-ui-font); cursor: pointer; }
.inventory-pages button:hover { color: #e6cf97; border-color: #8b9865; background: #172717; }
.inventory-pages button:focus-visible { outline: 1px solid #d9bd7d; outline-offset: 1px; }
.inventory-pages output { min-width: 4ch; text-align: center; color: #a5b99a; font: 10px/1 var(--game-ui-font); font-variant-numeric: tabular-nums; }
</style>
