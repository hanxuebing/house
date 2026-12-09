import { onBeforeUnmount, ref, watch } from 'vue';
import type { SurvivalUiController, TerminalDialog } from './types';

/** Native modal focus/top-layer behavior, driven solely by Vue controller state. */
export function useTerminalDialog(kind: TerminalDialog, bridge: SurvivalUiController, canOpen = () => true) {
  const element = ref<HTMLDialogElement>();
  watch([element, () => bridge.state.dialog, canOpen], ([dialog, active, mayOpen]) => {
    if (!dialog) return;
    // A higher-priority modal may postpone entry while an open dialog stays underneath it.
    if (active === kind && mayOpen && !dialog.open) dialog.showModal();
    else if (active !== kind && dialog.open) dialog.close();
  }, { flush: 'post' });

  const onClose = (event: Event) => {
    if (event.type === 'close' && element.value?.open) return;
    if (bridge.state.dialog === kind) bridge.closeDialog(kind);
  };
  onBeforeUnmount(() => {
    if (element.value?.open) element.value.close();
  });
  return { element, onClose };
}
