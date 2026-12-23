/*
 * Feature demonstrations. A bento layout is on CLAUDE.md's avoid-by-default list; it is kept because the brief
 * asks for one, and each tile here is a different working piece of the interface (not icon + title + blurb),
 * sized by how much it has to show. Each tile animates once, the first time it is in view, to show the outcome
 * it describes. Figures continue the hero's sale (./demo) and are fictional.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import {
  ACCOUNTS_AFTER,
  AGING,
  CASH_AFTER,
  COST_OF_GOODS,
  EXPENSES,
  GROSS_PROFIT,
  JOURNAL,
  JOURNAL_CR,
  JOURNAL_DR,
  OVERDUE,
  PROFIT_AFTER,
  RICE_PURCHASE,
  SALE,
  SALE_TOTAL,
  SALES_AFTER,
  STOCK_AFTER,
  TODAY_BS,
  TODAY_BS_NE,
  TO_COLLECT,
  amt,
  rs,
} from './demo';
import { useCountUp, useInView } from './motion';
import { InvoiceDemo } from './InvoiceDemo';
import { css } from './cssom';

function Tile({
  className,
  title,
  text,
  more,
  children,
}: {
  className: string;
  title: string;
  text: string;
  more?: [string, string];
  children: (live: boolean) => ReactNode;
}) {
  const { ref, seen } = useInView<HTMLElement>(0.4);
  return (
    <article ref={ref} className={`ft ${className}${seen ? ' is-live' : ''}`}>
      <div className="ft-copy">
        <h3>{title}</h3>
        <p>{text}</p>
        {more && (
          <Link className="ft-more" to={more[0]}>
            {more[1]}
          </Link>
        )}
      </div>
      <div className="ft-demo">{children(seen)}</div>
    </article>
  );
}

function StockDemo({ live }: { live: boolean }) {
  const rice = STOCK_AFTER[0];
  const qty = useCountUp(live ? rice.qty + RICE_PURCHASE.qty : rice.qty, 900);
  const low = qty < rice.reorder;
  return (
    <div className="sd">
      <div className={`sd-row${low ? ' is-low' : ''}`}>
        <span>{rice.item}</span>
        <b>{qty} bags</b>
        <div className="sd-track">
          <i ref={css({ ['--f' as string]: Math.min(1, qty / rice.max) })} />
          <u ref={css({ left: `${(rice.reorder / rice.max) * 100}%` })} title="Reorder level" />
        </div>
        <small>{low ? `Below reorder level of ${rice.reorder}` : `Reorder level ${rice.reorder}`}</small>
      </div>
      <div className="sd-event sd-sold">
        <span>Sale {SALE.number}</span>
        <b>−4 bags</b>
      </div>
      <div className="sd-event sd-received">
        <span>
          Goods received {RICE_PURCHASE.number}, {RICE_PURCHASE.supplier}
        </span>
        <b>+{RICE_PURCHASE.qty} bags</b>
      </div>
    </div>
  );
}

function MoneyDemo() {
  return (
    <div className="md">
      <ul>
        {ACCOUNTS_AFTER.map((a, i) => (
          <li key={a.name} ref={css({ ['--f' as string]: a.amount / CASH_AFTER, ['--i' as string]: i })}>
            <span>{a.name}</span>
            <b>{rs(a.amount)}</b>
            <i />
          </li>
        ))}
      </ul>
      <p className="md-total">
        <span>All four together</span>
        <b>{rs(CASH_AFTER)}</b>
      </p>
    </div>
  );
}

function AgingDemo() {
  return (
    <div className="ag">
      <div className="ag-bar">
        {AGING.map((a, i) => (
          <i
            key={a.label}
            className={`ag-${i}`}
            ref={css({ ['--f' as string]: a.amount / TO_COLLECT, ['--i' as string]: i })}
          />
        ))}
      </div>
      <dl>
        {AGING.map((a, i) => (
          <div key={a.label} className={`ag-${i}`}>
            <dt>{a.label}</dt>
            <dd>{rs(a.amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="ag-total">
        <span>Overdue</span>
        <b>{rs(OVERDUE)}</b>
        <span>of {rs(TO_COLLECT)} to collect</span>
      </p>
    </div>
  );
}

function JournalDemo() {
  return (
    <div className="jd">
      <table>
        <caption className="sr-only">Journal entries for sale {SALE.number}</caption>
        <thead>
          <tr>
            <th scope="col">Account</th>
            <th scope="col" className="n">
              Debit
            </th>
            <th scope="col" className="n">
              Credit
            </th>
          </tr>
        </thead>
        <tbody>
          {JOURNAL.map((j, i) => (
            <tr key={j.account} ref={css({ ['--i' as string]: i })}>
              <td>{j.account}</td>
              <td className="n">{j.dr ? amt(j.dr) : ''}</td>
              <td className="n">{j.cr ? amt(j.cr) : ''}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Balanced</th>
            <td className="n">{amt(JOURNAL_DR)}</td>
            <td className="n">{amt(JOURNAL_CR)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="jd-note">
        Money into Fonepay QR and the cost of the goods go on the debit side; the sale and the stock that left go on the
        credit side. Both sides match on every entry.
      </p>
    </div>
  );
}

const JOB_COLUMNS = ['Received', 'Designing', 'In production', 'Ready for pickup'];
function JobsDemo({ live }: { live: boolean }) {
  const cards = [
    { name: 'Letterpads ×500', who: 'Gurung Traders', due: 6500, col: 0 },
    { name: 'Wedding cards ×300', who: 'Sharma family', due: 13000, col: 1 },
    { name: 'Visiting cards ×1000', who: 'Himal Hardware', due: 1800, col: live ? 3 : 2 },
  ];
  return (
    <div className="jb">
      {JOB_COLUMNS.map((c, ci) => (
        <div key={c} className="jb-col">
          <span className="jb-head">{c}</span>
          {cards
            .filter(k => k.col === ci)
            .map(k => (
              <div key={k.name} className={`jb-card${ci === 3 ? ' is-ready' : ''}`}>
                <b>{k.name}</b>
                <span>{k.who}</span>
                <small>{rs(k.due, false)} due</small>
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}

function ReportDemo() {
  const rows: [string, number, string][] = [
    ['Sales', SALES_AFTER, 'in'],
    ['Cost of goods sold', -COST_OF_GOODS, 'out'],
    ['Gross profit', GROSS_PROFIT, 'sub'],
    ['Expenses', -EXPENSES, 'out'],
    ['Net profit', PROFIT_AFTER, 'net'],
  ];
  return (
    <div className="rp">
      <p className="rp-head">Profit and loss, Poush 2083</p>
      {rows.map(([label, v, kind], i) => (
        <div key={label} className={`rp-row rp-${kind}`} ref={css({ ['--i' as string]: i })}>
          <span>{label}</span>
          <b>{v < 0 ? `(${amt(-v)})` : amt(v)}</b>
          <i ref={css({ ['--f' as string]: Math.abs(v) / SALES_AFTER })} />
        </div>
      ))}
    </div>
  );
}

function InsightsDemo() {
  return (
    <div className="in">
      <div className="in-card">
        <b>Reorder Basmati rice</b>
        <span>
          {STOCK_AFTER[0].qty} bags left, below the reorder level of {STOCK_AFTER[0].reorder}.
        </span>
      </div>
      <div className="in-card is-risk">
        <b>Call Pokhara Mart</b>
        <span>{rs(64200)} is over 60 days late.</span>
      </div>
    </div>
  );
}

function ExportDemo() {
  const files = [
    { icon: FileSpreadsheet, name: 'Excel backup', note: 'Every record, one workbook' },
    { icon: FileText, name: 'PDF bills and statements', note: 'English or Nepali' },
    { icon: Sheet, name: 'CSV reports', note: 'For your accountant' },
  ];
  return (
    <ul className="ex">
      {files.map(({ icon: Icon, name, note }, i) => (
        <li key={name} ref={css({ ['--i' as string]: i })}>
          <Icon size={22} aria-hidden="true" />
          <span>
            <b>{name}</b>
            <small>{note}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AnimatedFeatureGrid() {
  return (
    <section className="site-section fg" aria-labelledby="fg-heading">
      <div className="site-wrap">
        <div className="fg-head">
          <h2 id="fg-heading">What Hisaab does with that one sale, and every other</h2>
          <p>
            The same {rs(SALE_TOTAL)} sale from the top of this page, followed through each part of the books. Dated{' '}
            {TODAY_BS} (<span lang="ne">{TODAY_BS_NE}</span>).
          </p>
        </div>
        <div className="fg-grid">
          <Tile
            className="ft-invoice"
            title="Make a bill in a minute"
            text="Pick the customer and the items. Hisaab totals the bill, posts the sale and gives you a PDF in English or Nepali."
            more={['/features/billing', 'More about sales and billing']}
          >
            {live => <InvoiceDemo live={live} />}
          </Tile>
          <Tile
            className="ft-journal"
            title="Double entry, written for you"
            text="That same sale becomes four balanced ledger lines. You never write a journal unless you want to."
            more={['/features/reports', 'More about reports and accounts']}
          >
            {() => <JournalDemo />}
          </Tile>
          <Tile
            className="ft-stock"
            title="Sales and purchases move the stock"
            text="The sale took the rice below its reorder level. The next delivery brings it back, valued at what it cost."
            more={['/features/stock', 'More about stock']}
          >
            {live => <StockDemo live={live} />}
          </Tile>
          <Tile
            className="ft-money"
            title="Cash, bank, QR and cheques, each in its place"
            text="Record how every payment came in, so the drawer, the QR account and the bank all reconcile."
          >
            {() => <MoneyDemo />}
          </Tile>
          <Tile
            className="ft-aging"
            title="Know who to call today"
            text="Unpaid bills sorted by how late they are, with the overdue total on the first screen."
            more={['/features/collections', 'More about collections']}
          >
            {() => <AgingDemo />}
          </Tile>
          <Tile
            className="ft-report"
            title="Reports that agree with each other"
            text="Profit and loss, balance sheet and trial balance come from the same entries."
          >
            {() => <ReportDemo />}
          </Tile>
          <Tile
            className="ft-jobs"
            title="Print and production jobs on one board"
            text="Each order moves from received to ready for pickup, with its bill and balance due on the card."
            more={['/features/jobs', 'More about job orders']}
          >
            {live => <JobsDemo live={live} />}
          </Tile>
          <Tile
            className="ft-insights"
            title="Insights from your own figures"
            text="Reorders and late payers, worked out from your books. Written AI answers appear only if your workspace has them switched on."
          >
            {() => <InsightsDemo />}
          </Tile>
          <Tile
            className="ft-export"
            title="Your records, yours to take"
            text="Download everything, any time. Nothing is locked in."
          >
            {() => <ExportDemo />}
          </Tile>
        </div>
      </div>
    </section>
  );
}
