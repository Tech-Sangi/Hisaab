import { splitVat } from '../vat';
import { type Piece, type Size } from '../pricing';

export const sets = {
  sales: ['sale', 'quotation', 'receipt', 'sale_return'],
  purchases: ['purchase_order', 'goods_receipt', 'purchase_bill', 'payment', 'purchase_return'],
};
/* price_manual belongs to the price calculator and stays on this device. sizes are sent for products priced by area. */
export type Line = {
  product_id: string;
  quantity: string;
  unit_price: string;
  discount: string;
  tax_rate: string;
  unit: 'base' | 'pack';
  description?: string;
  discount_mode?: 'rs' | 'pct';
  discount_pct?: string;
  sizes?: Size[];
  // Kinds of a product sold by the piece ("Birthday card", 20 copies); the quantity is their total.
  pieces?: Piece[];
  // Set (even empty) on a service charge typed on the spot: it has a name and an amount, no product.
  charge_name?: string;
  price_manual?: boolean;
  // Repeat as new draft: the price on the sale being repeated, shown beside today's price. Never sent.
  repeat_old_price?: string;
};
export type Entry = { account: string; debit: string; credit: string; contact_id: string | null };
export type Draft = {
  refund?: boolean;
  // New sales only: how it was paid. '' means not chosen yet, which blocks saving.
  pay_choice?: '' | 'cash' | 'qr' | 'part' | 'later';
  paid_now?: string;
  // Part paid: where the money paid now went, 1000 cash or 1010 bank/QR. Booked on the linked payment draft.
  paid_account?: '1000' | '1010';
  // The sale this draft repeats. Kept on this device only; the new sale has no link to it.
  repeat_of?: string;
  date: string;
  due_date: string;
  contact_id: string;
  warehouse_id: string;
  destination_id: string;
  reference_id: string;
  notes: string;
  amount: string;
  account: '1000' | '1010';
  from_account: '1000' | '1010';
  to_account: '1000' | '1010';
  expense_account: '6000' | '6100' | '6200';
  cash_sale: boolean;
  adjustment: 'increase' | 'decrease';
  lines: Line[];
  entries: Entry[];
  allocation_id: string;
  allocation_amount: string;
  prices_include_vat?: boolean;
  vat_bill_number?: string;
  vat_on?: boolean;
  bill_discount?: string;
  bill_discount_mode?: 'rs' | 'pct';
};
/* The generated API types do not list the new kind yet. */
export type CashTransfer = 'cash_transfer';
export const line = (): Line => ({
  product_id: '',
  quantity: '1',
  unit_price: '0',
  discount: '0',
  tax_rate: '0',
  unit: 'base',
  description: '',
});
export const entry = (): Entry => ({ account: '1000', debit: '0', credit: '0', contact_id: null });
/* The kinds that move stock when posted (STOCK_KINDS in the API): none may be dated before the latest stock date. */
export const movesStock = [
  'sale',
  'goods_receipt',
  'sale_return',
  'purchase_return',
  'opening_stock',
  'stock_adjustment',
  'transfer',
];
export const stockKinds = [
  'sale',
  'quotation',
  'purchase_order',
  'goods_receipt',
  'sale_return',
  'purchase_return',
  'opening_stock',
  'stock_adjustment',
  'transfer',
];

/* A draft has no posted total yet: estimate it the way posting will, from its lines,
   journal debits or entered amount. */
export function draftTotal(payload: Record<string, unknown>) {
  const lines = Array.isArray(payload.lines) ? (payload.lines as Array<Record<string, string>>) : [];
  if (lines.length) {
    const amounts = lines.map(x => Number(x.quantity || 0) * Number(x.unit_price || 0) - Number(x.discount || 0));
    const split = splitVat(
      amounts,
      lines.map(x => Number(x.tax_rate || 0)),
      Boolean(payload.prices_include_vat),
    );
    return String(split.reduce((sum, [net, tax]) => sum + net + tax, 0));
  }
  const entries = Array.isArray(payload.entries) ? (payload.entries as Array<Record<string, string>>) : [];
  if (entries.length) return String(entries.reduce((sum, x) => sum + Number(x.debit || 0), 0));
  return String(payload.amount ?? 0);
}
