import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { errorMessage, errorStatus, get } from './api';
import { pages } from './navigation';

export function usePage<T>(path: string) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const request = useRef<AbortController>(null);

  const load = useCallback(async () => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setLoading(true);
    setLoadError('');
    try {
      const result = await get<T>(path, new URLSearchParams(search), current.signal);
      if (!current.signal.aborted) setData(result);
    } catch (error) {
      if (current.signal.aborted) return;
      if (errorStatus(error) === 401) void navigate(pages.login, { replace: true });
      else setLoadError(errorMessage(error));
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, [navigate, path, search]);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  return { data, loading, loadError, load };
}

export function useAction(expires = true) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState('');
  const active = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function run(action: () => Promise<void>, onSuccess: () => void | Promise<void>) {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setActionError('');
    try {
      await action();
      if (mounted.current) await onSuccess();
    } catch (error) {
      if (!mounted.current) return;
      if (expires && errorStatus(error) === 401) void navigate(pages.login, { replace: true });
      else setActionError(errorMessage(error));
    } finally {
      active.current = false;
      if (mounted.current) setPending(false);
    }
  }

  return { pending, actionError, run };
}
