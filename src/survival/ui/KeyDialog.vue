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
    <input id="port-api-key" class="w-full" type="password" autocomplete="off" spellcheck="false" :value="bridge.state.key.draft" :placeholder="bridge.state.key.configured ? '已设置 Key · 可输入新 Key 替换' : '输入 360 智脑 API Key'" @input="changeDraft">
    <p class="small">Key 仅在本页启用。检测连通和主动交涉会调用 Jev，可能消耗账户额度。主动交涉连接失败时使用本地回应。</p>
    <p id="key-status" role="status">{{ bridge.state.key.status }}</p>
    <div class="actions">
      <button id="key-apply" :disabled="!bridge.state.key.draft.trim()" @click="bridge.applyKey()">本页启用</button>
      <button id="key-check" :disabled="bridge.state.key.checking || (!bridge.state.key.draft.trim() && !bridge.state.key.configured)" @click="bridge.checkKey()">{{ bridge.state.key.checking ? '检测中…' : '检测连通' }}</button>
      <button id="key-clear" @click="bridge.clearKey()">清除Key</button><form method="dialog"><button>关闭</button></form>
    </div>
  </dialog>
</template>
