/* The Tech Sangi super admin panel: payments waiting to be checked, every company, plan changes and
   the audit trail. Internal to the Tech Sangi team, so it is in English only. The server decides who
   may use it (404 for everyone else) and records every request; this page only reflects that. */
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { AlertTriangle, Keyboard, Maximize2, ShieldCheck } from 'lucide-react';
import { api, ApiError, send } from '../api';
import { Button, ErrorNotice, Field, Modal, QueryState, Select, Success, TabBar } from '../components';
import { typingIn } from '../keys';
import { rupees, StatusLabel, type PaymentRequest } from '../billing';
import '../billing/billing.css';
import './admin.css';

type Session = {
  name: string;
  email: string;
  verified: boolean;
  verified_until: string | null;
  two_factor: boolean;
  two_factor_required: boolean;
  must_set_up_two_factor: boolean;
};
type TeamAdmin = {
  id: string;
  name: string;
  email: string;
  active: boolean;
  two_factor: boolean;
  two_factor_required: boolean;
  granted_at: string;
  invited_by: string | null;
  note: string;
};
type TeamInvite = {
  id: string;
  name: string;
  email: string;
  note: string;
  status: 'pending' | 'expired';
  invited_by: string;
  created_at: string;
  expires_at: string;
  authenticator_started: boolean;
};
type Team = { you: string; you_can_manage: boolean; admins: TeamAdmin[]; invites: TeamInvite[] };
type QueueItem = PaymentRequest & { company: string; possible_duplicate_of: string[] };
type RequestDetail = QueueItem & {
  proof: { width: number; height: number; size: number } | null;
  current_plan: { plan_name: string; status: string; ends_on: string | null };
};
type Org = {
  id: string;
  name: string;
  demo: boolean;
  plan: string;
  plan_name: string;
  status: string;
  ends_at: string | null;
  users: number;
  owner_email: string;
  created_at: string;
  last_activity: string | null;
};
type OrgDetail = Omit<Org, 'users'> & {
  subscription: { ends_on: string | null; suspended_reason: string; suspended_at: string | null };
  contact: { phone: string; email: string; address: string; pan: string };
  users: { id: string; name: string; email: string; role: string; active: boolean }[];
  usage: { members: number; warehouses: number; products: number; contacts: number; documents: number };
  requests: PaymentRequest[];
};
type AuditRow = {
  id: string;
  admin: string;
  action: string;
  company: string | null;
  tenant_id: string | null;
  target_id: string;
  details: Record<string, unknown>;
  ip: string;
  created_at: string;
};
type Settings = {
  prices: Record<'basic' | 'pro', { month: number; year: number }>;
  support_phone: string;
  support_email: string;
  support_whatsapp: string;
  hours: string;
  review_time: string;
};

const nepal = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', dateStyle: 'medium', timeStyle: 'short' });
const nepalDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', dateStyle: 'medium' });
const when = (iso: string | null | undefined) => (iso ? nepal.format(new Date(iso)) : '—');
const day = (iso: string | null | undefined) => (iso ? nepalDay.format(new Date(iso)) : '—');
function ago(iso: string | null) {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}
const STEP_UP = 'step_up_required';
const needsStepUp = (error: unknown) => error instanceof ApiError && error.status === 403 && error.message === STEP_UP;

/* Every admin query: if the 12-hour authenticator window closes mid-session, go back to the code screen. */
function useAdmin<T>(path: string, enabled = true): UseQueryResult<T, Error> {
  const cache = useQueryClient();
  return useQuery({
    queryKey: ['admin', path],
    queryFn: () =>
      api<T>(path).catch(error => {
        if (needsStepUp(error)) cache.invalidateQueries({ queryKey: ['admin-session'] });
        throw error;
      }),
    enabled,
    retry: false,
  });
}
function useAdminAction<I, O = unknown>(fn: (input: I) => Promise<O>, onDone?: (out: O) => void) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: out => {
      cache.invalidateQueries({ queryKey: ['admin'] });
      onDone?.(out);
    },
    onError: error => {
      if (needsStepUp(error)) cache.invalidateQueries({ queryKey: ['admin-session'] });
    },
  });
}

export default function AdminApp() {
  const session = useQuery({
    queryKey: ['admin-session'],
    queryFn: () => api<Session>('/admin/session'),
    retry: false,
  });
  useEffect(() => {
    document.title = 'Hisaab admin';
  }, []);
  if (session.isPending)
    return (
      <div className="startup">
        <p>Opening the admin panel…</p>
      </div>
    );
  if (session.isError)
    return (
      <main className="admin-gate">
        <h1>Page not found</h1>
        <Link to="/">Return to your overview</Link>
      </main>
    );
  if (session.data.must_set_up_two_factor)
    return (
      <main className="admin-gate">
        <div className="admin-enrol">
          <TwoFactor
            on={false}
            required
            gate
            title="Set up your authenticator"
            intro={`${session.data.name}, your admin access needs an authenticator app. Set one up to open the panel; until then nothing else here is available.`}
          />
          <Link to="/">Back to my company</Link>
        </div>
      </main>
    );
  if (!session.data.verified) return <StepUp name={session.data.name} />;
  return <Panel session={session.data} />;
}

function StepUp({ name }: { name: string }) {
  const cache = useQueryClient();
  const [recovery, setRecovery] = useState(false);
  const verify = useMutation({
    mutationFn: (code: string) => send<{ recovery_left: number }>('/admin/step-up', { code }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['admin-session'] }),
  });
  return (
    <main className="admin-gate">
      <form
        className="panel form-panel admin-stepup"
        onSubmit={e => {
          e.preventDefault();
          verify.mutate(String(new FormData(e.currentTarget).get('code')));
        }}
      >
        <ShieldCheck size={28} aria-hidden="true" />
        <h1>Hisaab admin</h1>
        <p>
          {name}, enter the {recovery ? 'recovery code' : '6-digit code from your authenticator app'} to open the admin
          panel. It stays open in this browser for 12 hours.
        </p>
        <Field
          key={recovery ? 'recovery' : 'code'}
          label={recovery ? 'Recovery code' : 'Authenticator code'}
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={recovery ? 'text' : 'numeric'}
          pattern={recovery ? undefined : '[0-9 ]{6,7}'}
          minLength={6}
          maxLength={recovery ? 20 : 7}
        />
        <ErrorNotice error={verify.error} />
        <Button type="submit" busy={verify.isPending}>
          Open the admin panel
        </Button>
        <button type="button" className="link-button" onClick={() => setRecovery(!recovery)}>
          {recovery ? 'Use the authenticator app instead' : 'Lost your phone? Use a recovery code'}
        </button>
        <Link to="/">Back to my company</Link>
      </form>
    </main>
  );
}

const TABS = [
  ['queue', 'Payments to check', ''],
  ['companies', 'Companies', ''],
  ['audit', 'Audit trail', ''],
  ['settings', 'Checkout settings', ''],
  ['security', 'Your sign-in', ''],
  ['team', 'Admin team', ''],
] as const;

function Panel({ session }: { session: Session }) {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([key]) => key === params.get('tab')) ? params.get('tab')! : 'queue';
  const [help, setHelp] = useState(false);
  const overview = useAdmin<{ pending: number; companies: number; by_status: Record<string, number> }>(
    '/admin/overview',
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (e.key === '?') {
        e.preventDefault();
        setHelp(true);
      } else if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
        e.preventDefault();
        setParams({ tab: TABS[Number(e.key) - 1][0] });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setParams]);
  const pending = overview.data?.pending;
  const items = TABS.map(([key, label]) => [key, key === 'queue' && pending ? `${label} (${pending})` : label, '']);
  return (
    <div className="admin">
      <a className="skip-link" href="#admin-main">
        Skip to content
      </a>
      <header className="admin-header">
        <div>
          <p className="admin-brand">Hisaab admin</p>
          <p className="admin-who">
            {session.two_factor
              ? `${session.name}, verified until ${when(session.verified_until)}`
              : `${session.name}, signed in without an authenticator`}
          </p>
        </div>
        <div className="admin-header-tools">
          <button type="button" className="button quiet" onClick={() => setHelp(true)}>
            <Keyboard size={16} aria-hidden="true" />
            Shortcuts
          </button>
          <Link className="button quiet" to="/">
            Back to my company
          </Link>
        </div>
      </header>
      <TabBar items={items} value={tab} onChange={key => setParams({ tab: key })} label="Admin sections" />
      <main id="admin-main" className="admin-main" tabIndex={-1}>
        {tab === 'queue' && <Queue />}
        {tab === 'companies' && <Companies />}
        {tab === 'audit' && <Audit />}
        {tab === 'settings' && <SettingsForm />}
        {tab === 'team' && <AdminTeam />}
        {tab === 'security' && <TwoFactor on={session.two_factor} required={session.two_factor_required} />}
      </main>
      {help && <Shortcuts onClose={() => setHelp(false)} />}
    </div>
  );
}

function Shortcuts({ onClose }: { onClose: () => void }) {
  const rows = [
    ['1 – 6', 'Switch section'],
    ['j / ↓', 'Next payment'],
    ['k / ↑', 'Previous payment'],
    ['v', 'View the screenshot full size'],
    ['a', 'Approve the selected payment'],
    ['r', 'Reject the selected payment'],
    ['/', 'Search companies'],
    ['Esc', 'Close a dialog'],
    ['?', 'Show this list'],
  ];
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose}>
      <table className="admin-keys">
        <tbody>
          {rows.map(([keys, what]) => (
            <tr key={keys}>
              <th scope="row">
                <kbd>{keys}</kbd>
              </th>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

/* ---- Payments to check ------------------------------------------------------------------------------ */

const QUEUE_FILTERS = [
  ['submitted', 'Waiting'],
  ['awaiting_proof', 'No screenshot yet'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
] as const;

function Queue() {
  const [status, setStatus] = useState<string>('submitted');
  const list = useAdmin<QueueItem[]>(`/admin/requests?status=${status}`);
  const [selected, setSelected] = useState<string>();
  const [dialog, setDialog] = useState<'approve' | 'reject' | 'view' | null>(null);
  const [done, setDone] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const rows = useMemo(() => list.data ?? [], [list.data]);
  const current = rows.find(r => r.id === selected) ?? rows[0];
  const filterLabel = useId();
  const move = (step: number) => {
    if (!rows.length) return;
    const at = Math.max(
      0,
      rows.findIndex(r => r.id === current?.id),
    );
    const next = rows[Math.min(rows.length - 1, Math.max(0, at + step))];
    setSelected(next.id);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus());
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (e.key === 'j') move(1);
      else if (e.key === 'k') move(-1);
      else if (current && e.key === 'v' && current.has_proof) setDialog('view');
      else if (current?.status === 'submitted' && e.key === 'a') setDialog('approve');
      else if (current?.status === 'submitted' && e.key === 'r') setDialog('reject');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const finished = (message: string) => {
    const at = rows.findIndex(r => r.id === current?.id);
    setSelected(rows[at + 1]?.id ?? rows[at - 1]?.id);
    setDialog(null);
    setDone(message);
  };
  return (
    <section aria-labelledby="queue-title">
      <div className="admin-section-heading">
        <h1 id="queue-title">Payments to check</h1>
        <div className="segmented" role="group" aria-labelledby={filterLabel}>
          <span id={filterLabel} className="sr-only">
            Show payments
          </span>
          {QUEUE_FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value);
                setSelected(undefined);
                setDone('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {done && <Success>{done}</Success>}
      <QueryState query={list}>
        {() =>
          rows.length === 0 ? (
            <div className="empty">
              <h2>{status === 'submitted' ? 'Nothing waiting' : 'No payments here'}</h2>
              <p>
                {status === 'submitted'
                  ? 'New screenshots appear here as companies send them.'
                  : 'Choose another filter to see other payments.'}
              </p>
            </div>
          ) : (
            <div className="admin-desk">
              <ul
                ref={listRef}
                className="admin-queue"
                role="listbox"
                aria-label="Payments"
                aria-activedescendant={undefined}
                onKeyDown={e => {
                  if (e.key === 'ArrowDown') move(1);
                  else if (e.key === 'ArrowUp') move(-1);
                  else if (e.key === 'Home') move(-rows.length);
                  else if (e.key === 'End') move(rows.length);
                  else return;
                  e.preventDefault();
                }}
              >
                {rows.map(row => (
                  <li
                    key={row.id}
                    data-id={row.id}
                    role="option"
                    aria-selected={row.id === current?.id}
                    tabIndex={row.id === current?.id ? 0 : -1}
                    onClick={() => setSelected(row.id)}
                    onFocus={() => setSelected(row.id)}
                  >
                    <span className="admin-queue-company">{row.company}</span>
                    <span className="admin-queue-meta">
                      <span className="plan-ref">{row.reference}</span>
                      <span>{rupees(row.amount_npr)}</span>
                    </span>
                    <span className="admin-queue-time">
                      {row.possible_duplicate_of.length > 0 && (
                        <AlertTriangle size={14} aria-label="Possible duplicate screenshot" />
                      )}
                      {ago(row.submitted_at || row.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
              {current && <Desk key={current.id} id={current.id} onDialog={setDialog} />}
            </div>
          )
        }
      </QueryState>
      {current && dialog === 'approve' && (
        <ApproveDialog request={current} onClose={() => setDialog(null)} onDone={finished} />
      )}
      {current && dialog === 'reject' && (
        <RejectDialog request={current} onClose={() => setDialog(null)} onDone={finished} />
      )}
      {current && dialog === 'view' && <ProofViewer request={current} onClose={() => setDialog(null)} />}
    </section>
  );
}

function useProofLink(id: string, enabled: boolean) {
  // A fresh five-minute link each time a payment is opened; the server records that the screenshot was viewed.
  return useQuery({
    queryKey: ['admin-proof', id],
    queryFn: () => api<{ url: string; expires_in: number }>(`/admin/requests/${id}/proof-link`),
    enabled,
    staleTime: 4 * 60 * 1000,
    gcTime: 0,
    retry: false,
  });
}

function Desk({ id, onDialog }: { id: string; onDialog: (d: 'approve' | 'reject' | 'view') => void }) {
  const detail = useAdmin<RequestDetail>(`/admin/requests/${id}`);
  const link = useProofLink(id, !!detail.data?.has_proof);
  return (
    <section className="admin-detail panel" aria-label="Selected payment">
      <QueryState query={detail}>
        {row => (
          <>
            <div className="admin-detail-head">
              <div>
                <h2>{row.company}</h2>
                <p>
                  {row.plan_name}, {row.period === 'year' ? '1 year' : '1 month'}. Now on {row.current_plan.plan_name}
                  {row.current_plan.ends_on ? ` until ${row.current_plan.ends_on}` : ''}
                  {['expired', 'suspended'].includes(row.current_plan.status) && (
                    <>
                      {' '}
                      <StatusLabel status={row.current_plan.status} />
                    </>
                  )}
                </p>
              </div>
              <StatusLabel status={row.status} />
            </div>
            <div className="admin-match">
              <p>
                <span>Match this amount</span>
                <strong>{rupees(row.amount_npr)}</strong>
              </p>
              <p>
                <span>Reference in the remarks</span>
                <strong className="ref-stamp">{row.reference}</strong>
              </p>
            </div>
            {row.possible_duplicate_of.length > 0 && (
              <div className="notice warning" role="status">
                <AlertTriangle size={18} aria-hidden="true" />
                <p>
                  This screenshot looks the same as the one sent with {row.possible_duplicate_of.join(', ')}. Compare
                  the transaction IDs before approving.
                </p>
              </div>
            )}
            <div className="admin-evidence">
              {row.has_proof ? (
                <button type="button" className="admin-proof-thumb" onClick={() => onDialog('view')}>
                  {link.data ? (
                    <img src={link.data.url} alt={`Payment screenshot sent by ${row.company}`} />
                  ) : (
                    <span>Loading the screenshot…</span>
                  )}
                  <span className="admin-proof-zoom">
                    <Maximize2 size={14} aria-hidden="true" /> View full size (v)
                  </span>
                </button>
              ) : (
                <p className="admin-no-proof">No screenshot has been sent for this payment.</p>
              )}
              <dl className="admin-facts">
                <div>
                  <dt>Paid from</dt>
                  <dd>{row.payer_name || '—'}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{row.payer_phone ? <a href={`tel:${row.payer_phone}`}>{row.payer_phone}</a> : '—'}</dd>
                </div>
                <div>
                  <dt>Started</dt>
                  <dd>{when(row.created_at)}</dd>
                </div>
                <div>
                  <dt>Marked paid</dt>
                  <dd>{when(row.marked_paid_at)}</dd>
                </div>
                <div>
                  <dt>Screenshot sent</dt>
                  <dd>{when(row.submitted_at)}</dd>
                </div>
                {row.reviewed_at && (
                  <div>
                    <dt>Checked</dt>
                    <dd>{when(row.reviewed_at)}</dd>
                  </div>
                )}
                {row.reject_reason && (
                  <div>
                    <dt>Reason given</dt>
                    <dd>{row.reject_reason}</dd>
                  </div>
                )}
                {row.period_end && (
                  <div>
                    <dt>Plan runs until</dt>
                    <dd>{day(row.period_end)}</dd>
                  </div>
                )}
              </dl>
            </div>
            {row.status === 'submitted' && (
              <div className="admin-actions">
                <button type="button" className="button" onClick={() => onDialog('approve')}>
                  Approve (a)
                </button>
                <button type="button" className="button quiet" onClick={() => onDialog('reject')}>
                  Reject (r)
                </button>
              </div>
            )}
          </>
        )}
      </QueryState>
    </section>
  );
}

function ProofViewer({ request, onClose }: { request: QueueItem; onClose: () => void }) {
  const link = useProofLink(request.id, true);
  const [actual, setActual] = useState(false);
  return (
    <Modal title={`Screenshot from ${request.company}, ${request.reference}`} onClose={onClose}>
      <p className="admin-viewer-note">
        Match {rupees(request.amount_npr)} and {request.reference}.{' '}
        <button type="button" className="link-button" onClick={() => setActual(!actual)}>
          {actual ? 'Fit to the window' : 'Show at actual size'}
        </button>
      </p>
      <div className={`admin-viewer${actual ? ' actual' : ''}`} tabIndex={0} aria-label="Screenshot, scrollable">
        {link.data ? (
          <img src={link.data.url} alt={`Payment screenshot sent by ${request.company}`} />
        ) : (
          <ErrorNotice error={link.error} />
        )}
      </div>
    </Modal>
  );
}

function ApproveDialog({
  request,
  onClose,
  onDone,
}: {
  request: QueueItem;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [plan, setPlan] = useState(request.plan);
  const [period, setPeriod] = useState(request.period);
  const approve = useAdminAction(
    (data: { plan: string; period: string; note: string }) =>
      send<PaymentRequest>(`/admin/requests/${request.id}/approve`, data),
    row =>
      onDone(`Approved ${request.reference}. ${request.company} is on ${row.plan_name} until ${day(row.period_end)}.`),
  );
  const changed = plan !== request.plan || period !== request.period;
  return (
    <Modal title={`Approve ${request.reference}`} onClose={onClose}>
      <form
        className="admin-form"
        onSubmit={e => {
          e.preventDefault();
          approve.mutate({ plan, period, note: String(new FormData(e.currentTarget).get('note') || '') });
        }}
      >
        <p>
          Only approve once {rupees(request.amount_npr)} with reference {request.reference} shows in the merchant
          statement. {request.company}&apos;s Owners get an email and the plan starts at once.
        </p>
        <div className="form-grid">
          <Select label="Plan" value={plan} onChange={e => setPlan(e.target.value as 'basic' | 'pro')}>
            <option value="basic">Basic</option>
            <option value="pro">Pro</option>
          </Select>
          <Select label="Period" value={period} onChange={e => setPeriod(e.target.value as 'month' | 'year')}>
            <option value="month">1 month</option>
            <option value="year">1 year</option>
          </Select>
        </div>
        {changed && (
          <div className="notice warning" role="status">
            <p>
              This is different from what they paid for ({request.plan_name}, {request.period}). Say why in the note.
            </p>
          </div>
        )}
        <Field label="Note for the audit trail" name="note" maxLength={300} required={changed} />
        <ErrorNotice error={approve.error} />
        <div className="form-actions">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <Button type="submit" busy={approve.isPending}>
            Approve and start {plan === 'pro' ? 'Pro' : 'Basic'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ReasonField({ label, hint }: { label: string; hint: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} name="reason" required minLength={5} maxLength={300} rows={3} aria-describedby={`${id}-hint`} />
      <small id={`${id}-hint`}>{hint}</small>
    </div>
  );
}

function RejectDialog({
  request,
  onClose,
  onDone,
}: {
  request: QueueItem;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const reject = useAdminAction(
    (reason: string) => send(`/admin/requests/${request.id}/reject`, { reason }),
    () => onDone(`Rejected ${request.reference}. ${request.company} was emailed the reason.`),
  );
  return (
    <Modal title={`Reject ${request.reference}`} onClose={onClose}>
      <form
        className="admin-form"
        onSubmit={e => {
          e.preventDefault();
          reject.mutate(String(new FormData(e.currentTarget).get('reason')));
        }}
      >
        <ReasonField
          label="Why can't it be confirmed?"
          hint="The company sees this in their email and on their Plan page. Say what to do next."
        />
        <ErrorNotice error={reject.error} />
        <div className="form-actions">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <Button type="submit" className="button danger" busy={reject.isPending}>
            Reject payment
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// The plan's name, with its state only when the name doesn't already say it ("Free trial" twice reads oddly).
function PlanName({ name, status }: { name: string; status: string }) {
  return status === 'trial' ? (
    <>{name}</>
  ) : (
    <>
      {name} <StatusLabel status={status} />
    </>
  );
}

/* ---- Companies --------------------------------------------------------------------------------------- */

function Companies() {
  const [q, setQ] = useState('');
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string>();
  const search = useRef<HTMLInputElement>(null);
  const searchId = useId();
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(typed.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(id);
  }, [typed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || typingIn(e.target) || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const params = new URLSearchParams({ q, status, plan, page: String(page) });
  const list = useAdmin<{ total: number; page: number; page_size: number; items: Org[] }>(`/admin/orgs?${params}`);
  return (
    <section aria-labelledby="companies-title">
      <div className="admin-section-heading">
        <h1 id="companies-title">Companies</h1>
      </div>
      <div className="admin-filters">
        <div className="field">
          <label htmlFor={searchId}>Search name or email (/)</label>
          <input
            id={searchId}
            ref={search}
            type="search"
            value={typed}
            onChange={e => setTyped(e.target.value)}
            maxLength={100}
          />
        </div>
        <Select label="Status" value={status} onChange={e => (setStatus(e.target.value), setPage(1))}>
          <option value="">Any</option>
          <option value="trial">Free trial</option>
          <option value="active">Active</option>
          <option value="expired">Ended</option>
          <option value="suspended">Paused</option>
          <option value="complimentary">No end date</option>
        </Select>
        <Select label="Plan" value={plan} onChange={e => (setPlan(e.target.value), setPage(1))}>
          <option value="">Any</option>
          <option value="trial">Trial</option>
          <option value="basic">Basic</option>
          <option value="pro">Pro</option>
          <option value="complimentary">Complimentary</option>
        </Select>
      </div>
      <QueryState query={list}>
        {data =>
          data.items.length === 0 ? (
            <div className="empty">
              <h2>No companies match</h2>
              <p>Try part of the company name or the Owner&apos;s email.</p>
            </div>
          ) : (
            <>
              <p className="admin-count" role="status">
                {data.total} {data.total === 1 ? 'company' : 'companies'}
              </p>
              <div className="table-scroll panel">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th scope="col">Company</th>
                      <th scope="col">Owner</th>
                      <th scope="col">Plan</th>
                      <th scope="col">Ends</th>
                      <th scope="col" className="numeric">
                        Users
                      </th>
                      <th scope="col">Last activity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map(org => (
                      <tr key={org.id}>
                        <th scope="row">
                          <button type="button" className="link-button" onClick={() => setOpen(org.id)}>
                            {org.name}
                          </button>
                          {org.demo && <small className="admin-tag">demo</small>}
                        </th>
                        <td>{org.owner_email}</td>
                        <td>
                          <PlanName name={org.plan_name} status={org.status} />
                        </td>
                        <td>{day(org.ends_at)}</td>
                        <td className="numeric">{org.users}</td>
                        <td>{org.last_activity ? ago(org.last_activity) : 'Never'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.total > data.page_size && (
                <div className="admin-pager">
                  <button
                    type="button"
                    className="button quiet"
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page} of {Math.ceil(data.total / data.page_size)}
                  </span>
                  <button
                    type="button"
                    className="button quiet"
                    disabled={page * data.page_size >= data.total}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )
        }
      </QueryState>
      {open && <OrgDialog id={open} onClose={() => setOpen(undefined)} />}
    </section>
  );
}

type OrgAction = 'extend' | 'suspend' | 'unsuspend' | 'plan';

function OrgDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = useAdmin<OrgDetail>(`/admin/orgs/${id}`);
  const [action, setAction] = useState<OrgAction | null>(null);
  const [done, setDone] = useState('');
  return (
    <Modal title={detail.data?.name ?? 'Company'} onClose={onClose}>
      <QueryState query={detail}>
        {org => (
          <div className="admin-org">
            <p>
              <PlanName name={org.plan_name} status={org.status} />{' '}
              {org.subscription.ends_on ? `until ${org.subscription.ends_on}` : 'with no end date'}
              {org.subscription.suspended_reason && `. Paused: ${org.subscription.suspended_reason}`}
            </p>
            {done && <Success>{done}</Success>}
            {action ? (
              <OrgActionForm
                org={org}
                action={action}
                onCancel={() => setAction(null)}
                onDone={message => {
                  setAction(null);
                  setDone(message);
                }}
              />
            ) : (
              <div className="admin-actions">
                {org.subscription.ends_on && (
                  <button type="button" className="button quiet" onClick={() => setAction('extend')}>
                    Extend
                  </button>
                )}
                <button type="button" className="button quiet" onClick={() => setAction('plan')}>
                  Change plan
                </button>
                {org.status === 'suspended' ? (
                  <button type="button" className="button quiet" onClick={() => setAction('unsuspend')}>
                    Resume
                  </button>
                ) : (
                  <button type="button" className="button quiet danger-text" onClick={() => setAction('suspend')}>
                    Pause
                  </button>
                )}
              </div>
            )}
            <dl className="admin-facts">
              <div>
                <dt>Users</dt>
                <dd>{org.usage.members}</dd>
              </div>
              <div>
                <dt>Warehouses</dt>
                <dd>{org.usage.warehouses}</dd>
              </div>
              <div>
                <dt>Products</dt>
                <dd>{org.usage.products}</dd>
              </div>
              <div>
                <dt>Contacts</dt>
                <dd>{org.usage.contacts}</dd>
              </div>
              <div>
                <dt>Posted records</dt>
                <dd>{org.usage.documents}</dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{day(org.created_at)}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{org.contact.phone || '—'}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{org.contact.email || '—'}</dd>
              </div>
            </dl>
            <h3>People</h3>
            <ul className="admin-people">
              {org.users.map(user => (
                <li key={user.id}>
                  {user.name}, {user.email}, {user.role}
                  {!user.active && ' (switched off)'}
                </li>
              ))}
            </ul>
            {org.requests.length > 0 && (
              <>
                <h3>Payments</h3>
                <ul className="admin-people">
                  {org.requests.map(row => (
                    <li key={row.id}>
                      <span className="plan-ref">{row.reference}</span> {row.plan_name}, {rupees(row.amount_npr)},{' '}
                      {day(row.created_at)} <StatusLabel status={row.status} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </QueryState>
    </Modal>
  );
}

function OrgActionForm({
  org,
  action,
  onCancel,
  onDone,
}: {
  org: OrgDetail;
  action: OrgAction;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const run = useAdminAction(
    (body: Record<string, unknown>) =>
      send<{ plan_name: string; ends_on: string | null }>(`/admin/orgs/${org.id}/${action}`, body),
    out =>
      onDone(
        action === 'suspend'
          ? `${org.name} is paused: read-only until resumed.`
          : action === 'unsuspend'
            ? `${org.name} can make changes again.`
            : `${org.name} is on ${out.plan_name} ${out.ends_on ? `until ${out.ends_on}` : 'with no end date'}.`,
      ),
  );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const body: Record<string, unknown> = { reason: data.reason };
    if (action === 'extend') body.days = Number(data.days);
    if (action === 'plan') {
      body.plan = data.plan;
      body.ends_on = data.ends_on || null;
    }
    run.mutate(body);
  };
  const titles: Record<OrgAction, ReactNode> = {
    extend: 'Add days to the current period',
    suspend: 'Pause this company. It becomes read-only at once; nothing is deleted.',
    unsuspend: 'Let this company make changes again.',
    plan: 'Set the plan and its last day directly, for example after a payment made in cash.',
  };
  return (
    <form className="admin-form admin-org-form" onSubmit={submit}>
      <p>{titles[action]}</p>
      {action === 'extend' && <Field label="Days to add" name="days" type="number" min={1} max={366} required />}
      {action === 'plan' && (
        <div className="form-grid">
          <Select label="Plan" name="plan" defaultValue={org.plan}>
            <option value="trial">Free trial</option>
            <option value="basic">Basic</option>
            <option value="pro">Pro</option>
            <option value="complimentary">Complimentary</option>
          </Select>
          <Field
            label="Last day of access"
            name="ends_on"
            type="date"
            hint="Leave empty for no end date (complimentary only)."
          />
        </div>
      )}
      <ReasonField label="Reason" hint="Kept in the audit trail and shown in the company's own history." />
      <ErrorNotice error={run.error} />
      <div className="form-actions">
        <button type="button" className="button quiet" onClick={onCancel}>
          Cancel
        </button>
        <Button type="submit" className={action === 'suspend' ? 'button danger' : 'button'} busy={run.isPending}>
          {action === 'extend'
            ? 'Extend'
            : action === 'suspend'
              ? 'Pause company'
              : action === 'unsuspend'
                ? 'Resume'
                : 'Save plan'}
        </Button>
      </div>
    </form>
  );
}

/* ---- Audit trail ------------------------------------------------------------------------------------- */

function Audit() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const filterId = useId();
  const rows = useAdmin<AuditRow[]>(`/admin/audit?${new URLSearchParams({ action, page: String(page) })}`);
  return (
    <section aria-labelledby="audit-title">
      <div className="admin-section-heading">
        <h1 id="audit-title">Audit trail</h1>
      </div>
      <p className="admin-lead">
        Every admin action, including opening a payment screenshot. Entries can&apos;t be changed or deleted.
      </p>
      <div className="admin-filters">
        <div className="field">
          <label htmlFor={filterId}>Action starts with</label>
          <select id={filterId} value={action} onChange={e => (setAction(e.target.value), setPage(1))}>
            <option value="">All actions</option>
            <option value="request.">Payments opened, approved or rejected</option>
            <option value="org.">Companies opened and plan changes</option>
            <option value="proof.">Screenshots viewed</option>
            <option value="settings.">Checkout settings</option>
            <option value="admin.">Admin sign-in codes</option>
            <option value="team.">Admin team changes</option>
          </select>
        </div>
      </div>
      <QueryState query={rows}>
        {data => (
          <>
            <div className="table-scroll panel">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">When (Nepal time)</th>
                    <th scope="col">Who</th>
                    <th scope="col">What</th>
                    <th scope="col">Company</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map(row => (
                    <tr key={row.id}>
                      <td>{when(row.created_at)}</td>
                      <td>{row.admin}</td>
                      <td>
                        <code>{row.action}</code>
                      </td>
                      <td>{row.company ?? '—'}</td>
                      <td className="admin-details">{summary(row.details)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-pager">
              <button type="button" className="button quiet" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Newer
              </button>
              <span>Page {page}</span>
              <button
                type="button"
                className="button quiet"
                disabled={data.length < 100}
                onClick={() => setPage(page + 1)}
              >
                Older
              </button>
            </div>
          </>
        )}
      </QueryState>
    </section>
  );
}

function summary(details: Record<string, unknown>) {
  const parts: string[] = [];
  for (const key of [
    'email',
    'reason',
    'note',
    'reference',
    'plan',
    'period',
    'days',
    'method',
    'why',
    'q',
    'status',
  ]) {
    const value = details[key];
    if (value !== undefined && value !== '' && value !== null) parts.push(`${key}: ${String(value)}`);
  }
  return parts.join('; ') || '—';
}

/* ---- Checkout settings ------------------------------------------------------------------------------- */

function SettingsForm() {
  const settings = useAdmin<Settings>('/admin/settings');
  const checkout = useAdmin<{ merchant_name: string; qr_image: string }>('/billing/checkout');
  const [saved, setSaved] = useState(false);
  const save = useAdminAction(
    (body: Record<string, unknown>) => api<Settings>('/admin/settings', { method: 'PUT', body: JSON.stringify(body) }),
    () => setSaved(true),
  );
  return (
    <section aria-labelledby="settings-title">
      <div className="admin-section-heading">
        <h1 id="settings-title">Checkout settings</h1>
      </div>
      <QueryState query={settings}>
        {value => (
          <form
            className="panel form-panel admin-form"
            onSubmit={e => {
              e.preventDefault();
              setSaved(false);
              const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              save.mutate({
                prices: {
                  basic: { month: Number(data.basic_month), year: Number(data.basic_year) },
                  pro: { month: Number(data.pro_month), year: Number(data.pro_year) },
                },
                support_phone: data.support_phone.trim(),
                support_email: data.support_email.trim(),
                support_whatsapp: data.support_whatsapp.trim(),
                hours: data.hours.trim(),
                review_time: data.review_time.trim(),
                reason: data.reason,
              });
            }}
          >
            <h2>Prices in NPR</h2>
            <p>New payments use these. Payments already started keep the price they were started at.</p>
            <div className="admin-price-grid">
              {(['basic', 'pro'] as const).map(plan =>
                (['month', 'year'] as const).map(period => (
                  <Field
                    key={plan + period}
                    label={`${plan === 'pro' ? 'Pro' : 'Basic'}, ${period === 'year' ? 'a year' : 'a month'}`}
                    name={`${plan}_${period}`}
                    type="number"
                    min={1}
                    required
                    defaultValue={value.prices[plan][period]}
                  />
                )),
              )}
            </div>
            <h2>Support shown on the checkout</h2>
            <p>Leave empty to hide a line.</p>
            <div className="form-grid">
              <Field label="Phone" name="support_phone" type="tel" defaultValue={value.support_phone} maxLength={20} />
              <Field
                label="WhatsApp"
                name="support_whatsapp"
                type="tel"
                defaultValue={value.support_whatsapp}
                maxLength={20}
              />
              <Field
                label="Email"
                name="support_email"
                type="email"
                defaultValue={value.support_email}
                maxLength={254}
              />
              <Field label="Business hours" name="hours" defaultValue={value.hours} maxLength={120} />
            </div>
            <Field
              label="How long checking takes"
              name="review_time"
              defaultValue={value.review_time}
              maxLength={200}
            />
            <h2>Merchant</h2>
            <QueryState query={checkout}>
              {merchant => (
                <div className="admin-merchant">
                  <img src={merchant.qr_image} width={120} height={208} alt={`QR code for ${merchant.merchant_name}`} />
                  <p>
                    Payments go to <strong>{merchant.merchant_name}</strong>. The name and QR are set in the
                    server&apos;s configuration, not here, so a stolen admin session can&apos;t send payments elsewhere.
                  </p>
                </div>
              )}
            </QueryState>
            <ReasonField label="Reason for this change" hint="Kept in the audit trail with the old and new values." />
            <ErrorNotice error={save.error} />
            {saved && <Success>Saved. New checkouts show these details now.</Success>}
            <Button type="submit" busy={save.isPending}>
              Save checkout settings
            </Button>
          </form>
        )}
      </QueryState>
    </section>
  );
}

/* ---- Your sign-in: the optional authenticator --------------------------------------------------------- */

/* Off by default. Setting it up shows a key to add to an authenticator app; nothing is saved until a
   code from that app is entered, so a mistyped key can't lock anyone out. */
/* In the gate (an admin who must set one up), the panel opens only after the recovery codes are saved. */
function TwoFactor({
  on,
  required = false,
  gate = false,
  title = 'Your sign-in',
  intro,
}: {
  on: boolean;
  required?: boolean;
  gate?: boolean;
  title?: string;
  intro?: string;
}) {
  const cache = useQueryClient();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const refresh = () => cache.invalidateQueries({ queryKey: ['admin-session'] });
  const start = useAdminAction(() => send<{ secret: string; uri: string }>('/admin/two-factor/new', {}), setSetup);
  const enable = useAdminAction(
    (code: string) => send<{ recovery_codes: string[] }>('/admin/two-factor/on', { secret: setup?.secret, code }),
    out => {
      setSetup(null);
      setCodes(out.recovery_codes);
      if (!gate) refresh();
    },
  );
  const disable = useAdminAction((code: string) => send('/admin/two-factor/off', { code }), refresh);
  const code = (e: FormEvent<HTMLFormElement>) => String(new FormData(e.currentTarget).get('code'));
  return (
    <section aria-labelledby="security-title">
      <div className="admin-section-heading">
        <h1 id="security-title">{title}</h1>
      </div>
      {intro && <p className="admin-lead">{intro}</p>}
      <div className="panel form-panel admin-form">
        <h2>Authenticator app</h2>
        {codes ? (
          <>
            <Success>The authenticator is on. From now on this panel asks for its code every 12 hours.</Success>
            <p>Recovery codes. Each works once if you lose the phone. Write them down now; they are not shown again.</p>
            <ul className="admin-recovery">
              {codes.map(c => (
                <li key={c}>
                  <code>{c}</code>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              onClick={() => {
                setCodes(null);
                if (gate) refresh();
              }}
            >
              I have saved them
            </Button>
          </>
        ) : on && required ? (
          <p>
            On, and required for your admin access, so it can&apos;t be turned off here. Moving to a new phone? Ask
            another admin to reset it under Admin team; you&apos;ll set up the new phone the next time you open the
            panel.
          </p>
        ) : on ? (
          <form
            onSubmit={e => {
              e.preventDefault();
              disable.mutate(code(e));
            }}
          >
            <p>On. The panel asks for a code from your authenticator app every 12 hours.</p>
            <Field
              label="Code from the app, or a recovery code, to turn it off"
              name="code"
              required
              autoComplete="one-time-code"
              minLength={6}
              maxLength={20}
            />
            <ErrorNotice error={disable.error} />
            <Button type="submit" busy={disable.isPending}>
              Turn off the authenticator
            </Button>
          </form>
        ) : setup ? (
          <form
            onSubmit={e => {
              e.preventDefault();
              enable.mutate(code(e));
            }}
          >
            <p>
              In your authenticator app (Google or Microsoft Authenticator, Aegis, 1Password) choose to add an account
              with a setup key, and enter this key:
            </p>
            <p>
              <code className="admin-secret">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
            </p>
            <p>
              On this phone? <a href={setup.uri}>Open it in the authenticator app</a>.
            </p>
            <Field
              label="Then enter the 6-digit code the app shows"
              name="code"
              required
              autoFocus
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9 ]{6,7}"
              minLength={6}
              maxLength={7}
            />
            <ErrorNotice error={enable.error} />
            <Button type="submit" busy={enable.isPending}>
              Turn on the authenticator
            </Button>
            <button type="button" className="link-button" onClick={() => setSetup(null)}>
              Cancel
            </button>
          </form>
        ) : (
          <>
            <p>
              {required
                ? 'Required. Add an account to an authenticator app on your phone; the panel then asks for its code every 12 hours.'
                : "Off. Anyone who signs in to your Hisaab account can open this panel. An authenticator adds a code from your phone, so a stolen password alone isn't enough."}
            </p>
            <ErrorNotice error={start.error} />
            <Button type="button" busy={start.isPending} onClick={() => start.mutate(undefined)}>
              Set up an authenticator
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

/* ---- Admin team: who can open this panel ------------------------------------------------------------ */

/* The server checks everything here again. Inviting, removing and resetting each ask for a fresh code
   from your own authenticator, because they change who can see every company's payments. */
function CodeField() {
  return (
    <Field
      label="Code from your authenticator, or a recovery code"
      name="code"
      required
      autoComplete="one-time-code"
      minLength={6}
      maxLength={20}
      hint="Asked again for every change to the team."
    />
  );
}

type TeamDialog = { kind: 'invite' } | { kind: 'remove' | 'reset'; admin: TeamAdmin };

function AdminTeam() {
  const team = useAdmin<Team>('/admin/team');
  const [dialog, setDialog] = useState<TeamDialog | null>(null);
  const [done, setDone] = useState('');
  const cancel = useAdminAction(
    (id: string) => send(`/admin/team/invites/${id}/cancel`, { reason: '' }),
    () => setDone('Invitation cancelled. Its link no longer works.'),
  );
  return (
    <section aria-labelledby="team-title">
      <div className="admin-section-heading">
        <h1 id="team-title">Admin team</h1>
        {team.data?.you_can_manage && (
          <Button type="button" onClick={() => (setDone(''), setDialog({ kind: 'invite' }))}>
            Invite an admin
          </Button>
        )}
      </div>
      <p className="admin-lead">
        Everyone here can check payments and change any company&apos;s plan. People you invite set up their own password
        and an authenticator app before they can open the panel.
      </p>
      {done && <Success>{done}</Success>}
      <QueryState query={team}>
        {data => (
          <>
            {!data.you_can_manage && (
              <div className="notice" role="note">
                <AlertTriangle size={18} aria-hidden="true" />
                <span>
                  To invite, remove or reset admins, first set up an authenticator under{' '}
                  <Link to="?tab=security">Your sign-in</Link>.
                </span>
              </div>
            )}
            <div className="table-scroll panel">
              <table className="admin-table">
                <caption className="visually-hidden">Admins</caption>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Access</th>
                    <th scope="col">Authenticator</th>
                    <th scope="col">Added</th>
                    <th scope="col">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.admins.map(a => (
                    <tr key={a.id}>
                      <th scope="row">
                        {a.name}
                        {a.id === data.you && ' (you)'}
                        <br />
                        <small>{a.email}</small>
                      </th>
                      <td>{a.active ? 'Active' : 'Removed'}</td>
                      <td>
                        {!a.active
                          ? '—'
                          : a.two_factor
                            ? a.two_factor_required
                              ? 'On, required'
                              : 'On'
                            : a.two_factor_required
                              ? 'Must set up at next visit'
                              : 'Off'}
                      </td>
                      <td>
                        {day(a.granted_at)}
                        {a.invited_by && (
                          <>
                            <br />
                            <small>invited by {a.invited_by}</small>
                          </>
                        )}
                      </td>
                      <td className="admin-row-actions">
                        {a.active && a.id !== data.you && data.you_can_manage && (
                          <>
                            <button
                              type="button"
                              className="link-button"
                              onClick={() => (setDone(''), setDialog({ kind: 'reset', admin: a }))}
                            >
                              Reset authenticator
                            </button>
                            <button
                              type="button"
                              className="link-button danger"
                              onClick={() => (setDone(''), setDialog({ kind: 'remove', admin: a }))}
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h2 className="admin-subheading">Invitations</h2>
            {data.invites.length === 0 ? (
              <p>No invitations are waiting or recently expired.</p>
            ) : (
              <div className="table-scroll panel">
                <table className="admin-table">
                  <caption className="visually-hidden">Invitations</caption>
                  <thead>
                    <tr>
                      <th scope="col">Invited</th>
                      <th scope="col">Status</th>
                      <th scope="col">Sent by</th>
                      <th scope="col">
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.invites.map(i => (
                      <tr key={i.id}>
                        <th scope="row">
                          {i.name}
                          <br />
                          <small>{i.email}</small>
                        </th>
                        <td>
                          {i.status === 'expired'
                            ? `Expired ${when(i.expires_at)}`
                            : `Link works until ${when(i.expires_at)}${i.authenticator_started ? '; setting up' : ''}`}
                        </td>
                        <td>
                          {i.invited_by}, {ago(i.created_at)}
                        </td>
                        <td className="admin-row-actions">
                          {data.you_can_manage && i.status === 'pending' && (
                            <button
                              type="button"
                              className="link-button"
                              disabled={cancel.isPending}
                              onClick={() => (setDone(''), cancel.mutate(i.id))}
                            >
                              Cancel invitation
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ErrorNotice error={cancel.error} />
          </>
        )}
      </QueryState>
      {dialog && (
        <TeamChange
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDone={message => {
            setDialog(null);
            setDone(message);
          }}
        />
      )}
    </section>
  );
}

function TeamChange({
  dialog,
  onClose,
  onDone,
}: {
  dialog: TeamDialog;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const message = useRef('');
  const run = useAdminAction(
    ({ path, body }: { path: string; body: Record<string, string> }) => send(path, body),
    () => onDone(message.current),
  );
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (dialog.kind === 'invite') {
      message.current = `Invitation sent to ${data.email}. The link works for 72 hours.`;
      run.mutate({ path: '/admin/team/invites', body: data });
    } else {
      const { admin } = dialog;
      message.current =
        dialog.kind === 'remove'
          ? `${admin.name} can no longer open the admin panel.`
          : `${admin.name}'s authenticator is reset. They set up a new one the next time they open the panel.`;
      const path = `/admin/team/${admin.id}/${dialog.kind === 'remove' ? 'remove' : 'reset-two-factor'}`;
      run.mutate({ path, body: data });
    }
  };
  const title =
    dialog.kind === 'invite'
      ? 'Invite an admin'
      : dialog.kind === 'remove'
        ? `Remove ${dialog.admin.name}`
        : `Reset ${dialog.admin.name}'s authenticator`;
  return (
    <Modal title={title} onClose={onClose}>
      <form className="admin-form" onSubmit={submit}>
        {dialog.kind === 'invite' ? (
          <>
            <p>
              They get an email with a link that works once, for 72 hours. They choose their own password (or confirm
              the one for their existing Hisaab account) and set up an authenticator before they can open the panel.
            </p>
            <Field label="Full name" name="name" required minLength={2} maxLength={120} autoComplete="off" />
            <Field label="Email" name="email" type="email" required maxLength={254} autoComplete="off" />
          </>
        ) : dialog.kind === 'remove' ? (
          <p>
            {dialog.admin.name} ({dialog.admin.email}) loses access to this panel at once. Their own Hisaab sign-in and
            company stay as they are.
          </p>
        ) : (
          <p>
            For a lost or replaced phone. {dialog.admin.name}&apos;s codes and recovery codes stop working at once, and
            the panel stays closed to them until they set up a new authenticator.
          </p>
        )}
        <ReasonField
          label={dialog.kind === 'invite' ? 'Why they need access' : 'Reason'}
          hint="Kept in the audit trail."
        />
        <CodeField />
        <ErrorNotice error={run.error} />
        <div className="form-actions">
          <button type="button" className="button quiet" onClick={onClose}>
            Cancel
          </button>
          <Button type="submit" className={dialog.kind === 'remove' ? 'button danger' : 'button'} busy={run.isPending}>
            {dialog.kind === 'invite'
              ? 'Send invitation'
              : dialog.kind === 'remove'
                ? 'Remove admin'
                : 'Reset authenticator'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
