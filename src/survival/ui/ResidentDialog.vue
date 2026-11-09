<script setup lang="ts">
import { computed } from 'vue';
import type { SurvivalUiController } from './types';
import { ROUTE_COST } from '../domain/interactions';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('resident', props.bridge);
const usesJev = computed(() => props.bridge.state.key.available && props.bridge.state.key.connected);
const changeProposal = (event: Event) => props.bridge.setProposal((event.currentTarget as HTMLTextAreaElement).value);
</script>

<template>
  <dialog id="resident-dialog" ref="dialog" aria-labelledby="resident-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="resident-title">{{ bridge.state.resident.title }}</h2><button aria-label="关闭">×</button></form>
    <p id="resident-description">{{ bridge.state.resident.description }}</p>
    <p id="resident-memory" class="resident-memory" tabindex="0" aria-label="居民记忆，可滚动阅读">{{ bridge.state.resident.memory }}</p>
    <details v-if="usesJev" class="resident-proposal-options">
      <summary aria-controls="resident-proposal-fields">补充交涉（可不填）<span>AI 辅助</span></summary>
      <div id="resident-proposal-fields">
        <p id="resident-proposal-mode" class="small">Jev 会根据提议判断居民态度。连接失败时使用本地规则，物资与奖励按游戏规则结算。</p>
        <label for="resident-proposal">补充说法</label>
        <textarea id="resident-proposal" class="w-full" maxlength="240" aria-describedby="resident-proposal-mode resident-proposal-help" placeholder="例如：用10份废木材换一条路线，再点“打听城市线索”。" :value="bridge.state.resident.proposal" :disabled="bridge.state.resident.busy" @input="changeProposal"></textarea>
        <p id="resident-proposal-help" class="small">留空也能使用下方按钮；填写后，选择一个行动才会提交这次说法。</p>
      </div>
    </details>
    <div class="resident-actions">
      <button data-resident-action="offer" :disabled="bridge.state.resident.busy" @click="bridge.interact('offer')">分出一份口粮</button>
      <button data-resident-action="explain" :disabled="bridge.state.resident.busy" @click="bridge.interact('explain')">谈谈眼下的处境</button>
      <button v-if="usesJev" data-resident-action="scout" :disabled="bridge.state.resident.busy" @click="bridge.interact('scout')">打听城市线索</button>
      <fieldset v-else class="resident-route-options">
        <legend>打听城市线索</legend>
        <div class="resident-actions">
          <button data-resident-action="scout" data-resident-payment="food" :disabled="bridge.state.resident.busy" @click="bridge.interact('scout', 'food')">付 {{ ROUTE_COST.food }} 份食物</button>
          <button data-resident-action="scout" data-resident-payment="wood" :disabled="bridge.state.resident.busy" @click="bridge.interact('scout', 'wood')">付 {{ ROUTE_COST.wood }} 份废木材</button>
        </div>
      </fieldset>
      <button data-resident-action="followup" :class="{ 'resident-action-wide': !usesJev }" :disabled="bridge.state.resident.busy" @click="bridge.interact('followup')">问问上次的约定</button>
    </div>
    <p id="resident-result" role="status" tabindex="0" aria-label="本次交涉结果，可滚动阅读">{{ bridge.state.resident.result }}</p>
    <button id="resident-leave" class="quiet-button" @click="bridge.closeDialog('resident')">{{ bridge.state.resident.busy ? '结束这段交谈' : bridge.state.dialog === 'resident' ? '回到炉边' : '先到这里' }}</button>
    <p class="small">物资与线索会实际结算。打听到的传闻可以留待探索时核实。</p>
  </dialog>
</template>
