// The new-bill screen's figures: discounts, the shared bill discount and 13% VAT. Expected values are
// worked by hand from Nepal VAT rules (13% on the taxable amount, paisa rounding half-up), not copied
// from the code's output. Run: npm test (in mobile/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invoiceTotals } from '../src/features/bills/invoiceMath';
import { docState } from '../src/lib/kinds';

const sale = { billable: true, vatOn: false };

test('a % line discount and a rupee bill discount are shared by value', () => {
  // 2 × 500 = 1000 less 10% = 900; 1 × 250 = 250. Rs 115 off the bill splits 900 : 250 → 90 + 25.
  const r = invoiceTotals(
    [{ quantity: '2', unit_price: '500', discount_mode: 'pct', discount_pct: '10' }, { quantity: '1', unit_price: '250' }],
    { ...sale, billDiscount: '115' },
  );
  assert.deepEqual(r.own, [100, 0]);
  assert.deepEqual(r.discounts, [190, 25]);
  assert.equal(r.subtotal, 1250);
  assert.equal(r.discount, 215);
  assert.equal(r.total, 1035);
  assert.equal(r.vat, 0);
  assert.equal(r.invalid, false);
});

test('a % bill discount is taken from the total after line discounts', () => {
  const r = invoiceTotals([{ quantity: '4', unit_price: '250' }], { ...sale, billDiscount: '10', billDiscountMode: 'pct' });
  assert.equal(r.billRs, 100);
  assert.equal(r.total, 900);
});

test('VAT on top: 13% of the taxable amount is added', () => {
  const r = invoiceTotals([{ quantity: '1', unit_price: '1000', tax_rate: '13' }], { ...sale, vatOn: true });
  assert.equal(r.taxable, 1000);
  assert.equal(r.vat, 130);
  assert.equal(r.total, 1130);
});

test('prices that include VAT: the 13% is taken out, the total stays', () => {
  const r = invoiceTotals([{ quantity: '1', unit_price: '1130', tax_rate: '13' }], { ...sale, vatOn: true, pricesIncludeVat: true });
  assert.equal(r.taxable, 1000);
  assert.equal(r.vat, 130);
  assert.equal(r.total, 1130);
});

test('only lines marked 13% carry VAT', () => {
  const r = invoiceTotals([{ quantity: '1', unit_price: '100', tax_rate: '13' }, { quantity: '1', unit_price: '50', tax_rate: '0' }], { ...sale, vatOn: true });
  assert.equal(r.taxable, 100);
  assert.equal(r.vat, 13);
  assert.equal(r.total, 163);
});

test('VAT is rounded once on the bill, not per line', () => {
  // 3 × Rs 33.33 = 99.99; 13% = 12.9987 → Rs 13.00. Rounding each line (4.33 × 3) would give 12.99.
  const line = { quantity: '1', unit_price: '33.33', tax_rate: '13' };
  const r = invoiceTotals([line, line, line], { ...sale, vatOn: true });
  assert.equal(r.vat, 13);
  assert.equal(r.total, 112.99);
});

test('with VAT switched off, a line still marked 13% is not taxed', () => {
  const r = invoiceTotals([{ quantity: '1', unit_price: '1000', tax_rate: '13' }], sale);
  assert.equal(r.vat, 0);
  assert.equal(r.total, 1000);
});

test('impossible discounts are refused and block posting', () => {
  const pct = invoiceTotals([{ quantity: '1', unit_price: '500', discount_mode: 'pct', discount_pct: '120' }], sale);
  assert.equal(pct.lineErrors[0], 'pct-over-100');
  assert.equal(pct.own[0], 0);
  assert.equal(pct.invalid, true);

  const rs = invoiceTotals([{ quantity: '1', unit_price: '500', discount: '600' }], sale);
  assert.equal(rs.lineErrors[0], 'over-line');
  assert.equal(rs.invalid, true);

  const bill = invoiceTotals([{ quantity: '1', unit_price: '1000' }], { ...sale, billDiscount: '2000' });
  assert.equal(bill.billError, 'over-bill');
  assert.equal(bill.billRs, 0);
  assert.equal(bill.total, 1000);

  const billPct = invoiceTotals([{ quantity: '1', unit_price: '1000' }], { ...sale, billDiscount: '150', billDiscountMode: 'pct' });
  assert.equal(billPct.billError, 'pct-over-100');
  assert.equal(billPct.invalid, true);
});

test('a discount equal to the line is fine (a free item)', () => {
  const r = invoiceTotals([{ quantity: '1', unit_price: '500', discount: '500' }], sale);
  assert.equal(r.lineErrors[0], undefined);
  assert.equal(r.total, 0);
  assert.equal(r.invalid, false);
});

test('stock documents never share a bill discount or block on it', () => {
  const r = invoiceTotals([{ quantity: '1', unit_price: '500', discount: '600' }], { billable: false, vatOn: false, billDiscount: '100' });
  assert.deepEqual(r.discounts, [600]);
  assert.equal(r.invalid, false);
});

test('bill status at the counter: draft, void, paid, overdue, open', () => {
  const today = '2026-12-17';
  assert.equal(docState({ kind: 'sale', status: 'draft', outstanding: '500' }, today), 'draft');
  assert.equal(docState({ kind: 'sale', status: 'void', outstanding: '500' }, today), 'void');
  assert.equal(docState({ kind: 'sale', status: 'posted', outstanding: '0' }, today), 'paid');
  assert.equal(docState({ kind: 'sale', status: 'posted', outstanding: '500', due_date: '2026-12-16' }, today), 'overdue');
  assert.equal(docState({ kind: 'sale', status: 'posted', outstanding: '500', due_date: '2026-12-17' }, today), 'open');
  assert.equal(docState({ kind: 'purchase_bill', status: 'posted', outstanding: '500', due_date: null }, today), 'open');
  assert.equal(docState({ kind: 'receipt', status: 'posted' }, today), 'posted');
});
