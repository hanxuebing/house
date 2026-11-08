<script setup lang="ts">
import { computed, ref } from 'vue';
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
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
const emptyMessage = computed(() => !props.bridge.state.intel.reports.length ? '还没有情报记录。可以向熟悉街道的人交换路线。'
  : !showUnverified.value && !showVerified.value ? '请勾选要查看的核验状态。' : '当前筛选下暂无情报记录。');
</script>

<template>
  <dialog id="intel-dialog" ref="dialog" aria-labelledby="intel-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="intel-title">城市情报</h2><button aria-label="关闭">×</button></form>
    <p id="intel-status">{{ bridge.state.intel.status }}</p>
    <fieldset class="intel-filters">
      <legend>按核验状态筛选</legend>
      <label><input id="intel-filter-all" v-model="showAll" type="checkbox" :indeterminate.prop="showUnverified !== showVerified">全部 <span>{{ bridge.state.intel.reports.length }}</span></label>
      <label class="intel-unverified-filter"><input id="intel-filter-unverified" v-model="showUnverified" type="checkbox">未核验 <span>{{ unverifiedCount }}</span></label>
      <label><input id="intel-filter-verified" v-model="showVerified" type="checkbox">已核验 <span>{{ verifiedCount }}</span></label>
    </fieldset>
    <div class="intel-table-scroll" role="region" aria-label="情报记录列表，可滚动查看" tabindex="0">
      <table class="intel-table" aria-label="城市情报记录">
        <colgroup><col class="intel-landmark-column"><col><col class="intel-state-column"></colgroup>
        <thead><tr><th scope="col">情报地点</th><th scope="col">相对炉火</th><th scope="col">核验状态</th></tr></thead>
        <tbody id="intel-list">
          <tr v-for="report in visibleReports" :key="report.id" :data-verified="report.verified">
            <td class="intel-landmark">{{ report.landmark }}</td>
            <td class="intel-route">{{ report.route }}</td>
            <td><span class="intel-verification" :data-verified="report.verified">{{ report.verified ? '已核验' : '未核验' }}</span></td>
          </tr>
        </tbody>
      </table>
      <p v-if="!visibleReports.length" id="intel-empty" role="status">{{ emptyMessage }}</p>
    </div>
    <footer class="intel-footer">
      <output id="intel-filter-result" aria-live="polite" aria-atomic="true">显示 {{ visibleReports.length }} / {{ bridge.state.intel.reports.length }} 条</output>
      <form method="dialog"><button>收起记录</button></form>
    </footer>
  </dialog>
</template>
