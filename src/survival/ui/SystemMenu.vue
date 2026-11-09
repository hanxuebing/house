<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { SurvivalUiController, TerminalDialog } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const menu = ref<HTMLDetailsElement>();
const nativeMenu = ref<HTMLElement>();
let observer: MutationObserver | undefined;
let owner: Document | undefined;

const close = (restoreFocus = false) => {
  if (!menu.value?.open) return;
  menu.value.open = false;
  if (restoreFocus) menu.value.querySelector('summary')?.focus();
};
const closeOutside = (event: Event) => {
  if (event.target && !menu.value?.contains(event.target as Node)) close();
};
const openTool = (kind: TerminalDialog) => {
  close(true);
  props.bridge.openDialog(kind);
};
const nativeAction = (event: MouseEvent) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('.menuBtn');
  if (target && !target.matches('select, input')) close(true);
};
const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') { event.preventDefault(); close(true); return; }
  const target = event.target as HTMLElement;
  if (['Enter', ' '].includes(event.key) && target.matches('.menuBtn[role="button"]')) {
    event.preventDefault(); target.click();
  }
};
onMounted(() => {
  owner = menu.value?.ownerDocument;
  owner?.addEventListener('pointerdown', closeOutside);
  owner?.addEventListener('focusin', closeOutside);
  const makeAccessible = () => nativeMenu.value?.querySelectorAll<HTMLElement>('.menuBtn').forEach(target => {
    if (target.matches('button, a, input, select, textarea')) return;
    target.setAttribute('role', 'button'); target.tabIndex = 0;
  });
  makeAccessible();
  observer = new MutationObserver(makeAccessible);
  if (nativeMenu.value) observer.observe(nativeMenu.value, { childList: true, subtree: true });
});
onBeforeUnmount(() => {
  observer?.disconnect();
  owner?.removeEventListener('pointerdown', closeOutside);
  owner?.removeEventListener('focusin', closeOutside);
});
</script>

<template>
  <details ref="menu" id="terminal-system" class="header-system" @keydown.stop="onKeydown" @keyup.stop>
    <summary id="terminal-system-toggle" aria-controls="terminal-system-panel" aria-label="终端菜单" @mousedown.stop>菜单 <span aria-hidden="true">⌄</span></summary>
    <div id="terminal-system-panel" class="header-system-panel">
      <div class="header-system-tools">
        <div class="header-save">
          <button id="port-save" :disabled="!bridge.state.saveAvailable" @click="bridge.saveProgress()">立即保存</button>
          <span class="header-save-result" role="status" :data-failed="bridge.state.saveFailed">{{ bridge.state.saveMessage }}</span>
        </div>
        <button id="port-sound" type="button" role="switch" aria-label="游戏声音" :aria-checked="bridge.state.sound.enabled" @click="bridge.setSoundEnabled(!bridge.state.sound.enabled)">声音{{ bridge.state.sound.enabled ? '已开启 · 点击关闭' : '已关闭 · 点击开启' }}</button>
        <button v-if="bridge.state.key.available" id="port-key" aria-haspopup="dialog" @click="openTool('key')">Jev · 可选</button>
      </div>
      <div ref="nativeMenu" id="terminal-menu-slot" v-once @click.capture="nativeAction"></div>
    </div>
  </details>
</template>
