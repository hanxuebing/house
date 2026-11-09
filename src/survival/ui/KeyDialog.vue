<script setup lang="ts">
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('key', props.bridge);
const changeDraft = (event: Event) => props.bridge.setKeyDraft((event.currentTarget as HTMLInputElement).value);
</script>

<template>
  <dialog id="key-dialog" ref="dialog" aria-labelledby="key-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="key-title">可选 Jev</h2><button aria-label="关闭">×</button></form>
    <p>不填Key也能完整通关。Jev让交涉、情报和关系后续更贴合你的处境。</p>
    <label for="port-api-key">360智脑 API Key</label>
    <input id="port-api-key" class="w-full" type="password" autocomplete="off" spellcheck="false" :value="bridge.state.key.draft" :placeholder="bridge.state.key.configured ? '已启用 · 输入新 Key 可替换' : '输入 360 智脑 API Key'" @input="changeDraft">
    <p class="small">Key 保存在当前浏览器配置里，供这个配置下的本站页面使用。其他玩家可启用自己的 Key。启用并通过连通检测后，居民交涉才会使用 Jev。输入新 Key 后，点击「启用 Key」才会替换。检测和主动交涉可能消耗该 Key 所属账户的额度。交涉连接失败时使用本地回应。</p>
    <p id="key-status" role="status">{{ bridge.state.key.status }}</p>
    <div class="actions">
      <button id="key-apply" :disabled="!bridge.state.key.canApply" @click="bridge.applyKey()">{{ bridge.state.key.configured && !bridge.state.key.canApply ? '已启用' : '启用 Key' }}</button>
      <button id="key-check" :disabled="bridge.state.key.checking || (!bridge.state.key.draft.trim() && !bridge.state.key.configured)" @click="bridge.checkKey()">{{ bridge.state.key.checking ? '检测中…' : '检测连通' }}</button>
      <button id="key-clear" @click="bridge.clearKey()">清除Key</button><form method="dialog"><button>关闭</button></form>
    </div>
  </dialog>
</template>
