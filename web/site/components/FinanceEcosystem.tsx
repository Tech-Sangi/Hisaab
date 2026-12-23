/*
 * "Pick a transaction, see what it touches." One entry in Hisaab updates several parts of the books at once;
 * this shows which, with the amounts. Choosing another transaction redraws the links (the only motion here,
 * and it answers the visitor's choice). Figures continue ./demo and are fictional.
 */
import { useState } from 'react';
import { RICE_PURCHASE, SALE, SALE_PROFIT, SALE_TOTAL, rs } from './demo';
import { css } from './cssom';

type Node = 'stock' | 'parties' | 'money' | 'ledger' | 'reports' | 'jobs';
// Each node owns a cell of a 3×3 board (the entry sits in the middle cell), so a node can never spill out of
// the map; the links aim at cell centres.
const NODES: { id: Node; label: string; col: 1 | 3; row: 1 | 2 | 3 }[] = [
  { id: 'stock', label: 'Stock', col: 1, row: 1 },
  { id: 'money', label: 'Cash and bank', col: 3, row: 1 },
  { id: 'parties', label: 'Customers and suppliers', col: 1, row: 2 },
  { id: 'ledger', label: 'Ledger', col: 3, row: 2 },
  { id: 'jobs', label: 'Jobs', col: 1, row: 3 },
  { id: 'reports', label: 'Reports', col: 3, row: 3 },
];
const cellCentre = (n: number) => ((n - 0.5) * 100) / 3;

const ENTRIES: { id: string; label: string; detail: string; touches: Partial<Record<Node, string>> }[] = [
  {
    id: 'sale',
    label: 'A sale, paid by QR',
    detail: `${SALE.customer}, ${rs(SALE_TOTAL)}`,
    touches: {
      stock: '4 bags of rice and 12 bottles of oil out',
      money: `Fonepay QR up ${rs(SALE_TOTAL)}`,
      ledger: 'Four balanced lines posted',
      reports: `Sales up ${rs(SALE_TOTAL)}, profit up ${rs(SALE_PROFIT)}`,
    },
  },
  {
    id: 'purchase',
    label: 'Goods received on credit',
    detail: `${RICE_PURCHASE.supplier}, ${rs(RICE_PURCHASE.qty * RICE_PURCHASE.cost)}`,
    touches: {
      stock: `${RICE_PURCHASE.qty} bags of rice in, at ${rs(RICE_PURCHASE.cost)} each`,
      parties: `You owe ${RICE_PURCHASE.supplier} ${rs(RICE_PURCHASE.qty * RICE_PURCHASE.cost)}`,
      ledger: 'Stock up, payables up',
      reports: `Stock value up ${rs(RICE_PURCHASE.qty * RICE_PURCHASE.cost)}`,
    },
  },
  {
    id: 'cheque',
    label: 'A cheque from a customer',
    detail: `Pokhara Mart, ${rs(25000)}`,
    touches: {
      money: `Cheques to deposit up ${rs(25000)}`,
      parties: `Pokhara Mart owes ${rs(25000)} less`,
      ledger: 'Cheques up, receivables down',
      reports: 'Aging and the overdue total update',
    },
  },
  {
    id: 'job',
    label: 'A print job handed over',
    detail: `Visiting cards ×1000, Himal Hardware, ${rs(1800)}`,
    touches: {
      jobs: 'Moves from ready for pickup to delivered',
      money: `Cash in hand up ${rs(1800)}`,
      parties: 'Himal Hardware’s balance settled',
      ledger: 'Sale and payment posted',
      reports: `Sales up ${rs(1800)}`,
    },
  },
];

export function FinanceEcosystem() {
  const [pick, setPick] = useState(ENTRIES[0].id);
  const entry = ENTRIES.find(e => e.id === pick)!;
  return (
    <section className="site-section eco" aria-labelledby="eco-heading">
      <div className="site-wrap eco-grid">
        <div className="eco-copy">
          <h2 id="eco-heading">Enter it once. Everything it touches updates.</h2>
          <p>
            In a paper khata, one sale is written in three places, if someone remembers. Pick an entry to see where
            Hisaab carries it.
          </p>
          <fieldset className="eco-pick">
            <legend className="sr-only">Choose an entry</legend>
            {ENTRIES.map(e => (
              <label key={e.id} className={e.id === pick ? 'is-on' : ''}>
                <input type="radio" name="eco" value={e.id} checked={e.id === pick} onChange={() => setPick(e.id)} />
                <span>
                  <b>{e.label}</b>
                  <small>{e.detail}</small>
                </span>
              </label>
            ))}
          </fieldset>
        </div>
        <div className="eco-map" key={pick}>
          <div className="eco-board">
            <svg className="eco-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {NODES.filter(n => entry.touches[n.id]).map(n => (
                <line key={n.id} x1="50" y1="50" x2={cellCentre(n.col)} y2={cellCentre(n.row)} pathLength={1} />
              ))}
            </svg>
            <ul aria-live="polite">
              {NODES.map(n => {
                const what = entry.touches[n.id];
                return (
                  <li
                    key={n.id}
                    className={`eco-node${what ? ' is-on' : ''}`}
                    ref={css({ gridColumn: n.col, gridRow: n.row })}
                  >
                    <b>{n.label}</b>
                    <span>{what ?? 'Not affected'}</span>
                  </li>
                );
              })}
            </ul>
            <div className="eco-center">
              <b>{entry.label}</b>
              <span>{entry.detail}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
