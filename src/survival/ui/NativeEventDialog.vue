<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import EventIllustration from './EventIllustration.vue';
import type { EventIllustrationKind } from './event-illustration';

const props = defineProps<{ active: boolean; illustration?: EventIllustrationKind | null; motion?: boolean }>();
const panel = ref<HTMLDialogElement>();
let disposing = false;

watch([panel, () => props.active], ([dialog, active]) => {
  if (!dialog) return;
  if (active && !dialog.open) dialog.showModal();
  else if (!active && dialog.open) dialog.close();
}, { flush: 'post' });

const onClose = () => {
  if (!disposing && props.active && panel.value && !panel.value.open) panel.value.showModal();
};

onBeforeUnmount(() => {
  disposing = true;
  if (panel.value?.open) panel.value.close();
});
</script>

<template>
  <dialog id="native-event-dialog" ref="panel" aria-label="当前事件" @cancel.prevent @close="onClose">
    <EventIllustration v-if="active" :kind="illustration || 'signal'" :motion="motion !== false" />
    <div id="native-event-host" v-once></div>
    <div id="native-event-hint" class="event-action-hint" aria-label="战斗行动说明"></div>
  </dialog>
</template>
