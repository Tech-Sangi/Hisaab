// The new-bill screen's invoice maths, kept free of React so it can be tested (tests/invoice.test.mts).
// % discounts become rupees, the bill discount is shared across lines by value, and VAT follows
// web/vat.ts, which matches what the server posts (api/vat.py).
import { breakdown, lineDiscount, spreadBillDiscount, VAT_RATE, type Breakdown } from '../../../../web/vat';

export type InvoiceLine = {
  quantity?: string; unit_price?: string; tax_rate?: string;
  discount?: string; discount_mode?: 'rs' | 'pct'; discount_pct?: string;
};

/** What went wrong with a discount; the screen turns these into words. */
export type DiscountError = 'pct-over-100' | 'over-line' | 'over-bill';

export type InvoiceTotals = Breakdown & {
  /** Each line's own discount in rupees, before the bill discount is shared out. */
  own: number[];
  lineErrors: (DiscountError | undefined)[];
  /** The whole-bill discount in rupees (0 when it was refused). */
  billRs: number;
  billError?: DiscountError;
  /** Final rupee discount per line: its own plus its share of the bill discount. */
  discounts: number[];
  rates: number[];
  invalid: boolean;
};

const num = (s?: string) => Number(s || 0);

export function invoiceTotals(
  lines: InvoiceLine[],
  opts: { billable: boolean; vatOn: boolean; pricesIncludeVat?: boolean; billDiscount?: string; billDiscountMode?: 'rs' | 'pct' },
): InvoiceTotals {
  const gross = lines.map(l => num(l.quantity) * num(l.unit_price));
  const lineErrors: (DiscountError | undefined)[] = lines.map(() => undefined);
  const own = lines.map((l, i) => {
    if (l.discount_mode === 'pct') {
      const v = num(l.discount_pct);
      if (v > 100) { lineErrors[i] = 'pct-over-100'; return 0; }
      return lineDiscount(num(l.quantity), num(l.unit_price), 'pct', v);
    }
    const v = num(l.discount);
    if (v > 0 && v > gross[i] + 0.001) lineErrors[i] = 'over-line';
    return v;
  });
  const after = gross.map((g, i) => Math.max(g - own[i], 0));
  const afterTotal = after.reduce((s, x) => s + x, 0);

  const billValue = num(opts.billDiscount);
  let billError: DiscountError | undefined;
  let billRs = opts.billDiscountMode === 'pct' ? lineDiscount(1, afterTotal, 'pct', billValue) : billValue;
  if (opts.billDiscountMode === 'pct' && billValue > 100) { billError = 'pct-over-100'; billRs = 0; }
  else if (billRs > 0 && billRs > afterTotal + 0.001) { billError = 'over-bill'; billRs = 0; }

  const share = opts.billable && billRs > 0 ? spreadBillDiscount(after, billRs) : after.map(() => 0);
  const discounts = own.map((d, i) => Math.round((d + share[i]) * 100) / 100);
  const rates = lines.map(l => (opts.vatOn && num(l.tax_rate) === VAT_RATE ? VAT_RATE : 0));
  return {
    own, lineErrors, billRs, billError, discounts, rates,
    ...breakdown(gross, discounts, rates, opts.vatOn && !!opts.pricesIncludeVat),
    invalid: opts.billable && (lineErrors.some(Boolean) || !!billError),
  };
}
