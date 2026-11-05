<script setup lang="ts">
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('resident', props.bridge);
const changeProposal = (event: Event) => props.bridge.setProposal((event.currentTarget as HTMLTextAreaElement).value);
</script>

<template>
  <dialog id="resident-dialog" ref="dialog" aria-labelledby="resident-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="resident-title">{{ bridge.state.resident.title }}</h2><button aria-label="关闭">×</button></form>
    <p id="resident-description">{{ bridge.state.resident.description }}</p>
    <p id="resident-memory" class="resident-memory">{{ bridge.state.resident.memory }}</p>
    <label for="resident-proposal">我的提议（可选）</label>
    <textarea id="resident-proposal" class="w-full" maxlength="240" placeholder="例如：我带来一份口粮，能告诉我附近哪条路还走得通吗？" :value="bridge.state.resident.proposal" :disabled="bridge.state.resident.busy" @input="changeProposal"></textarea>
    <div class="resident-actions">
      <button data-resident-action="offer" :disabled="bridge.state.resident.busy" @click="bridge.interact('offer')">分出一份口粮</button>
      <button data-resident-action="explain" :disabled="bridge.state.resident.busy" @click="bridge.interact('explain')">谈谈眼下的处境</button>
      <button data-resident-action="scout" :disabled="bridge.state.resident.busy" @click="bridge.interact('scout')">打听城市线索</button>
      <button data-resident-action="followup" :disabled="bridge.state.resident.busy" @click="bridge.interact('followup')">问问上次的约定</button>
    </div>
    <p id="resident-result" role="status">{{ bridge.state.resident.result }}</p>
    <button id="resident-leave" class="quiet-button" @click="bridge.closeDialog('resident')">{{ bridge.state.resident.busy ? '结束这段交谈' : bridge.state.dialog === 'resident' ? '回到炉边' : '先到这里' }}</button>
    <p class="small">物资与线索会实际结算。打听到的传闻可以留待探索时核实。</p>
  </dialog>
</template>
