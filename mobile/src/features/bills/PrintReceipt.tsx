import { useState } from 'react';
import * as Print from 'expo-print';
import { Printer } from 'lucide-react-native';
import type { Doc } from '../../lib/api';
import { usePhonePref } from '../../lib/prefs';
import { receiptHtml, type ReceiptWidth } from '../../lib/receipt';
import { useApp } from '../../lib/session';
import { Button, Txt, useDateLabel } from '../../ui/kit';

/* "Print receipt" on a sale, payment or quotation, for the counter's thermal printer. Paper width is a
   phone setting (Settings › This phone). */
export function PrintReceipt({ doc, total, owed }: { doc: Doc; total: number; owed: number }) {
  const { t, me, colors } = useApp();
  const [width] = usePhonePref('receipt.width', '58');
  const date = useDateLabel(doc.date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const kind = doc.kind as string;
  const p = doc.payload as Record<string, unknown>;
  const lines = (Array.isArray(p.lines) ? p.lines : []) as Array<Record<string, string>>;

  async function print() {
    setBusy(true); setError('');
    const html = receiptHtml({
      width: Number(width) === 80 ? 80 : 58 as ReceiptWidth,
      company: { name: me.company.name, address: me.company.address, phone: me.company.phone, pan: me.company.pan, vat_registered: me.company.vat_registered, invoice_note: me.company.invoice_note },
      title: kind === 'quotation' ? t('Quotation', 'मूल्य प्रस्ताव') : kind === 'receipt' ? t('Payment receipt', 'भुक्तानी रसिद') : Number(p.tax || 0) > 0 ? t('Tax invoice', 'कर बीजक') : t('Invoice', 'बीजक'),
      number: doc.number, date, customer: doc.contact_name,
      lines: lines.map(x => ({ name: x.name || t('Item', 'वस्तु'), quantity: x.quantity, unit: x.unit, unit_price: x.unit_price, discount: x.discount, net: x.net })),
      vat: Number(p.tax || 0), taxable: Number(p.net || 0) || undefined, total,
      ...(kind === 'sale' && doc.status === 'posted' ? { paid: total - owed, owed } : {}),
      note: typeof p.notes === 'string' ? p.notes : undefined,
      labels: { qty: t('Qty', 'परिमाण'), amount: t('Amount', 'रकम'), discount: t('Discount', 'छुट'), taxable: t('Taxable amount', 'करयोग्य रकम'), vat: t('VAT 13%', 'VAT १३%'), total: t('Total', 'जम्मा'), paid: t('Paid', 'तिरेको'), owed: t('Still due', 'बाँकी'), pan: 'PAN', customer: t('Customer', 'ग्राहक'), thanks: t('Thank you', 'धन्यवाद') },
    });
    try { await Print.printAsync({ html }); }
    catch (e) {
      // Closing the print screen without printing is not an error worth showing.
      if (!/cancel/i.test(String((e as Error)?.message))) setError(t('The receipt could not be printed. Check the printer is on and paired, then try again.', 'रसिद छापिएन। प्रिन्टर खुला र जोडिएको छ जाँच्नुहोस्।'));
    } finally { setBusy(false); }
  }

  return <>
    <Button variant="quiet" icon={<Printer size={18} color={colors.ink}/>} title={t(`Print receipt (${width} mm)`, `रसिद छाप्नुहोस् (${width} mm)`)} busy={busy} onPress={print}/>
    {error ? <Txt size="small" color={colors.error}>{error}</Txt> : null}
  </>;
}
