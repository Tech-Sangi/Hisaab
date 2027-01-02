import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
} from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { UseQueryResult } from '@tanstack/react-query';
import { useApp, DateText } from './context';
import { npr, type Doc } from './api';

export function Field({
  label,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
export function Select({
  label,
  hint,
  error,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; error?: string; children: ReactNode }) {
  const id = useId();
  const note = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} aria-invalid={error ? true : undefined} aria-describedby={note} {...props}>
        {children}
      </select>
      {error ? (
        <small id={note} className="field-error" role="alert">
          {error}
        </small>
      ) : (
        hint && <small id={note}>{hint}</small>
      )}
    </div>
  );
}
/* Owner and Accountant, once there is somewhere to move money to. */
export function MoveMoneyLink() {
  const { t, me } = useApp();
  if (!['Owner', 'Accountant'].includes(me.role) || me.warehouses.length < 2) return null;
  return (
    <Link className="button quiet" to="/new/cash_transfer">
      <ArrowLeftRight size={17} />
      {t('Move money between warehouses', 'गोदामबीच रकम सार्नुहोस्')}
    </Link>
  );
}
export function ErrorNotice({ error }: { error: unknown }) {
  return error ? (
    <div className="notice error" role="alert">
      <AlertCircle size={18} />
      <span>{error instanceof Error ? error.message : String(error)}</span>
    </div>
  ) : null;
}
export function Success({ children }: { children: ReactNode }) {
  return (
    <div className="notice success" role="status">
      <Check size={18} />
      <span>{children}</span>
    </div>
  );
}
export function Empty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <FileText size={30} strokeWidth={1.3} />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function Loading() {
  return (
    <div className="skeleton" role="status" aria-label="Loading records">
      <div />
      <div />
      <div />
      <span className="sr-only">Loading records</span>
    </div>
  );
}
export function QueryState<T>({
  query,
  children,
  back,
}: {
  query: UseQueryResult<T, Error>;
  children: (data: T) => ReactNode;
  /* Where to send someone when the record doesn't exist; retrying a 404 can't help. */
  back?: { to: string; label: string };
}) {
  const { t } = useApp();
  if (query.isPending) return <Loading />;
  if (query.isError && (query.error as { status?: number }).status === 404)
    return (
      <div className="empty">
        <FileText size={30} strokeWidth={1.3} />
        <h1>{t('This record isn’t here', 'यो रेकर्ड भेटिएन')}</h1>
        <p>
          {t(
            'It may have been deleted, or the link is for another company.',
            'यो मेटाइएको हुन सक्छ, वा लिंक अर्को कम्पनीको हो।',
          )}
        </p>
        <Link className="button" to={back?.to ?? '/'}>
          {back?.label ?? t('Go to the dashboard', 'ड्यासबोर्डमा जानुहोस्')}
        </Link>
      </div>
    );
  if (query.isError)
    return (
      <div className="error-region">
        <ErrorNotice error={query.error} />
        <button className="button quiet" onClick={() => query.refetch()}>
          <RefreshCw size={16} />
          {t('Retry', 'पुनः प्रयास')}
        </button>
      </div>
    );
  return <>{children(query.data)}</>;
}
export function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search records',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="search">
      <Search size={17} />
      <span className="sr-only">{placeholder}</span>
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
      {value && (
        <button aria-label="Clear search" onClick={() => onChange('')}>
          <X size={15} />
        </button>
      )}
    </label>
  );
}
export function Status({ status }: { status: string }) {
  const { t } = useApp();
  return (
    <span className={`status ${status}`}>
      {status === 'posted'
        ? t('Posted', 'प्रविष्ट')
        : status === 'draft'
          ? t('Draft', 'मस्यौदा')
          : status === 'paid'
            ? t('Paid', 'भुक्तानी भयो')
            : status === 'overdue'
              ? t('Overdue', 'भाका नाघेको')
              : status}
    </span>
  );
}
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={headingId}
      onCancel={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-heading">
        <h2 id={headingId}>{title}</h2>
        <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Button({
  children,
  busy,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return (
    <button {...props} className={props.className ?? 'button'} disabled={busy || props.disabled} aria-busy={busy}>
      {busy && <LoaderCircle size={16} className="spin" />}
      {children}
    </button>
  );
}
export const kindLabel: Record<string, [string, string]> = {
  sale: ['Sales invoice', 'बिक्री बीजक'],
  quotation: ['Quotation', 'मूल्य प्रस्ताव'],
  purchase_order: ['Purchase order', 'खरिद आदेश'],
  goods_receipt: ['Goods receipt', 'सामान प्राप्ति'],
  purchase_bill: ['Supplier bill', 'आपूर्तिकर्ता बीजक'],
  sale_return: ['Sales return', 'बिक्री फिर्ता'],
  purchase_return: ['Purchase return', 'खरिद फिर्ता'],
  receipt: ['Customer receipt', 'ग्राहकबाट प्राप्ति'],
  payment: ['Supplier payment', 'आपूर्तिकर्तालाई भुक्तानी'],
  expense: ['Expense', 'खर्च'],
  journal: ['Journal entry', 'जर्नल प्रविष्टि'],
  opening_balance: ['Opening balances', 'सुरु मौज्दात'],
  opening_stock: ['Opening stock', 'सुरु सामान'],
  stock_adjustment: ['Stock adjustment', 'मौज्दात समायोजन'],
  transfer: ['Stock transfer', 'मौज्दात स्थानान्तरण'],
  cash_transfer: ['Money moved', 'रकम सारिएको'],
};
/* Transactions read like a day book: rows grouped under the day they happened, newest first. */
export function DocumentsTable({ docs, showContact = true }: { docs: Doc[]; showContact?: boolean }) {
  const { t } = useApp();
  if (!docs.length)
    return (
      <Empty
        title={t('No transactions yet', 'कारोबार छैन')}
        description={t('Create a draft to start tracking your business.', 'कारोबार सुरु गर्न मस्यौदा बनाउनुहोस्।')}
      />
    );
  return (
    <Paged rows={docs}>
      {shown => (
        <div className="table-scroll" tabIndex={0} aria-label={t('Transactions', 'कारोबार')}>
          <table className="day-book">
            <thead>
              <tr>
                <th>{t('Date', 'मिति')}</th>
                <th>{t('Document', 'कागजात')}</th>
                {showContact && <th>{t('Customer / supplier', 'ग्राहक / आपूर्तिकर्ता')}</th>}
                <th>{t('Status', 'अवस्था')}</th>
                <th className="numeric">{t('Amount', 'रकम')}</th>
                <th className="numeric">{t('Outstanding', 'बाँकी')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(doc => {
                const billed = ['sale', 'purchase_bill'].includes(doc.kind);
                return (
                  <tr key={doc.id}>
                    <td className="cell-date">
                      <DateText value={doc.date} />
                    </td>
                    <td className="cell-doc">
                      <Link className="record-link" to={`/documents/${doc.id}`}>
                        {doc.number || t('Draft', 'मस्यौदा')}
                      </Link>
                      <small>{t(...(kindLabel[doc.kind] || [doc.kind, doc.kind]))}</small>
                    </td>
                    {showContact && (
                      <td className="cell-party">
                        {doc.contact_id ? (
                          <Link className="party-link" to={`/contacts/${doc.contact_id}`}>
                            <span className="party-avatar" aria-hidden="true">
                              {(doc.contact_name || '?')
                                .split(/\s+/)
                                .filter(Boolean)
                                .map(w => w[0])
                                .slice(0, 2)
                                .join('')
                                .toUpperCase()}
                            </span>
                            {doc.contact_name}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
                    <td className="cell-status">
                      <Status
                        status={
                          doc.status === 'posted' && billed && Number(doc.outstanding) === 0 ? 'paid' : doc.status
                        }
                      />
                    </td>
                    <td className="numeric cell-amount">{npr(doc.total)}</td>
                    <td className={`numeric cell-due${billed && Number(doc.outstanding) > 0 ? ' has-due' : ''}`}>
                      {billed ? (
                        <>
                          <span className="mobile-label">{t('Due', 'बाँकी')} </span>
                          {npr(doc.outstanding)}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Paged>
  );
}

/* Long lists show 20 rows at a time. Printing shows every row, so a printed report is never cut short.
   The page goes back to 1 when the list changes length, e.g. after a search or filter. */
export function Paged<T>({
  rows,
  size = 20,
  reveal,
  children,
}: {
  rows: T[];
  size?: number;
  reveal?: (row: T) => boolean;
  children: (shown: T[]) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [printing, setPrinting] = useState(false);
  const target = reveal ? rows.findIndex(reveal) : -1;
  useEffect(() => setPage(target >= 0 ? Math.floor(target / size) + 1 : 1), [rows.length, target, size]);
  useEffect(() => {
    const on = () => setPrinting(true),
      off = () => setPrinting(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => {
      window.removeEventListener('beforeprint', on);
      window.removeEventListener('afterprint', off);
    };
  }, []);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const shown = printing ? rows : rows.slice((current - 1) * size, current * size);
  return (
    <>
      {children(shown)}
      {pages > 1 && <Pager page={current} pages={pages} total={rows.length} size={size} onPage={setPage} />}
    </>
  );
}

function Pager({
  page,
  pages,
  total,
  size,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  size: number;
  onPage: (page: number) => void;
}) {
  const { t } = useApp();
  const first = (page - 1) * size + 1,
    last = Math.min(page * size, total);
  return (
    <nav className="pager" aria-label={t('Pages', 'पृष्ठहरू')}>
      <span className="pager-count">{t(`Showing ${first}–${last} of ${total}`, `${total} मध्ये ${first}–${last}`)}</span>
      <div className="pager-controls">
        <button type="button" className="button quiet" disabled={page === 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft size={16} />
          {t('Previous', 'अघिल्लो')}
        </button>
        <span className="pager-page" aria-live="polite">
          {t(`Page ${page} of ${pages}`, `पृष्ठ ${page} / ${pages}`)}
        </span>
        <button type="button" className="button quiet" disabled={page === pages} onClick={() => onPage(page + 1)}>
          {t('Next', 'अर्को')}
          <ChevronRight size={16} />
        </button>
      </div>
    </nav>
  );
}
/** A row of tabs that the arrow keys, Home and End move through (the ARIA tabs pattern).
    Only the selected tab is in the Tab order, so Tab goes straight on to the content. */
export function TabBar({
  items,
  value,
  onChange,
  label,
  className = 'page-tabs',
  vertical = false,
}: {
  items: (readonly [string, string, string] | string[])[];
  value: string;
  onChange: (key: string) => void;
  label: string;
  className?: string;
  vertical?: boolean;
}) {
  const { t } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const keys = items.map(([key]) => key);
  const move = (e: React.KeyboardEvent) => {
    const at = keys.indexOf(value);
    const next =
      e.key === (vertical ? 'ArrowDown' : 'ArrowRight')
        ? (at + 1) % keys.length
        : e.key === (vertical ? 'ArrowUp' : 'ArrowLeft')
          ? (at - 1 + keys.length) % keys.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? keys.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(keys[next]);
    requestAnimationFrame(() => ref.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus());
  };
  return (
    <div
      ref={ref}
      className={className}
      role="tablist"
      aria-label={label}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      onKeyDown={move}
    >
      {items.map(([key, en, ne]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          tabIndex={value === key ? 0 : -1}
          className={value === key ? 'selected' : ''}
          onClick={() => onChange(key)}
        >
          {t(en, ne)}
        </button>
      ))}
    </div>
  );
}
