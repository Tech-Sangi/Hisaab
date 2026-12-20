/*
 * Three kinds of business Hisaab is built for, each with a real day and the screens it uses (real screenshots
 * of the demo company from public/site). Tabs follow the WAI-ARIA pattern: arrow keys move between them.
 */
import { useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Shot } from '../layout';

const KINDS = [
  {
    id: 'kirana',
    tab: 'Kirana and retail',
    title: 'A shop with a counter and a queue',
    text: 'Bills at the counter in a minute, cash or QR, with the walk-in customer as the default. Stock comes off the shelf with every sale, and the reorder list tells you what to buy before the shelf is empty.',
    uses: ['Cash sales and QR payments', 'Reorder levels per product', 'Daily cash and bank at a glance'],
    shot: 'sale-posted',
    alt: 'A posted sales invoice in Hisaab with its lines, total and payment status.',
    link: ['/features/billing', 'Sales and billing'],
  },
  {
    id: 'wholesale',
    tab: 'Wholesale and distribution',
    title: 'Goods out on credit, money in over weeks',
    text: 'Retailers buy on credit and pay in parts. Hisaab sorts who owes what by how late it is, applies part payments to the right invoices and keeps separate stock in each godown.',
    uses: [
      'Credit terms and part payments',
      'Receivables aging by 30, 60 and 90 days',
      'Several warehouses and transfers',
    ],
    shot: 'collect',
    alt: 'The Collect first list in Hisaab: unpaid invoices sorted by how many days late each one is.',
    link: ['/features/collections', 'Dues and collections'],
  },
  {
    id: 'print',
    tab: 'Print shops and workshops',
    title: 'Orders that take days, not seconds',
    text: 'Take an advance when the order comes in, move the job through designing and production on one board, and bill the balance when the customer picks it up.',
    uses: [
      'Job board from received to delivered',
      'Advances set against the final bill',
      'Quotation to invoice without retyping',
    ],
    shot: 'jobs',
    alt: 'The Jobs board in Hisaab with columns Received, Designing, In production and Ready for pickup.',
    link: ['/features/jobs', 'Job orders'],
  },
];

export function IndustryShowcase() {
  const [on, setOn] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent) => {
    const next =
      e.key === 'ArrowRight'
        ? (on + 1) % KINDS.length
        : e.key === 'ArrowLeft'
          ? (on + KINDS.length - 1) % KINDS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? KINDS.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    setOn(next);
    tabs.current[next]?.focus();
  };
  const k = KINDS[on];
  return (
    <section className="site-section ind" aria-labelledby="ind-heading">
      <div className="site-wrap">
        <h2 id="ind-heading">Made for the way your business runs</h2>
        <div className="ind-tabs" role="tablist" aria-label="Kind of business" onKeyDown={onKey}>
          {KINDS.map((x, i) => (
            <button
              key={x.id}
              ref={el => {
                tabs.current[i] = el;
              }}
              role="tab"
              id={`ind-tab-${x.id}`}
              aria-selected={i === on}
              aria-controls={`ind-panel-${x.id}`}
              tabIndex={i === on ? 0 : -1}
              onClick={() => setOn(i)}
            >
              {x.tab}
            </button>
          ))}
        </div>
        <div
          className="ind-panel"
          role="tabpanel"
          id={`ind-panel-${k.id}`}
          aria-labelledby={`ind-tab-${k.id}`}
          key={k.id}
        >
          <div className="ind-copy">
            <h3>{k.title}</h3>
            <p>{k.text}</p>
            <ul>
              {k.uses.map(u => (
                <li key={u}>{u}</li>
              ))}
            </ul>
            <Link to={k.link[0]}>More about {k.link[1].toLowerCase()}</Link>
          </div>
          <Shot src={k.shot} alt={k.alt} />
        </div>
      </div>
    </section>
  );
}
