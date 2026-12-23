/* The Ctrl K command palette and the ? shortcut sheet. Both are native <dialog>s, so the
   browser traps focus, closes them on Esc and returns focus to where it was. */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { npr, type Contact, type Doc, type Product } from './api';
import { useApp, useData } from './context';
import { kindLabel } from './components';
import { SHORTCUTS, MOD, type ShortcutGroup } from './keys';

export type PaletteMode = 'all' | 'new';
/** data: a record from the books, matched on whole text only (letters-in-order matching is for commands). */
type Item = { id: string; group: string; label: string; hint?: string; keys?: string; data?: boolean; run: () => void };

/** Scores how well a query matches a label: the text itself, then every word of it, then (if loose) its letters in order. */
export function score(query: string, text: string, loose = true) {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at === 0) return 100;
  if (at > 0) return 80 - Math.min(at, 40) / 2 + (/\s/.test(t[at - 1]) ? 15 : 0);
  if (q.split(/\s+/).every(w => t.includes(w))) return 40;
  if (!loose) return 0;
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length ? 10 : 0;
}

function Sheet({
  open,
  onClose,
  label,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return createPortal(
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && children}
    </dialog>,
    document.body,
  );
}

export type PaletteProps = {
  open: boolean;
  mode: PaletteMode;
  onClose: () => void;
  pages: { path: string; en: string; ne: string; keys?: string }[];
  onSheet: () => void;
  /** Opens the assistant; absent when it is off for this company. */
  onAssistant?: () => void;
};

export function CommandPalette({ open, mode, onClose, pages, onSheet, onAssistant }: PaletteProps) {
  const { t } = useApp();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      className="palette"
      label={mode === 'new' ? t('Start something new', 'नयाँ सुरु गर्नुहोस्') : t('Command palette', 'आदेश प्यालेट')}
    >
      <PaletteBody mode={mode} onClose={onClose} pages={pages} onSheet={onSheet} onAssistant={onAssistant} />
    </Sheet>
  );
}

function PaletteBody({ mode, onClose, pages, onSheet, onAssistant }: Omit<PaletteProps, 'open'>) {
  const app = useApp();
  const { me, t, language, setLanguage, theme, setTheme, calendar, setCalendar } = app;
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const searching = mode === 'all' && query.trim().length >= 2;
  const contacts = useData<Contact[]>('/contacts', searching);
  const products = useData<Product[]>('/products', searching);
  const documents = useData<Doc[]>('/documents', searching);

  const go = (path: string) => () => {
    onClose();
    navigate(path);
  };
  const items = useMemo(() => {
    const create: Item[] = (me.document_kinds as string[])
      .filter(k => kindLabel[k] && !['opening_stock', 'transfer', 'cash_transfer'].includes(k))
      .map(k => ({
        id: `new-${k}`,
        group: t('Start new', 'नयाँ सुरु'),
        label: `${t('New', 'नयाँ')} ${t(...kindLabel[k]).toLowerCase()}`,
        run: go(`/new/${k}`),
      }));
    if (mode === 'new') return create;
    const nav: Item[] = pages.map(p => ({
      id: `go-${p.path}`,
      group: t('Go to', 'जानुहोस्'),
      label: t(p.en, p.ne),
      keys: p.keys,
      run: go(p.path),
    }));
    const settings: Item[] = [
      {
        id: 'set-account',
        group: t('Go to', 'जानुहोस्'),
        label: t('My account', 'मेरो खाता'),
        run: go('/settings?tab=account'),
      },
      {
        id: 'set-help',
        group: t('Go to', 'जानुहोस्'),
        label: t('Help & getting started', 'सहयोग र सुरुवात'),
        run: go('/settings?tab=help'),
      },
    ];
    const prefs: Item[] = [
      ...(onAssistant
        ? [
            {
              id: 'assistant',
              group: t('Assistant', 'सहायक'),
              label: t('Ask the assistant to record something', 'सहायकलाई केही अभिलेख गर्न भन्नुहोस्'),
              keys: 'a',
              run: () => {
                onClose();
                onAssistant();
              },
            },
          ]
        : []),
      {
        id: 'pref-lang',
        group: t('Preferences', 'प्राथमिकता'),
        label: language === 'en' ? 'नेपालीमा हेर्नुहोस् (Switch to Nepali)' : 'Switch to English (अंग्रेजीमा हेर्नुहोस्)',
        keys: 'Alt L',
        run: () => {
          setLanguage(language === 'en' ? 'ne' : 'en');
          onClose();
        },
      },
      {
        id: 'pref-theme',
        group: t('Preferences', 'प्राथमिकता'),
        label:
          theme === 'dark'
            ? t('Switch to light mode', 'उज्यालो मोडमा जानुहोस्')
            : t('Switch to dark mode', 'अँध्यारो मोडमा जानुहोस्'),
        run: () => {
          setTheme(theme === 'dark' ? 'light' : 'dark');
          onClose();
        },
      },
      {
        id: 'pref-cal',
        group: t('Preferences', 'प्राथमिकता'),
        label:
          calendar === 'ad'
            ? t('Show dates in BS (Bikram Sambat)', 'मिति बि.सं. मा देखाउनुहोस्')
            : t('Show dates in AD', 'मिति ई.सं. मा देखाउनुहोस्'),
        run: () => {
          setCalendar(calendar === 'ad' ? 'bs' : 'ad');
          onClose();
        },
      },
      {
        id: 'help-guide',
        group: t('Help', 'सहयोग'),
        label: t('Open the user guide', 'प्रयोगकर्ता गाइड खोल्नुहोस्'),
        hint: t('New tab', 'नयाँ ट्याब'),
        run: () => {
          onClose();
          window.open(language === 'ne' ? '/ne/guide' : '/guide', '_blank', 'noopener');
        },
      },
      {
        id: 'help-keys',
        group: t('Help', 'सहयोग'),
        label: t('Keyboard shortcuts', 'किबोर्ड सर्टकट'),
        keys: '?',
        run: () => {
          onClose();
          onSheet();
        },
      },
    ];
    const found: Item[] = [];
    if (searching) {
      for (const c of contacts.data ?? [])
        found.push({
          id: `c-${c.id}`,
          data: true,
          group: t('Contacts', 'सम्पर्क'),
          label: c.name,
          hint: [c.phone, c.pan && `PAN ${c.pan}`].filter(Boolean).join(', '),
          run: go(`/contacts/${c.id}`),
        });
      for (const p of products.data ?? [])
        found.push({
          id: `p-${p.id}`,
          data: true,
          group: t('Products', 'वस्तुहरू'),
          label: p.name,
          hint: p.sku || undefined,
          run: go(`/inventory?product=${p.id}`),
        });
      for (const d of documents.data ?? [])
        found.push({
          id: `d-${d.id}`,
          data: true,
          group: t('Bills and entries', 'बीजक र प्रविष्टि'),
          label: [d.number || t(...(kindLabel[d.kind] ?? [d.kind, d.kind])), d.contact_name].filter(Boolean).join(', '),
          hint: `${t(...(kindLabel[d.kind] ?? [d.kind, d.kind]))}, ${npr(d.total)}`,
          run: go(`/documents/${d.id}`),
        });
    }
    return [...create, ...nav, ...settings, ...prefs, ...found];
  }, [
    mode,
    pages,
    language,
    theme,
    calendar,
    searching,
    contacts.data,
    products.data,
    documents.data,
    me,
    onAssistant,
  ]);

  const shown = useMemo(() => {
    const ranked = items
      .map((item, i) => ({ item, s: score(query, `${item.label} ${item.hint ?? ''}`, !item.data), i }))
      .filter(x => x.s > 0);
    if (query.trim()) {
      // Best group first, best match first within it, so each group heading shows once.
      const best = new Map<string, number>();
      const first = new Map<string, number>();
      for (const x of ranked) {
        best.set(x.item.group, Math.max(best.get(x.item.group) ?? 0, x.s));
        if (!first.has(x.item.group)) first.set(x.item.group, x.i);
      }
      const rank = (x: (typeof ranked)[number]) => [best.get(x.item.group)!, -first.get(x.item.group)!];
      ranked.sort((a, b) => {
        const [ga, fa] = rank(a),
          [gb, fb] = rank(b);
        return gb - ga || fb - fa || b.s - a.s || a.i - b.i;
      });
    }
    return ranked.slice(0, 40).map(x => x.item);
  }, [items, query]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const optionId = (i: number) => `${listId}-o${i}`;
  let lastGroup = '';
  const loading = searching && (contacts.isPending || products.isPending || documents.isPending);
  return (
    <div className="palette-body">
      <div className="palette-search">
        <Search size={18} aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown.length ? optionId(active) : undefined}
          aria-label={
            mode === 'new'
              ? t('What do you want to start?', 'के सुरु गर्ने?')
              : t('Search pages, actions, contacts, bills', 'पेज, काम, सम्पर्क, बीजक खोज्नुहोस्')
          }
          placeholder={
            mode === 'new'
              ? t('What do you want to start?', 'के सुरु गर्ने?')
              : t('Type a page, action, customer or bill number…', 'पेज, काम, ग्राहक वा बीजक नम्बर लेख्नुहोस्…')
          }
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive(a => (shown.length ? (a + 1) % shown.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive(a => (shown.length ? (a - 1 + shown.length) % shown.length : 0));
            } else if (e.key === 'Home' && e.ctrlKey) {
              setActive(0);
            } else if (e.key === 'End' && e.ctrlKey) {
              setActive(Math.max(0, shown.length - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              shown[active]?.run();
            }
          }}
        />
        <button type="button" className="icon-button" aria-label={t('Close', 'बन्द')} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <ul className="palette-list" id={listId} role="listbox" ref={listRef} aria-label={t('Results', 'नतिजा')}>
        {shown.map((item, i) => {
          const heading = item.group !== lastGroup ? item.group : '';
          lastGroup = item.group;
          return (
            <li
              key={item.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              className={heading ? 'palette-option first' : 'palette-option'}
              data-group={heading || undefined}
              onMouseMove={() => i !== active && setActive(i)}
              onClick={item.run}
            >
              <span className="palette-label">
                {item.label}
                {item.hint && <small>{item.hint}</small>}
              </span>
              {item.keys && <kbd>{item.keys}</kbd>}
              {i === active && <CornerDownLeft size={15} aria-hidden className="palette-enter" />}
            </li>
          );
        })}
      </ul>
      <p className="palette-status" role="status">
        {loading
          ? t('Searching your books…', 'खोज्दै…')
          : shown.length
            ? t(`${shown.length} results`, `${shown.length} नतिजा`)
            : t(
                'Nothing matches. Try a name, phone, PAN or bill number.',
                'केही मिलेन। नाम, फोन, PAN वा बीजक नम्बर लेख्नुहोस्।',
              )}
      </p>
      <p className="palette-foot" aria-hidden="true">
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> {t('move', 'सार्नुहोस्')}
        </span>
        <span>
          <kbd>Enter</kbd> {t('open', 'खोल्नुहोस्')}
        </span>
        <span>
          <kbd>Esc</kbd> {t('close', 'बन्द')}
        </span>
      </p>
    </div>
  );
}

const GROUPS: [ShortcutGroup, string, string][] = [
  ['general', 'Anywhere', 'जहाँसुकै'],
  ['go', 'Go to a page (press g, then the letter)', 'पेजमा जानुहोस् (g थिचेर अक्षर थिच्नुहोस्)'],
  ['editing', 'In forms and bills', 'फारम र बीजकमा'],
];

export function ShortcutSheet({
  open,
  onClose,
  allowed,
}: {
  open: boolean;
  onClose: () => void;
  allowed: (path: string) => boolean;
}) {
  const { t, language } = useApp();
  return (
    <Sheet open={open} onClose={onClose} className="shortcut-sheet" label={t('Keyboard shortcuts', 'किबोर्ड सर्टकट')}>
      <div className="modal-heading">
        <h2>{t('Keyboard shortcuts', 'किबोर्ड सर्टकट')}</h2>
        <button type="button" className="icon-button" aria-label={t('Close', 'बन्द')} onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <p className="shortcut-intro">
        {t(
          `Everything in Hisaab works from the keyboard. Press ${MOD} K to jump anywhere; Tab moves between fields.`,
          `Hisaab का सबै काम किबोर्डबाट गर्न सकिन्छ। जहाँ पनि जान ${MOD} K थिच्नुहोस्; Tab ले अर्को फिल्डमा लैजान्छ।`,
        )}
      </p>
      <div className="shortcut-groups">
        {GROUPS.map(([group, en, ne]) => (
          <section key={group}>
            <h3>{t(en, ne)}</h3>
            <dl>
              {SHORTCUTS.filter(s => s.group === group && (!s.path || allowed(s.path))).map(s => (
                <div key={s.keys}>
                  <dt>
                    {s.keys.split(' ').map((k, i) => (
                      <kbd key={i}>{k}</kbd>
                    ))}
                  </dt>
                  <dd>{t(s.en, s.ne)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="shortcut-intro">
        <a href={language === 'ne' ? '/ne/guide/keyboard' : '/guide/keyboard'} target="_blank" rel="noopener">
          {t(
            'More about the keyboard and screen readers (opens in a new tab)',
            'किबोर्ड र स्क्रिन रिडरबारे थप (नयाँ ट्याबमा खुल्छ)',
          )}
        </a>
      </p>
    </Sheet>
  );
}
