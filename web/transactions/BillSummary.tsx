import { npr } from '../api';
import { useApp } from '../context';
import { Field } from '../components';
import { Draft } from './shared';
import { ModeToggle } from './Editor';

type Calc = {
  billRs: number;
  billError: string;
  subtotal: number;
  discount: number;
  taxable: number;
  vat: number;
  total: number;
};
/** Bill discount, VAT switches and the paper-bill style breakdown above the total. */
export function BillSummary({
  calc,
  draft,
  set,
  vatAllowed,
  vatOn,
  kind,
  toggleVat,
}: {
  calc: Calc;
  draft: Draft;
  set: <K extends keyof Draft>(key: K, value: Draft[K]) => void;
  vatAllowed: boolean;
  vatOn: boolean;
  kind: string;
  toggleVat: (on: boolean) => void;
}) {
  const { t } = useApp();
  const pct = draft.bill_discount_mode === 'pct';
  return (
    <div className="bill-summary">
      <div className="bill-controls">
        <div className="field discount-field">
          <label htmlFor="bill-discount">{t('Bill discount', 'बिल छुट')}</label>
          <div className="discount-input">
            <input
              id="bill-discount"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={draft.bill_discount || ''}
              aria-invalid={!!calc.billError}
              aria-describedby="bill-discount-note"
              onChange={e => set('bill_discount', e.target.value)}
            />
            <ModeToggle
              label={t('Bill discount type', 'बिल छुट प्रकार')}
              mode={draft.bill_discount_mode || 'rs'}
              onChange={m => set('bill_discount_mode', m)}
            />
          </div>
          {calc.billError ? (
            <small id="bill-discount-note" className="field-error" role="alert">
              {calc.billError}
            </small>
          ) : pct && calc.billRs > 0 ? (
            <small id="bill-discount-note">= {npr(calc.billRs)}</small>
          ) : (
            <small id="bill-discount-note">{t('Shared across the lines by value', 'लाइनको मूल्य अनुसार बाँडिन्छ')}</small>
          )}
        </div>
        {vatAllowed && (
          <div className="vat-switches">
            <label className="checkbox-field">
              <input type="checkbox" checked={vatOn} onChange={e => toggleVat(e.target.checked)} />
              {t('Add 13% VAT', '१३% VAT थप्नुहोस्')}
            </label>
            {vatOn && (
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={!!draft.prices_include_vat}
                  onChange={e => set('prices_include_vat', e.target.checked)}
                />
                {t('Prices include VAT', 'मूल्यमा VAT समावेश छ')}
              </label>
            )}
            {vatOn && kind === 'sale' && (
              <Field
                label={t('Physical VAT bill no.', 'भौतिक VAT बिल नं.')}
                maxLength={40}
                value={draft.vat_bill_number || ''}
                onChange={e => set('vat_bill_number', e.target.value)}
              />
            )}
          </div>
        )}
      </div>
      <div className="bill-breakdown" aria-live="polite">
        <div>
          <span>{t('Subtotal', 'उप-जम्मा')}</span>
          <strong>{npr(calc.subtotal)}</strong>
        </div>
        {calc.discount > 0 && (
          <div>
            <span>{t('Discount', 'छुट')}</span>
            <strong>− {npr(calc.discount)}</strong>
          </div>
        )}
        {vatOn && (
          <div>
            <span>{t('Taxable amount', 'करयोग्य रकम')}</span>
            <strong>{npr(calc.taxable)}</strong>
          </div>
        )}
        {vatOn && (
          <div>
            <span>{t('VAT 13%', 'VAT १३%')}</span>
            <strong>+ {npr(calc.vat)}</strong>
          </div>
        )}
        <div className="bill-total">
          <span>{t('Total', 'जम्मा')}</span>
          <strong>{npr(calc.total)}</strong>
        </div>
      </div>
    </div>
  );
}
