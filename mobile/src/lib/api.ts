import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import type { components } from '../../../web/generated/api';

/* The same server and database as the website. EXPO_PUBLIC_API_URL points a development build at a local API.
   Builds on the "preview" update channel talk to staging. The channel is read at run time, not baked in at
   bundle time, because `eas update` doesn't apply eas.json's build env: an over-the-air update to a staging
   build must not quietly switch it to the live server. */
const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; stagingApiUrl?: string };
const channelUrl = Updates.channel === 'preview' ? extra.stagingApiUrl : undefined;
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || channelUrl || extra.apiUrl || 'https://hisaab.techsangi.com.np').replace(/\/$/, '');

export type Doc = components['schemas']['DocumentOut'] & { reversed_by?: string | null; job_status?: string | null; delivery_date?: string | null; advance_paid?: string | null; converted_to?: { id: string; number: string | null } | null };
export type DocInput = components['schemas']['DocumentIn'];
export type Kind = DocInput['kind'] | 'cash_transfer';
export type Contact = components['schemas']['ContactIn'] & { id: string; balance?: string };
export type Product = Omit<components['schemas']['ProductIn'], 'sale_price' | 'reorder_level' | 'pack_size'> & { id: string; sale_price: string; reorder_level: string; pack_size: string };
export type AuthOptions = { registration_enabled: boolean; demo_mode: boolean; google_enabled?: boolean };
export type Warehouse = { id: string; name: string; branch: string };
export type Role = 'Owner' | 'Accountant' | 'Sales' | 'Warehouse' | 'Viewer';
export type Me = {
  document_kinds: Kind[]; id: string; name: string; email: string; role: Role; tenant_id: string;
  company: { id: string; name: string; pan: string; address: string; phone?: string; email?: string; invoice_note?: string; vat_registered: boolean; demo: boolean; locked_through: string | null; advanced_accounting?: boolean; units: string[]; default_unit: string };
  tax_billing_enabled: boolean; today: string; calendar: { ad: string; bs: string; fiscal_year: string };
  warehouse_id: string | null; warehouses: { id: string; name: string }[]; warehouse_notice?: { warehouse: string; count: number } | null;
  session_token?: string;
};
export type Aging = { id: string; number: string; contact_id: string; contact_name: string; date: string; due_date: string; amount: string; days_overdue: number; bucket: string; href: string };
export type Stock = { id: string; product_id: string; name: string; sku: string; category: string; unit: string; warehouse_id: string; warehouse: string; branch: string; quantity: string; reorder_level: string; low_stock: boolean; sale_price: string; value?: string; average_cost?: string };
export type Summary = { period: { start: string; end: string }; as_of: string; last_posted_at: string | null; cash: string; cash_in_hand: string; bank: string; bank_received: string; bank_paid: string; vat_collected: string; sales: string; cost_of_goods_sold: string; gross_profit: string; expenses: string; net_profit: string; receivables: string; payables: string; inventory_value: string; overdue: string; upcoming_dues: string; collections: Aging[]; supplier_dues: Aging[]; stock_alerts: { id: string; name: string; quantity: string; reorder_level: string; unit: string; href: string }[]; history: { date: string; sales: string; cost: string; cash_in: string; cash_out: string }[]; checks: { journal_balanced: boolean; inventory_reconciled: boolean } };
export type Evidence = { label: string; href: string; amount: string };
export type InsightCard = { id: string; title: string; title_ne: string; description: string; description_ne: string; amount: string; metric: string; severity: string; href: string; evidence: Evidence[] };
export type Insights = { as_of: string; period: { start: string; end: string }; cards: InsightCard[]; provider_status: string; limitations: string[]; metrics: Record<string, string> };
export type Journal = { id: string; document_id: string; date: string; description: string; entries: { account: string; name: string; debit: string; credit: string; contact_id: string | null }[] };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let token: string | null = null;
let viewing = '';
let expiredHandler: (() => void) | null = null;

export function setToken(value: string | null) { token = value; }
export function getToken() { return token; }
export function onSessionExpired(handler: (() => void) | null) { expiredHandler = handler; }
/* The warehouse the books are being viewed for ('' = all). Sign-in and "me" are never scoped. */
export function setViewingWarehouse(id: string) { viewing = id; }
export function withWarehouse(path: string) {
  if (!viewing || /^\/(auth|me|changes)(\/|\?|$)/.test(path)) return path;
  return path + (path.includes('?') ? '&' : '?') + 'warehouse=' + encodeURIComponent(viewing);
}

export function authHeaders(): Record<string, string> {
  return { 'X-Hisaab-Client': 'mobile', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export function url(path: string) { return API_URL + '/api/v1' + withWarehouse(path); }

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url(path), { ...options, credentials: 'omit', headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...authHeaders(), ...(options.headers as Record<string, string>) } });
  } catch {
    throw new ApiError(0, 'No connection to Hisaab. Check your internet and try again.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = (body as { detail?: unknown }).detail;
    const message = typeof detail === 'string' ? detail
      : Array.isArray(detail) ? detail.map((x: { loc: string[]; msg: string }) => `${x.loc.slice(1).join(' ')}: ${x.msg.replace(/^Value error, /, '')}`).join('; ')
      : `Something went wrong (${response.status}). Try again.`;
    if (response.status === 401 && !path.startsWith('/auth/') && token) expiredHandler?.();
    throw new ApiError(response.status, message);
  }
  return response.json() as Promise<T>;
}

export function send<T>(path: string, data?: unknown, headers?: Record<string, string>, method = 'POST') {
  return api<T>(path, { method, body: data === undefined ? undefined : JSON.stringify(data), headers });
}

/* A random key for posting. Kept per document so a retried tap posts once (the server returns the same result). */
export function idempotencyKey() {
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 32; i++) out += hex[Math.floor(Math.random() * 16)];
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-4${out.slice(13, 16)}-a${out.slice(17, 20)}-${out.slice(20)}`;
}
