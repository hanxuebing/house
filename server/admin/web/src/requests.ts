import { onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { errorMessage, errorStatus, get } from './api';
import { pages, useNavigate } from './navigation';

export function usePage<T>(path: string, query: URLSearchParams) {
  const navigate = useNavigate();
  const data = shallowRef<T>();
  const loading = ref(true);
  const loadError = ref('');
  let request: AbortController | undefined;

  async function load() {
    request?.abort();
    const current = new AbortController();
    request = current;
    loading.value = true;
    loadError.value = '';
    try {
      const result = await get<T>(path, query, current.signal);
      if (!current.signal.aborted) data.value = result;
    } catch (error) {
      if (current.signal.aborted) return;
      if (errorStatus(error) === 401) navigate(pages.login, true);
      else loadError.value = errorMessage(error);
    } finally {
      if (!current.signal.aborted) loading.value = false;
    }
  }

  onMounted(load);
  onUnmounted(() => request?.abort());
  return { data, loading, loadError, load };
}

export function useAction(expires = true) {
  const navigate = useNavigate();
  const pending = ref(false);
  const actionError = ref('');
  let mounted = true;
  onUnmounted(() => { mounted = false; });

  async function run(action: () => Promise<void>, onSuccess: () => void | Promise<void>) {
    if (pending.value) return;
    pending.value = true;
    actionError.value = '';
    try {
      await action();
      if (mounted) await onSuccess();
    } catch (error) {
      if (!mounted) return;
      if (expires && errorStatus(error) === 401) navigate(pages.login, true);
      else actionError.value = errorMessage(error);
    } finally {
      pending.value = false;
    }
  }

  return { pending, actionError, run };
}
