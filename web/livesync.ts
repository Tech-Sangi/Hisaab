import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { refreshCompany } from './context';

/*
 * Keep this tab in step with the phone app and other people's browsers. Every write in the company bumps a
 * counter on the server; when it moves, refetch the company's data. Polls only while the tab is visible,
 * and checks at once when the person comes back to it.
 */
export function useLiveSync(tenant: string, interval = 20_000) {
  const cache = useQueryClient();
  const seen = useRef<number | null>(null);
  useEffect(() => {
    let stopped = false;
    async function check() {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      try {
        const { version } = await api<{ version: number }>('/changes');
        if (stopped) return;
        if (seen.current !== null && version !== seen.current) await refreshCompany(cache, tenant);
        seen.current = version;
      } catch {
        /* the next tick tries again; errors already show on the screens that need the data */
      }
    }
    check();
    const timer = window.setInterval(check, interval);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [cache, tenant, interval]);
}
