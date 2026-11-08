<script setup lang="ts">
import type { SurvivalUiController } from './types';
import { useTerminalDialog } from './useTerminalDialog';
const props = defineProps<{ bridge: SurvivalUiController }>();
const { element: dialog, onClose } = useTerminalDialog('sound', props.bridge);
</script>

<template>
  <dialog id="sound-dialog" ref="dialog" class="sound-dialog" aria-labelledby="sound-title" aria-describedby="sound-description" @close="onClose" @cancel="onClose">
    <div class="dialog-heading">
      <h2 id="sound-title">开启游戏声音？</h2>
      <button id="sound-close" type="button" aria-label="静音进入" @click="bridge.setSoundEnabled(false)">×</button>
    </div>
    <p id="sound-description">开启背景音乐和按钮音效。也可以静音进入，随时在“菜单”中开启或关闭声音。</p>
    <p class="small">会记住这台设备上的选择。</p>
    <div class="sound-actions">
      <button id="sound-enable" type="button" autofocus @click="bridge.setSoundEnabled(true)">开启声音</button>
      <button id="sound-silent" type="button" @click="bridge.setSoundEnabled(false)">静音进入</button>
    </div>
  </dialog>
</template>
