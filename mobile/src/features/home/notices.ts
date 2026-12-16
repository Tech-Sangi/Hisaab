import { useData } from '../../lib/session';

/* One reminder from the bell (api/notifications.py). Worked out fresh on every request. */
export type Notice = { kind: string; severity: 'high' | 'normal'; title: string; title_ne: string; detail: string; href: string; count: number };

export const useNotices = () => useData<Notice[]>('/notifications');
