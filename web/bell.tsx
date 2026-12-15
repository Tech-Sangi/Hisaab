import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useApp, useData } from './context';

/* What needs attention right now. The server works the list out fresh each time, so an item
   leaves the bell by itself once it has been dealt with. */
type Notice = {
  kind: string;
  severity: 'high' | 'normal';
  title: string;
  title_ne: string;
  detail: string;
  href: string;
  count: number;
};

export function NotificationBell() {
  const { t, language } = useApp();
  const query = useData<Notice[]>('/notifications');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const items = query.data || [];
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const label = items.length
    ? t(`Reminders: ${items.length} need attention`, `सूचना: ${items.length} वटामा ध्यान दिनुपर्छ`)
    : t('Reminders: nothing needs attention', 'सूचना: ध्यान दिनुपर्ने केही छैन');
  return (
    <div className="bell" ref={box}>
      <button
        ref={button}
        type="button"
        className="small-button bell-button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(x => !x)}
      >
        <Bell size={17} />
        {items.length > 0 && (
          <span className={`bell-count ${items.some(x => x.severity === 'high') ? 'high' : ''}`} aria-hidden="true">
            {items.length}
          </span>
        )}
      </button>
      {open && (
        <section id={panelId} className="bell-panel" aria-label={t('Reminders', 'सूचना')}>
          <h2>{t('Needs attention', 'ध्यान दिनुपर्ने')}</h2>
          {query.isPending ? (
            <p className="bell-empty">{t('Checking…', 'जाँच गर्दै…')}</p>
          ) : query.error ? (
            <p className="bell-empty">
              {t(
                'Couldn’t load reminders. Check your connection and open this again.',
                'सूचना लोड भएन। इन्टरनेट जाँचेर फेरि खोल्नुहोस्।',
              )}
            </p>
          ) : !items.length ? (
            <p className="bell-empty">{t('Nothing needs your attention right now.', 'अहिले ध्यान दिनुपर्ने केही छैन।')}</p>
          ) : (
            <ul>
              {items.map(x => (
                <li key={x.kind} className={x.severity}>
                  <Link to={x.href} onClick={() => setOpen(false)}>
                    <strong>{language === 'ne' ? x.title_ne : x.title}</strong>
                    <span>{x.detail}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
