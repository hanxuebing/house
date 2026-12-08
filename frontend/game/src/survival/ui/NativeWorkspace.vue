<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message, recordButtonResult, type MessageId } from '@district17/survival-engine';
import type { SurvivalUiController } from './types';
const props = defineProps<{ bridge: SurvivalUiController }>();
const panel = ref<HTMLElement>();
const scroll = ref<HTMLElement>();
const t = (id: MessageId, ...values: Array<string | number>) => message(props.bridge.state.locale, id, ...values);
const taskCopy = computed(() => {
  const module = props.bridge.state.workspaceModule;
  return { label: t(`ui.workspace.taskLabel.${module}`), description: t(`ui.workspace.taskDescription.${module}`) };
});
watch(() => props.bridge.state.workspaceModule, () => {
  if (scroll.value) { scroll.value.scrollTop = 0; scroll.value.scrollLeft = 0; }
}, { flush: 'post' });
let returnFocus: HTMLElement | null = null;
const requestClose = (event?: MouseEvent) => recordButtonResult(event, props.bridge.setWorkspaceOpen(false));
watch([() => props.bridge.state.workspaceOpen, () => props.bridge.state.workspaceRequired], ([open], [wasOpen, wasRequired]) => {
  const view = panel.value;
  if (!view) return;
  if (open && !wasOpen) {
    returnFocus = view.ownerDocument.activeElement as HTMLElement | null;
  } else if (!open && wasOpen) {
    if (wasRequired) {
      returnFocus = null;
      // The return changes the native module without opening its camp task.
      void nextTick(() => {
        const state = props.bridge.state;
        if (panel.value === view && !state.workspaceOpen && !state.eventActive && !state.dialog) {
          view.ownerDocument.getElementById('field-console')?.focus({ preventScroll: true });
        }
      });
      return;
    }
    const task = props.bridge.state.workspaceModule;
    const fallback = task === 'outside' ? 'field-workers' : task === 'path' ? 'field-pack' : task === 'fabricator' || task === 'ship' ? `workspace-task-${task}` : 'field-build';
    const focused = view.ownerDocument.activeElement;
    // Do not move focus away from a navigation button the player just selected.
    if (focused && !view.contains(focused) && focused !== view.ownerDocument.body) return;
    const target = returnFocus?.isConnected && returnFocus !== view.ownerDocument.body && !view.contains(returnFocus)
      ? returnFocus : view.ownerDocument.getElementById(fallback);
    target?.focus({ preventScroll: true });
  }
}, { flush: 'post' });
const onEscape = (event: KeyboardEvent) => {
  const state = props.bridge.state;
  if (event.key !== 'Escape' || !state.workspaceOpen || state.workspaceRequired || state.dialog || state.eventActive) return;
  event.preventDefault();
  requestClose();
};
onMounted(() => panel.value?.ownerDocument.addEventListener('keydown', onEscape));
onBeforeUnmount(() => panel.value?.ownerDocument.removeEventListener('keydown', onEscape));
</script>

<template>
  <div id="native-workspace" class="native-workspace">
  <section id="native-workspace-body" ref="panel" class="native-workspace-body" :data-open="bridge.state.workspaceOpen" :data-task="bridge.state.workspaceModule" :data-required="bridge.state.workspaceRequired" :data-event-active="bridge.state.eventActive" tabindex="-1" aria-labelledby="workspace-title" :aria-hidden="!bridge.state.workspaceOpen || bridge.state.eventActive" :inert="!bridge.state.workspaceOpen || bridge.state.eventActive">
    <div class="workspace-heading">
      <div class="workspace-note"><h2 id="workspace-title">{{ bridge.state.workspaceTitle }}</h2><span id="workspace-state" class="workspace-state">{{ bridge.state.workspaceRequired ? t('ui.workspace.active') : taskCopy.label }}</span></div>
      <div id="flight-mode-slot" v-once></div>
      <div class="workspace-actions">
        <button id="workspace-close" :disabled="bridge.state.workspaceRequired" :aria-label="bridge.state.workspaceRequired ? t('ui.workspace.activeLabel') : t('ui.workspace.close')" @click="requestClose">{{ bridge.state.workspaceRequired ? t('ui.workspace.activeShort') : t('ui.common.close') }} ×</button>
      </div>
    </div>
    <!-- Runtime owns this measured canvas/controls island, like the native slider below. -->
    <div id="terrain-viewport" v-once></div>
    <div id="flight-viewport" v-once></div>
    <div ref="scroll" class="workspace-scroll overflow-x-auto">
      <div v-if="taskCopy.description" class="workspace-context">
        {{ taskCopy.description }}
        <p v-if="bridge.state.workspaceModule === 'outside' && bridge.state.indoorProductionSlowdown" class="production-cold-notice" role="status">
          <strong>{{ t('ui.workspace.productionColdNotice', bridge.state.indoorProductionSlowdown) }}</strong>
          <span>{{ t('ui.workspace.productionColdRecovery', t(bridge.state.actions.fire.fireMode === 'stoke' ? 'ui.action.fire.stoke' : 'ui.action.fire.light'), t('ui.camp.temperature.mild')) }}</span>
        </p>
      </div>
      <p v-if="!bridge.state.workspaceRequired && bridge.state.buildDisabled && bridge.state.workspaceModule === 'room'" class="workspace-empty">{{ t('ui.workspace.empty') }}</p>
      <section class="legacy-card" :aria-label="bridge.state.workspaceModule === 'outside' ? t('ui.workspace.assign') : t('ui.workspace.control')">
        <div v-if="bridge.state.workspaceModule === 'outside'" class="workers-heading">
          <h3>{{ t('ui.workspace.assign') }}</h3>
          <button id="workers-reset" type="button" :disabled="bridge.state.workersDisabled"
            @click="recordButtonResult($event, bridge.resetWorkers())">{{ t('ui.workspace.resetWorkers') }}</button>
        </div>
        <div class="control-index" aria-hidden="true"><span>{{ t('ui.workspace.index') }}</span><span>{{ t('ui.workspace.terminal') }}</span></div>
        <!-- The native 700px slider, generated panels and map remain one DOM island. -->
        <div id="wrapper" v-once><div id="saveNotify" role="status">{{ t('ui.menu.saved') }}</div><div id="content"><div id="outerSlider"><div id="main"><div id="header"></div></div></div></div></div>
      </section>
      <section v-if="bridge.state.workspaceModule === 'outside'" class="workspace-production" aria-labelledby="production-title">
        <div class="production-heading"><h3 id="production-title">{{ t('ui.workspace.production') }}</h3><span>{{ t('ui.workspace.productionUnit') }}</span></div>
        <p v-if="!bridge.state.production.length" class="production-empty">{{ t('ui.workspace.productionEmpty') }}</p>
        <details v-for="resource in bridge.state.production" :key="resource.key" class="production-resource">
          <summary @mousedown.stop @keydown.stop="onEscape" @keyup.stop>
            <span class="production-output">
              <span>{{ resource.label }}</span>
              <span v-if="resource.stopped" class="production-warning-label">{{ t('ui.workspace.productionStopped') }}</span>
            </span>
            <strong :data-consuming="resource.net.startsWith('-')">{{ resource.net }}</strong>
            <span class="production-expand">{{ t('ui.workspace.productionSources') }}</span>
            <span v-if="resource.sources.some(source => source.shortages)" class="production-warnings">
              <template v-for="(source, index) in resource.sources" :key="index">
                <span v-if="source.shortages" class="production-warning-source">
                  <span class="production-warning-label">{{ resource.stopped ? source.label : t('ui.workspace.productionSourcePaused', source.label) }}</span>
                  <span v-for="shortage in source.shortages" :key="shortage">{{ shortage }}</span>
                </span>
              </template>
            </span>
          </summary>
          <dl><div v-for="(source, index) in resource.sources" :key="index"><dt>{{ source.label }}</dt><dd>{{ source.rate }}</dd></div></dl>
        </details>
        <p class="production-footnote">{{ t('ui.workspace.productionNote') }}</p>
      </section>
    </div>
  </section>
  </div>
</template>
