import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { HandCoins, PackagePlus, Plus, Receipt, X, type LucideIcon } from 'lucide-react';
import type { Me } from './api';
import { useApp } from './context';

type QuickAction = { kind: string; Icon: LucideIcon; en: string; ne: string; hintEn: string; hintNe: string };

const ACTIONS: QuickAction[] = [
  {
    kind: 'sale',
    Icon: Plus,
    en: 'New sale',
    ne: 'नयाँ बिक्री',
    hintEn: 'Cash, QR or credit',
    hintNe: 'नगद, QR वा उधारो',
  },
  {
    kind: 'receipt',
    Icon: HandCoins,
    en: 'Record receipt',
    ne: 'प्राप्ति लेख्नुहोस्',
    hintEn: 'From a customer',
    hintNe: 'ग्राहकबाट',
  },
  {
    kind: 'goods_receipt',
    Icon: PackagePlus,
    en: 'Buy stock',
    ne: 'सामान किन्नुहोस्',
    hintEn: 'Receive goods',
    hintNe: 'सामान प्राप्त',
  },
  {
    kind: 'expense',
    Icon: Receipt,
    en: 'Record expense',
    ne: 'खर्च लेख्नुहोस्',
    hintEn: 'Rent, fuel, wages',
    hintNe: 'भाडा, इन्धन, ज्याला',
  },
];

/** The everyday entries this person's role may start. Empty for a Viewer. */
export function quickActions(me: Me): QuickAction[] {
  const kinds = me.document_kinds as string[];
  return ACTIONS.filter(a => kinds.includes(a.kind));
}

function ActionLinks({ items }: { items: QuickAction[] }) {
  const { t } = useApp();
  return (
    <>
      {items.map(({ kind, Icon, en, ne, hintEn, hintNe }) => (
        <Link key={kind} to={`/new/${kind}`} className={kind === 'sale' ? 'quick-action primary' : 'quick-action'}>
          <Icon size={20} aria-hidden />
          <span>
            <strong>{t(en, ne)}</strong>
            <small>{t(hintEn, hintNe)}</small>
          </span>
        </Link>
      ))}
    </>
  );
}

/** The strip at the top of the Overview. */
export function QuickActions() {
  const { me, t } = useApp();
  const items = quickActions(me);
  if (!items.length) return null;
  return (
    <nav className="quick-actions" aria-label={t('Quick actions', 'छिटो काम')}>
      <ActionLinks items={items} />
    </nav>
  );
}

/** The bottom bar's centre New button and the sheet it opens (phones and tablets). */
export function NewButton() {
  const { me, t } = useApp();
  const items = quickActions(me);
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) {
      dialog.close();
      buttonRef.current?.focus();
    }
  }, [open]);

  if (!items.length) return null;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="tab-new"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="tab-new-mark" aria-hidden>
          <Plus size={20} strokeWidth={2.2} />
        </span>
        <span>{t('New', 'नयाँ')}</span>
      </button>
      {createPortal(
        <dialog
          ref={dialogRef}
          className="new-sheet"
          aria-labelledby="new-sheet-title"
          onCancel={e => {
            e.preventDefault();
            setOpen(false);
          }}
          onClick={e => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="new-sheet-head">
            <h2 id="new-sheet-title">{t('Start something new', 'नयाँ सुरु गर्नुहोस्')}</h2>
            <button type="button" className="icon-button" aria-label={t('Close', 'बन्द')} onClick={() => setOpen(false)}>
              <X size={20} />
            </button>
          </div>
          <div className="new-sheet-actions" onClick={() => setOpen(false)}>
            <ActionLinks items={items} />
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
