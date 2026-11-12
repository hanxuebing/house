<script setup lang="ts">
import { message, type MessageId } from '@district17/survival-engine';
import { computed, ref } from 'vue';
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId, ...values: Array<string | number>) => message(props.bridge.state.locale, id, ...values);
const { element: dialog, onClose } = useTerminalDialog('intel', props.bridge);
const showUnverified = ref(true);
const showVerified = ref(true);
const showAll = computed({
  get: () => showUnverified.value && showVerified.value,
  set: (value: boolean) => { showUnverified.value = value; showVerified.value = value; },
});
const verifiedCount = computed(() => props.bridge.state.intel.reports.filter(report => report.verified).length);
const unverifiedCount = computed(() => props.bridge.state.intel.reports.length - verifiedCount.value);
const visibleReports = computed(() => props.bridge.state.intel.reports.filter(report => report.verified ? showVerified.value : showUnverified.value));
const emptyMessage = computed(() => t(!props.bridge.state.intel.reports.length ? 'ui.dialog.intel.noReports'
  : !showUnverified.value && !showVerified.value ? 'ui.dialog.intel.selectFilter' : 'ui.dialog.intel.noMatches'));
</script>

<template>
  <dialog id="intel-dialog" ref="dialog" aria-labelledby="intel-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="intel-title">{{ t('ui.dialog.intel.title') }}</h2><button :aria-label="t('ui.common.close')">×</button></form>
    <p id="intel-status">{{ bridge.state.intel.status }}</p>
    <fieldset class="intel-filters">
      <legend>{{ t('ui.dialog.intel.filters') }}</legend>
      <label><input id="intel-filter-all" v-model="showAll" type="checkbox" :indeterminate.prop="showUnverified !== showVerified">{{ t('ui.dialog.intel.all') }} <span>{{ bridge.state.intel.reports.length }}</span></label>
      <label class="intel-unverified-filter"><input id="intel-filter-unverified" v-model="showUnverified" type="checkbox">{{ t('ui.dialog.intel.unverified') }} <span>{{ unverifiedCount }}</span></label>
      <label><input id="intel-filter-verified" v-model="showVerified" type="checkbox">{{ t('ui.dialog.intel.verified') }} <span>{{ verifiedCount }}</span></label>
    </fieldset>
    <div class="intel-table-scroll" role="region" :aria-label="t('ui.dialog.intel.recordsRegion')" tabindex="0">
      <table class="intel-table" :aria-label="t('ui.dialog.intel.records')">
        <colgroup><col class="intel-landmark-column"><col><col class="intel-state-column"></colgroup>
        <thead><tr><th scope="col">{{ t('ui.dialog.intel.place') }}</th><th scope="col">{{ t('ui.dialog.intel.direction') }}</th><th scope="col">{{ t('ui.dialog.intel.verification') }}</th></tr></thead>
        <tbody id="intel-list">
          <tr v-for="report in visibleReports" :key="report.id" :data-verified="report.verified">
            <td class="intel-landmark">{{ report.landmark }}</td>
            <td class="intel-route">{{ report.route }}</td>
            <td><span class="intel-verification" :data-verified="report.verified">{{ t(report.verified ? 'ui.dialog.intel.verified' : 'ui.dialog.intel.unverified') }}</span></td>
          </tr>
        </tbody>
      </table>
      <p v-if="!visibleReports.length" id="intel-empty" role="status">{{ emptyMessage }}</p>
    </div>
    <footer class="intel-footer">
      <output id="intel-filter-result" aria-live="polite" aria-atomic="true">{{ t('ui.dialog.intel.visibleCount', visibleReports.length, bridge.state.intel.reports.length) }}</output>
      <form method="dialog"><button>{{ t('ui.dialog.intel.close') }}</button></form>
    </footer>
  </dialog>
</template>
