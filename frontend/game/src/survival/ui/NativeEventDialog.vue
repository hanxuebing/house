<script setup lang="ts">
import { message, type Locale } from '@district17/survival-engine';
import { onBeforeUnmount, ref, watch } from 'vue';
import EventIllustration from './EventIllustration.vue';
import type { EventIllustrationKind } from './event-illustration';

const props = defineProps<{ active: boolean; starting?: boolean; illustration?: EventIllustrationKind | null; motion?: boolean; locale?: Locale }>();
const panel = ref<HTMLDialogElement>();
let disposing = false;

watch([panel, () => props.active && !props.starting], ([dialog, active]) => {
  if (!dialog) return;
  if (active && !dialog.open) dialog.showModal();
  else if (!active && dialog.open) dialog.close();
}, { flush: 'post' });

const onClose = () => {
  if (!disposing && props.active && !props.starting && panel.value && !panel.value.open) panel.value.showModal();
};

onBeforeUnmount(() => {
  disposing = true;
  if (panel.value?.open) panel.value.close();
});
</script>

<template>
  <dialog id="native-event-dialog" ref="panel" :data-motion="motion !== false" :aria-label="message(locale ?? 'zh-Hans', 'ui.dialog.event.title')" @cancel.prevent @close="onClose">
    <EventIllustration v-if="active" :kind="illustration || 'signal'" :motion="motion !== false" :locale="locale" />
    <div id="native-event-host" v-once></div>
    <div id="native-event-hint" class="event-action-hint" :aria-label="message(locale ?? 'zh-Hans', 'ui.dialog.event.combatHint')"></div>
  </dialog>
</template>
