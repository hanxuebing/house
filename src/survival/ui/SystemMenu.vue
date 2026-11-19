<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { extraLanguages } from '@district17/survival-engine/startup';
import { message, normalizeLocale, recordButtonResult, type MessageId } from '@district17/survival-engine';
import type { SurvivalUiController, TerminalDialog } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const t = (id: MessageId) => message(props.bridge.state.locale, id);
const changeLocale = (event: Event) => {
  const select = event.currentTarget as HTMLSelectElement;
  props.bridge.setLocale(normalizeLocale(select.value));
  select.value = props.bridge.state.locale;
};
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
const openTool = (event: MouseEvent, kind: TerminalDialog) => {
  close(true);
  recordButtonResult(event, props.bridge.openDialog(kind));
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
    <summary id="terminal-system-toggle" aria-controls="terminal-system-panel" :aria-label="t('ui.menu.open')" @mousedown.stop>{{ t('ui.menu.title') }} <span aria-hidden="true">⌄</span></summary>
    <div id="terminal-system-panel" class="header-system-panel">
      <div class="header-system-tools">
        <div class="header-save">
          <button id="port-save" :disabled="!bridge.state.saveAvailable" @click="recordButtonResult($event, bridge.saveProgress())">{{ t('ui.menu.save') }}</button>
          <span class="header-save-result" role="status" :data-failed="bridge.state.saveFailed">{{ bridge.state.saveMessage }}</span>
        </div>
        <button id="port-sound" type="button" role="switch" :aria-label="t('ui.menu.gameSound')" :aria-checked="bridge.state.sound.enabled" @click="bridge.setSoundEnabled(!bridge.state.sound.enabled)">{{ t(bridge.state.sound.enabled ? 'ui.menu.soundOn' : 'ui.menu.soundOff') }}</button>
        <button v-if="bridge.state.key.available" id="port-key" aria-haspopup="dialog" @click="openTool($event, 'key')">{{ t('ui.menu.jev') }}</button>
        <label for="port-language">{{ t('ui.language.label') }}</label>
        <select id="port-language" :value="bridge.state.locale" :disabled="!bridge.state.saveAvailable" @change="changeLocale">
          <option value="zh-Hans" lang="zh-Hans">{{ t('ui.language.zhHans') }}</option>
          <option value="en" lang="en">{{ t('ui.language.en') }}</option>
          <option v-for="[code, name] in extraLanguages" :key="code" :value="code" :lang="code">{{ name }}</option>
        </select>
        <small v-if="bridge.state.locale === 'en'">{{ t('ui.language.preview') }}</small>
        <small v-if="bridge.state.languageMessage" role="alert">{{ bridge.state.languageMessage }}</small>
      </div>
      <div ref="nativeMenu" id="terminal-menu-slot" v-once @click.capture="nativeAction"></div>
    </div>
  </details>
</template>
