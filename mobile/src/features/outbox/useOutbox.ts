import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { send, type Doc } from '../../lib/api';
import { addToOutbox, flushOutbox, outboxKey, readOutbox, removeFromOutbox, type OutboxItem, type OutboxStore } from '../../lib/outbox';
import { refreshCompany, useApp } from '../../lib/session';
import { getJSON, setJSON } from '../../lib/storage';
import { useOnline } from '../../ui/Offline';

const store: OutboxStore = { get: k => getJSON<OutboxItem[]>(k), set: (k, v) => setJSON(k, v) };

/* Every screen showing the queue listens here, so a bill sent in the background disappears everywhere. */
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(f => f());
let running: Promise<OutboxItem[]> | null = null;

const sender = {
  create: (payload: Record<string, unknown>, key: string) => send<Doc>('/documents', payload, { 'Idempotency-Key': key }),
  post: (id: string, key: string) => send<Doc>(`/documents/${id}/post`, undefined, { 'Idempotency-Key': key }),
};

export function useOutbox() {
  const { me } = useApp();
  const cache = useQueryClient();
  const key = outboxKey(me.tenant_id, me.id);
  const [items, setItems] = useState<OutboxItem[]>([]);
  const load = useCallback(() => { readOutbox(store, key).then(setItems); }, [key]);
  useEffect(() => { load(); listeners.add(load); return () => { listeners.delete(load); }; }, [load]);

  const flush = useCallback(async (retryRefused = false) => {
    // One run at a time, so two screens can't send the same bill at once.
    if (!running) running = flushOutbox(store, key, sender, retryRefused).finally(() => { running = null; });
    const sent = await running;
    changed();
    if (sent.length) refreshCompany(cache, me.tenant_id);
    return sent;
  }, [key, cache, me.tenant_id]);

  const add = useCallback(async (item: OutboxItem) => { await addToOutbox(store, key, item); changed(); }, [key]);
  const remove = useCallback(async (id: string) => { await removeFromOutbox(store, key, id); changed(); }, [key]);
  return { items, add, remove, flush };
}

/* Runs once behind sign-in: send the queue when the phone comes online, on return to the app, and every 30 s. */
export function useOutboxSender() {
  const online = useOnline();
  const { items, flush } = useOutbox();
  const waiting = items.some(x => !x.error);
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => {
    if (!online || !waiting) return;
    flushRef.current().catch(() => undefined);
    const timer = setInterval(() => flushRef.current().catch(() => undefined), 30_000);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') flushRef.current().catch(() => undefined); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [online, waiting]);
}
