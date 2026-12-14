import type { Aging, Contact, Doc, Me } from '../../lib/api';
import { npr } from '../../lib/format';

/* GET /contacts/{id}/statement */
export type LedgerLine = { date: string; description: string; debit: string; credit: string; balance: string; document_id: string };
export type Statement = { contact: Contact; balance: string; unallocated: string; documents: Doc[]; aging: Aging[]; ledger: LedgerLine[] };

export type ContactKind = 'customer' | 'supplier' | 'both';
type T = (english: string, nepali?: string) => string;

/* Matches the server: counter sales find the shared walk-in customer by this exact name. */
export const WALK_IN = 'Walk-in customer';
export const isWalkInName = (name: string) => name.split(/\s+/).filter(Boolean).join(' ').toLowerCase() === WALK_IN.toLowerCase();
export const isWalkIn = (c: Pick<Contact, 'name' | 'kind'> | undefined) => !!c && c.name === WALK_IN && c.kind === 'customer';

export function kindName(kind: string, t: T) {
  return kind === 'customer' ? t('Customer', 'ग्राहक') : kind === 'supplier' ? t('Supplier', 'आपूर्तिकर्ता') : t('Customer and supplier', 'ग्राहक र आपूर्तिकर्ता');
}

/* Roles that may open a statement (the server refuses Warehouse, and Sales for suppliers). */
export const canReadStatement = (me: Me, kind: string) => ['Owner', 'Accountant', 'Viewer'].includes(me.role) || (me.role === 'Sales' && kind === 'customer');
export const canAddContact = (me: Me) => ['Owner', 'Accountant', 'Sales'].includes(me.role);
export const canEditContact = (me: Me, kind: string) => ['Owner', 'Accountant'].includes(me.role) || (me.role === 'Sales' && kind === 'customer');

/*
 * The server's balance is positive in the contact's natural direction: a customer owes you, you owe a supplier.
 * Below zero it is money held in advance. "Both" contacts are read as customers, like the website does.
 */
export type Direction = 'they-owe' | 'you-owe' | 'their-advance' | 'your-advance' | 'settled';
export function direction(kind: string, balance: string | number | undefined): Direction {
  const n = Number(balance ?? 0);
  if (!n || Math.abs(n) < 0.005) return 'settled';
  const supplier = kind === 'supplier';
  if (n > 0) return supplier ? 'you-owe' : 'they-owe';
  return supplier ? 'your-advance' : 'their-advance';
}

export function directionLabel(d: Direction, t: T) {
  switch (d) {
    case 'they-owe': return t('Owes you', 'तपाईंलाई तिर्नुपर्ने');
    case 'you-owe': return t('You owe', 'तपाईंले तिर्नुपर्ने');
    case 'their-advance': return t('Paid you in advance', 'अग्रिम दिएको');
    case 'your-advance': return t('You paid in advance', 'तपाईंले अग्रिम दिएको');
    default: return t('Settled', 'हिसाब मिलेको');
  }
}

/* ContactIn rules from api/schemas.py, checked before sending so the person sees them by the field. */
export type ContactForm = { name: string; kind: ContactKind; pan: string; phone: string; email: string; address: string; credit_days: string };
export type ContactErrors = Partial<Record<keyof ContactForm, string>>;

export function validate(form: ContactForm, t: T, walkIn: boolean): ContactErrors {
  const e: ContactErrors = {};
  const name = form.name.trim();
  if (name.length < 2) e.name = t('Enter a name of at least 2 letters.', 'कम्तीमा २ अक्षरको नाम लेख्नुहोस्।');
  else if (name.length > 180) e.name = t('Keep the name under 180 letters.', 'नाम १८० अक्षरभित्र राख्नुहोस्।');
  else if (!walkIn && isWalkInName(name)) e.name = t('“Walk-in customer” is kept for counter sales. Choose another name.', '“Walk-in customer” काउन्टर बिक्रीका लागि राखिएको छ। अर्को नाम छान्नुहोस्।');
  const pan = form.pan.trim();
  if (pan && !/^\d{9}$/.test(pan)) e.pan = t('PAN is 9 digits, or leave it empty.', 'PAN ९ अङ्कको हुन्छ, नभए खाली छोड्नुहोस्।');
  if (form.phone.trim().length > 40) e.phone = t('Keep the phone number under 40 characters.', 'फोन नम्बर ४० अक्षरभित्र राख्नुहोस्।');
  const email = form.email.trim();
  if (email.length > 254) e.email = t('This email is too long.', 'इमेल धेरै लामो भयो।');
  else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = t('Enter an email like name@example.com, or leave it empty.', 'name@example.com जस्तो इमेल लेख्नुहोस्, नभए खाली छोड्नुहोस्।');
  if (form.address.trim().length > 300) e.address = t('Keep the address under 300 characters.', 'ठेगाना ३०० अक्षरभित्र राख्नुहोस्।');
  const days = form.credit_days.trim();
  if (!/^\d+$/.test(days) || Number(days) > 365) e.credit_days = t('Enter whole days from 0 to 365.', '० देखि ३६५ सम्मका पूरा दिन लेख्नुहोस्।');
  return e;
}

export function toBody(form: ContactForm) {
  return {
    name: form.name.trim(), kind: form.kind, pan: form.pan.trim(), phone: form.phone.trim(), email: form.email.trim(),
    address: form.address.trim(), credit_days: Number(form.credit_days.trim()),
  };
}

/* Digits and a leading + only, for the dialler. */
export const dialable = (phone: string) => phone.replace(/[^\d+]/g, '');

/* A plain-text statement for WhatsApp, Viber or SMS. There is no statement PDF on the server. */
export function statementText(data: Statement, opts: { t: T; company: string; asOf: string; dateLabel: (iso: string) => string }) {
  const { t, company, asOf, dateLabel } = opts;
  const c = data.contact;
  const d = direction(c.kind, data.balance);
  const lines: string[] = [];
  lines.push(`${company}`);
  lines.push(t(`Statement for ${c.name}`, `${c.name} को हिसाब विवरण`));
  lines.push(t(`As of ${dateLabel(asOf)}`, `${dateLabel(asOf)} सम्म`));
  lines.push('');
  lines.push(d === 'settled' ? t('Balance: settled', 'बाँकी: हिसाब मिलेको') : `${directionLabel(d, t)}: ${npr(Math.abs(Number(data.balance)))}`);
  if (Number(data.unallocated) > 0) lines.push(t(`Payments not yet set against bills: ${npr(data.unallocated)}`, `बीजकमा मिलान नभएको भुक्तानी: ${npr(data.unallocated)}`));
  if (data.aging.length) {
    lines.push('');
    lines.push(t('Unpaid invoices', 'नतिरिएका बीजक'));
    for (const a of data.aging) {
      const late = a.days_overdue > 0 ? t(`, ${a.days_overdue} days late`, `, ${a.days_overdue} दिन ढिलो`) : '';
      lines.push(`${a.number}  ${t('due', 'भाका')} ${dateLabel(a.due_date)}${late}  ${npr(a.amount)}`);
    }
    lines.push(t(`Total unpaid: ${npr(data.aging.reduce((s, a) => s + Number(a.amount), 0))}`, `जम्मा नतिरिएको: ${npr(data.aging.reduce((s, a) => s + Number(a.amount), 0))}`));
  }
  return lines.join('\n');
}
