/* The assistant: type what happened ("sold 2 bags of rice to Ram"), and it drafts the record as an
   unsigned slip. Nothing reaches the books until you approve the slip. Used on Insights and in the
   assistant dialog (press a, or Ctrl K → Ask the assistant), so every role can use it. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, FilePen, Send, X } from 'lucide-react';
import { send, npr } from './api';
import { useApp, useData } from './context';
import { Button, ErrorNotice, kindLabel } from './components';

export type AssistantStatus = {
  enabled: boolean;
  reason: 'off' | 'no_provider' | 'company_off' | null;
  feature: boolean;
  company_enabled: boolean;
  kinds: string[];
  tools: string[];
  budget: number;
  used: number;
};

type Line = { name: string; unit: string; quantity: string; unit_price?: string; discount?: string; total?: string };
type Preview = {
  kind?: string;
  date?: string;
  contact?: { id: string; name: string } | null | string;
  warehouse?: string | null;
  destination?: string | null;
  lines?: Line[];
  net?: string | null;
  tax?: string | null;
  total?: string | null;
  account?: 'cash' | 'bank' | null;
  expense_category?: string | null;
  cash_sale?: boolean | null;
  notes?: string;
  stock?: { product: string; unit: string; before: string; after: string }[];
  problem?: string;
  // contact and product proposals
  name?: string;
  phone?: string;
  credit_days?: number;
  sale_price?: string;
  unit?: string;
  reorder_level?: string;
  category?: string;
  track_stock?: boolean;
  // reversals
  number?: string;
};
export type Proposal = {
  id: string;
  action: 'document' | 'contact' | 'product' | 'reversal';
  kind: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  posted: boolean;
  preview: Preview;
  reason: string;
  result_id: string | null;
  href: string | null;
};
type Turn = { conversation_id: string; reply: string; proposals: Proposal[] };
type Entry = { role: 'user' | 'assistant'; text: string; proposals?: string[] };

const quantity = (value: string) => String(Number(value));
const CATEGORY: Record<string, [string, string]> = {
  general: ['Operating expense', 'सञ्चालन खर्च'],
  rent_utilities: ['Rent and utilities', 'भाडा र उपयोगिता'],
  transport: ['Transport and delivery', 'ढुवानी'],
};

function title(p: Proposal, t: (en: string, ne: string) => string) {
  if (p.action === 'contact') return t('New contact', 'नयाँ सम्पर्क');
  if (p.action === 'product') return t('New product', 'नयाँ वस्तु');
  if (p.action === 'reversal') return t('Undo a record', 'अभिलेख उल्टाउने');
  return kindLabel[p.kind] ? t(...kindLabel[p.kind]) : p.kind;
}

/** One proposal, drawn as a slip waiting for a signature. The form's submit is "Approve and post",
    so Ctrl Enter (the app's save shortcut) approves the slip that has focus. */
export function ProposalSlip({ proposal, onChange }: { proposal: Proposal; onChange: (p: Proposal) => void }) {
  const { t } = useApp();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const p = proposal;
  const v = p.preview;
  const done = (next: Proposal) => {
    onChange(next);
    cache.invalidateQueries();
  };
  const approve = useMutation({
    mutationFn: (post: boolean) =>
      send<Proposal>(`/assistant/proposals/${p.id}/approve`, { post, expected_total: v.total ?? null }),
    onSuccess: done,
  });
  const reject = useMutation({
    mutationFn: () => send<Proposal>(`/assistant/proposals/${p.id}/reject`, { reason }),
    onSuccess: done,
  });
  const edit = useMutation({
    mutationFn: () =>
      send<Proposal>(`/assistant/proposals/${p.id}/approve`, { post: false, expected_total: v.total ?? null }),
    onSuccess: next => {
      done(next);
      navigate(`/new/${p.kind}?edit=${next.result_id}`);
    },
  });
  const pending = p.status === 'pending';
  const busy = approve.isPending || reject.isPending || edit.isPending;
  const contact = typeof v.contact === 'string' ? v.contact : v.contact?.name;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pending && !busy && !v.problem) approve.mutate(true);
  };
  return (
    <form className={`slip ${p.status}`} onSubmit={submit} aria-label={title(p, t)}>
      <header className="slip-head">
        <strong>{title(p, t)}</strong>
        <span className="slip-mark">
          {p.status === 'pending'
            ? t('Waiting for your approval', 'तपाईंको स्वीकृति कुर्दै')
            : p.status === 'approved'
              ? p.posted || p.action !== 'document'
                ? t('Approved and recorded', 'स्वीकृत र अभिलेख भयो')
                : t('Saved as a draft', 'मस्यौदाको रूपमा राखियो')
              : p.status === 'rejected'
                ? t('Rejected', 'अस्वीकृत')
                : t('Expired, ask again', 'म्याद सकियो, फेरि सोध्नुहोस्')}
        </span>
      </header>
      {p.action === 'document' && (
        <>
          <dl className="slip-meta">
            {contact && (
              <div>
                <dt>
                  {['purchase_order', 'goods_receipt', 'purchase_bill', 'payment', 'purchase_return'].includes(p.kind)
                    ? t('Supplier', 'आपूर्तिकर्ता')
                    : t('Customer', 'ग्राहक')}
                </dt>
                <dd>{contact}</dd>
              </div>
            )}
            {v.date && (
              <div>
                <dt>{t('Date', 'मिति')}</dt>
                <dd>{v.date}</dd>
              </div>
            )}
            {v.warehouse && (
              <div>
                <dt>{v.destination ? t('From', 'बाट') : t('Warehouse', 'गोदाम')}</dt>
                <dd>{v.warehouse}</dd>
              </div>
            )}
            {v.destination && (
              <div>
                <dt>{t('To', 'सम्म')}</dt>
                <dd>{v.destination}</dd>
              </div>
            )}
            {v.account && (
              <div>
                <dt>{t('Paid by', 'भुक्तानी')}</dt>
                <dd>{v.account === 'bank' ? t('Bank', 'बैंक') : t('Cash', 'नगद')}</dd>
              </div>
            )}
            {v.expense_category && (
              <div>
                <dt>{t('Category', 'शीर्षक')}</dt>
                <dd>{t(...CATEGORY[v.expense_category])}</dd>
              </div>
            )}
          </dl>
          {!!v.lines?.length && (
            <div className="table-scroll">
              <table className="slip-lines">
                <thead>
                  <tr>
                    <th scope="col">{t('Item', 'वस्तु')}</th>
                    <th scope="col">{t('Qty', 'परिमाण')}</th>
                    {v.lines[0].unit_price !== undefined && <th scope="col">{t('Rate', 'दर')}</th>}
                    {v.lines[0].total !== undefined && <th scope="col">{t('Amount', 'रकम')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {v.lines.map((x, i) => (
                    <tr key={i}>
                      <td>{x.name}</td>
                      <td>
                        {quantity(x.quantity)} {x.unit}
                      </td>
                      {x.unit_price !== undefined && <td>{npr(x.unit_price)}</td>}
                      {x.total !== undefined && <td>{npr(x.total)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {v.total && (
            <p className="slip-total">
              {Number(v.tax) > 0 && (
                <small>
                  {t('VAT', 'भ्याट')} {npr(v.tax!)}
                </small>
              )}
              <span>{t('Total', 'जम्मा')}</span>
              <strong>{npr(v.total)}</strong>
            </p>
          )}
          {!!v.stock?.length && (
            <ul className="slip-stock" aria-label={t('Stock after this', 'यसपछिको मौज्दात')}>
              {v.stock.map(s => (
                <li key={s.product} className={Number(s.after) < 0 ? 'short' : undefined}>
                  {s.product}: {quantity(s.before)} → {quantity(s.after)} {s.unit}
                </li>
              ))}
            </ul>
          )}
          {v.notes && <p className="slip-notes">{v.notes}</p>}
        </>
      )}
      {p.action === 'contact' && (
        <p className="slip-body">
          <strong>{v.name}</strong> ·{' '}
          {v.kind === 'supplier'
            ? t('Supplier', 'आपूर्तिकर्ता')
            : v.kind === 'both'
              ? t('Customer and supplier', 'ग्राहक र आपूर्तिकर्ता')
              : t('Customer', 'ग्राहक')}
          {v.phone && ` · ${v.phone}`}
        </p>
      )}
      {p.action === 'product' && (
        <p className="slip-body">
          <strong>{v.name}</strong> · {v.unit} · {npr(v.sale_price ?? '0')}
          {Number(v.reorder_level) > 0 && ` · ${t('reorder at', 'पुन: अर्डर')} ${quantity(v.reorder_level!)}`}
        </p>
      )}
      {p.action === 'reversal' && (
        <p className="slip-body">
          {t('Undo', 'उल्टाउने')} <strong>{v.number}</strong> (
          {kindLabel[v.kind ?? ''] ? t(...kindLabel[v.kind!]) : v.kind}){v.contact && ` · ${v.contact}`} ·{' '}
          {npr(v.total ?? '0')}.{' '}
          {t('A linked reversal is posted today; the original stays.', 'आज जोडिएको उल्टो प्रविष्टि हुन्छ; मूल अभिलेख रहन्छ।')}
        </p>
      )}
      {v.problem && pending && <p className="notice warning">{v.problem}</p>}
      <ErrorNotice error={approve.error || reject.error || edit.error} />
      {pending ? (
        rejecting ? (
          <div className="slip-actions">
            <label className="sr-only" htmlFor={`reason-${p.id}`}>
              {t('Why reject? (optional)', 'किन अस्वीकार? (ऐच्छिक)')}
            </label>
            <input
              id={`reason-${p.id}`}
              value={reason}
              maxLength={300}
              autoFocus
              placeholder={t('Why? (optional)', 'किन? (ऐच्छिक)')}
              onChange={e => setReason(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  reject.mutate();
                }
              }}
            />
            <Button type="button" className="button quiet" busy={reject.isPending} onClick={() => reject.mutate()}>
              {t('Reject', 'अस्वीकार')}
            </Button>
            <Button type="button" className="small-button" onClick={() => setRejecting(false)}>
              {t('Back', 'फर्कनुहोस्')}
            </Button>
          </div>
        ) : (
          <div className="slip-actions">
            <Button type="submit" busy={approve.isPending && approve.variables} disabled={busy || !!v.problem}>
              <Check size={16} />
              {p.action === 'document' ? t('Approve and post', 'स्वीकृत गरी प्रविष्ट') : t('Approve', 'स्वीकृत')}
            </Button>
            {p.action === 'document' && (
              <>
                <Button
                  type="button"
                  className="button quiet"
                  busy={approve.isPending && !approve.variables}
                  disabled={busy || !!v.problem}
                  onClick={() => approve.mutate(false)}
                >
                  {t('Save as draft', 'मस्यौदा राख्नुहोस्')}
                </Button>
                <Button
                  type="button"
                  className="button quiet"
                  busy={edit.isPending}
                  disabled={busy || !!v.problem}
                  onClick={() => edit.mutate()}
                >
                  <FilePen size={16} />
                  {t('Edit in form', 'फारममा सच्याउनुहोस्')}
                </Button>
              </>
            )}
            <Button type="button" className="button quiet" disabled={busy} onClick={() => setRejecting(true)}>
              <X size={16} />
              {t('Reject', 'अस्वीकार')}
            </Button>
          </div>
        )
      ) : (
        p.href && (
          <Link className="text-link" to={p.href}>
            {t('Open the record', 'अभिलेख खोल्नुहोस्')}
          </Link>
        )
      )}
    </form>
  );
}

const SUGGESTIONS: Record<string, [string, string][]> = {
  sale: [['Cash sale of 2 bags of rice to a walk-in customer', 'हिँडेर आएका ग्राहकलाई २ बोरा चामल नगद बिक्री']],
  expense: [['Paid 450 for a taxi today', 'आज ट्याक्सीको ४५० तिरेँ']],
  purchase_order: [['Make a purchase order for low-stock items', 'कम मौज्दात भएका वस्तुको खरिद आदेश बनाउनुहोस्']],
  receipt: [['Ram paid 5,000 in cash against his bill', 'रामले बीजकबापत ५,००० नगद तिर्यो']],
  goods_receipt: [['Received 20 cartons of noodles from the supplier', 'आपूर्तिकर्ताबाट २० कार्टुन चाउचाउ आयो']],
};

/** The conversation and its slips. */
export function AssistantPanel({ autoFocus = false }: { autoFocus?: boolean }) {
  const { t, me, language } = useApp();
  const status = useData<AssistantStatus>('/assistant/status');
  const [text, setText] = useState('');
  const [conversation, setConversation] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [proposals, setProposals] = useState<Record<string, Proposal>>({});
  const end = useRef<HTMLDivElement>(null);
  const turn = useMutation({
    mutationFn: (message: string) =>
      send<Turn>('/assistant/turn', { message, language, conversation_id: conversation }),
    onSuccess: (data, message) => {
      setConversation(data.conversation_id);
      setProposals(old => ({ ...old, ...Object.fromEntries(data.proposals.map(p => [p.id, p])) }));
      setEntries(old => [
        ...old,
        { role: 'user', text: message },
        { role: 'assistant', text: data.reply, proposals: data.proposals.map(p => p.id) },
      ]);
      setText('');
    },
  });
  useEffect(() => end.current?.scrollIntoView({ block: 'nearest' }), [entries.length]);
  const s = status.data;
  if (status.isLoading) return null;
  if (!s?.enabled) {
    return (
      <section className="ask-panel assistant">
        <h2>{t('Assistant', 'सहायक')}</h2>
        <p className="muted">
          {s?.reason === 'company_off'
            ? me.role === 'Owner'
              ? t('The assistant is off for your company.', 'तपाईंको कम्पनीमा सहायक बन्द छ।')
              : t('Ask your company owner to turn the assistant on.', 'सहायक खोल्न कम्पनी मालिकलाई भन्नुहोस्।')
            : t('The assistant is not available on this server yet.', 'यो सर्भरमा सहायक अहिले उपलब्ध छैन।')}{' '}
          {s?.reason === 'company_off' && me.role === 'Owner' && (
            <Link className="text-link" to="/settings?tab=assistant">
              {t('Turn it on in Settings', 'सेटिङमा खोल्नुहोस्')}
            </Link>
          )}
        </p>
      </section>
    );
  }
  const ideas = Object.entries(SUGGESTIONS)
    .filter(([k]) => s.kinds.includes(k))
    .flatMap(([, v]) => v)
    .slice(0, 3);
  const ask = (message: string) => {
    if (message.trim().length >= 2 && !turn.isPending) turn.mutate(message.trim());
  };
  return (
    <section className="ask-panel assistant" aria-labelledby="assistant-title">
      <div className="ask-heading">
        <div>
          <h2 id="assistant-title">{t('Tell the assistant what happened', 'के भयो सहायकलाई भन्नुहोस्')}</h2>
          <p>
            {t(
              'It drafts the entry as a slip. Nothing is recorded until you approve it.',
              'यसले प्रविष्टिको पर्ची बनाउँछ। तपाईंले स्वीकृत नगरेसम्म केही पनि अभिलेख हुँदैन।',
            )}
          </p>
        </div>
      </div>
      {entries.length > 0 && (
        <div className="assistant-thread" aria-live="polite">
          {entries.map((e, i) => (
            <div key={i} className={`assistant-entry ${e.role}`}>
              <p>{e.text}</p>
              {e.proposals?.map(id => (
                <ProposalSlip
                  key={id}
                  proposal={proposals[id]}
                  onChange={next => setProposals(old => ({ ...old, [id]: next }))}
                />
              ))}
            </div>
          ))}
          <div ref={end} />
        </div>
      )}
      <form
        onSubmit={e => {
          e.preventDefault();
          ask(text);
        }}
      >
        <label className="sr-only" htmlFor="assistant-message">
          {t('What happened?', 'के भयो?')}
        </label>
        <input
          id="assistant-message"
          value={text}
          autoFocus={autoFocus}
          onChange={e => setText(e.target.value)}
          maxLength={1000}
          autoComplete="off"
          placeholder={t('e.g. Sold 2 bags of rice to Ram on credit', 'जस्तै: रामलाई २ बोरा चामल उधारोमा बेचेँ')}
        />
        <Button busy={turn.isPending} type="submit" aria-label={t('Send', 'पठाउनुहोस्')}>
          <Send size={18} />
        </Button>
      </form>
      {entries.length === 0 && ideas.length > 0 && (
        <div className="prompt-buttons">
          {ideas.map(([en, ne]) => (
            <button key={en} type="button" disabled={turn.isPending} onClick={() => setText(t(en, ne))}>
              {t(en, ne)}
            </button>
          ))}
        </div>
      )}
      <ErrorNotice error={turn.error} />
      <p className="assistant-foot muted">
        {t(
          'Every message, slip and decision is kept in the assistant log. Ctrl Enter approves the slip you are on.',
          'हरेक सन्देश, पर्ची र निर्णय सहायक अभिलेखमा राखिन्छ। Ctrl Enter ले छानिएको पर्ची स्वीकृत गर्छ।',
        )}
      </p>
    </section>
  );
}

/** The assistant as a dialog, from any page. */
export function AssistantDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useApp();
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
      className="assistant-dialog"
      aria-label={t('Assistant', 'सहायक')}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <>
          <button
            type="button"
            className="small-button assistant-close"
            onClick={onClose}
            aria-label={t('Close', 'बन्द')}
          >
            <X size={16} />
          </button>
          <AssistantPanel autoFocus />
        </>
      )}
    </dialog>,
    document.body,
  );
}
