import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FAQ, FEATURES, PLANS, featureBySlug, npr } from './content';
import { Closing, Page, PrimaryAction, Shot, usePageMeta } from './layout';
import { faqId } from './company';

/* Rupees the Nepali way: 577080 -> "5,77,080.00". */
const rs = (n: number) => 'Rs. ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ITEMS = [
  { name: 'Basmati rice, 25 kg bag', price: 2150, cost: 1700 },
  { name: 'Sunflower oil, 1 litre', price: 285, cost: 205 },
  { name: 'Masoor dal, 1 kg', price: 185, cost: 145 },
];

/* The signature: a bill on the left, the ledger lines Hisaab posts for it on the right. */
function LedgerDemo() {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [touched, setTouched] = useState(false);
  // The books "write themselves" once, just before the demo scrolls into view.
  useEffect(() => {
    const el = box.current;
    if (!el || !('IntersectionObserver' in window)) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px 120px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [item, setItem] = useState(0);
  const [qty, setQty] = useState(12);
  const [cash, setCash] = useState(false);
  const it = ITEMS[item];
  const q = Math.max(1, Math.min(999, Math.floor(qty) || 1));
  const sale = it.price * q,
    cogs = it.cost * q;
  const lines: [string, string, number, number][] = [
    [cash ? 'Cash in hand' : 'Accounts receivable', cash ? 'Money in the drawer' : 'Owed by the customer', sale, 0],
    ['Sales', `${it.name} × ${q}`, 0, sale],
    ['Cost of goods sold', 'What the goods cost you', cogs, 0],
    ['Inventory', 'Stock leaving the shelf', 0, cogs],
  ];
  return (
    <div ref={box} className={`ledger-demo${seen ? ' in-view' : ''}${touched ? ' touched' : ''}`}>
      <form
        className="ledger-bill"
        onSubmit={e => e.preventDefault()}
        onChange={() => setTouched(true)}
        aria-label="Example bill"
      >
        <h3>Sales invoice</h3>
        <label className="site-field">
          <span>Item</span>
          <select value={item} onChange={e => setItem(Number(e.target.value))}>
            {ITEMS.map((x, i) => (
              <option key={x.name} value={i}>
                {x.name} · {rs(x.price).replace('.00', '')}
              </option>
            ))}
          </select>
        </label>
        <label className="site-field">
          <span>Quantity</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            value={qty}
            onChange={e => setQty(Number(e.target.value))}
          />
        </label>
        <fieldset className="site-field">
          <legend>Customer pays</legend>
          <div className="ledger-seg">
            <label>
              <input type="radio" name="pay" checked={!cash} onChange={() => setCash(false)} /> On credit
            </label>
            <label>
              <input type="radio" name="pay" checked={cash} onChange={() => setCash(true)} /> In cash
            </label>
          </div>
        </fieldset>
        <p className="ledger-billtotal">
          <span>Bill total</span>
          <strong>{rs(sale)}</strong>
        </p>
      </form>
      <div className="ledger-book" aria-live="polite">
        <h3>What Hisaab posts</h3>
        <table>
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
            {lines.map(([a, note, d, c]) => (
              <tr key={a}>
                <td className={c ? 'cr' : ''}>
                  {a}
                  <small>{note}</small>
                </td>
                <td className="n">{d ? <span key={d}>{rs(d)}</span> : ''}</td>
                <td className="n">{c ? <span key={c}>{rs(c)}</span> : ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td className="n">
                <span key={sale + cogs}>{rs(sale + cogs)}</span>
              </td>
              <td className="n">
                <span key={sale + cogs}>{rs(sale + cogs)}</span>
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="ledger-ok">
          <b>Balanced</b> Debits equal credits, so your books stay square.
        </p>
        <p className="ledger-note">
          Profit on this sale: <strong>{rs(sale - cogs)}</strong>, known the moment it is posted. Prices and costs are
          examples.
        </p>
      </div>
    </div>
  );
}

function FeatureList() {
  return (
    <ul className="feature-list">
      {FEATURES.map(f => (
        <li key={f.slug}>
          <Link to={`/features/${f.slug}`}>
            <strong>{f.name}</strong>
            <span>{f.short}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Landing({ signedIn }: { signedIn: boolean }) {
  usePageMeta('/');
  const day = useMemo(
    () => [
      {
        f: featureBySlug('collections')!,
        title: 'Morning: chase the right dues',
        text: 'The first screen shows how much is overdue and who owes it, oldest first. No more flipping through the bahi-khata.',
      },
      {
        f: featureBySlug('billing')!,
        img: 'sale-posted',
        title: 'At the counter: bill in a minute',
        text: 'Pick the customer and items, and Hisaab totals the bill, takes the stock off the shelf and posts the sale.',
      },
      {
        f: featureBySlug('stock')!,
        title: 'In the godown: know before you run out',
        text: 'Products below their reorder level are listed first, in every warehouse, valued at what they really cost.',
      },
      {
        f: featureBySlug('reports')!,
        title: 'Month end: hand over the figures',
        text: 'Profit and loss, balance sheet and trial balance are ready, and they agree with each other because they come from the same books.',
      },
    ],
    [],
  );
  return (
    <Page signedIn={signedIn}>
      <section className="site-hero">
        <div className="site-wrap site-hero-grid">
          <div className="site-hero-text">
            <h1>Every sale, every rupee, every sack of stock. One book.</h1>
            <p className="site-lede">
              Hisaab is billing, stock and accounting for shops, wholesalers and print shops in Nepal. You make the
              bill; it keeps the double-entry books, in English or <span lang="ne">नेपाली</span>, with BS dates.
            </p>
            <div className="site-actions">
              {signedIn ? (
                <PrimaryAction signedIn />
              ) : (
                <Link className="site-button primary" to="/pricing">
                  See plans and pricing
                </Link>
              )}
              <Link className="site-button" to="/features">
                See all features
              </Link>
            </div>
          </div>
          <div className="site-hero-media">
            <Shot
              src="overview"
              eager
              alt="The Hisaab overview for the sample company Himalaya Trading Co.: cash and bank Rs. 5,77,080, Rs. 2,30,075 to collect, and charts of cash over 90 days."
            />
            <Shot src="phone-sale" eager className="site-hero-phone" alt="Making a sales invoice on a phone." />
          </div>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <h2>A trading day, without the notebook</h2>
          <p className="site-intro">What changes when the books keep themselves.</p>
          <div className="site-day">
            {day.map((d, i) => (
              <article key={d.f.slug} className={`site-row${i % 2 ? ' flip' : ''}`}>
                <div>
                  <h3>{d.title}</h3>
                  <p>{d.text}</p>
                  <Link to={`/features/${d.f.slug}`} className="site-more">
                    More about {d.f.name.toLowerCase()}
                  </Link>
                </div>
                <Shot
                  src={'img' in d && d.img ? d.img : d.f.image}
                  alt={
                    'img' in d && d.img ? 'A posted sales invoice with its lines, totals and payment status.' : d.f.alt
                  }
                />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="site-section site-ledger" id="books">
        <div className="site-wrap">
          <h2>You write the bill. Hisaab writes the books.</h2>
          <p className="site-intro">
            Every bill becomes balanced ledger lines, the way an accountant would write them. Change the bill below and
            watch the books follow.
          </p>
          <LedgerDemo />
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap site-split">
          <div>
            <h2>Everything a trading business records</h2>
            <p className="site-intro">
              One set of books per company, from the first quotation to the year-end balance sheet.
            </p>
            <Link className="site-button" to="/features">
              Compare every feature
            </Link>
          </div>
          <FeatureList />
        </div>
      </section>

      <section className="site-section site-nepali">
        <div className="site-wrap site-split">
          <div>
            <p lang="ne" className="site-ne-big">
              हरेक कारोबारको हिसाब।
            </p>
            <h2>Speaks your language, counts your calendar.</h2>
            <p>
              Switch between English and Nepali and between BS and AD at any moment. The fiscal year starts on 1
              Shrawan, and rupees are grouped in lakhs, just as in the bahi-khata.
            </p>
            <Link to="/features/nepali" className="site-more">
              How Nepali and BS dates work
            </Link>
          </div>
          <dl className="site-facts">
            <div>
              <dt>Date</dt>
              <dd>
                २२ मंसिर २०८३ <small>or 8 Dec 2026</small>
              </dd>
            </div>
            <div>
              <dt>Fiscal year</dt>
              <dd>
                2083/84 <small>Shrawan to Asar</small>
              </dd>
            </div>
            <div>
              <dt>Amount</dt>
              <dd>
                Rs. 5,77,080.00 <small>lakh grouping</small>
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="site-section">
        <div className="site-wrap">
          <h2>Records that stay honest</h2>
          <p className="site-intro">
            The rules a good bookkeeper follows, enforced by the system rather than by memory.
          </p>
          <ul className="site-rules">
            <li>
              <strong>Posted means final.</strong> A posted bill can’t be edited or deleted. A correction is a new entry
              that points back to it.
            </li>
            <li>
              <strong>Books always balance.</strong> The database refuses any entry whose debits and credits don’t
              match.
            </li>
            <li>
              <strong>Each company stands alone.</strong> No one can see another business’s records.
            </li>
            <li>
              <strong>Every change has a name on it.</strong> Who did what, and when, is recorded.
            </li>
            <li>
              <strong>Backed up every night.</strong> Encrypted copies are made daily and test-restored.
            </li>
          </ul>
        </div>
      </section>

      <section className="site-section site-teasers">
        <div className="site-wrap site-split">
          <div>
            <h2>Plans for every size of shop</h2>
            <p className="site-intro">
              From {npr(PLANS[0].monthly!)} a month for a single shop, to custom set-ups for groups of companies.
            </p>
            <Link className="site-button" to="/pricing">
              Compare plans
            </Link>
          </div>
          <div>
            <h2>Common questions</h2>
            <ul className="site-qlist">
              {FAQ.slice(1, 5).map(([q]) => (
                <li key={q}>
                  <Link to={`/faq#${faqId(q)}`}>{q}</Link>
                </li>
              ))}
            </ul>
            <Link to="/faq" className="site-more">
              All questions and answers
            </Link>
          </div>
        </div>
      </section>

      <Closing signedIn={signedIn} />
    </Page>
  );
}
