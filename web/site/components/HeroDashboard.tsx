/*
 * The hero: one sale goes through Hisaab in six beats (recorded, sales up, stock down, money into the QR
 * account, totals updated, listed in recent activity). It plays once when first seen and pauses while
 * off-screen. Reduced motion shows the finished state. All figures come from ./demo and are fictional.
 */
import { useEffect, useState } from 'react';
import {
  ACCOUNTS_AFTER,
  ACCOUNTS_BEFORE,
  ACTIVITY_BEFORE,
  CASH_AFTER,
  CASH_BEFORE,
  PROFIT_AFTER,
  PROFIT_BEFORE,
  SALE,
  SALE_TOTAL,
  SALES_AFTER,
  SALES_BEFORE,
  SHOP,
  STOCK_AFTER,
  STOCK_BEFORE,
  TODAY_BS,
  amt,
  lineTotal,
  rs,
} from './demo';
import { prefersReducedMotion, useCountUp, useInView } from './motion';
import { css } from './cssom';

/* How long each beat holds before the next one, in ms (index = current beat). */
const HOLD = [700, 1500, 950, 950, 950, 950];
const DONE = HOLD.length;

function Figure({ label, value, changed }: { label: string; value: number; changed: boolean }) {
  const shown = useCountUp(value);
  return (
    <div className={`hd-tile${changed ? ' is-changed' : ''}`}>
      <span>{label}</span>
      <strong>{rs(shown)}</strong>
    </div>
  );
}

function Money({ value }: { value: number }) {
  return <>{rs(useCountUp(value))}</>;
}

function StockRow({
  item,
  unit,
  qty,
  reorder,
  max,
}: {
  item: string;
  unit: string;
  qty: number;
  reorder: number;
  max: number;
}) {
  const shown = useCountUp(qty, 600);
  const low = qty < reorder;
  return (
    <div className={`hd-stock-row${low ? ' is-low' : ''}`}>
      <span>{item}</span>
      <b>
        {shown} {unit}
      </b>
      <i ref={css({ ['--f' as string]: qty / max })} />
      <em>{low ? `Below reorder level of ${reorder}` : `Reorder level ${reorder}`}</em>
    </div>
  );
}

export function HeroDashboard() {
  const { ref, seen, visible } = useInView<HTMLElement>(0.3);
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!seen) return;
    if (prefersReducedMotion()) setBeat(DONE);
    else setPlaying(true);
  }, [seen]);

  useEffect(() => {
    if (!playing || !visible) return; // off-screen: hold the current beat until it is seen again
    if (beat >= DONE) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setBeat(b => b + 1), HOLD[beat]);
    return () => window.clearTimeout(t);
  }, [beat, playing, visible]);

  const at = (n: number) => beat >= n;
  const accounts = at(4) ? ACCOUNTS_AFTER : ACCOUNTS_BEFORE;
  const stock = at(3) ? STOCK_AFTER : STOCK_BEFORE;

  return (
    <figure ref={ref} className="hd" data-beat={beat}>
      <figcaption className="sr-only">
        In this demonstration with made-up figures, a sale of {rs(SALE_TOTAL)} to {SALE.customer}, paid by{' '}
        {SALE.account}, raises sales this month from {rs(SALES_BEFORE)} to {rs(SALES_AFTER)}, takes 4 bags of rice and
        12 bottles of mustard oil out of stock, adds the money to {SALE.account}, lifts cash and bank to{' '}
        {rs(CASH_AFTER)} and profit to {rs(PROFIT_AFTER)}, and lists the sale in recent activity.
      </figcaption>
      <div className="hd-stage" aria-hidden="true">
        <div className="hd-window">
          <div className="hd-bar">
            <span className="hd-brand">
              hisaab<span>.</span>
            </span>
            <span className="hd-shop">{SHOP}</span>
            <span className="hd-date">{TODAY_BS}</span>
          </div>
          <div className="hd-tiles">
            <Figure label="Sales this month" value={at(2) ? SALES_AFTER : SALES_BEFORE} changed={beat === 2} />
            <Figure label="Profit this month" value={at(5) ? PROFIT_AFTER : PROFIT_BEFORE} changed={beat === 5} />
            <Figure label="Cash and bank" value={at(5) ? CASH_AFTER : CASH_BEFORE} changed={beat === 5} />
          </div>
          <div className="hd-body">
            <section className="hd-panel hd-accounts">
              <h4>Where the money is</h4>
              <ul>
                {accounts.map(a => (
                  <li key={a.name} className={a.name === SALE.account && beat === 4 ? 'is-changed' : ''}>
                    <span>{a.name}</span>
                    <b>
                      <Money value={a.amount} />
                    </b>
                  </li>
                ))}
              </ul>
            </section>
            <section className="hd-panel hd-activity">
              <h4>Recent activity</h4>
              <div className="hd-clip">
                <ul>
                  <li className={`hd-new${at(6) ? ' is-in' : ''}`}>
                    <span>
                      Sale <small>{SALE.customer}</small>
                    </span>
                    <span className="hd-how">QR</span>
                    <b>{amt(SALE_TOTAL)}</b>
                  </li>
                  {ACTIVITY_BEFORE.map(r => (
                    <li key={r.number}>
                      <span>
                        {r.kind} <small>{r.party}</small>
                      </span>
                      <span className="hd-how">{r.how}</span>
                      <b>{amt(r.amount)}</b>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        </div>

        <div
          className={`hd-invoice${at(1) ? ' is-writing' : ''}${at(2) ? ' is-posted' : ''}${at(3) ? ' is-done' : ''}`}
        >
          <div className="hd-invoice-head">
            <strong>New sale</strong>
            <span>{SALE.number}</span>
          </div>
          <p className="hd-customer">{SALE.customer}</p>
          <table>
            <tbody>
              {SALE.lines.map((l, i) => (
                <tr key={l.item} ref={css({ transitionDelay: `${i * 260}ms` })}>
                  <td>{l.item}</td>
                  <td className="n">
                    {l.qty} × {amt(l.rate)}
                  </td>
                  <td className="n">{amt(lineTotal(l))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>
                  Total, paid by {SALE.account}
                </th>
                <td className="n">{amt(SALE_TOTAL)}</td>
              </tr>
            </tfoot>
          </table>
          <span className="hd-post">{at(2) ? 'Posted' : 'Post sale'}</span>
        </div>

        <div className={`hd-stock${at(2) ? ' is-in' : ''}${at(3) ? ' is-updated' : ''}`}>
          <strong>Stock</strong>
          {stock.slice(0, 2).map(s => (
            <StockRow key={s.item} {...s} />
          ))}
        </div>
      </div>
    </figure>
  );
}
