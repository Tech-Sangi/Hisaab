import { useCallback, useEffect, useState } from 'react';
import { getPref, setPref } from './storage';

/* A choice kept on this phone (receipt paper, reminders, crash reports). Every screen using the same key
   sees a change at once. */
const listeners = new Map<string, Set<(v: string | null) => void>>();

export function usePhonePref(key: string, fallback: string) {
  const [value, setValue] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    getPref(key).then(v => { if (live) setValue(v); });
    const set = listeners.get(key) ?? new Set(); set.add(setValue); listeners.set(key, set);
    return () => { live = false; set.delete(setValue); };
  }, [key]);
  const update = useCallback((v: string) => { setPref(key, v); listeners.get(key)?.forEach(f => f(v)); }, [key]);
  return [value ?? fallback, update] as const;
}
