<script setup lang="ts">
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('display', props.bridge);
const changeFlag = (key: 'ascii' | 'motion', event: Event) => {
  props.bridge.setDisplay({ [key]: (event.currentTarget as HTMLInputElement).checked });
};
const changeBackground = (event: Event) => props.bridge.setDisplay({ background: Number((event.currentTarget as HTMLInputElement).value) });
</script>

<template>
  <dialog id="display-dialog" ref="dialog" aria-labelledby="display-title" @close="onClose" @cancel="onClose">
    <form method="dialog" class="dialog-heading"><h2 id="display-title">终端显示</h2><button aria-label="关闭">×</button></form>
    <label class="port-setting">原色 ASCII<input id="port-ascii" type="checkbox" :checked="bridge.state.display.ascii" @change="changeFlag('ascii', $event)"></label>
    <label class="port-setting">场景动态<input id="port-motion" type="checkbox" :checked="bridge.state.display.motion" @change="changeFlag('motion', $event)"></label>
    <label class="port-setting">信号底色<input id="port-background" type="range" min="0" max="0.18" step=".01" :value="bridge.state.display.background" @input="changeBackground"></label>
    <p class="small">字符画保留冷青与琥珀色。信号底色默认5%，可调0–18%；关闭字符显示可查看像素场景，动态跟随系统减少动态设置。</p>
    <form method="dialog"><button>返回街区</button></form>
  </dialog>
</template>
