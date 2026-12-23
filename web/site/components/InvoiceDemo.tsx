/*
 * The hero's sale as the printed bill, switchable between English and Nepali the way Hisaab prints it.
 * Lines write in once when the tile is first seen; the language switch answers immediately.
 */
import { useState } from 'react';
import { SALE, SALE_TOTAL, SHOP, TODAY_BS, TODAY_BS_NE, amt, lineTotal, toNepaliDigits } from './demo';
import { css } from './cssom';

const T = {
  en: {
    bill: 'Sales invoice',
    to: 'Billed to',
    item: 'Item',
    qty: 'Qty',
    rate: 'Rate',
    amount: 'Amount',
    total: 'Total',
    paid: 'Paid by Fonepay QR',
    rs: 'Rs.',
  },
  ne: {
    bill: 'बिक्री बिल',
    to: 'ग्राहक',
    item: 'सामान',
    qty: 'परिमाण',
    rate: 'दर',
    amount: 'रकम',
    total: 'जम्मा',
    paid: 'फोनपे क्यूआरबाट भुक्तानी',
    rs: 'रु.',
  },
};

export function InvoiceDemo({ live }: { live: boolean }) {
  const [lang, setLang] = useState<'en' | 'ne'>('en');
  const t = T[lang];
  const n = (s: string) => (lang === 'ne' ? toNepaliDigits(s) : s);
  return (
    <div className={`iv${live ? ' is-live' : ''}`}>
      <div className="iv-switch" role="group" aria-label="Bill language">
        <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
          English
        </button>
        <button type="button" aria-pressed={lang === 'ne'} onClick={() => setLang('ne')} lang="ne">
          नेपाली
        </button>
      </div>
      <div className="iv-paper" lang={lang}>
        <div className="iv-top">
          <div>
            <b>{t.bill}</b>
            <span>{n(SALE.number)}</span>
          </div>
          <div className="iv-meta">
            <span>{SHOP}</span>
            <span>{lang === 'ne' ? TODAY_BS_NE : TODAY_BS}</span>
          </div>
        </div>
        <p className="iv-to">
          <span>{t.to}</span> {SALE.customer}
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">{t.item}</th>
              <th scope="col" className="n">
                {t.qty}
              </th>
              <th scope="col" className="n">
                {t.rate}
              </th>
              <th scope="col" className="n">
                {t.amount}
              </th>
            </tr>
          </thead>
          <tbody>
            {SALE.lines.map((l, i) => (
              <tr key={l.item} ref={css({ ['--i' as string]: i })}>
                <td>{lang === 'ne' ? l.itemNe : l.item}</td>
                <td className="n">{n(String(l.qty))}</td>
                <td className="n">{n(amt(l.rate))}</td>
                <td className="n">{n(amt(lineTotal(l)))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={3}>
                {t.total}
              </th>
              <td className="n">
                {t.rs} {n(amt(SALE_TOTAL))}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="iv-paid">{t.paid}</p>
      </div>
    </div>
  );
}
