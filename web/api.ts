import type { components } from './generated/api';
export type Doc = components['schemas']['DocumentOut'];
export type DocInput = components['schemas']['DocumentIn'];
export type Kind = DocInput['kind'];
export type Contact = components['schemas']['ContactIn'] & { id: string; balance?: string };
export type Product = Omit<components['schemas']['ProductIn'], 'sale_price' | 'reorder_level' | 'pack_size'> & {
  id: string;
  sale_price: string;
  reorder_level: string;
  pack_size: string;
};
export type AuthOptions = {
  registration_enabled: boolean;
  demo_mode: boolean;
  google_enabled?: boolean;
  trial_signup?: boolean;
  trial_days?: number;
};
export type Warehouse = { id: string; name: string; branch: string };
export type Me = {
  document_kinds: Kind[];
  id: string;
  name: string;
  email: string;
  role: string;
  tenant_id: string;
  company: {
    id: string;
    name: string;
    pan: string;
    address: string;
    phone?: string;
    email?: string;
    invoice_note?: string;
    vat_registered: boolean;
    demo: boolean;
    locked_through: string | null;
    /** Latest posted stock movement; stock can't be posted earlier than this (moving average cost). */
    last_stock_date: string | null;
    advanced_accounting?: boolean;
    units: string[];
    default_unit: string;
  };
  tax_billing_enabled: boolean;
  today: string;
  calendar: { ad: string; bs: string; fiscal_year: string };
  warehouse_id: string | null;
  warehouses: { id: string; name: string }[];
  warehouse_notice?: { warehouse: string; count: number } | null;
  plan?: PlanSummary;
  is_superadmin?: boolean;
};
export type PlanSummary = {
  plan: 'trial' | 'basic' | 'pro' | 'complimentary';
  plan_name: string;
  status: 'trial' | 'active' | 'expired' | 'suspended' | 'complimentary';
  read_only: boolean;
  ends_at: string | null;
  ends_on: string | null;
  days_left: number | null;
  features: string[];
};
export type Aging = {
  id: string;
  number: string;
  contact_id: string;
  contact_name: string;
  date: string;
  due_date: string;
  amount: string;
  days_overdue: number;
  bucket: string;
  href: string;
};
export type Stock = {
  id: string;
  product_id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  warehouse_id: string;
  warehouse: string;
  branch: string;
  quantity: string;
  reorder_level: string;
  low_stock: boolean;
  sale_price: string;
  value?: string;
  average_cost?: string;
};
export type Summary = {
  period: { start: string; end: string };
  as_of: string;
  last_posted_at: string | null;
  cash: string;
  cash_in_hand: string;
  bank: string;
  bank_received: string;
  bank_paid: string;
  vat_collected: string;
  sales: string;
  cost_of_goods_sold: string;
  gross_profit: string;
  expenses: string;
  net_profit: string;
  receivables: string;
  payables: string;
  inventory_value: string;
  overdue: string;
  upcoming_dues: string;
  collections: Aging[];
  supplier_dues: Aging[];
  stock_alerts: { id: string; name: string; quantity: string; reorder_level: string; unit: string; href: string }[];
  history: { date: string; sales: string; cost: string; cash_in: string; cash_out: string }[];
  checks: { journal_balanced: boolean; inventory_reconciled: boolean };
};
export type Evidence = { label: string; href: string; amount: string };
export type InsightCard = {
  id: string;
  title: string;
  title_ne: string;
  description: string;
  description_ne: string;
  amount: string;
  metric: string;
  severity: string;
  href: string;
  evidence: Evidence[];
};
export type Insights = {
  as_of: string;
  period: { start: string; end: string };
  cards: InsightCard[];
  provider_status: string;
  limitations: string[];
  metrics: Record<string, string>;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
/* The warehouse the books are being viewed for ('' = all). Set by AppProvider; every request carries it. */
let viewing = '';
export function setViewingWarehouse(id: string) {
  viewing = id;
}
/* Adds ?warehouse=<id> to a path or URL while a single warehouse is selected. Sign-in and "me" are never scoped. */
export function withWarehouse(path: string) {
  if (!viewing || /^(\/api\/v1)?\/(auth|me)(\/|\?|$)/.test(path)) return path;
  return path + (path.includes('?') ? '&' : '?') + 'warehouse=' + encodeURIComponent(viewing);
}
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/* Replies made by AWS in front of Hisaab (it was busy or slow) have no `detail`; Hisaab's own errors always do. */
function fromGateway(status: number, body: { detail?: unknown }) {
  return [429, 502, 503, 504].includes(status) && body.detail === undefined;
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const read = !options.method || options.method === 'GET';
  let response: Response;
  let body: { detail?: unknown } = {};
  for (let attempt = 0; ; attempt++) {
    response = await fetch('/api/v1' + withWarehouse(path), {
      ...options,
      credentials: 'same-origin',
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    });
    if (response.ok) break;
    body = await response.json().catch(() => ({}));
    // A busy reply (429/503) means the request never reached Hisaab, so even a save is safe to send again.
    // A slow one (502/504) may have been saved, so only reads are retried.
    const retry = fromGateway(response.status, body) && (read || [429, 503].includes(response.status));
    if (!retry || attempt >= 2) break;
    await wait(600 * 2 ** attempt + Math.random() * 400);
  }
  if (!response.ok) {
    const detail = body.detail;
    const message = fromGateway(response.status, body)
      ? [429, 503].includes(response.status)
        ? read
          ? 'Hisaab is busy right now. Try again in a moment.'
          : 'Hisaab is busy right now, so this wasn’t saved. Try again in a moment.'
        : read
          ? 'Hisaab took too long to answer. Try again in a moment.'
          : 'Hisaab took too long to answer. Check whether this was saved before trying again.'
      : typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? detail
              .map(
                (x: { loc: string[]; msg: string }) =>
                  `${x.loc.slice(1).join(' ')}: ${x.msg.replace(/^Value error, /, '')}`,
              )
              .join('; ')
          : `Request failed (${response.status})`;
    if (response.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('hisaab:session-expired'));
    // The plan ended or was paused while this page was open: refresh it so the banner appears.
    if (response.status === 402) window.dispatchEvent(new Event('hisaab:plan-changed'));
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
export function send<T>(path: string, data?: unknown, headers?: Record<string, string>) {
  return api<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data), headers });
}
export function npr(value: string | number | undefined) {
  return value === undefined
    ? '—'
    : new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'NPR',
        currencyDisplay: 'code',
        maximumFractionDigits: 2,
      })
        .format(Number(value))
        .replace('NPR', 'Rs.');
}
export function num(value: string | number) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(value));
}
export type Journal = {
  id: string;
  document_id: string;
  date: string;
  description: string;
  entries: { account: string; name: string; debit: string; credit: string; contact_id: string | null }[];
};
