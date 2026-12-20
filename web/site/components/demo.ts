/// <reference types="vite/client" />
/*
 * Fictional demonstration data for the landing page: one shop, one day, one sale. Nothing here comes from a
 * real company or from the live app. Every total is derived from its parts below and checked in development,
 * so the hero, the feature tiles, the scroll scene and the ecosystem all tell the same arithmetic.
 */

export const SHOP = 'Shrestha Kirana Pasal, Lalitpur';
export const TODAY_BS = 'Poush 3, 2083';
export const TODAY_BS_NE = 'पुस ३, २०८३';
export const TODAY_AD = '18 Dec 2026';

/** Lakh grouping with paisa: 413940 -> "Rs. 4,13,940.00". */
export const rs = (n: number, paisa = true) =>
  'Rs. ' + n.toLocaleString('en-IN', { minimumFractionDigits: paisa ? 2 : 0, maximumFractionDigits: paisa ? 2 : 0 });

/** The same figure without the "Rs." prefix, for tight table cells. */
export const amt = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const NE_DIGITS = '०१२३४५६७८९';
export const toNepaliDigits = (s: string) => s.replace(/\d/g, d => NE_DIGITS[+d]);

/* ---- The hero sale ---- */
export type Line = { item: string; itemNe: string; qty: number; unit: string; rate: number; cost: number };
export const SALE = {
  number: 'INV-2083/84-00128',
  customer: 'Annapurna Stores',
  account: 'Fonepay QR',
  lines: [
    { item: 'Basmati rice, 25 kg bag', itemNe: 'बासमती चामल, २५ केजी', qty: 4, unit: 'bags', rate: 2450, cost: 2180 },
    { item: 'Mustard oil, 1 litre', itemNe: 'तोरीको तेल, १ लिटर', qty: 12, unit: 'bottles', rate: 345, cost: 298 },
  ] as Line[],
};
export const lineTotal = (l: Line) => l.qty * l.rate;
export const SALE_TOTAL = SALE.lines.reduce((s, l) => s + lineTotal(l), 0); // 13,940
export const SALE_COST = SALE.lines.reduce((s, l) => s + l.qty * l.cost, 0); // 12,296
export const SALE_PROFIT = SALE_TOTAL - SALE_COST; // 1,644

/* ---- Where the money sits, before the sale ---- */
export const ACCOUNTS_BEFORE = [
  { name: 'Cash in hand', kind: 'cash', amount: 68400 },
  { name: 'Fonepay QR', kind: 'qr', amount: 41250 },
  { name: 'Bank account', kind: 'bank', amount: 214900 },
  { name: 'Cheques to deposit', kind: 'cheque', amount: 25000 },
] as const;
export const ACCOUNTS_AFTER = ACCOUNTS_BEFORE.map(a =>
  a.name === SALE.account ? { ...a, amount: a.amount + SALE_TOTAL } : a,
);
export const sum = (xs: readonly { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
export const CASH_BEFORE = sum(ACCOUNTS_BEFORE); // 3,49,550
export const CASH_AFTER = sum(ACCOUNTS_AFTER); // 3,63,490

/* ---- Stock ---- */
export const STOCK_BEFORE = [
  { item: 'Basmati rice, 25 kg bag', unit: 'bags', qty: 42, reorder: 40, max: 100 },
  { item: 'Mustard oil, 1 litre', unit: 'bottles', qty: 120, reorder: 48, max: 200 },
  { item: 'Sugar, 50 kg sack', unit: 'sacks', qty: 9, reorder: 6, max: 20 },
];
export const STOCK_AFTER = STOCK_BEFORE.map(s => {
  const sold = SALE.lines.find(l => l.item === s.item)?.qty ?? 0;
  return { ...s, qty: s.qty - sold };
}); // rice 38 (below reorder 40), oil 108
export const RICE_PURCHASE = { number: 'GRN-2083/84-0042', supplier: 'Nepal Agro Suppliers', qty: 50, cost: 2180 };

/* ---- This month ---- */
export const SALES_BEFORE = 482350;
export const SALES_AFTER = SALES_BEFORE + SALE_TOTAL; // 4,96,290
export const PROFIT_AFTER = 63464;
export const PROFIT_BEFORE = PROFIT_AFTER - SALE_PROFIT; // 61,820
export const COST_OF_GOODS = 372400;
export const GROSS_PROFIT = SALES_AFTER - COST_OF_GOODS; // 1,23,890
export const EXPENSES = GROSS_PROFIT - PROFIT_AFTER; // 60,426

/* ---- Who owes the shop ---- */
export const AGING = [
  { label: 'Not yet due', amount: 158225, late: false },
  { label: '1 to 30 days late', amount: 62400, late: true },
  { label: '31 to 60 days late', amount: 48175, late: true },
  { label: 'Over 60 days late', amount: 64200, late: true },
];
export const TO_COLLECT = sum(AGING); // 3,33,000
export const OVERDUE = sum(AGING.filter(a => a.late)); // 1,74,775

/* ---- The sale's journal: what Hisaab writes underneath ---- */
export const JOURNAL = [
  { account: 'Fonepay QR', dr: SALE_TOTAL, cr: 0 },
  { account: 'Sales', dr: 0, cr: SALE_TOTAL },
  { account: 'Cost of goods sold', dr: SALE_COST, cr: 0 },
  { account: 'Stock', dr: 0, cr: SALE_COST },
];
export const JOURNAL_DR = JOURNAL.reduce((s, j) => s + j.dr, 0);
export const JOURNAL_CR = JOURNAL.reduce((s, j) => s + j.cr, 0);

/* ---- Earlier entries in recent activity ---- */
export const ACTIVITY_BEFORE = [
  { kind: 'Receipt', number: 'REC-2083/84-00121', party: 'Pokhara Mart', how: 'Cheque', amount: 25000 },
  { kind: 'Expense', number: 'EXP-2083/84-00057', party: 'Sajha Yatayat, transport', how: 'Cash', amount: 1850 },
  { kind: 'Sale', number: 'INV-2083/84-00127', party: 'Walk-in customer', how: 'Cash', amount: 2760 },
];

/* Development-only arithmetic check: a wrong figure fails loudly instead of shipping. */
if (import.meta.env.DEV) {
  const eq = (a: number, b: number, what: string) => {
    if (Math.abs(a - b) > 0.001) throw new Error(`demo data: ${what} is ${a}, expected ${b}`);
  };
  eq(SALE_TOTAL, 13940, 'sale total');
  eq(SALE_PROFIT, 1644, 'sale profit');
  eq(CASH_AFTER - CASH_BEFORE, SALE_TOTAL, 'cash change');
  eq(TO_COLLECT, 333000, 'to collect');
  eq(OVERDUE, 174775, 'overdue');
  eq(JOURNAL_DR, JOURNAL_CR, 'journal balance');
  eq(GROSS_PROFIT - EXPENSES, PROFIT_AFTER, 'profit');
  eq(STOCK_AFTER[0].qty, 38, 'rice after sale');
}
